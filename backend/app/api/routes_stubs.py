from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.db.models import Evaluation, FactoryRun
from app.db.session import get_db

router = APIRouter(prefix="/api", tags=["resources"])


@router.get("/runs")
def list_runs(db: Session = Depends(get_db)) -> list[dict]:
    """List persisted factory runs (empty until Phase 2 pipeline executes)."""
    runs = db.query(FactoryRun).order_by(FactoryRun.created_at.desc()).all()
    return [
        {
            "id": r.id,
            "run_code": r.run_code,
            "status": r.status,
            "current_stage": r.current_stage,
            "brief": r.brief,
            "final_score": r.final_score,
            "created_at": r.created_at,
        }
        for r in runs
    ]


@router.get("/evaluations")
def list_evaluations(db: Session = Depends(get_db)) -> list[dict]:
    """List generated evaluation cases from SQLite."""
    evals = db.query(Evaluation).order_by(Evaluation.created_at.desc()).limit(100).all()
    return [
        {
            "id": e.id,
            "factory_run_id": e.factory_run_id,
            "case_index": e.case_index,
            "category": e.category,
            "question": e.question,
            "expected_behavior": e.expected_behavior,
            "created_at": e.created_at,
        }
        for e in evals
    ]


@router.get("/settings")
def get_public_settings() -> dict:
    """Return non-sensitive runtime configuration for the Settings view."""
    s = get_settings()
    return {
        "app_name": s.app_name,
        "app_env": s.app_env,
        "primary_llm_provider": s.primary_llm_provider,
        "fallback_llm_provider": s.fallback_llm_provider,
        "groq_model": s.groq_model,
        "groq_configured": bool(s.groq_api_key.strip()),
        "gemini_model": s.gemini_model,
        "gemini_configured": bool(s.gemini_api_key.strip()),
        "llm_timeout_seconds": s.llm_timeout_seconds,
        "llm_max_retries": s.llm_max_retries,
        "database_backend": "sqlite",
    }
