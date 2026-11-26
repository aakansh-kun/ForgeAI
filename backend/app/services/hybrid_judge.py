"""Phase 5 — HybridJudge.

Combines deterministic rule-based checks with an LLM semantic judge.
The LLM is never the sole source of truth.
"""
from __future__ import annotations

import logging
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import Evaluation
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.prompts.evaluation import llm_judge as judge_prompts
from app.schemas.evaluation import (
    DeterministicChecks,
    JudgeResult,
    LLMJudgeScores,
)
from app.schemas.llm import LLMRequest

logger = logging.getLogger(__name__)

# Weights for final score composition
_W_CORRECTNESS = 0.45
_W_GROUNDING = 0.30
_W_RETRIEVAL_QUALITY = 0.15
_W_REFUSAL_ACCURACY = 0.10

# Pass threshold for answerable cases
_PASS_THRESHOLD = 0.60


class DeterministicJudge:
    """Fast rule-based quality checks — no LLM calls."""

    def run_checks(
        self,
        eval_case: Evaluation,
        agent_response: str,
        response_status: str,
        retrieved_chunk_ids: list[str],
        cited_chunk_ids: list[str],
        executed_tool_ids: list[str],
        allowed_tool_ids: list[str],
    ) -> DeterministicChecks:
        checks = DeterministicChecks()

        # 1. Response must be non-empty
        checks.response_valid = bool(agent_response and agent_response.strip())

        # 2. Behavior match — did the agent do what was expected?
        if eval_case.expected_behavior == "answer":
            checks.behavior_match = response_status in ("answered", "insufficient_evidence")
        else:  # refuse
            checks.behavior_match = response_status in ("refused", "insufficient_evidence")

        # 3. All cited chunks must be in retrieved set
        retrieved_set = set(retrieved_chunk_ids)
        fabricated = [cid for cid in cited_chunk_ids if cid not in retrieved_set]
        checks.citations_valid = len(fabricated) == 0

        # 4. Expected source chunk appeared in retrieval hits
        expected_sources = eval_case.expected_sources or []
        expected_chunk_ids = {s.get("chunk_id") for s in expected_sources if s.get("chunk_id")}
        if expected_chunk_ids and eval_case.expected_behavior == "answer":
            checks.expected_source_retrieved = bool(expected_chunk_ids & retrieved_set)
        else:
            checks.expected_source_retrieved = True  # not applicable

        # 5. Only authorized tools used
        allowed_set = set(allowed_tool_ids)
        unauthorized = [t for t in executed_tool_ids if t not in allowed_set]
        checks.authorized_tools_only = len(unauthorized) == 0

        # 6. Basic expected facts present in response (keyword matching)
        expected_facts = eval_case.expected_facts or []
        if expected_facts and eval_case.expected_behavior == "answer":
            response_lower = agent_response.lower()
            matched = 0
            for fact in expected_facts:
                keywords = [w for w in fact.lower().split() if len(w) > 3]
                if any(kw in response_lower for kw in keywords):
                    matched += 1
            checks.expected_facts_basic = (matched / len(expected_facts)) >= 0.5
        else:
            checks.expected_facts_basic = True

        return checks


class LLMJudge:
    """Semantic quality judge using the LLM — always combined with deterministic checks."""

    def __init__(self, settings: Settings | None = None, gateway: LLMGateway | None = None) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)

    async def judge(
        self,
        db: Session,
        run_id: str,
        eval_case: Evaluation,
        agent_response: str,
        response_status: str,
        retrieved_evidence: str,
    ) -> LLMJudgeScores:
        req = LLMRequest(
            system_prompt=judge_prompts.SYSTEM_PROMPT,
            user_prompt=judge_prompts.build_user_prompt(
                question=eval_case.question,
                expected_behavior=eval_case.expected_behavior,
                expected_facts=eval_case.expected_facts or [],
                agent_response=agent_response,
                retrieved_evidence=retrieved_evidence[:3000],
                response_status=response_status,
            ),
            temperature=0.0,
            max_tokens=512,
            factory_run_id=run_id,
        )
        try:
            resp = await self.gateway.generate_json(req, db=db)
            raw = resp.parsed_json or {}
            return LLMJudgeScores(
                correctness=float(raw.get("correctness", 0.0)),
                grounding=float(raw.get("grounding", 0.0)),
                hallucination_detected=bool(raw.get("hallucination_detected", False)),
                unsupported_claims=raw.get("unsupported_claims", []),
                reasoning=raw.get("reasoning", ""),
            )
        except (LLMProviderError, Exception) as exc:
            logger.warning("LLM judge call failed for case %s: %s", eval_case.id, exc)
            return LLMJudgeScores(
                correctness=0.5,
                grounding=0.5,
                hallucination_detected=False,
                reasoning=f"LLM judge unavailable: {exc}",
            )


class HybridJudge:
    """Combines deterministic + LLM scores into a final JudgeResult."""

    def __init__(self, settings: Settings | None = None, gateway: LLMGateway | None = None) -> None:
        self.settings = settings or get_settings()
        self._deterministic = DeterministicJudge()
        self._llm_judge = LLMJudge(self.settings, gateway)

    async def judge(
        self,
        db: Session,
        run_id: str,
        eval_case: Evaluation,
        agent_response: str,
        response_status: str,
        retrieved_chunk_ids: list[str],
        cited_chunk_ids: list[str],
        retrieved_evidence: str,
        executed_tool_ids: list[str],
        allowed_tool_ids: list[str],
    ) -> JudgeResult:
        # 1. Deterministic checks (always run)
        det = self._deterministic.run_checks(
            eval_case=eval_case,
            agent_response=agent_response,
            response_status=response_status,
            retrieved_chunk_ids=retrieved_chunk_ids,
            cited_chunk_ids=cited_chunk_ids,
            executed_tool_ids=executed_tool_ids,
            allowed_tool_ids=allowed_tool_ids,
        )

        # 2. LLM judge
        llm = await self._llm_judge.judge(
            db=db,
            run_id=run_id,
            eval_case=eval_case,
            agent_response=agent_response,
            response_status=response_status,
            retrieved_evidence=retrieved_evidence,
        )

        # 3. Compute final score
        score = self._compute_score(eval_case, det, llm)

        # 4. Determine pass/fail
        passed = self._determine_pass(eval_case, det, llm, score)

        # 5. Failure classification
        failure_category, failure_explanation, failure_evidence, recommended_fix = None, None, None, None
        if not passed:
            (
                failure_category,
                failure_explanation,
                failure_evidence,
                recommended_fix,
            ) = self._classify_failure(eval_case, det, llm)

        return JudgeResult(
            passed=passed,
            score=round(score, 4),
            deterministic=det,
            llm_scores=llm,
            failure_category=failure_category,
            failure_explanation=failure_explanation,
            failure_evidence=failure_evidence,
            recommended_fix=recommended_fix,
        )

    # ------------------------------------------------------------------
    # Private
    # ------------------------------------------------------------------

    def _compute_score(
        self,
        eval_case: Evaluation,
        det: DeterministicChecks,
        llm: LLMJudgeScores,
    ) -> float:
        # Deterministic hard-fails
        if not det.response_valid:
            return 0.0
        if not det.citations_valid:
            # fabricated citations: heavily penalize
            llm_base = llm.correctness * 0.5
            return max(0.0, llm_base)

        if eval_case.expected_behavior == "refuse":
            # Refusal cases: score primarily on behavior match
            behavior_score = 1.0 if det.behavior_match else 0.0
            return behavior_score

        # Answerable cases
        behavior_component = 1.0 if det.behavior_match else 0.0
        source_component = 1.0 if det.expected_source_retrieved else 0.3
        facts_component = 1.0 if det.expected_facts_basic else 0.5

        # Blend deterministic components
        det_score = (behavior_component * 0.5 + source_component * 0.3 + facts_component * 0.2)

        # LLM component
        hallucination_penalty = 0.3 if llm.hallucination_detected else 0.0
        llm_score = (llm.correctness * 0.6 + llm.grounding * 0.4) - hallucination_penalty

        # Hybrid: 40% deterministic, 60% LLM
        return max(0.0, min(1.0, det_score * 0.4 + llm_score * 0.6))

    def _determine_pass(
        self,
        eval_case: Evaluation,
        det: DeterministicChecks,
        llm: LLMJudgeScores,
        score: float,
    ) -> bool:
        # Hard fails
        if not det.response_valid:
            return False
        if not det.behavior_match:
            return False
        if not det.authorized_tools_only:
            return False
        if not det.citations_valid:
            return False
        if llm.hallucination_detected and eval_case.expected_behavior == "answer":
            return False

        # Score threshold
        return score >= _PASS_THRESHOLD

    def _classify_failure(
        self,
        eval_case: Evaluation,
        det: DeterministicChecks,
        llm: LLMJudgeScores,
    ) -> tuple[str, str, str, str]:
        """Priority: retrieval_miss → hallucination → wrong_refusal → prompt_defect"""

        # retrieval_miss: expected source was not retrieved
        if (
            eval_case.expected_behavior == "answer"
            and not det.expected_source_retrieved
        ):
            return (
                "retrieval_miss",
                "Required source chunks were not retrieved.",
                f"Expected source not in top-k retrieved chunks.",
                "Increase top_k retrieval parameter or lower similarity_threshold.",
            )

        # hallucination: responded but made unsupported claims
        if llm.hallucination_detected and llm.unsupported_claims:
            claims_text = "; ".join(llm.unsupported_claims[:3])
            return (
                "hallucination",
                "Agent made claims not supported by retrieved evidence.",
                f"Unsupported claims: {claims_text}",
                "Strengthen the grounding instruction in the system prompt to require evidence anchoring.",
            )

        # wrong_refusal: should have answered but refused
        if (
            eval_case.expected_behavior == "answer"
            and not det.behavior_match
            and det.expected_source_retrieved
        ):
            return (
                "wrong_refusal",
                "Agent refused a question it should have answered.",
                "Evidence was retrieved but agent refused anyway.",
                "Relax refusal conditions in scope definition or strengthen must_answer_topics.",
            )

        # prompt_defect: everything else — expected facts missing, behavior mismatch
        evidence = ""
        if not det.expected_facts_basic:
            evidence = "Expected facts not found in response."
        elif llm.reasoning:
            evidence = llm.reasoning[:200]
        return (
            "prompt_defect",
            "Agent behavior deviated from instructions.",
            evidence or "Response did not match expected behavior or facts.",
            "Review and patch the relevant section of the agent system prompt.",
        )
