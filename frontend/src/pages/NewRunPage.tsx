import React, { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Database,
  FileBarChart2,
  FlaskConical,
  Loader2,
  RotateCcw,
} from "lucide-react";
import { api } from "../lib/api";
import { formatPct, humanizeStatus } from "../lib/formatters";
import type { AgentDetail, FactoryRunDetail, KnowledgeBase, QualityReport } from "../types/api";
import { RequirementsReviewPanel } from "../components/RequirementsReviewPanel";
import { GroundabilityPanel } from "../components/GroundabilityPanel";
import { SkeletonBlock } from "../components/Skeleton";
import { useToast } from "../components/ToastContext";

export const NewRunPage: React.FC = () => {
  const { runId } = useParams<{ runId?: string }>();
  const navigate = useNavigate();
  const { notify } = useToast();

  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [selectedKbId, setSelectedKbId] = useState("");
  const [brief, setBrief] = useState("");
  const [run, setRun] = useState<FactoryRunDetail | null>(null);
  const [answerText, setAnswerText] = useState("");

  const [loadingRun, setLoadingRun] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const [submittingAnswer, setSubmittingAnswer] = useState(false);
  const [runningGroundability, setRunningGroundability] = useState(false);
  const [generatingAgent, setGeneratingAgent] = useState(false);
  const [generatedAgent, setGeneratedAgent] = useState<AgentDetail | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [evalEvents, setEvalEvents] = useState<{ time: string; message: string }[]>([]);
  const [qualityReport, setQualityReport] = useState<QualityReport | null>(null);
  const [showTechnical, setShowTechnical] = useState(false);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api
      .listKnowledgeBases()
      .then((list) => {
        setKbs(list);
        const ready = list.find((k) => k.index_status === "ready");
        if (ready) setSelectedKbId(ready.id);
        else if (list.length > 0) setSelectedKbId(list[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load knowledge bases"));
  }, []);

  useEffect(() => {
    if (!runId) {
      setRun(null);
      setGeneratedAgent(null);
      setQualityReport(null);
      setShowTechnical(false);
      return;
    }
    setLoadingRun(true);
    setError(null);
    api
      .getFactoryRun(runId)
      .then(async (detail) => {
        setRun(detail);
        setBrief(detail.brief);
        if (detail.knowledge_base_id) setSelectedKbId(detail.knowledge_base_id);
        const agId = detail.final_agent_id ?? detail.agent_id;
        if (agId) {
          try {
            setGeneratedAgent(await api.getAgentDetail(agId));
          } catch {
            // ignore
          }
        } else {
          setGeneratedAgent(null);
        }
        if (detail.status === "complete") {
          try {
            setQualityReport(await api.getQualityReport(detail.id));
          } catch {
            // ignore
          }
        } else {
          setQualityReport(null);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load run"))
      .finally(() => setLoadingRun(false));
  }, [runId]);

  const readyKbs = kbs.filter((k) => k.index_status === "ready" && k.chunk_count > 0);

  const handleAnalyzeBrief = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brief.trim() || !selectedKbId) return;
    setAnalyzing(true);
    setError(null);
    try {
      const created = await api.createFactoryRun({
        brief: brief.trim(),
        knowledge_base_id: selectedKbId,
      });
      const analyzed = await api.runIntake(created.id);
      setRun(analyzed);
      navigate(`/forge/${analyzed.id}`, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not analyze your request");
    } finally {
      setAnalyzing(false);
    }
  };

  const nextUnanswered = run?.clarifications.find((c) => c.answer === null) ?? null;

  const handleAnswerSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!run || !nextUnanswered || !answerText.trim()) return;
    setSubmittingAnswer(true);
    setError(null);
    try {
      const updated = await api.submitClarification(run.id, {
        question_id: nextUnanswered.id,
        answer: answerText.trim(),
      });
      setAnswerText("");
      setRun(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit answer");
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleSkipClarifications = async () => {
    if (!run) return;
    setSubmittingAnswer(true);
    setError(null);
    try {
      const updated = await api.submitClarification(run.id, { skip_remaining: true });
      setAnswerText("");
      setRun(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to continue");
    } finally {
      setSubmittingAnswer(false);
    }
  };

  const handleRunGroundability = async () => {
    if (!run) return;
    setRunningGroundability(true);
    setError(null);
    try {
      const updated = await api.runGroundability(run.id);
      setRun(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Knowledge check failed");
    } finally {
      setRunningGroundability(false);
    }
  };

  const handleGenerateAgent = async () => {
    if (!run) return;
    setGeneratingAgent(true);
    setError(null);
    try {
      const agent = await api.generateAgentStream(run.id, () => undefined);
      if (agent) {
        setGeneratedAgent(agent);
        notify(`Agent "${agent.name}" built`, "success");
        setRun(await api.getFactoryRun(run.id));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Agent build failed");
    } finally {
      setGeneratingAgent(false);
    }
  };

  const handleRunEvaluation = async () => {
    if (!run || evaluating) return;
    setEvaluating(true);
    setEvalEvents([]);
    setError(null);
    const ts = () => new Date().toLocaleTimeString([], { hour12: false });
    try {
      await api.runEvaluationStream(
        run.id,
        (evt) => setEvalEvents((prev) => [...prev.slice(-30), { time: ts(), message: evt.message }]),
        (rpt) => {
          setQualityReport(rpt);
          notify(`Testing complete (${formatPct(rpt.overall_score)})`, "success");
        },
        (msg) => setError(msg),
        async () => {
          const refreshed = await api.getFactoryRun(run.id);
          setRun(refreshed);
          const agId = refreshed.final_agent_id ?? refreshed.agent_id;
          if (agId) setGeneratedAgent(await api.getAgentDetail(agId));
        }
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Evaluation failed");
    } finally {
      setEvaluating(false);
    }
  };

  const handleRecoverRun = async () => {
    if (!run) return;
    setRecovering(true);
    try {
      const recovered = await api.recoverFactoryRun(run.id);
      setRun(recovered);
      notify("Run restored to last saved checkpoint", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Recovery failed");
    } finally {
      setRecovering(false);
    }
  };

  if (loadingRun) {
    return (
      <div style={{ maxWidth: 720, display: "flex", flexDirection: "column", gap: 14 }}>
        <SkeletonBlock width="40%" height={24} />
        <SkeletonBlock height={140} />
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // INITIAL SIMPLE FORGE SCREEN (No active runId)
  // -------------------------------------------------------------------------
  if (!run) {
    return (
      <div style={{ maxWidth: 680, display: "flex", flexDirection: "column", gap: 22, paddingTop: 10 }}>
        <div>
          <div className="mono" style={{ fontSize: 11, letterSpacing: "0.08em", color: "var(--accent-cyan)" }}>
            NEW AGENT
          </div>
          <h1 style={{ margin: "4px 0 0", fontSize: 26, fontWeight: 700 }}>
            What should your agent do?
          </h1>
        </div>

        {error && (
          <div className="forge-card" style={{ padding: 14, color: "var(--status-danger)", fontSize: 13 }}>
            {error}
          </div>
        )}

        <form onSubmit={handleAnalyzeBrief} className="forge-card" style={{ padding: 22, display: "flex", flexDirection: "column", gap: 18 }}>
          <textarea
            aria-label="Describe what your agent should do"
            className="forge-textarea"
            rows={5}
            placeholder="Example: Answer employee questions about annual leave, remote work, and benefits using our HR handbook, and refuse personal tax or legal advice."
            value={brief}
            onChange={(e) => setBrief(e.target.value)}
            style={{ resize: "vertical", lineHeight: 1.55 }}
          />

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <label htmlFor="kb-select" style={{ fontSize: 13, fontWeight: 600 }}>
                Knowledge
              </label>
              <Link to="/knowledge" style={{ fontSize: 12, color: "var(--accent-cyan)", display: "inline-flex", alignItems: "center", gap: 5 }}>
                <Database size={13} /> + Add / Change Knowledge
              </Link>
            </div>

            {readyKbs.length === 0 ? (
              <div style={{ padding: 12, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", fontSize: 13, color: "var(--text-secondary)" }}>
                No indexed knowledge bases yet.{" "}
                <Link to="/knowledge" style={{ color: "var(--accent-cyan)", fontWeight: 600 }}>
                  Upload documents first →
                </Link>
              </div>
            ) : (
              <select
                id="kb-select"
                className="forge-select"
                value={selectedKbId}
                onChange={(e) => setSelectedKbId(e.target.value)}
              >
                {readyKbs.map((kb) => (
                  <option key={kb.id} value={kb.id}>
                    {kb.name} ({kb.document_count} documents)
                  </option>
                ))}
              </select>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end" }}>
            <button
              type="submit"
              className="forge-btn-primary"
              disabled={analyzing || !brief.trim() || !selectedKbId}
            >
              {analyzing ? (
                <>
                  <Loader2 size={15} /> Understanding request...
                </>
              ) : (
                <>
                  Forge Agent <ArrowRight size={15} />
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    );
  }

  // -------------------------------------------------------------------------
  // SIMPLE PROGRESSIVE FORGE EXPERIENCE (Active Run)
  // -------------------------------------------------------------------------
  const routeSteps = [
    { label: "Brief", done: true, active: false },
    { label: "Knowledge", done: Boolean(run.groundability_report), active: runningGroundability },
    { label: "Agent", done: Boolean(generatedAgent), active: generatingAgent },
    { label: "Test", done: Boolean(qualityReport), active: evaluating },
    { label: "Improve", done: run.status === "complete", active: run.status === "optimizing" },
  ];

  const isTransientStale =
    !analyzing &&
    !submittingAnswer &&
    !runningGroundability &&
    !generatingAgent &&
    !evaluating &&
    ["intake", "groundability_check", "generating_agent", "eval_generation", "evaluating", "judging", "analyzing_failures", "optimizing"].includes(run.status);

  const agentTitle = run.agent_name ?? run.requirements?.agent_name ?? run.run_code;

  return (
    <div style={{ maxWidth: 780, display: "flex", flexDirection: "column", gap: 20 }}>
      {/* Header */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
        <div>
          <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
            {run.run_code} · {humanizeStatus(run.status)}
          </div>
          <h1 style={{ margin: "2px 0 0", fontSize: 22, fontWeight: 700 }}>
            {run.status === "complete" ? agentTitle : `Building ${agentTitle}`}
          </h1>
        </div>
        <button
          type="button"
          className="forge-btn-secondary"
          onClick={() => setShowTechnical((p) => !p)}
          style={{ fontSize: 12, minHeight: 32, padding: "5px 12px" }}
        >
          {showTechnical ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          {showTechnical ? "Hide technical details" : "View technical details"}
        </button>
      </div>

      {/* 2D Navigation Route Progress */}
      <div className="forge-card" style={{ padding: "14px 18px", display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {routeSteps.map((st, idx) => (
          <React.Fragment key={st.label}>
            {idx > 0 && (
              <div style={{ flex: "1 1 20px", height: 2, minWidth: 14, backgroundColor: st.done ? "var(--accent-cyan)" : "var(--border-subtle)" }} />
            )}
            <div style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, fontWeight: st.active || st.done ? 600 : 400, color: st.active ? "var(--accent-cyan)" : st.done ? "var(--text-primary)" : "var(--text-muted)" }}>
              {st.done ? (
                <CheckCircle2 size={15} color="var(--status-success)" />
              ) : st.active ? (
                <Loader2 size={15} color="var(--accent-cyan)" />
              ) : (
                <Circle size={14} color="var(--text-muted)" />
              )}
              <span>{st.label}</span>
            </div>
          </React.Fragment>
        ))}
      </div>

      {error && (
        <div className="forge-card" style={{ padding: 14, borderColor: "rgba(239, 68, 68, 0.35)", color: "var(--status-danger)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {isTransientStale && (
        <div className="forge-card" style={{ padding: 14, borderColor: "rgba(245, 158, 11, 0.35)", display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 13, color: "var(--status-warning)" }}>
            Run paused mid-step ({humanizeStatus(run.status)}). Your saved progress is intact.
          </span>
          <button type="button" className="forge-btn-secondary" onClick={handleRecoverRun} disabled={recovering}>
            <RotateCcw size={14} /> {recovering ? "Restoring..." : "Resume"}
          </button>
        </div>
      )}

      {/* Clarification Question (if needed) */}
      {nextUnanswered && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 600, color: "var(--accent-cyan)" }}>
            Quick Question ({run.clarifications.filter((c) => c.answer !== null).length + 1} of {run.clarifications.length})
          </div>
          <div style={{ fontSize: 15, fontWeight: 500 }}>{nextUnanswered.question}</div>
          <form onSubmit={handleAnswerSubmit} style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              type="text"
              className="forge-input"
              placeholder="Your answer..."
              value={answerText}
              onChange={(e) => setAnswerText(e.target.value)}
            />
            <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
              <button type="submit" className="forge-btn-primary" disabled={submittingAnswer || !answerText.trim()}>
                Continue <ArrowRight size={14} />
              </button>
              <button type="button" className="forge-btn-secondary" disabled={submittingAnswer} onClick={handleSkipClarifications}>
                Skip remaining
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Step: Run Knowledge Check */}
      {run.requirements && !run.groundability_report && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <div style={{ fontSize: 15, fontWeight: 600 }}>Requirements understood</div>
            <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
              Next, verify what your uploaded knowledge covers.
            </div>
          </div>
          <button type="button" className="forge-btn-primary" onClick={handleRunGroundability} disabled={runningGroundability}>
            {runningGroundability ? "Checking Knowledge..." : "Check Knowledge"} <ArrowRight size={14} />
          </button>
        </div>
      )}

      {/* Simple Knowledge Check Summary */}
      {run.groundability_report && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Knowledge Check</h3>
              <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
                {humanizeStatus(run.groundability_report.overall_status)} — {run.groundability_report.supported_count} covered
                {run.groundability_report.unsupported_count > 0
                  ? `, ${run.groundability_report.unsupported_count} not covered (will refuse)`
                  : ""}
              </div>
            </div>
            {!generatedAgent && (
              <button type="button" className="forge-btn-primary" onClick={handleGenerateAgent} disabled={generatingAgent}>
                <Bot size={15} /> {generatingAgent ? "Building Agent..." : "Build Agent"}
              </button>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {run.groundability_report.items.slice(0, 6).map((it, idx) => (
              <div key={idx} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                {it.support_status === "SUPPORTED" ? (
                  <CheckCircle2 size={14} color="var(--status-success)" />
                ) : (
                  <AlertTriangle size={14} color="var(--status-warning)" />
                )}
                <span>{it.requirement}</span>
                {it.support_status !== "SUPPORTED" && (
                  <span style={{ fontSize: 11.5, color: "var(--text-muted)" }}>
                    — {humanizeStatus(it.support_status)}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Generated Agent & Testing */}
      {generatedAgent && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
            <div>
              <div style={{ fontSize: 16, fontWeight: 600 }}>
                {generatedAgent.name} <span className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>({generatedAgent.version})</span>
              </div>
              <div style={{ fontSize: 13, color: "var(--text-secondary)", marginTop: 2 }}>
                {qualityReport
                  ? `Quality: ${formatPct(qualityReport.overall_score)} (${qualityReport.passed_count} of ${qualityReport.total_cases} tests passed)`
                  : "Agent is ready to chat or run automated quality testing."}
              </div>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link to={`/agents/${generatedAgent.id}`} className="forge-btn-primary">
                <Bot size={14} /> Open Chat
              </Link>
              <button type="button" className="forge-btn-secondary" onClick={handleRunEvaluation} disabled={evaluating}>
                <FlaskConical size={14} />
                {evaluating ? "Testing..." : qualityReport ? "Re-run Tests" : "Test & Improve"}
              </button>
              {qualityReport && (
                <Link to={`/reports/${run.id}`} className="forge-btn-secondary">
                  <FileBarChart2 size={14} /> View Report
                </Link>
              )}
            </div>
          </div>

          {evalEvents.length > 0 && (
            <div className="mono" aria-live="polite" style={{ padding: 12, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", fontSize: 12, maxHeight: 180, overflowY: "auto" }}>
              {evalEvents.map((ev, i) => (
                <div key={i}>
                  <span style={{ color: "var(--text-muted)", marginRight: 8 }}>{ev.time}</span>
                  <span>{ev.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Progressive Disclosure: Full Technical Details */}
      {showTechnical && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16, paddingTop: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <span className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
              TECHNICAL DETAILS (RAW STATUS: {run.status})
            </span>
            <Link to={`/factory-run/${run.id}`} style={{ fontSize: 12, color: "var(--accent-cyan)" }}>
              Open Full Run Inspector →
            </Link>
          </div>
          {run.requirements && (
            <RequirementsReviewPanel
              requirements={run.requirements}
              runningGroundability={runningGroundability}
              onRunGroundability={handleRunGroundability}
            />
          )}
          {run.groundability_report && (
            <GroundabilityPanel
              report={run.groundability_report}
              onEditBrief={() => navigate("/forge")}
            />
          )}
        </div>
      )}
    </div>
  );
};
