from datetime import datetime, timezone
import uuid
from sqlalchemy import (
    String,
    Text,
    Integer,
    Float,
    Boolean,
    DateTime,
    ForeignKey,
    JSON,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.db.base import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _uuid() -> str:
    return str(uuid.uuid4())


class FactoryRun(Base):
    __tablename__ = "factory_runs"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    run_code: Mapped[str] = mapped_column(String(32), unique=True, index=True)
    knowledge_base_id: Mapped[str | None] = mapped_column(ForeignKey("knowledge_bases.id", ondelete="SET NULL"), nullable=True, index=True)
    status: Mapped[str] = mapped_column(String(32), default="draft", index=True)
    current_stage: Mapped[str] = mapped_column(String(64), default="brief")
    brief: Mapped[str] = mapped_column(Text)
    clarification_questions: Mapped[list | None] = mapped_column(JSON, nullable=True)
    clarification_answers: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    requirements: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    groundability_report: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    final_report: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    final_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    final_agent_id: Mapped[str | None] = mapped_column(String(64), nullable=True)

    documents: Mapped[list["Document"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan")
    clarifications: Mapped[list["ClarificationExchange"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan", order_by="ClarificationExchange.question_order")
    agents: Mapped[list["Agent"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan")
    evaluation_sets: Mapped[list["EvaluationSet"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan")
    evaluations: Mapped[list["Evaluation"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan")
    iterations: Mapped[list["Iteration"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan")
    artifacts: Mapped[list["Artifact"]] = relationship(back_populates="factory_run", cascade="all, delete-orphan")


class ClarificationExchange(Base):
    __tablename__ = "clarification_exchanges"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    question_order: Mapped[int] = mapped_column(Integer)
    question: Mapped[str] = mapped_column(Text)
    reason_needed: Mapped[str] = mapped_column(Text)
    answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    factory_run: Mapped["FactoryRun"] = relationship(back_populates="clarifications")


class Agent(Base):
    __tablename__ = "agents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    knowledge_base_id: Mapped[str | None] = mapped_column(ForeignKey("knowledge_bases.id", ondelete="SET NULL"), nullable=True, index=True)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str] = mapped_column(Text)
    version: Mapped[str] = mapped_column(String(16), default="v1")
    definition: Mapped[dict] = mapped_column(JSON)
    quality_score: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(32), default="ready")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

    factory_run: Mapped["FactoryRun"] = relationship(back_populates="agents")
    conversations: Mapped[list["Conversation"]] = relationship(back_populates="agent", cascade="all, delete-orphan")
    versions: Mapped[list["AgentVersion"]] = relationship(back_populates="agent", cascade="all, delete-orphan", order_by="AgentVersion.created_at")


class AgentVersion(Base):
    __tablename__ = "agent_versions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id", ondelete="CASCADE"), index=True)
    version: Mapped[str] = mapped_column(String(16))
    definition: Mapped[dict] = mapped_column(JSON)
    change_summary: Mapped[str] = mapped_column(Text, default="Initial generated agent")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    agent: Mapped["Agent"] = relationship(back_populates="versions")


class KnowledgeBase(Base):
    __tablename__ = "knowledge_bases"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    name: Mapped[str] = mapped_column(String(128))
    description: Mapped[str] = mapped_column(Text, default="")
    index_status: Mapped[str] = mapped_column(String(32), default="empty")  # empty | indexing | ready | failed
    embedding_model: Mapped[str] = mapped_column(String(256))
    chunk_size: Mapped[int] = mapped_column(Integer, default=512)
    chunk_overlap: Mapped[int] = mapped_column(Integer, default=64)
    document_count: Mapped[int] = mapped_column(Integer, default=0)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    index_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

    documents: Mapped[list["Document"]] = relationship(back_populates="knowledge_base", cascade="all, delete-orphan")
    chunks: Mapped[list["DocumentChunk"]] = relationship(back_populates="knowledge_base", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    knowledge_base_id: Mapped[str] = mapped_column(ForeignKey("knowledge_bases.id", ondelete="CASCADE"), index=True)
    factory_run_id: Mapped[str | None] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), nullable=True, index=True)
    original_filename: Mapped[str] = mapped_column(String(256))
    stored_filename: Mapped[str] = mapped_column(String(256))
    storage_path: Mapped[str] = mapped_column(Text)
    file_type: Mapped[str] = mapped_column(String(32))
    mime_type: Mapped[str] = mapped_column(String(128), default="application/octet-stream")
    size_bytes: Mapped[int] = mapped_column(Integer)
    checksum: Mapped[str] = mapped_column(String(64), index=True)
    processing_status: Mapped[str] = mapped_column(String(32), default="uploaded")
    page_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    chunk_count: Mapped[int] = mapped_column(Integer, default=0)
    processing_error: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

    knowledge_base: Mapped["KnowledgeBase"] = relationship(back_populates="documents")
    factory_run: Mapped["FactoryRun | None"] = relationship(back_populates="documents")
    chunks: Mapped[list["DocumentChunk"]] = relationship(back_populates="document", cascade="all, delete-orphan")


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    knowledge_base_id: Mapped[str] = mapped_column(ForeignKey("knowledge_bases.id", ondelete="CASCADE"), index=True)
    document_id: Mapped[str] = mapped_column(ForeignKey("documents.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(256))
    chunk_index: Mapped[int] = mapped_column(Integer)
    vector_index: Mapped[int | None] = mapped_column(Integer, nullable=True, index=True)
    page_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    section_title: Mapped[str | None] = mapped_column(String(256), nullable=True)
    row_number: Mapped[int | None] = mapped_column(Integer, nullable=True)
    text: Mapped[str] = mapped_column(Text)
    char_count: Mapped[int] = mapped_column(Integer)
    token_estimate: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    knowledge_base: Mapped["KnowledgeBase"] = relationship(back_populates="chunks")
    document: Mapped["Document"] = relationship(back_populates="chunks")


class EvaluationSet(Base):
    """Metadata container for one generated batch of eval cases."""
    __tablename__ = "evaluation_sets"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    agent_id: Mapped[str | None] = mapped_column(ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True)
    case_count: Mapped[int] = mapped_column(Integer, default=0)
    category_distribution: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    generation_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    factory_run: Mapped["FactoryRun"] = relationship(back_populates="evaluation_sets")


class Evaluation(Base):
    __tablename__ = "evaluations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    eval_set_id: Mapped[str | None] = mapped_column(ForeignKey("evaluation_sets.id", ondelete="SET NULL"), nullable=True, index=True)
    case_index: Mapped[int] = mapped_column(Integer)
    category: Mapped[str] = mapped_column(String(64))  # answerable | out_of_scope | edge_case | multi_doc
    question: Mapped[str] = mapped_column(Text)
    expected_source: Mapped[str | None] = mapped_column(String(256), nullable=True)
    expected_sources: Mapped[list | None] = mapped_column(JSON, nullable=True)  # [{doc_id, filename, chunk_id, excerpt}]
    expected_facts: Mapped[list | None] = mapped_column(JSON, nullable=True)
    expected_behavior: Mapped[str] = mapped_column(String(64), default="answer")  # answer | refuse
    difficulty: Mapped[str] = mapped_column(String(32), default="medium")  # easy | medium | hard
    generation_metadata: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    factory_run: Mapped["FactoryRun"] = relationship(back_populates="evaluations")
    results: Mapped[list["EvaluationResult"]] = relationship(back_populates="evaluation", cascade="all, delete-orphan")


class Iteration(Base):
    __tablename__ = "iterations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    agent_id: Mapped[str | None] = mapped_column(ForeignKey("agents.id", ondelete="SET NULL"), nullable=True, index=True)
    agent_version: Mapped[str] = mapped_column(String(16), default="v1")
    iteration_number: Mapped[int] = mapped_column(Integer)
    overall_score: Mapped[float] = mapped_column(Float)
    correctness_score: Mapped[float] = mapped_column(Float)
    grounding_score: Mapped[float] = mapped_column(Float)
    retrieval_quality_score: Mapped[float] = mapped_column(Float)
    refusal_accuracy_score: Mapped[float] = mapped_column(Float)
    passed_count: Mapped[int] = mapped_column(Integer)
    failed_count: Mapped[int] = mapped_column(Integer)
    evaluation_error_count: Mapped[int] = mapped_column(Integer, default=0)
    stop_reason: Mapped[str | None] = mapped_column(String(64), nullable=True)  # target_reached | no_improvement | regression | budget_exhausted | no_actionable
    applied_changes: Mapped[list | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    factory_run: Mapped["FactoryRun"] = relationship(back_populates="iterations")
    results: Mapped[list["EvaluationResult"]] = relationship(back_populates="iteration", cascade="all, delete-orphan")


class EvaluationResult(Base):
    __tablename__ = "evaluation_results"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    evaluation_id: Mapped[str] = mapped_column(ForeignKey("evaluations.id", ondelete="CASCADE"), index=True)
    iteration_id: Mapped[str] = mapped_column(ForeignKey("iterations.id", ondelete="CASCADE"), index=True)
    passed: Mapped[bool] = mapped_column(Boolean)
    score: Mapped[float] = mapped_column(Float)
    agent_response: Mapped[str] = mapped_column(Text)
    retrieved_sources: Mapped[list | None] = mapped_column(JSON, nullable=True)
    deterministic_checks: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    judge_scores: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    failure_category: Mapped[str | None] = mapped_column(String(64), nullable=True)
    failure_explanation: Mapped[str | None] = mapped_column(Text, nullable=True)
    failure_evidence: Mapped[str | None] = mapped_column(Text, nullable=True)
    recommended_fix: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    evaluation: Mapped["Evaluation"] = relationship(back_populates="results")
    iteration: Mapped["Iteration"] = relationship(back_populates="results")


class Conversation(Base):
    __tablename__ = "conversations"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    agent_id: Mapped[str] = mapped_column(ForeignKey("agents.id", ondelete="CASCADE"), index=True)
    title: Mapped[str] = mapped_column(String(256), default="New Conversation")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow, onupdate=_utcnow)

    agent: Mapped["Agent"] = relationship(back_populates="conversations")
    messages: Mapped[list["Message"]] = relationship(back_populates="conversation", cascade="all, delete-orphan")


class Message(Base):
    __tablename__ = "messages"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    conversation_id: Mapped[str] = mapped_column(ForeignKey("conversations.id", ondelete="CASCADE"), index=True)
    role: Mapped[str] = mapped_column(String(32))  # user | assistant | system
    content: Mapped[str] = mapped_column(Text)
    response_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    sources: Mapped[list | None] = mapped_column(JSON, nullable=True)
    tool_calls: Mapped[list | None] = mapped_column(JSON, nullable=True)
    retrieval_trace: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    provider_meta: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    conversation: Mapped["Conversation"] = relationship(back_populates="messages")


class LLMUsage(Base):
    __tablename__ = "llm_usage"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    provider: Mapped[str] = mapped_column(String(32), index=True)
    model: Mapped[str] = mapped_column(String(128))
    operation: Mapped[str] = mapped_column(String(64))  # generate | generate_json | judge
    input_tokens_approx: Mapped[int] = mapped_column(Integer, default=0)
    output_tokens_approx: Mapped[int] = mapped_column(Integer, default=0)
    latency_ms: Mapped[float] = mapped_column(Float, default=0.0)
    retries: Mapped[int] = mapped_column(Integer, default=0)
    used_fallback: Mapped[bool] = mapped_column(Boolean, default=False)
    success: Mapped[bool] = mapped_column(Boolean, default=True)
    error_message: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class Artifact(Base):
    __tablename__ = "artifacts"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    artifact_type: Mapped[str] = mapped_column(String(64))
    file_path: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    factory_run: Mapped["FactoryRun"] = relationship(back_populates="artifacts")


class OptimizationChange(Base):
    """Records one targeted change applied by the optimizer."""
    __tablename__ = "optimization_changes"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    iteration_number: Mapped[int] = mapped_column(Integer)
    failure_category: Mapped[str] = mapped_column(String(64))
    target_component: Mapped[str] = mapped_column(String(64))  # retrieval | system_prompt | scope
    parameter_or_section: Mapped[str] = mapped_column(String(128))
    old_value: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    new_value: Mapped[dict | None] = mapped_column(JSON, nullable=True)
    reason: Mapped[str] = mapped_column(Text)
    expected_effect: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)


class QualityReport(Base):
    """Final quality report after all optimization iterations."""
    __tablename__ = "quality_reports"

    id: Mapped[str] = mapped_column(String(64), primary_key=True, default=_uuid)
    factory_run_id: Mapped[str] = mapped_column(ForeignKey("factory_runs.id", ondelete="CASCADE"), index=True)
    final_agent_id: Mapped[str | None] = mapped_column(ForeignKey("agents.id", ondelete="SET NULL"), nullable=True)
    final_version: Mapped[str] = mapped_column(String(16))
    iterations_run: Mapped[int] = mapped_column(Integer)
    stop_reason: Mapped[str] = mapped_column(String(64))
    report_json: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_utcnow)

    factory_run: Mapped["FactoryRun"] = relationship()
