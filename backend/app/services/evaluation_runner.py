"""Phase 5 — EvaluationRunner.

Runs all eval cases through GenericAgentRuntime concurrently,
captures agent responses, and persists EvaluationResult rows.
"""
from __future__ import annotations

import asyncio
import json
import logging
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import Agent, Evaluation, EvaluationResult, Iteration, FactoryRun
from app.llm.base import LLMProviderError
from app.llm.gateway import LLMGateway
from app.rag.knowledge_service import KnowledgeService
from app.schemas.agent import AgentDefinitionSchema
from app.schemas.evaluation import JudgeResult
from app.services.agent_runtime import GenericAgentRuntime
from app.services.hybrid_judge import HybridJudge
from app.services.intake_service import IntakeError
from app.tools import build_default_tool_registry

logger = logging.getLogger(__name__)

_PROVIDER_ERRORS = (LLMProviderError, asyncio.TimeoutError, ConnectionError)


class _CaseRunResult:
    """Raw result of running one eval case through the runtime."""
    def __init__(
        self,
        eval_case: Evaluation,
        agent_response: str,
        response_status: str,
        retrieved_chunk_ids: list[str],
        cited_chunk_ids: list[str],
        retrieved_evidence: str,
        executed_tool_ids: list[str],
        error: str | None = None,
        is_provider_error: bool = False,
    ) -> None:
        self.eval_case = eval_case
        self.agent_response = agent_response
        self.response_status = response_status
        self.retrieved_chunk_ids = retrieved_chunk_ids
        self.cited_chunk_ids = cited_chunk_ids
        self.retrieved_evidence = retrieved_evidence
        self.executed_tool_ids = executed_tool_ids
        self.error = error
        self.is_provider_error = is_provider_error


class EvaluationRunner:
    """Runs eval cases and judges them, produces an Iteration scorecard."""

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
        knowledge_service: KnowledgeService | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.knowledge_service = knowledge_service or KnowledgeService(self.settings)
        self.tool_registry = build_default_tool_registry()
        self.judge = HybridJudge(self.settings, self.gateway)
        self._semaphore = asyncio.Semaphore(self.settings.eval_max_concurrency)

    async def run_iteration(
        self,
        db: Session,
        run_id: str,
        agent: Agent,
        iteration_number: int,
        progress_callback: Any | None = None,
    ) -> Iteration:
        """Run all eval cases for this run against the given agent, return Iteration."""
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)

        cases = (
            db.query(Evaluation)
            .filter(Evaluation.factory_run_id == run_id)
            .order_by(Evaluation.case_index)
            .all()
        )
        if not cases:
            raise IntakeError("No eval cases found for this run.", status_code=400)

        definition = AgentDefinitionSchema.model_validate(agent.definition)
        allowed_tool_ids = [
            t.tool_id for t in definition.tools if t.selected
        ]

        # Create the iteration row first
        iteration = Iteration(
            factory_run_id=run_id,
            agent_id=agent.id,
            agent_version=agent.version,
            iteration_number=iteration_number,
            overall_score=0.0,
            correctness_score=0.0,
            grounding_score=0.0,
            retrieval_quality_score=0.0,
            refusal_accuracy_score=0.0,
            passed_count=0,
            failed_count=0,
            evaluation_error_count=0,
        )
        db.add(iteration)
        db.commit()
        db.refresh(iteration)

        # Run cases concurrently
        tasks = [
            self._run_one_case(db, run, agent, definition, case, iteration.id, progress_callback, i, len(cases))
            for i, case in enumerate(cases)
        ]
        judge_results: list[tuple[Evaluation, _CaseRunResult, JudgeResult | None]] = await asyncio.gather(*tasks)

        # Aggregate scores
        correctness_scores: list[float] = []
        grounding_scores: list[float] = []
        retrieval_quality: list[float] = []
        refusal_accuracy: list[float] = []
        passed = 0
        failed = 0
        errors = 0

        for eval_case, run_result, judge_result in judge_results:
            if run_result.is_provider_error or judge_result is None:
                errors += 1
                # Persist an error result
                er = EvaluationResult(
                    evaluation_id=eval_case.id,
                    iteration_id=iteration.id,
                    passed=False,
                    score=0.0,
                    agent_response=run_result.error or "Provider error",
                    retrieved_sources=[],
                    deterministic_checks=None,
                    judge_scores=None,
                    failure_category="evaluation_error",
                    failure_explanation=run_result.error,
                )
                db.add(er)
                continue

            # Retrieve source info
            retrieved_sources = [
                {"chunk_id": cid} for cid in run_result.retrieved_chunk_ids
            ]

            er = EvaluationResult(
                evaluation_id=eval_case.id,
                iteration_id=iteration.id,
                passed=judge_result.passed,
                score=judge_result.score,
                agent_response=run_result.agent_response,
                retrieved_sources=retrieved_sources,
                deterministic_checks=judge_result.deterministic.model_dump(),
                judge_scores=judge_result.llm_scores.model_dump(),
                failure_category=judge_result.failure_category,
                failure_explanation=judge_result.failure_explanation,
                failure_evidence=judge_result.failure_evidence,
                recommended_fix=judge_result.recommended_fix,
            )
            db.add(er)

            if judge_result.passed:
                passed += 1
            else:
                failed += 1

            # Dimension scores
            correctness_scores.append(judge_result.llm_scores.correctness)
            grounding_scores.append(judge_result.llm_scores.grounding)
            retrieval_q = 1.0 if judge_result.deterministic.expected_source_retrieved else 0.0
            retrieval_quality.append(retrieval_q)
            if eval_case.expected_behavior == "refuse":
                refusal_acc = 1.0 if judge_result.deterministic.behavior_match else 0.0
                refusal_accuracy.append(refusal_acc)

        db.commit()

        # Update iteration scorecard
        total = max(1, passed + failed + errors)
        overall = (passed / total) if total else 0.0
        avg = lambda lst: (sum(lst) / len(lst)) if lst else 0.0

        iteration.overall_score = round(overall, 4)
        iteration.correctness_score = round(avg(correctness_scores), 4)
        iteration.grounding_score = round(avg(grounding_scores), 4)
        iteration.retrieval_quality_score = round(avg(retrieval_quality), 4)
        iteration.refusal_accuracy_score = round(avg(refusal_accuracy), 4) if refusal_accuracy else 1.0
        iteration.passed_count = passed
        iteration.failed_count = failed
        iteration.evaluation_error_count = errors
        db.commit()
        db.refresh(iteration)

        # Write artifact
        self._write_artifact(run, iteration, judge_results)

        return iteration

    async def _run_one_case(
        self,
        db: Session,
        run: FactoryRun,
        agent: Agent,
        definition: AgentDefinitionSchema,
        eval_case: Evaluation,
        iteration_id: str,
        progress_callback: Any | None,
        idx: int,
        total: int,
    ) -> tuple[Evaluation, _CaseRunResult, JudgeResult | None]:
        async with self._semaphore:
            if progress_callback:
                await progress_callback(f"evaluating {idx+1}/{total}: {eval_case.question[:60]}...")

            run_result = await self._execute_case(db, run, agent, definition, eval_case)

            if run_result.is_provider_error:
                return eval_case, run_result, None

            # Judge
            judge_result = await self.judge.judge(
                db=db,
                run_id=run.id,
                eval_case=eval_case,
                agent_response=run_result.agent_response,
                response_status=run_result.response_status,
                retrieved_chunk_ids=run_result.retrieved_chunk_ids,
                cited_chunk_ids=run_result.cited_chunk_ids,
                retrieved_evidence=run_result.retrieved_evidence,
                executed_tool_ids=run_result.executed_tool_ids,
                allowed_tool_ids=[t.tool_id for t in definition.tools if t.selected],
            )
            return eval_case, run_result, judge_result

    async def _execute_case(
        self,
        db: Session,
        run: FactoryRun,
        agent: Agent,
        definition: AgentDefinitionSchema,
        eval_case: Evaluation,
    ) -> _CaseRunResult:
        """Execute agent for one eval question, without persisting to conversation."""
        try:
            runtime = GenericAgentRuntime(
                settings=self.settings,
                gateway=self.gateway,
                knowledge_service=self.knowledge_service,
                tool_registry=self.tool_registry,
            )

            # Use the _eval_execute method (runs agent without persisting conversation)
            result = await runtime.eval_execute(
                db=db,
                agent=agent,
                definition=definition,
                question=eval_case.question,
            )
            return _CaseRunResult(
                eval_case=eval_case,
                agent_response=result["answer"],
                response_status=result["status"],
                retrieved_chunk_ids=result["retrieved_chunk_ids"],
                cited_chunk_ids=result["cited_chunk_ids"],
                retrieved_evidence=result["retrieved_evidence"],
                executed_tool_ids=result["executed_tool_ids"],
            )
        except _PROVIDER_ERRORS as exc:
            logger.warning("Provider error on eval case %s: %s", eval_case.id, exc)
            return _CaseRunResult(
                eval_case=eval_case,
                agent_response="",
                response_status="error",
                retrieved_chunk_ids=[],
                cited_chunk_ids=[],
                retrieved_evidence="",
                executed_tool_ids=[],
                error=str(exc),
                is_provider_error=True,
            )
        except Exception as exc:
            logger.error("Unexpected error on eval case %s: %s", eval_case.id, exc)
            return _CaseRunResult(
                eval_case=eval_case,
                agent_response="",
                response_status="error",
                retrieved_chunk_ids=[],
                cited_chunk_ids=[],
                retrieved_evidence="",
                executed_tool_ids=[],
                error=str(exc),
                is_provider_error=True,
            )

    def _write_artifact(
        self,
        run: FactoryRun,
        iteration: Iteration,
        results: list,
    ) -> None:
        try:
            path = Path(self.settings.runs_dir) / run.run_code / "evaluations"
            path.mkdir(parents=True, exist_ok=True)
            artifact = {
                "iteration_number": iteration.iteration_number,
                "agent_version": iteration.agent_version,
                "overall_score": iteration.overall_score,
                "passed_count": iteration.passed_count,
                "failed_count": iteration.failed_count,
                "evaluation_error_count": iteration.evaluation_error_count,
            }
            (path / f"v{iteration.iteration_number}_results.json").write_text(
                json.dumps(artifact, indent=2, default=str)
            )
        except Exception as exc:
            logger.warning("Could not write evaluation artifact: %s", exc)
