import React, { useState } from "react";
import { Link } from "react-router-dom";
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  Eye,
  X,
  XCircle,
} from "lucide-react";
import type {
  GroundabilityCheckItem,
  GroundabilityReport,
  OverallGroundabilityStatus,
  SupportStatus,
} from "../types/api";

interface GroundabilityPanelProps {
  report: GroundabilityReport;
  onEditBrief?: () => void;
}

const overallBadgeClass: Record<OverallGroundabilityStatus, string> = {
  READY: "forge-badge-success",
  READY_WITH_WARNINGS: "forge-badge-warning",
  INSUFFICIENT_KNOWLEDGE: "forge-badge-danger",
};

const overallLabel: Record<OverallGroundabilityStatus, string> = {
  READY: "READY",
  READY_WITH_WARNINGS: "READY WITH WARNINGS",
  INSUFFICIENT_KNOWLEDGE: "INSUFFICIENT KNOWLEDGE",
};

const itemBadge = (status: SupportStatus) => {
  if (status === "SUPPORTED") {
    return (
      <span className="forge-badge forge-badge-success">
        <CheckCircle2 size={12} /> SUPPORTED
      </span>
    );
  }
  if (status === "PARTIALLY_SUPPORTED") {
    return (
      <span className="forge-badge forge-badge-warning">
        <AlertTriangle size={12} /> PARTIALLY SUPPORTED
      </span>
    );
  }
  return (
    <span className="forge-badge forge-badge-danger">
      <XCircle size={12} /> UNSUPPORTED
    </span>
  );
};

export const GroundabilityPanel: React.FC<GroundabilityPanelProps> = ({
  report,
  onEditBrief,
}) => {
  const [inspectingItem, setInspectingItem] = useState<GroundabilityCheckItem | null>(null);

  return (
    <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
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
            GROUNDABILITY GUARD
          </div>
          <h3 style={{ margin: "2px 0 0", fontSize: 16, fontWeight: 600 }}>
            Knowledge Evidence Verification
          </h3>
        </div>
        <span className={`forge-badge ${overallBadgeClass[report.overall_status]}`}>
          {overallLabel[report.overall_status]}
        </span>
      </div>

      <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55 }}>
        {report.summary}
      </p>

      {report.warnings.length > 0 && (
        <div
          style={{
            padding: 14,
            borderRadius: "var(--radius-sm)",
            backgroundColor:
              report.overall_status === "INSUFFICIENT_KNOWLEDGE"
                ? "rgba(239, 68, 68, 0.08)"
                : "rgba(245, 158, 11, 0.08)",
            border:
              report.overall_status === "INSUFFICIENT_KNOWLEDGE"
                ? "1px solid rgba(239, 68, 68, 0.28)"
                : "1px solid rgba(245, 158, 11, 0.28)",
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontSize: 13,
              fontWeight: 600,
              color:
                report.overall_status === "INSUFFICIENT_KNOWLEDGE" ? "#fca5a5" : "#fbbf24",
            }}
          >
            <AlertTriangle size={15} />
            GROUNDABILITY WARNING
          </div>
          {report.warnings.map((w, idx) => (
            <div key={idx} style={{ fontSize: 12, color: "var(--text-primary)" }}>
              {w}
            </div>
          ))}
          <div style={{ display: "flex", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
            <Link to="/knowledge" className="forge-btn-primary" style={{ padding: "6px 12px", fontSize: 12 }}>
              <Database size={13} /> Add Documents
            </Link>
            {onEditBrief && (
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ padding: "6px 12px", fontSize: 12 }}
                onClick={onEditBrief}
              >
                Modify Brief / Start New Run
              </button>
            )}
          </div>
        </div>
      )}

      {/* Requirement Checks */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {report.items.map((item, idx) => {
          const topHit = item.evidence[0];
          return (
            <div
              key={idx}
              style={{
                padding: 14,
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div style={{ fontSize: 14, fontWeight: 600 }}>
                  {item.requirement}
                </div>
                {itemBadge(item.support_status)}
              </div>

              <div style={{ fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                {item.reason}
              </div>

              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 2,
                }}
              >
                <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {topHit
                    ? `Top match: ${topHit.filename}` +
                      (topHit.page_number !== null ? ` · Page ${topHit.page_number}` : "") +
                      (topHit.row_number !== null ? ` · Row ${topHit.row_number}` : "") +
                      ` · Score ${topHit.retrieval_score.toFixed(2)}`
                    : "No matching evidence chunks"}
                </div>

                {item.evidence.length > 0 ? (
                  <button
                    type="button"
                    className="forge-btn-secondary"
                    style={{ padding: "5px 10px", fontSize: 12 }}
                    onClick={() => setInspectingItem(item)}
                  >
                    <Eye size={13} /> View Evidence ({item.evidence.length})
                  </button>
                ) : (
                  <Link
                    to="/knowledge"
                    className="forge-btn-secondary"
                    style={{ padding: "5px 10px", fontSize: 12 }}
                  >
                    Add Knowledge
                  </Link>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Evidence Inspector Modal */}
      {inspectingItem && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            backgroundColor: "rgba(5, 9, 17, 0.78)",
            backdropFilter: "blur(4px)",
            display: "flex",
            justifyContent: "flex-end",
          }}
          onClick={() => setInspectingItem(null)}
        >
          <div
            className="forge-card"
            style={{
              width: "100%",
              maxWidth: 620,
              height: "100%",
              borderRadius: 0,
              borderLeft: "1px solid var(--border-strong)",
              display: "flex",
              flexDirection: "column",
              overflow: "hidden",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div
              style={{
                padding: "16px 20px",
                borderBottom: "1px solid var(--border-subtle)",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div>
                <div style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
                  EVIDENCE INSPECTOR
                </div>
                <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>
                  {inspectingItem.requirement}
                </div>
              </div>
              <button
                type="button"
                aria-label="Close evidence inspector"
                onClick={() => setInspectingItem(null)}
                style={{
                  background: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  borderRadius: "var(--radius-sm)",
                  color: "var(--text-primary)",
                  padding: 6,
                  cursor: "pointer",
                }}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                {itemBadge(inspectingItem.support_status)}
                <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                  Confidence: {(inspectingItem.confidence * 100).toFixed(0)}%
                </span>
              </div>
              <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)" }}>
                {inspectingItem.reason}
              </p>

              {inspectingItem.evidence.map((ev, idx) => (
                <div
                  key={ev.chunk_id}
                  style={{
                    padding: 14,
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div
                    className="mono"
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      justifyContent: "space-between",
                      gap: 8,
                      fontSize: 11,
                      color: "var(--accent-cyan)",
                      marginBottom: 8,
                    }}
                  >
                    <span>
                      #{idx + 1} {ev.filename}
                      {ev.page_number !== null ? ` · Page ${ev.page_number}` : ""}
                      {ev.section_title ? ` · ${ev.section_title}` : ""}
                      {ev.row_number !== null ? ` · Row ${ev.row_number}` : ""}
                    </span>
                    <span>Score: {ev.retrieval_score.toFixed(2)}</span>
                  </div>
                  <pre
                    style={{
                      margin: 0,
                      whiteSpace: "pre-wrap",
                      wordBreak: "break-word",
                      fontFamily: "var(--font-sans)",
                      fontSize: 13,
                      lineHeight: 1.55,
                      color: "var(--text-primary)",
                    }}
                  >
                    {ev.excerpt}
                  </pre>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
