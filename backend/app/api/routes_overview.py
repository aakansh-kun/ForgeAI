from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session
from app.db.models import Agent, EvaluationResult, FactoryRun, Iteration
from app.db.session import get_db
from app.llm.gateway import LLMGateway
from app.schemas.common import (
    OverviewResponse,
    QualityImprovementSummary,
    RecentAgentSummary,
    RecentEvaluationSummary,
    RecentRunSummary,
)

router = APIRouter(prefix="/api", tags=["overview"])


def _to_pct(val: float | None) -> float | None:
    if val is None:
        return None
    return round(float(val) * 100, 1) if val <= 1.0 else round(float(val), 1)


@router.get("/overview", response_model=OverviewResponse)
def get_overview(db: Session = Depends(get_db)) -> OverviewResponse:
    """Return real overview metrics and recent activity from SQLite."""
    agents_built = db.query(func.count(Agent.id)).scalar() or 0
    factory_runs_count = db.query(func.count(FactoryRun.id)).scalar() or 0
    avg_score = db.query(func.avg(Agent.quality_score)).filter(Agent.quality_score.isnot(None)).scalar()
    evals_executed = db.query(func.count(EvaluationResult.id)).scalar() or 0

    recent_run_rows = (
        db.query(FactoryRun)
        .order_by(FactoryRun.updated_at.desc())
        .limit(6)
        .all()
    )
    recent_runs = []
    for r in recent_run_rows:
        iters_count = db.query(func.count(Iteration.id)).filter(Iteration.factory_run_id == r.id).scalar() or 0
        agent_name = r.agents[0].name if r.agents else (r.requirements.get("agent_name") if isinstance(r.requirements, dict) else None)
        recent_runs.append(
            RecentRunSummary(
                id=r.id,
                run_code=r.run_code,
                agent_name=agent_name,
                status=r.status,
                current_stage=r.current_stage,
                brief_preview=(r.brief[:120] + "...") if len(r.brief) > 120 else r.brief,
                final_score=_to_pct(r.final_score),
                iterations_count=int(iters_count),
                created_at=r.created_at,
            )
        )

    latest_agent_rows = (
        db.query(Agent)
        .order_by(Agent.created_at.desc())
        .limit(5)
        .all()
    )
    latest_agents = [
        RecentAgentSummary(
            id=a.id,
            name=a.name,
            description=a.description,
            version=a.version,
            quality_score=_to_pct(a.quality_score),
            status=a.status,
            created_at=a.created_at,
        )
        for a in latest_agent_rows
    ]

    recent_iter_rows = (
        db.query(Iteration)
        .order_by(Iteration.created_at.desc())
        .limit(5)
        .all()
    )
    recent_evaluations: list[RecentEvaluationSummary] = []
    for it in recent_iter_rows:
        run = it.factory_run
        agent_name = (
            run.agents[0].name
            if run and run.agents
            else (run.requirements.get("agent_name") if run and isinstance(run.requirements, dict) else (run.run_code if run else "Agent"))
        )
        total_cases = it.passed_count + it.failed_count + (it.evaluation_error_count or 0)
        recent_evaluations.append(
            RecentEvaluationSummary(
                iteration_id=it.id,
                factory_run_id=it.factory_run_id,
                run_code=run.run_code if run else it.factory_run_id,
                agent_name=agent_name,
                agent_version=it.agent_version or "v1",
                iteration_number=it.iteration_number,
                overall_score=_to_pct(it.overall_score) or 0.0,
                passed_count=it.passed_count,
                failed_count=it.failed_count,
                total_cases=total_cases,
                created_at=it.created_at,
            )
        )

    improvements: list[QualityImprovementSummary] = []
    for run in recent_run_rows:
        iters = (
            db.query(Iteration)
            .filter(Iteration.factory_run_id == run.id)
            .order_by(Iteration.iteration_number.asc())
            .all()
        )
        if len(iters) >= 2:
            initial = _to_pct(iters[0].overall_score) or 0.0
            final = _to_pct(iters[-1].overall_score) or 0.0
            agent_name = run.agents[0].name if run.agents else run.run_code
            improvements.append(
                QualityImprovementSummary(
                    run_id=run.id,
                    run_code=run.run_code,
                    agent_name=agent_name,
                    initial_score=initial,
                    final_score=final,
                    delta=round(final - initial, 1),
                    iterations_count=len(iters),
                )
            )

    gateway = LLMGateway()
    providers = gateway.get_provider_statuses(db)

    return OverviewResponse(
        agents_built=int(agents_built),
        factory_runs=int(factory_runs_count),
        average_quality_score=_to_pct(avg_score),
        evaluations_executed=int(evals_executed),
        recent_runs=recent_runs,
        latest_agents=latest_agents,
        recent_evaluations=recent_evaluations,
        quality_improvements=improvements,
        providers=providers,
    )
