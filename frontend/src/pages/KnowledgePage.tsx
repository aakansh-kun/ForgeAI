import React, { useCallback, useEffect, useState } from "react";
import { Database, Plus, Trash2 } from "lucide-react";
import { api } from "../lib/api";
import type {
  DocumentDetail,
  KnowledgeBase,
  KnowledgeDocument,
  UploadResultItem,
} from "../types/api";
import { KnowledgeUploadZone } from "../components/KnowledgeUploadZone";
import { DocumentInspectorModal } from "../components/DocumentInspectorModal";
import { RagInspectorPanel } from "../components/RagInspectorPanel";
import { EmptyState } from "../components/EmptyState";

export const KnowledgePage: React.FC = () => {
  const [kbs, setKbs] = useState<KnowledgeBase[]>([]);
  const [selectedKbId, setSelectedKbId] = useState<string>("");
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([]);
  const [newKbName, setNewKbName] = useState("");
  const [newKbDesc, setNewKbDesc] = useState("");
  const [creating, setCreating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [indexing, setIndexing] = useState(false);
  const [uploadResults, setUploadResults] = useState<UploadResultItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const [inspectingDetail, setInspectingDetail] = useState<DocumentDetail | null>(null);
  const [inspectLoading, setInspectLoading] = useState(false);

  const loadKbs = useCallback(async (preferId?: string) => {
    try {
      const list = await api.listKnowledgeBases();
      setKbs(list);
      if (preferId && list.some((k) => k.id === preferId)) {
        setSelectedKbId(preferId);
      } else if (list.length > 0) {
        setSelectedKbId((prev) => (prev && list.some((k) => k.id === prev) ? prev : list[0].id));
      } else {
        setSelectedKbId("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load knowledge bases");
    }
  }, []);

  const loadDocs = useCallback(async (kbId: string) => {
    if (!kbId) {
      setDocuments([]);
      return;
    }
    try {
      const docs = await api.listDocuments(kbId);
      setDocuments(docs);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load documents");
    }
  }, []);

  useEffect(() => {
    loadKbs();
  }, [loadKbs]);

  useEffect(() => {
    loadDocs(selectedKbId);
    setUploadResults([]);
  }, [selectedKbId, loadDocs]);

  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setCreating(true);
    setError(null);
    try {
      const created = await api.createKnowledgeBase({
        name: newKbName.trim(),
        description: newKbDesc.trim(),
      });
      setNewKbName("");
      setNewKbDesc("");
      await loadKbs(created.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create knowledge base");
    } finally {
      setCreating(false);
    }
  };

  const handleDeleteKb = async (kbId: string) => {
    setError(null);
    try {
      await api.deleteKnowledgeBase(kbId);
      await loadKbs();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete knowledge base");
    }
  };

  const handleUpload = async (files: File[]) => {
    if (!selectedKbId) return;
    setUploading(true);
    setError(null);
    try {
      const res = await api.uploadDocuments(selectedKbId, files);
      setUploadResults(res.results);
      await loadDocs(selectedKbId);
      await loadKbs(selectedKbId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  };

  const handleIndex = async () => {
    if (!selectedKbId) return;
    setIndexing(true);
    setError(null);
    try {
      await api.indexKnowledgeBase(selectedKbId, { rebuild: true });
      await loadDocs(selectedKbId);
      await loadKbs(selectedKbId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Indexing failed");
      await loadDocs(selectedKbId);
      await loadKbs(selectedKbId);
    } finally {
      setIndexing(false);
    }
  };

  const handleInspect = async (docId: string) => {
    setInspectLoading(true);
    setInspectingDetail(null);
    try {
      const detail = await api.inspectDocument(docId);
      setInspectingDetail(detail);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to inspect document");
    } finally {
      setInspectLoading(false);
    }
  };

  const handleDeleteDoc = async (docId: string) => {
    setError(null);
    try {
      await api.deleteDocument(docId);
      await loadDocs(selectedKbId);
      await loadKbs(selectedKbId);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete document");
    }
  };

  const selectedKb = kbs.find((k) => k.id === selectedKbId) ?? null;

  return (
    <div className="forge-workspace" style={{ maxWidth: 1120, width: "100%", margin: "0 auto", gap: 16 }}>
      <div style={{ flexShrink: 0 }}>
        <h1 style={{ margin: 0, fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em" }}>RAG Inspector</h1>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
          Upload documents, manage knowledge bases, and inspect retrieved chunks and similarity scores.
        </p>
      </div>

      {error && (
        <div
          className="forge-card"
          style={{
            padding: 12,
            borderColor: "rgba(239, 68, 68, 0.35)",
            color: "#fca5a5",
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {/* Knowledge Base Creator & Selector */}
      <div className="forge-card" style={{ padding: "14px 18px", display: "flex", flexDirection: "column", gap: 12, flexShrink: 0 }}>
        <form
          onSubmit={handleCreateKb}
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
            gap: 10,
            alignItems: "end",
          }}
        >
          <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, color: "var(--text-secondary)" }}>
            New Knowledge Base Name
            <input
              type="text"
              placeholder="e.g. HR Policies or Spare Parts"
              value={newKbName}
              onChange={(e) => setNewKbName(e.target.value)}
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
            Description (optional)
            <input
              type="text"
              placeholder="Brief scope of documents"
              value={newKbDesc}
              onChange={(e) => setNewKbDesc(e.target.value)}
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
          <button type="submit" className="forge-btn-primary" disabled={creating || !newKbName.trim()}>
            <Plus size={14} />
            {creating ? "Creating..." : "Create Knowledge Base"}
          </button>
        </form>

        {kbs.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, maxHeight: 104, overflowY: "auto" }}>
            {kbs.map((kb) => {
              const active = kb.id === selectedKbId;
              return (
                <div
                  key={kb.id}
                  onClick={() => setSelectedKbId(kb.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") setSelectedKbId(kb.id);
                  }}
                  style={{
                    padding: "10px 14px",
                    borderRadius: "var(--radius-sm)",
                    border: active
                      ? "1px solid var(--accent-cyan)"
                      : "1px solid var(--border-subtle)",
                    backgroundColor: active ? "rgba(34, 211, 238, 0.08)" : "var(--bg-elevated)",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                  }}
                >
                  <div>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>{kb.name}</div>
                    <div className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                      {kb.document_count} docs · {kb.chunk_count} chunks · {kb.index_status}
                    </div>
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete ${kb.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteKb(kb.id);
                    }}
                    style={{
                      background: "transparent",
                      border: "none",
                      color: "var(--text-muted)",
                      cursor: "pointer",
                      padding: 4,
                    }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {!selectedKb ? (
        <EmptyState
          icon={Database}
          title="No Knowledge Base Selected"
          description="Create a Knowledge Base above to upload PDF, TXT, Markdown, or CSV documents, build a local FAISS index, and test semantic retrieval."
        />
      ) : (
        <div
          style={{
            flex: 1,
            minHeight: 0,
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
            gap: 18,
            alignItems: "stretch",
          }}
        >
          <KnowledgeUploadZone
            documents={documents}
            uploading={uploading}
            indexing={indexing}
            uploadResults={uploadResults}
            onFilesSelected={handleUpload}
            onIndex={handleIndex}
            onInspect={handleInspect}
            onDelete={handleDeleteDoc}
          />

          <RagInspectorPanel
            knowledgeBases={kbs}
            selectedKbId={selectedKbId}
            onSelectKb={setSelectedKbId}
          />
        </div>
      )}

      <DocumentInspectorModal
        detail={inspectingDetail}
        loading={inspectLoading}
        onClose={() => {
          setInspectingDetail(null);
          setInspectLoading(false);
        }}
      />
    </div>
  );
};
