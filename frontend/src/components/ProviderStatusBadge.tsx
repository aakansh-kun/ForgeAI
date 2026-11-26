import React from "react";
import type { ProviderStatus } from "../types/api";

interface ProviderStatusBadgeProps {
  providers: ProviderStatus[];
  compact?: boolean;
}

const statusColorMap: Record<ProviderStatus["status"], string> = {
  online: "var(--status-success)",
  ready: "var(--accent-cyan)",
  degraded: "var(--status-danger)",
  unconfigured: "var(--status-warning)",
};

export const ProviderStatusBadge: React.FC<ProviderStatusBadgeProps> = ({
  providers,
  compact = false,
}) => {
  if (providers.length === 0) {
    return (
      <span className="forge-badge">
        <span
          style={{
            width: 6,
            height: 6,
            borderRadius: "50%",
            backgroundColor: "var(--text-muted)",
          }}
        />
        Gateway Offline
      </span>
    );
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      {providers.map((p) => (
        <div
          key={p.provider}
          className="forge-badge"
          title={`${p.provider.toUpperCase()} (${p.role}) — Model: ${p.model}`}
        >
          <span
            style={{
              width: 6,
              height: 6,
              borderRadius: "50%",
              backgroundColor: statusColorMap[p.status],
            }}
          />
          <span style={{ textTransform: "uppercase", fontWeight: 600, color: "var(--text-primary)" }}>
            {p.provider}
          </span>
          {!compact && (
            <span style={{ color: "var(--text-muted)" }}>
              {p.role === "primary" ? "Primary" : "Fallback"}
            </span>
          )}
          <span style={{ textTransform: "capitalize", color: statusColorMap[p.status] }}>
            {p.status}
          </span>
        </div>
      ))}
    </div>
  );
};
