from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


RequirementSource = Literal[
    "user_brief",
    "clarification",
    "document_evidence",
    "system_inference",
]

SupportStatus = Literal["SUPPORTED", "PARTIALLY_SUPPORTED", "UNSUPPORTED"]
OverallGroundabilityStatus = Literal["READY", "READY_WITH_WARNINGS", "INSUFFICIENT_KNOWLEDGE"]


class FactoryRunCreate(BaseModel):
    brief: str = Field(..., min_length=5, max_length=4000)
    knowledge_base_id: str = Field(..., min_length=1)


class ClarificationQuestionSchema(BaseModel):
    id: str
    question_order: int
    question: str
    reason_needed: str
    answer: str | None = None
    created_at: datetime
    answered_at: datetime | None = None


class ClarificationAnswerSubmit(BaseModel):
    question_id: str | None = None
    answer: str = ""
    skip_remaining: bool = False


class TracedRequirementItem(BaseModel):
    text: str = Field(..., min_length=1)
    source: RequirementSource = "system_inference"
    critical: bool = True


class StructuredRequirements(BaseModel):
    agent_name: str = Field(..., min_length=1, max_length=128)
    objective: str = Field(..., min_length=1)
    scope: str = Field(..., min_length=1)
    target_audience: str = Field(..., min_length=1)
    tone: str = Field(..., min_length=1)
    must_answer_topics: list[TracedRequirementItem] = Field(default_factory=list)
    must_refuse_topics: list[TracedRequirementItem] = Field(default_factory=list)
    expected_answer_behavior: str = Field(..., min_length=1)
    citation_expectations: str = Field(..., min_length=1)
    grounding_expectations: str = Field(..., min_length=1)
    required_knowledge: list[str] = Field(default_factory=list)
    potential_tools: list[str] = Field(default_factory=list)
    assumptions: list[str] = Field(default_factory=list)
    uncertainties: list[str] = Field(default_factory=list)


class RequirementsUpdateRequest(BaseModel):
    requirements: StructuredRequirements


class GroundabilityEvidenceItem(BaseModel):
    document_id: str
    filename: str
    page_number: int | None = None
    section_title: str | None = None
    row_number: int | None = None
    chunk_id: str
    retrieval_score: float
    excerpt: str


class GroundabilityCheckItem(BaseModel):
    requirement: str
    critical: bool = True
    support_status: SupportStatus
    confidence: float = Field(ge=0.0, le=1.0)
    reason: str
    evidence: list[GroundabilityEvidenceItem] = Field(default_factory=list)


class GroundabilityReportSchema(BaseModel):
    overall_status: OverallGroundabilityStatus
    summary: str
    supported_count: int
    partial_count: int
    unsupported_count: int
    items: list[GroundabilityCheckItem] = Field(default_factory=list)
    warnings: list[str] = Field(default_factory=list)


class FactoryRunDetailResponse(BaseModel):
    id: str
    run_code: str
    knowledge_base_id: str | None = None
    knowledge_base_name: str | None = None
    status: str
    current_stage: str
    brief: str
    clarifications: list[ClarificationQuestionSchema] = Field(default_factory=list)
    remaining_clarification_budget: int = 5
    requirements: StructuredRequirements | None = None
    groundability_report: GroundabilityReportSchema | None = None
    final_score: float | None = None
    final_agent_id: str | None = None
    agent_id: str | None = None
    agent_name: str | None = None
    agent_version: str | None = None
    iteration_count: int = 0
    error_message: str | None = None
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None


class FactoryRunListItem(BaseModel):
    id: str
    run_code: str
    knowledge_base_id: str | None = None
    knowledge_base_name: str | None = None
    agent_name: str | None = None
    agent_version: str | None = None
    final_agent_id: str | None = None
    status: str
    current_stage: str
    brief_preview: str
    groundability_status: str | None = None
    final_score: float | None = None
    iteration_count: int = 0
    created_at: datetime
    updated_at: datetime
    completed_at: datetime | None = None
