from datetime import datetime, timezone
import json
import logging
from pathlib import Path
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import Agent, Artifact, ClarificationExchange, Document, DocumentChunk, FactoryRun, Iteration, KnowledgeBase
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts import intake_analyze, intake_requirements
from app.schemas.intake import (
    ClarificationAnswerSubmit,
    ClarificationQuestionSchema,
    FactoryRunCreate,
    FactoryRunDetailResponse,
    FactoryRunListItem,
    GroundabilityReportSchema,
    StructuredRequirements,
)
from app.schemas.llm import LLMRequest

logger = logging.getLogger(__name__)

MAX_CLARIFICATION_QUESTIONS = 5


class IntakeError(Exception):
    """Domain error with HTTP status code for factory run / intake operations."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class _GeneratedQuestion(BaseModel):
    question: str = Field(..., min_length=3)
    reason_needed: str = Field(..., min_length=3)


class _IntakeAnalysisOutput(BaseModel):
    needs_clarification: bool
    questions: list[_GeneratedQuestion] = Field(default_factory=list)


class IntakeService:
    """Manages FactoryRun creation, Intake Interviewer (<= 5 questions), and Structured Requirements."""

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)

    def _next_run_code(self, db: Session) -> str:
        count = db.query(FactoryRun).count()
        idx = count + 1
        while db.query(FactoryRun).filter(FactoryRun.run_code == f"run_{idx:03d}").first():
            idx += 1
        return f"run_{idx:03d}"

    def _write_run_artifact(
        self,
        db: Session,
        run: FactoryRun,
        artifact_type: str,
        filename: str,
        payload: dict,
    ) -> None:
        run_dir = Path(self.settings.runs_dir).resolve() / run.run_code
        run_dir.mkdir(parents=True, exist_ok=True)
        file_path = run_dir / filename
        file_path.write_text(json.dumps(payload, indent=2, default=str), encoding="utf-8")

        existing = (
            db.query(Artifact)
            .filter(Artifact.factory_run_id == run.id, Artifact.artifact_type == artifact_type)
            .first()
        )
        if existing:
            existing.file_path = str(file_path)
        else:
            db.add(
                Artifact(
                    factory_run_id=run.id,
                    artifact_type=artifact_type,
                    file_path=str(file_path),
                )
            )
        db.commit()

    def _build_kb_summary(self, db: Session, kb_id: str) -> str:
        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == kb_id).first()
        if not kb:
            return "No knowledge base linked."
        docs = db.query(Document).filter(Document.knowledge_base_id == kb_id).all()
        lines = [
            f"Knowledge Base: {kb.name} (status={kb.index_status}, documents={kb.document_count}, chunks={kb.chunk_count})"
        ]
        for doc in docs:
            lines.append(
                f"- {doc.original_filename} ({doc.file_type}, status={doc.processing_status}, chunks={doc.chunk_count})"
            )
            sample_chunks = (
                db.query(DocumentChunk)
                .filter(DocumentChunk.document_id == doc.id)
                .order_by(DocumentChunk.chunk_index.asc())
                .limit(2)
                .all()
            )
            for sc in sample_chunks:
                snippet = sc.text[:220].replace("\n", " ")
                lines.append(f"  Sample: {snippet}...")
        return "\n".join(lines)

    def _format_qa_history(self, run: FactoryRun) -> str:
        if not run.clarifications:
            return ""
        lines: list[str] = []
        for c in run.clarifications:
            ans = c.answer if c.answer is not None else "(Not answered yet)"
            lines.append(f"Q{c.question_order}: {c.question}\nA{c.question_order}: {ans}")
        return "\n\n".join(lines)

    def to_detail_response(self, db: Session, run: FactoryRun) -> FactoryRunDetailResponse:
        kb_name = None
        if run.knowledge_base_id:
            kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == run.knowledge_base_id).first()
            kb_name = kb.name if kb else None

        clarifications = [
            ClarificationQuestionSchema(
                id=c.id,
                question_order=c.question_order,
                question=c.question,
                reason_needed=c.reason_needed,
                answer=c.answer,
                created_at=c.created_at,
                answered_at=c.answered_at,
            )
            for c in run.clarifications
        ]

        req_obj = StructuredRequirements.model_validate(run.requirements) if run.requirements else None
        ground_obj = (
            GroundabilityReportSchema.model_validate(run.groundability_report)
            if run.groundability_report
            else None
        )

        latest_agent = (
            db.query(Agent)
            .filter(Agent.factory_run_id == run.id)
            .order_by(Agent.created_at.desc())
            .first()
        )
        iter_count = db.query(Iteration).filter(Iteration.factory_run_id == run.id).count()

        return FactoryRunDetailResponse(
            id=run.id,
            run_code=run.run_code,
            knowledge_base_id=run.knowledge_base_id,
            knowledge_base_name=kb_name,
            status=run.status,
            current_stage=run.current_stage,
            brief=run.brief,
            clarifications=clarifications,
            remaining_clarification_budget=max(0, MAX_CLARIFICATION_QUESTIONS - len(clarifications)),
            requirements=req_obj,
            groundability_report=ground_obj,
            final_score=run.final_score,
            final_agent_id=run.final_agent_id or (latest_agent.id if latest_agent else None),
            agent_id=latest_agent.id if latest_agent else None,
            agent_name=latest_agent.name if latest_agent else (req_obj.agent_name if req_obj else None),
            agent_version=latest_agent.version if latest_agent else None,
            iteration_count=iter_count,
            error_message=run.error_message,
            created_at=run.created_at,
            updated_at=run.updated_at,
            completed_at=run.completed_at,
        )

    def create_run(self, db: Session, payload: FactoryRunCreate) -> FactoryRunDetailResponse:
        brief = payload.brief.strip()
        if len(brief) < 5:
            raise IntakeError("Agent brief must be at least 5 characters.", status_code=400)

        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == payload.knowledge_base_id).first()
        if not kb:
            raise IntakeError(f"Knowledge base '{payload.knowledge_base_id}' not found.", status_code=404)
        if kb.index_status != "ready" or kb.chunk_count == 0:
            raise IntakeError(
                f"Knowledge base '{kb.name}' is not ready for intake (status={kb.index_status}, chunks={kb.chunk_count}). "
                "Upload and index documents first.",
                status_code=400,
            )

        run = FactoryRun(
            run_code=self._next_run_code(db),
            knowledge_base_id=kb.id,
            status="draft",
            current_stage="brief",
            brief=brief,
        )
        db.add(run)
        db.commit()
        db.refresh(run)
        return self.to_detail_response(db, run)

    def list_runs(self, db: Session) -> list[FactoryRunListItem]:
        runs = db.query(FactoryRun).order_by(FactoryRun.created_at.desc()).all()
        items: list[FactoryRunListItem] = []
        for r in runs:
            kb_name = None
            if r.knowledge_base_id:
                kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == r.knowledge_base_id).first()
                kb_name = kb.name if kb else None
            agent_name = r.requirements.get("agent_name") if isinstance(r.requirements, dict) else None
            latest_agent = (
                db.query(Agent)
                .filter(Agent.factory_run_id == r.id)
                .order_by(Agent.created_at.desc())
                .first()
            )
            if latest_agent:
                agent_name = latest_agent.name
            iter_count = db.query(Iteration).filter(Iteration.factory_run_id == r.id).count()
            g_status = (
                r.groundability_report.get("overall_status")
                if isinstance(r.groundability_report, dict)
                else None
            )
            items.append(
                FactoryRunListItem(
                    id=r.id,
                    run_code=r.run_code,
                    knowledge_base_id=r.knowledge_base_id,
                    knowledge_base_name=kb_name,
                    agent_name=agent_name,
                    agent_version=latest_agent.version if latest_agent else None,
                    final_agent_id=r.final_agent_id or (latest_agent.id if latest_agent else None),
                    status=r.status,
                    current_stage=r.current_stage,
                    brief_preview=(r.brief[:110] + "...") if len(r.brief) > 110 else r.brief,
                    groundability_status=g_status,
                    final_score=r.final_score,
                    iteration_count=iter_count,
                    created_at=r.created_at,
                    updated_at=r.updated_at,
                    completed_at=r.completed_at,
                )
            )
        return items

    def recover_run(self, db: Session, run_id: str) -> FactoryRunDetailResponse:
        """Reset a stale transient running state back to its last safe persisted checkpoint."""
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)

        has_agent = db.query(Agent).filter(Agent.factory_run_id == run.id, Agent.status == "ready").first() is not None
        if run.final_report:
            run.status = "complete"
            run.current_stage = "complete"
        elif has_agent:
            run.status = "agent_ready"
            run.current_stage = "agent_ready"
        elif run.groundability_report:
            run.status = "review_ready"
            run.current_stage = "groundability"
        elif run.requirements:
            run.status = "requirements_ready"
            run.current_stage = "requirements"
        elif run.clarifications and any(c.answer is None for c in run.clarifications):
            run.status = "awaiting_clarification"
            run.current_stage = "clarification"
        else:
            run.status = "draft"
            run.current_stage = "brief"

        run.error_message = None
        db.commit()
        db.refresh(run)
        return self.to_detail_response(db, run)

    def get_run(self, db: Session, run_id: str) -> FactoryRunDetailResponse:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)
        return self.to_detail_response(db, run)

    async def _parse_with_repair(
        self,
        db: Session,
        run_id: str,
        raw_json: dict | list | None,
        schema_cls: type[BaseModel],
    ):
        try:
            return schema_cls.model_validate(raw_json)
        except ValidationError as exc:
            logger.warning("Structured output validation failed for %s; attempting repair: %s", schema_cls.__name__, exc)
            repair_req = LLMRequest(
                system_prompt="You repair malformed JSON to strictly satisfy the requested Pydantic schema. Output valid JSON only.",
                user_prompt=(
                    f"Validation errors:\n{exc}\n\n"
                    f"Original JSON:\n{json.dumps(raw_json, default=str)}\n\n"
                    f"Target schema fields:\n{json.dumps(schema_cls.model_json_schema(), indent=2)}"
                ),
                temperature=0.0,
                max_tokens=2048,
                factory_run_id=run_id,
            )
            repaired = await self.gateway.generate_json(repair_req, db=db)
            return schema_cls.model_validate(repaired.parsed_json)

    async def analyze_intake(self, db: Session, run_id: str) -> FactoryRunDetailResponse:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)
        if not run.knowledge_base_id:
            raise IntakeError("Factory run has no linked knowledge base.", status_code=400)

        # If there is already an unanswered question, return state as awaiting_clarification
        if any(c.answer is None for c in run.clarifications):
            run.status = "awaiting_clarification"
            run.current_stage = "clarification"
            db.commit()
            db.refresh(run)
            return self.to_detail_response(db, run)

        remaining_budget = max(0, MAX_CLARIFICATION_QUESTIONS - len(run.clarifications))
        if remaining_budget == 0:
            return await self.generate_requirements(db, run_id)

        run.status = "intake"
        run.current_stage = "intake"
        run.error_message = None
        db.commit()

        kb_summary = self._build_kb_summary(db, run.knowledge_base_id)
        qa_history = self._format_qa_history(run)

        try:
            req = LLMRequest(
                system_prompt=intake_analyze.SYSTEM_PROMPT.format(remaining_budget=remaining_budget),
                user_prompt=intake_analyze.build_user_prompt(
                    brief=run.brief,
                    kb_summary=kb_summary,
                    qa_history=qa_history,
                    remaining_budget=remaining_budget,
                ),
                temperature=0.1,
                max_tokens=1024,
                factory_run_id=run.id,
            )
            resp = await self.gateway.generate_json(req, db=db)
            analysis = await self._parse_with_repair(db, run.id, resp.parsed_json, _IntakeAnalysisOutput)
        except (LLMProviderError, ValidationError, Exception) as exc:
            run.status = "failed"
            run.error_message = f"Intake analysis failed: {exc}"
            db.commit()
            raise IntakeError(run.error_message, status_code=502) from exc

        if analysis.needs_clarification and analysis.questions:
            # Enforce hard cap of 5 total clarification questions
            allowed_questions = analysis.questions[:remaining_budget]
            start_order = len(run.clarifications) + 1
            for offset, q in enumerate(allowed_questions):
                db.add(
                    ClarificationExchange(
                        factory_run_id=run.id,
                        question_order=start_order + offset,
                        question=q.question.strip(),
                        reason_needed=q.reason_needed.strip(),
                    )
                )
            run.status = "awaiting_clarification"
            run.current_stage = "clarification"
            db.commit()
            db.refresh(run)
            return self.to_detail_response(db, run)

        return await self.generate_requirements(db, run_id)

    async def submit_clarification(
        self,
        db: Session,
        run_id: str,
        payload: ClarificationAnswerSubmit,
    ) -> FactoryRunDetailResponse:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)

        if payload.skip_remaining:
            return await self.generate_requirements(db, run_id)

        unanswered = [c for c in run.clarifications if c.answer is None]
        if not unanswered:
            return await self.generate_requirements(db, run_id)

        target = None
        if payload.question_id:
            target = next((c for c in unanswered if c.id == payload.question_id), None)
            if not target:
                raise IntakeError(f"Clarification question '{payload.question_id}' not found or already answered.", status_code=400)
        else:
            target = unanswered[0]

        answer_text = payload.answer.strip()
        if not answer_text:
            raise IntakeError("Answer cannot be empty unless skipping remaining clarifications.", status_code=400)

        target.answer = answer_text
        target.answered_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(run)

        # If more pre-generated questions remain unanswered, stay in awaiting_clarification
        still_unanswered = [c for c in run.clarifications if c.answer is None]
        if still_unanswered:
            run.status = "awaiting_clarification"
            run.current_stage = "clarification"
            db.commit()
            db.refresh(run)
            return self.to_detail_response(db, run)

        # All generated questions answered -> generate requirements
        return await self.generate_requirements(db, run_id)

    async def generate_requirements(self, db: Session, run_id: str) -> FactoryRunDetailResponse:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)
        if not run.knowledge_base_id:
            raise IntakeError("Factory run has no linked knowledge base.", status_code=400)

        kb_summary = self._build_kb_summary(db, run.knowledge_base_id)
        qa_history = self._format_qa_history(run)

        try:
            req = LLMRequest(
                system_prompt=intake_requirements.SYSTEM_PROMPT,
                user_prompt=intake_requirements.build_user_prompt(
                    brief=run.brief,
                    kb_summary=kb_summary,
                    qa_history=qa_history,
                ),
                temperature=0.1,
                max_tokens=2048,
                factory_run_id=run.id,
            )
            resp = await self.gateway.generate_json(req, db=db)
            structured = await self._parse_with_repair(db, run.id, resp.parsed_json, StructuredRequirements)
        except (LLMProviderError, ValidationError, Exception) as exc:
            run.status = "failed"
            run.error_message = f"Requirements generation failed: {exc}"
            db.commit()
            raise IntakeError(run.error_message, status_code=502) from exc

        run.requirements = structured.model_dump()
        run.groundability_report = None
        run.status = "requirements_ready"
        run.current_stage = "requirements"
        run.error_message = None
        db.commit()
        db.refresh(run)

        self._write_run_artifact(db, run, "requirements", "requirements.json", structured.model_dump())
        return self.to_detail_response(db, run)

    def update_requirements(
        self,
        db: Session,
        run_id: str,
        requirements: StructuredRequirements,
    ) -> FactoryRunDetailResponse:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)

        run.requirements = requirements.model_dump()
        run.groundability_report = None
        run.status = "requirements_ready"
        run.current_stage = "requirements"
        db.commit()
        db.refresh(run)
        self._write_run_artifact(db, run, "requirements", "requirements.json", requirements.model_dump())
        return self.to_detail_response(db, run)
