export function humanizeStatus(raw?: string | null): string {
  if (!raw) return "Pending";
  const map: Record<string, string> = {
    draft: "Draft",
    intake: "Understanding Request",
    awaiting_clarification: "Needs Clarification",
    requirements_ready: "Requirements Ready",
    groundability_check: "Checking Knowledge",
    review_ready: "Ready for Review",
    generating_agent: "Building Agent",
    agent_ready: "Agent Ready",
    eval_generation: "Preparing Tests",
    evaluating: "Testing Agent",
    judging: "Evaluating Responses",
    analyzing_failures: "Diagnosing Issues",
    optimizing: "Improving Agent",
    complete: "Completed",
    failed: "Failed",
    ready: "Ready",
    target_reached: "Target Reached",
    no_actionable_failures: "No Actionable Issues",
    budget_exhausted: "Optimization Limit Reached",
    no_improvement: "Improvement Plateau",
    regression: "Stopped on Regression",
    READY: "Fully Supported",
    READY_WITH_WARNINGS: "Ready with Warnings",
    INSUFFICIENT_KNOWLEDGE: "Insufficient Knowledge",
    SUPPORTED: "Supported",
    PARTIALLY_SUPPORTED: "Partially Supported",
    UNSUPPORTED: "Not Covered",
    retrieval_miss: "Retrieval Miss",
    prompt_defect: "Prompt Defect",
    hallucination: "Hallucination",
    wrong_refusal: "Wrong Refusal",
    evaluation_error: "Evaluation Error",
    answered: "Answered",
    refused: "Refused",
    insufficient_evidence: "Insufficient Evidence",
  };
  return map[raw] ?? raw.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatPct(score?: number | null): string {
  if (score === null || score === undefined) return "—";
  const pct = score <= 1 ? Math.round(score * 100) : Math.round(score);
  return `${pct}%`;
}

export function formatRelativeTime(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days === 1) return "yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString();
}

export function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}
