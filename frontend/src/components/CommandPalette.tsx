import React, { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Bot,
  Database,
  FileBarChart2,
  FlaskConical,
  History,
  PlusCircle,
  Search,
  Settings,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import type { AgentSummary, FactoryRunListItem } from "../types/api";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onClose }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [latestRun, setLatestRun] = useState<FactoryRunListItem | null>(null);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    Promise.allSettled([api.listAgents(), api.listFactoryRuns()]).then(([agRes, runRes]) => {
      if (agRes.status === "fulfilled") setAgents(agRes.value);
      if (runRes.status === "fulfilled" && runRes.value.length > 0) setLatestRun(runRes.value[0]);
    });
  }, [open]);

  const items = useMemo(() => {
    const base = [
      { id: "forge", label: "Forge new agent", sub: "Start a new factory run", to: "/forge", icon: PlusCircle },
      ...(latestRun
        ? [{ id: "latest-run", label: `Open latest run (${latestRun.agent_name ?? latestRun.run_code})`, sub: latestRun.run_code, to: `/forge/${latestRun.id}`, icon: Activity }]
        : []),
      { id: "evals", label: "Open Evaluations", sub: "Quality & issue inspector", to: "/evaluations", icon: FlaskConical },
      { id: "reports", label: "Open Reports", sub: "Final quality reports", to: "/reports", icon: FileBarChart2 },
      { id: "history", label: "Open History", sub: "Chronological run timeline", to: "/history", icon: History },
      { id: "rag", label: "Open RAG Inspector", sub: "Knowledge bases & retrieval", to: "/knowledge", icon: Database },
      { id: "run-insp", label: "Open Run Inspector", sub: "Technical pipeline & artifacts", to: "/factory-run", icon: Activity },
      { id: "settings", label: "Settings", sub: "Providers & visualization mode", to: "/settings", icon: Settings },
    ];

    const agentItems = agents.map((a) => ({
      id: `agent-${a.id}`,
      label: a.name,
      sub: `Agent · ${a.version}`,
      to: `/agents/${a.id}`,
      icon: Bot,
    }));

    const all = [...base, ...agentItems];
    const q = query.trim().toLowerCase();
    if (!q) return all.slice(0, 10);
    return all.filter(
      (it) => it.label.toLowerCase().includes(q) || it.sub.toLowerCase().includes(q)
    );
  }, [agents, latestRun, query]);

  const go = (to: string) => {
    navigate(to);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}
          onClick={onClose}
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 120,
            backgroundColor: "rgba(5, 10, 22, 0.55)",
            display: "flex",
            alignItems: "flex-start",
            justifyContent: "center",
            paddingTop: "12vh",
            paddingLeft: 16,
            paddingRight: 16,
          }}
        >
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            transition={{ duration: 0.18 }}
            onClick={(e) => e.stopPropagation()}
            className="forge-card"
            style={{
              width: "100%",
              maxWidth: 520,
              backgroundColor: "var(--bg-surface-solid)",
              borderColor: "var(--border-strong)",
              overflow: "hidden",
              boxShadow: "0 20px 50px rgba(0,0,0,0.4)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "12px 14px", borderBottom: "1px solid var(--border-subtle)" }}>
              <Search size={16} color="var(--text-muted)" />
              <input
                type="text"
                autoFocus
                placeholder="Search agents, runs, or jump to..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") onClose();
                  if (e.key === "Enter" && items.length > 0) go(items[0].to);
                }}
                style={{
                  flex: 1,
                  border: "none",
                  background: "transparent",
                  color: "var(--text-primary)",
                  fontSize: 14,
                  outline: "none",
                }}
              />
              <button
                type="button"
                aria-label="Close command palette"
                onClick={onClose}
                style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer" }}
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ maxHeight: 340, overflowY: "auto", padding: 8, display: "flex", flexDirection: "column", gap: 2 }}>
              {items.length === 0 ? (
                <div style={{ padding: 18, textAlign: "center", fontSize: 13, color: "var(--text-muted)" }}>
                  No matching commands or agents.
                </div>
              ) : (
                items.map((it) => {
                  const Icon = it.icon;
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => go(it.to)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "9px 12px",
                        borderRadius: "var(--radius-sm)",
                        border: "none",
                        background: "transparent",
                        color: "var(--text-primary)",
                        cursor: "pointer",
                        textAlign: "left",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <Icon size={15} color="var(--accent-cyan)" />
                        <span style={{ fontSize: 13, fontWeight: 500 }}>{it.label}</span>
                      </div>
                      <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {it.sub}
                      </span>
                    </button>
                  );
                })
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
