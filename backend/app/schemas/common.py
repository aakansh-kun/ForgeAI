from datetime import datetime
from pydantic import BaseModel
from app.schemas.llm import ProviderStatus


class HealthResponse(BaseModel):
    status: str
    app_name: str
    environment: str
    database_connected: bool
    timestamp: datetime


class RecentRunSummary(BaseModel):
    id: str
    run_code: str
    agent_name: str | None = None
    status: str
    current_stage: str
    brief_preview: str
    final_score: float | None = None
    iterations_count: int = 0
    created_at: datetime


class RecentAgentSummary(BaseModel):
    id: str
    name: str
    description: str
    version: str = "v1"
    quality_score: float | None = None
    status: str
    created_at: datetime


class QualityImprovementSummary(BaseModel):
    run_id: str
    run_code: str
    agent_name: str
    initial_score: float
    final_score: float
    delta: float
    iterations_count: int


class RecentEvaluationSummary(BaseModel):
    iteration_id: str
    factory_run_id: str
    run_code: str
    agent_name: str
    agent_version: str
    iteration_number: int
    overall_score: float
    passed_count: int
    failed_count: int
    total_cases: int
    created_at: datetime


class OverviewResponse(BaseModel):
    agents_built: int
    factory_runs: int
    average_quality_score: float | None
    evaluations_executed: int
    recent_runs: list[RecentRunSummary]
    latest_agents: list[RecentAgentSummary]
    recent_evaluations: list[RecentEvaluationSummary] = []
    quality_improvements: list[QualityImprovementSummary]
    providers: list[ProviderStatus]
