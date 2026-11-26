import React, { Suspense, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileBarChart2,
  FlaskConical,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  EvalCase,
  EvalResult,
  EvaluationRunSummary,
  Scorecard,
} from "../types/api";
import { EmptyState } from "../components/EmptyState";
import { formatPct, formatRelativeTime, humanizeStatus } from "../lib/formatters";
import type { EvalVisualMode } from "../components/Evaluation3DVisuals";

const Evaluation3DVisuals = React.lazy(() =>
  import("../components/Evaluation3DVisuals").then((m) => ({ default: m.Evaluation3DVisuals }))
);

type CaseFilter = "all" | "passed" | "failed" | "answerable" | "out_of_scope" | "edge_case" | "multi_doc";
type FailureFilter = "all" | "retrieval_miss" | "prompt_defect" | "hallucination" | "wrong_refusal";

export const EvaluationsPage: React.FC = () => {
  const { runId } = useParams<{ runId?: string }>();

  const [evalRuns, setEvalRuns] = useState<EvaluationRunSummary[]>([]);
  const [loadingLib, setLoadingLib] = useState(false);

  const [scorecards, setScorecards] = useState<Scorecard[]>([]);
  const [selectedIterId, setSelectedIterId] = useState<string | undefined>(undefined);
  const [selectedIter, setSelectedIter] = useState<number | undefined>(undefined);
  const [evalCases, setEvalCases] = useState<EvalCase[]>([]);
  const [distribution, setDistribution] = useState<Record<string, number>>({});
  const [results, setResults] = useState<EvalResult[]>([]);
  const [selectedResult, setSelectedResult] = useState<EvalResult | null>(null);
  const [caseFilter, setCaseFilter] = useState<CaseFilter>("all");
  const [failureFilter, setFailureFilter] = useState<FailureFilter>("all");
  const [visualMode, setVisualMode] = useState<EvalVisualMode>("quality");
  const [showCases, setShowCases] = useState(true);
  const [showTechChecks, setShowTechChecks] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (runId) return;
    setLoadingLib(true);
    setError(null);
    api
      .listEvaluationRuns()
      .then(setEvalRuns)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load evaluation runs"))
      .finally(() => setLoadingLib(false));
  }, [runId]);

  useEffect(() => {
    if (!runId) return;
    setLoadingDetail(true);
    setError(null);
    setSelectedResult(null);
    Promise.all([
      api.getScorecards(runId),
      api.getEvalSet(runId),
      api.getEvaluationResults(runId, selectedIter),
    ])
      .then(([scs, setRes, evalRes]) => {
        setScorecards(scs);
        setEvalCases(setRes.cases);
        setDistribution(setRes.eval_set?.category_distribution ?? {});
        setResults(evalRes.results);
        if (evalRes.results.length > 0) {
          setSelectedResult(evalRes.results[0]);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load evaluation detail"))
      .finally(() => setLoadingDetail(false));
  }, [runId, selectedIter]);

  const caseById = useMemo(() => {
    const m = new Map<string, EvalCase>();
    for (const c of evalCases) m.set(c.id, c);
    return m;
  }, [evalCases]);

  const validScorecards = useMemo(() => {
    const nonEmpty = scorecards
      .filter((s) => s.total_cases > 0)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
    return nonEmpty.length > 0 ? nonEmpty : scorecards;
  }, [scorecards]);

  const activeScorecard = useMemo(() => {
    if (validScorecards.length === 0) return null;
    if (selectedIterId !== undefined) {
      return validScorecards.find((s) => s.iteration_id === selectedIterId) ?? validScorecards[validScorecards.length - 1];
    }
    if (selectedIter !== undefined) {
      return validScorecards.find((s) => s.iteration_number === selectedIter) ?? validScorecards[validScorecards.length - 1];
    }
    return validScorecards[validScorecards.length - 1];
  }, [validScorecards, selectedIterId, selectedIter]);

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (caseFilter === "passed" && !r.passed) return false;
      if (caseFilter === "failed" && r.passed) return false;
      if (["answerable", "out_of_scope", "edge_case", "multi_doc"].includes(caseFilter)) {
        if (r.category !== caseFilter) return false;
      }
      if (failureFilter !== "all" && r.failure_category !== failureFilter) return false;
      return true;
    });
  }, [results, caseFilter, failureFilter]);

  // -------------------------------------------------------------------------
  // Library View (/evaluations)
  // -------------------------------------------------------------------------
  if (!runId) {
    return (
      <div className="forge-workspace" style={{ maxWidth: 980, width: "100%", margin: "0 auto", gap: 18 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexShrink: 0 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 600, letterSpacing: "-0.02em" }}>Evaluations</h1>
            <p style={{ margin: "6px 0 0", fontSize: 13.5, color: "var(--text-secondary)" }}>
              Grounded test suites, hybrid quality scorecards, and failure diagnostics.
            </p>
          </div>
          <Link to="/forge" className="forge-btn-primary">
            Forge New Agent
          </Link>
        </div>

        {error && (
          <div className="forge-card" style={{ padding: 14, color: "var(--accent-crimson)" }}>
            {error}
          </div>
        )}

        {loadingLib ? (
          <div className="forge-card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
            {[1, 2, 3].map((i) => (
              <div key={i} className="forge-skeleton" style={{ height: 52 }} />
            ))}
          </div>
        ) : evalRuns.length === 0 ? (
          <EmptyState
            icon={FlaskConical}
            title="No evaluations yet"
            description="Complete an agent build in Forge to generate grounded test cases and quality scorecards."
            action={
              <Link to="/forge" className="forge-btn-primary">
                Open Forge
              </Link>
            }
          />
        ) : (
          <div className="forge-card forge-scroll-region" style={{ padding: "6px 22px" }}>
            {evalRuns.map((er, idx) => (
              <Link
                key={er.factory_run_id}
                to={`/evaluations/${er.factory_run_id}`}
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
                    <span style={{ fontSize: 15, fontWeight: 600, color: "var(--text-primary)" }}>{er.agent_name}</span>
                    <span className="forge-badge mono">{er.agent_version}</span>
                    <span className="forge-badge forge-badge-success">{humanizeStatus(er.status)}</span>
                  </div>
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6, display: "flex", flexWrap: "wrap", gap: 12 }}>
                    <span>{er.passed_count} of {er.total_cases} tests passed</span>
                    <span>{er.iterations_count} iteration(s)</span>
                    <span>{formatRelativeTime(er.created_at)}</span>
                  </div>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
                  <span className="mono" style={{ fontSize: 18, fontWeight: 600, color: "var(--accent-cyan)" }}>
                    {formatPct(er.overall_score)}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12.5, fontWeight: 600, color: "var(--accent-cyan)" }}>
                    Inspect <ArrowRight size={14} />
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
  // Detail & Test Case Inspector (/evaluations/:runId)
  // -------------------------------------------------------------------------
  const selectedCase = selectedResult ? caseById.get(selectedResult.evaluation_id) : undefined;
  const failedCount = activeScorecard?.failed_count ?? 0;

  return (
    <div className="forge-workspace" style={{ maxWidth: 1080, width: "100%", margin: "0 auto", gap: 16 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexShrink: 0 }}>
        <div>
          <Link to="/evaluations" style={{ fontSize: 12.5, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <ArrowLeft size={13} /> Evaluations
          </Link>
          <h1 style={{ margin: "6px 0 0", fontSize: 22, fontWeight: 600, letterSpacing: "-0.015em" }}>
            Evaluation Summary {activeScorecard ? `· ${activeScorecard.agent_version}` : ""}
          </h1>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {validScorecards.length > 1 && (
            <select
              aria-label="Select iteration"
              className="forge-select"
              value={selectedIterId ?? activeScorecard?.iteration_id ?? ""}
              onChange={(e) => {
                const sc = validScorecards.find((s) => s.iteration_id === e.target.value);
                setSelectedIterId(e.target.value);
                if (sc) setSelectedIter(sc.iteration_number);
              }}
              style={{ fontSize: 12.5, padding: "7px 10px", minWidth: 230 }}
            >
              {validScorecards.map((sc, idx) => (
                <option key={sc.iteration_id} value={sc.iteration_id}>
                  Run {idx + 1} ({sc.agent_version}) — {sc.total_cases > 0 ? formatPct(sc.overall_score) : "N/A"}
                </option>
              ))}
            </select>
          )}
          <Link to={`/reports/${runId}`} className="forge-btn-primary" style={{ fontSize: 12.5 }}>
            <FileBarChart2 size={14} /> Quality Report
          </Link>
        </div>
      </div>

      {error && (
        <div className="forge-card" style={{ padding: 14, color: "var(--accent-crimson)" }}>
          {error}
        </div>
      )}

      <div className="forge-scroll-region" style={{ display: "flex", flexDirection: "column", gap: 18, paddingRight: 4 }}>
      {/* Simple Headline Summary */}
      {activeScorecard && (
        <div className="forge-card" style={{ padding: "20px 24px", display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "baseline", gap: 12 }}>
              <span className="mono" style={{ fontSize: 28, fontWeight: 700, color: "var(--accent-cyan)" }}>
                {formatPct(activeScorecard.overall_score)}
              </span>
              <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text-primary)" }}>
                Agent Quality
              </span>
              <span style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                · {humanizeStatus(activeScorecard.stop_reason ?? "complete")} · {activeScorecard.passed_count} of {activeScorecard.total_cases} tests passed
              </span>
            </div>

            {failedCount > 0 && (
              <button
                type="button"
                className="forge-btn-secondary"
                style={{ fontSize: 12, padding: "6px 12px" }}
                onClick={() => {
                  setCaseFilter("failed");
                  setShowCases(true);
                }}
              >
                {failedCount} issue{failedCount === 1 ? "" : "s"} remain · View Issues
              </button>
            )}
          </div>

          <div className="forge-divider" />

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 16 }}>
            {[
              { label: "Correctness", val: activeScorecard.correctness_score },
              { label: "Grounding", val: activeScorecard.grounding_score },
              { label: "Retrieval Quality", val: activeScorecard.retrieval_quality_score },
              { label: "Refusal Accuracy", val: activeScorecard.refusal_accuracy_score },
            ].map((d) => {
              const pctStr = formatPct(d.val);
              const pctNum = d.val <= 1 ? Math.round(d.val * 100) : Math.round(d.val);
              return (
                <div key={d.label}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginBottom: 6 }}>
                    <span style={{ color: "var(--text-secondary)" }}>{d.label}</span>
                    <strong className="mono" style={{ color: "var(--text-primary)" }}>{pctStr}</strong>
                  </div>
                  <div style={{ height: 5, borderRadius: 99, backgroundColor: "var(--border-subtle)", overflow: "hidden" }}>
                    <div style={{ width: `${pctNum}%`, height: "100%", backgroundColor: "var(--accent-cyan)", transition: "width 0.4s ease" }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Lazy-Loaded 3D Visuals */}
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
          {(
            [
              ["quality", "3D Quality Matrix"],
              ["failures", "3D Failure Matrix"],
              ["route", "3D Iteration Route"],
            ] as [EvalVisualMode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              type="button"
              onClick={() => setVisualMode(m)}
              className={visualMode === m ? "forge-btn-primary" : "forge-btn-secondary"}
              style={{ padding: "6px 12px", fontSize: 12 }}
            >
              {label}
            </button>
          ))}
        </div>

        <Suspense fallback={<div className="forge-skeleton" style={{ height: 290 }} />}>
          <Evaluation3DVisuals
            mode={visualMode}
            scorecard={activeScorecard}
            scorecards={scorecards}
            results={results}
            selectedIterId={selectedIterId ?? activeScorecard?.iteration_id}
            onSelectIteration={(iter, iterId) => {
              setSelectedIter(iter);
              if (iterId) setSelectedIterId(iterId);
            }}
          />
        </Suspense>
      </div>

      {/* Progressive Disclosure: Test Case Inspector */}
      <div>
        <button
          type="button"
          className="forge-btn-secondary"
          style={{ fontSize: 12.5 }}
          onClick={() => setShowCases((v) => !v)}
        >
          {showCases ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {showCases ? "Hide Test Case Inspector" : `Inspect Test Cases (${results.length})`}
        </button>
      </div>

      {showCases && (
        <>
          <div className="forge-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 10 }}>
            {Object.keys(distribution).length > 0 && (
              <div style={{ fontSize: 12, color: "var(--text-secondary)", display: "flex", flexWrap: "wrap", gap: 14 }}>
                <span style={{ color: "var(--text-muted)", fontWeight: 600 }}>Coverage:</span>
                {Object.entries(distribution).map(([k, v]) => (
                  <span key={k}>
                    {humanizeStatus(k)}: <strong>{v}</strong>
                  </span>
                ))}
              </div>
            )}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              {(
                [
                  ["all", "All"],
                  ["passed", "Passed"],
                  ["failed", "Failed"],
                  ["answerable", "Answerable"],
                  ["out_of_scope", "Out of Scope"],
                  ["edge_case", "Edge Case"],
                  ["multi_doc", "Multi-document"],
                ] as [CaseFilter, string][]
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setCaseFilter(key)}
                  className={caseFilter === key ? "forge-btn-primary" : "forge-btn-secondary"}
                  style={{ padding: "5px 10px", fontSize: 11.5 }}
                >
                  {label}
                </button>
              ))}

              <select
                aria-label="Filter by failure category"
                className="forge-select"
                value={failureFilter}
                onChange={(e) => setFailureFilter(e.target.value as FailureFilter)}
                style={{ fontSize: 12, padding: "5px 9px", marginLeft: "auto" }}
              >
                <option value="all">All Failure Types</option>
                <option value="retrieval_miss">Retrieval Miss</option>
                <option value="prompt_defect">Prompt Defect</option>
                <option value="hallucination">Hallucination</option>
                <option value="wrong_refusal">Wrong Refusal</option>
              </select>
            </div>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
              gap: 16,
              alignItems: "start",
            }}
          >
            {/* Left: Filtered test case list */}
            <div className="forge-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8, maxHeight: 540, overflowY: "auto" }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: "var(--text-muted)" }}>
                Test Cases ({filteredResults.length})
              </div>
              {loadingDetail ? (
                <div className="forge-skeleton" style={{ height: 120 }} />
              ) : filteredResults.length === 0 ? (
                <div style={{ fontSize: 12.5, color: "var(--text-muted)", padding: 12 }}>
                  No test cases match the current filters.
                </div>
              ) : (
                filteredResults.map((r) => {
                  const isSelected = selectedResult?.id === r.id;
                  const c = caseById.get(r.evaluation_id);
                  const q = r.question ?? c?.question ?? "Evaluation case";
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setSelectedResult(r)}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: "var(--radius-sm)",
                        border: isSelected
                          ? "1px solid var(--accent-cyan)"
                          : "1px solid var(--border-subtle)",
                        backgroundColor: isSelected ? "rgba(34, 211, 238, 0.08)" : "var(--bg-elevated)",
                        cursor: "pointer",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 11.5, fontWeight: 600, color: r.passed ? "var(--status-success)" : "var(--accent-crimson)" }}>
                          {r.passed ? <CheckCircle2 size={13} /> : <XCircle size={13} />}
                          {r.passed ? "Passed" : "Failed"} · {formatPct(r.score)}
                        </span>
                        <span className="forge-badge" style={{ fontSize: 10.5 }}>
                          {humanizeStatus(r.category ?? c?.category ?? "case")}
                        </span>
                      </div>
                      <div style={{ fontSize: 12.5, color: "var(--text-primary)", lineHeight: 1.4 }}>
                        {q.length > 105 ? `${q.slice(0, 105)}...` : q}
                      </div>
                      {!r.passed && r.failure_category && (
                        <div style={{ fontSize: 11, color: "var(--accent-amber)" }}>
                          {humanizeStatus(r.failure_category)}
                        </div>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* Right: Selected case detail */}
            <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
              {!selectedResult ? (
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  Select a test case on the left to inspect its answer and evaluation details.
                </div>
              ) : (
                <>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                    <span className={`forge-badge ${selectedResult.passed ? "forge-badge-success" : "forge-badge-danger"}`}>
                      {selectedResult.passed ? "Passed" : "Failed"} · Score {formatPct(selectedResult.score)}
                    </span>
                    <span className="forge-badge">
                      {humanizeStatus(selectedResult.category ?? selectedCase?.category ?? "case")}
                    </span>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>Question</div>
                    <div style={{ fontSize: 14, color: "var(--text-primary)", marginTop: 4, lineHeight: 1.5 }}>
                      {selectedResult.question ?? selectedCase?.question}
                    </div>
                  </div>

                  <div>
                    <div style={{ fontSize: 11, fontWeight: 600, color: "var(--text-muted)", textTransform: "uppercase" }}>Agent Response</div>
                    <div
                      style={{
                        marginTop: 6,
                        padding: 12,
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-subtle)",
                        fontSize: 13,
                        lineHeight: 1.55,
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {selectedResult.agent_response}
                    </div>
                  </div>

                  {!selectedResult.passed && selectedResult.failure_category && (
                    <div
                      style={{
                        padding: 12,
                        borderRadius: "var(--radius-sm)",
                        border: "1px solid rgba(251, 191, 36, 0.35)",
                        backgroundColor: "rgba(251, 191, 36, 0.08)",
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 600, color: "var(--accent-amber)" }}>
                        Issue: {humanizeStatus(selectedResult.failure_category)}
                      </div>
                      {selectedResult.failure_explanation && (
                        <div style={{ fontSize: 12.5, color: "var(--text-secondary)", marginTop: 4 }}>
                          {selectedResult.failure_explanation}
                        </div>
                      )}
                      {selectedResult.recommended_fix && (
                        <div style={{ fontSize: 12, color: "var(--text-primary)", marginTop: 6 }}>
                          <strong>Suggested fix:</strong> {selectedResult.recommended_fix}
                        </div>
                      )}
                    </div>
                  )}

                  {selectedResult.judge_scores && (
                    <div style={{ fontSize: 12.5, color: "var(--text-secondary)" }}>
                      <strong>Evaluation notes:</strong> {selectedResult.judge_scores.reasoning}
                    </div>
                  )}

                  <div>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ fontSize: 11.5, padding: "5px 10px" }}
                      onClick={() => setShowTechChecks((v) => !v)}
                    >
                      {showTechChecks ? "Hide technical checks" : "View technical checks"}
                    </button>

                    {showTechChecks && selectedResult.deterministic_checks && (
                      <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {Object.entries(selectedResult.deterministic_checks).map(([k, v]) => (
                          <span key={k} className={`forge-badge ${v ? "forge-badge-success" : "forge-badge-danger"}`} style={{ fontSize: 10.5 }}>
                            {humanizeStatus(k)}: {v ? "Pass" : "Fail"}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          </div>
        </>
      )}
      </div>
    </div>
  );
};
