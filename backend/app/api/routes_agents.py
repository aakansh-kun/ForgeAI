import asyncio
from functools import lru_cache
import json
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.api.routes_factory import get_intake_service
from app.api.routes_knowledge import get_knowledge_service
from app.db.session import get_db
from app.rag.knowledge_service import KnowledgeService
from app.schemas.agent import (
    AgentDetailResponse,
    AgentSummaryResponse,
    ChatRequest,
    ChatTurnResponse,
    ConversationCreateRequest,
    ConversationDetailResponse,
    ConversationResponse,
    ConversationUpdateRequest,
)
from app.services.agent_generator_service import AgentGeneratorService
from app.services.agent_runtime import GenericAgentRuntime
from app.services.intake_service import IntakeError, IntakeService

router = APIRouter(prefix="/api", tags=["agents-and-chat"])


@lru_cache
def get_agent_generator(
    intake_service: IntakeService = Depends(get_intake_service),
) -> AgentGeneratorService:
    return AgentGeneratorService(intake_service=intake_service)


def get_agent_runtime(
    knowledge_service: KnowledgeService = Depends(get_knowledge_service),
) -> GenericAgentRuntime:
    return GenericAgentRuntime(knowledge_service=knowledge_service)


def _raise_http(exc: IntakeError) -> None:
    raise HTTPException(status_code=exc.status_code, detail=exc.message)


@router.post("/factory-runs/{run_id}/generate-agent", response_model=AgentDetailResponse)
async def generate_agent(
    run_id: str,
    db: Session = Depends(get_db),
    generator: AgentGeneratorService = Depends(get_agent_generator),
) -> AgentDetailResponse:
    try:
        return await generator.generate_agent(db, run_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/factory-runs/{run_id}/generate-agent-stream")
async def generate_agent_stream(
    run_id: str,
    db: Session = Depends(get_db),
    generator: AgentGeneratorService = Depends(get_agent_generator),
):
    queue: asyncio.Queue[dict | None] = asyncio.Queue()

    def on_progress(event: dict) -> None:
        queue.put_nowait(event)

    async def runner() -> None:
        try:
            agent = await generator.generate_agent(db, run_id, progress_callback=on_progress)
            queue.put_nowait({"stage": "done", "status": "completed", "agent": agent.model_dump(mode="json")})
        except IntakeError as exc:
            queue.put_nowait({"stage": "error", "status": "failed", "message": exc.message})
        except Exception as exc:
            queue.put_nowait({"stage": "error", "status": "failed", "message": str(exc)})
        finally:
            queue.put_nowait(None)

    async def event_stream():
        task = asyncio.create_task(runner())
        try:
            while True:
                item = await queue.get()
                if item is None:
                    break
                yield f"data: {json.dumps(item)}\n\n"
        finally:
            if not task.done():
                task.cancel()

    return StreamingResponse(event_stream(), media_type="text/event-stream")


@router.get("/agents", response_model=list[AgentSummaryResponse])
def list_agents(
    db: Session = Depends(get_db),
    generator: AgentGeneratorService = Depends(get_agent_generator),
) -> list[AgentSummaryResponse]:
    return generator.list_agents(db)


@router.get("/agents/{agent_id}", response_model=AgentDetailResponse)
def get_agent_detail(
    agent_id: str,
    db: Session = Depends(get_db),
    generator: AgentGeneratorService = Depends(get_agent_generator),
) -> AgentDetailResponse:
    try:
        return generator.get_agent_detail(db, agent_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.get("/agents/{agent_id}/conversations", response_model=list[ConversationResponse])
def list_agent_conversations(
    agent_id: str,
    db: Session = Depends(get_db),
    runtime: GenericAgentRuntime = Depends(get_agent_runtime),
) -> list[ConversationResponse]:
    try:
        return runtime.list_conversations(db, agent_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/agents/{agent_id}/conversations", response_model=ConversationResponse, status_code=201)
def create_agent_conversation(
    agent_id: str,
    payload: ConversationCreateRequest | None = None,
    db: Session = Depends(get_db),
    runtime: GenericAgentRuntime = Depends(get_agent_runtime),
) -> ConversationResponse:
    try:
        return runtime.create_conversation(db, agent_id, title=(payload.title if payload else None))
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.get("/conversations/{conversation_id}", response_model=ConversationDetailResponse)
def get_conversation_detail(
    conversation_id: str,
    db: Session = Depends(get_db),
    runtime: GenericAgentRuntime = Depends(get_agent_runtime),
) -> ConversationDetailResponse:
    try:
        return runtime.get_conversation_detail(db, conversation_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.patch("/conversations/{conversation_id}", response_model=ConversationResponse)
def rename_conversation(
    conversation_id: str,
    payload: ConversationUpdateRequest,
    db: Session = Depends(get_db),
    runtime: GenericAgentRuntime = Depends(get_agent_runtime),
) -> ConversationResponse:
    try:
        return runtime.rename_conversation(db, conversation_id, payload.title)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.delete("/conversations/{conversation_id}", status_code=204)
def delete_conversation(
    conversation_id: str,
    db: Session = Depends(get_db),
    runtime: GenericAgentRuntime = Depends(get_agent_runtime),
) -> None:
    try:
        runtime.delete_conversation(db, conversation_id)
    except IntakeError as exc:
        _raise_http(exc)
        raise


@router.post("/conversations/{conversation_id}/messages", response_model=ChatTurnResponse)
async def send_chat_message(
    conversation_id: str,
    payload: ChatRequest,
    db: Session = Depends(get_db),
    runtime: GenericAgentRuntime = Depends(get_agent_runtime),
) -> ChatTurnResponse:
    try:
        return await runtime.run_chat_turn(db, conversation_id, payload.message)
    except IntakeError as exc:
        _raise_http(exc)
        raise
