import React, { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, History, Search } from "lucide-react";
import { api } from "../lib/api";
import { formatPct, humanizeStatus } from "../lib/formatters";
import type { FactoryRunListItem } from "../types/api";
import { EmptyState } from "../components/EmptyState";
import { SkeletonBlock } from "../components/Skeleton";

function dayBucket(iso: string): "TODAY" | "YESTERDAY" | "EARLIER" {
  const d = new Date(iso);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startYest = startToday - 86400000;
  const t = d.getTime();
  if (t >= startToday) return "TODAY";
  if (t >= startYest) return "YESTERDAY";
  return "EARLIER";
}

export const HistoryPage: React.FC = () => {
  const [runs, setRuns] = useState<FactoryRunListItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "completed" | "in_progress" | "failed">("all");

  useEffect(() => {
    api
      .listFactoryRuns()
      .then(setRuns)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load history"))
      .finally(() => setLoading(false));
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return runs.filter((r) => {
      if (filter === "completed" && r.status !== "complete" && r.status !== "agent_ready") return false;
      if (filter === "in_progress" && ["complete", "agent_ready", "failed"].includes(r.status)) return false;
      if (filter === "failed" && r.status !== "failed") return false;
      if (!q) return true;
      return (
        (r.agent_name ?? "").toLowerCase().includes(q) ||
        r.run_code.toLowerCase().includes(q) ||
        r.brief_preview.toLowerCase().includes(q)
      );
    });
  }, [runs, query, filter]);

  const grouped = useMemo(() => {
    const buckets: Record<"TODAY" | "YESTERDAY" | "EARLIER", FactoryRunListItem[]> = {
      TODAY: [],
      YESTERDAY: [],
      EARLIER: [],
    };
    for (const r of filtered) {
      buckets[dayBucket(r.updated_at)].push(r);
    }
    return buckets;
  }, [filtered]);

  return (
    <div className="forge-workspace" style={{ maxWidth: 740, width: "100%", gap: 18 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, flexShrink: 0 }}>
        <div>
          <h1 style={{ margin: 0, fontSize: 22, fontWeight: 700 }}>History</h1>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            Chronological timeline of your agent builds. Reopen any run to continue or inspect details.
          </p>
        </div>
        <Link to="/forge" className="forge-btn-primary">
          Forge New Agent
        </Link>
      </div>

      {runs.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, justifyContent: "space-between", alignItems: "center", flexShrink: 0 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(
              [
                ["all", "All"],
                ["completed", "Completed"],
                ["in_progress", "In Progress"],
                ["failed", "Failed"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setFilter(k)}
                className={filter === k ? "forge-btn-primary" : "forge-btn-secondary"}
                style={{ padding: "5px 12px", minHeight: 32, fontSize: 12 }}
              >
                {label}
              </button>
            ))}
          </div>
          <div style={{ position: "relative", minWidth: 220, flex: "0 1 280px" }}>
            <Search size={14} color="var(--text-muted)" style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)" }} />
            <input
              type="search"
              aria-label="Search history"
              className="forge-input"
              placeholder="Search runs..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ paddingLeft: 32, fontSize: 12 }}
            />
          </div>
        </div>
      )}

      {error && (
        <div className="forge-card" style={{ padding: 14, color: "var(--status-danger)" }}>
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <SkeletonBlock height={56} />
          <SkeletonBlock height={56} />
          <SkeletonBlock height={56} />
        </div>
      ) : runs.length === 0 ? (
        <EmptyState
          icon={History}
          title="No history yet"
          description="Your completed and in-progress agent builds will appear here chronologically."
          action={
            <Link to="/forge" className="forge-btn-primary">
              Forge your first agent
            </Link>
          }
        />
      ) : (
        <div className="forge-card forge-scroll-region" style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 20 }}>
          {(["TODAY", "YESTERDAY", "EARLIER"] as const).map((bucket) => {
            const list = grouped[bucket];
            if (list.length === 0) return null;
            return (
              <div key={bucket} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div className="mono" style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", letterSpacing: "0.08em", marginBottom: 4 }}>
                  {bucket}
                </div>
                {list.map((run, idx) => (
                  <React.Fragment key={run.id}>
                    {idx > 0 && <hr className="forge-divider" />}
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 12,
                        padding: "11px 0",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "baseline", gap: 16, flex: "1 1 280px", minWidth: 0 }}>
                        <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)", flexShrink: 0 }}>
                          {new Date(run.updated_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600 }}>
                            {run.agent_name ?? run.run_code}
                          </div>
                          <div style={{ fontSize: 12, color: "var(--text-secondary)", marginTop: 2 }}>
                            {humanizeStatus(run.status)}
                            {run.final_score !== null && run.final_score !== undefined
                              ? ` · ${formatPct(run.final_score)}`
                              : ""}
                            {run.knowledge_base_name ? ` · ${run.knowledge_base_name}` : ""}
                          </div>
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                        <Link to={`/factory-run/${run.id}`} style={{ fontSize: 12, color: "var(--text-muted)" }}>
                          Inspector
                        </Link>
                        <Link to={`/forge/${run.id}`} className="forge-btn-secondary" style={{ minHeight: 30, padding: "4px 10px", fontSize: 12 }}>
                          Open <ArrowRight size={12} />
                        </Link>
                      </div>
                    </div>
                  </React.Fragment>
                ))}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
