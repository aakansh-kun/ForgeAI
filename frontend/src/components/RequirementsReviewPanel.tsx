import React from "react";
import { AlertTriangle, Check, HelpCircle, ShieldCheck, X } from "lucide-react";
import type { StructuredRequirements } from "../types/api";

interface RequirementsReviewPanelProps {
  requirements: StructuredRequirements;
  runningGroundability: boolean;
  onRunGroundability: () => void;
}

const sourceLabel: Record<string, string> = {
  user_brief: "Brief",
  clarification: "Clarification",
  document_evidence: "Documents",
  system_inference: "Inferred",
};

export const RequirementsReviewPanel: React.FC<RequirementsReviewPanelProps> = ({
  requirements,
  runningGroundability,
  onRunGroundability,
}) => {
  return (
    <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 18 }}>
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 12,
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600, letterSpacing: "0.06em" }}>
            AGENT REQUIREMENTS
          </div>
          <h3 style={{ margin: "2px 0 0", fontSize: 18, fontWeight: 600 }}>
            {requirements.agent_name}
          </h3>
        </div>
        <button
          type="button"
          className="forge-btn-primary"
          onClick={onRunGroundability}
          disabled={runningGroundability}
        >
          <ShieldCheck size={15} />
          {runningGroundability ? "Checking Groundability..." : "Run Groundability Guard"}
        </button>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 12,
          padding: 14,
          borderRadius: "var(--radius-sm)",
          backgroundColor: "var(--bg-elevated)",
          border: "1px solid var(--border-subtle)",
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>OBJECTIVE</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{requirements.objective}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>TARGET AUDIENCE</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{requirements.target_audience}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>TONE</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{requirements.tone}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>SCOPE</div>
          <div style={{ fontSize: 13, marginTop: 4 }}>{requirements.scope}</div>
        </div>
      </div>

      {/* Must Answer & Must Refuse */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 14,
        }}
      >
        <div
          style={{
            padding: 14,
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: "var(--status-success)", marginBottom: 10 }}>
            MUST ANSWER
          </div>
          {requirements.must_answer_topics.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>None specified</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {requirements.must_answer_topics.map((item, idx) => (
                <div
                  key={idx}
                  style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, fontSize: 13 }}
                >
                  <span style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                    <Check size={14} color="var(--status-success)" style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{item.text}</span>
                  </span>
                  <span className="forge-badge mono" style={{ flexShrink: 0 }}>
                    {sourceLabel[item.source] ?? item.source}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div
          style={{
            padding: 14,
            borderRadius: "var(--radius-sm)",
            backgroundColor: "var(--bg-elevated)",
            border: "1px solid var(--border-subtle)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 600, color: "#f87171", marginBottom: 10 }}>
            MUST REFUSE
          </div>
          {requirements.must_refuse_topics.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--text-muted)" }}>None specified</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {requirements.must_refuse_topics.map((item, idx) => (
                <div
                  key={idx}
                  style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, fontSize: 13 }}
                >
                  <span style={{ display: "flex", alignItems: "flex-start", gap: 6 }}>
                    <X size={14} color="#f87171" style={{ flexShrink: 0, marginTop: 3 }} />
                    <span>{item.text}</span>
                  </span>
                  <span className="forge-badge mono" style={{ flexShrink: 0 }}>
                    {sourceLabel[item.source] ?? item.source}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Behavior & Expectations */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 12,
          fontSize: 12,
          color: "var(--text-secondary)",
        }}
      >
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>ANSWER BEHAVIOR</div>
          <div style={{ marginTop: 3 }}>{requirements.expected_answer_behavior}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>CITATIONS</div>
          <div style={{ marginTop: 3 }}>{requirements.citation_expectations}</div>
        </div>
        <div>
          <div style={{ fontSize: 11, color: "var(--text-muted)" }}>GROUNDING</div>
          <div style={{ marginTop: 3 }}>{requirements.grounding_expectations}</div>
        </div>
      </div>

      {/* Assumptions & Uncertainties */}
      {(requirements.assumptions.length > 0 || requirements.uncertainties.length > 0) && (
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: 12,
          }}
        >
          <div
            style={{
              padding: 12,
              borderRadius: "var(--radius-sm)",
              backgroundColor: "rgba(245, 158, 11, 0.06)",
              border: "1px solid rgba(245, 158, 11, 0.2)",
              fontSize: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, color: "#fbbf24", marginBottom: 6 }}>
              <AlertTriangle size={13} /> ASSUMPTIONS
            </div>
            {requirements.assumptions.length === 0 ? (
              <div style={{ color: "var(--text-muted)" }}>None</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 16, color: "var(--text-secondary)" }}>
                {requirements.assumptions.map((a, i) => (
                  <li key={i}>{a}</li>
                ))}
              </ul>
            )}
          </div>

          <div
            style={{
              padding: 12,
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600, color: "var(--text-secondary)", marginBottom: 6 }}>
              <HelpCircle size={13} /> UNCERTAINTIES
            </div>
            {requirements.uncertainties.length === 0 ? (
              <div style={{ color: "var(--text-muted)" }}>None</div>
            ) : (
              <ul style={{ margin: 0, paddingLeft: 16, color: "var(--text-secondary)" }}>
                {requirements.uncertainties.map((u, i) => (
                  <li key={i}>{u}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
