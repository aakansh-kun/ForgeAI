import React, { createContext, useCallback, useContext, useState } from "react";
import { AlertCircle, CheckCircle2, Info, X } from "lucide-react";

type ToastKind = "success" | "info" | "error";

interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}

interface ToastContextValue {
  notify: (message: string, kind?: ToastKind) => void;
}

const ToastContext = createContext<ToastContextValue>({
  notify: () => undefined,
});

export const useToast = () => useContext(ToastContext);

export const ToastProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const dismiss = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const notify = useCallback((message: string, kind: ToastKind = "success") => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4200);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        style={{
          position: "fixed",
          bottom: 20,
          right: 20,
          zIndex: 100,
          display: "flex",
          flexDirection: "column",
          gap: 8,
          maxWidth: 360,
          pointerEvents: "none",
        }}
      >
        {toasts.map((t) => {
          const Icon = t.kind === "error" ? AlertCircle : t.kind === "info" ? Info : CheckCircle2;
          const color =
            t.kind === "error"
              ? "var(--status-danger)"
              : t.kind === "info"
              ? "var(--accent-cyan)"
              : "var(--status-success)";
          return (
            <div
              key={t.id}
              role="status"
              className="forge-card"
              style={{
                pointerEvents: "auto",
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                gap: 10,
                backgroundColor: "rgba(10, 17, 30, 0.96)",
                borderColor: "var(--border-strong)",
                boxShadow: "0 8px 24px rgba(0,0,0,0.45)",
              }}
            >
              <Icon size={16} color={color} style={{ flexShrink: 0 }} />
              <span style={{ fontSize: 13, flex: 1, color: "var(--text-primary)" }}>
                {t.message}
              </span>
              <button
                type="button"
                aria-label="Dismiss notification"
                onClick={() => dismiss(t.id)}
                style={{
                  background: "transparent",
                  border: "none",
                  color: "var(--text-muted)",
                  cursor: "pointer",
                  padding: 2,
                  display: "flex",
                }}
              >
                <X size={14} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
};
