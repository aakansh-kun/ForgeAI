import React, { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, CheckCircle2, FileBarChart2, FlaskConical, GitCommitHorizontal, XCircle } from "lucide-react";
import { api } from "../lib/api";
import type { AgentDetail, OptimizationChangeItem, Scorecard } from "../types/api";
import { AgentChatView } from "../components/AgentChatView";

type TabKey = "overview" | "configuration" | "knowledge" | "tools" | "evaluations" | "optimization" | "chat";

export const AgentDetailPage: React.FC = () => {
  const { agentId } = useParams<{ agentId: string }>();
  const [agent, setAgent] = useState<AgentDetail | null>(null);
  const [scorecards, setScorecards] = useState<Scorecard[]>([]);
  const [optChanges, setOptChanges] = useState<OptimizationChangeItem[]>([]);
  const [compareLeft, setCompareLeft] = useState<string>("");
  const [compareRight, setCompareRight] = useState<string>("");
  const [tab, setTab] = useState<TabKey>("chat");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!agentId) return;
    api
      .getAgentDetail(agentId)
      .then(async (detail) => {
        setAgent(detail);
        if (detail.versions && detail.versions.length > 0) {
          setCompareLeft(detail.versions[0].version);
          setCompareRight(detail.versions[detail.versions.length - 1].version);
        }
        const [scRes, chRes] = await Promise.allSettled([
          api.getScorecards(detail.factory_run_id),
          api.getOptimizationChanges(detail.factory_run_id),
        ]);
        if (scRes.status === "fulfilled") setScorecards(scRes.value);
        if (chRes.status === "fulfilled") setOptChanges(chRes.value);
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load agent"));
  }, [agentId]);

  if (error) {
    return (
      <div className="forge-card" style={{ padding: 16, color: "#fca5a5" }}>
        {error}
      </div>
    );
  }

  if (!agent) {
    return (
      <div className="forge-card" style={{ padding: 20, color: "var(--text-secondary)" }}>
        Loading agent definition...
      </div>
    );
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: "chat", label: "Chat" },
    { key: "overview", label: "Overview" },
    { key: "evaluations", label: "Evaluations" },
    { key: "knowledge", label: "Knowledge" },
    { key: "tools", label: "Tools" },
    { key: "configuration", label: "Configuration" },
    { key: "optimization", label: "Optimization" },
  ];

  const def = agent.definition;

  return (
    <div
      className="forge-workspace"
      style={{
        maxWidth: 1080,
        width: "100%",
        margin: "0 auto",
        gap: 14,
      }}
    >
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexShrink: 0 }}>
        <div>
          <Link to="/agents" style={{ fontSize: 12.5, color: "var(--text-muted)", display: "inline-flex", alignItems: "center", gap: 5 }}>
            <ArrowLeft size={13} /> Agents
          </Link>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, fontSize: 21, fontWeight: 600, letterSpacing: "-0.015em" }}>{agent.name}</h1>
            <span className="forge-badge mono">{agent.version}</span>
            <span className="forge-badge forge-badge-success">
              {agent.status === "ready" ? "Verified" : agent.status}
            </span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexWrap: "nowrap",
            gap: 5,
            overflowX: "auto",
            maxWidth: "100%",
            paddingBottom: 2,
          }}
        >
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={tab === t.key ? "forge-btn-primary" : "forge-btn-secondary"}
              style={{ padding: "5px 11px", minHeight: 30, fontSize: 12, whiteSpace: "nowrap", flexShrink: 0 }}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === "overview" && (
        <div className="forge-card forge-scroll-region" style={{ padding: 20, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 16, alignContent: "start" }}>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>DESCRIPTION</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>{agent.description}</div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>AUDIENCE & TONE</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              {def.behavior.audience} · {def.behavior.tone}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>FACTORY RUN</div>
            <div className="mono" style={{ fontSize: 13, marginTop: 4 }}>
              <Link to={`/forge/${agent.factory_run_id}`} style={{ color: "var(--accent-cyan)" }}>
                {agent.run_code ?? agent.factory_run_id}
              </Link>
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>KNOWLEDGE BASE</div>
            <div style={{ fontSize: 13, marginTop: 4 }}>
              {agent.knowledge_base_name ?? "N/A"} ({agent.document_count} docs, {agent.chunk_count} chunks)
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>CREATED</div>
            <div className="mono" style={{ fontSize: 12, marginTop: 4 }}>
              {new Date(agent.created_at).toLocaleString()}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, color: "var(--text-muted)" }}>QUALITY SCORE</div>
            <div className="mono" style={{ fontSize: 15, fontWeight: 600, marginTop: 4, color: "var(--accent-cyan)" }}>
              {agent.quality_score !== null && agent.quality_score !== undefined
                ? `${Math.round((agent.quality_score <= 1 ? agent.quality_score * 100 : agent.quality_score))}%`
                : "Not evaluated yet"}
            </div>
          </div>
        </div>
      )}

      {tab === "configuration" && (
        <div className="forge-scroll-region" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 16, alignItems: "start", paddingRight: 4 }}>
          <div className="forge-card" style={{ padding: 20 }}>
            <div style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600, marginBottom: 8 }}>
              GENERATED SYSTEM PROMPT
            </div>
            <pre
              style={{
                margin: 0,
                maxHeight: "calc(100dvh - 280px)",
                overflowY: "auto",
                whiteSpace: "pre-wrap",
                wordBreak: "break-word",
                fontFamily: "var(--font-mono)",
                fontSize: 12,
                lineHeight: 1.6,
                color: "var(--text-primary)",
                backgroundColor: "var(--bg-elevated)",
                padding: 14,
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-subtle)",
              }}
            >
              {def.behavior.system_prompt}
            </pre>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 16,
            }}
          >
            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
                SCOPE & REFUSAL BOUNDARIES
              </div>
              <div style={{ fontSize: 12, color: "var(--status-success)", marginBottom: 6 }}>Must Answer:</div>
              <ul style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: 12, color: "var(--text-secondary)" }}>
                {def.scope.must_answer_topics.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
              <div style={{ fontSize: 12, color: "#f87171", marginBottom: 6 }}>Must Refuse / Unsupported:</div>
              <ul style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: "var(--text-secondary)" }}>
                {def.scope.must_refuse_topics.map((t, i) => (
                  <li key={i}>{t}</li>
                ))}
              </ul>
            </div>

            <div className="forge-card" style={{ padding: 18 }}>
              <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 8 }}>
                RETRIEVAL & OUTPUT CONTRACT
              </div>
              <div className="mono" style={{ fontSize: 12, color: "var(--text-secondary)", display: "flex", flexDirection: "column", gap: 6 }}>
                <div>top_k: {def.retrieval.top_k}</div>
                <div>similarity_threshold: {def.retrieval.similarity_threshold}</div>
                <div>chunk_size: {def.retrieval.chunk_size} / overlap: {def.retrieval.chunk_overlap}</div>
                <div>format: {def.output_contract.format}</div>
                <div>citations: {def.output_contract.citation_format}</div>
                <div>model: {def.model.preferred_provider} ({def.model.preferred_model})</div>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === "knowledge" && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10 }}>
            <div>
              <div style={{ fontSize: 15, fontWeight: 600 }}>{agent.knowledge_base_name ?? "Knowledge Base"}</div>
              <div className="mono" style={{ fontSize: 12, color: "var(--text-muted)" }}>
                Embedding: {agent.embedding_model ?? "N/A"} · {agent.chunk_count} chunks
              </div>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {agent.documents.map((d) => (
              <div
                key={d.id}
                style={{
                  padding: "10px 14px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  fontSize: 13,
                }}
              >
                <span>{d.filename}</span>
                <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {d.file_type.toUpperCase()} · {d.chunk_count} chunks · {d.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === "tools" && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
            Tool Registry selection decisions (unselected tools are strictly blocked at runtime):
          </div>
          {def.tools.map((t) => (
            <div
              key={t.tool_id}
              style={{
                padding: 14,
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexDirection: "column",
                gap: 6,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <span style={{ fontSize: 14, fontWeight: 600 }}>{t.name}</span>
                {t.selected ? (
                  <span className="forge-badge forge-badge-success">
                    <CheckCircle2 size={12} /> SELECTED
                  </span>
                ) : (
                  <span className="forge-badge">
                    <XCircle size={12} /> NOT SELECTED
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{t.reason}</div>
            </div>
          ))}
        </div>
      )}

      {tab === "evaluations" && (
        <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <div>
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Evaluation Scorecards</h3>
              <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
                Real hybrid deterministic + semantic judge results across versions.
              </p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <Link to={`/evaluations/${agent.factory_run_id}`} className="forge-btn-primary" style={{ fontSize: 12 }}>
                <FlaskConical size={14} /> Open Case Inspector <ArrowRight size={13} />
              </Link>
              <Link to={`/reports/${agent.factory_run_id}`} className="forge-btn-secondary" style={{ fontSize: 12 }}>
                <FileBarChart2 size={14} /> Quality Report
              </Link>
            </div>
          </div>

          {scorecards.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--text-muted)", padding: "12px 0" }}>
              No evaluation runs have been executed for this agent yet. Open{" "}
              <Link to={`/forge/${agent.factory_run_id}`} style={{ color: "var(--accent-cyan)" }}>
                Forge Run {agent.run_code ?? agent.factory_run_id}
              </Link>{" "}
              to run the evaluation pipeline.
            </div>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
              {scorecards.map((sc) => (
                <div
                  key={sc.iteration_id}
                  style={{
                    padding: 14,
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "var(--bg-elevated)",
                    border: "1px solid var(--border-subtle)",
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <span style={{ fontWeight: 600, fontSize: 13 }}>
                      Iteration {sc.iteration_number} ({sc.agent_version})
                    </span>
                    <span className="mono" style={{ color: "var(--accent-cyan)", fontWeight: 600 }}>
                      {Math.round(sc.overall_score * 100)}%
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)", marginTop: 8, display: "flex", flexDirection: "column", gap: 3 }}>
                    <div>Passed: {sc.passed_count}/{sc.total_cases} · Failed: {sc.failed_count}</div>
                    <div>Correctness: {Math.round(sc.correctness_score * 100)}%</div>
                    <div>Grounding: {Math.round(sc.grounding_score * 100)}%</div>
                    <div>Retrieval: {Math.round(sc.retrieval_quality_score * 100)}%</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "optimization" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Version History Timeline */}
          <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 600 }}>Version History Explorer</h3>
            {(agent.versions ?? []).length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text-muted)" }}>Only initial version {agent.version} exists.</div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {(agent.versions ?? []).map((v) => {
                  const sc = scorecards.find((s) => s.agent_version === v.version);
                  const relChanges = optChanges.filter((c) => {
                    const vNum = parseInt(v.version.replace(/\D/g, ""), 10);
                    return c.iteration_number === vNum;
                  });
                  return (
                    <div
                      key={v.version}
                      style={{
                        padding: 14,
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-subtle)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <GitCommitHorizontal size={15} color="var(--accent-cyan)" />
                          <span className="mono" style={{ fontWeight: 600, fontSize: 14 }}>{v.version}</span>
                          {v.version === agent.version && (
                            <span className="forge-badge forge-badge-success">active</span>
                          )}
                        </div>
                        <div className="mono" style={{ fontSize: 12, color: "var(--accent-cyan)" }}>
                          {sc ? `${Math.round(sc.overall_score * 100)}%` : ""}
                        </div>
                      </div>
                      <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{v.change_summary}</div>
                      <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        top_k={v.definition.retrieval.top_k} · threshold={v.definition.retrieval.similarity_threshold} · prompt={v.definition.behavior.system_prompt.length} chars
                      </div>
                      {relChanges.map((rc) => (
                        <div key={rc.id} className="mono" style={{ fontSize: 11, color: "var(--accent-teal)", marginTop: 2 }}>
                          Patch: {rc.target_component}.{rc.parameter_or_section} — {rc.reason}
                        </div>
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Version Comparison */}
          {(agent.versions ?? []).length >= 2 && (
            <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
              <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Compare Versions</h3>
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <select
                    aria-label="Left version"
                    className="forge-select"
                    value={compareLeft}
                    onChange={(e) => setCompareLeft(e.target.value)}
                    style={{ fontSize: 12, padding: "4px 8px" }}
                  >
                    {(agent.versions ?? []).map((v) => (
                      <option key={v.version} value={v.version}>{v.version}</option>
                    ))}
                  </select>
                  <span style={{ fontSize: 12, color: "var(--text-muted)" }}>vs</span>
                  <select
                    aria-label="Right version"
                    className="forge-select"
                    value={compareRight}
                    onChange={(e) => setCompareRight(e.target.value)}
                    style={{ fontSize: 12, padding: "4px 8px" }}
                  >
                    {(agent.versions ?? []).map((v) => (
                      <option key={v.version} value={v.version}>{v.version}</option>
                    ))}
                  </select>
                </div>
              </div>
              {(() => {
                const left = (agent.versions ?? []).find((v) => v.version === compareLeft);
                const right = (agent.versions ?? []).find((v) => v.version === compareRight);
                if (!left || !right) return null;
                return (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 12 }}>
                    {[left, right].map((ver) => (
                      <div
                        key={ver.version}
                        style={{
                          padding: 12,
                          borderRadius: "var(--radius-sm)",
                          backgroundColor: "var(--bg-elevated)",
                          border: "1px solid var(--border-subtle)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                        }}
                      >
                        <div className="mono" style={{ fontWeight: 600, color: "var(--accent-cyan)" }}>{ver.version}</div>
                        <div className="mono" style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                          top_k: {ver.definition.retrieval.top_k} · threshold: {ver.definition.retrieval.similarity_threshold}
                        </div>
                        <pre
                          style={{
                            margin: 0,
                            maxHeight: 200,
                            overflow: "auto",
                            whiteSpace: "pre-wrap",
                            wordBreak: "break-word",
                            fontFamily: "var(--font-mono)",
                            fontSize: 11,
                            color: "var(--text-secondary)",
                          }}
                        >
                          {ver.definition.behavior.system_prompt}
                        </pre>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </div>
          )}
        </div>
      )}

      {tab === "chat" && <AgentChatView agentId={agent.id} agentName={agent.name} />}
    </div>
  );
};
