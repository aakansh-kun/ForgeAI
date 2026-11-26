import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Database,
  FileText,
  History,
  MessageSquarePlus,
  Pencil,
  Send,
  Trash2,
  Wrench,
  X,
} from "lucide-react";
import { api } from "../lib/api";
import { humanizeStatus } from "../lib/formatters";
import type { ChatMessage, Conversation } from "../types/api";
import { useToast } from "./ToastContext";

interface AgentChatViewProps {
  agentId: string;
  agentName: string;
}

export const AgentChatView: React.FC<AgentChatViewProps> = ({ agentId, agentName }) => {
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const [expandedSourcesMsgId, setExpandedSourcesMsgId] = useState<string | null>(null);
  const [expandedToolMsgId, setExpandedToolMsgId] = useState<string | null>(null);
  const [expandedRetrievalMsgId, setExpandedRetrievalMsgId] = useState<string | null>(null);
  const [copiedMsgId, setCopiedMsgId] = useState<string | null>(null);

  const [renamingConvId, setRenamingConvId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [deletingConvId, setDeletingConvId] = useState<string | null>(null);
  const [hasNewUnread, setHasNewUnread] = useState(false);
  const messagesScrollRef = useRef<HTMLDivElement | null>(null);
  const isNearBottomRef = useRef<boolean>(true);
  const { notify } = useToast();

  const scrollToBottom = useCallback((behavior: ScrollBehavior = "smooth") => {
    const el = messagesScrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior });
    isNearBottomRef.current = true;
    setHasNewUnread(false);
  }, []);

  const handleMessagesScroll = () => {
    const el = messagesScrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 80;
    isNearBottomRef.current = near;
    if (near && hasNewUnread) setHasNewUnread(false);
  };

  const loadConversations = useCallback(async () => {
    try {
      const list = await api.listConversations(agentId);
      setConversations(list);
      if (list.length > 0) {
        setActiveConvId((prev) => (prev && list.some((c) => c.id === prev) ? prev : list[0].id));
      } else {
        setActiveConvId(null);
        setMessages([]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load conversations");
    }
  }, [agentId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    api
      .getConversationDetail(activeConvId)
      .then((detail) => {
        setMessages(detail.messages);
        requestAnimationFrame(() => scrollToBottom("auto"));
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Failed to load messages"));
  }, [activeConvId, scrollToBottom]);

  const handleNewChat = async () => {
    setError(null);
    try {
      const conv = await api.createConversation(agentId);
      setConversations((prev) => [conv, ...prev]);
      setActiveConvId(conv.id);
      setMessages([]);
      setMobileDrawerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create conversation");
    }
  };

  const handleRenameSubmit = async (convId: string) => {
    const clean = renameText.trim();
    if (!clean) {
      setRenamingConvId(null);
      return;
    }
    try {
      const updated = await api.renameConversation(convId, clean);
      setConversations((prev) => prev.map((c) => (c.id === convId ? updated : c)));
      setRenamingConvId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to rename conversation");
    }
  };

  const handleDeleteConfirm = async (convId: string) => {
    try {
      await api.deleteConversation(convId);
      const remaining = conversations.filter((c) => c.id !== convId);
      setConversations(remaining);
      if (activeConvId === convId) {
        setActiveConvId(remaining[0]?.id ?? null);
      }
      setDeletingConvId(null);
      notify("Conversation deleted", "info");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to delete conversation");
    }
  };

  const handleCopy = async (msgId: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedMsgId(msgId);
      setTimeout(() => setCopiedMsgId((prev) => (prev === msgId ? null : prev)), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending) return;
    setSending(true);
    setError(null);

    try {
      let convId = activeConvId;
      if (!convId) {
        const created = await api.createConversation(agentId);
        convId = created.id;
        setConversations((prev) => [created, ...prev]);
        setActiveConvId(convId);
      }

      const turn = await api.sendChatMessage(convId, text);
      setInput("");
      const wasNearBottom = isNearBottomRef.current;
      setMessages((prev) => [...prev, turn.user_message, turn.assistant_message]);
      setConversations((prev) =>
        prev.map((c) => (c.id === turn.conversation.id ? turn.conversation : c))
      );
      if (wasNearBottom) {
        requestAnimationFrame(() => scrollToBottom("smooth"));
      } else {
        setHasNewUnread(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  const statusBadge = (status: ChatMessage["response_status"]) => {
    if (!status) return null;
    const label = humanizeStatus(status);
    if (status === "answered") {
      return <span className="forge-badge forge-badge-success">{label}</span>;
    }
    if (status === "refused") {
      return <span className="forge-badge forge-badge-warning">{label}</span>;
    }
    return <span className="forge-badge forge-badge-danger">{label}</span>;
  };

  const renderConvList = (onPick?: () => void) => (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button type="button" className="forge-btn-primary" onClick={handleNewChat} style={{ width: "100%" }}>
        <MessageSquarePlus size={14} /> New Chat
      </button>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 4 }}>
        {conversations.length === 0 ? (
          <div style={{ fontSize: 12, color: "var(--text-muted)", padding: "8px 4px" }}>
            No conversations yet.
          </div>
        ) : (
          conversations.map((c) => {
            const active = c.id === activeConvId;
            const isRenaming = renamingConvId === c.id;
            const isDeleting = deletingConvId === c.id;

            if (isRenaming) {
              return (
                <form
                  key={c.id}
                  onSubmit={(e) => {
                    e.preventDefault();
                    handleRenameSubmit(c.id);
                  }}
                  style={{ display: "flex", gap: 4, padding: "4px 2px" }}
                >
                  <input
                    type="text"
                    className="forge-input"
                    value={renameText}
                    onChange={(e) => setRenameText(e.target.value)}
                    autoFocus
                    style={{ padding: "5px 8px", fontSize: 12 }}
                    aria-label="Rename conversation"
                  />
                  <button type="submit" className="forge-btn-primary" style={{ padding: "4px 8px", fontSize: 11 }}>
                    Save
                  </button>
                </form>
              );
            }

            return (
              <div
                key={c.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  borderRadius: "var(--radius-sm)",
                  border: active ? "1px solid rgba(34, 211, 238, 0.35)" : "1px solid transparent",
                  backgroundColor: active ? "rgba(34, 211, 238, 0.08)" : "transparent",
                  paddingRight: 4,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveConvId(c.id);
                    onPick?.();
                  }}
                  style={{
                    flex: 1,
                    minWidth: 0,
                    textAlign: "left",
                    padding: "8px 8px",
                    border: "none",
                    backgroundColor: "transparent",
                    color: active ? "var(--text-primary)" : "var(--text-secondary)",
                    fontSize: 12,
                    cursor: "pointer",
                    whiteSpace: "nowrap",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                >
                  {c.title}
                </button>
                {isDeleting ? (
                  <div style={{ display: "flex", gap: 2 }}>
                    <button
                      type="button"
                      onClick={() => handleDeleteConfirm(c.id)}
                      className="forge-btn-danger"
                      style={{ padding: "2px 6px", fontSize: 10 }}
                    >
                      Del
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeletingConvId(null)}
                      className="forge-btn-secondary"
                      style={{ padding: "2px 6px", fontSize: 10 }}
                    >
                      No
                    </button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 2, flexShrink: 0 }}>
                    <button
                      type="button"
                      aria-label={`Rename ${c.title}`}
                      onClick={() => {
                        setRenamingConvId(c.id);
                        setRenameText(c.title);
                      }}
                      style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: 3 }}
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      type="button"
                      aria-label={`Delete ${c.title}`}
                      onClick={() => setDeletingConvId(c.id)}
                      style={{ background: "transparent", border: "none", color: "var(--text-muted)", cursor: "pointer", padding: 3 }}
                    >
                      <Trash2 size={11} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  return (
    <div
      className="forge-card forge-chat-shell"
      style={{
        display: "grid",
        gridTemplateColumns: "248px 1fr",
        flex: 1,
        minHeight: 0,
        height: "100%",
        overflow: "hidden",
      }}
    >
      {/* Desktop Conversation Sidebar (pinned header, independent list scroll) */}
      <div
        className="forge-chat-sidebar"
        style={{
          borderRight: "1px solid var(--border-subtle)",
          backgroundColor: "var(--bg-elevated)",
          padding: 14,
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <div style={{ fontSize: 11, color: "var(--text-muted)", fontWeight: 600, marginBottom: 10, flexShrink: 0 }}>
          CONVERSATIONS
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
          {renderConvList()}
        </div>
      </div>

      {/* Mobile Conversations Drawer */}
      {mobileDrawerOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 60,
            backgroundColor: "rgba(5, 9, 17, 0.78)",
            display: "flex",
          }}
          onClick={() => setMobileDrawerOpen(false)}
        >
          <div
            style={{
              width: 270,
              backgroundColor: "var(--bg-surface)",
              borderRight: "1px solid var(--border-subtle)",
              padding: 16,
              overflowY: "auto",
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <span style={{ fontSize: 12, fontWeight: 600 }}>CONVERSATIONS</span>
              <button
                type="button"
                aria-label="Close conversations"
                onClick={() => setMobileDrawerOpen(false)}
                style={{ background: "transparent", border: "none", color: "var(--text-secondary)", cursor: "pointer" }}
              >
                <X size={16} />
              </button>
            </div>
            {renderConvList(() => setMobileDrawerOpen(false))}
          </div>
        </div>
      )}

      {/* Main Chat Area */}
      <div style={{ display: "flex", flexDirection: "column", minWidth: 0, minHeight: 0, height: "100%", position: "relative" }}>
        <div
          className="forge-chat-mobile-bar"
          style={{
            padding: "10px 14px",
            borderBottom: "1px solid var(--border-subtle)",
            display: "none",
            justifyContent: "space-between",
            alignItems: "center",
            flexShrink: 0,
          }}
        >
          <button
            type="button"
            className="forge-btn-secondary"
            style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={() => setMobileDrawerOpen(true)}
          >
            <History size={13} /> History
          </button>
          <button
            type="button"
            className="forge-btn-primary"
            style={{ padding: "5px 10px", fontSize: 12 }}
            onClick={handleNewChat}
          >
            <MessageSquarePlus size={13} /> New
          </button>
        </div>

        <div
          ref={messagesScrollRef}
          onScroll={handleMessagesScroll}
          style={{
            flex: 1,
            minHeight: 0,
            overflowY: "auto",
            overscrollBehavior: "contain",
            padding: "18px 22px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          {messages.length === 0 ? (
            <div style={{ margin: "auto", textAlign: "center", maxWidth: 420, color: "var(--text-secondary)", fontSize: 13 }}>
              Ask <strong>{agentName}</strong> a question grounded in its Knowledge Base, test out-of-scope refusal, or invoke its authorized tools.
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.role === "user";
              const sourcesOpen = expandedSourcesMsgId === m.id;
              const toolsOpen = expandedToolMsgId === m.id;
              const retrievalOpen = expandedRetrievalMsgId === m.id;
              const usedTools = (m.tool_calls ?? []).filter((t) => t.status === "success");

              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: isUser ? "flex-end" : "flex-start",
                    maxWidth: isUser ? "78%" : "100%",
                    width: isUser ? "auto" : "100%",
                    padding: isUser ? "10px 14px" : "8px 2px",
                    borderRadius: isUser ? "var(--radius-md)" : 0,
                    backgroundColor: isUser ? "var(--bg-elevated)" : "transparent",
                    border: isUser ? "1px solid var(--border-subtle)" : "none",
                    borderBottom: isUser ? "1px solid var(--border-subtle)" : "1px solid var(--border-subtle)",
                    paddingBottom: isUser ? 10 : 16,
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span className="mono" style={{ fontSize: 11, color: "var(--text-muted)" }}>
                        {isUser ? "USER" : agentName.toUpperCase()}
                      </span>
                      <span className="mono" style={{ fontSize: 10, color: "var(--text-muted)" }}>
                        {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                      </span>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {!isUser && statusBadge(m.response_status)}
                      {!isUser && (
                        <button
                          type="button"
                          aria-label="Copy response"
                          onClick={() => handleCopy(m.id, m.content)}
                          className="forge-btn-secondary"
                          style={{ padding: "2px 6px", fontSize: 10 }}
                        >
                          {copiedMsgId === m.id ? <Check size={11} color="var(--status-success)" /> : <Copy size={11} />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div style={{ fontSize: 13.5, lineHeight: 1.65, whiteSpace: "pre-wrap", color: "var(--text-primary)", maxWidth: "72ch" }}>
                    {m.content}
                  </div>

                  {/* Sources, Tools & Collapsed Retrieval Inspector */}
                  {!isUser && (usedTools.length > 0 || (m.sources && m.sources.length > 0) || m.retrieval_trace) && (
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                      {m.sources && m.sources.length > 0 && (
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          onClick={() => setExpandedSourcesMsgId(sourcesOpen ? null : m.id)}
                        >
                          <FileText size={12} />
                          Sources · {m.sources.length}
                          {sourcesOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}

                      {usedTools.length > 0 && (
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          onClick={() => setExpandedToolMsgId(toolsOpen ? null : m.id)}
                        >
                          <Wrench size={12} />
                          Used: {usedTools.map((t) => t.tool_name).join(", ")}
                          {toolsOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}

                      {m.retrieval_trace && (
                        <button
                          type="button"
                          className="forge-btn-secondary"
                          style={{ padding: "4px 9px", fontSize: 11 }}
                          onClick={() => setExpandedRetrievalMsgId(retrievalOpen ? null : m.id)}
                        >
                          <Database size={12} />
                          Retrieval ({m.retrieval_trace.total_hits})
                          {retrievalOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}
                    </div>
                  )}

                  {sourcesOpen && m.sources && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                      {m.sources.map((src) => (
                        <div
                          key={src.chunk_id}
                          style={{
                            padding: 10,
                            borderRadius: "var(--radius-sm)",
                            backgroundColor: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: 12,
                          }}
                        >
                          <div className="mono" style={{ color: "var(--accent-cyan)", fontSize: 11 }}>
                            {src.document}
                            {src.page !== null ? ` · Page ${src.page}` : ""}
                            {src.row_number !== null ? ` · Row ${src.row_number}` : ""}
                            {src.retrieval_score !== null ? ` · Retrieval score ${src.retrieval_score.toFixed(2)}` : ""}
                          </div>
                          {src.excerpt && (
                            <div style={{ marginTop: 4, color: "var(--text-secondary)", lineHeight: 1.5 }}>
                              "{src.excerpt.slice(0, 260)}{src.excerpt.length > 260 ? "..." : ""}"
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}

                  {toolsOpen && m.tool_calls && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                      {m.tool_calls.map((tc, i) => (
                        <div
                          key={`${tc.tool_id}-${i}`}
                          className="mono"
                          style={{
                            padding: 10,
                            borderRadius: "var(--radius-sm)",
                            backgroundColor: "var(--bg-surface)",
                            border: "1px solid var(--border-subtle)",
                            fontSize: 11,
                            color: "var(--text-secondary)",
                          }}
                        >
                          <div style={{ color: "var(--accent-teal)", fontWeight: 600 }}>
                            {tc.tool_name} ({tc.status} · {tc.latency_ms} ms)
                          </div>
                          <div style={{ marginTop: 4 }}>Input: {JSON.stringify(tc.input_args)}</div>
                          {tc.result && (
                            <div style={{ marginTop: 4, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                              Result Preview: {JSON.stringify(tc.result, null, 2)}
                            </div>
                          )}
                          {tc.error && <div style={{ marginTop: 4, color: "#fca5a5" }}>Error: {tc.error}</div>}
                        </div>
                      ))}
                    </div>
                  )}

                  {retrievalOpen && m.retrieval_trace && (
                    <div
                      className="mono"
                      style={{
                        padding: 10,
                        borderRadius: "var(--radius-sm)",
                        backgroundColor: "var(--bg-surface)",
                        border: "1px solid var(--border-subtle)",
                        fontSize: 11,
                        color: "var(--text-secondary)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 6,
                      }}
                    >
                      <div style={{ color: "var(--accent-cyan)", fontWeight: 600 }}>
                        RETRIEVAL INSPECTOR · top_k={m.retrieval_trace.top_k} · threshold={m.retrieval_trace.similarity_threshold ?? "default"}
                      </div>
                      <div>Query: {m.retrieval_trace.query}</div>
                      {m.retrieval_trace.sources.length === 0 ? (
                        <div style={{ color: "var(--text-muted)" }}>No chunks passed similarity threshold.</div>
                      ) : (
                        m.retrieval_trace.sources.map((s, idx) => (
                          <div key={s.chunk_id} style={{ paddingLeft: 6 }}>
                            {idx + 1}. {s.filename}
                            {s.page_number !== null ? ` · p${s.page_number}` : ""} · score {s.score.toFixed(3)}
                          </div>
                        ))
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {hasNewUnread && (
          <button
            type="button"
            onClick={() => scrollToBottom("smooth")}
            className="forge-btn-primary"
            style={{
              position: "absolute",
              bottom: 72,
              right: 20,
              padding: "5px 12px",
              minHeight: 30,
              fontSize: 12,
              borderRadius: 999,
              zIndex: 5,
            }}
          >
            <ArrowDown size={13} /> New message
          </button>
        )}

        {error && (
          <div style={{ padding: "8px 16px", color: "#fca5a5", fontSize: 12, borderTop: "1px solid rgba(239,68,68,0.25)" }}>
            {error}
          </div>
        )}

        <form
          onSubmit={handleSend}
          style={{
            padding: 12,
            borderTop: "1px solid var(--border-subtle)",
            display: "flex",
            gap: 10,
            backgroundColor: "var(--bg-surface)",
          }}
        >
          <input
            type="text"
            aria-label={`Message ${agentName}`}
            placeholder={`Message ${agentName}...`}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            disabled={sending}
            style={{
              flex: 1,
              minWidth: 0,
              padding: "10px 12px",
              borderRadius: "var(--radius-sm)",
              border: "1px solid var(--border-subtle)",
              backgroundColor: "var(--bg-elevated)",
              color: "var(--text-primary)",
              fontSize: 13,
            }}
          />
          <button type="submit" className="forge-btn-primary" disabled={sending || !input.trim()}>
            <Send size={14} />
            {sending ? "..." : "Send"}
          </button>
        </form>
      </div>

      <style>{`
        @media (max-width: 767px) {
          .forge-chat-sidebar {
            display: none !important;
          }
          .forge-chat-mobile-bar {
            display: flex !important;
          }
          .forge-chat-shell {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
    </div>
  );
};
