import React, { useEffect, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Eye, FileCode2, XCircle } from "lucide-react";
import { api } from "../lib/api";
import type { RunArtifactsResponse } from "../types/api";

interface ArtifactExplorerProps {
  runId: string;
}

export const ArtifactExplorer: React.FC<ArtifactExplorerProps> = ({ runId }) => {
  const [data, setData] = useState<RunArtifactsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedPath, setSelectedPath] = useState<string | null>(null);
  const [previewContent, setPreviewContent] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    setLoading(true);
    setError(null);
    setSelectedPath(null);
    setPreviewContent(null);
    api
      .listRunArtifacts(runId)
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load artifacts"))
      .finally(() => setLoading(false));
  }, [runId]);

  const handleInspect = async (relPath: string) => {
    setSelectedPath(relPath);
    setLoadingPreview(true);
    try {
      const content = await api.getArtifactContent(runId, relPath);
      setPreviewContent(content);
    } catch (err) {
      setPreviewContent(`Artifact unavailable: ${err instanceof Error ? err.message : "Failed to read"}`);
    } finally {
      setLoadingPreview(false);
    }
  };

  if (loading) {
    return (
      <div className="forge-card" style={{ padding: 20, fontSize: 13, color: "var(--text-secondary)" }}>
        Inspecting persisted run artifacts...
      </div>
    );
  }

  if (error) {
    return (
      <div className="forge-card" style={{ padding: 16, color: "#fca5a5", fontSize: 13 }}>
        {error}
      </div>
    );
  }

  if (!data) return null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Integrity Banner */}
      <div
        className="forge-card"
        style={{
          padding: 14,
          display: "flex",
          alignItems: "center",
          gap: 10,
          borderColor: data.integrity_ok ? "rgba(16, 185, 129, 0.3)" : "rgba(245, 158, 11, 0.35)",
        }}
      >
        {data.integrity_ok ? (
          <CheckCircle2 size={16} color="var(--status-success)" />
        ) : (
          <AlertTriangle size={16} color="var(--status-warning)" />
        )}
        <div style={{ fontSize: 13 }}>
          {data.integrity_ok
            ? `Artifact integrity verified for ${data.run_code} (${data.artifacts.length} files).`
            : data.integrity_warnings.join(" ")}
        </div>
      </div>

      {data.artifacts.length === 0 ? (
        <div className="forge-card" style={{ padding: 24, textAlign: "center", color: "var(--text-muted)", fontSize: 13 }}>
          No persisted artifacts recorded for this run yet.
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
          <div className="forge-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600 }}>
              PERSISTED FILES ({data.run_code})
            </div>
            {data.artifacts.map((art) => (
              <div
                key={art.relative_path}
                style={{
                  padding: "9px 10px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor:
                    selectedPath === art.relative_path ? "rgba(34, 211, 238, 0.08)" : "var(--bg-elevated)",
                  border:
                    selectedPath === art.relative_path
                      ? "1px solid rgba(34, 211, 238, 0.3)"
                      : "1px solid var(--border-subtle)",
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div className="mono" style={{ fontSize: 12, display: "flex", alignItems: "center", gap: 6 }}>
                    <FileCode2 size={13} color={art.available ? "var(--accent-cyan)" : "var(--status-danger)"} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {art.relative_path}
                    </span>
                  </div>
                  <div className="mono" style={{ fontSize: 10, color: "var(--text-muted)", marginTop: 2 }}>
                    {art.available ? `${(art.size_bytes / 1024).toFixed(1)} KB` : "Artifact unavailable"}
                  </div>
                </div>
                {art.available ? (
                  <div style={{ display: "flex", gap: 4 }}>
                    <button
                      type="button"
                      className="forge-btn-secondary"
                      style={{ padding: "4px 8px", fontSize: 11 }}
                      onClick={() => handleInspect(art.relative_path)}
                      aria-label={`View ${art.relative_path}`}
                    >
                      <Eye size={12} /> View
                    </button>
                    <a
                      href={`/api/factory-runs/${runId}/artifacts/content?path=${encodeURIComponent(art.relative_path)}`}
                      download={art.name}
                      className="forge-btn-secondary"
                      style={{ padding: "4px 8px", fontSize: 11 }}
                      aria-label={`Download ${art.relative_path}`}
                    >
                      <Download size={12} />
                    </a>
                  </div>
                ) : (
                  <span className="forge-badge forge-badge-danger mono" style={{ fontSize: 10 }}>
                    <XCircle size={11} /> Missing
                  </span>
                )}
              </div>
            ))}
          </div>

          <div className="forge-card" style={{ padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="mono" style={{ fontSize: 11, color: "var(--accent-cyan)", fontWeight: 600 }}>
              {selectedPath ? `PREVIEW: ${selectedPath}` : "SELECT AN ARTIFACT TO INSPECT"}
            </div>
            {loadingPreview ? (
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>Loading artifact content...</div>
            ) : previewContent !== null ? (
              <pre
                style={{
                  margin: 0,
                  maxHeight: 420,
                  overflow: "auto",
                  padding: 12,
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  fontFamily: "var(--font-mono)",
                  fontSize: 11,
                  lineHeight: 1.55,
                  color: "var(--text-primary)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {previewContent}
              </pre>
            ) : (
              <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "24px 0" }}>
                Click View on any persisted artifact file to inspect its contents safely.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
