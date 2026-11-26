import json
import logging
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import FactoryRun
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts import groundability_assess
from app.rag.knowledge_service import KnowledgeError, KnowledgeService
from app.schemas.intake import (
    FactoryRunDetailResponse,
    GroundabilityCheckItem,
    GroundabilityEvidenceItem,
    GroundabilityReportSchema,
    OverallGroundabilityStatus,
    StructuredRequirements,
    SupportStatus,
)
from app.schemas.llm import LLMRequest
from app.services.intake_service import IntakeError, IntakeService

logger = logging.getLogger(__name__)

MIN_RETRIEVAL_FLOOR = 0.15


class _GroundabilityAssessmentOutput(BaseModel):
    support_status: SupportStatus
    confidence: float = Field(ge=0.0, le=1.0)
    reason: str = Field(..., min_length=3)


class GroundabilityService:
    """
    Phase 3 Groundability Guard:
    Verifies whether retrieved FAISS evidence from the selected KnowledgeBase
    actually supports each requested requirement before any agent is generated.
    """

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
        knowledge_service: KnowledgeService | None = None,
        intake_service: IntakeService | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.knowledge_service = knowledge_service or KnowledgeService(self.settings)
        self.intake_service = intake_service or IntakeService(self.settings, self.gateway)

    async def run_groundability_check(self, db: Session, run_id: str) -> FactoryRunDetailResponse:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)
        if not run.knowledge_base_id:
            raise IntakeError("Factory run has no linked knowledge base.", status_code=400)
        if not run.requirements:
            raise IntakeError("Structured requirements must be generated before running Groundability Guard.", status_code=400)

        reqs = StructuredRequirements.model_validate(run.requirements)
        run.status = "groundability_check"
        run.current_stage = "groundability"
        run.error_message = None
        db.commit()

        # Build deduplicated list of requirements to verify
        targets: list[tuple[str, bool]] = []
        seen: set[str] = set()
        for topic in reqs.must_answer_topics:
            key = topic.text.strip().lower()
            if key and key not in seen:
                seen.add(key)
                targets.append((topic.text.strip(), topic.critical))
        for rk in reqs.required_knowledge:
            key = rk.strip().lower()
            if key and key not in seen:
                seen.add(key)
                targets.append((rk.strip(), False))

        if not targets:
            targets.append((reqs.objective, True))

        items: list[GroundabilityCheckItem] = []
        warnings: list[str] = []

        for req_text, is_critical in targets:
            try:
                retrieval = self.knowledge_service.retrieve(
                    db,
                    run.knowledge_base_id,
                    req_text,
                    top_k=5,
                )
            except KnowledgeError as exc:
                run.status = "failed"
                run.error_message = f"Groundability retrieval failed: {exc.message}"
                db.commit()
                raise IntakeError(run.error_message, status_code=exc.status_code) from exc

            evidence_items = [
                GroundabilityEvidenceItem(
                    document_id=h.document_id,
                    filename=h.filename,
                    page_number=h.page_number,
                    section_title=h.section_title,
                    row_number=h.row_number,
                    chunk_id=h.chunk_id,
                    retrieval_score=h.score,
                    excerpt=h.text,
                )
                for h in retrieval.hits
            ]

            max_score = max((h.score for h in retrieval.hits), default=0.0)
            if not evidence_items or max_score < MIN_RETRIEVAL_FLOOR:
                items.append(
                    GroundabilityCheckItem(
                        requirement=req_text,
                        critical=is_critical,
                        support_status="UNSUPPORTED",
                        confidence=0.9,
                        reason="No document chunks in the selected knowledge base matched this requirement above the minimum retrieval floor.",
                        evidence=evidence_items,
                    )
                )
                continue

            evidence_block = "\n\n---\n\n".join(
                f"[{e.filename}"
                + (f" | Page {e.page_number}" if e.page_number is not None else "")
                + (f" | {e.section_title}" if e.section_title else "")
                + f" | Score {e.retrieval_score:.2f}]\n{e.excerpt}"
                for e in evidence_items
            )

            try:
                llm_req = LLMRequest(
                    system_prompt=groundability_assess.SYSTEM_PROMPT,
                    user_prompt=groundability_assess.build_user_prompt(
                        requirement=req_text,
                        objective=reqs.objective,
                        evidence_block=evidence_block,
                    ),
                    temperature=0.0,
                    max_tokens=512,
                    factory_run_id=run.id,
                )
                resp = await self.gateway.generate_json(llm_req, db=db)
                assessed = await self.intake_service._parse_with_repair(
                    db, run.id, resp.parsed_json, _GroundabilityAssessmentOutput
                )
                items.append(
                    GroundabilityCheckItem(
                        requirement=req_text,
                        critical=is_critical,
                        support_status=assessed.support_status,
                        confidence=assessed.confidence,
                        reason=assessed.reason,
                        evidence=evidence_items,
                    )
                )
            except (LLMProviderError, ValidationError, Exception) as exc:
                run.status = "failed"
                run.error_message = f"Groundability assessment failed: {exc}"
                db.commit()
                raise IntakeError(run.error_message, status_code=502) from exc

        supported_count = sum(1 for i in items if i.support_status == "SUPPORTED")
        partial_count = sum(1 for i in items if i.support_status == "PARTIALLY_SUPPORTED")
        unsupported_count = sum(1 for i in items if i.support_status == "UNSUPPORTED")

        has_critical_unsupported = any(
            i.critical and i.support_status == "UNSUPPORTED" for i in items
        )

        if has_critical_unsupported:
            overall_status: OverallGroundabilityStatus = "INSUFFICIENT_KNOWLEDGE"
            summary = (
                f"{unsupported_count} requirement(s) lack supporting knowledge, including critical scope items. "
                "Generating an agent without adding documents or narrowing scope would cause hallucinations."
            )
            warnings.append(
                "Unsupported critical requirements detected. Add supporting documents or convert unsupported topics into refusal boundaries before proceeding."
            )
        elif partial_count > 0 or unsupported_count > 0:
            overall_status = "READY_WITH_WARNINGS"
            summary = (
                f"{supported_count} supported, {partial_count} partially supported, and {unsupported_count} unsupported requirement(s). "
                "Unsupported items should be treated as refusal boundaries."
            )
            warnings.append(
                "Some requirements are only partially supported or unsupported; review gaps before generating the agent."
            )
        else:
            overall_status = "READY"
            summary = f"All {supported_count} evaluated requirements are supported by retrieved knowledge base evidence."

        report = GroundabilityReportSchema(
            overall_status=overall_status,
            summary=summary,
            supported_count=supported_count,
            partial_count=partial_count,
            unsupported_count=unsupported_count,
            items=items,
            warnings=warnings,
        )

        run.groundability_report = report.model_dump()
        run.status = "review_ready"
        run.current_stage = "groundability"
        run.error_message = None
        db.commit()
        db.refresh(run)

        self.intake_service._write_run_artifact(
            db, run, "groundability", "groundability.json", report.model_dump()
        )
        return self.intake_service.to_detail_response(db, run)
