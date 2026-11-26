"""Phase 5 — Evaluation API routes.

Endpoints:
  POST /api/factory-runs/{run_id}/evaluate              — start full evaluation pipeline (SSE)
  GET  /api/factory-runs/{run_id}/eval-set              — get generated eval cases
  GET  /api/factory-runs/{run_id}/scorecards            — list scorecards (iterations)
  GET  /api/factory-runs/{run_id}/iterations            — list optimization iterations
  GET  /api/factory-runs/{run_id}/quality-report        — get final report
  GET  /api/factory-runs/{run_id}/evaluations           — list eval results for run
  GET  /api/evaluation-results/{result_id}             — detail of one result
"""
import asyncio
import json
import logging
from functools import lru_cache
from pathlib import Path
from typing import Any, AsyncGenerator

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy.orm import Session, joinedload

from app.db.models import (
    Agent, Artifact, Evaluation, EvaluationResult, EvaluationSet,
    FactoryRun, Iteration, OptimizationChange, QualityReport,
)
from app.db.session import get_db
from app.llm.gateway import LLMGateway
from app.rag.knowledge_service import KnowledgeService
from app.schemas.evaluation import (
    EvalCaseSchema,
    EvalSetSchema,
    EvalResultSchema,
    EvaluateRunRequest,
    QualityReportSchema,
    ScorecardSchema,
)
from app.services.phase5_orchestrator import Phase5Orchestrator
from app.core.config import get_settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api", tags=["evaluation"])


@lru_cache
def get_orchestrator() -> Phase5Orchestrator:
    return Phase5Orchestrator()


# ---------------------------------------------------------------------------
# Start evaluation pipeline (SSE stream)
# ---------------------------------------------------------------------------

@router.post("/factory-runs/{run_id}/evaluate")
async def start_evaluation(
    run_id: str,
    body: EvaluateRunRequest | None = None,
    db: Session = Depends(get_db),
    orchestrator: Phase5Orchestrator = Depends(get_orchestrator),
) -> StreamingResponse:
    """Start the full Phase 5 evaluation pipeline. Streams SSE progress events."""

    params = body or EvaluateRunRequest()
    queue: asyncio.Queue[str | None] = asyncio.Queue()

    async def callback(msg: str) -> None:
        await queue.put(msg)

    async def run_pipeline() -> None:
        try:
            report = await orchestrator.run_full_pipeline(
                db=db,
                run_id=run_id,
                progress_callback=callback,
                max_iterations=params.max_iterations,
                target_score=params.target_score,
            )
            # Emit final report as event
            await queue.put(f"report:{json.dumps(report.model_dump(mode='json'), default=str)}")
        except Exception as exc:
            logger.error("Phase 5 pipeline error for run %s: %s", run_id, exc)
            await queue.put(f"error:{exc}")
        finally:
            await queue.put(None)  # sentinel

    async def event_stream() -> AsyncGenerator[str, None]:
        # Start pipeline in background
        task = asyncio.create_task(run_pipeline())
        try:
            while True:
                msg = await asyncio.wait_for(queue.get(), timeout=120)
                if msg is None:
                    yield "event: done\ndata: {}\n\n"
                    break
                yield f"event: progress\ndata: {json.dumps({'message': msg})}\n\n"
        except asyncio.TimeoutError:
            yield "event: error\ndata: {\"message\": \"Pipeline timeout\"}\n\n"
        finally:
            task.cancel()

    return StreamingResponse(event_stream(), media_type="text/event-stream")


# ---------------------------------------------------------------------------
# Eval set
# ---------------------------------------------------------------------------

@router.get("/factory-runs/{run_id}/eval-set")
def get_eval_set(
    run_id: str,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")

    eval_set = (
        db.query(EvaluationSet)
        .filter(EvaluationSet.factory_run_id == run_id)
        .order_by(EvaluationSet.created_at.desc())
        .first()
    )

    cases = (
        db.query(Evaluation)
        .filter(Evaluation.factory_run_id == run_id)
        .order_by(Evaluation.case_index)
        .all()
    )

    cases_data = [EvalCaseSchema.model_validate(c).model_dump(mode="json") for c in cases]

    return {
        "eval_set": EvalSetSchema.model_validate(eval_set).model_dump(mode="json") if eval_set else None,
        "cases": cases_data,
        "total": len(cases_data),
    }


# ---------------------------------------------------------------------------
# Scorecards / iterations
# ---------------------------------------------------------------------------

@router.get("/factory-runs/{run_id}/scorecards")
def get_scorecards(
    run_id: str,
    db: Session = Depends(get_db),
) -> list[dict]:
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")

    iterations = (
        db.query(Iteration)
        .filter(Iteration.factory_run_id == run_id)
        .order_by(Iteration.iteration_number)
        .all()
    )

    result = []
    for it in iterations:
        total = it.passed_count + it.failed_count + it.evaluation_error_count
        result.append(
            ScorecardSchema(
                iteration_id=it.id,
                factory_run_id=it.factory_run_id,
                agent_id=it.agent_id,
                agent_version=it.agent_version or "v1",
                iteration_number=it.iteration_number,
                overall_score=it.overall_score,
                correctness_score=it.correctness_score,
                grounding_score=it.grounding_score,
                retrieval_quality_score=it.retrieval_quality_score,
                refusal_accuracy_score=it.refusal_accuracy_score,
                passed_count=it.passed_count,
                failed_count=it.failed_count,
                evaluation_error_count=it.evaluation_error_count,
                total_cases=total,
                pass_rate=round(it.passed_count / max(1, total), 4),
                stop_reason=it.stop_reason,
                applied_changes=it.applied_changes,
                created_at=it.created_at,
            ).model_dump(mode="json")
        )
    return result


@router.get("/factory-runs/{run_id}/iterations")
def get_iterations(
    run_id: str,
    db: Session = Depends(get_db),
) -> list[dict]:
    return get_scorecards(run_id, db)


# ---------------------------------------------------------------------------
# Quality report
# ---------------------------------------------------------------------------

@router.get("/factory-runs/{run_id}/quality-report")
def get_quality_report(
    run_id: str,
    db: Session = Depends(get_db),
) -> dict:
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")

    # Try DB-persisted report first
    qr = (
        db.query(QualityReport)
        .filter(QualityReport.factory_run_id == run_id)
        .order_by(QualityReport.created_at.desc())
        .first()
    )
    if qr:
        return qr.report_json

    # Fall back to final_report on the run
    if run.final_report:
        return run.final_report

    raise HTTPException(status_code=404, detail="Quality report not yet generated")


# ---------------------------------------------------------------------------
# Evaluation results
# ---------------------------------------------------------------------------

@router.get("/factory-runs/{run_id}/evaluations")
def get_evaluation_results(
    run_id: str,
    iteration_number: int | None = None,
    failure_category: str | None = None,
    db: Session = Depends(get_db),
) -> dict:
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")

    # Get the target iteration
    iter_q = db.query(Iteration).filter(Iteration.factory_run_id == run_id)
    if iteration_number is not None:
        iter_q = iter_q.filter(Iteration.iteration_number == iteration_number)
    iterations = iter_q.order_by(Iteration.iteration_number).all()

    if not iterations:
        return {"results": [], "total": 0}

    # Get latest iteration by default
    target_iteration = iterations[-1]

    results_q = (
        db.query(EvaluationResult)
        .options(joinedload(EvaluationResult.evaluation))
        .filter(EvaluationResult.iteration_id == target_iteration.id)
    )
    if failure_category:
        results_q = results_q.filter(EvaluationResult.failure_category == failure_category)

    results = results_q.all()

    result_data = []
    for r in results:
        d = EvalResultSchema.model_validate(r).model_dump(mode="json")
        # Include question info
        if r.evaluation:
            d["question"] = r.evaluation.question
            d["category"] = r.evaluation.category
            d["expected_behavior"] = r.evaluation.expected_behavior
            d["expected_facts"] = r.evaluation.expected_facts
        result_data.append(d)

    return {
        "iteration_id": target_iteration.id,
        "iteration_number": target_iteration.iteration_number,
        "results": result_data,
        "total": len(result_data),
    }


@router.get("/evaluation-results/{result_id}")
def get_one_result(
    result_id: str,
    db: Session = Depends(get_db),
) -> dict:
    r = (
        db.query(EvaluationResult)
        .options(joinedload(EvaluationResult.evaluation))
        .filter(EvaluationResult.id == result_id)
        .first()
    )
    if not r:
        raise HTTPException(status_code=404, detail="Evaluation result not found")

    d = EvalResultSchema.model_validate(r).model_dump(mode="json")
    if r.evaluation:
        d["question"] = r.evaluation.question
        d["category"] = r.evaluation.category
        d["expected_behavior"] = r.evaluation.expected_behavior
        d["expected_facts"] = r.evaluation.expected_facts
    return d


# ---------------------------------------------------------------------------
# Phase 6: Global Evaluations Library, Reports Library, Export & Artifacts
# ---------------------------------------------------------------------------

@router.get("/evaluations/runs")
def list_evaluation_runs(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """List all factory runs that have executed evaluation iterations."""
    iterations = (
        db.query(Iteration)
        .order_by(Iteration.created_at.desc())
        .all()
    )
    by_run: dict[str, list[Iteration]] = {}
    for it in iterations:
        by_run.setdefault(it.factory_run_id, []).append(it)

    output: list[dict[str, Any]] = []
    for run_id, iters in by_run.items():
        run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
        if not run:
            continue
        latest = max(iters, key=lambda x: x.iteration_number)
        agent = db.query(Agent).filter(Agent.factory_run_id == run_id).order_by(Agent.created_at.desc()).first()
        agent_name = agent.name if agent else (run.requirements.get("agent_name") if isinstance(run.requirements, dict) else run.run_code)
        total = latest.passed_count + latest.failed_count + (latest.evaluation_error_count or 0)
        output.append({
            "factory_run_id": run.id,
            "run_code": run.run_code,
            "agent_id": agent.id if agent else None,
            "agent_name": agent_name,
            "agent_version": latest.agent_version or (agent.version if agent else "v1"),
            "iterations_count": len(iters),
            "latest_iteration": latest.iteration_number,
            "total_cases": total,
            "passed_count": latest.passed_count,
            "failed_count": latest.failed_count,
            "overall_score": latest.overall_score,
            "status": run.status,
            "created_at": latest.created_at,
        })
    output.sort(key=lambda x: x["created_at"], reverse=True)
    return output


@router.get("/factory-runs/{run_id}/optimization-changes")
def get_optimization_changes(
    run_id: str,
    db: Session = Depends(get_db),
) -> list[dict[str, Any]]:
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")
    changes = (
        db.query(OptimizationChange)
        .filter(OptimizationChange.factory_run_id == run_id)
        .order_by(OptimizationChange.iteration_number.asc(), OptimizationChange.created_at.asc())
        .all()
    )
    return [
        {
            "id": c.id,
            "factory_run_id": c.factory_run_id,
            "iteration_number": c.iteration_number,
            "failure_category": c.failure_category,
            "target_component": c.target_component,
            "parameter_or_section": c.parameter_or_section,
            "old_value": c.old_value,
            "new_value": c.new_value,
            "reason": c.reason,
            "expected_effect": c.expected_effect,
            "created_at": c.created_at,
        }
        for c in changes
    ]


@router.get("/reports")
def list_quality_reports(db: Session = Depends(get_db)) -> list[dict[str, Any]]:
    """List all persisted quality reports across factory runs."""
    reports = db.query(QualityReport).order_by(QualityReport.created_at.desc()).all()
    seen_runs: set[str] = set()
    items: list[dict[str, Any]] = []
    for qr in reports:
        if qr.factory_run_id in seen_runs:
            continue
        seen_runs.add(qr.factory_run_id)
        run = db.query(FactoryRun).filter(FactoryRun.id == qr.factory_run_id).first()
        agent = db.query(Agent).filter(Agent.id == qr.final_agent_id).first() if qr.final_agent_id else None
        rj = qr.report_json or {}
        items.append({
            "id": qr.id,
            "factory_run_id": qr.factory_run_id,
            "run_code": run.run_code if run else qr.factory_run_id,
            "agent_id": qr.final_agent_id,
            "agent_name": agent.name if agent else (run.requirements.get("agent_name") if run and isinstance(run.requirements, dict) else (run.run_code if run else "Agent")),
            "final_version": qr.final_version,
            "overall_score": rj.get("overall_score", 0.0),
            "iterations_run": qr.iterations_run,
            "stop_reason": qr.stop_reason,
            "total_cases": rj.get("total_cases", 0),
            "passed_count": rj.get("passed_count", 0),
            "failed_count": rj.get("failed_count", 0),
            "created_at": qr.created_at,
        })
    return items


@router.get("/factory-runs/{run_id}/quality-report/export")
def export_quality_report(
    run_id: str,
    format: str = Query(default="json", pattern="^(json|markdown)$"),
    db: Session = Depends(get_db),
) -> Response:
    """Export persisted quality report as JSON or Markdown."""
    report = get_quality_report(run_id, db)
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    run_code = run.run_code if run else run_id

    if format == "json":
        return Response(
            content=json.dumps(report, indent=2, default=str),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="{run_code}_quality_report.json"'},
        )

    # Markdown export from real persisted data
    overall_pct = round(float(report.get("overall_score", 0)) * 100, 1)
    corr_pct = round(float(report.get("correctness_score", 0)) * 100, 1)
    ground_pct = round(float(report.get("grounding_score", 0)) * 100, 1)
    ret_pct = round(float(report.get("retrieval_quality_score", 0)) * 100, 1)
    ref_pct = round(float(report.get("refusal_accuracy_score", 0)) * 100, 1)

    lines = [
        f"# ForgeAI Quality Report — {run_code}",
        "",
        f"- **Final Version**: {report.get('final_version', 'v1')}",
        f"- **Overall Quality**: {overall_pct}%",
        f"- **Iterations Run**: {report.get('iterations_run', 1)}",
        f"- **Stop Reason**: {report.get('stop_reason', 'unknown')}",
        f"- **Generated At**: {report.get('generated_at', '')}",
        "",
        "## Honest Summary",
        report.get("honest_summary", ""),
        "",
        "## Quality Dimensions",
        f"- Correctness: {corr_pct}%",
        f"- Grounding: {ground_pct}%",
        f"- Retrieval Quality: {ret_pct}%",
        f"- Refusal Accuracy: {ref_pct}%",
        "",
        "## Evaluation Summary",
        f"- Total Cases: {report.get('total_cases', 0)}",
        f"- Passed: {report.get('passed_count', 0)}",
        f"- Failed: {report.get('failed_count', 0)}",
        "",
        "## Optimization History",
    ]
    for it in report.get("iteration_history", []):
        it_pct = round(float(it.get("overall_score", 0)) * 100, 1)
        lines.append(
            f"- Iteration {it.get('iteration_number')} ({it.get('agent_version')}): "
            f"{it_pct}% ({it.get('passed_count')}/{it.get('passed_count', 0) + it.get('failed_count', 0)} passed)"
        )
    lines.append("")
    lines.append("## Failure Analysis")
    fa = report.get("failure_analysis", {})
    if fa:
        for k, v in fa.items():
            lines.append(f"- {k}: {v}")
    else:
        lines.append("- None")
    lines.append("")
    lines.append("## Recommendations")
    for rec in report.get("recommendations", []):
        lines.append(f"- {rec}")

    return Response(
        content="\n".join(lines),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{run_code}_quality_report.md"'},
    )


@router.get("/factory-runs/{run_id}/artifacts")
def list_run_artifacts(
    run_id: str,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """List persisted artifacts for a factory run and verify DB <-> filesystem integrity."""
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")

    settings = get_settings()
    run_dir = (Path(settings.runs_dir).resolve() / run.run_code).resolve()

    artifacts: list[dict[str, Any]] = []
    seen_rel: set[str] = set()

    # 1. Scan files strictly inside run_dir
    if run_dir.exists() and run_dir.is_dir():
        for file_path in sorted(run_dir.rglob("*")):
            if file_path.is_file():
                resolved = file_path.resolve()
                if not resolved.is_relative_to(run_dir):
                    continue
                rel = resolved.relative_to(run_dir).as_posix()
                seen_rel.add(rel)
                artifacts.append({
                    "name": file_path.name,
                    "relative_path": rel,
                    "size_bytes": file_path.stat().st_size,
                    "available": True,
                    "source": "filesystem",
                })

    # 2. Cross-check DB Artifact records
    db_artifacts = db.query(Artifact).filter(Artifact.factory_run_id == run_id).all()
    integrity_warnings: list[str] = []
    for art in db_artifacts:
        p = Path(art.file_path).resolve()
        if not p.exists():
            integrity_warnings.append(f"Recorded artifact '{art.artifact_type}' ({p.name}) is missing on disk.")
            artifacts.append({
                "name": p.name,
                "relative_path": p.name,
                "size_bytes": 0,
                "available": False,
                "source": "db_missing",
            })

    # 3. Verify Agent version vs artifact consistency
    agent = db.query(Agent).filter(Agent.factory_run_id == run_id).order_by(Agent.created_at.desc()).first()
    if agent and agent.version != "v1":
        expected_v_file = f"agent/agent_{agent.version}.json"
        if expected_v_file not in seen_rel:
            integrity_warnings.append(
                f"Database agent is at {agent.version}, but '{expected_v_file}' was not found in run artifacts."
            )

    return {
        "run_id": run.id,
        "run_code": run.run_code,
        "artifacts": artifacts,
        "integrity_ok": len(integrity_warnings) == 0,
        "integrity_warnings": integrity_warnings,
    }


@router.get("/factory-runs/{run_id}/artifacts/content")
def get_run_artifact_content(
    run_id: str,
    path: str = Query(..., min_length=1),
    db: Session = Depends(get_db),
) -> Response:
    """Safely read/download an artifact file strictly belonging to the specified factory run."""
    run = db.query(FactoryRun).filter(FactoryRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Factory run not found")

    settings = get_settings()
    run_dir = (Path(settings.runs_dir).resolve() / run.run_code).resolve()
    if not run_dir.exists():
        raise HTTPException(status_code=404, detail="Run artifact directory not found")

    target = (run_dir / path).resolve()
    if not target.is_relative_to(run_dir) or not target.is_file():
        raise HTTPException(status_code=403, detail="Invalid or unavailable artifact path")

    content = target.read_text(encoding="utf-8", errors="replace")
    media_type = "application/json" if target.suffix == ".json" else "text/plain; charset=utf-8"
    return Response(
        content=content,
        media_type=media_type,
        headers={"Content-Disposition": f'inline; filename="{target.name}"'},
    )
