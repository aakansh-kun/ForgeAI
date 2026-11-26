from collections.abc import Callable
from datetime import datetime, timezone
import json
import logging
import uuid
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import Agent, AgentVersion, Document, FactoryRun, KnowledgeBase
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts.agent_generation import system_prompt_generator, tool_selection
from app.schemas.agent import (
    AgentBehavior,
    AgentDefinitionSchema,
    AgentDetailResponse,
    AgentGrounding,
    AgentIdentity,
    AgentModelConfig,
    AgentOutputContract,
    AgentProvenance,
    AgentRetrievalConfig,
    AgentScope,
    AgentSummaryResponse,
    AgentVersionItem,
    ToolSelectionDecision,
)
from app.schemas.intake import GroundabilityReportSchema, StructuredRequirements
from app.schemas.llm import LLMRequest
from app.services.intake_service import IntakeError, IntakeService
from app.tools import ToolRegistry, build_default_tool_registry

logger = logging.getLogger(__name__)


class _LLMToolDecisionItem(BaseModel):
    tool_id: str
    selected: bool
    reason: str = Field(..., min_length=2)
    confidence: float = Field(default=0.8, ge=0.0, le=1.0)


class _LLMToolSelectionOutput(BaseModel):
    decisions: list[_LLMToolDecisionItem] = Field(default_factory=list)


class AgentGeneratorService:
    """
    Phase 4 Agent Generator:
    Validates preconditions, selects tools from ToolRegistry, synthesizes a
    behavioral system prompt, builds a declarative AgentDefinition v1, and persists it.
    """

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
        tool_registry: ToolRegistry | None = None,
        intake_service: IntakeService | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.tool_registry = tool_registry or build_default_tool_registry()
        self.intake_service = intake_service or IntakeService(self.settings, self.gateway)

    def _emit(
        self,
        callback: Callable[[dict], None] | None,
        stage: str,
        status: str,
        message: str,
    ) -> None:
        if callback:
            callback({"stage": stage, "status": status, "message": message})

    def _validate_preconditions(
        self, db: Session, run_id: str
    ) -> tuple[FactoryRun, StructuredRequirements, GroundabilityReportSchema, KnowledgeBase]:
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)
        if not run.requirements:
            raise IntakeError("Structured requirements must be generated before creating an agent.", status_code=400)
        if not run.groundability_report:
            raise IntakeError("Groundability check must be completed before creating an agent.", status_code=400)
        if not run.knowledge_base_id:
            raise IntakeError("Factory run has no linked knowledge base.", status_code=400)

        kb = db.query(KnowledgeBase).filter(KnowledgeBase.id == run.knowledge_base_id).first()
        if not kb or kb.index_status != "ready" or kb.chunk_count == 0:
            raise IntakeError("Linked knowledge base is not indexed or has zero chunks.", status_code=400)

        try:
            reqs = StructuredRequirements.model_validate(run.requirements)
            ground = GroundabilityReportSchema.model_validate(run.groundability_report)
        except ValidationError as exc:
            raise IntakeError(f"Persisted requirements or groundability report is invalid: {exc}", status_code=400) from exc

        return run, reqs, ground, kb

    async def generate_agent(
        self,
        db: Session,
        run_id: str,
        *,
        progress_callback: Callable[[dict], None] | None = None,
    ) -> AgentDetailResponse:
        run, reqs, ground, kb = self._validate_preconditions(db, run_id)

        run.status = "generating_agent"
        run.current_stage = "agent_generation"
        run.error_message = None
        db.commit()

        self._emit(progress_callback, "agent_generation", "running", "Validating requirements and groundability boundaries")

        # Unsupported requirements MUST become explicit refusal boundaries
        unsupported_topics = [
            item.requirement
            for item in ground.items
            if item.support_status == "UNSUPPORTED"
        ]
        must_answer = [
            item.requirement
            for item in ground.items
            if item.support_status in ("SUPPORTED", "PARTIALLY_SUPPORTED")
        ]
        if not must_answer:
            must_answer = [t.text for t in reqs.must_answer_topics]

        must_refuse = list({t.text for t in reqs.must_refuse_topics})
        for unsup in unsupported_topics:
            boundary = f"Requests requiring unsupported knowledge: {unsup}"
            if boundary not in must_refuse:
                must_refuse.append(boundary)

        # Stage: Tool Selection
        self._emit(progress_callback, "tool_selection", "running", "Evaluating registered tools against requirements")
        docs = db.query(Document).filter(Document.knowledge_base_id == kb.id).all()
        doc_types = sorted({d.file_type for d in docs})
        registered_meta = [m.model_dump() for m in self.tool_registry.list_metadata()]

        try:
            tool_req = LLMRequest(
                system_prompt=tool_selection.SYSTEM_PROMPT,
                user_prompt=tool_selection.build_user_prompt(
                    requirements_json=json.dumps(reqs.model_dump(), indent=2),
                    groundability_summary=ground.summary,
                    doc_types=doc_types,
                    registered_tools_json=json.dumps(registered_meta, indent=2),
                ),
                temperature=0.0,
                max_tokens=1024,
                factory_run_id=run.id,
            )
            tool_resp = await self.gateway.generate_json(tool_req, db=db)
            parsed_tools = await self.intake_service._parse_with_repair(
                db, run.id, tool_resp.parsed_json, _LLMToolSelectionOutput
            )
        except (LLMProviderError, ValidationError, Exception) as exc:
            run.status = "failed"
            run.error_message = f"Tool selection failed: {exc}"
            db.commit()
            self._emit(progress_callback, "tool_selection", "failed", run.error_message)
            raise IntakeError(run.error_message, status_code=502) from exc

        # Strictly validate against registered tool IDs; reject any unknown tool IDs
        decision_map: dict[str, _LLMToolDecisionItem] = {}
        for d in parsed_tools.decisions:
            if not self.tool_registry.has_tool(d.tool_id):
                logger.warning("Rejected unknown tool_id '%s' proposed by LLM", d.tool_id)
                continue
            decision_map[d.tool_id] = d

        tool_decisions: list[ToolSelectionDecision] = []
        for meta in self.tool_registry.list_metadata():
            dec = decision_map.get(meta.tool_id)
            if dec:
                tool_decisions.append(
                    ToolSelectionDecision(
                        tool_id=meta.tool_id,
                        name=meta.name,
                        selected=dec.selected,
                        reason=dec.reason,
                        confidence=dec.confidence,
                    )
                )
            else:
                tool_decisions.append(
                    ToolSelectionDecision(
                        tool_id=meta.tool_id,
                        name=meta.name,
                        selected=False,
                        reason="Not selected during requirements evaluation.",
                        confidence=0.8,
                    )
                )

        selected_count = sum(1 for t in tool_decisions if t.selected)
        self._emit(
            progress_callback,
            "tool_selection",
            "completed",
            f"Selected {selected_count} of {len(tool_decisions)} registered tools",
        )

        # Stage: System Prompt Generation
        self._emit(progress_callback, "agent_generation", "running", "Synthesizing behavioral system prompt")
        output_contract = AgentOutputContract(
            format="json",
            citation_format="document_filename_page_chunk_id",
            refusal_format="explicit_polite_refusal_with_scope_boundary",
            style_constraints=f"Tone: {reqs.tone}. {reqs.expected_answer_behavior}",
        )
        selected_tools_json = json.dumps([t.model_dump() for t in tool_decisions if t.selected], indent=2)

        try:
            sp_req = LLMRequest(
                system_prompt=system_prompt_generator.SYSTEM_PROMPT,
                user_prompt=system_prompt_generator.build_user_prompt(
                    requirements_json=json.dumps(reqs.model_dump(), indent=2),
                    unsupported_topics=unsupported_topics,
                    selected_tools_json=selected_tools_json,
                    output_contract_json=json.dumps(output_contract.model_dump(), indent=2),
                ),
                temperature=0.1,
                max_tokens=1536,
                factory_run_id=run.id,
            )
            sp_resp = await self.gateway.generate(sp_req, db=db)
            system_prompt_text = sp_resp.content.strip()
        except (LLMProviderError, Exception) as exc:
            run.status = "failed"
            run.error_message = f"System prompt generation failed: {exc}"
            db.commit()
            self._emit(progress_callback, "agent_generation", "failed", run.error_message)
            raise IntakeError(run.error_message, status_code=502) from exc

        agent_id = str(uuid.uuid4())
        now = datetime.now(timezone.utc)
        preferred_provider = self.settings.primary_llm_provider
        preferred_model = (
            self.settings.groq_model
            if preferred_provider == "groq"
            else self.settings.gemini_model
        )

        definition = AgentDefinitionSchema(
            identity=AgentIdentity(
                id=agent_id,
                name=reqs.agent_name,
                description=reqs.objective,
                version="v1",
            ),
            behavior=AgentBehavior(
                system_prompt=system_prompt_text,
                objective=reqs.objective,
                audience=reqs.target_audience,
                tone=reqs.tone,
            ),
            scope=AgentScope(
                must_answer_topics=must_answer,
                must_refuse_topics=must_refuse,
                unsupported_topics=unsupported_topics,
            ),
            grounding=AgentGrounding(
                require_grounding=True,
                require_citations=True,
                refusal_on_insufficient_evidence=True,
            ),
            retrieval=AgentRetrievalConfig(
                enabled=True,
                knowledge_base_id=kb.id,
                chunk_size=kb.chunk_size,
                chunk_overlap=kb.chunk_overlap,
                top_k=5,
                similarity_threshold=0.2,
            ),
            tools=tool_decisions,
            output_contract=output_contract,
            model=AgentModelConfig(
                preferred_provider=preferred_provider,
                preferred_model=preferred_model,
                temperature=0.1,
                max_output_tokens=1536,
            ),
            provenance=AgentProvenance(
                factory_run_id=run.id,
                requirements_version="v1",
                prompt_template_version=system_prompt_generator.PROMPT_VERSION,
                created_at=now,
            ),
        )

        self._emit(progress_callback, "agent_generation", "completed", "Validated declarative AgentDefinition v1")
        self._emit(progress_callback, "agent_runtime", "running", "Persisting Agent v1 and initializing runtime")

        agent = Agent(
            id=agent_id,
            factory_run_id=run.id,
            knowledge_base_id=kb.id,
            name=reqs.agent_name,
            description=reqs.objective,
            version="v1",
            definition=definition.model_dump(mode="json"),
            status="ready",
        )
        db.add(agent)
        db.add(
            AgentVersion(
                agent_id=agent_id,
                version="v1",
                definition=definition.model_dump(mode="json"),
                change_summary="Initial agent generated from validated requirements and Groundability Guard.",
            )
        )

        run.status = "agent_ready"
        run.current_stage = "agent_ready"
        db.commit()
        db.refresh(agent)

        self.intake_service._write_run_artifact(
            db,
            run,
            "agent_definition",
            "agent_definition.json",
            definition.model_dump(mode="json"),
        )

        self._emit(progress_callback, "agent_runtime", "completed", f"Agent '{agent.name}' v1 ready")
        return self.get_agent_detail(db, agent.id)

    def list_agents(self, db: Session) -> list[AgentSummaryResponse]:
        agents = db.query(Agent).order_by(Agent.created_at.desc()).all()
        summaries: list[AgentSummaryResponse] = []
        for a in agents:
            kb = (
                db.query(KnowledgeBase).filter(KnowledgeBase.id == a.knowledge_base_id).first()
                if a.knowledge_base_id
                else None
            )
            tools_raw = (a.definition or {}).get("tools", [])
            selected = [t.get("name", t.get("tool_id", "")) for t in tools_raw if t.get("selected")]
            summaries.append(
                AgentSummaryResponse(
                    id=a.id,
                    factory_run_id=a.factory_run_id,
                    knowledge_base_id=a.knowledge_base_id,
                    knowledge_base_name=kb.name if kb else None,
                    document_count=kb.document_count if kb else 0,
                    chunk_count=kb.chunk_count if kb else 0,
                    name=a.name,
                    description=a.description,
                    version=a.version,
                    status=a.status,
                    selected_tools=selected,
                    quality_score=a.quality_score,
                    created_at=a.created_at,
                    updated_at=a.updated_at,
                )
            )
        return summaries

    def get_agent_detail(self, db: Session, agent_id: str) -> AgentDetailResponse:
        agent = db.query(Agent).filter(Agent.id == agent_id).first()
        if not agent:
            raise IntakeError(f"Agent '{agent_id}' not found.", status_code=404)

        run = db.query(FactoryRun).filter(FactoryRun.id == agent.factory_run_id).first()
        kb = (
            db.query(KnowledgeBase).filter(KnowledgeBase.id == agent.knowledge_base_id).first()
            if agent.knowledge_base_id
            else None
        )
        docs_list: list[dict] = []
        if kb:
            docs = db.query(Document).filter(Document.knowledge_base_id == kb.id).all()
            docs_list = [
                {
                    "id": d.id,
                    "filename": d.original_filename,
                    "file_type": d.file_type,
                    "chunk_count": d.chunk_count,
                    "page_count": d.page_count,
                    "status": d.processing_status,
                }
                for d in docs
            ]

        definition = AgentDefinitionSchema.model_validate(agent.definition)
        version_rows = (
            db.query(AgentVersion)
            .filter(AgentVersion.agent_id == agent.id)
            .order_by(AgentVersion.created_at.asc())
            .all()
        )
        versions: list[AgentVersionItem] = []
        seen_versions: set[str] = set()
        for vr in version_rows:
            if vr.version in seen_versions:
                continue
            seen_versions.add(vr.version)
            versions.append(
                AgentVersionItem(
                    version=vr.version,
                    definition=AgentDefinitionSchema.model_validate(vr.definition),
                    change_summary=vr.change_summary,
                    created_at=vr.created_at,
                )
            )
        if agent.version not in seen_versions:
            versions.append(
                AgentVersionItem(
                    version=agent.version,
                    definition=definition,
                    change_summary="Current active version",
                    created_at=agent.updated_at,
                )
            )

        return AgentDetailResponse(
            id=agent.id,
            factory_run_id=agent.factory_run_id,
            run_code=run.run_code if run else None,
            knowledge_base_id=agent.knowledge_base_id,
            knowledge_base_name=kb.name if kb else None,
            embedding_model=kb.embedding_model if kb else None,
            document_count=kb.document_count if kb else 0,
            chunk_count=kb.chunk_count if kb else 0,
            documents=docs_list,
            name=agent.name,
            description=agent.description,
            version=agent.version,
            quality_score=agent.quality_score,
            status=agent.status,
            definition=definition,
            versions=versions,
            created_at=agent.created_at,
            updated_at=agent.updated_at,
        )
