import React, { Component, Suspense, useEffect, useMemo, useState } from "react";
import { Canvas, useFrame } from "@react-three/fiber";
import { Html, Line, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { CoreGraphState, CoreNodeId, CoreNodeState, CoreNodeStatus } from "../lib/agentCoreMapping";
import { useTheme } from "./ThemeContext";
import { useVisualPrefs } from "./VisualPrefsContext";

interface HolographicVoyageMapProps {
  graph: CoreGraphState;
  selectedNodeId: CoreNodeId | null;
  onSelectNode: (id: CoreNodeId) => void;
  reducedMotion?: boolean;
  isMobile?: boolean;
  fallback2D?: React.ReactNode;
}

class VoyageErrorBoundary extends Component<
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

const ISLAND_META: Record<CoreNodeId, { name: string; pos: [number, number, number]; radius: number }> = {
  documents: { name: "Knowledge Archipelago", pos: [-3.1, 0, -1.0], radius: 0.44 },
  requirements: { name: "Requirements Port", pos: [-2.0, 0, -0.3], radius: 0.34 },
  rag: { name: "Groundability Reef", pos: [-0.95, 0, 0.45], radius: 0.4 },
  agent_core: { name: "Agent Foundry", pos: [0.25, 0, -0.2], radius: 0.52 },
  tools: { name: "Tools Outpost", pos: [0.3, 0, -1.55], radius: 0.3 },
  evaluations: { name: "Evaluation Atoll", pos: [1.55, 0, 0.35], radius: 0.42 },
  judge: { name: "Judge Beacon", pos: [2.4, 0, -0.55], radius: 0.3 },
  optimizer: { name: "Optimizer Island", pos: [3.0, 0, 0.75], radius: 0.38 },
};

const ROUTE_ORDER: CoreNodeId[] = [
  "documents",
  "requirements",
  "rag",
  "agent_core",
  "evaluations",
  "judge",
  "optimizer",
];

function statusColor(status: CoreNodeStatus): string {
  switch (status) {
    case "completed":
      return "#2dd4bf";
    case "running":
      return "#38bdf8";
    case "warning":
      return "#fbbf24";
    case "failed":
      return "#fb7185";
    default:
      return "#475569";
  }
}

const HydrographicChartBase: React.FC<{ animateScan: boolean; isDay: boolean }> = ({
  animateScan,
  isDay,
}) => {
  const scanRef = React.useRef<THREE.Mesh>(null);
  useFrame((_, delta) => {
    if (animateScan && scanRef.current) {
      scanRef.current.rotation.z -= delta * 0.22;
    }
  });

  const compassTicks = useMemo(() => {
    const segs: [[number, number, number], [number, number, number]][] = [];
    for (let i = 0; i < 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      const rIn = i % 3 === 0 ? 3.55 : 3.68;
      const rOut = 3.8;
      segs.push([
        [Math.cos(a) * rIn, 0.008, Math.sin(a) * rIn - 0.15],
        [Math.cos(a) * rOut, 0.008, Math.sin(a) * rOut - 0.15],
      ]);
    }
    return segs;
  }, []);

  return (
    <group>
      {/* Translucent Marine-Glass Hydrographic Chart Surface */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.02, -0.15]}>
        <circleGeometry args={[3.95, 72]} />
        <meshStandardMaterial
          color={isDay ? "#0b2840" : "#061526"}
          transparent
          opacity={0.92}
          roughness={0.32}
          metalness={0.22}
        />
      </mesh>
      {/* Bathymetric Depth Contours */}
      {[1.1, 2.0, 2.95, 3.8].map((r) => (
        <mesh key={r} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.006, -0.15]}>
          <ringGeometry args={[r - 0.014, r, 72]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.18} side={THREE.DoubleSide} />
        </mesh>
      ))}
      {compassTicks.map((seg, i) => (
        <Line key={i} points={seg} color="#38bdf8" transparent opacity={0.28} lineWidth={1} />
      ))}
      {/* Restrained Holographic Scan */}
      <mesh ref={scanRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -0.15]}>
        <ringGeometry args={[0.25, 3.78, 36, 1, 0, Math.PI / 7]} />
        <meshBasicMaterial color="#2dd4bf" transparent opacity={0.07} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
};

const RoutePulse: React.FC<{ points: [number, number, number][]; animate: boolean }> = ({
  points,
  animate,
}) => {
  const dotRef = React.useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => {
    if (!animate || !dotRef.current || points.length < 2) return;
    const t = (clock.getElapsedTime() * 0.12) % 1;
    const scaled = t * (points.length - 1);
    const idx = Math.floor(scaled);
    const frac = scaled - idx;
    const a = points[idx];
    const b = points[Math.min(points.length - 1, idx + 1)];
    dotRef.current.position.set(
      a[0] + (b[0] - a[0]) * frac,
      a[1] + 0.03,
      a[2] + (b[2] - a[2]) * frac
    );
  });

  if (!animate) return null;
  return (
    <mesh ref={dotRef}>
      <sphereGeometry args={[0.045, 12, 12]} />
      <meshBasicMaterial color="#7dd3fc" />
    </mesh>
  );
};

const IslandLandform: React.FC<{
  node: CoreNodeState;
  meta: { name: string; pos: [number, number, number]; radius: number };
  selected: boolean;
  onSelect: () => void;
  animate: boolean;
}> = ({ node, meta, selected, onSelect, animate }) => {
  const ringRef = React.useRef<THREE.Mesh>(null);
  const color = statusColor(node.status);
  const isRunning = node.status === "running";
  const isWarn = node.status === "warning" || node.status === "failed";
  const isFoundry = node.id === "agent_core";

  useFrame(({ clock }) => {
    if (!animate || !ringRef.current) return;
    if (isRunning || selected || isFoundry) {
      ringRef.current.rotation.z = clock.getElapsedTime() * (isFoundry ? 0.35 : 0.6);
    }
  });

  return (
    <group position={meta.pos}>
      {/* Layered Topographic Contour Silhouettes (subtle elevation, no primitive cubes/spheres) */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        position={[0, 0.012, 0]}
        onClick={(e) => {
          e.stopPropagation();
          onSelect();
        }}
      >
        <ringGeometry args={[meta.radius * 0.86, meta.radius, 7]} />
        <meshBasicMaterial color={color} transparent opacity={node.status === "waiting" ? 0.3 : 0.72} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.055, 0]}>
        <ringGeometry args={[meta.radius * 0.54, meta.radius * 0.68, 7]} />
        <meshBasicMaterial color={color} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.1, 0]}>
        <circleGeometry args={[meta.radius * 0.36, 7]} />
        <meshStandardMaterial
          color={color}
          emissive={color}
          emissiveIntensity={selected ? 0.65 : node.status === "waiting" ? 0.1 : 0.35}
          transparent
          opacity={0.45}
        />
      </mesh>

      {/* Knowledge Archipelago: surrounding source contacts */}
      {node.id === "documents" &&
        [
          [-0.5, -0.35],
          [0.45, -0.4],
          [-0.38, 0.42],
        ].map(([ox, oz], idx) => (
          <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={[ox, 0.02, oz]}>
            <ringGeometry args={[0.08, 0.13, 6]} />
            <meshBasicMaterial color={color} transparent opacity={0.6} side={THREE.DoubleSide} />
          </mesh>
        ))}

      {/* Tools Outpost: docked tool contacts */}
      {node.id === "tools" &&
        [
          [-0.36, 0.15],
          [0.36, 0.15],
        ].map(([ox, oz], idx) => (
          <mesh key={idx} rotation={[-Math.PI / 2, 0, 0]} position={[ox, 0.02, oz]}>
            <ringGeometry args={[0.06, 0.1, 4]} />
            <meshBasicMaterial color="#2dd4bf" transparent opacity={0.65} side={THREE.DoubleSide} />
          </mesh>
        ))}

      {/* Groundability Reef: shallow hazard contour */}
      {node.id === "rag" && isWarn && (
        <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.015, 0]}>
          <ringGeometry args={[meta.radius * 1.15, meta.radius * 1.24, 16]} />
          <meshBasicMaterial color="#fbbf24" transparent opacity={0.68} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* Agent Foundry / Active Rotating Ring */}
      {(isFoundry || isRunning || selected) && (
        <mesh ref={ringRef} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
          <ringGeometry args={[meta.radius * 1.12, meta.radius * 1.19, 24, 1, 0, Math.PI * 1.4]} />
          <meshBasicMaterial color={color} transparent opacity={0.6} side={THREE.DoubleSide} />
        </mesh>
      )}

      <Html position={[0, 0.28, 0]} center>
        <button
          type="button"
          onClick={onSelect}
          className="mono"
          style={{
            cursor: "pointer",
            padding: "2px 7px",
            borderRadius: 5,
            background: selected ? "rgba(56, 189, 248, 0.24)" : "rgba(7, 20, 38, 0.9)",
            color: "#eaf2fb",
            border: `1px solid ${selected ? "#38bdf8" : "rgba(148, 185, 224, 0.25)"}`,
            fontSize: 9.5,
            fontWeight: selected ? 700 : 500,
            whiteSpace: "nowrap",
          }}
        >
          {meta.name}
        </button>
      </Html>
    </group>
  );
};

export const HolographicVoyageMap: React.FC<HolographicVoyageMapProps> = ({
  graph,
  selectedNodeId,
  onSelectNode,
  reducedMotion = false,
  isMobile = false,
  fallback2D,
}) => {
  const { resolved } = useTheme();
  const { shouldUse2DFallback } = useVisualPrefs();
  const [pageVisible, setPageVisible] = useState(() => !document.hidden);

  useEffect(() => {
    const onVis = () => setPageVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, []);

  const nodeMap = useMemo(() => {
    const m = new Map<CoreNodeId, CoreNodeState>();
    for (const n of graph.nodes) m.set(n.id, n);
    return m;
  }, [graph.nodes]);

  const routePoints = useMemo(() => {
    return ROUTE_ORDER.map((id) => {
      const p = ISLAND_META[id].pos;
      return [p[0], 0.08, p[2]] as [number, number, number];
    });
  }, []);

  const animate = pageVisible && !reducedMotion;

  if (shouldUse2DFallback || isMobile) {
    return <>{fallback2D}</>;
  }

  return (
    <div
      className="forge-card"
      style={{
        overflow: "hidden",
        backgroundColor: resolved === "day" ? "rgba(11, 28, 48, 0.94)" : "rgba(7, 17, 32, 0.94)",
        borderColor: "var(--border-strong)",
      }}
    >
      <div
        style={{
          padding: "8px 14px",
          borderBottom: "1px solid rgba(148, 185, 224, 0.16)",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          fontSize: 11.5,
          color: "#cbd5e1",
        }}
      >
        <span className="mono" style={{ fontWeight: 600, color: "#38bdf8" }}>
          HOLOGRAPHIC VOYAGE MAP
        </span>
        <span className="mono" style={{ fontSize: 10.5, opacity: 0.75 }}>
          Click an island to inspect
        </span>
      </div>

      <VoyageErrorBoundary fallback={<>{fallback2D}</>}>
        <div style={{ width: "100%", height: 310 }}>
          <Suspense fallback={<div className="forge-skeleton" style={{ height: 310 }} />}>
            <Canvas
              frameloop={animate ? "always" : "demand"}
              camera={{ position: [0, 4.3, 5.1], fov: 39 }}
              dpr={[1, 1.5]}
            >
              <ambientLight intensity={0.75} />
              <directionalLight position={[4, 6, 4]} intensity={1.1} />
              <OrbitControls
                enablePan={true}
                enableZoom={true}
                minDistance={4}
                maxDistance={9.5}
                maxPolarAngle={Math.PI / 2.25}
                minPolarAngle={Math.PI / 5.2}
              />

              <HydrographicChartBase animateScan={animate} isDay={resolved === "day"} />

              <Line points={routePoints} color="#38bdf8" lineWidth={1.8} transparent opacity={0.78} />
              <RoutePulse points={routePoints} animate={animate} />

              <Line
                points={[
                  [ISLAND_META.agent_core.pos[0], 0.08, ISLAND_META.agent_core.pos[2]],
                  [ISLAND_META.tools.pos[0], 0.08, ISLAND_META.tools.pos[2]],
                ]}
                color="#2dd4bf"
                lineWidth={1.4}
                transparent
                opacity={0.65}
              />

              {nodeMap.get("optimizer")?.status !== "waiting" && (
                <Line
                  points={[
                    [ISLAND_META.optimizer.pos[0], 0.12, ISLAND_META.optimizer.pos[2]],
                    [1.6, 0.32, 1.45],
                    [ISLAND_META.agent_core.pos[0], 0.12, ISLAND_META.agent_core.pos[2]],
                  ]}
                  color="#fbbf24"
                  lineWidth={1.3}
                  transparent
                  opacity={0.65}
                />
              )}

              {graph.nodes.map((n) => {
                const meta = ISLAND_META[n.id];
                if (!meta) return null;
                return (
                  <IslandLandform
                    key={n.id}
                    node={n}
                    meta={meta}
                    selected={selectedNodeId === n.id}
                    onSelect={() => onSelectNode(n.id)}
                    animate={animate}
                  />
                );
              })}
            </Canvas>
          </Suspense>
        </div>
      </VoyageErrorBoundary>
    </div>
  );
};
