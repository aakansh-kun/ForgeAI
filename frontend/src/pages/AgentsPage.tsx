import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Bot, Search } from "lucide-react";
import { api } from "../lib/api";
import type { AgentSummary } from "../types/api";
import { EmptyState } from "../components/EmptyState";
import { formatPct, formatRelativeTime, humanizeStatus } from "../lib/formatters";

export const AgentsPage: React.FC = () => {
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [toolFilter, setToolFilter] = useState<"all" | "with_tools" | "rag_only">("all");

  useEffect(() => {
    api
      .listAgents()
      .then(setAgents)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load agents"))
      .finally(() => setLoading(false));
  }, []);

  const filteredAgents = useMemo(() => {
    const q = query.trim().toLowerCase();
    return agents.filter((a) => {
      if (toolFilter === "with_tools" && a.selected_tools.length === 0) return false;
      if (toolFilter === "rag_only" && a.selected_tools.length > 0) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.description.toLowerCase().includes(q) ||
        (a.knowledge_base_name ?? "").toLowerCase().includes(q) ||
        a.selected_tools.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [agents, query, toolFilter]);

  return (
    <div className="forge-workspace" style={{ maxWidth: 980, width: "100%", margin: "0 auto", gap: 18 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 14, flexShrink: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em" }}>Agents</h1>
          <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
            Verified, runnable agents built from your documents and requirements.
          </p>
        </div>
        <Link to="/forge" className="forge-btn-primary">
          Forge New Agent
        </Link>
      </div>

      {agents.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[
              { key: "all", label: "All" },
              { key: "with_tools", label: "With Tools" },
              { key: "rag_only", label: "Knowledge Only" },
            ].map((f) => (
              <button
                key={f.key}
                type="button"
                onClick={() => setToolFilter(f.key as typeof toolFilter)}
                className={toolFilter === f.key ? "forge-btn-primary" : "forge-btn-secondary"}
                style={{ padding: "6px 12px", fontSize: 12 }}
              >
                {f.label}
              </button>
            ))}
          </div>
          <div style={{ position: "relative", minWidth: 220, flex: "0 1 300px" }}>
            <Search
              size={14}
              color="var(--text-muted)"
              style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)" }}
            />
            <input
              type="search"
              aria-label="Search agents"
              className="forge-input"
              placeholder="Search name, knowledge, tools..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: 32, fontSize: 12.5 }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="forge-card" style={{ padding: 14, color: "var(--accent-crimson)" }}>
          {error}
        </div>
      )}

      {loading ? (
        <div className="forge-card" style={{ padding: 24, display: "flex", flexDirection: "column", gap: 14 }}>
          {[1, 2, 3].map((i) => (
            <div key={i} className="forge-skeleton" style={{ height: 58 }} />
          ))}
        </div>
      ) : filteredAgents.length === 0 ? (
        <EmptyState
          icon={Bot}
          title={agents.length === 0 ? "No agents built yet" : "No agents match your filter"}
          description={
            agents.length === 0
              ? "Describe what you need and upload supporting documents to build your first verified agent."
              : "Try clearing the search query or switching the tool filter."
          }
          action={
            agents.length === 0 ? (
              <Link to="/forge" className="forge-btn-primary">
                Forge New Agent
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="forge-card forge-scroll-region" style={{ padding: "8px 22px" }}>
          {filteredAgents.map((agent, idx) => {
            const quality = formatPct(agent.quality_score);
            return (
              <Link
                key={agent.id}
                to={`/agents/${agent.id}`}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 16,
                  padding: "18px 4px",
                  borderTop: idx === 0 ? "none" : "1px solid var(--border-subtle)",
                  textDecoration: "none",
                  color: "inherit",
                  transition: "opacity 160ms ease",
                }}
              >
                <div style={{ flex: "1 1 420px", minWidth: 240 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <span
                      style={{
                        fontSize: 15,
                        fontWeight: 600,
                        letterSpacing: "0.01em",
                        color: "var(--text-primary)",
                      }}
                    >
                      {agent.name}
                    </span>
                    <span className="forge-badge mono" style={{ fontSize: 10.5 }}>
                      {agent.version}
                    </span>
                    <span className="forge-badge forge-badge-success" style={{ fontSize: 10.5 }}>
                      {humanizeStatus(agent.status)}
                    </span>
                  </div>
                  <p
                    style={{
                      margin: "6px 0 10px",
                      fontSize: 13,
                      lineHeight: 1.5,
                      color: "var(--text-secondary)",
                      display: "-webkit-box",
                      WebkitLineClamp: 2,
                      WebkitBoxOrient: "vertical",
                      overflow: "hidden",
                    }}
                  >
                    {agent.description}
                  </p>
                  <div
                    style={{
                      display: "flex",
                      flexWrap: "wrap",
                      gap: 14,
                      fontSize: 12,
                      color: "var(--text-muted)",
                    }}
                  >
                    <span>
                      Knowledge:{" "}
                      <strong style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                        {agent.knowledge_base_name ?? "None"}
                      </strong>
                    </span>
                    <span>
                      Tools:{" "}
                      <strong style={{ color: "var(--text-secondary)", fontWeight: 500 }}>
                        {agent.selected_tools.length > 0 ? agent.selected_tools.join(", ") : "None"}
                      </strong>
                    </span>
                    <span>Updated {formatRelativeTime(agent.created_at)}</span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: "0.06em", color: "var(--text-muted)" }}>
                      Quality
                    </div>
                    <div
                      className="mono"
                      style={{
                        fontSize: 18,
                        fontWeight: 600,
                        color: agent.quality_score != null ? "var(--accent-cyan)" : "var(--text-muted)",
                      }}
                    >
                      {quality}
                    </div>
                  </div>
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 5,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: "var(--accent-cyan)",
                    }}
                  >
                    Open <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
};
