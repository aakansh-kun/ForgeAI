import React, { Component, Suspense, useEffect, useMemo, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { EvalResult, Scorecard } from "../types/api";
import { useTheme } from "./ThemeContext";
import { useVisualPrefs } from "./VisualPrefsContext";
import { humanizeStatus } from "../lib/formatters";

export type EvalVisualMode = "quality" | "failures" | "route";

interface Evaluation3DVisualsProps {
  mode: EvalVisualMode;
  scorecard: Scorecard | null;
  scorecards: Scorecard[];
  results: EvalResult[];
  selectedIterId?: string;
  onSelectIteration?: (iterNum: number, iterationId?: string) => void;
}

class WebGLErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

export interface ValidatedWaypoint {
  sc: Scorecard;
  label: string;
  pct: number | null;
  pctText: string;
  deltaPts: number | null;
}

export function normalizeScorecards(scorecards: Scorecard[]): ValidatedWaypoint[] {
  const valid = scorecards
    .filter((s) => s.total_cases > 0)
    .sort((a, b) => {
      const ta = new Date(a.created_at).getTime();
      const tb = new Date(b.created_at).getTime();
      if (!Number.isNaN(ta) && !Number.isNaN(tb) && ta !== tb) return ta - tb;
      return a.iteration_number - b.iteration_number;
    });

  const source = valid.length > 0 ? valid : scorecards;
  const sameVersionCount = new Set(source.map((s) => s.agent_version)).size === 1;

  return source.map((sc, idx) => {
    const raw = sc.overall_score;
    const isValidScore =
      sc.total_cases > 0 && raw !== null && raw !== undefined && !Number.isNaN(raw);
    const pct = isValidScore ? (raw <= 1 ? Math.round(raw * 100) : Math.round(raw)) : null;
    const pctText = pct !== null ? `${pct}%` : "N/A";

    let label = sc.agent_version;
    if (source.length === 1) {
      label = `${sc.agent_version} · Final`;
    } else if (idx === 0) {
      label = `${sc.agent_version} · Initial`;
    } else if (idx === source.length - 1) {
      label = `${sc.agent_version} · Final`;
    } else if (sameVersionCount) {
      label = `${sc.agent_version} · Run ${idx + 1}`;
    } else {
      label = `${sc.agent_version} · Iter ${sc.iteration_number}`;
    }

    let deltaPts: number | null = null;
    if (idx > 0 && pct !== null) {
      const prevRaw = source[idx - 1].overall_score;
      if (source[idx - 1].total_cases > 0 && prevRaw != null && !Number.isNaN(prevRaw)) {
        const prevPct = prevRaw <= 1 ? Math.round(prevRaw * 100) : Math.round(prevRaw);
        deltaPts = pct - prevPct;
      }
    }

    return { sc, label, pct, pctText, deltaPts };
  });
}

function toPctNumber(val: number | null | undefined): number | null {
  if (val === null || val === undefined || Number.isNaN(val)) return null;
  return val <= 1 ? Math.round(val * 100) : Math.round(val);
}

function detectWebGL(): boolean {
  try {
    const canvas = document.createElement("canvas");
    return !!(
      window.WebGLRenderingContext &&
      (canvas.getContext("webgl") || canvas.getContext("experimental-webgl"))
    );
  } catch {
    return false;
  }
}

interface RadarPalette {
  glass: string;
  bezel: string;
  grid: string;
  primary: string;
  seafoam: string;
  warning: string;
  critical: string;
  sweep: string;
  calloutBg: string;
  calloutText: string;
  calloutBorder: string;
}

function useRadarPalette(): RadarPalette {
  const { resolved } = useTheme();
  if (resolved === "day") {
    return {
      glass: "#0f2d47",
      bezel: "#1e4b6e",
      grid: "#38bdf8",
      primary: "#2dd4bf",
      seafoam: "#34d399",
      warning: "#fbbf24",
      critical: "#fb7185",
      sweep: "#38bdf8",
      calloutBg: "rgba(250, 246, 232, 0.94)",
      calloutText: "#0d2137",
      calloutBorder: "rgba(15, 42, 74, 0.18)",
    };
  }
  return {
    glass: "#071526",
    bezel: "#163354",
    grid: "#38bdf8",
    primary: "#38bdf8",
    seafoam: "#2dd4bf",
    warning: "#fbbf24",
    critical: "#fb7185",
    sweep: "#2dd4bf",
    calloutBg: "rgba(9, 20, 39, 0.92)",
    calloutText: "#eaf2fb",
    calloutBorder: "rgba(148, 185, 224, 0.24)",
  };
}

const RadarPlottingSurface: React.FC<{ palette: RadarPalette; animateSweep: boolean }> = ({
  palette,
  animateSweep,
}) => {
  const sweepRef = React.useRef<THREE.Mesh>(null);

  useFrame((_, delta) => {
    if (animateSweep && sweepRef.current) {
      sweepRef.current.rotation.z -= delta * 0.48;
    }
  });

  const { ticks, bearings } = useMemo(() => {
    const tPts: [[number, number, number], [number, number, number]][] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const inner = i % 3 === 0 ? 2.82 : 2.95;
      tPts.push([
        [Math.cos(a) * inner, 0.015, Math.sin(a) * inner],
        [Math.cos(a) * 3.08, 0.015, Math.sin(a) * 3.08],
      ]);
    }
    const bPts: [[number, number, number], [number, number, number]][] = [];
    for (let j = 0; j < 4; j++) {
      const a = (j / 4) * Math.PI;
      bPts.push([
        [Math.cos(a) * -3.05, 0.012, Math.sin(a) * -3.05],
        [Math.cos(a) * 3.05, 0.012, Math.sin(a) * 3.05],
      ]);
    }
    return { ticks: tPts, bearings: bPts };
  }, []);

  return (
    <group position={[0, 0, 0]}>
      {/* Dark Marine Glass Plotting Disc */}
      <mesh rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[3.15, 72]} />
        <meshStandardMaterial color={palette.glass} transparent opacity={0.86} roughness={0.35} metalness={0.25} />
      </mesh>
      {/* Instrument Bezel Ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <ringGeometry args={[3.08, 3.18, 72]} />
        <meshStandardMaterial color={palette.bezel} roughness={0.4} metalness={0.5} />
      </mesh>
      {/* Concentric Range Rings */}
      {[1.0, 2.0, 2.85].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.012, 0]}>
          <ringGeometry args={[r - 0.014, r, 72]} />
          <meshBasicMaterial color={palette.grid} transparent opacity={0.26} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {/* Radial Bearing Lines */}
      {bearings.map((seg, i) => (
        <Line key={`b-${i}`} points={seg} color={palette.grid} transparent opacity={0.18} lineWidth={1} />
      ))}
      {/* Compass Bearing Ticks */}
      {ticks.map((seg, i) => (
        <Line key={`t-${i}`} points={seg} color={palette.grid} transparent opacity={0.38} lineWidth={1} />
      ))}
      {/* Soft Rotating Radar Sector Sweep */}
      <mesh ref={sweepRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.016, 0]}>
        <ringGeometry args={[0.18, 3.05, 36, 1, 0, Math.PI / 4.5]} />
        <meshBasicMaterial color={palette.sweep} transparent opacity={0.13} side={THREE.DoubleSide} />
      </mesh>
      {/* Central ForgeAI Marker */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.28, 0.34, 32]} />
        <meshBasicMaterial color={palette.primary} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

const QualityRadarScene: React.FC<{
  scorecard: Scorecard | null;
  palette: RadarPalette;
  animateSweep: boolean;
}> = ({ scorecard, palette, animateSweep }) => {
  const overall = toPctNumber(scorecard?.overall_score);
  const blipRefs = React.useRef<(THREE.Mesh | null)[]>([]);

  const contacts = useMemo(() => {
    const items = [
      { key: "CORRECTNESS", val: toPctNumber(scorecard?.correctness_score), angle: -Math.PI / 4, phase: 0.0 },
      { key: "GROUNDING", val: toPctNumber(scorecard?.grounding_score), angle: Math.PI / 4, phase: 1.7 },
      { key: "RETRIEVAL", val: toPctNumber(scorecard?.retrieval_quality_score), angle: (3 * Math.PI) / 4, phase: 3.1 },
      { key: "REFUSAL", val: toPctNumber(scorecard?.refusal_accuracy_score), angle: (-3 * Math.PI) / 4, phase: 4.5 },
    ];
    return items.map((it) => {
      const r = 1.9;
      const labelR = 3.55;
      const x = Math.cos(it.angle) * r;
      const z = Math.sin(it.angle) * r;
      const lx = Math.cos(it.angle) * labelR;
      const lz = Math.sin(it.angle) * labelR;
      const v = it.val ?? 0;
      const color = v >= 85 ? palette.seafoam : v >= 70 ? palette.warning : palette.critical;
      return { ...it, x, z, lx, lz, color };
    });
  }, [scorecard, palette]);

  // Unsynchronized gentle PPI radar contact blinking + sweep brightness response
  useFrame(({ clock }) => {
    if (!animateSweep) return;
    const t = clock.getElapsedTime();
    contacts.forEach((c, idx) => {
      const m = blipRefs.current[idx];
      if (!m) return;
      const pulse = 0.65 + 0.35 * Math.sin(t * 2.2 + c.phase);
      m.scale.set(pulse, pulse, 1);
    });
  });

  return (
    <group>
      <RadarPlottingSurface palette={palette} animateSweep={animateSweep} />

      <Html position={[0, 0.14, 0]} center>
        <div
          style={{
            textAlign: "center",
            pointerEvents: "none",
            padding: "4px 10px",
            borderRadius: 999,
            background: palette.calloutBg,
            color: palette.calloutText,
            border: `1px solid ${palette.calloutBorder}`,
          }}
        >
          <div className="mono" style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.1 }}>
            {overall !== null ? `${overall}%` : "N/A"}
          </div>
          <div style={{ fontSize: 8.5, letterSpacing: "0.1em", opacity: 0.72 }}>QUALITY</div>
        </div>
      </Html>

      {contacts.map((c, idx) => (
        <group key={c.key}>
          <Line points={[[c.x, 0.02, c.z], [c.lx, 0.02, c.lz]]} color={c.color} transparent opacity={0.42} lineWidth={1} />
          {/* Flat PPI Radar Blip + Persistence Ring (NO rods/antennas) */}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[c.x, 0.024, c.z]}>
            <circleGeometry args={[0.11, 24]} />
            <meshBasicMaterial color={c.color} />
          </mesh>
          <mesh
            ref={(el) => {
              blipRefs.current[idx] = el;
            }}
            rotation={[-Math.PI / 2, 0, 0]}
            position={[c.x, 0.026, c.z]}
          >
            <ringGeometry args={[0.18, 0.25, 28]} />
            <meshBasicMaterial color={c.color} transparent opacity={0.65} side={THREE.DoubleSide} />
          </mesh>
          <Html position={[c.lx, 0.08, c.lz]} center>
            <div
              className="mono"
              style={{
                pointerEvents: "none",
                padding: "3px 8px",
                borderRadius: 6,
                background: palette.calloutBg,
                color: palette.calloutText,
                border: `1px solid ${palette.calloutBorder}`,
                fontSize: 10,
                whiteSpace: "nowrap",
              }}
            >
              <span style={{ opacity: 0.72, fontSize: 9 }}>{c.key}</span>{" "}
              <strong>{c.val !== null ? `${c.val}%` : "N/A"}</strong>
            </div>
          </Html>
        </group>
      ))}
    </group>
  );
};

const FailureRadarScene: React.FC<{
  results: EvalResult[];
  palette: RadarPalette;
  animateSweep: boolean;
}> = ({ results, palette, animateSweep }) => {
  const counts = useMemo(() => {
    const map: Record<string, number> = {
      retrieval_miss: 0,
      prompt_defect: 0,
      hallucination: 0,
      wrong_refusal: 0,
    };
    for (const r of results) {
      if (!r.passed && r.failure_category && r.failure_category in map) {
        map[r.failure_category] += 1;
      }
    }
    return map;
  }, [results]);

  const totalFailed = results.filter((r) => !r.passed).length;

  const sectors = [
    { key: "retrieval_miss", label: "RETRIEVAL MISS", count: counts.retrieval_miss, angle: -Math.PI / 2 },
    { key: "prompt_defect", label: "PROMPT DEFECT", count: counts.prompt_defect, angle: 0 },
    { key: "hallucination", label: "HALLUCINATION", count: counts.hallucination, angle: Math.PI / 2 },
    { key: "wrong_refusal", label: "WRONG REFUSAL", count: counts.wrong_refusal, angle: Math.PI },
  ];

  return (
    <group>
      <RadarPlottingSurface palette={palette} animateSweep={animateSweep} />

      <Html position={[0, 0.14, 0]} center>
        <div
          style={{
            textAlign: "center",
            pointerEvents: "none",
            padding: "4px 10px",
            borderRadius: 999,
            background: palette.calloutBg,
            color: palette.calloutText,
            border: `1px solid ${palette.calloutBorder}`,
          }}
        >
          <div className="mono" style={{ fontSize: 15, fontWeight: 700, lineHeight: 1.1 }}>
            {totalFailed === 0 ? "ALL CLEAR" : totalFailed}
          </div>
          {totalFailed > 0 && (
            <div style={{ fontSize: 8.5, letterSpacing: "0.08em", opacity: 0.72 }}>UNRESOLVED</div>
          )}
        </div>
      </Html>

      {sectors.map((s) => {
        const r = 1.9;
        const lr = 3.45;
        const x = Math.cos(s.angle) * r;
        const z = Math.sin(s.angle) * r;
        const lx = Math.cos(s.angle) * lr;
        const lz = Math.sin(s.angle) * lr;
        const color =
          s.count === 0 ? palette.seafoam : s.count <= 2 ? palette.warning : palette.critical;

        return (
          <group key={s.key}>
            <Line points={[[x, 0.02, z], [lx, 0.02, lz]]} color={color} transparent opacity={0.42} lineWidth={1} />
            {/* Flat PPI Diagnostic Blip (NO rods/antennas) */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.024, z]}>
              <circleGeometry args={[s.count > 0 ? 0.11 : 0.07, 24]} />
              <meshBasicMaterial color={color} transparent opacity={s.count > 0 ? 0.95 : 0.45} />
            </mesh>
            {s.count > 0 && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[x, 0.026, z]}>
                <ringGeometry args={[0.17, 0.22 + Math.min(0.18, s.count * 0.04), 24]} />
                <meshBasicMaterial color={color} transparent opacity={0.68} side={THREE.DoubleSide} />
              </mesh>
            )}
            <Html position={[lx, 0.08, lz]} center>
              <div
                className="mono"
                style={{
                  pointerEvents: "none",
                  padding: "3px 8px",
                  borderRadius: 6,
                  background: palette.calloutBg,
                  color: palette.calloutText,
                  border: `1px solid ${palette.calloutBorder}`,
                  fontSize: 9.5,
                  whiteSpace: "nowrap",
                }}
              >
                <span style={{ opacity: 0.72 }}>{s.label}</span> <strong>{s.count}</strong>
              </div>
            </Html>
          </group>
        );
      })}
    </group>
  );
};

const IterationRouteScene: React.FC<{
  waypoints: ValidatedWaypoint[];
  selectedIterId?: string;
  onSelectIteration?: (iterNum: number, iterationId?: string) => void;
  palette: RadarPalette;
  animateSweep: boolean;
}> = ({ waypoints, selectedIterId, onSelectIteration, palette, animateSweep }) => {
  const plotted = useMemo(() => {
    const count = Math.max(1, waypoints.length);
    return waypoints.map((wp, idx) => {
      const x = count === 1 ? 0 : -2.1 + (idx / (count - 1)) * 4.2;
      const z = count === 1 ? 0 : Math.sin(idx * 1.15) * 0.72;
      const y = wp.pct !== null ? 0.14 + (wp.pct / 100) * 0.45 : 0.16;
      return { ...wp, pos: [x, y, z] as [number, number, number] };
    });
  }, [waypoints]);

  return (
    <group>
      {/* Mini Holographic Voyage Plotting Table (distinct from Radar) */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, 0]}>
        <planeGeometry args={[6.8, 4.2]} />
        <meshStandardMaterial color={palette.glass} transparent opacity={0.88} roughness={0.35} metalness={0.25} />
      </mesh>
      {[-2, -1, 0, 1, 2].map((gx) => (
        <Line key={`gx-${gx}`} points={[[gx, 0.005, -2.0], [gx, 0.005, 2.0]]} color={palette.grid} transparent opacity={0.14} lineWidth={1} />
      ))}
      {[-1.2, 0, 1.2].map((gz) => (
        <Line key={`gz-${gz}`} points={[[-3.2, 0.005, gz], [3.2, 0.005, gz]]} color={palette.grid} transparent opacity={0.14} lineWidth={1} />
      ))}
      {plotted.length > 1 && (
        <Line points={plotted.map((p) => p.pos)} color={palette.primary} lineWidth={2} transparent opacity={0.85} />
      )}
      {plotted.map((p, idx) => {
        const isActive =
          selectedIterId !== undefined
            ? p.sc.iteration_id === selectedIterId
            : idx === plotted.length - 1;
        const color = isActive ? palette.primary : palette.seafoam;

        return (
          <group key={p.sc.iteration_id} position={[p.pos[0], 0, p.pos[2]]}>
            {/* Contour Island Rings */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
              <ringGeometry args={[0.24, 0.3, 28]} />
              <meshBasicMaterial color={color} transparent opacity={isActive ? 0.85 : 0.45} side={THREE.DoubleSide} />
            </mesh>
            <mesh
              position={[0, p.pos[1] / 2, 0]}
              onClick={(e) => {
                e.stopPropagation();
                onSelectIteration?.(p.sc.iteration_number, p.sc.iteration_id);
              }}
            >
              <cylinderGeometry args={[0.14, 0.22, p.pos[1], 16]} />
              <meshStandardMaterial color={color} emissive={color} emissiveIntensity={isActive ? 0.6 : 0.25} transparent opacity={0.5} />
            </mesh>
            <Html position={[0, p.pos[1] + 0.34, 0]} center>
              <button
                type="button"
                onClick={() => onSelectIteration?.(p.sc.iteration_number, p.sc.iteration_id)}
                className="mono"
                style={{
                  cursor: "pointer",
                  padding: "3px 8px",
                  borderRadius: 6,
                  background: palette.calloutBg,
                  color: palette.calloutText,
                  border: `1px solid ${isActive ? color : palette.calloutBorder}`,
                  fontSize: 10,
                  fontWeight: isActive ? 700 : 500,
                  whiteSpace: "nowrap",
                }}
              >
                {p.label} · {p.pctText}
                {p.deltaPts !== null && p.deltaPts !== 0 ? ` (${p.deltaPts > 0 ? `+${p.deltaPts}` : p.deltaPts})` : ""}
              </button>
            </Html>
            {animateSweep && isActive && (
              <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
                <ringGeometry args={[0.35, 0.4, 28]} />
                <meshBasicMaterial color={color} transparent opacity={0.5} side={THREE.DoubleSide} />
              </mesh>
            )}
          </group>
        );
      })}
    </group>
  );
};

const Fallback2DRadar: React.FC<{
  mode: EvalVisualMode;
  scorecard: Scorecard | null;
  waypoints: ValidatedWaypoint[];
  results: EvalResult[];
  selectedIterId?: string;
  onSelectIteration?: (iterNum: number, iterationId?: string) => void;
}> = ({ mode, scorecard, waypoints, results, selectedIterId, onSelectIteration }) => {
  if (mode === "quality") {
    const dims = [
      { label: "Correctness", value: toPctNumber(scorecard?.correctness_score) },
      { label: "Grounding", value: toPctNumber(scorecard?.grounding_score) },
      { label: "Retrieval Quality", value: toPctNumber(scorecard?.retrieval_quality_score) },
      { label: "Refusal Accuracy", value: toPctNumber(scorecard?.refusal_accuracy_score) },
    ];
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, padding: 16 }}>
        {dims.map((d) => (
          <div key={d.label} style={{ padding: 12, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)", marginBottom: 6 }}>{d.label}</div>
            <div className="mono" style={{ fontSize: 20, fontWeight: 600, color: "var(--accent-cyan)", marginBottom: 8 }}>
              {d.value !== null ? `${d.value}%` : "N/A"}
            </div>
            <div style={{ height: 5, borderRadius: 99, backgroundColor: "var(--border-subtle)", overflow: "hidden" }}>
              <div style={{ width: `${d.value ?? 0}%`, height: "100%", backgroundColor: "var(--accent-cyan)" }} />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (mode === "failures") {
    const categories = ["retrieval_miss", "prompt_defect", "hallucination", "wrong_refusal"] as const;
    return (
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 12, padding: 16 }}>
        {categories.map((cat) => {
          const count = results.filter((r) => !r.passed && r.failure_category === cat).length;
          return (
            <div key={cat} style={{ padding: 12, borderRadius: "var(--radius-sm)", backgroundColor: "var(--bg-elevated)", border: "1px solid var(--border-subtle)" }}>
              <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>{humanizeStatus(cat)}</div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 600, marginTop: 6, color: count > 0 ? "var(--accent-crimson)" : "var(--status-success)" }}>
                {count}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 10, padding: 16 }}>
      {waypoints.map((wp, idx) => {
        const active =
          selectedIterId !== undefined
            ? wp.sc.iteration_id === selectedIterId
            : idx === waypoints.length - 1;
        return (
          <button
            key={wp.sc.iteration_id}
            type="button"
            onClick={() => onSelectIteration?.(wp.sc.iteration_number, wp.sc.iteration_id)}
            className={active ? "forge-btn-primary" : "forge-btn-secondary"}
            style={{ padding: "8px 14px", fontSize: 12.5 }}
          >
            {wp.label} · {wp.pctText} ({wp.sc.passed_count}/{wp.sc.total_cases})
          </button>
        );
      })}
    </div>
  );
};

export const Evaluation3DVisuals: React.FC<Evaluation3DVisualsProps> = (props) => {
  const palette = useRadarPalette();
  const { shouldUse2DFallback, prefersReducedMotion } = useVisualPrefs();
  const [webglSupported, setWebglSupported] = useState(true);
  const [force2D, setForce2D] = useState(false);
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);

  useEffect(() => {
    setWebglSupported(detectWebGL());
    const onVis = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const waypoints = useMemo(() => normalizeScorecards(props.scorecards), [props.scorecards]);
  const selectedWaypoint = useMemo(() => {
    if (waypoints.length === 0) return null;
    if (props.selectedIterId) {
      return waypoints.find((w) => w.sc.iteration_id === props.selectedIterId) ?? waypoints[waypoints.length - 1];
    }
    return waypoints[waypoints.length - 1];
  }, [waypoints, props.selectedIterId]);

  const use2D = force2D || shouldUse2DFallback || !webglSupported;
  const animateSweep = pageVisible && !prefersReducedMotion;

  return (
    <div className="forge-card" style={{ overflow: "hidden", position: "relative" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "10px 16px",
          borderBottom: "1px solid var(--border-subtle)",
        }}
      >
        <span style={{ fontSize: 12, fontWeight: 600, color: "var(--text-secondary)" }}>
          {props.mode === "quality" && "Quality Radar Instrument"}
          {props.mode === "failures" && "Diagnostic Failure Radar"}
          {props.mode === "route" && "Iteration Navigation Plot"}
        </span>
        <button
          type="button"
          className="forge-btn-secondary"
          style={{ width: 84, padding: "4px 10px", minHeight: 28, fontSize: 11 }}
          onClick={() => setForce2D((v) => !v)}
        >
          {use2D ? "3D Radar" : "2D View"}
        </button>
      </div>

      {use2D ? (
        <Fallback2DRadar
          mode={props.mode}
          scorecard={props.scorecard}
          waypoints={waypoints}
          results={props.results}
          selectedIterId={props.selectedIterId}
          onSelectIteration={props.onSelectIteration}
        />
      ) : (
        <WebGLErrorBoundary
          fallback={
            <Fallback2DRadar
              mode={props.mode}
              scorecard={props.scorecard}
              waypoints={waypoints}
              results={props.results}
              selectedIterId={props.selectedIterId}
              onSelectIteration={props.onSelectIteration}
            />
          }
        >
          <div style={{ width: "100%", height: 320 }}>
            <Suspense fallback={<div className="forge-skeleton" style={{ height: 320 }} />}>
              <Canvas
                frameloop={animateSweep ? "always" : "demand"}
                camera={{ position: [0, 4.4, 3.6], fov: 40 }}
                dpr={[1, 1.5]}
              >
                <ambientLight intensity={0.75} />
                <directionalLight position={[4, 6, 4]} intensity={1.1} />
                <OrbitControls enablePan={false} enableZoom={false} maxPolarAngle={Math.PI / 2.3} minPolarAngle={Math.PI / 5} />
                {props.mode === "quality" && (
                  <QualityRadarScene scorecard={props.scorecard} palette={palette} animateSweep={animateSweep} />
                )}
                {props.mode === "failures" && (
                  <FailureRadarScene results={props.results} palette={palette} animateSweep={animateSweep} />
                )}
                {props.mode === "route" && (
                  <IterationRouteScene
                    waypoints={waypoints}
                    selectedIterId={props.selectedIterId}
                    onSelectIteration={props.onSelectIteration}
                    palette={palette}
                    animateSweep={animateSweep}
                  />
                )}
              </Canvas>
            </Suspense>
          </div>
        </WebGLErrorBoundary>
      )}

      {/* Compact Waypoint Detail Strip outside the Radar (for Iteration Route) */}
      {props.mode === "route" && selectedWaypoint && (
        <div
          style={{
            padding: "10px 16px",
            borderTop: "1px solid var(--border-subtle)",
            backgroundColor: "var(--bg-elevated)",
            display: "flex",
            flexWrap: "wrap",
            gap: 18,
            fontSize: 12,
            color: "var(--text-secondary)",
          }}
        >
          <span>
            <strong style={{ color: "var(--text-primary)" }}>{selectedWaypoint.label}</strong>
          </span>
          <span className="mono">Score: {selectedWaypoint.pctText}</span>
          {selectedWaypoint.deltaPts !== null && (
            <span className="mono" style={{ color: selectedWaypoint.deltaPts >= 0 ? "var(--status-success)" : "var(--accent-crimson)" }}>
              Delta: {selectedWaypoint.deltaPts >= 0 ? `+${selectedWaypoint.deltaPts}` : selectedWaypoint.deltaPts} pts
            </span>
          )}
          <span className="mono">
            Passed: {selectedWaypoint.sc.passed_count}/{selectedWaypoint.sc.total_cases}
          </span>
          {selectedWaypoint.sc.applied_changes && selectedWaypoint.sc.applied_changes.length > 0 && (
            <span>Changes: {selectedWaypoint.sc.applied_changes.length} applied</span>
          )}
        </div>
      )}
    </div>
  );
};
