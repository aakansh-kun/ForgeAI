import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ChevronDown, ChevronUp, Compass, PlusCircle } from "lucide-react";
import { api } from "../lib/api";
import { formatRelativeTime, getTimeGreeting, humanizeStatus } from "../lib/formatters";
import type { OverviewResponse } from "../types/api";
import { EmptyState } from "../components/EmptyState";
import { SkeletonBlock } from "../components/Skeleton";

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
    <div style={{ maxWidth: 680, display: "flex", flexDirection: "column", gap: 32, paddingTop: 12 }}>
      {/* Hero — Clean, Calm, Ocean World Visible */}
      <section style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div className="mono" style={{ fontSize: 11, letterSpacing: "0.1em", color: "var(--accent-cyan)", textTransform: "uppercase" }}>
          {getTimeGreeting()}
        </div>
        <h1 style={{ margin: 0, fontSize: 32, fontWeight: 700, letterSpacing: "-0.02em", lineHeight: 1.15 }}>
          What will we build today?
        </h1>
        <p style={{ margin: 0, fontSize: 14.5, color: "var(--text-secondary)", maxWidth: 540 }}>
          Describe the assistant you need, attach your knowledge documents, and ForgeAI will build, test, and refine it.
        </p>

        <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap", marginTop: 4 }}>
          <Link to="/forge" className="forge-btn-primary">
            <PlusCircle size={15} />
            Forge New Agent
          </Link>

          {data && (
            <div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)", display: "flex", gap: 14, flexWrap: "wrap" }}>
              <span><strong>{data.agents_built}</strong> Agents</span>
              <span>·</span>
              <span><strong>{data.factory_runs}</strong> Runs</span>
              <span>·</span>
              <span>
                <strong>{data.average_quality_score !== null ? `${data.average_quality_score}%` : "—"}</strong> Avg Quality
              </span>
            </div>
          )}
        </div>
      </section>

      {error && (
        <div className="forge-card" style={{ padding: 14, borderColor: "rgba(239, 68, 68, 0.35)", color: "var(--status-danger)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {/* Recent Runs — Clean Typographic List with Thin Separators */}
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
              RECENT
            </span>
            <Link to="/history" style={{ fontSize: 12, color: "var(--accent-cyan)", display: "inline-flex", alignItems: "center", gap: 4 }}>
              All History <ArrowRight size={12} />
            </Link>
          </div>

          {data.recent_runs.slice(0, 5).map((r, idx) => (
            <React.Fragment key={r.id}>
              {idx > 0 && <hr className="forge-divider" />}
              <Link
                to={`/forge/${r.id}`}
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 12,
                  padding: "12px 4px",
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>
                    {r.agent_name ?? r.run_code}
                  </div>
                  <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                    {humanizeStatus(r.status)} · {formatRelativeTime(r.created_at)}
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
          ))}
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

      {/* Subtle Progressive Disclosure: Provider Health */}
      {data && data.providers.length > 0 && (
        <div>
          <button
            type="button"
            onClick={() => setShowSystem((p) => !p)}
            style={{
              background: "transparent",
              border: "none",
              padding: 0,
              color: "var(--text-muted)",
              fontSize: 12,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            {showSystem ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            <span>Model Gateway Status</span>
          </button>

          {showSystem && (
            <div className="forge-card" style={{ marginTop: 10, padding: 14, display: "flex", flexWrap: "wrap", gap: 20 }}>
              {data.providers.map((p) => (
                <div key={p.provider} style={{ fontSize: 12 }}>
                  <div style={{ fontWeight: 600, textTransform: "uppercase" }}>
                    {p.provider} ({p.role}) ·{" "}
                    <span style={{ color: p.status === "online" || p.status === "ready" ? "var(--status-success)" : "var(--status-warning)" }}>
                      {p.status}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 2 }}>
                    {p.model} · {p.request_count} requests · {p.avg_latency_ms} ms
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
