"""Phase 5 — Evaluation schemas."""
from datetime import datetime
from typing import Any
from pydantic import BaseModel, Field


# ---------------------------------------------------------------------------
# Eval Case / Set
# ---------------------------------------------------------------------------

class ExpectedSourceRef(BaseModel):
    doc_id: str
    filename: str
    chunk_id: str
    excerpt: str
    page_number: int | None = None


class EvalCaseSchema(BaseModel):
    id: str
    factory_run_id: str
    eval_set_id: str | None = None
    case_index: int
    category: str  # answerable | out_of_scope | edge_case | multi_doc
    question: str
    expected_behavior: str  # answer | refuse
    expected_facts: list[str] = Field(default_factory=list)
    expected_sources: list[ExpectedSourceRef] = Field(default_factory=list)
    difficulty: str = "medium"
    created_at: datetime

    model_config = {"from_attributes": True}


class EvalSetSchema(BaseModel):
    id: str
    factory_run_id: str
    agent_id: str | None = None
    case_count: int
    category_distribution: dict[str, int] = Field(default_factory=dict)
    generation_metadata: dict[str, Any] = Field(default_factory=dict)
    created_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Judge results
# ---------------------------------------------------------------------------

class DeterministicChecks(BaseModel):
    response_valid: bool = True
    behavior_match: bool = True          # answered when expected=answer, refused when expected=refuse
    citations_valid: bool = True         # all cited chunk_ids exist in retrieved set
    expected_source_retrieved: bool = True  # expected chunk appeared in hits
    authorized_tools_only: bool = True
    expected_facts_basic: bool = True    # key fact strings present in answer


class LLMJudgeScores(BaseModel):
    correctness: float = 0.0            # 0-1 semantic accuracy
    grounding: float = 0.0              # 0-1 evidence anchoring
    hallucination_detected: bool = False
    unsupported_claims: list[str] = Field(default_factory=list)
    reasoning: str = ""


class JudgeResult(BaseModel):
    passed: bool
    score: float                        # overall 0-1
    deterministic: DeterministicChecks
    llm_scores: LLMJudgeScores
    failure_category: str | None = None  # retrieval_miss | prompt_defect | hallucination | wrong_refusal
    failure_explanation: str | None = None
    failure_evidence: str | None = None
    recommended_fix: str | None = None


# ---------------------------------------------------------------------------
# Evaluation result
# ---------------------------------------------------------------------------

class EvalResultSchema(BaseModel):
    id: str
    evaluation_id: str
    iteration_id: str
    passed: bool
    score: float
    agent_response: str
    retrieved_sources: list[dict] = Field(default_factory=list)
    deterministic_checks: dict[str, Any] | None = None
    judge_scores: dict[str, Any] | None = None
    failure_category: str | None = None
    failure_explanation: str | None = None
    failure_evidence: str | None = None
    recommended_fix: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Scorecard / Iteration
# ---------------------------------------------------------------------------

class ScorecardSchema(BaseModel):
    iteration_id: str
    factory_run_id: str
    agent_id: str | None = None
    agent_version: str = "v1"
    iteration_number: int
    overall_score: float
    correctness_score: float
    grounding_score: float
    retrieval_quality_score: float
    refusal_accuracy_score: float
    passed_count: int
    failed_count: int
    evaluation_error_count: int = 0
    total_cases: int
    pass_rate: float
    stop_reason: str | None = None
    applied_changes: list[dict] | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# Optimizer
# ---------------------------------------------------------------------------

class OptimizationChangeSchema(BaseModel):
    id: str | None = None
    factory_run_id: str
    iteration_number: int
    failure_category: str
    target_component: str
    parameter_or_section: str
    old_value: Any = None
    new_value: Any = None
    reason: str
    expected_effect: str
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class TargetedChangePlan(BaseModel):
    iteration_number: int
    changes: list[OptimizationChangeSchema] = Field(default_factory=list)
    failure_summary: dict[str, int] = Field(default_factory=dict)  # category -> count
    primary_failure_category: str | None = None


# ---------------------------------------------------------------------------
# Quality Report
# ---------------------------------------------------------------------------

class IterationSummarySchema(BaseModel):
    iteration_number: int
    agent_version: str
    overall_score: float
    passed_count: int
    failed_count: int
    stop_reason: str | None = None


class QualityReportSchema(BaseModel):
    factory_run_id: str
    final_agent_id: str | None = None
    final_version: str
    iterations_run: int
    stop_reason: str
    overall_score: float
    correctness_score: float
    grounding_score: float
    retrieval_quality_score: float
    refusal_accuracy_score: float
    total_cases: int
    passed_count: int
    failed_count: int
    iteration_history: list[IterationSummarySchema] = Field(default_factory=list)
    failure_analysis: dict[str, Any] = Field(default_factory=dict)
    recommendations: list[str] = Field(default_factory=list)
    honest_summary: str = ""
    generated_at: datetime

    model_config = {"from_attributes": True}


# ---------------------------------------------------------------------------
# API request/response
# ---------------------------------------------------------------------------

class EvaluateRunRequest(BaseModel):
    """Optional params for starting an evaluation pipeline."""
    target_score: float | None = None   # override settings default
    max_iterations: int = 3
