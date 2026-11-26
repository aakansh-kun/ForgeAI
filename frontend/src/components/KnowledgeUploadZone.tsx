import React, { useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import type { KnowledgeDocument, UploadResultItem } from "../types/api";

interface KnowledgeUploadZoneProps {
  documents: KnowledgeDocument[];
  uploading: boolean;
  indexing: boolean;
  uploadResults: UploadResultItem[];
  onFilesSelected: (files: File[]) => void;
  onIndex: () => void;
  onInspect: (docId: string) => void;
  onDelete: (docId: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const KnowledgeUploadZone: React.FC<KnowledgeUploadZoneProps> = ({
  documents,
  uploading,
  indexing,
  uploadResults,
  onFilesSelected,
  onIndex,
  onInspect,
  onDelete,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    const dropped = Array.from(e.dataTransfer.files);
    if (dropped.length > 0) {
      onFilesSelected(dropped);
    }
  };

  const statusBadge = (status: string) => {
    if (status === "ready") {
      return (
        <span className="forge-badge forge-badge-success">
          <CheckCircle2 size={11} /> Ready
        </span>
      );
    }
    if (status === "failed") {
      return (
        <span className="forge-badge forge-badge-danger">
          <AlertCircle size={11} /> Failed
        </span>
      );
    }
    return (
      <span className="forge-badge forge-badge-cyan">
        <Loader2 size={11} /> {status}
      </span>
    );
  };

  return (
    <div className="forge-card" style={{ padding: 18, display: "flex", flexDirection: "column", gap: 14, minHeight: 0, height: "100%", overflow: "hidden" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, flexShrink: 0 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 14, fontWeight: 600, letterSpacing: "0.04em" }}>
            KNOWLEDGE SOURCES
          </h3>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
            Upload arbitrary documents, then index locally with sentence-transformers + FAISS.
          </p>
        </div>
        <button
          type="button"
          className="forge-btn-primary"
          onClick={onIndex}
          disabled={indexing || documents.length === 0}
          style={{ opacity: indexing || documents.length === 0 ? 0.55 : 1 }}
        >
          <RefreshCw size={14} />
          {indexing ? "Indexing..." : "Process & Build Index"}
        </button>
      </div>

      {/* Dropzone */}
      <div
        role="button"
        tabIndex={0}
        aria-label="Drop knowledge files here or browse files"
        onClick={() => inputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") inputRef.current?.click();
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        style={{
          border: `1.5px dashed ${dragging ? "var(--accent-cyan)" : "rgba(148, 163, 184, 0.25)"}`,
          borderRadius: "var(--radius-md)",
          backgroundColor: dragging ? "rgba(34, 211, 238, 0.06)" : "var(--bg-elevated)",
          padding: "18px 16px",
          textAlign: "center",
          cursor: "pointer",
          transition: "all 0.15s ease",
          flexShrink: 0,
        }}
      >
        <input
          ref={inputRef}
          type="file"
          multiple
          accept=".pdf,.txt,.md,.csv"
          style={{ display: "none" }}
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length > 0) onFilesSelected(files);
            e.target.value = "";
          }}
        />
        <UploadCloud size={26} color="var(--accent-cyan)" style={{ marginBottom: 8 }} />
        <div style={{ fontSize: 14, fontWeight: 500, color: "var(--text-primary)" }}>
          {uploading ? "Uploading files..." : "Drop knowledge files here"}
        </div>
        <div className="mono" style={{ marginTop: 4, fontSize: 11, color: "var(--text-muted)" }}>
          PDF · TXT · MD · CSV
        </div>
        <div style={{ marginTop: 12 }}>
          <span className="forge-btn-secondary" style={{ pointerEvents: "none" }}>
            Browse Files
          </span>
        </div>
      </div>

      {/* Per-file validation feedback */}
      {uploadResults.some((r) => !r.accepted) && (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {uploadResults
            .filter((r) => !r.accepted)
            .map((r, idx) => (
              <div
                key={`${r.filename}-${idx}`}
                style={{
                  padding: "8px 12px",
                  borderRadius: "var(--radius-sm)",
                  backgroundColor: "rgba(239, 68, 68, 0.08)",
                  border: "1px solid rgba(239, 68, 68, 0.28)",
                  color: "#fca5a5",
                  fontSize: 12,
                  display: "flex",
                  alignItems: "center",
                  gap: 8,
                }}
              >
                <AlertCircle size={14} />
                <span>
                  <strong>{r.filename}:</strong> {r.error}
                </span>
              </div>
            ))}
        </div>
      )}

      {/* Document List (internally scrollable) */}
      {documents.length > 0 && (
        <div className="forge-scroll-region" style={{ display: "flex", flexDirection: "column", gap: 8, paddingRight: 4 }}>
          {documents.map((doc) => (
            <div
              key={doc.id}
              style={{
                padding: "12px 14px",
                borderRadius: "var(--radius-sm)",
                backgroundColor: "var(--bg-elevated)",
                border: "1px solid var(--border-subtle)",
                display: "flex",
                flexWrap: "wrap",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                <FileText size={16} color="var(--accent-cyan)" />
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: 13,
                      fontWeight: 500,
                      color: "var(--text-primary)",
                      wordBreak: "break-word",
                    }}
                  >
                    {doc.original_filename}
                  </div>
                  <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                    {doc.file_type.toUpperCase()} · {formatBytes(doc.size_bytes)}
                    {doc.page_count ? ` · ${doc.page_count} pages` : ""}
                    {doc.chunk_count > 0 ? ` · ${doc.chunk_count} chunks` : ""}
                  </div>
                  {doc.processing_error && (
                    <div style={{ marginTop: 4, fontSize: 11, color: "#f87171" }}>
                      {doc.processing_error}
                    </div>
                  )}
                </div>
              </div>

              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                {statusBadge(doc.processing_status)}
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: "5px 10px", fontSize: 12 }}
                  onClick={() => onInspect(doc.id)}
                  title="Inspect Document & Chunks"
                >
                  <Eye size={13} /> Inspect
                </button>
                <button
                  type="button"
                  className="forge-btn-secondary"
                  style={{ padding: "5px 8px", color: "#f87171" }}
                  onClick={() => onDelete(doc.id)}
                  title="Delete Document"
                  aria-label={`Delete ${doc.original_filename}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
