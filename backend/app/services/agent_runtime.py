import json
import logging
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import Agent, Conversation, Message
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts.runtime import grounded_response, tool_decision
from app.rag.knowledge_service import KnowledgeError, KnowledgeService
from app.schemas.agent import (
    AgentDefinitionSchema,
    AgentResponsePayload,
    ChatTurnResponse,
    CitationItem,
    ConversationDetailResponse,
    ConversationResponse,
    MessageResponse,
    RetrievalTraceSchema,
    ToolInvocationTrace,
)
from app.schemas.llm import LLMRequest
from app.services.intake_service import IntakeError
from app.tools import ToolContext, ToolRegistry, build_default_tool_registry

logger = logging.getLogger(__name__)


class _ToolDecisionOutput(BaseModel):
    use_tool: bool = False
    tool_id: str | None = None
    input_args: dict = Field(default_factory=dict)


class GenericAgentRuntime:
    """
    Single generic runtime capable of executing ANY ForgeAI declarative AgentDefinition.
    Enforces scope, RAG grounding, strict tool allowlisting, and citation validation.
    """

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
        knowledge_service: KnowledgeService | None = None,
        tool_registry: ToolRegistry | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.knowledge_service = knowledge_service or KnowledgeService(self.settings)
        self.tool_registry = tool_registry or build_default_tool_registry()

    async def eval_execute(
        self,
        db: Session,
        agent: Agent,
        definition: AgentDefinitionSchema,
        question: str,
    ) -> dict:
        """Execute agent for an eval question without persisting to any conversation.

        Returns dict with: answer, status, retrieved_chunk_ids, cited_chunk_ids,
        retrieved_evidence, executed_tool_ids.
        """
        clean_msg = question.strip()

        # 1. RAG Retrieval
        retrieved_hits = []
        if definition.retrieval.enabled and definition.retrieval.knowledge_base_id:
            try:
                retrieval = self.knowledge_service.retrieve(
                    db,
                    definition.retrieval.knowledge_base_id,
                    clean_msg,
                    top_k=definition.retrieval.top_k,
                    similarity_threshold=definition.retrieval.similarity_threshold,
                )
                retrieved_hits = retrieval.hits
            except Exception as exc:
                logger.warning("RAG retrieval warning during eval: %s", exc)

        retrieved_map = {h.chunk_id: h for h in retrieved_hits}
        rag_preview = "\n\n".join(
            f"[chunk_id={h.chunk_id} | {h.filename}"
            + (f" | Page {h.page_number}" if h.page_number is not None else "")
            + f" | Score {h.score:.2f}]\n{h.text}"
            for h in retrieved_hits
        )

        # 2. Tool Decision & Execution
        from app.prompts.runtime import tool_decision
        allowed_tool_ids = {t.tool_id for t in definition.tools if t.selected and self.tool_registry.has_tool(t.tool_id)}
        tool_traces: list[ToolInvocationTrace] = []

        if allowed_tool_ids:
            authorized_meta = [
                m.model_dump()
                for m in self.tool_registry.list_metadata()
                if m.tool_id in allowed_tool_ids
            ]
            try:
                td_req = LLMRequest(
                    system_prompt=tool_decision.SYSTEM_PROMPT,
                    user_prompt=tool_decision.build_user_prompt(
                        agent_objective=definition.behavior.objective,
                        authorized_tools_json=json.dumps(authorized_meta, indent=2),
                        user_message=clean_msg,
                        rag_preview=rag_preview[:1500],
                    ),
                    temperature=0.0,
                    max_tokens=300,
                    factory_run_id=agent.factory_run_id,
                )
                td_resp = await self.gateway.generate_json(td_req, db=db)
                td = _ToolDecisionOutput.model_validate(td_resp.parsed_json)
                if td.use_tool and td.tool_id:
                    from app.tools import ToolContext
                    trace = await self.tool_registry.execute_authorized(
                        tool_id=td.tool_id,
                        allowed_tool_ids=allowed_tool_ids,
                        args=td.input_args,
                        context=ToolContext(
                            knowledge_base_id=definition.retrieval.knowledge_base_id,
                            db=db,
                        ),
                    )
                    tool_traces.append(trace)
            except Exception as exc:
                logger.warning("Tool decision failed in eval: %s", exc)

        tool_results_block = ""
        if tool_traces:
            tool_results_block = json.dumps([t.model_dump() for t in tool_traces], indent=2)

        # 3. Grounded LLM Execution
        from app.prompts.runtime import grounded_response
        chat_req = LLMRequest(
            system_prompt=grounded_response.SYSTEM_PROMPT,
            user_prompt=grounded_response.build_user_prompt(
                agent_system_prompt=definition.behavior.system_prompt,
                conversation_history="",
                user_message=clean_msg,
                evidence_block=rag_preview,
                tool_results_block=tool_results_block,
            ),
            temperature=definition.model.temperature,
            max_tokens=definition.model.max_output_tokens,
            factory_run_id=agent.factory_run_id,
        )
        llm_resp = await self.gateway.generate_json(chat_req, db=db)
        parsed_payload = await self._parse_with_repair(
            db, agent.factory_run_id, llm_resp.parsed_json, AgentResponsePayload
        )

        # 4. Citation Validation
        valid_citations = self._validate_citations(parsed_payload.citations, retrieved_map)
        cited_chunk_ids = [c.chunk_id for c in valid_citations]
        executed_tool_ids = [t.tool_id for t in tool_traces if t.status == "success"]

        return {
            "answer": parsed_payload.answer,
            "status": parsed_payload.status,
            "retrieved_chunk_ids": [h.chunk_id for h in retrieved_hits],
            "cited_chunk_ids": cited_chunk_ids,
            "retrieved_evidence": rag_preview,
            "executed_tool_ids": executed_tool_ids,
        }

    def create_conversation(
        self,
        db: Session,
        agent_id: str,
        title: str | None = None,
    ) -> ConversationResponse:
        agent = db.query(Agent).filter(Agent.id == agent_id).first()
        if not agent:
            raise IntakeError(f"Agent '{agent_id}' not found.", status_code=404)

        conv = Conversation(
            agent_id=agent.id,
            title=(title or "New Conversation").strip()[:120] or "New Conversation",
        )
        db.add(conv)
        db.commit()
        db.refresh(conv)
        return ConversationResponse(
            id=conv.id,
            agent_id=conv.agent_id,
            title=conv.title,
            created_at=conv.created_at,
            updated_at=conv.updated_at,
        )

    def list_conversations(self, db: Session, agent_id: str) -> list[ConversationResponse]:
        agent = db.query(Agent).filter(Agent.id == agent_id).first()
        if not agent:
            raise IntakeError(f"Agent '{agent_id}' not found.", status_code=404)
        rows = (
            db.query(Conversation)
            .filter(Conversation.agent_id == agent_id)
            .order_by(Conversation.updated_at.desc())
            .all()
        )
        return [
            ConversationResponse(
                id=c.id,
                agent_id=c.agent_id,
                title=c.title,
                created_at=c.created_at,
                updated_at=c.updated_at,
            )
            for c in rows
        ]

    def _msg_to_schema(self, m: Message) -> MessageResponse:
        sources = [CitationItem.model_validate(s) for s in (m.sources or [])]
        tools = [ToolInvocationTrace.model_validate(t) for t in (m.tool_calls or [])]
        r_trace = RetrievalTraceSchema.model_validate(m.retrieval_trace) if m.retrieval_trace else None
        return MessageResponse(
            id=m.id,
            conversation_id=m.conversation_id,
            role=m.role,
            content=m.content,
            response_status=m.response_status,
            sources=sources,
            tool_calls=tools,
            retrieval_trace=r_trace,
            provider_meta=m.provider_meta,
            created_at=m.created_at,
        )

    def get_conversation_detail(self, db: Session, conversation_id: str) -> ConversationDetailResponse:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            raise IntakeError(f"Conversation '{conversation_id}' not found.", status_code=404)

        msgs = (
            db.query(Message)
            .filter(Message.conversation_id == conversation_id)
            .order_by(Message.created_at.asc())
            .all()
        )
        return ConversationDetailResponse(
            conversation=ConversationResponse(
                id=conv.id,
                agent_id=conv.agent_id,
                title=conv.title,
                created_at=conv.created_at,
                updated_at=conv.updated_at,
            ),
            messages=[self._msg_to_schema(m) for m in msgs],
        )

    def rename_conversation(self, db: Session, conversation_id: str, title: str) -> ConversationResponse:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            raise IntakeError(f"Conversation '{conversation_id}' not found.", status_code=404)
        clean_title = title.strip()[:120]
        if not clean_title:
            raise IntakeError("Conversation title cannot be empty.", status_code=400)
        conv.title = clean_title
        db.commit()
        db.refresh(conv)
        return ConversationResponse(
            id=conv.id,
            agent_id=conv.agent_id,
            title=conv.title,
            created_at=conv.created_at,
            updated_at=conv.updated_at,
        )

    def delete_conversation(self, db: Session, conversation_id: str) -> None:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            raise IntakeError(f"Conversation '{conversation_id}' not found.", status_code=404)
        db.delete(conv)
        db.commit()

    async def _parse_with_repair(
        self,
        db: Session,
        run_id: str | None,
        raw_json: dict | list | None,
        schema_cls: type[BaseModel],
    ):
        try:
            return schema_cls.model_validate(raw_json)
        except ValidationError as exc:
            logger.warning("Runtime structured validation failed for %s; repairing: %s", schema_cls.__name__, exc)
            repair_req = LLMRequest(
                system_prompt="Repair the JSON to match the schema strictly. Output valid JSON only.",
                user_prompt=(
                    f"Errors:\n{exc}\n\nOriginal:\n{json.dumps(raw_json, default=str)}\n\n"
                    f"Schema:\n{json.dumps(schema_cls.model_json_schema(), indent=2)}"
                ),
                temperature=0.0,
                max_tokens=1536,
                factory_run_id=run_id,
            )
            repaired = await self.gateway.generate_json(repair_req, db=db)
            return schema_cls.model_validate(repaired.parsed_json)

    def _validate_citations(
        self,
        raw_citations: list[CitationItem],
        retrieved_map: dict,
    ) -> list[CitationItem]:
        """Accept ONLY citations whose chunk_id exists in the retrieved chunks."""
        validated: list[CitationItem] = []
        seen: set[str] = set()
        for cit in raw_citations:
            hit = retrieved_map.get(cit.chunk_id)
            if not hit:
                logger.warning("Citation validation rejected fabricated chunk_id '%s'", cit.chunk_id)
                continue
            if cit.chunk_id in seen:
                continue
            seen.add(cit.chunk_id)
            validated.append(
                CitationItem(
                    document=hit.filename,
                    document_id=hit.document_id,
                    page=hit.page_number,
                    section_title=hit.section_title,
                    row_number=hit.row_number,
                    chunk_id=hit.chunk_id,
                    retrieval_score=hit.score,
                    excerpt=hit.text,
                )
            )
        return validated

    async def run_chat_turn(
        self,
        db: Session,
        conversation_id: str,
        user_message: str,
    ) -> ChatTurnResponse:
        conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
        if not conv:
            raise IntakeError(f"Conversation '{conversation_id}' not found.", status_code=404)

        agent = db.query(Agent).filter(Agent.id == conv.agent_id).first()
        if not agent:
            raise IntakeError("Associated agent not found.", status_code=404)

        definition = AgentDefinitionSchema.model_validate(agent.definition)
        clean_msg = user_message.strip()
        if not clean_msg:
            raise IntakeError("Message cannot be empty.", status_code=400)

        # Persist user message
        user_row = Message(
            conversation_id=conv.id,
            role="user",
            content=clean_msg,
        )
        db.add(user_row)
        if conv.title == "New Conversation":
            conv.title = (clean_msg[:48] + "...") if len(clean_msg) > 48 else clean_msg
        db.commit()
        db.refresh(user_row)

        # 1. RAG Retrieval
        retrieved_hits = []
        if definition.retrieval.enabled and definition.retrieval.knowledge_base_id:
            try:
                retrieval = self.knowledge_service.retrieve(
                    db,
                    definition.retrieval.knowledge_base_id,
                    clean_msg,
                    top_k=definition.retrieval.top_k,
                    similarity_threshold=definition.retrieval.similarity_threshold,
                )
                retrieved_hits = retrieval.hits
            except KnowledgeError as exc:
                logger.warning("RAG retrieval warning during chat: %s", exc.message)

        retrieved_map = {h.chunk_id: h for h in retrieved_hits}
        retrieval_trace = RetrievalTraceSchema(
            query=clean_msg,
            top_k=definition.retrieval.top_k,
            similarity_threshold=definition.retrieval.similarity_threshold,
            total_hits=len(retrieved_hits),
            chunk_ids=[h.chunk_id for h in retrieved_hits],
            sources=[
                {
                    "chunk_id": h.chunk_id,
                    "filename": h.filename,
                    "page_number": h.page_number,
                    "score": h.score,
                }
                for h in retrieved_hits
            ],
        )

        rag_preview = "\n\n".join(
            f"[chunk_id={h.chunk_id} | {h.filename}"
            + (f" | Page {h.page_number}" if h.page_number is not None else "")
            + (f" | Row {h.row_number}" if h.row_number is not None else "")
            + f" | Score {h.score:.2f}]\n{h.text}"
            for h in retrieved_hits
        )

        # 2. Authorized Tool Decision & Execution
        allowed_tool_ids = {t.tool_id for t in definition.tools if t.selected and self.tool_registry.has_tool(t.tool_id)}
        tool_traces: list[ToolInvocationTrace] = []

        if allowed_tool_ids:
            authorized_meta = [
                m.model_dump()
                for m in self.tool_registry.list_metadata()
                if m.tool_id in allowed_tool_ids
            ]
            try:
                td_req = LLMRequest(
                    system_prompt=tool_decision.SYSTEM_PROMPT,
                    user_prompt=tool_decision.build_user_prompt(
                        agent_objective=definition.behavior.objective,
                        authorized_tools_json=json.dumps(authorized_meta, indent=2),
                        user_message=clean_msg,
                        rag_preview=rag_preview[:1500],
                    ),
                    temperature=0.0,
                    max_tokens=300,
                    factory_run_id=agent.factory_run_id,
                )
                td_resp = await self.gateway.generate_json(td_req, db=db)
                td = _ToolDecisionOutput.model_validate(td_resp.parsed_json)
                if td.use_tool and td.tool_id:
                    trace = await self.tool_registry.execute_authorized(
                        tool_id=td.tool_id,
                        allowed_tool_ids=allowed_tool_ids,
                        args=td.input_args,
                        context=ToolContext(
                            knowledge_base_id=definition.retrieval.knowledge_base_id,
                            db=db,
                        ),
                    )
                    tool_traces.append(trace)
            except Exception as exc:
                logger.warning("Tool decision step failed gracefully: %s", exc)

        tool_results_block = ""
        if tool_traces:
            tool_results_block = json.dumps([t.model_dump() for t in tool_traces], indent=2)

        # 3. Recent conversation history
        prior_msgs = (
            db.query(Message)
            .filter(Message.conversation_id == conv.id, Message.id != user_row.id)
            .order_by(Message.created_at.desc())
            .limit(6)
            .all()
        )
        prior_msgs.reverse()
        history_text = "\n".join(f"{m.role.upper()}: {m.content}" for m in prior_msgs)

        # 4. Grounded LLM Execution
        try:
            chat_req = LLMRequest(
                system_prompt=grounded_response.SYSTEM_PROMPT,
                user_prompt=grounded_response.build_user_prompt(
                    agent_system_prompt=definition.behavior.system_prompt,
                    conversation_history=history_text,
                    user_message=clean_msg,
                    evidence_block=rag_preview,
                    tool_results_block=tool_results_block,
                ),
                temperature=definition.model.temperature,
                max_tokens=definition.model.max_output_tokens,
                factory_run_id=agent.factory_run_id,
            )
            llm_resp = await self.gateway.generate_json(chat_req, db=db)
            parsed_payload = await self._parse_with_repair(
                db, agent.factory_run_id, llm_resp.parsed_json, AgentResponsePayload
            )
        except (LLMProviderError, ValidationError, Exception) as exc:
            raise IntakeError(f"Agent execution failed: {exc}", status_code=502) from exc

        # 5. Citation Validation
        valid_citations = self._validate_citations(parsed_payload.citations, retrieved_map)

        # Ensure tools_used only lists actually executed tools
        executed_tool_ids = [t.tool_id for t in tool_traces if t.status == "success"]

        assistant_row = Message(
            conversation_id=conv.id,
            role="assistant",
            content=parsed_payload.answer,
            response_status=parsed_payload.status,
            sources=[c.model_dump() for c in valid_citations],
            tool_calls=[t.model_dump() for t in tool_traces],
            retrieval_trace=retrieval_trace.model_dump(),
            provider_meta={
                "provider": llm_resp.provider,
                "model": llm_resp.model,
                "latency_ms": llm_resp.latency_ms,
                "used_fallback": llm_resp.used_fallback,
                "tools_used": executed_tool_ids,
            },
        )
        db.add(assistant_row)
        db.commit()
        db.refresh(assistant_row)
        db.refresh(conv)

        return ChatTurnResponse(
            conversation=ConversationResponse(
                id=conv.id,
                agent_id=conv.agent_id,
                title=conv.title,
                created_at=conv.created_at,
                updated_at=conv.updated_at,
            ),
            user_message=self._msg_to_schema(user_row),
            assistant_message=self._msg_to_schema(assistant_row),
        )
