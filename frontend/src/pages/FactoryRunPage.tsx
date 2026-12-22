import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  Bot,
  Box,
  CheckCircle2,
  Circle,
  Clock,
  FileBarChart2,
  FlaskConical,
  GitBranch,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { api } from "../lib/api";
import type {
  AgentDetail,
  EvalResult,
  FactoryRunDetail,
  FactoryRunListItem,
  OptimizationChangeItem,
  QualityReport,
  Scorecard,
} from "../types/api";
import { buildCoreGraphState, type CoreNodeId } from "../lib/agentCoreMapping";
import { EmptyState } from "../components/EmptyState";
import { RequirementsReviewPanel } from "../components/RequirementsReviewPanel";
import { GroundabilityPanel } from "../components/GroundabilityPanel";
import { ArtifactExplorer } from "../components/ArtifactExplorer";
import { NodeDetailPanel } from "../components/NodeDetailPanel";
import { QualityCharts } from "../components/QualityCharts";

const HolographicVoyageMap = React.lazy(() =>
  import("../components/HolographicVoyageMap").then((m) => ({ default: m.HolographicVoyageMap }))
);
import { CardSkeleton } from "../components/Skeleton";
import { useVisualPrefs } from "../components/VisualPrefsContext";
import { useToast } from "../components/ToastContext";

type StageState = "completed" | "running" | "warning" | "failed" | "waiting";
type SectionTab =
  | "overview"
  | "requirements"
  | "groundability"
  | "agent"
  | "evaluations"
  | "optimization"
  | "report"
  | "artifacts";

interface PipelineStage {
  key: string;
  tab: SectionTab;
  label: string;
  state: StageState;
  detail: string;
}

function computeStages(
  run: FactoryRunDetail,
  scorecards: Scorecard[],
  report: QualityReport | null
): PipelineStage[] {
  const hasReqs = Boolean(run.requirements);
  const hasGround = Boolean(run.groundability_report);
  const groundStatus = run.groundability_report?.overall_status;
  const hasAgent = Boolean(run.agent_id || run.final_agent_id);
  const hasEvals = scorecards.length > 0;

  let groundState: StageState = "waiting";
  if (run.status === "groundability_check") groundState = "running";
  else if (hasGround) {
    groundState =
      groundStatus === "INSUFFICIENT_KNOWLEDGE"
        ? "failed"
        : groundStatus === "READY_WITH_WARNINGS"
        ? "warning"
        : "completed";
  }

  return [
    { key: "brief", tab: "overview", label: "Brief", state: "completed", detail: run.run_code },
    {
      key: "knowledge",
      tab: "overview",
      label: "Knowledge",
      state: run.knowledge_base_id ? "completed" : "waiting",
      detail: run.knowledge_base_name ?? "Selected KB",
    },
    {
      key: "intake",
      tab: "overview",
      label: "Intake",
      state: run.status === "intake" ? "running" : "completed",
      detail: `${run.clarifications.length} clarification(s)`,
    },
    {
      key: "requirements",
      tab: "requirements",
      label: "Requirements",
      state: hasReqs ? "completed" : run.status === "failed" ? "failed" : "waiting",
      detail: run.requirements ? run.requirements.agent_name : "Pending",
    },
    {
      key: "groundability",
      tab: "groundability",
      label: "Groundability",
      state: groundState,
      detail: groundStatus ?? "Pending",
    },
    {
      key: "agent_generation",
      tab: "agent",
      label: "Agent Generation",
      state:
        run.status === "generating_agent"
          ? "running"
          : hasAgent
          ? "completed"
          : "waiting",
      detail: hasAgent ? `Agent ${run.agent_version ?? "v1"}` : "Pending",
    },
    {
      key: "eval_generation",
      tab: "evaluations",
      label: "Eval Generation",
      state:
        run.status === "eval_generation"
          ? "running"
          : hasEvals
          ? "completed"
          : "waiting",
      detail: hasEvals ? `${scorecards[0].total_cases} cases` : "Pending",
    },
    {
      key: "evaluation",
      tab: "evaluations",
      label: "Evaluation",
      state:
        run.status === "evaluating" || run.status === "judging"
          ? "running"
          : hasEvals
          ? "completed"
          : "waiting",
      detail: hasEvals ? `${Math.round(scorecards[scorecards.length - 1].overall_score * 100)}%` : "Pending",
    },
    {
      key: "optimization",
      tab: "optimization",
      label: "Optimization",
      state:
        run.status === "optimizing" || run.status === "analyzing_failures"
          ? "running"
          : scorecards.length > 1 || run.status === "complete"
          ? "completed"
          : "waiting",
      detail: `${scorecards.length} iteration(s)`,
    },
    {
      key: "report",
      tab: "report",
      label: "Final Report",
      state: report || run.status === "complete" ? "completed" : "waiting",
      detail: report ? `${Math.round(report.overall_score * 100)}%` : "Pending",
    },
  ];
}

const stateIcon = (state: StageState) => {
  switch (state) {
    case "completed":
      return <CheckCircle2 size={15} color="var(--status-success)" />;
    case "running":
      return <Clock size={15} color="var(--accent-cyan)" />;
    case "warning":
      return <AlertTriangle size={15} color="var(--status-warning)" />;
    case "failed":
      return <XCircle size={15} color="var(--status-danger)" />;
    default:
      return <Circle size={15} color="var(--text-muted)" />;
  }
};

export const FactoryRunPage: React.FC = () => {
  const { runId } = useParams<{ runId?: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const [runs, setRuns] = useState<FactoryRunListItem[]>([]);
  const [selectedRun, setSelectedRun] = useState<FactoryRunDetail | null>(null);
  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [scorecards, setScorecards] = useState<Scorecard[]>([]);
  const [evalResults, setEvalResults] = useState<EvalResult[]>([]);
  const [changes, setChanges] = useState<OptimizationChangeItem[]>([]);
  const [report, setReport] = useState<QualityReport | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<CoreNodeId | null>(null);
  const [activeTab, setActiveTab] = useState<SectionTab>("overview");
  const [viewMode, setViewMode] = useState<"3d" | "2d">("3d");
  const [loading, setLoading] = useState(true);
  const [recovering, setRecovering] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const { prefersReducedMotion, isMobileViewport, shouldUse2DFallback } = useVisualPrefs();
  const { notify } = useToast();

  useEffect(() => {
    if (isMobileViewport || shouldUse2DFallback) {
      setViewMode("2d");
    } else {
      setViewMode("3d");
    }
  }, [isMobileViewport, shouldUse2DFallback]);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setSelectedNodeId(null);
    setAgent(null);
    setScorecards([]);
    setEvalResults([]);
    setChanges([]);
    setReport(null);
    api
      .listFactoryRuns()
      .then(async (list) => {
        setRuns(list);
        const targetId = runId ?? list[0]?.id;
        if (!targetId) return;
        const detail = await api.getFactoryRun(targetId);
        setSelectedRun(detail);

        const agId = detail.final_agent_id ?? detail.agent_id;
        const [agRes, scRes, evRes, chRes, rpRes] = await Promise.allSettled([
          agId ? api.getAgentDetail(agId) : Promise.resolve(null),
          api.getScorecards(targetId),
          api.getEvaluationResults(targetId),
          api.getOptimizationChanges(targetId),
          api.getQualityReport(targetId),
        ]);
        if (agRes.status === "fulfilled") setAgent(agRes.value);
        if (scRes.status === "fulfilled") setScorecards(scRes.value);
        if (evRes.status === "fulfilled") setEvalResults(evRes.value.results);
        if (chRes.status === "fulfilled") setChanges(chRes.value);
        if (rpRes.status === "fulfilled") setReport(rpRes.value);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load factory run"))
      .finally(() => setLoading(false));
  }, [runId]);

  const handleRecover = async () => {
    if (!selectedRun) return;
    setRecovering(true);
    try {
      const recovered = await api.recoverFactoryRun(selectedRun.id);
      setSelectedRun(recovered);
      notify(`Run ${recovered.run_code} recovered to ${recovered.status}`, "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to recover run");
    } finally {
      setRecovering(false);
    }
  };

  const graphState = useMemo(() => {
    if (!selectedRun) return null;
    return buildCoreGraphState({
      run: selectedRun,
      agent,
      scorecards,
      evalResults,
      changes,
      report,
    });
  }, [selectedRun, agent, scorecards, evalResults, changes, report]);

  const selectedNode = useMemo(() => {
    if (!graphState || !selectedNodeId) return null;
    return graphState.nodes.find((n) => n.id === selectedNodeId) ?? null;
  }, [graphState, selectedNodeId]);

  const activityLog = useMemo(() => {
    if (!selectedRun) return [];
    const entries: { time: string; text: string }[] = [
      {
        time: new Date(selectedRun.created_at).toLocaleTimeString([], { hour12: false }),
        text: `Factory run ${selectedRun.run_code} created (${selectedRun.knowledge_base_name ?? "KB"})`,
      },
    ];
    if (selectedRun.requirements) {
      entries.push({
        time: new Date(selectedRun.updated_at).toLocaleTimeString([], { hour12: false }),
        text: `Structured requirements generated for "${selectedRun.requirements.agent_name}"`,
      });
    }
    if (selectedRun.groundability_report) {
      entries.push({
        time: new Date(selectedRun.updated_at).toLocaleTimeString([], { hour12: false }),
        text: `Groundability Guard: ${selectedRun.groundability_report.overall_status} (${selectedRun.groundability_report.supported_count} supported, ${selectedRun.groundability_report.unsupported_count} unsupported)`,
      });
    }
    if (agent) {
      entries.push({
        time: new Date(agent.created_at).toLocaleTimeString([], { hour12: false }),
        text: `Synthesized ${agent.name} (${agent.version})`,
      });
    }
    for (const sc of scorecards) {
      entries.push({
        time: new Date(sc.created_at).toLocaleTimeString([], { hour12: false }),
        text: `Iteration ${sc.iteration_number} (${sc.agent_version}): ${sc.passed_count}/${sc.total_cases} passed (${Math.round(sc.overall_score * 100)}%)`,
      });
    }
    for (const ch of changes) {
      entries.push({
        time: new Date(ch.created_at).toLocaleTimeString([], { hour12: false }),
        text: `Optimizer patch [${ch.failure_category}]: ${ch.target_component}.${ch.parameter_or_section}`,
      });
    }
    if (report) {
      entries.push({
        time: new Date(report.generated_at).toLocaleTimeString([], { hour12: false }),
        text: `Final Quality Report generated: ${Math.round(report.overall_score * 100)}% (${report.stop_reason})`,
      });
    }
    return entries;
  }, [selectedRun, agent, scorecards, changes, report]);

  if (error) {
    return (
      <div className="forge-card" style={{ padding: 16, color: "#fca5a5" }}>
        {error}
      </div>
    );
  }

  if (loading) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <CardSkeleton rows={2} />
        <CardSkeleton rows={5} />
      </div>
    );
  }

  if (!selectedRun && runs.length === 0) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>Factory Run Centerpiece</h2>
          <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
            Real-time 3D Agent Core, live pipeline telemetry, quality charts, and artifacts.
          </p>
        </div>
        <EmptyState
          icon={Activity}
          title="No Factory Runs Yet"
          description="ForgeAI turns a brief and knowledge base into a tested, optimized agent."
          action={
            <Link to="/forge" className="forge-btn-primary">
              Forge First Agent
            </Link>
          }
        />
      </div>
    );
  }

  if (!selectedRun || !graphState) return null;

  const stages = computeStages(selectedRun, scorecards, report);
  const finalPct =
    selectedRun.final_score !== null && selectedRun.final_score !== undefined
      ? `${Math.round((selectedRun.final_score <= 1 ? selectedRun.final_score * 100 : selectedRun.final_score))}%`
      : "—";

  const isTransient = [
    "intake",
    "groundability_check",
    "generating_agent",
    "eval_generation",
    "evaluating",
    "judging",
    "analyzing_failures",
    "optimizing",
  ].includes(selectedRun.status);

  const pipelineTimeline = (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {stages.map((st) => (
        <button
          key={st.key}
          type="button"
          onClick={() => setActiveTab(st.tab)}
          style={{
            textAlign: "left",
            padding: "8px 10px",
            borderRadius: "var(--radius-sm)",
            backgroundColor: activeTab === st.tab ? "rgba(34, 211, 238, 0.08)" : "var(--bg-elevated)",
            border: activeTab === st.tab ? "1px solid rgba(34, 211, 238, 0.35)" : "1px solid var(--border-subtle)",
            cursor: "pointer",
            color: "var(--text-primary)",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 8,
            opacity: st.state === "waiting" ? 0.6 : 1,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12, fontWeight: 600 }}>
            {stateIcon(st.state)}
            <span>{st.label}</span>
          </div>
          <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
            {st.detail}
          </span>
        </button>
      ))}
    </div>
  );

  const sectionTabs: { key: SectionTab; label: string }[] = [
    { key: "overview", label: "Overview" },
    { key: "requirements", label: "Requirements" },
    { key: "groundability", label: "Groundability" },
    { key: "agent", label: "Generated Agent" },
    { key: "evaluations", label: "Evaluations" },
    { key: "optimization", label: "Optimization" },
    { key: "report", label: "Report" },
    { key: "artifacts", label: "Artifacts" },
  ];

  return (
    <div className="forge-workspace" style={{ maxWidth: 1120, width: "100%", margin: "0 auto", gap: 14 }}>
      {/* RUN HEADER */}
      <div className="forge-card" style={{ padding: "14px 18px", flexShrink: 0 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-start", gap: 14 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>
                {selectedRun.agent_name ?? selectedRun.run_code}
              </h2>
              <span className="forge-badge mono">{selectedRun.run_code}</span>
              <span
                className={`forge-badge mono ${
                  selectedRun.status === "complete" || selectedRun.status === "agent_ready"
                    ? "forge-badge-success"
                    : selectedRun.status === "failed"
                    ? "forge-badge-danger"
                    : "forge-badge-cyan"
                }`}
              >
                {selectedRun.status}
              </span>
              {finalPct !== "—" && (
                <span className="forge-badge forge-badge-cyan mono">Quality: {finalPct}</span>
              )}
            </div>
            <p style={{ margin: "6px 0 0", fontSize: 12.5, color: "var(--text-secondary)", maxWidth: 760 }}>
              {selectedRun.brief}
            </p>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {runs.length > 0 && (
              <select
                aria-label="Select run or agent model"
                className="forge-select mono"
                value={selectedRun.id}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (!nextId || nextId === selectedRun.id) return;
                  const basePath = location.pathname.startsWith("/factory-run")
                    ? "/factory-run"
                    : "/run-inspector";
                  navigate(`${basePath}/${nextId}`);
                }}
                style={{
                  width: "auto",
                  minWidth: 230,
                  maxWidth: 320,
                  minHeight: 34,
                  padding: "6px 10px",
                  fontSize: 12,
                  cursor: "pointer",
                }}
              >
                {runs.map((r) => {
                  const pct =
                    r.final_score !== null && r.final_score !== undefined
                      ? ` (${Math.round(r.final_score <= 1 ? r.final_score * 100 : r.final_score)}%)`
                      : "";
                  const label = r.agent_name ?? r.status;
                  return (
                    <option key={r.id} value={r.id}>
                      {r.run_code} · {label}{pct}
                    </option>
                  );
                })}
              </select>
            )}
            {!shouldUse2DFallback && (
              <button
                type="button"
                className="forge-btn-secondary"
                onClick={() => setViewMode(viewMode === "3d" ? "2d" : "3d")}
                style={{ fontSize: 12, padding: "7px 12px" }}
              >
                {viewMode === "3d" ? <GitBranch size={14} /> : <Box size={14} />}
                {viewMode === "3d" ? "2D Pipeline" : "View 3D Core"}
              </button>
            )}
            {isTransient && (
              <button type="button" className="forge-btn-secondary" onClick={handleRecover} disabled={recovering}>
                <RotateCcw size={14} /> {recovering ? "Recovering..." : "Recover State"}
              </button>
            )}
            <Link to={`/forge/${selectedRun.id}`} className="forge-btn-secondary" style={{ fontSize: 12 }}>
              Resume in Forge
            </Link>
            {agent && (
              <Link to={`/agents/${agent.id}`} className="forge-btn-primary" style={{ fontSize: 12 }}>
                <Bot size={14} /> Open Agent <ArrowRight size={13} />
              </Link>
            )}
          </div>
        </div>
      </div>

      <div className="forge-scroll-region" style={{ display: "flex", flexDirection: "column", gap: 16, paddingRight: 4 }}>
      {/* CENTERPIECE: HOLOGRAPHIC VOYAGE MAP (LEFT) + LIVE PIPELINE (RIGHT) */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
          gap: 16,
          alignItems: "start",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {viewMode === "3d" && !shouldUse2DFallback ? (
            <React.Suspense fallback={<div className="forge-skeleton" style={{ height: 310 }} />}>
              <HolographicVoyageMap
                graph={graphState}
                selectedNodeId={selectedNodeId}
                onSelectNode={(id) => setSelectedNodeId(id)}
                reducedMotion={prefersReducedMotion}
                isMobile={isMobileViewport}
                fallback2D={
                  <div className="forge-card" style={{ padding: 16 }}>
                    <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 10 }}>
                      2D VOYAGE MAP (WEBGL FALLBACK)
                    </div>
                    {pipelineTimeline}
                  </div>
                }
              />
            </React.Suspense>
          ) : (
            <div className="forge-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
                AGENT CORE NODES (CLICK TO INSPECT)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 8 }}>
                {graphState.nodes.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => setSelectedNodeId(n.id)}
                    style={{
                      textAlign: "left",
                      padding: "9px 10px",
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: selectedNodeId === n.id ? "rgba(34, 211, 238, 0.1)" : "var(--bg-elevated)",
                      border: selectedNodeId === n.id ? "1px solid var(--accent-cyan)" : "1px solid var(--border-subtle)",
                      color: "var(--text-primary)",
                      cursor: "pointer",
                    }}
                  >
                    <div className="mono" style={{ fontSize: 11, fontWeight: 600 }}>{n.label}</div>
                    <div className="mono" style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2 }}>
                      {n.failureTag ?? n.subtitle}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {selectedNode && (
            <NodeDetailPanel
              node={selectedNode}
              run={selectedRun}
              agent={agent}
              scorecards={scorecards}
              changes={changes}
              report={report}
              onClose={() => setSelectedNodeId(null)}
              onNavigateTab={(t) => setActiveTab(t as SectionTab)}
            />
          )}
        </div>

        <div className="forge-card" style={{ padding: 16, display: "flex", flexDirection: "column", gap: 10 }}>
          <div className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
            LIVE PIPELINE
          </div>
          {pipelineTimeline}
        </div>
      </div>

      {/* LIVE ACTIVITY */}
      <div className="forge-card" style={{ padding: 16 }}>
        <div className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600, marginBottom: 8 }}>
          LIVE ACTIVITY
        </div>
        <div className="mono" style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-secondary)", maxHeight: 160, overflowY: "auto" }}>
          {activityLog.map((item, i) => (
            <div key={i}>
              <span style={{ color: "var(--text-muted)", marginRight: 10 }}>{item.time}</span>
              <span>{item.text}</span>
            </div>
          ))}
        </div>
      </div>

      {/* QUALITY / FAILURE VISUALIZATION */}
      {scorecards.length > 0 && (
        <QualityCharts scorecards={scorecards} evalResults={evalResults} changes={changes} />
      )}

      {/* SECTION TABS */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {sectionTabs.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setActiveTab(t.key)}
            className={activeTab === t.key ? "forge-btn-primary" : "forge-btn-secondary"}
            style={{ padding: "7px 12px", fontSize: 12 }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Run Brief & Clarifications</h3>
          <div style={{ fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.6 }}>{selectedRun.brief}</div>
          {selectedRun.clarifications.length > 0 && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                CLARIFICATION EXCHANGES ({selectedRun.clarifications.length})
              </div>
              {selectedRun.clarifications.map((c) => (
                <div key={c.id} style={{ padding: 10, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", fontSize: 12 }}>
                  <div><strong>Q{c.question_order}:</strong> {c.question}</div>
                  <div style={{ color: "var(--accent-cyan)", marginTop: 4 }}>
                    <strong>A:</strong> {c.answer ?? "(Skipped / Unanswered)"}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "requirements" && (
        selectedRun.requirements ? (
          <RequirementsReviewPanel
            requirements={selectedRun.requirements}
            runningGroundability={false}
            onRunGroundability={() => undefined}
          />
        ) : (
          <div className="forge-card" style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>
            Structured requirements have not been generated for this run yet.
          </div>
        )
      )}

      {activeTab === "groundability" && (
        selectedRun.groundability_report ? (
          <GroundabilityPanel report={selectedRun.groundability_report} onEditBrief={() => undefined} />
        ) : (
          <div className="forge-card" style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>
            Groundability check has not been executed for this run yet.
          </div>
        )
      )}

      {activeTab === "agent" && (
        agent ? (
          <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>{agent.name} ({agent.version})</h3>
                <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>{agent.description}</p>
              </div>
              <Link to={`/agents/${agent.id}`} className="forge-btn-primary">
                Open Full Agent & Chat <ArrowRight size={13} />
              </Link>
            </div>
            <div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Tools: {agent.definition.tools.filter((t) => t.selected).map((t) => t.name).join(", ") || "None (RAG only)"}
            </div>
          </div>
        ) : (
          <div className="forge-card" style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>
            No agent generated yet for this run.
          </div>
        )
      )}

      {activeTab === "evaluations" && (
        scorecards.length > 0 ? (
          <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Evaluation Scorecards</h3>
              <Link to={`/evaluations/${selectedRun.id}`} className="forge-btn-primary" style={{ fontSize: 12 }}>
                <FlaskConical size={14} /> Open Evaluation Inspector <ArrowRight size={13} />
              </Link>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {scorecards.map((sc) => (
                <div key={sc.iteration_id} style={{ padding: 12, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}>
                  <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 600, fontSize: 13 }}>
                    <span>Iteration {sc.iteration_number} ({sc.agent_version})</span>
                    <span className="mono" style={{ color: "var(--accent-cyan)" }}>{Math.round(sc.overall_score * 100)}%</span>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 6 }}>
                    Passed: {sc.passed_count}/{sc.total_cases} · Failed: {sc.failed_count}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="forge-card" style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>
            No evaluation iterations executed yet.
          </div>
        )
      )}

      {activeTab === "optimization" && (
        changes.length > 0 ? (
          <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 10 }}>
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Targeted Optimization Changes</h3>
            {changes.map((c) => (
              <div key={c.id} style={{ padding: 12, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)", fontSize: 12 }}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <span className="forge-badge mono">Iter {c.iteration_number}</span>
                  <span className="forge-badge forge-badge-warning mono">{c.failure_category}</span>
                  <span className="mono" style={{ fontWeight: 600 }}>{c.target_component}.{c.parameter_or_section}</span>
                </div>
                <div style={{ color: "var(--text-secondary)", marginTop: 6 }}>{c.reason}</div>
                <div style={{ color: "var(--accent-cyan)", marginTop: 4 }}>Expected effect: {c.expected_effect}</div>
              </div>
            ))}
          </div>
        ) : (
          <div className="forge-card" style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>
            No optimization patches applied for this run.
          </div>
        )
      )}

      {activeTab === "report" && (
        report ? (
          <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>
                  Final Quality Report · {Math.round(report.overall_score * 100)}% ({report.final_version})
                </h3>
                <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>{report.honest_summary}</p>
              </div>
              <Link to={`/reports/${selectedRun.id}`} className="forge-btn-primary" style={{ fontSize: 12 }}>
                <FileBarChart2 size={14} /> Open Full Report & Export
              </Link>
            </div>
          </div>
        ) : (
          <div className="forge-card" style={{ padding: 24, color: "var(--text-muted)", fontSize: 13 }}>
            Quality report not yet generated for this run.
          </div>
        )
      )}

      {activeTab === "artifacts" && <ArtifactExplorer runId={selectedRun.id} />}
      </div>
    </div>
  );
};
