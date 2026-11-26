import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronUp,
  Compass,
  PlusCircle,
  TrendingUp,
} from "lucide-react";
import { api } from "../lib/api";
import { formatRelativeTime, getTimeGreeting, humanizeStatus } from "../lib/formatters";
import type { OverviewResponse } from "../types/api";
import { EmptyState } from "../components/EmptyState";
import { SkeletonBlock } from "../components/Skeleton";

function getStatusBadgeStyle(status: string) {
  if (status === "complete") {
    return {
      bg: "rgba(52, 211, 153, 0.12)",
      color: "var(--status-success)",
      border: "rgba(52, 211, 153, 0.28)",
    };
  }
  if (status === "agent_ready" || status === "evaluating") {
    return {
      bg: "rgba(56, 189, 248, 0.12)",
      color: "var(--accent-cyan)",
      border: "rgba(56, 189, 248, 0.28)",
    };
  }
  if (status === "review_ready") {
    return {
      bg: "rgba(251, 191, 36, 0.12)",
      color: "var(--accent-amber)",
      border: "rgba(251, 191, 36, 0.28)",
    };
  }
  return {
    bg: "rgba(148, 163, 184, 0.12)",
    color: "var(--text-muted)",
    border: "var(--border-subtle)",
  };
}

export const OverviewPage: React.FC = () => {
  const [data, setData] = useState<OverviewResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showSystem, setShowSystem] = useState(false);

  useEffect(() => {
    let active = true;
    api
      .getOverview()
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Unable to load overview");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="forge-workspace" style={{ maxWidth: 760, width: "100%", margin: "0 auto" }}>
      <div
        className="forge-scroll-region"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 24,
          paddingTop: 8,
          paddingRight: 6,
          paddingBottom: 24,
        }}
      >
        {/* Hero Section — Maritime Foundry Header */}
        <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: "50%",
                backgroundColor: "var(--accent-cyan)",
                boxShadow: "0 0 8px var(--accent-cyan)",
                display: "inline-block",
              }}
            />
            <span
              className="mono"
              style={{
                fontSize: 11,
                letterSpacing: "0.1em",
                color: "var(--accent-cyan)",
                textTransform: "uppercase",
                fontWeight: 600,
              }}
            >
              {getTimeGreeting()} · AUTONOMOUS AGENT FOUNDRY
            </span>
          </div>

          <h1
            style={{
              margin: 0,
              fontSize: 32,
              fontWeight: 700,
              letterSpacing: "-0.02em",
              lineHeight: 1.15,
            }}
          >
            What will we build today?
          </h1>

          <p style={{ margin: 0, fontSize: 14.5, color: "var(--text-secondary)", maxWidth: 580, lineHeight: 1.5 }}>
            Describe the assistant you need, attach your knowledge documents, and ForgeAI will build, test, and refine it autonomously.
          </p>

          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", marginTop: 4 }}>
            <Link to="/forge" className="forge-btn-primary" style={{ padding: "8px 16px", fontSize: 13.5 }}>
              <PlusCircle size={15} />
              Forge New Agent
            </Link>

            <Link to="/agents" className="forge-btn-secondary" style={{ padding: "8px 14px", fontSize: 13 }}>
              <Bot size={14} />
              Inspect Built Agents
            </Link>

            <Link to="/evaluations" className="forge-btn-secondary" style={{ padding: "8px 14px", fontSize: 13 }}>
              <Activity size={14} />
              Radar & Evaluations
            </Link>
          </div>
        </section>

        {/* Foundry Harbor Telemetry Ribbon */}
        <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
          <div className="forge-card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>
              Active Agents
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)" }}>
                {data ? data.agents_built : "—"}
              </span>
              <span style={{ fontSize: 11, color: "var(--status-success)" }}>deployed</span>
            </div>
          </div>

          <div className="forge-card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>
              Foundry Runs
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)" }}>
                {data ? data.factory_runs : "—"}
              </span>
              <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>voyages</span>
            </div>
          </div>

          <div className="forge-card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>
              Avg Benchmark
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--accent-cyan)" }}>
                {data && data.average_quality_score !== null ? `${data.average_quality_score}%` : "—"}
              </span>
              <span style={{ fontSize: 11, color: "var(--accent-cyan)" }}>quality</span>
            </div>
          </div>

          <div className="forge-card" style={{ padding: "12px 14px", display: "flex", flexDirection: "column", gap: 4 }}>
            <span className="mono" style={{ fontSize: 10, letterSpacing: "0.06em", color: "var(--text-muted)", textTransform: "uppercase" }}>
              Tests Executed
            </span>
            <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
              <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: "var(--text-primary)" }}>
                {data ? data.evaluations_executed : "—"}
              </span>
              <span style={{ fontSize: 11, color: "var(--status-success)" }}>verified</span>
            </div>
          </div>
        </section>

        {/* Self-Improvement Spotlight */}
        {data && data.quality_improvements && data.quality_improvements.length > 0 && (
          <div
            className="forge-card"
            style={{
              padding: "12px 16px",
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 12,
              backgroundColor: "var(--bg-inset)",
              borderLeft: "3px solid var(--accent-cyan)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <TrendingUp size={16} color="var(--accent-cyan)" style={{ flexShrink: 0 }} />
              <div>
                <div style={{ fontSize: 13, fontWeight: 600, color: "var(--text-primary)" }}>
                  Autonomous Quality Refinement: {data.quality_improvements[0].agent_name}
                </div>
                <div className="mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 2 }}>
                  Benchmarked {data.quality_improvements[0].initial_score}% → {data.quality_improvements[0].final_score}% across {data.quality_improvements[0].iterations_count} iterations
                </div>
              </div>
            </div>
            <span
              className="mono"
              style={{
                fontSize: 12,
                fontWeight: 700,
                color: "var(--status-success)",
                padding: "3px 8px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "rgba(52, 211, 153, 0.12)",
                whiteSpace: "nowrap",
                flexShrink: 0,
              }}
            >
              +{data.quality_improvements[0].delta.toFixed(1)}% delta
            </span>
          </div>
        )}

        {error && (
          <div className="forge-card" style={{ padding: 14, borderColor: "rgba(239, 68, 68, 0.35)", color: "var(--status-danger)", fontSize: 13 }}>
            {error}
          </div>
        )}

        {/* Recent Runs — Preserved Typographic List with Subtle Stage & Iteration Badges */}
        {!data && !error ? (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <SkeletonBlock width="25%" height={12} />
            <SkeletonBlock width="100%" height={48} />
            <SkeletonBlock width="100%" height={48} />
          </div>
        ) : data && data.recent_runs.length > 0 ? (
          <section className="forge-card" style={{ padding: "16px 20px", display: "flex", flexDirection: "column", gap: 4 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <span className="mono" style={{ fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", color: "var(--text-muted)" }}>
                RECENT RUNS
              </span>
              <Link to="/history" style={{ fontSize: 12, color: "var(--accent-cyan)", display: "inline-flex", alignItems: "center", gap: 4 }}>
                All History <ArrowRight size={12} />
              </Link>
            </div>

            {data.recent_runs.slice(0, 5).map((r, idx) => {
              const badgeStyle = getStatusBadgeStyle(r.status);
              return (
                <React.Fragment key={r.id}>
                  {idx > 0 && <hr className="forge-divider" />}
                  <Link
                    to={`/forge/${r.id}`}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 12,
                      padding: "10px 6px",
                      borderRadius: "var(--radius-sm)",
                      transition: "background-color 0.15s ease",
                    }}
                    onMouseEnter={(e) => {
                      (e.currentTarget as HTMLElement).style.backgroundColor = "var(--bg-hover)";
                    }}
                    onMouseLeave={(e) => {
                      (e.currentTarget as HTMLElement).style.backgroundColor = "transparent";
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>
                          {r.agent_name ?? r.run_code}
                        </span>
                        <span
                          className="mono"
                          style={{
                            fontSize: 10,
                            padding: "1px 6px",
                            borderRadius: "var(--radius-sm)",
                            backgroundColor: badgeStyle.bg,
                            color: badgeStyle.color,
                            border: `1px solid ${badgeStyle.border}`,
                            textTransform: "uppercase",
                            letterSpacing: "0.04em",
                          }}
                        >
                          {humanizeStatus(r.status)}
                        </span>
                      </div>
                      <div className="mono" style={{ fontSize: 11.5, color: "var(--text-secondary)", marginTop: 3 }}>
                        {formatRelativeTime(r.created_at)}
                        {(r.iterations_count ?? 0) > 0 && ` · ${r.iterations_count} iteration${(r.iterations_count ?? 0) > 1 ? "s" : ""}`}
                      </div>
                    </div>

                    <div style={{ display: "flex", alignItems: "center", gap: 14, flexShrink: 0 }}>
                      <span className="mono" style={{ fontSize: 14, fontWeight: 600, color: r.final_score !== null ? "var(--accent-cyan)" : "var(--text-muted)" }}>
                        {r.final_score !== null ? `${r.final_score}%` : "—"}
                      </span>
                      <span style={{ fontSize: 12, color: "var(--text-secondary)", display: "inline-flex", alignItems: "center", gap: 3 }}>
                        Open <ArrowRight size={12} />
                      </span>
                    </div>
                  </Link>
                </React.Fragment>
              );
            })}
          </section>
        ) : (
          data && (
            <EmptyState
              icon={Compass}
              title="No agents built yet"
              description="Describe what you need and ForgeAI will build, test and improve it."
              action={
                <Link to="/forge" className="forge-btn-primary">
                  Forge your first agent
                </Link>
              }
            />
          )
        )}

        {/* Model Gateway Status Section */}
        {data && data.providers.length > 0 && (
          <div style={{ paddingBottom: 8 }}>
            <button
              type="button"
              onClick={() => setShowSystem((p) => !p)}
              style={{
                background: "transparent",
                border: "none",
                padding: "4px 0",
                color: "var(--text-muted)",
                fontSize: 12,
                cursor: "pointer",
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                transition: "color 0.2s ease",
              }}
            >
              {showSystem ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              <span className="mono" style={{ fontSize: 11, letterSpacing: "0.04em" }}>
                MODEL GATEWAY STATUS ({data.providers.filter((p) => p.status === "online" || p.status === "ready").length}/{data.providers.length} ACTIVE)
              </span>
            </button>

            {showSystem && (
              <div
                className="forge-card"
                style={{
                  marginTop: 10,
                  padding: 14,
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: 14,
                  backgroundColor: "var(--bg-inset)",
                }}
              >
                {data.providers.map((p) => {
                  const isHealthy = p.status === "online" || p.status === "ready";
                  return (
                    <div
                      key={p.provider}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                          <span
                            style={{
                              width: 7,
                              height: 7,
                              borderRadius: "50%",
                              backgroundColor: isHealthy ? "var(--status-success)" : "var(--status-warning)",
                              boxShadow: isHealthy ? "0 0 6px var(--status-success)" : "none",
                            }}
                          />
                          <span style={{ fontSize: 12, fontWeight: 700, textTransform: "uppercase" }}>
                            {p.provider}
                          </span>
                          <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)", textTransform: "uppercase" }}>
                            ({p.role})
                          </span>
                        </div>
                        <span
                          className="mono"
                          style={{
                            fontSize: 10.5,
                            fontWeight: 600,
                            color: isHealthy ? "var(--status-success)" : "var(--status-warning)",
                          }}
                        >
                          {p.status}
                        </span>
                      </div>

                      <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                        {p.model}
                      </div>

                      <div
                        className="mono"
                        style={{
                          fontSize: 10.5,
                          color: "var(--text-muted)",
                          display: "flex",
                          justifyContent: "space-between",
                          paddingTop: 4,
                          borderTop: "1px solid var(--border-subtle)",
                        }}
                      >
                        <span>{p.request_count} reqs</span>
                        <span>{p.avg_latency_ms} ms</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
