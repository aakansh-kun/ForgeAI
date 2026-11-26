import React, { useEffect, useState } from "react";
import { api } from "../lib/api";
import type { PublicSettings } from "../types/api";
import { useVisualPrefs, type VisualQualityMode } from "../components/VisualPrefsContext";

export const SettingsPage: React.FC = () => {
  const [settings, setSettings] = useState<PublicSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { qualityMode, setQualityMode, prefersReducedMotion } = useVisualPrefs();

  useEffect(() => {
    let active = true;
    api
      .getSettings()
      .then((res) => {
        if (active) setSettings(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Failed to load settings");
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <div>
        <h2 style={{ margin: 0, fontSize: 20, fontWeight: 600 }}>System & Gateway Settings</h2>
        <p style={{ margin: "4px 0 0", fontSize: 13, color: "var(--text-secondary)" }}>
          Environment-driven configuration (API keys are never exposed to the client).
        </p>
      </div>

      {error && (
        <div className="forge-card" style={{ padding: 14, color: "#fca5a5", fontSize: 13 }}>
          {error}
        </div>
      )}

      {settings && (
        <div className="forge-card" style={{ padding: 20 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
              gap: 16,
            }}
          >
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>PRIMARY PROVIDER</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 14 }}>
                {settings.primary_llm_provider.toUpperCase()}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>FALLBACK PROVIDER</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 14 }}>
                {settings.fallback_llm_provider.toUpperCase()}
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>GROQ MODEL</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 13 }}>
                {settings.groq_model}{" "}
                <span
                  className={`forge-badge ${
                    settings.groq_configured ? "forge-badge-success" : "forge-badge-warning"
                  }`}
                >
                  {settings.groq_configured ? "Key Set" : "Key Missing"}
                </span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>GEMINI MODEL</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 13 }}>
                {settings.gemini_model}{" "}
                <span
                  className={`forge-badge ${
                    settings.gemini_configured ? "forge-badge-success" : "forge-badge-warning"
                  }`}
                >
                  {settings.gemini_configured ? "Key Set" : "Key Missing"}
                </span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>RETRY POLICY</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 13 }}>
                {settings.llm_max_retries} retries / {settings.llm_timeout_seconds}s timeout
              </div>
            </div>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)" }}>PERSISTENCE</div>
              <div className="mono" style={{ marginTop: 4, fontSize: 13 }}>
                {settings.database_backend.toUpperCase()} ({settings.app_env})
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Visualization Quality Preference */}
      <div className="forge-card" style={{ padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <h3 style={{ margin: 0, fontSize: 15, fontWeight: 600 }}>Visualization Quality</h3>
          <p style={{ margin: "2px 0 0", fontSize: 12, color: "var(--text-secondary)" }}>
            Control 3D Agent Core rendering complexity. System reduced-motion is currently{" "}
            <strong className="mono">{prefersReducedMotion ? "ENABLED" : "OFF"}</strong>.
          </p>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {(
            [
              { key: "auto", label: "Auto (Recommended)" },
              { key: "reduced", label: "Reduced (2D Pipeline)" },
              { key: "full", label: "Full 3D" },
            ] as { key: VisualQualityMode; label: string }[]
          ).map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setQualityMode(opt.key)}
              className={qualityMode === opt.key ? "forge-btn-primary" : "forge-btn-secondary"}
              style={{ fontSize: 12, padding: "7px 14px" }}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
