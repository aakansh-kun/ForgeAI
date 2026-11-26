import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Download,
  FileBarChart2,
  Search,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  AgentDetail,
  EvalResult,
  FactoryRunDetail,
  OptimizationChangeItem,
  QualityReport,
  QualityReportListItem,
  Scorecard,
} from "../types/api";
import { EmptyState } from "../components/EmptyState";
import { QualityCharts } from "../components/QualityCharts";
import { CardSkeleton } from "../components/Skeleton";
import { useToast } from "../components/ToastContext";
import { formatPct, formatRelativeTime, humanizeStatus } from "../lib/formatters";

export const ReportsPage: React.FC = () => {
  const { runId } = useParams<{ runId?: string }>();
  const [reports, setReports] = useState<QualityReportListItem[]>([]);
  const [query, setQuery] = useState("");
  const [loadingLib, setLoadingLib] = useState(false);

  const [report, setReport] = useState<QualityReport | null>(null);
  const [runDetail, setRunDetail] = useState<FactoryRunDetail | null>(null);
  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [changes, setChanges] = useState<OptimizationChangeItem[]>([]);
  const [scorecards, setScorecards] = useState<Scorecard[]>([]);
  const [allResults, setAllResults] = useState<EvalResult[]>([]);
  const [failedResults, setFailedResults] = useState<EvalResult[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { notify } = useToast();

  useEffect(() => {
    if (runId) return;
    setLoadingLib(true);
    setError(null);
    api
      .listReports()
      .then(setReports)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load reports"))
      .finally(() => setLoadingLib(false));
  }, [runId]);

  useEffect(() => {
    if (!runId) return;
    setLoadingDetail(true);
    setError(null);
    Promise.all([
      api.getQualityReport(runId),
      api.getFactoryRun(runId),
      api.getOptimizationChanges(runId),
      api.getEvaluationResults(runId),
      api.getScorecards(runId),
    ])
      .then(async ([rpt, run, chgs, evalRes, scs]) => {
        setReport(rpt);
        setRunDetail(run);
        setChanges(chgs);
        setScorecards(scs);
        setAllResults(evalRes.results);
        setFailedResults(evalRes.results.filter((r) => !r.passed));
        const agId = rpt.final_agent_id ?? run.final_agent_id ?? run.agent_id;
        if (agId) {
          try {
            const ag = await api.getAgentDetail(agId);
            setAgent(ag);
          } catch {
            // ignore
          }
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load quality report"))
      .finally(() => setLoadingDetail(false));
  }, [runId]);

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.agent_name.toLowerCase().includes(q) ||
        r.run_code.toLowerCase().includes(q) ||
        r.final_version.toLowerCase().includes(q)
    );
  }, [reports, query]);

  const handleExport = (format: "json" | "markdown") => {
    if (!runId) return;
    notify(`Exporting quality report as ${format.toUpperCase()}`, "info");
    window.open(api.getReportExportUrl(runId, format), "_blank");
  };

  // -------------------------------------------------------------------------
  // Reports Library (/reports)
  // -------------------------------------------------------------------------
  if (!runId) {
    return (
      <div className="forge-workspace" style={{ maxWidth: 740, width: "100%", gap: 18 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexShrink: 0 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em" }}>Quality Reports</h1>
            <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
              Executive summaries, verified pass rates, and remaining limitations.
            </p>
          </div>
          {reports.length > 0 && (
            <div style={{ position: "relative", minWidth: 220, flex: "0 1 300px" }}>
              <Search
                size={14}
                color="var(--text-muted)"
                style={{ position: "absolute", left: 11, top: "50%", transform: "translateY(-50%)" }}
              />
              <input
                type="search"
                aria-label="Search reports"
                className="forge-input"
                placeholder="Search agent or run..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                style={{ paddingLeft: 32, fontSize: 12.5 }}
              />
            </div>
          )}
        </div>

        {error && (
          <div className="forge-card" style={{ padding: 14, color: "var(--accent-crimson)" }}>
            {error}
          </div>
        )}

        {!loadingLib && reports.length === 0 ? (
          <EmptyState
            icon={FileBarChart2}
            title="No quality reports yet"
            description="Completed agent builds generate an executive quality report with exact pass/fail counts and remaining limitations."
            action={
              <Link to="/forge" className="forge-btn-primary">
                Forge New Agent
              </Link>
            }
          />
        ) : (
          <div className="forge-card forge-scroll-region" style={{ padding: "6px 22px" }}>
            {filteredReports.map((r, idx) => (
              <Link
                key={r.id}
                to={`/reports/${r.factory_run_id}`}
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 14,
                  padding: "16px 4px",
                  borderTop: idx === 0 ? "none" : "1px solid var(--border-subtle)",
                  textDecoration: "none",
                  color: "inherit",
                }}
              >
                <div style={{ minWidth: 240, flex: "1 1 320px" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>{r.agent_name}</span>
                    <span className="forge-badge mono">{r.final_version}</span>
                    <span className="forge-badge">{humanizeStatus(r.stop_reason ?? "complete")}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6, display: "flex", flexWrap: "wrap", gap: 12 }}>
                    <span>{r.passed_count} of {r.total_cases} tests passed</span>
                    <span>{r.iterations_run} iteration(s)</span>
                    <span>{formatRelativeTime(r.created_at)}</span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                  <span className="mono" style={{ fontSize: 18, fontWeight: 600, color: "var(--accent-cyan)" }}>
                    {formatPct(r.overall_score)}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "var(--accent-cyan)" }}>
                    Open <ArrowRight size={14} />
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // Final Quality Report UI (/reports/:runId)
  // -------------------------------------------------------------------------
  return (
    <div className="forge-workspace" style={{ maxWidth: 1040, width: "100%", margin: "0 auto", gap: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12, flexShrink: 0 }}>
        <div>
          <Link to="/reports" style={{ fontSize: 12, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <ArrowLeft size={12} /> Back to Reports Library
          </Link>
          <h2 style={{ margin: "4px 0 0", fontSize: 20, fontWeight: 600 }}>
            Final Quality Report {runDetail ? `· ${runDetail.run_code}` : ""}
          </h2>
        </div>

        {report && (
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" className="forge-btn-secondary" onClick={() => handleExport("json")}>
              <Download size={14} /> Export JSON
            </button>
            <button type="button" className="forge-btn-primary" onClick={() => handleExport("markdown")}>
              <Download size={14} /> Export Markdown
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="forge-card" style={{ padding: 14, color: "#fca5a5" }}>
          {error}
        </div>
      )}

      {loadingDetail || !report ? (
        !error && <CardSkeleton rows={4} />
      ) : (
        <div className="forge-scroll-region" style={{ display: "flex", flexDirection: "column", gap: 18, paddingRight: 4 }}>
          {/* QUALITY CHARTS & BEFORE/AFTER */}
          {scorecards.length > 0 && (
            <QualityCharts scorecards={scorecards} evalResults={allResults} changes={changes} />
          )}
          {/* EXECUTIVE SUMMARY */}
          <section className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
            <div className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
              EXECUTIVE SUMMARY
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>AGENT</div>
                <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>
                  {agent?.name ?? runDetail?.agent_name ?? runDetail?.run_code}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>FINAL VERSION</div>
                <div className="mono" style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>{report.final_version}</div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>OVERALL QUALITY</div>
                <div className="mono" style={{ fontSize: 20, fontWeight: 600, marginTop: 2, color: "var(--accent-cyan)" }}>
                  {Math.round(report.overall_score * 100)}%
                </div>
              </div>
              <div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>STOP REASON</div>
                <div className="mono" style={{ fontSize: 12, marginTop: 4 }}>{report.stop_reason}</div>
              </div>
            </div>
            <div style={{ fontSize: 13.5, color: "var(--text-secondary)", lineHeight: 1.6, paddingTop: 8, borderTop: "1px solid var(--border-subtle)" }}>
              {report.honest_summary}
            </div>
          </section>

          {/* QUALITY DIMENSIONS & EVALUATION SUMMARY */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
            <section className="forge-card" style={{ padding: 18 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 10 }}>
                QUALITY DIMENSIONS
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }} className="mono">
                <div>Correctness: <strong>{Math.round(report.correctness_score * 100)}%</strong></div>
                <div>Grounding: <strong>{Math.round(report.grounding_score * 100)}%</strong></div>
                <div>Retrieval: <strong>{Math.round(report.retrieval_quality_score * 100)}%</strong></div>
                <div>Refusal Acc: <strong>{Math.round(report.refusal_accuracy_score * 100)}%</strong></div>
              </div>
            </section>

            <section className="forge-card" style={{ padding: 18 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 10 }}>
                EVALUATION SUMMARY
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10 }} className="mono">
                <div>Total: <strong>{report.total_cases}</strong></div>
                <div style={{ color: "var(--status-success)" }}>Passed: <strong>{report.passed_count}</strong></div>
                <div style={{ color: report.failed_count > 0 ? "var(--status-danger)" : "var(--text-secondary)" }}>
                  Failed: <strong>{report.failed_count}</strong>
                </div>
              </div>
            </section>
          </div>

          {/* OPTIMIZATION HISTORY & CHANGES */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))", gap: 16 }}>
            <section className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
                OPTIMIZATION HISTORY
              </div>
              {report.iteration_history.map((it) => (
                <div key={it.iteration_number} style={{ display: "flex", justifyContent: "space-between", padding: "8px 10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", fontSize: 12 }} className="mono">
                  <span>Iteration {it.iteration_number} ({it.agent_version})</span>
                  <span>
                    <strong style={{ color: "var(--accent-cyan)" }}>{Math.round(it.overall_score * 100)}%</strong> ({it.passed_count}/{it.passed_count + it.failed_count})
                  </span>
                </div>
              ))}
            </section>

            <section className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
                TARGETED CHANGES APPLIED
              </div>
              {changes.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--text-muted)" }}>No optimization patches were required.</div>
              ) : (
                changes.map((c) => (
                  <div key={c.id} style={{ padding: "8px 10px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", fontSize: 12 }}>
                    <div className="mono" style={{ fontWeight: 600 }}>
                      Iter {c.iteration_number}: {c.target_component}.{c.parameter_or_section}
                    </div>
                    <div style={{ color: "var(--text-secondary)", marginTop: 2 }}>{c.reason}</div>
                  </div>
                ))
              )}
            </section>
          </div>

          {/* REMAINING FAILURES (HONEST TRANSPARENCY) */}
          <section className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
                REMAINING FAILURES ({failedResults.length})
              </div>
              <Link to={`/evaluations/${runId}`} style={{ fontSize: 12, color: "var(--accent-cyan)" }}>
                Inspect All Cases →
              </Link>
            </div>
            {failedResults.length === 0 ? (
              <div style={{ fontSize: 12, color: "var(--status-success)" }}>
                Zero remaining failures on the final evaluation iteration.
              </div>
            ) : (
              failedResults.map((fr, idx) => (
                <div key={fr.id} style={{ padding: "10px 12px", borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", border: "1px solid rgba(239, 68, 68, 0.22)", fontSize: 12 }}>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="mono" style={{ fontWeight: 600 }}>Case #{idx + 1}</span>
                    {fr.failure_category && <span className="forge-badge forge-badge-danger mono">{fr.failure_category}</span>}
                  </div>
                  <div style={{ marginTop: 4, color: "var(--text-primary)" }}>{fr.question}</div>
                  {fr.failure_explanation && (
                    <div style={{ marginTop: 4, color: "var(--text-secondary)" }}>{fr.failure_explanation}</div>
                  )}
                </div>
              ))
            )}
          </section>

          {/* SYSTEM INFORMATION & LIMITATIONS */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
            <section className="forge-card" style={{ padding: 18, fontSize: 12 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
                SYSTEM INFORMATION
              </div>
              <div className="mono" style={{ display: "flex", flexDirection: "column", gap: 4, color: "var(--text-secondary)" }}>
                <div>Knowledge Base: {runDetail?.knowledge_base_name ?? "N/A"}</div>
                <div>Documents: {agent?.document_count ?? 0} ({agent?.chunk_count ?? 0} chunks)</div>
                <div>
                  Tools:{" "}
                  {agent?.definition.tools.filter((t) => t.selected).map((t) => t.name).join(", ") || "None (RAG only)"}
                </div>
                <div>Generated: {new Date(report.generated_at).toLocaleString()}</div>
              </div>
            </section>

            <section className="forge-card" style={{ padding: 18, fontSize: 12 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
                LIMITATIONS & RECOMMENDATIONS
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, color: "var(--text-secondary)", lineHeight: 1.6 }}>
                {report.recommendations.map((rec, i) => (
                  <li key={i}>{rec}</li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
