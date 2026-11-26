import React from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { EvalResult, OptimizationChangeItem, Scorecard } from "../types/api";

interface QualityChartsProps {
  scorecards: Scorecard[];
  evalResults: EvalResult[];
  changes: OptimizationChangeItem[];
}

export const QualityCharts: React.FC<QualityChartsProps> = ({
  scorecards,
  evalResults,
  changes,
}) => {
  if (scorecards.length === 0) return null;

  const validScorecards = scorecards
    .filter((s) => s.total_cases > 0)
    .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
  const chartScorecards = validScorecards.length > 0 ? validScorecards : scorecards;

  const latest = chartScorecards[chartScorecards.length - 1];
  const first = chartScorecards[0];

  const iterationData = chartScorecards.map((sc, idx) => ({
    name:
      chartScorecards.length === 1
        ? sc.agent_version
        : idx === 0
          ? `${sc.agent_version} (Initial)`
          : idx === chartScorecards.length - 1
            ? `${sc.agent_version} (Final)`
            : `${sc.agent_version} (Run ${idx + 1})`,
    score: sc.total_cases > 0 && sc.overall_score != null ? Math.round(sc.overall_score * 100) : null,
  }));

  const dimensionsData = [
    { name: "Correctness", value: Math.round(latest.correctness_score * 100) },
    { name: "Grounding", value: Math.round(latest.grounding_score * 100) },
    { name: "Retrieval", value: Math.round(latest.retrieval_quality_score * 100) },
    { name: "Refusal Acc", value: Math.round(latest.refusal_accuracy_score * 100) },
  ];

  const failureMap: Record<string, number> = {
    "Retrieval Miss": 0,
    "Prompt Defect": 0,
    Hallucination: 0,
    "Wrong Refusal": 0,
  };
  for (const r of evalResults) {
    if (r.passed) continue;
    if (r.failure_category === "retrieval_miss") failureMap["Retrieval Miss"] += 1;
    else if (r.failure_category === "prompt_defect") failureMap["Prompt Defect"] += 1;
    else if (r.failure_category === "hallucination") failureMap.Hallucination += 1;
    else if (r.failure_category === "wrong_refusal") failureMap["Wrong Refusal"] += 1;
  }
  const failureData = Object.entries(failureMap).map(([name, count]) => ({ name, count }));
  const totalFailures = failureData.reduce((acc, d) => acc + d.count, 0);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Before / After Optimization Comparison */}
      {chartScorecards.length >= 2 && (
        <div className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
            BEFORE / AFTER OPTIMIZATION ({first.agent_version} → {latest.agent_version})
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12 }} className="mono">
            <div style={{ padding: 10, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>OVERALL</div>
              <div style={{ fontSize: 15, marginTop: 4 }}>
                {Math.round(first.overall_score * 100)}% → <strong style={{ color: "var(--accent-cyan)" }}>{Math.round(latest.overall_score * 100)}%</strong>
              </div>
            </div>
            <div style={{ padding: 10, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>GROUNDING</div>
              <div style={{ fontSize: 15, marginTop: 4 }}>
                {Math.round(first.grounding_score * 100)}% → <strong style={{ color: "var(--accent-teal)" }}>{Math.round(latest.grounding_score * 100)}%</strong>
              </div>
            </div>
            <div style={{ padding: 10, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)" }}>
              <div style={{ fontSize: 10, color: "var(--text-muted)" }}>RETRIEVAL</div>
              <div style={{ fontSize: 15, marginTop: 4 }}>
                {Math.round(first.retrieval_quality_score * 100)}% → <strong style={{ color: "var(--status-success)" }}>{Math.round(latest.retrieval_quality_score * 100)}%</strong>
              </div>
            </div>
          </div>
          {changes.length > 0 && (
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              <strong>Recorded Change:</strong>{" "}
              <span className="mono" style={{ color: "var(--text-primary)" }}>
                {changes[changes.length - 1].target_component}.{changes[changes.length - 1].parameter_or_section}
              </span>{" "}
              — {changes[changes.length - 1].reason}
            </div>
          )}
        </div>
      )}

      {/* Charts Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
        {/* A. Iteration Quality */}
        <div className="forge-card" style={{ padding: 16 }}>
          <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 10, fontWeight: 600 }}>
            ITERATION QUALITY (%)
          </div>
          <div style={{ width: "100%", height: 190 }}>
            <ResponsiveContainer>
              <LineChart data={iterationData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#0a111e", border: "1px solid rgba(56,189,248,0.25)", fontSize: 12 }}
                />
                <Line type="monotone" dataKey="score" stroke="#22d3ee" strokeWidth={2} dot={{ r: 4, fill: "#22d3ee" }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* B. Quality Dimensions */}
        <div className="forge-card" style={{ padding: 16 }}>
          <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 10, fontWeight: 600 }}>
            QUALITY DIMENSIONS (%)
          </div>
          <div style={{ width: "100%", height: 190 }}>
            <ResponsiveContainer>
              <BarChart data={dimensionsData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#0a111e", border: "1px solid rgba(56,189,248,0.25)", fontSize: 12 }}
                />
                <Bar dataKey="value" fill="#14b8a6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* C. Failure Distribution */}
        <div className="forge-card" style={{ padding: 16 }}>
          <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 10, fontWeight: 600 }}>
            FAILURE DISTRIBUTION ({totalFailures} total)
          </div>
          <div style={{ width: "100%", height: 190 }}>
            <ResponsiveContainer>
              <BarChart data={failureData} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.12)" />
                <XAxis dataKey="name" tick={{ fill: "#94a3b8", fontSize: 10 }} />
                <YAxis allowDecimals={false} tick={{ fill: "#94a3b8", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{ backgroundColor: "#0a111e", border: "1px solid rgba(56,189,248,0.25)", fontSize: 12 }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {failureData.map((entry, idx) => (
                    <Cell key={entry.name} fill={idx === 0 ? "#f59e0b" : "#ef4444"} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
