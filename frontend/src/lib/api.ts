import type {
  AgentDetail,
  AgentSummary,
  ChatTurnResponse,
  Conversation,
  ConversationDetail,
  DocumentDetail,
  EvalProgressEvent,
  EvalResult,
  EvalResultsResponse,
  EvalSetResponse,
  EvaluationRunSummary,
  FactoryRunDetail,
  FactoryRunListItem,
  HealthResponse,
  KnowledgeBase,
  KnowledgeDocument,
  OptimizationChangeItem,
  OverviewResponse,
  ProviderStatus,
  PublicSettings,
  QualityReport,
  QualityReportListItem,
  RetrieveResponse,
  RunArtifactsResponse,
  Scorecard,
  UploadResponse,
} from "../types/api";

async function fetchJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    let detail = `API ${path} failed with status ${res.status}`;
    try {
      const errBody = (await res.json()) as { detail?: string };
      if (errBody?.detail) detail = errBody.detail;
    } catch {
      // ignore non-JSON error
    }
    throw new Error(detail);
  }
  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  getHealth: () => fetchJson<HealthResponse>("/api/health"),
  getOverview: () => fetchJson<OverviewResponse>("/api/overview"),
  getProviderStatuses: () => fetchJson<ProviderStatus[]>("/api/providers/status"),
  getSettings: () => fetchJson<PublicSettings>("/api/settings"),
  getRuns: () => fetchJson<unknown[]>("/api/runs"),
  getEvaluations: () => fetchJson<unknown[]>("/api/evaluations"),

  // Knowledge Bases & RAG
  listKnowledgeBases: () => fetchJson<KnowledgeBase[]>("/api/knowledge-bases"),
  createKnowledgeBase: (payload: {
    name: string;
    description?: string;
    chunk_size?: number;
    chunk_overlap?: number;
  }) =>
    fetchJson<KnowledgeBase>("/api/knowledge-bases", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  deleteKnowledgeBase: (kbId: string) =>
    fetchJson<void>(`/api/knowledge-bases/${kbId}`, { method: "DELETE" }),
  listDocuments: (kbId: string) =>
    fetchJson<KnowledgeDocument[]>(`/api/knowledge-bases/${kbId}/documents`),
  uploadDocuments: (kbId: string, files: File[]) => {
    const formData = new FormData();
    files.forEach((file) => formData.append("files", file));
    return fetchJson<UploadResponse>(`/api/knowledge-bases/${kbId}/documents`, {
      method: "POST",
      body: formData,
    });
  },
  indexKnowledgeBase: (
    kbId: string,
    payload?: { chunk_size?: number; chunk_overlap?: number; rebuild?: boolean }
  ) =>
    fetchJson<KnowledgeBase>(`/api/knowledge-bases/${kbId}/index`, {
      method: "POST",
      body: JSON.stringify(payload ?? {}),
    }),
  inspectDocument: (docId: string) =>
    fetchJson<DocumentDetail>(`/api/documents/${docId}`),
  deleteDocument: (docId: string) =>
    fetchJson<KnowledgeBase>(`/api/documents/${docId}`, { method: "DELETE" }),
  retrieve: (
    kbId: string,
    payload: { query: string; top_k: number; similarity_threshold?: number | null }
  ) =>
    fetchJson<RetrieveResponse>(`/api/knowledge-bases/${kbId}/retrieve`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  // Phase 3: Factory Runs, Intake & Groundability
  createFactoryRun: (payload: { brief: string; knowledge_base_id: string }) =>
    fetchJson<FactoryRunDetail>("/api/factory-runs", {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  listFactoryRuns: () => fetchJson<FactoryRunListItem[]>("/api/factory-runs"),
  getFactoryRun: (runId: string) => fetchJson<FactoryRunDetail>(`/api/factory-runs/${runId}`),
  runIntake: (runId: string) =>
    fetchJson<FactoryRunDetail>(`/api/factory-runs/${runId}/intake`, { method: "POST" }),
  submitClarification: (
    runId: string,
    payload: { question_id?: string; answer?: string; skip_remaining?: boolean }
  ) =>
    fetchJson<FactoryRunDetail>(`/api/factory-runs/${runId}/clarify`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),
  runGroundability: (runId: string) =>
    fetchJson<FactoryRunDetail>(`/api/factory-runs/${runId}/groundability`, { method: "POST" }),
  recoverFactoryRun: (runId: string) =>
    fetchJson<FactoryRunDetail>(`/api/factory-runs/${runId}/recover`, { method: "POST" }),

  // Phase 4: Agent Generation, Details & Chat Runtime
  generateAgent: (runId: string) =>
    fetchJson<AgentDetail>(`/api/factory-runs/${runId}/generate-agent`, { method: "POST" }),
  generateAgentStream: async (
    runId: string,
    onEvent: (evt: { stage: string; status: string; message?: string; agent?: AgentDetail }) => void
  ): Promise<AgentDetail | null> => {
    const res = await fetch(`/api/factory-runs/${runId}/generate-agent-stream`, {
      method: "POST",
      headers: { Accept: "text/event-stream" },
    });
    if (!res.ok || !res.body) {
      throw new Error(`Agent generation stream failed (${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finalAgent: AgentDetail | null = null;

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() ?? "";
      for (const block of lines) {
        const line = block.trim();
        if (!line.startsWith("data:")) continue;
        const payload = JSON.parse(line.slice(5).trim()) as {
          stage: string;
          status: string;
          message?: string;
          agent?: AgentDetail;
        };
        onEvent(payload);
        if (payload.stage === "error") {
          throw new Error(payload.message ?? "Agent generation failed");
        }
        if (payload.stage === "done" && payload.agent) {
          finalAgent = payload.agent;
        }
      }
    }
    return finalAgent;
  },
  listAgents: () => fetchJson<AgentSummary[]>("/api/agents"),
  getAgentDetail: (agentId: string) => fetchJson<AgentDetail>(`/api/agents/${agentId}`),
  listConversations: (agentId: string) =>
    fetchJson<Conversation[]>(`/api/agents/${agentId}/conversations`),
  createConversation: (agentId: string, title?: string) =>
    fetchJson<Conversation>(`/api/agents/${agentId}/conversations`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  getConversationDetail: (conversationId: string) =>
    fetchJson<ConversationDetail>(`/api/conversations/${conversationId}`),
  renameConversation: (conversationId: string, title: string) =>
    fetchJson<Conversation>(`/api/conversations/${conversationId}`, {
      method: "PATCH",
      body: JSON.stringify({ title }),
    }),
  deleteConversation: (conversationId: string) =>
    fetchJson<void>(`/api/conversations/${conversationId}`, {
      method: "DELETE",
    }),
  sendChatMessage: (conversationId: string, message: string) =>
    fetchJson<ChatTurnResponse>(`/api/conversations/${conversationId}/messages`, {
      method: "POST",
      body: JSON.stringify({ message }),
    }),

  // Phase 5: Evaluation Pipeline
  getEvalSet: (runId: string) =>
    fetchJson<EvalSetResponse>(`/api/factory-runs/${runId}/eval-set`),

  getScorecards: (runId: string) =>
    fetchJson<Scorecard[]>(`/api/factory-runs/${runId}/scorecards`),

  getQualityReport: (runId: string) =>
    fetchJson<QualityReport>(`/api/factory-runs/${runId}/quality-report`),

  getEvaluationResults: (runId: string, iterationNumber?: number, failureCategory?: string) => {
    const params = new URLSearchParams();
    if (iterationNumber !== undefined) params.append("iteration_number", String(iterationNumber));
    if (failureCategory) params.append("failure_category", failureCategory);
    const qs = params.toString() ? `?${params.toString()}` : "";
    return fetchJson<EvalResultsResponse>(`/api/factory-runs/${runId}/evaluations${qs}`);
  },

  getOneEvalResult: (resultId: string) =>
    fetchJson<EvalResult>(`/api/evaluation-results/${resultId}`),

  // Phase 6: Libraries, Optimization Changes, Export & Artifacts
  listEvaluationRuns: () =>
    fetchJson<EvaluationRunSummary[]>("/api/evaluations/runs"),

  listReports: () =>
    fetchJson<QualityReportListItem[]>("/api/reports"),

  getOptimizationChanges: (runId: string) =>
    fetchJson<OptimizationChangeItem[]>(`/api/factory-runs/${runId}/optimization-changes`),

  listRunArtifacts: (runId: string) =>
    fetchJson<RunArtifactsResponse>(`/api/factory-runs/${runId}/artifacts`),

  getArtifactContent: async (runId: string, relativePath: string): Promise<string> => {
    const res = await fetch(
      `/api/factory-runs/${runId}/artifacts/content?path=${encodeURIComponent(relativePath)}`
    );
    if (!res.ok) {
      throw new Error(`Failed to fetch artifact (${res.status})`);
    }
    return res.text();
  },

  getReportExportUrl: (runId: string, format: "json" | "markdown") =>
    `/api/factory-runs/${runId}/quality-report/export?format=${format}`,

  runEvaluationStream: async (
    runId: string,
    onEvent: (evt: EvalProgressEvent) => void,
    onReport: (report: QualityReport) => void,
    onError: (msg: string) => void,
    onDone: () => void,
    params?: { target_score?: number; max_iterations?: number }
  ): Promise<void> => {
    const res = await fetch(`/api/factory-runs/${runId}/evaluate`, {
      method: "POST",
      headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify(params ?? {}),
    });
    if (!res.ok || !res.body) {
      throw new Error(`Evaluation stream failed (${res.status})`);
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n\n");
      buffer = blocks.pop() ?? "";
      for (const block of blocks) {
        const lines = block.split("\n");
        let eventType = "progress";
        let dataLine = "";
        for (const l of lines) {
          if (l.startsWith("event:")) eventType = l.slice(6).trim();
          if (l.startsWith("data:")) dataLine = l.slice(5).trim();
        }
        if (!dataLine) continue;
        try {
          const payload = JSON.parse(dataLine) as { message?: string };
          if (eventType === "done") {
            onDone();
          } else if (eventType === "error") {
            onError(payload.message ?? "Unknown error");
          } else {
            const msg = payload.message ?? "";
            if (msg.startsWith("report:")) {
              try {
                const rpt = JSON.parse(msg.slice(7)) as QualityReport;
                onReport(rpt);
              } catch { /* ignore */ }
            } else {
              onEvent({ message: msg });
            }
          }
        } catch { /* skip malformed */ }
      }
    }
  },
};
