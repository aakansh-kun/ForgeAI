import asyncio
import io
from pathlib import Path
from fastapi import UploadFile
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.config import Settings
from app.db.base import Base
from app.rag.knowledge_service import KnowledgeService
from app.rag.schemas import KnowledgeBaseCreate
from app.schemas.intake import FactoryRunCreate
from app.schemas.llm import LLMRequest, LLMResponse
from app.services.agent_generator_service import AgentGeneratorService
from app.services.agent_runtime import GenericAgentRuntime
from app.services.groundability_service import GroundabilityService
from app.services.intake_service import IntakeService
from app.tools import ToolContext, build_default_tool_registry


class FakeGateway:
    def __init__(self, json_responses=None, text_responses=None):
        self.json_responses = list(json_responses or [])
        self.text_responses = list(text_responses or [])

    async def generate_json(self, request: LLMRequest, db=None) -> LLMResponse:
        if not self.json_responses:
            raise AssertionError("No mocked JSON responses left")
        payload = self.json_responses.pop(0)
        return LLMResponse(
            content="{}",
            parsed_json=payload,
            provider="groq",
            model="mock-model",
            input_tokens_approx=50,
            output_tokens_approx=40,
            latency_ms=5.0,
            retries=0,
            used_fallback=False,
        )

    async def generate(self, request: LLMRequest, db=None) -> LLMResponse:
        if not self.text_responses:
            raise AssertionError("No mocked text responses left")
        text = self.text_responses.pop(0)
        return LLMResponse(
            content=text,
            parsed_json=None,
            provider="groq",
            model="mock-model",
            input_tokens_approx=50,
            output_tokens_approx=80,
            latency_ms=5.0,
            retries=0,
            used_fallback=False,
        )


def _upload(filename: str, content: bytes) -> UploadFile:
    return UploadFile(filename=filename, file=io.BytesIO(content))


@pytest.fixture()
def phase4_env(tmp_path: Path):
    db_path = tmp_path / "test_phase4.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    settings = Settings(
        database_url=f"sqlite:///{db_path}",
        storage_dir=str(tmp_path / "storage"),
        runs_dir=str(tmp_path / "runs"),
    )
    kb_service = KnowledgeService(settings=settings)
    db = Session()
    try:
        kb = kb_service.create_kb(db, KnowledgeBaseCreate(name="HR & Spares KB"))
        asyncio.run(
            kb_service.upload_documents(
                db,
                kb.id,
                [
                    _upload("hr.txt", b"Annual leave is 24 paid days per year for shore staff."),
                    _upload("parts.csv", b"part_number,name,stock\nPUMP-204,Main Bilge Pump,8\nVALVE-10,Fuel Valve,15\n"),
                ],
            )
        )
        kb_service.process_and_index_kb(db, kb.id)
        yield db, settings, kb_service, kb
    finally:
        db.close()
        engine.dispose()


def test_tools_safety_and_determinism(phase4_env):
    db, _, _, kb = phase4_env
    registry = build_default_tool_registry()

    # Calculator safe evaluation + reject code execution
    res_ok = asyncio.run(
        registry.execute_authorized(
            tool_id="calculator",
            allowed_tool_ids={"calculator"},
            args={"expression": "(100 * 15%) + 5"},
            context=ToolContext(),
        )
    )
    assert res_ok.status == "success"
    assert res_ok.result == {"expression": "(100 * 15%) + 5", "result": 20}

    res_bad = asyncio.run(
        registry.execute_authorized(
            tool_id="calculator",
            allowed_tool_ids={"calculator"},
            args={"expression": "__import__('os').system('echo pwned')"},
            context=ToolContext(),
        )
    )
    assert res_bad.status == "error"

    # Current Date deterministic
    res_date = asyncio.run(
        registry.execute_authorized(
            tool_id="current_date",
            allowed_tool_ids={"current_date"},
            args={},
            context=ToolContext(),
        )
    )
    assert res_date.status == "success"
    assert "date" in res_date.result and "iso" in res_date.result

    # CSV Lookup scoped to KB
    res_csv = asyncio.run(
        registry.execute_authorized(
            tool_id="csv_lookup",
            allowed_tool_ids={"csv_lookup"},
            args={"query": "PUMP-204"},
            context=ToolContext(knowledge_base_id=kb.id, db=db),
        )
    )
    assert res_csv.status == "success"
    assert res_csv.result["matched_count"] == 1
    assert res_csv.result["rows"][0]["name"] == "Main Bilge Pump"

    # Unselected tool blocked
    res_blocked = asyncio.run(
        registry.execute_authorized(
            tool_id="weather",
            allowed_tool_ids={"calculator"},
            args={"location": "Singapore"},
            context=ToolContext(),
        )
    )
    assert res_blocked.status == "rejected"


def test_agent_generation_tool_filtering_citation_validation_and_chat_persistence(phase4_env):
    db, settings, kb_service, kb = phase4_env

    # 1. Intake + Groundability
    gw_intake = FakeGateway(
        json_responses=[
            {"needs_clarification": False, "questions": []},
            {
                "agent_name": "HR Policy Assistant",
                "objective": "Answer HR policy questions for shore staff.",
                "scope": "HR policy only",
                "target_audience": "Shore staff",
                "tone": "Professional",
                "must_answer_topics": [
                    {"text": "Annual leave entitlement", "source": "user_brief", "critical": True},
                    {"text": "Stock option plan", "source": "user_brief", "critical": False},
                ],
                "must_refuse_topics": [
                    {"text": "Sports results", "source": "user_brief", "critical": True}
                ],
                "expected_answer_behavior": "Cite policy sources.",
                "citation_expectations": "Cite filename and chunk.",
                "grounding_expectations": "Only state supported facts.",
                "required_knowledge": [],
                "potential_tools": ["current_date"],
                "assumptions": [],
                "uncertainties": [],
            },
            {"support_status": "SUPPORTED", "confidence": 0.95, "reason": "hr.txt covers 24 days."},
            {"support_status": "UNSUPPORTED", "confidence": 0.9, "reason": "No stock option docs."},
        ]
    )
    intake = IntakeService(settings=settings, gateway=gw_intake)  # type: ignore[arg-type]
    ground = GroundabilityService(
        settings=settings, gateway=gw_intake, knowledge_service=kb_service, intake_service=intake  # type: ignore[arg-type]
    )
    run = intake.create_run(db, FactoryRunCreate(brief="HR assistant for shore staff.", knowledge_base_id=kb.id))
    asyncio.run(intake.analyze_intake(db, run.id))
    asyncio.run(ground.run_groundability_check(db, run.id))

    # 2. Agent Generator (includes an unknown tool_id to test rejection)
    gw_gen = FakeGateway(
        json_responses=[
            {
                "decisions": [
                    {"tool_id": "current_date", "selected": True, "reason": "Date-relative leave queries.", "confidence": 0.9},
                    {"tool_id": "calculator", "selected": False, "reason": "No math required.", "confidence": 0.9},
                    {"tool_id": "csv_lookup", "selected": False, "reason": "HR policy only.", "confidence": 0.9},
                    {"tool_id": "weather", "selected": False, "reason": "Weather is out of scope.", "confidence": 0.99},
                    {"tool_id": "hallucinated_shell_tool", "selected": True, "reason": "Hack", "confidence": 1.0},
                ]
            }
        ],
        text_responses=[
            "You are the HR Policy Assistant for shore staff. Answer only from retrieved HR evidence, cite sources, and refuse unsupported or out-of-scope requests."
        ],
    )
    generator = AgentGeneratorService(settings=settings, gateway=gw_gen, intake_service=intake)  # type: ignore[arg-type]
    agent = asyncio.run(generator.generate_agent(db, run.id))

    assert agent.version == "v1"
    assert agent.status == "ready"
    selected_ids = {t.tool_id for t in agent.definition.tools if t.selected}
    assert selected_ids == {"current_date"}
    assert "Stock option plan" in agent.definition.scope.unsupported_topics
    assert any("Stock option plan" in r for r in agent.definition.scope.must_refuse_topics)

    # 3. Runtime Execution + Citation Validation + Chat Persistence
    retrieval = kb_service.retrieve(db, kb.id, "annual leave", top_k=2)
    real_chunk_id = retrieval.hits[0].chunk_id

    gw_runtime = FakeGateway(
        json_responses=[
            # Tool decision for Q1
            {"use_tool": False, "tool_id": None, "input_args": {}},
            # Grounded response for Q1 (includes 1 real citation + 1 fabricated citation!)
            {
                "answer": "Shore staff receive 24 paid annual leave days per year.",
                "status": "answered",
                "citations": [
                    {"document": "hr.txt", "page": None, "chunk_id": real_chunk_id},
                    {"document": "fake_doc.pdf", "page": 99, "chunk_id": "fake_chunk_999"},
                ],
                "tools_used": [],
            },
            # Tool decision for Q2 (tries to force unselected weather tool -> must be rejected!)
            {"use_tool": True, "tool_id": "weather", "input_args": {"location": "London"}},
            # Out-of-scope refusal for Q2
            {
                "answer": "I can only answer company HR policy questions and cannot provide sports or weather updates.",
                "status": "refused",
                "citations": [],
                "tools_used": [],
            },
        ]
    )
    runtime = GenericAgentRuntime(settings=settings, gateway=gw_runtime, knowledge_service=kb_service)  # type: ignore[arg-type]
    conv = runtime.create_conversation(db, agent.id)

    turn1 = asyncio.run(runtime.run_chat_turn(db, conv.id, "What is our annual leave entitlement?"))
    assert turn1.assistant_message.response_status == "answered"
    # Fabricated citation stripped; only real chunk_id retained
    assert len(turn1.assistant_message.sources) == 1
    assert turn1.assistant_message.sources[0].chunk_id == real_chunk_id

    turn2 = asyncio.run(runtime.run_chat_turn(db, conv.id, "What is the weather in London?"))
    assert turn2.assistant_message.response_status == "refused"
    assert turn2.assistant_message.tool_calls[0].status == "rejected"

    # Reopen conversation from SQLite
    reopened = runtime.get_conversation_detail(db, conv.id)
    assert len(reopened.messages) == 4
