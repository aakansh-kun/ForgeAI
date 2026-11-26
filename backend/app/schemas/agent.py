from datetime import datetime
from typing import Any, Literal
from pydantic import BaseModel, Field


ResponseStatus = Literal["answered", "refused", "insufficient_evidence"]


class ToolMetadata(BaseModel):
    tool_id: str
    name: str
    description: str
    capabilities: list[str] = Field(default_factory=list)
    input_schema: dict[str, Any] = Field(default_factory=dict)
    output_schema: dict[str, Any] = Field(default_factory=dict)
    requires_network: bool = False
    category: str = "utility"


class ToolSelectionDecision(BaseModel):
    tool_id: str
    name: str
    selected: bool
    reason: str
    confidence: float = Field(default=0.8, ge=0.0, le=1.0)


class ToolInvocationTrace(BaseModel):
    tool_id: str
    tool_name: str
    input_args: dict[str, Any] = Field(default_factory=dict)
    status: Literal["success", "error", "rejected"]
    latency_ms: float = 0.0
    result: dict[str, Any] | None = None
    error: str | None = None


class AgentIdentity(BaseModel):
    id: str
    name: str
    description: str
    version: str = "v1"


class AgentBehavior(BaseModel):
    system_prompt: str
    objective: str
    audience: str
    tone: str


class AgentScope(BaseModel):
    must_answer_topics: list[str] = Field(default_factory=list)
    must_refuse_topics: list[str] = Field(default_factory=list)
    unsupported_topics: list[str] = Field(default_factory=list)


class AgentGrounding(BaseModel):
    require_grounding: bool = True
    require_citations: bool = True
    refusal_on_insufficient_evidence: bool = True


class AgentRetrievalConfig(BaseModel):
    enabled: bool = True
    knowledge_base_id: str
    chunk_size: int = 512
    chunk_overlap: int = 64
    top_k: int = 5
    similarity_threshold: float = 0.2


class AgentOutputContract(BaseModel):
    format: str = "json"
    citation_format: str = "document_filename_page_chunk_id"
    refusal_format: str = "explicit_polite_refusal_with_scope_boundary"
    style_constraints: str = ""


class AgentModelConfig(BaseModel):
    preferred_provider: str = "groq"
    preferred_model: str = ""
    temperature: float = 0.1
    max_output_tokens: int = 1536


class AgentProvenance(BaseModel):
    factory_run_id: str
    requirements_version: str = "v1"
    prompt_template_version: str = "system-prompt-v1"
    created_at: datetime


class AgentDefinitionSchema(BaseModel):
    identity: AgentIdentity
    behavior: AgentBehavior
    scope: AgentScope
    grounding: AgentGrounding
    retrieval: AgentRetrievalConfig
    tools: list[ToolSelectionDecision] = Field(default_factory=list)
    output_contract: AgentOutputContract
    model: AgentModelConfig
    provenance: AgentProvenance


class CitationItem(BaseModel):
    document: str
    document_id: str | None = None
    page: int | None = None
    section_title: str | None = None
    row_number: int | None = None
    chunk_id: str
    retrieval_score: float | None = None
    excerpt: str | None = None


class AgentResponsePayload(BaseModel):
    answer: str
    status: ResponseStatus
    citations: list[CitationItem] = Field(default_factory=list)
    tools_used: list[str] = Field(default_factory=list)


class RetrievalTraceSchema(BaseModel):
    query: str
    top_k: int
    similarity_threshold: float | None = None
    total_hits: int
    chunk_ids: list[str] = Field(default_factory=list)
    sources: list[dict[str, Any]] = Field(default_factory=list)


class AgentSummaryResponse(BaseModel):
    id: str
    factory_run_id: str
    knowledge_base_id: str | None = None
    knowledge_base_name: str | None = None
    document_count: int = 0
    chunk_count: int = 0
    name: str
    description: str
    version: str
    status: str
    selected_tools: list[str] = Field(default_factory=list)
    quality_score: float | None = None
    created_at: datetime
    updated_at: datetime


class AgentVersionItem(BaseModel):
    version: str
    definition: AgentDefinitionSchema
    change_summary: str
    created_at: datetime


class AgentDetailResponse(BaseModel):
    id: str
    factory_run_id: str
    run_code: str | None = None
    knowledge_base_id: str | None = None
    knowledge_base_name: str | None = None
    embedding_model: str | None = None
    document_count: int = 0
    chunk_count: int = 0
    documents: list[dict[str, Any]] = Field(default_factory=list)
    name: str
    description: str
    version: str
    quality_score: float | None = None
    status: str
    definition: AgentDefinitionSchema
    versions: list[AgentVersionItem] = Field(default_factory=list)
    created_at: datetime
    updated_at: datetime


class ConversationCreateRequest(BaseModel):
    title: str | None = None


class ConversationUpdateRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)


class ConversationResponse(BaseModel):
    id: str
    agent_id: str
    title: str
    created_at: datetime
    updated_at: datetime


class MessageResponse(BaseModel):
    id: str
    conversation_id: str
    role: str
    content: str
    response_status: str | None = None
    sources: list[CitationItem] = Field(default_factory=list)
    tool_calls: list[ToolInvocationTrace] = Field(default_factory=list)
    retrieval_trace: RetrievalTraceSchema | None = None
    provider_meta: dict[str, Any] | None = None
    created_at: datetime


class ConversationDetailResponse(BaseModel):
    conversation: ConversationResponse
    messages: list[MessageResponse] = Field(default_factory=list)


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=4000)


class ChatTurnResponse(BaseModel):
    conversation: ConversationResponse
    user_message: MessageResponse
    assistant_message: MessageResponse
