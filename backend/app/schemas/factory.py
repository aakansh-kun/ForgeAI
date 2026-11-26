from typing import Any, Literal
from pydantic import BaseModel, Field


class ToolSelection(BaseModel):
    name: str
    selected: bool
    reason: str


class RetrievalConfig(BaseModel):
    chunk_size: int = 512
    chunk_overlap: int = 64
    top_k: int = 4
    similarity_threshold: float = 0.25


class AgentRequirements(BaseModel):
    agent_name: str
    objective: str
    scope: str
    target_audience: str
    tone: str
    must_answer_topics: list[str]
    must_refuse_topics: list[str]
    expected_output_behavior: str
    required_knowledge: list[str]
    possible_tools: list[str]


class GroundabilityReport(BaseModel):
    status: Literal["supported", "partial", "unsupported"]
    supported_requirements: list[str]
    partially_supported_requirements: list[str]
    unsupported_requirements: list[str]
    missing_knowledge: list[str]
    warnings: list[str]


class AgentDefinition(BaseModel):
    name: str
    description: str
    system_prompt: str
    retrieval: RetrievalConfig
    selected_tools: list[ToolSelection]
    refusal_behavior: str
    citation_behavior: str
    output_contract: str
    model_configuration: dict[str, Any] = Field(default_factory=dict)


class EvalCaseSchema(BaseModel):
    case_index: int
    category: Literal["answerable", "out_of_scope", "edge_case"]
    question: str
    expected_source: str | None = None
    expected_facts: list[str] = Field(default_factory=list)
    expected_behavior: Literal["answer", "refuse"] = "answer"


FailureCategory = Literal[
    "retrieval_miss",
    "prompt_defect",
    "hallucination",
    "wrong_refusal",
]


class FailureClassification(BaseModel):
    evaluation_id: str
    category: FailureCategory
    explanation: str
    evidence: str
    recommended_fix: str
