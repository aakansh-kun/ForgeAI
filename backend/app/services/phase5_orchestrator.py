"""Phase 5 — Phase5Orchestrator.

Coordinates the full evaluation pipeline:
eval generation → evaluation → judging → failure analysis → optimization loop → quality report.
"""
from __future__ import annotations

import asyncio
import json
import logging
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Callable, Coroutine

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.db.models import (
    Agent, EvaluationResult, FactoryRun, Iteration, QualityReport,
)
from app.llm.gateway import LLMGateway
from app.rag.knowledge_service import KnowledgeService
from app.schemas.evaluation import (
    EvalSetSchema,
    IterationSummarySchema,
    QualityReportSchema,
    TargetedChangePlan,
)
from app.services.critic_optimizer import Critic, MAX_OPTIMIZATION_ITERATIONS, TargetedOptimizer
from app.services.eval_generator_service import EvalGeneratorService
from app.services.evaluation_runner import EvaluationRunner
from app.services.intake_service import IntakeError

logger = logging.getLogger(__name__)

ProgressCallback = Callable[[str], Coroutine]

STOP_TARGET_REACHED = "target_reached"
STOP_NO_ACTIONABLE = "no_actionable_failures"
STOP_BUDGET_EXHAUSTED = "budget_exhausted"
STOP_NO_IMPROVEMENT = "no_improvement"
STOP_REGRESSION = "regression"


class Phase5Orchestrator:
    """Full evaluation + optimization pipeline coordinator."""

    def __init__(
        self,
        settings: Settings | None = None,
        gateway: LLMGateway | None = None,
        knowledge_service: KnowledgeService | None = None,
    ) -> None:
        self.settings = settings or get_settings()
        self.gateway = gateway or LLMGateway(self.settings)
        self.knowledge_service = knowledge_service or KnowledgeService(self.settings)

        self.eval_generator = EvalGeneratorService(self.settings, self.gateway, self.knowledge_service)
        self.runner = EvaluationRunner(self.settings, self.gateway, self.knowledge_service)
        self.critic = Critic()
        self.optimizer = TargetedOptimizer(self.settings, self.gateway)

    async def run_full_pipeline(
        self,
        db: Session,
        run_id: str,
        progress_callback: ProgressCallback | None = None,
        max_iterations: int = MAX_OPTIMIZATION_ITERATIONS,
        target_score: float | None = None,
    ) -> QualityReportSchema:
        """Run the complete Phase 5 evaluation pipeline."""
        target = target_score or self.settings.eval_target_score
        max_iters = min(max_iterations, MAX_OPTIMIZATION_ITERATIONS)

        async def emit(msg: str) -> None:
            if progress_callback:
                try:
                    await progress_callback(msg)
                except Exception:
                    pass

        # --- Validate preconditions ---
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            raise IntakeError(f"Factory run '{run_id}' not found.", status_code=404)
        if run.status not in ("agent_ready", "complete", "evaluating", "eval_generation", "judging", "analyzing_failures", "optimizing"):
            raise IntakeError(
                f"Factory run is not in agent_ready status (current: {run.status}).",
                status_code=400,
            )

        agent = (
            db.query(Agent)
            .filter(Agent.factory_run_id == run_id, Agent.status == "ready")
            .order_by(Agent.created_at.desc())
            .first()
        )
        if not agent:
            raise IntakeError("No ready agent found for this run.", status_code=400)

        # --- Phase A: Generate Eval Set ---
        await emit("status:eval_generation — Generating grounded evaluation cases...")
        self._set_run_status(db, run, "eval_generation")

        eval_set = await self.eval_generator.generate_eval_set(db, run_id)
        await emit(f"progress:eval_set — Generated {eval_set.case_count} evaluation cases")
        await emit(f"distribution:{json.dumps(eval_set.category_distribution)}")

        # --- Optimization Loop ---
        iteration_history: list[IterationSummarySchema] = []
        stop_reason = STOP_BUDGET_EXHAUSTED
        iteration_number = 1
        previous_score: float | None = None
        final_iteration: Iteration | None = None

        while iteration_number <= max_iters:
            # Reload agent (may have been patched)
            db.refresh(agent)

            # --- Phase B: Run Evaluation ---
            await emit(f"status:evaluating — Running evaluation iteration {iteration_number}/{max_iters}...")
            self._set_run_status(db, run, "evaluating")

            async def prog_cb(msg: str) -> None:
                await emit(f"progress:{msg}")

            iteration = await self.runner.run_iteration(
                db=db,
                run_id=run_id,
                agent=agent,
                iteration_number=iteration_number,
                progress_callback=prog_cb,
            )
            final_iteration = iteration
            agent.quality_score = round(iteration.overall_score, 4)
            db.commit()

            await emit(
                f"scorecard:{iteration_number} — "
                f"score={iteration.overall_score:.3f} "
                f"passed={iteration.passed_count} failed={iteration.failed_count} errors={iteration.evaluation_error_count}"
            )

            iter_summary = IterationSummarySchema(
                iteration_number=iteration_number,
                agent_version=iteration.agent_version or agent.version,
                overall_score=iteration.overall_score,
                passed_count=iteration.passed_count,
                failed_count=iteration.failed_count,
                stop_reason=None,
            )
            iteration_history.append(iter_summary)

            # --- Early stop: target reached ---
            if iteration.overall_score >= target:
                stop_reason = STOP_TARGET_REACHED
                iter_summary.stop_reason = stop_reason
                await emit(f"status:complete — Target score {target:.2f} reached at iteration {iteration_number}")
                break

            # --- Early stop: no improvement ---
            if previous_score is not None:
                improvement = iteration.overall_score - previous_score
                if improvement < -0.005:
                    stop_reason = STOP_REGRESSION
                    iter_summary.stop_reason = stop_reason
                    await emit(f"status:regression — Score regressed {previous_score:.3f}→{iteration.overall_score:.3f}, stopping")
                    break
                if 0 <= improvement < self.settings.eval_min_improvement:
                    stop_reason = STOP_NO_IMPROVEMENT
                    iter_summary.stop_reason = stop_reason
                    await emit(f"status:no_improvement — Improvement {improvement:.4f} below threshold, stopping")
                    break

            previous_score = iteration.overall_score

            # --- Budget check ---
            if iteration_number >= max_iters:
                stop_reason = STOP_BUDGET_EXHAUSTED
                break

            # --- Phase C: Analyze Failures ---
            await emit(f"status:analyzing_failures — Classifying failures for iteration {iteration_number}...")
            self._set_run_status(db, run, "analyzing_failures")

            failed_results = (
                db.query(EvaluationResult)
                .filter(
                    EvaluationResult.iteration_id == iteration.id,
                    EvaluationResult.passed == False,  # noqa: E712
                    EvaluationResult.failure_category != "evaluation_error",
                )
                .all()
            )

            change_plan = self.critic.analyze(
                failed_results=failed_results,
                iteration_number=iteration_number + 1,
                factory_run_id=run_id,
            )

            if not change_plan.changes:
                stop_reason = STOP_NO_ACTIONABLE
                await emit("status:no_actionable — No actionable failures, stopping optimization")
                break

            await emit(f"failures:{json.dumps(change_plan.failure_summary)} primary={change_plan.primary_failure_category}")

            # --- Phase D: Optimize ---
            await emit(f"status:optimizing — Applying {change_plan.primary_failure_category} patch for iteration {iteration_number + 1}...")
            self._set_run_status(db, run, "optimizing")

            agent = await self.optimizer.apply_patch(
                db=db,
                run=run,
                agent=agent,
                change_plan=change_plan,
                failed_results=failed_results,
            )
            await emit(f"optimized:agent now {agent.version}")

            # Store applied changes on iteration
            iteration.applied_changes = [c.model_dump(mode="json") for c in change_plan.changes]
            db.commit()

            iteration_number += 1

        # --- Phase E: Generate Quality Report ---
        await emit("status:complete — Generating quality report...")
        db.refresh(agent)

        report = await self._generate_quality_report(
            db=db,
            run=run,
            agent=agent,
            final_iteration=final_iteration,
            iteration_history=iteration_history,
            stop_reason=stop_reason,
            iterations_run=iteration_number,
        )

        # Update run to complete
        run.status = "complete"
        run.current_stage = "complete"
        run.final_agent_id = agent.id
        run.final_score = report.overall_score
        run.final_report = report.model_dump(mode="json")
        run.completed_at = datetime.now(timezone.utc)
        agent.quality_score = round(report.overall_score, 4)
        db.commit()

        await emit(f"complete:score={report.overall_score:.3f} stop_reason={stop_reason}")
        return report

    # ------------------------------------------------------------------
    # Private
    # ------------------------------------------------------------------

    def _set_run_status(self, db: Session, run: FactoryRun, status: str) -> None:
        run.status = status
        db.commit()

    async def _generate_quality_report(
        self,
        db: Session,
        run: FactoryRun,
        agent: Agent,
        final_iteration: Iteration | None,
        iteration_history: list[IterationSummarySchema],
        stop_reason: str,
        iterations_run: int,
    ) -> QualityReportSchema:
        """Compose the final honest quality report."""

        if final_iteration:
            overall = final_iteration.overall_score
            correctness = final_iteration.correctness_score
            grounding = final_iteration.grounding_score
            retrieval_q = final_iteration.retrieval_quality_score
            refusal_acc = final_iteration.refusal_accuracy_score
            total = final_iteration.passed_count + final_iteration.failed_count + final_iteration.evaluation_error_count
            passed = final_iteration.passed_count
            failed = final_iteration.failed_count
        else:
            overall = correctness = grounding = retrieval_q = refusal_acc = 0.0
            total = passed = failed = 0

        # Collect failure analysis from last iteration
        failure_analysis: dict[str, Any] = {}
        if final_iteration:
            results = (
                db.query(EvaluationResult)
                .filter(EvaluationResult.iteration_id == final_iteration.id)
                .all()
            )
            by_cat: dict[str, int] = {}
            for r in results:
                if not r.passed and r.failure_category:
                    by_cat[r.failure_category] = by_cat.get(r.failure_category, 0) + 1
            failure_analysis = by_cat

        # Honest recommendations
        recommendations: list[str] = []
        if overall < 0.5:
            recommendations.append("Overall score is below 0.5 — consider expanding the knowledge base with more relevant documents.")
        if failure_analysis.get("retrieval_miss", 0) > 2:
            recommendations.append(f"retrieval_miss: {failure_analysis['retrieval_miss']} cases — increase top_k retrieval parameter.")
        if failure_analysis.get("hallucination", 0) > 2:
            recommendations.append(f"hallucination: {failure_analysis['hallucination']} cases — strengthen grounding instructions.")
        if failure_analysis.get("wrong_refusal", 0) > 2:
            recommendations.append(f"wrong_refusal: {failure_analysis['wrong_refusal']} cases — refine agent scope definition.")
        if not recommendations:
            if overall >= 0.85:
                recommendations.append("Agent is performing well. Consider adding more complex test cases.")
            else:
                recommendations.append("Review failed cases individually for further improvements.")

        honest_summary = self._build_honest_summary(overall, stop_reason, iterations_run, passed, total, failure_analysis)

        report_schema = QualityReportSchema(
            factory_run_id=run.id,
            final_agent_id=agent.id,
            final_version=agent.version,
            iterations_run=iterations_run,
            stop_reason=stop_reason,
            overall_score=overall,
            correctness_score=correctness,
            grounding_score=grounding,
            retrieval_quality_score=retrieval_q,
            refusal_accuracy_score=refusal_acc,
            total_cases=total,
            passed_count=passed,
            failed_count=failed,
            iteration_history=iteration_history,
            failure_analysis=failure_analysis,
            recommendations=recommendations,
            honest_summary=honest_summary,
            generated_at=datetime.now(timezone.utc),
        )

        # Persist to DB
        qr = QualityReport(
            factory_run_id=run.id,
            final_agent_id=agent.id,
            final_version=agent.version,
            iterations_run=iterations_run,
            stop_reason=stop_reason,
            report_json=report_schema.model_dump(mode="json"),
        )
        db.add(qr)
        db.commit()

        # Write artifact
        self._write_report_artifact(run, report_schema)
        return report_schema

    def _build_honest_summary(
        self,
        overall: float,
        stop_reason: str,
        iterations_run: int,
        passed: int,
        total: int,
        failure_analysis: dict,
    ) -> str:
        grade = "excellent" if overall >= 0.85 else "good" if overall >= 0.70 else "fair" if overall >= 0.50 else "poor"
        reason_text = {
            STOP_TARGET_REACHED: f"target score ({self.settings.eval_target_score:.0%}) was reached",
            STOP_NO_ACTIONABLE: "no further actionable failures were identified",
            STOP_NO_IMPROVEMENT: "improvement plateau was reached",
            STOP_REGRESSION: "optimization caused a score regression",
            STOP_BUDGET_EXHAUSTED: f"all {iterations_run} optimization iterations were used",
        }.get(stop_reason, f"optimization completed after {iterations_run} iteration(s)")

        return (
            f"The agent achieved a {grade} overall score of {overall:.1%} ({passed}/{total} cases passed) "
            f"after {iterations_run} evaluation iteration(s). "
            f"Optimization stopped because {reason_text}. "
            + (
                f"Remaining failure categories: {', '.join(f'{k}={v}' for k, v in failure_analysis.items() if v > 0)}."
                if failure_analysis else "No failures remain."
            )
        )

    def _write_report_artifact(self, run: FactoryRun, report: QualityReportSchema) -> None:
        try:
            path = Path(self.settings.runs_dir) / run.run_code
            path.mkdir(parents=True, exist_ok=True)
            (path / "quality_report.json").write_text(
                json.dumps(report.model_dump(mode="json"), indent=2, default=str)
            )
        except Exception as exc:
            logger.warning("Could not write quality report artifact: %s", exc)
