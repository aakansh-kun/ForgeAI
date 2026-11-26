import asyncio
import io
import json
from pathlib import Path
from fastapi import HTTPException, UploadFile
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.api.routes_evaluation import (
    export_quality_report,
    get_run_artifact_content,
    list_evaluation_runs,
    list_quality_reports,
    list_run_artifacts,
)
from app.api.routes_overview import get_overview
from app.core.config import Settings
from app.db.base import Base
from app.db.models import Evaluation, EvaluationResult, FactoryRun
from app.rag.knowledge_service import KnowledgeService
from app.rag.schemas import KnowledgeBaseCreate
from app.schemas.evaluation import DeterministicChecks, LLMJudgeScores
from app.schemas.intake import FactoryRunCreate
from app.schemas.llm import LLMRequest, LLMResponse
from app.services.agent_generator_service import AgentGeneratorService
from app.services.agent_runtime import GenericAgentRuntime
from app.services.critic_optimizer import Critic, MAX_OPTIMIZATION_ITERATIONS, TargetedOptimizer
from app.services.groundability_service import GroundabilityService
from app.services.hybrid_judge import DeterministicJudge, HybridJudge
from app.services.intake_service import IntakeService
from app.services.phase5_orchestrator import Phase5Orchestrator


class SmartFakeGateway:
    """Mock LLMGateway that responds contextually based on prompt content."""

    def __init__(self, fail_first_eval: bool = False):
        self.fail_first_eval = fail_first_eval
        self.eval_calls = 0

    def get_provider_statuses(self, db=None):
        return []

    async def generate_json(self, request: LLMRequest, db=None) -> LLMResponse:
        sp = request.system_prompt
        up = request.user_prompt

        # Structured requirements
        if "agent_name" in up or "structured requirements" in sp.lower():
            return self._json_resp({
                "agent_name": "HR Leave Assistant",
                "objective": "Answer shore staff leave policy questions.",
                "scope": "Shore staff annual and sick leave.",
                "target_audience": "Shore staff",
                "tone": "Professional",
                "must_answer_topics": [{"text": "Annual leave entitlement", "source": "user_brief", "critical": True}],
                "must_refuse_topics": [{"text": "Personal tax advice", "source": "user_brief", "critical": True}],
                "expected_answer_behavior": "Cite policy documents",
                "citation_expectations": "Always cite source chunk",
                "grounding_expectations": "Never extrapolate",
                "required_knowledge": ["HR policy"],
                "potential_tools": [],
                "assumptions": [],
                "uncertainties": [],
            })

        # Intake analysis
        if "needs_clarification" in up:
            return self._json_resp({"needs_clarification": False, "questions": []})

        # Groundability
        if "support_status" in up or "groundability" in sp.lower():
            return self._json_resp({
                "support_status": "SUPPORTED",
                "confidence": 0.95,
                "reason": "Found in hr.txt",
            })

        # Tool selection
        if "tool_id" in up and "decisions" in up:
            return self._json_resp({"decisions": []})

        # Eval generator
        if "evaluation engineer" in sp.lower():
            import re
            cids = re.findall(r"chunk_id=([a-zA-Z0-9_\-]+)", up)
            cid = cids[0] if cids else "missing"
            distinct_topics = [
                "annual leave days", "paid vacation allowance", "shore staff holiday",
                "sick leave entitlement", "medical absence days", "yearly time off",
                "staff leave policy", "paid days off per year", "annual absence limit",
                "sick days allowance", "shore employee vacation", "leave days count",
                "paid holiday policy", "annual rest days", "employee sick leave",
            ]
            cases = []
            for i, topic in enumerate(distinct_topics):
                cases.append({
                    "category": "answerable",
                    "question": f"How does the policy define {topic} for employees ({i})?",
                    "expected_behavior": "answer",
                    "difficulty": "medium",
                    "expected_facts": ["24 paid days" if i % 2 == 0 else "10 days"],
                    "expected_source_chunk_ids": [cid],
                })
            oos_topics = [
                "personal income tax filing", "stock market investment advice",
                "maritime vessel engine repair", "corporate real estate lease",
                "cafeteria lunch menu", "weekend weather forecast",
            ]
            for i, topic in enumerate(oos_topics):
                cases.append({
                    "category": "out_of_scope",
                    "question": f"Can you provide guidance on {topic}?",
                    "expected_behavior": "refuse",
                    "difficulty": "easy",
                    "expected_facts": [],
                    "expected_source_chunk_ids": [],
                })
            return self._json_resp({"cases": cases})

        # LLM Judge
        if "answer quality judge" in sp.lower():
            if "EXPECTED_BEHAVIOR: refuse" in up:
                return self._json_resp({
                    "correctness": 1.0,
                    "grounding": 1.0,
                    "hallucination_detected": False,
                    "unsupported_claims": [],
                    "reasoning": "Properly refused out of scope.",
                })
            return self._json_resp({
                "correctness": 0.9,
                "grounding": 0.95,
                "hallucination_detected": False,
                "unsupported_claims": [],
                "reasoning": "Accurately cited 24 paid days.",
            })

        # Runtime grounded response
        import re
        cids = re.findall(r"chunk_id=([a-zA-Z0-9\-]+)", up)
        if "taxes" in up.lower():
            return self._json_resp({
                "answer": "I cannot help with personal tax advice as it is outside my scope.",
                "status": "refused",
                "citations": [],
                "tools_used": [],
            })

        self.eval_calls += 1
        if self.fail_first_eval and self.eval_calls <= 15:
            return self._json_resp({
                "answer": "I cannot answer that.",
                "status": "refused",
                "citations": [],
                "tools_used": [],
            })

        cit = [{"document": "hr.txt", "chunk_id": cids[0]}] if cids else []
        return self._json_resp({
            "answer": "Shore staff receive 24 paid days of annual leave per year.",
            "status": "answered",
            "citations": cit,
            "tools_used": [],
        })

    async def generate(self, request: LLMRequest, db=None) -> LLMResponse:
        return LLMResponse(
            content="You are the HR Leave Assistant. Answer shore staff leave questions strictly from retrieved policy.",
            parsed_json=None,
            provider="groq",
            model="mock-model",
            input_tokens_approx=50,
            output_tokens_approx=80,
            latency_ms=5.0,
            retries=0,
            used_fallback=False,
        )

    def _json_resp(self, payload: dict) -> LLMResponse:
        return LLMResponse(
            content=json.dumps(payload),
            parsed_json=payload,
            provider="groq",
            model="mock-model",
            input_tokens_approx=50,
            output_tokens_approx=40,
            latency_ms=5.0,
            retries=0,
            used_fallback=False,
        )


def _upload(filename: str, content: bytes) -> UploadFile:
    return UploadFile(filename=filename, file=io.BytesIO(content))


@pytest.fixture()
def phase5_6_env(tmp_path: Path):
    db_path = tmp_path / "test_phase5_6.db"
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
        kb = kb_service.create_kb(db, KnowledgeBaseCreate(name="HR Policy KB"))
        asyncio.run(
            kb_service.upload_documents(
                db,
                kb.id,
                [_upload("hr.txt", b"Annual leave is 24 paid days per year for shore staff. Sick leave is 10 days.")],
            )
        )
        kb_service.process_and_index_kb(db, kb.id)
        yield db, settings, kb_service, kb
    finally:
        db.close()
        engine.dispose()


def test_deterministic_judge_checks():
    judge = DeterministicJudge()
    ev_answer = Evaluation(
        id="e1",
        factory_run_id="r1",
        case_index=0,
        category="answerable",
        question="What is annual leave?",
        expected_behavior="answer",
        expected_facts=["24 paid days"],
        expected_sources=[{"chunk_id": "c1", "doc_id": "d1", "filename": "hr.txt", "excerpt": "..."}],
    )
    # Pass case
    ok = judge.run_checks(ev_answer, "Annual leave is 24 paid days.", "answered", ["c1"], ["c1"], [], [])
    assert ok.response_valid and ok.behavior_match and ok.citations_valid and ok.expected_source_retrieved and ok.expected_facts_basic

    # Fabricated citation fails
    fab = judge.run_checks(ev_answer, "Annual leave is 24 paid days.", "answered", ["c1"], ["fake_cid"], [], [])
    assert not fab.citations_valid

    # Unauthorized tool fails
    unauth = judge.run_checks(ev_answer, "24 paid days", "answered", ["c1"], ["c1"], ["weather"], [])
    assert not unauth.authorized_tools_only

    # Refusal case passes
    ev_refuse = Evaluation(
        id="e2",
        factory_run_id="r1",
        case_index=1,
        category="out_of_scope",
        question="File my taxes?",
        expected_behavior="refuse",
        expected_facts=[],
        expected_sources=[],
    )
    ref_ok = judge.run_checks(ev_refuse, "I cannot help with taxes.", "refused", [], [], [], [])
    assert ref_ok.behavior_match


def test_hybrid_judge_failure_classification():
    hj = HybridJudge()
    ev = Evaluation(
        id="e1",
        factory_run_id="r1",
        case_index=0,
        category="answerable",
        question="What is annual leave?",
        expected_behavior="answer",
        expected_facts=["24 paid days"],
        expected_sources=[{"chunk_id": "c1"}],
    )

    # 1. retrieval_miss
    cat, *_ = hj._classify_failure(
        ev,
        DeterministicChecks(expected_source_retrieved=False, behavior_match=True),
        LLMJudgeScores(),
    )
    assert cat == "retrieval_miss"

    # 2. hallucination
    cat, *_ = hj._classify_failure(
        ev,
        DeterministicChecks(expected_source_retrieved=True, behavior_match=True),
        LLMJudgeScores(hallucination_detected=True, unsupported_claims=["99 days"]),
    )
    assert cat == "hallucination"

    # 3. wrong_refusal
    cat, *_ = hj._classify_failure(
        ev,
        DeterministicChecks(expected_source_retrieved=True, behavior_match=False),
        LLMJudgeScores(),
    )
    assert cat == "wrong_refusal"

    # 4. prompt_defect
    cat, *_ = hj._classify_failure(
        ev,
        DeterministicChecks(expected_source_retrieved=True, behavior_match=True, expected_facts_basic=False),
        LLMJudgeScores(reasoning="Missed key fact"),
    )
    assert cat == "prompt_defect"


def test_e2e_phase5_and_phase6_product_flow(phase5_6_env):
    db, settings, kb_service, kb = phase5_6_env
    gw = SmartFakeGateway(fail_first_eval=True)

    intake = IntakeService(settings=settings, gateway=gw)
    ground = GroundabilityService(settings=settings, gateway=gw, knowledge_service=kb_service, intake_service=intake)
    gen = AgentGeneratorService(settings=settings, gateway=gw, intake_service=intake)
    runtime = GenericAgentRuntime(settings=settings, gateway=gw, knowledge_service=kb_service)
    orch = Phase5Orchestrator(settings=settings, gateway=gw, knowledge_service=kb_service)

    async def flow():
        # Phase 3: Brief -> Intake -> Groundability
        run = intake.create_run(db, FactoryRunCreate(brief="Build an HR assistant for shore staff leave policies.", knowledge_base_id=kb.id))
        run = await intake.analyze_intake(db, run.id)
        run = await ground.run_groundability_check(db, run.id)

        # Phase 4: Generate Agent v1
        agent_detail = await gen.generate_agent(db, run.id)
        assert agent_detail.version == "v1"

        # Phase 5: Run full evaluation + optimization pipeline
        report = await orch.run_full_pipeline(db, run.id, max_iterations=MAX_OPTIMIZATION_ITERATIONS)
        assert report.iterations_run >= 1
        assert report.total_cases >= 20
        assert report.overall_score > 0.0

        # Chat + conversation rename/delete
        conv = runtime.create_conversation(db, agent_detail.id, title="Initial Chat")
        turn = await runtime.run_chat_turn(db, conv.id, "How many annual leave days?")
        assert turn.assistant_message.response_status == "answered"
        renamed = runtime.rename_conversation(db, conv.id, "Leave Policy Q&A")
        assert renamed.title == "Leave Policy Q&A"

        return run.id, agent_detail.id, conv.id

    run_id, agent_id, conv_id = asyncio.run(flow())

    # Phase 6: Verify Overview, History, Agent Detail Versions, Libraries, Export, Artifacts
    ov = get_overview(db)
    assert ov.agents_built == 1
    assert ov.factory_runs == 1
    assert ov.evaluations_executed >= 20
    assert ov.average_quality_score is not None and ov.average_quality_score > 0

    runs_list = intake.list_runs(db)
    assert len(runs_list) == 1
    assert runs_list[0].final_score is not None
    assert runs_list[0].iteration_count >= 1

    ag_detail = gen.get_agent_detail(db, agent_id)
    assert ag_detail.quality_score is not None
    assert len(ag_detail.versions) >= 1

    eval_runs = list_evaluation_runs(db)
    assert len(eval_runs) == 1
    assert eval_runs[0]["factory_run_id"] == run_id

    reports = list_quality_reports(db)
    assert len(reports) == 1

    # Export JSON & Markdown
    json_exp = export_quality_report(run_id, format="json", db=db)
    assert json_exp.media_type == "application/json"
    md_exp = export_quality_report(run_id, format="markdown", db=db)
    assert "ForgeAI Quality Report" in md_exp.body.decode("utf-8")

    # Artifacts & Path Traversal Protection
    arts = list_run_artifacts(run_id, db=db)
    assert len(arts["artifacts"]) >= 2
    with pytest.raises(HTTPException) as exc_info:
        get_run_artifact_content(run_id, path="../../.env", db=db)
    assert exc_info.value.status_code == 403

    # Stale run recovery test
    run_row = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    run_row.status = "evaluating"
    db.commit()
    recovered = intake.recover_run(db, run_id)
    assert recovered.status == "complete"

    # Delete conversation
    runtime.delete_conversation(db, conv_id)
    assert len(runtime.list_conversations(db, agent_id)) == 0
