import React from "react";
import { X } from "lucide-react";
import type { DocumentDetail } from "../types/api";

interface DocumentInspectorModalProps {
  detail: DocumentDetail | null;
  loading: boolean;
  onClose: () => void;
}

export const DocumentInspectorModal: React.FC<DocumentInspectorModalProps> = ({
  detail,
  loading,
  onClose,
}) => {
  if (!detail && !loading) return null;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 60,
        backgroundColor: "rgba(5, 9, 17, 0.78)",
        backdropFilter: "blur(4px)",
        display: "flex",
        justifyContent: "flex-end",
      }}
      onClick={onClose}
    >
      <div
        className="forge-card"
        style={{
          width: "100%",
          maxWidth: 640,
          height: "100%",
          borderRadius: 0,
          borderLeft: "1px solid var(--border-strong)",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          style={{
            padding: "16px 20px",
            borderBottom: "1px solid var(--border-subtle)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ fontSize: 12, color: "var(--accent-cyan)", fontWeight: 600 }}>
              DOCUMENT INSPECTOR
            </div>
            <div style={{ fontSize: 15, fontWeight: 600, marginTop: 2 }}>
              {detail?.document.original_filename ?? "Loading..."}
            </div>
          </div>
          <button
            type="button"
            aria-label="Close document inspector"
            onClick={onClose}
            style={{
              background: "var(--bg-elevated)",
              border: "1px solid var(--border-subtle)",
              borderRadius: "var(--radius-sm)",
              color: "var(--text-primary)",
              padding: 6,
              cursor: "pointer",
            }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 16 }}>
          {loading && <div style={{ color: "var(--text-secondary)" }}>Loading document chunks...</div>}

          {detail && (
            <>
              <div
                className="mono"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
                  gap: 10,
                  padding: 14,
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "var(--bg-elevated)",
                  border: "1px solid var(--border-subtle)",
                  fontSize: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 10, color: "var(--text-muted)" }}>TYPE</div>
                  <div>{detail.document.file_type.toUpperCase()}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "var(--text-muted)" }}>STATUS</div>
                  <div>{detail.document.processing_status}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "var(--text-muted)" }}>PAGES</div>
                  <div>{detail.document.page_count ?? "N/A"}</div>
                </div>
                <div>
                  <div style={{ fontSize: 10, color: "var(--text-muted)" }}>CHUNKS</div>
                  <div>{detail.document.chunk_count}</div>
                </div>
              </div>

              {detail.document.processing_error && (
                <div
                  style={{
                    padding: 12,
                    borderRadius: "var(--radius-sm)",
                    backgroundColor: "rgba(239, 68, 68, 0.1)",
                    border: "1px solid rgba(239, 68, 68, 0.3)",
                    color: "#fca5a5",
                    fontSize: 12,
                  }}
                >
                  {detail.document.processing_error}
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                {detail.chunks.length === 0 ? (
                  <div style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    No chunks generated yet. Click "Process & Build Index" to parse and chunk this document.
                  </div>
                ) : (
                  detail.chunks.map((chunk) => (
                    <div
                      key={chunk.id}
                      style={{
                        padding: 14,
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-elevated)",
                        border: "1px solid var(--border-subtle)",
                      }}
                    >
                      <div
                        className="mono"
                        style={{
                          fontSize: 11,
                          color: "var(--accent-cyan)",
                          display: "flex",
                          flexWrap: "wrap",
                          gap: 10,
                          marginBottom: 8,
                        }}
                      >
                        <span>CHUNK #{chunk.chunk_index + 1}</span>
                        <span>Source: {chunk.filename}</span>
                        {chunk.page_number !== null && <span>Page: {chunk.page_number}</span>}
                        {chunk.section_title && <span>Section: {chunk.section_title}</span>}
                        {chunk.row_number !== null && <span>Row: {chunk.row_number}</span>}
                        <span style={{ color: "var(--text-muted)" }}>~{chunk.token_estimate} tok</span>
                      </div>
                      <pre
                        style={{
                          margin: 0,
                          whiteSpace: "pre-wrap",
                          wordBreak: "break-word",
                          fontFamily: "var(--font-sans)",
                          fontSize: 13,
                          lineHeight: 1.55,
                          color: "var(--text-primary)",
                        }}
                      >
                        {chunk.text}
                      </pre>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
