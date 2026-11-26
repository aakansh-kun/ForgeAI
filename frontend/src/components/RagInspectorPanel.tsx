import React, { useState } from "react";
import { ArrowDown, Search } from "lucide-react";
import { api } from "../lib/api";
import type { KnowledgeBase, RetrieveResponse } from "../types/api";

interface RagInspectorPanelProps {
  knowledgeBases: KnowledgeBase[];
  selectedKbId: string;
  onSelectKb: (kbId: string) => void;
}

export const RagInspectorPanel: React.FC<RagInspectorPanelProps> = ({
  knowledgeBases,
  selectedKbId,
  onSelectKb,
}) => {
  const [query, setQuery] = useState("");
  const [topK, setTopK] = useState(5);
  const [threshold, setThreshold] = useState<string>("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<RetrieveResponse | null>(null);
  const [expandedChunkId, setExpandedChunkId] = useState<string | null>(null);

  const handleSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId || !query.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const parsedThresh = threshold.trim() === "" ? null : Number(threshold);
      const res = await api.retrieve(selectedKbId, {
        query: query.trim(),
        top_k: topK,
        similarity_threshold: parsedThresh !== null && !Number.isNaN(parsedThresh) ? parsedThresh : null,
      });
      setResult(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Retrieval failed");
      setResult(null);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, minHeight: 0, height: "100%", overflow: "hidden" }}>
      <div style={{ flexShrink: 0 }}>
        <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, letterSpacing: "0.04em" }}>
          RAG INSPECTOR
        </h3>
        <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
          Query the persisted FAISS vector index and inspect ranked source chunks.
        </p>
      </div>

      <form onSubmit={handleSearch} style={{ display: "flex", flexDirection: "column", gap: 10, flexShrink: 0 }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
            Knowledge Base
            <select
              value={selectedKbId}
              onChange={(e) => onSelectKb(e.target.value)}
              style={{
                padding: "8px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                fontSize: 13,
              }}
            >
              {knowledgeBases.map((kb) => (
                <option key={kb.id} value={kb.id}>
                  {kb.name} ({kb.index_status})
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
            Top K
            <input
              type="number"
              min={1}
              max={50}
              value={topK}
              onChange={(e) => setTopK(Math.max(1, Math.min(50, Number(e.target.value) || 5)))}
              style={{
                padding: "8px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                fontSize: 13,
              }}
            />
          </label>

          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
            Min Score (optional)
            <input
              type="number"
              step="0.05"
              min={-1}
              max={1}
              placeholder="e.g. 0.25"
              value={threshold}
              onChange={(e) => setThreshold(e.target.value)}
              style={{
                padding: "8px 10px",
                borderRadius: "var(--radius-sm)",
                border: "1px solid var(--border-subtle)",
                backgroundColor: "var(--bg-elevated)",
                color: "var(--text-primary)",
                fontSize: 13,
              }}
            />
          </label>
        </div>

        <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
          Query
          <textarea
            rows={2}
            placeholder="Enter any question to test semantic retrieval..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            style={{
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
              fontSize: 13,
              resize: "vertical",
            }}
          />
        </label>

        <div>
          <button
            type="submit"
            className="forge-btn-primary"
            disabled={loading || !selectedKbId || !query.trim()}
          >
            <Search size={14} />
            {loading ? "Searching FAISS..." : "RUN RETRIEVAL"}
          </button>
        </div>
      </form>

      {error && (
        <div
          style={{
            padding: 12,
            borderRadius: "var(--radius-sm)",
            backgroundColor: "rgba(239, 68, 68, 0.08)",
            border: "1px solid rgba(239, 68, 68, 0.28)",
            color: "#fca5a5",
            fontSize: 12,
          }}
        >
          {error}
        </div>
      )}

      {result && (
        <div className="forge-scroll-region" style={{ display: "flex", flexDirection: "column", gap: 14, paddingRight: 4 }}>
          {/* Restrained Retrieval Flow Visualization */}
          <div
            className="mono"
            style={{
              padding: 14,
              borderRadius: "var(--radius-sm)",
              backgroundColor: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              fontSize: 12,
              display: "flex",
              flexDirection: "column",
              alignItems: "flex-start",
              gap: 6,
            }}
          >
            <div style={{ color: "var(--text-secondary)" }}>
              QUERY: <span style={{ color: "var(--text-primary)" }}>{result.query}</span>
            </div>
            <ArrowDown size={13} color="var(--accent-cyan)" />
            <div style={{ color: "var(--accent-cyan)" }}>
              VECTOR SEARCH (FAISS · top_k={result.top_k} · {result.total_hits} hits)
            </div>
            {result.hits.length > 0 && (
              <>
                <ArrowDown size={13} color="var(--accent-cyan)" />
                <div style={{ display: "flex", flexDirection: "column", gap: 3, width: "100%" }}>
                  {result.hits.map((h) => (
                    <div key={h.chunk_id} style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
                      <span>
                        #{h.rank} {h.filename}
                        {h.page_number !== null ? ` (p.${h.page_number})` : ""}
                        {h.row_number !== null ? ` (row ${h.row_number})` : ""}
                      </span>
                      <span style={{ color: "var(--accent-teal)" }}>{h.score.toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {/* Ranked Chunk Cards */}
          {result.hits.length === 0 ? (
            <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
              No chunks matched above the configured similarity threshold.
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {result.hits.map((hit) => {
                const isExpanded = expandedChunkId === hit.chunk_id;
                const preview =
                  hit.text.length > 220 && !isExpanded ? `${hit.text.slice(0, 220)}...` : hit.text;
                return (
                  <div
                    key={hit.chunk_id}
                    style={{
                      padding: 14,
                      borderRadius: "var(--radius-sm)",
                      backgroundColor: "var(--bg-elevated)",
                      border: "1px solid var(--border-subtle)",
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        justifyContent: "space-between",
                        alignItems: "center",
                        gap: 8,
                        marginBottom: 8,
                      }}
                    >
                      <div className="mono" style={{ fontSize: 12, fontWeight: 600, color: "var(--text-primary)" }}>
                        #{hit.rank} {hit.filename}
                        {hit.page_number !== null && (
                          <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>
                            {" "}· Page {hit.page_number}
                          </span>
                        )}
                        {hit.section_title && (
                          <span style={{ color: "var(--text-secondary)", fontWeight: 400 }}>
                            {" "}· {hit.section_title}
                          </span>
                        )}
                      </div>
                      <span className="forge-badge forge-badge-cyan mono">
                        Score: {hit.score.toFixed(2)}
                      </span>
                    </div>

                    <p style={{ margin: 0, fontSize: 13, color: "var(--text-secondary)", lineHeight: 1.55, whiteSpace: "pre-wrap" }}>
                      {preview}
                    </p>

                    {hit.text.length > 220 && (
                      <button
                        type="button"
                        className="forge-btn-secondary"
                        style={{ marginTop: 10, padding: "4px 10px", fontSize: 11 }}
                        onClick={() => setExpandedChunkId(isExpanded ? null : hit.chunk_id)}
                      >
                        {isExpanded ? "Collapse Chunk" : "View Chunk"}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
