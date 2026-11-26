import React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, X } from "lucide-react";
import type { CoreNodeId, CoreNodeState } from "../lib/agentCoreMapping";
import type {
  AgentDetail,
  FactoryRunDetail,
  OptimizationChangeItem,
  QualityReport,
  Scorecard,
} from "../types/api";

interface NodeDetailPanelProps {
  node: CoreNodeState;
  run: FactoryRunDetail;
  agent: AgentDetail | null;
  scorecards: Scorecard[];
  changes: OptimizationChangeItem[];
  report: QualityReport | null;
  onClose: () => void;
  onNavigateTab?: (tab: string) => void;
}

export const NodeDetailPanel: React.FC<NodeDetailPanelProps> = ({
  node,
  run,
  agent,
  scorecards,
  changes,
  report,
  onClose,
  onNavigateTab,
}) => {
  const latestSc = scorecards[scorecards.length - 1];
  const firstSc = scorecards[0];
  const latestChange = changes[changes.length - 1];
  const ragChange = [...changes].reverse().find((c) => c.target_component === "retrieval");

  const renderBody = (id: CoreNodeId) => {
    switch (id) {
      case "rag":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div><strong>Knowledge Base:</strong> {run.knowledge_base_name ?? "N/A"}</div>
            <div><strong>Documents:</strong> {agent?.document_count ?? "—"} · <strong>Chunks:</strong> {agent?.chunk_count ?? "—"}</div>
            <div><strong>Embedding:</strong> <span className="mono">{agent?.embedding_model ?? "sentence-transformers/all-MiniLM-L6-v2"}</span></div>
            {agent && (
              <div className="mono">
                top_k={agent.definition.retrieval.top_k} · threshold={agent.definition.retrieval.similarity_threshold} · chunk_size={agent.definition.retrieval.chunk_size}
              </div>
            )}
            {ragChange && (
              <div className="mono" style={{ color: "var(--accent-cyan)" }}>
                Last Optimization: {ragChange.parameter_or_section} ({JSON.stringify(ragChange.old_value)} → {JSON.stringify(ragChange.new_value)})
              </div>
            )}
            <div style={{ marginTop: 6 }}>
              <Link to="/knowledge" className="forge-btn-secondary" style={{ fontSize: 11, padding: "5px 10px" }}>
                Open RAG Inspector <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        );

      case "documents":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div><strong>Knowledge Base:</strong> {run.knowledge_base_name ?? "N/A"}</div>
            <div><strong>Documents Indexed:</strong> {agent?.document_count ?? "—"}</div>
            <div><strong>Total Chunks:</strong> {agent?.chunk_count ?? "—"}</div>
            <div style={{ marginTop: 6 }}>
              <Link to="/knowledge" className="forge-btn-secondary" style={{ fontSize: 11, padding: "5px 10px" }}>
                Inspect Documents <ArrowRight size={12} />
              </Link>
            </div>
          </div>
        );

      case "requirements":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div><strong>Agent Name:</strong> {run.requirements?.agent_name ?? "Pending"}</div>
            <div><strong>Scope:</strong> {run.requirements?.scope ?? "—"}</div>
            <div><strong>Must Answer Topics:</strong> {run.requirements?.must_answer_topics.length ?? 0}</div>
            <div><strong>Must Refuse Topics:</strong> {run.requirements?.must_refuse_topics.length ?? 0}</div>
            {onNavigateTab && (
              <button type="button" className="forge-btn-secondary" style={{ width: "fit-content", fontSize: 11, padding: "5px 10px", marginTop: 4 }} onClick={() => onNavigateTab("requirements")}>
                View Requirements <ArrowRight size={12} />
              </button>
            )}
          </div>
        );

      case "tools": {
        const selected = agent?.definition.tools.filter((t) => t.selected) ?? [];
        const rejected = agent?.definition.tools.filter((t) => !t.selected) ?? [];
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div><strong>Selected Tools:</strong> {selected.length > 0 ? selected.map((t) => t.name).join(", ") : "None (RAG only)"}</div>
            <div><strong>Rejected Tools:</strong> {rejected.length > 0 ? rejected.map((t) => t.name).join(", ") : "None"}</div>
            {agent && (
              <Link to={`/agents/${agent.id}`} className="forge-btn-secondary" style={{ width: "fit-content", fontSize: 11, padding: "5px 10px", marginTop: 4 }}>
                Inspect Tool Decisions <ArrowRight size={12} />
              </Link>
            )}
          </div>
        );
      }

      case "evaluations":
      case "judge":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            {latestSc ? (
              <>
                <div className="mono">
                  Score: <strong>{Math.round(latestSc.overall_score * 100)}%</strong> ({latestSc.passed_count}/{latestSc.total_cases} passed)
                </div>
                <div className="mono">
                  Correctness: {Math.round(latestSc.correctness_score * 100)}% · Grounding: {Math.round(latestSc.grounding_score * 100)}% · Retrieval: {Math.round(latestSc.retrieval_quality_score * 100)}%
                </div>
              </>
            ) : (
              <div>No evaluation iterations executed yet.</div>
            )}
            <Link to={`/evaluations/${run.id}`} className="forge-btn-secondary" style={{ width: "fit-content", fontSize: 11, padding: "5px 10px", marginTop: 4 }}>
              Open Evaluation Inspector <ArrowRight size={12} />
            </Link>
          </div>
        );

      case "optimizer":
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div><strong>Iterations:</strong> {scorecards.length} / 3</div>
            {latestChange && (
              <div><strong>Latest Change:</strong> {latestChange.target_component}.{latestChange.parameter_or_section} — {latestChange.reason}</div>
            )}
            {firstSc && latestSc && scorecards.length >= 2 && (
              <div className="mono" style={{ color: "var(--accent-cyan)" }}>
                Score: {Math.round(firstSc.overall_score * 100)}% → {Math.round(latestSc.overall_score * 100)}%
              </div>
            )}
            {onNavigateTab && (
              <button type="button" className="forge-btn-secondary" style={{ width: "fit-content", fontSize: 11, padding: "5px 10px", marginTop: 4 }} onClick={() => onNavigateTab("optimization")}>
                Open Optimization <ArrowRight size={12} />
              </button>
            )}
          </div>
        );

      case "agent_core":
      default:
        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12 }}>
            <div><strong>Agent:</strong> {agent ? `${agent.name} (${agent.version})` : "Pending synthesis"}</div>
            <div><strong>Run Status:</strong> <span className="mono">{run.status}</span></div>
            {report && (
              <div className="mono" style={{ color: "var(--accent-cyan)" }}>
                Final Quality: {Math.round(report.overall_score * 100)}% ({report.stop_reason})
              </div>
            )}
            {agent && (
              <Link to={`/agents/${agent.id}`} className="forge-btn-primary" style={{ width: "fit-content", fontSize: 11, padding: "5px 10px", marginTop: 4 }}>
                Open Agent & Chat <ArrowRight size={12} />
              </Link>
            )}
          </div>
        );
    }
  };

  return (
    <div
      className="forge-card"
      style={{
        padding: 14,
        borderColor: "var(--border-strong)",
        backgroundColor: "var(--bg-elevated)",
        display: "flex",
        flexDirection: "column",
        gap: 8,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span className="mono" style={{ fontSize: 12, fontWeight: 700, color: "var(--accent-cyan)" }}>
            {node.label}
          </span>
          <span className="forge-badge mono">{node.status}</span>
          {node.failureTag && (
            <span className="forge-badge forge-badge-warning mono">{node.failureTag}</span>
          )}
        </div>
        <button
          type="button"
          aria-label="Close node detail"
          onClick={onClose}
          style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
        >
          <X size={14} />
        </button>
      </div>
      {renderBody(node.id)}
    </div>
  );
};
