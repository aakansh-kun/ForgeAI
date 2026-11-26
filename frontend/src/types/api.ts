export interface HealthResponse {
  status: string;
  app_name: string;
  environment: string;
  database_connected: boolean;
  timestamp: string;
}

export interface ProviderStatus {
  provider: "groq" | "gemini";
  role: "primary" | "fallback";
  model: string;
  configured: boolean;
  status: "online" | "ready" | "unconfigured" | "degraded";
  request_count: number;
  input_tokens_approx: number;
  output_tokens_approx: number;
  fallback_count: number;
  failure_count: number;
  avg_latency_ms: number;
}

export interface RecentRunSummary {
  id: string;
  run_code: string;
  agent_name?: string | null;
  status: string;
  current_stage: string;
  brief_preview: string;
  final_score: number | null;
  iterations_count?: number;
  created_at: string;
}

export interface RecentAgentSummary {
  id: string;
  name: string;
  description: string;
  version?: string;
  quality_score: number | null;
  status: string;
  created_at: string;
}

export interface QualityImprovementSummary {
  run_id?: string;
  run_code: string;
  agent_name: string;
  initial_score: number;
  final_score: number;
  delta: number;
  iterations_count: number;
}

export interface RecentEvaluationSummary {
  iteration_id: string;
  factory_run_id: string;
  run_code: string;
  agent_name: string;
  agent_version: string;
  iteration_number: number;
  overall_score: number;
  passed_count: number;
  failed_count: number;
  total_cases: number;
  created_at: string;
}

export interface OverviewResponse {
  agents_built: number;
  factory_runs: number;
  average_quality_score: number | null;
  evaluations_executed: number;
  recent_runs: RecentRunSummary[];
  latest_agents: RecentAgentSummary[];
  recent_evaluations?: RecentEvaluationSummary[];
  quality_improvements: QualityImprovementSummary[];
  providers: ProviderStatus[];
}

export interface PublicSettings {
  app_name: string;
  app_env: string;
  primary_llm_provider: string;
  fallback_llm_provider: string;
  groq_model: string;
  groq_configured: boolean;
  gemini_model: string;
  gemini_configured: boolean;
  llm_timeout_seconds: number;
  llm_max_retries: number;
  database_backend: string;
}

export interface KnowledgeBase {
  id: string;
  name: string;
  description: string;
  index_status: "empty" | "indexing" | "ready" | "failed" | string;
  embedding_model: string;
  chunk_size: number;
  chunk_overlap: number;
  document_count: number;
  chunk_count: number;
  index_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeDocument {
  id: string;
  knowledge_base_id: string;
  original_filename: string;
  file_type: string;
  mime_type: string;
  size_bytes: number;
  checksum: string;
  processing_status:
    | "uploaded"
    | "parsing"
    | "chunking"
    | "embedding"
    | "indexing"
    | "ready"
    | "failed"
    | string;
  page_count: number | null;
  chunk_count: number;
  processing_error: string | null;
  created_at: string;
  updated_at: string;
}

export interface DocumentChunk {
  id: string;
  document_id: string;
  filename: string;
  chunk_index: number;
  page_number: number | null;
  section_title: string | null;
  row_number: number | null;
  text: string;
  char_count: number;
  token_estimate: number;
}

export interface DocumentDetail {
  document: KnowledgeDocument;
  chunks: DocumentChunk[];
}

export interface UploadResultItem {
  filename: string;
  accepted: boolean;
  document: KnowledgeDocument | null;
  error: string | null;
}

export interface UploadResponse {
  knowledge_base_id: string;
  accepted_count: number;
  rejected_count: number;
  results: UploadResultItem[];
}

export interface RetrievalHit {
  rank: number;
  chunk_id: string;
  document_id: string;
  filename: string;
  page_number: number | null;
  section_title: string | null;
  row_number: number | null;
  score: number;
  text: string;
}

export interface RetrieveResponse {
  knowledge_base_id: string;
  query: string;
  top_k: number;
  similarity_threshold: number | null;
  total_hits: number;
  hits: RetrievalHit[];
}

export type RequirementSource =
  | "user_brief"
  | "clarification"
  | "document_evidence"
  | "system_inference";

export type SupportStatus = "SUPPORTED" | "PARTIALLY_SUPPORTED" | "UNSUPPORTED";
export type OverallGroundabilityStatus =
  | "READY"
  | "READY_WITH_WARNINGS"
  | "INSUFFICIENT_KNOWLEDGE";

export interface ClarificationQuestion {
  id: string;
  question_order: number;
  question: string;
  reason_needed: string;
  answer: string | null;
  created_at: string;
  answered_at: string | null;
}

export interface TracedRequirementItem {
  text: string;
  source: RequirementSource;
  critical: boolean;
}

export interface StructuredRequirements {
  agent_name: string;
  objective: string;
  scope: string;
  target_audience: string;
  tone: string;
  must_answer_topics: TracedRequirementItem[];
  must_refuse_topics: TracedRequirementItem[];
  expected_answer_behavior: string;
  citation_expectations: string;
  grounding_expectations: string;
  required_knowledge: string[];
  potential_tools: string[];
  assumptions: string[];
  uncertainties: string[];
}

export interface GroundabilityEvidenceItem {
  document_id: string;
  filename: string;
  page_number: number | null;
  section_title: string | null;
  row_number: number | null;
  chunk_id: string;
  retrieval_score: number;
  excerpt: string;
}

export interface GroundabilityCheckItem {
  requirement: string;
  critical: boolean;
  support_status: SupportStatus;
  confidence: number;
  reason: string;
  evidence: GroundabilityEvidenceItem[];
}

export interface GroundabilityReport {
  overall_status: OverallGroundabilityStatus;
  summary: string;
  supported_count: number;
  partial_count: number;
  unsupported_count: number;
  items: GroundabilityCheckItem[];
  warnings: string[];
}

export interface FactoryRunDetail {
  id: string;
  run_code: string;
  knowledge_base_id: string | null;
  knowledge_base_name: string | null;
  status: string;
  current_stage: string;
  brief: string;
  clarifications: ClarificationQuestion[];
  remaining_clarification_budget: number;
  requirements: StructuredRequirements | null;
  groundability_report: GroundabilityReport | null;
  final_score?: number | null;
  final_agent_id?: string | null;
  agent_id?: string | null;
  agent_name?: string | null;
  agent_version?: string | null;
  iteration_count?: number;
  error_message: string | null;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface FactoryRunListItem {
  id: string;
  run_code: string;
  knowledge_base_id: string | null;
  knowledge_base_name: string | null;
  agent_name: string | null;
  agent_version?: string | null;
  final_agent_id?: string | null;
  status: string;
  current_stage: string;
  brief_preview: string;
  groundability_status: string | null;
  final_score?: number | null;
  iteration_count?: number;
  created_at: string;
  updated_at: string;
  completed_at?: string | null;
}

export interface ToolSelectionDecision {
  tool_id: string;
  name: string;
  selected: boolean;
  reason: string;
  confidence: number;
}

export interface ToolInvocationTrace {
  tool_id: string;
  tool_name: string;
  input_args: Record<string, unknown>;
  status: "success" | "error" | "rejected";
  latency_ms: number;
  result: Record<string, unknown> | null;
  error: string | null;
}

export interface AgentDefinition {
  identity: {
    id: string;
    name: string;
    description: string;
    version: string;
  };
  behavior: {
    system_prompt: string;
    objective: string;
    audience: string;
    tone: string;
  };
  scope: {
    must_answer_topics: string[];
    must_refuse_topics: string[];
    unsupported_topics: string[];
  };
  grounding: {
    require_grounding: boolean;
    require_citations: boolean;
    refusal_on_insufficient_evidence: boolean;
  };
  retrieval: {
    enabled: boolean;
    knowledge_base_id: string;
    chunk_size: number;
    chunk_overlap: number;
    top_k: number;
    similarity_threshold: number;
  };
  tools: ToolSelectionDecision[];
  output_contract: {
    format: string;
    citation_format: string;
    refusal_format: string;
    style_constraints: string;
  };
  model: {
    preferred_provider: string;
    preferred_model: string;
    temperature: number;
    max_output_tokens: number;
  };
  provenance: {
    factory_run_id: string;
    requirements_version: string;
    prompt_template_version: string;
    created_at: string;
  };
}

export interface AgentSummary {
  id: string;
  factory_run_id: string;
  knowledge_base_id: string | null;
  knowledge_base_name: string | null;
  document_count: number;
  chunk_count: number;
  name: string;
  description: string;
  version: string;
  status: string;
  selected_tools: string[];
  quality_score: number | null;
  created_at: string;
  updated_at: string;
}

export interface AgentVersionItem {
  version: string;
  definition: AgentDefinition;
  change_summary: string;
  created_at: string;
}

export interface AgentDetail {
  id: string;
  factory_run_id: string;
  run_code: string | null;
  knowledge_base_id: string | null;
  knowledge_base_name: string | null;
  embedding_model: string | null;
  document_count: number;
  chunk_count: number;
  documents: {
    id: string;
    filename: string;
    file_type: string;
    chunk_count: number;
    page_count: number | null;
    status: string;
  }[];
  name: string;
  description: string;
  version: string;
  quality_score?: number | null;
  status: string;
  definition: AgentDefinition;
  versions?: AgentVersionItem[];
  created_at: string;
  updated_at: string;
}

export interface CitationItem {
  document: string;
  document_id: string | null;
  page: number | null;
  section_title: string | null;
  row_number: number | null;
  chunk_id: string;
  retrieval_score: number | null;
  excerpt: string | null;
}

export interface Conversation {
  id: string;
  agent_id: string;
  title: string;
  created_at: string;
  updated_at: string;
}

export interface RetrievalTrace {
  query: string;
  top_k: number;
  similarity_threshold: number | null;
  total_hits: number;
  chunk_ids: string[];
  sources: {
    chunk_id: string;
    filename: string;
    page_number: number | null;
    score: number;
  }[];
}

export interface ChatMessage {
  id: string;
  conversation_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  response_status: "answered" | "refused" | "insufficient_evidence" | null;
  sources: CitationItem[];
  tool_calls: ToolInvocationTrace[];
  retrieval_trace?: RetrievalTrace | null;
  provider_meta: Record<string, unknown> | null;
  created_at: string;
}

export interface ConversationDetail {
  conversation: Conversation;
  messages: ChatMessage[];
}

export interface ChatTurnResponse {
  conversation: Conversation;
  user_message: ChatMessage;
  assistant_message: ChatMessage;
}

// ============================================================
// Phase 5 — Evaluation types
// ============================================================

export interface ExpectedSourceRef {
  doc_id: string;
  filename: string;
  chunk_id: string;
  excerpt: string;
  page_number?: number | null;
}

export interface EvalCase {
  id: string;
  factory_run_id: string;
  eval_set_id: string | null;
  case_index: number;
  category: "answerable" | "out_of_scope" | "edge_case" | "multi_doc";
  question: string;
  expected_behavior: "answer" | "refuse";
  expected_facts: string[];
  expected_sources: ExpectedSourceRef[];
  difficulty: "easy" | "medium" | "hard";
  created_at: string;
}

export interface EvalSet {
  id: string;
  factory_run_id: string;
  agent_id: string | null;
  case_count: number;
  category_distribution: Record<string, number>;
  generation_metadata: Record<string, unknown>;
  created_at: string;
}

export interface EvalSetResponse {
  eval_set: EvalSet | null;
  cases: (EvalCase & {
    question?: string;
    category?: string;
    expected_behavior?: string;
    expected_facts?: string[];
  })[];
  total: number;
}

export interface DeterministicChecks {
  response_valid: boolean;
  behavior_match: boolean;
  citations_valid: boolean;
  expected_source_retrieved: boolean;
  authorized_tools_only: boolean;
  expected_facts_basic: boolean;
}

export interface LLMJudgeScores {
  correctness: number;
  grounding: number;
  hallucination_detected: boolean;
  unsupported_claims: string[];
  reasoning: string;
}

export interface EvalResult {
  id: string;
  evaluation_id: string;
  iteration_id: string;
  passed: boolean;
  score: number;
  agent_response: string;
  retrieved_sources: { chunk_id: string }[];
  deterministic_checks: DeterministicChecks | null;
  judge_scores: LLMJudgeScores | null;
  failure_category: "retrieval_miss" | "prompt_defect" | "hallucination" | "wrong_refusal" | "evaluation_error" | null;
  failure_explanation: string | null;
  failure_evidence: string | null;
  recommended_fix: string | null;
  created_at: string;
  // enriched from evaluation join
  question?: string;
  category?: string;
  expected_behavior?: string;
  expected_facts?: string[];
}

export interface EvalResultsResponse {
  iteration_id: string;
  iteration_number: number;
  results: EvalResult[];
  total: number;
}

export interface Scorecard {
  iteration_id: string;
  factory_run_id: string;
  agent_id: string | null;
  agent_version: string;
  iteration_number: number;
  overall_score: number;
  correctness_score: number;
  grounding_score: number;
  retrieval_quality_score: number;
  refusal_accuracy_score: number;
  passed_count: number;
  failed_count: number;
  evaluation_error_count: number;
  total_cases: number;
  pass_rate: number;
  stop_reason: string | null;
  applied_changes: Record<string, unknown>[] | null;
  created_at: string;
}

export interface IterationSummary {
  iteration_number: number;
  agent_version: string;
  overall_score: number;
  passed_count: number;
  failed_count: number;
  stop_reason: string | null;
}

export interface QualityReport {
  factory_run_id: string;
  final_agent_id: string | null;
  final_version: string;
  iterations_run: number;
  stop_reason: string;
  overall_score: number;
  correctness_score: number;
  grounding_score: number;
  retrieval_quality_score: number;
  refusal_accuracy_score: number;
  total_cases: number;
  passed_count: number;
  failed_count: number;
  iteration_history: IterationSummary[];
  failure_analysis: Record<string, number>;
  recommendations: string[];
  honest_summary: string;
  generated_at: string;
}

export interface EvalProgressEvent {
  message: string;
}

// ============================================================
// Phase 6 — Libraries, Optimization Changes & Artifacts
// ============================================================

export interface EvaluationRunSummary {
  factory_run_id: string;
  run_code: string;
  agent_id: string | null;
  agent_name: string;
  agent_version: string;
  iterations_count: number;
  latest_iteration: number;
  total_cases: number;
  passed_count: number;
  failed_count: number;
  overall_score: number;
  status: string;
  created_at: string;
}

export interface QualityReportListItem {
  id: string;
  factory_run_id: string;
  run_code: string;
  agent_id: string | null;
  agent_name: string;
  final_version: string;
  overall_score: number;
  iterations_run: number;
  stop_reason: string;
  total_cases: number;
  passed_count: number;
  failed_count: number;
  created_at: string;
}

export interface OptimizationChangeItem {
  id: string;
  factory_run_id: string;
  iteration_number: number;
  failure_category: string;
  target_component: string;
  parameter_or_section: string;
  old_value: Record<string, unknown> | null;
  new_value: Record<string, unknown> | null;
  reason: string;
  expected_effect: string;
  created_at: string;
}

export interface ArtifactItem {
  name: string;
  relative_path: string;
  size_bytes: number;
  available: boolean;
  source: string;
}

export interface RunArtifactsResponse {
  run_id: string;
  run_code: string;
  artifacts: ArtifactItem[];
  integrity_ok: boolean;
  integrity_warnings: string[];
}

