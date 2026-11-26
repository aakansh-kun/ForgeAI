import type {
  AgentDetail,
  EvalResult,
  FactoryRunDetail,
  OptimizationChangeItem,
  QualityReport,
  Scorecard,
} from "../types/api";

export type CoreNodeId =
  | "agent_core"
  | "requirements"
  | "documents"
  | "rag"
  | "tools"
  | "evaluations"
  | "judge"
  | "optimizer";

export type CoreNodeStatus = "waiting" | "running" | "completed" | "warning" | "failed";

export interface CoreNodeState {
  id: CoreNodeId;
  label: string;
  position: [number, number, number];
  status: CoreNodeStatus;
  subtitle: string;
  failureTag?: string;
}

export interface CoreEdge {
  from: CoreNodeId;
  to: CoreNodeId;
  active: boolean;
}

export interface CoreGraphState {
  nodes: CoreNodeState[];
  edges: CoreEdge[];
}

export function buildCoreGraphState(params: {
  run: FactoryRunDetail;
  agent: AgentDetail | null;
  scorecards: Scorecard[];
  evalResults: EvalResult[];
  changes: OptimizationChangeItem[];
  report: QualityReport | null;
}): CoreGraphState {
  const { run, agent, scorecards, evalResults, changes, report } = params;
  const st = run.status;

  // Determine dominant failure category from latest evalResults
  const failureCounts: Record<string, number> = {};
  for (const r of evalResults) {
    if (!r.passed && r.failure_category && r.failure_category !== "evaluation_error") {
      failureCounts[r.failure_category] = (failureCounts[r.failure_category] || 0) + 1;
    }
  }
  const dominantFailure = Object.keys(failureCounts).sort(
    (a, b) => failureCounts[b] - failureCounts[a]
  )[0];

  const hasReqs = Boolean(run.requirements);
  const hasGround = Boolean(run.groundability_report);
  const groundStatus = run.groundability_report?.overall_status;
  const hasAgent = Boolean(agent || run.agent_id || run.final_agent_id);
  const hasEvals = scorecards.length > 0;
  const latestSc = scorecards[scorecards.length - 1];

  // 1. Documents
  const docsStatus: CoreNodeStatus = run.knowledge_base_id ? "completed" : "waiting";

  // 2. Requirements
  let reqStatus: CoreNodeStatus = "waiting";
  let reqTag: string | undefined;
  if (st === "intake" || st === "awaiting_clarification") reqStatus = "running";
  else if (hasReqs) reqStatus = "completed";
  else if (st === "failed") reqStatus = "failed";
  if (dominantFailure === "prompt_defect" || dominantFailure === "wrong_refusal") {
    reqStatus = "warning";
    reqTag = dominantFailure === "prompt_defect" ? "Prompt Defect" : "Wrong Refusal";
  }

  // 3. RAG
  let ragStatus: CoreNodeStatus = "waiting";
  let ragTag: string | undefined;
  if (st === "groundability_check") ragStatus = "running";
  else if (hasGround) {
    ragStatus =
      groundStatus === "INSUFFICIENT_KNOWLEDGE"
        ? "failed"
        : groundStatus === "READY_WITH_WARNINGS"
        ? "warning"
        : "completed";
  }
  if (dominantFailure === "retrieval_miss") {
    ragStatus = "warning";
    ragTag = "Retrieval Miss";
  }

  // 4. Tools
  const selectedTools = agent?.definition.tools.filter((t) => t.selected) ?? [];
  const toolsStatus: CoreNodeStatus =
    st === "generating_agent" ? "running" : hasAgent ? "completed" : "waiting";

  // 5. Agent Core
  let coreStatus: CoreNodeStatus = "waiting";
  let coreTag: string | undefined;
  if (st === "generating_agent") coreStatus = "running";
  else if (hasAgent) coreStatus = "completed";
  else if (st === "failed") coreStatus = "failed";
  if (dominantFailure === "hallucination") {
    coreStatus = "warning";
    coreTag = "Hallucination";
  } else if (dominantFailure === "prompt_defect") {
    coreStatus = "warning";
    coreTag = "Prompt Defect";
  } else if (dominantFailure === "wrong_refusal") {
    coreStatus = "warning";
    coreTag = "Wrong Refusal";
  }

  // 6. Evaluations
  let evalStatus: CoreNodeStatus = "waiting";
  if (st === "eval_generation" || st === "evaluating") evalStatus = "running";
  else if (hasEvals) evalStatus = "completed";

  // 7. Judge
  let judgeStatus: CoreNodeStatus = "waiting";
  if (st === "judging" || st === "analyzing_failures") judgeStatus = "running";
  else if (hasEvals) {
    judgeStatus = latestSc && latestSc.failed_count > 0 && st !== "complete" ? "warning" : "completed";
  }

  // 8. Optimizer
  let optStatus: CoreNodeStatus = "waiting";
  if (st === "optimizing") optStatus = "running";
  else if (changes.length > 0 || report) optStatus = "completed";

  const nodes: CoreNodeState[] = [
    {
      id: "agent_core",
      label: "AGENT CORE",
      position: [0, 0.25, 0],
      status: coreStatus,
      subtitle: agent ? `${agent.name} (${agent.version})` : "Pending synthesis",
      failureTag: coreTag,
    },
    {
      id: "documents",
      label: "DOCUMENTS",
      position: [-1.4, 1.55, -1.0],
      status: docsStatus,
      subtitle: run.knowledge_base_name ?? "Knowledge Base",
    },
    {
      id: "rag",
      label: "RAG",
      position: [-1.8, -0.35, -0.7],
      status: ragStatus,
      subtitle: agent
        ? `top_k=${agent.definition.retrieval.top_k}`
        : groundStatus ?? "Groundability",
      failureTag: ragTag,
    },
    {
      id: "requirements",
      label: "REQUIREMENTS",
      position: [-2.4, 0.45, 0.9],
      status: reqStatus,
      subtitle: run.requirements ? run.requirements.agent_name : "Intake & Scope",
      failureTag: reqTag,
    },
    {
      id: "tools",
      label: "TOOLS",
      position: [2.4, 0.45, 0.9],
      status: toolsStatus,
      subtitle: hasAgent ? `${selectedTools.length} selected` : "Registry",
    },
    {
      id: "evaluations",
      label: "EVALUATIONS",
      position: [1.6, -0.65, -0.5],
      status: evalStatus,
      subtitle: latestSc
        ? `${latestSc.passed_count}/${latestSc.total_cases} passed`
        : "20+ grounded cases",
    },
    {
      id: "judge",
      label: "JUDGE",
      position: [0.85, -1.65, 0.85],
      status: judgeStatus,
      subtitle: latestSc
        ? `${Math.round(latestSc.overall_score * 100)}% score`
        : "Hybrid Judge",
    },
    {
      id: "optimizer",
      label: "OPTIMIZER",
      position: [-0.85, -1.65, 0.85],
      status: optStatus,
      subtitle:
        changes.length > 0
          ? `${changes.length} patch(es)`
          : `${scorecards.length}/3 iterations`,
    },
  ];

  // Active data flows based on current stage
  const edges: CoreEdge[] = [
    { from: "documents", to: "rag", active: st === "groundability_check" || st === "evaluating" },
    { from: "rag", to: "agent_core", active: st === "generating_agent" || st === "evaluating" },
    { from: "requirements", to: "agent_core", active: st === "intake" || st === "generating_agent" },
    { from: "tools", to: "agent_core", active: st === "generating_agent" },
    { from: "agent_core", to: "evaluations", active: st === "eval_generation" || st === "evaluating" },
    { from: "evaluations", to: "judge", active: st === "evaluating" || st === "judging" || st === "analyzing_failures" },
    { from: "judge", to: "optimizer", active: st === "analyzing_failures" || st === "optimizing" },
    { from: "optimizer", to: "agent_core", active: st === "optimizing" },
  ];

  return { nodes, edges };
}
