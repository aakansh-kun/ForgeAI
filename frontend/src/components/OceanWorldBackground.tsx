import React, { useEffect, useLayoutEffect, useRef, useState } from "react";
import { useTheme } from "./ThemeContext";
import { useVisualPrefs } from "./VisualPrefsContext";
import type { DestinationKey } from "./AppShell";

export const SCENE_W = 1920;
export const SCENE_H = 1080;
export const WATERLINE_Y = 668;
export const WATERFALL_CONTACT = { x: 1592, y: 742 };
export const SHIP_CORRIDOR = { xMin: 680, xMax: 1380, yMin: 765, yMax: 838 };

export const WAYPOINTS: { key: DestinationKey | "overview"; label: string; t: number }[] = [
  { key: "overview", label: "Overview", t: 0.04 },
  { key: "forge", label: "Forge", t: 0.14 },
  { key: "agents", label: "Agents", t: 0.36 },
  { key: "evaluations", label: "Evaluations", t: 0.58 },
  { key: "reports", label: "Reports", t: 0.78 },
  { key: "history", label: "History", t: 0.96 },
];

// World-space quadratic Bezier route inside the middle-lower open-ocean corridor (72-76% scene height)
export function evalWorldRoute(t: number): { x: number; y: number; tiltDeg: number } {
  const u = Math.min(1, Math.max(0, t));
  const inv = 1 - u;

  const p0 = { x: 740, y: 808 };
  const p1 = { x: 1045, y: 782 };
  const p2 = { x: 1340, y: 812 };

  const x = inv * inv * p0.x + 2 * inv * u * p1.x + u * u * p2.x;
  const y = inv * inv * p0.y + 2 * inv * u * p1.y + u * u * p2.y;

  const dx = 2 * inv * (p1.x - p0.x) + 2 * u * (p2.x - p1.x);
  const dy = 2 * inv * (p1.y - p0.y) + 2 * u * (p2.y - p1.y);
  const rawAngle = Math.atan2(dy, dx) * (180 / Math.PI);
  const tiltDeg = Math.max(-2.0, Math.min(2.0, rawAngle * 0.16));

  return { x, y, tiltDeg };
}

interface StageCamera {
  scale: number;
  offsetX: number;
  offsetY: number;
  preset: "desktop" | "tablet" | "mobile";
}

function computeStageCamera(vw: number, vh: number): StageCamera {
  const baseScale = Math.max(vw / SCENE_W, vh / SCENE_H);
  if (vw < 768) {
    // Mobile preset: frame open ocean + ship corridor + lighthouse island
    const scaledW = SCENE_W * baseScale;
    const scaledH = SCENE_H * baseScale;
    const focusX = 1160 * baseScale;
    const offsetX = Math.max(vw - scaledW, Math.min(0, vw * 0.52 - focusX));
    const offsetY = (vh - scaledH) * 0.45;
    return { scale: baseScale, offsetX, offsetY, preset: "mobile" };
  }
  if (vw < 1024) {
    // Tablet preset
    const scaledW = SCENE_W * baseScale;
    const scaledH = SCENE_H * baseScale;
    const offsetX = (vw - scaledW) * 0.68;
    const offsetY = (vh - scaledH) * 0.46;
    return { scale: baseScale, offsetX, offsetY, preset: "tablet" };
  }
  // Desktop preset: stable framing, slightly elevated viewpoint exposing foreground corridor
  const scaledW = SCENE_W * baseScale;
  const scaledH = SCENE_H * baseScale;
  const offsetX = (vw - scaledW) * 0.5;
  const offsetY = (vh - scaledH) * 0.48;
  return { scale: baseScale, offsetX, offsetY, preset: "desktop" };
}

interface OceanWorldBackgroundProps {
  shipProgress?: number;
  routeAccent?: boolean;
}

export const OceanWorldBackground: React.FC<OceanWorldBackgroundProps> = ({
  shipProgress = 0.04,
  routeAccent = false,
}) => {
  const { resolved } = useTheme();
  const { prefersReducedMotion, isMobileViewport, shouldUse2DFallback } = useVisualPrefs();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [parallax, setParallax] = useState({ x: 0, y: 0 });
  const [camera, setCamera] = useState<StageCamera>(() =>
    computeStageCamera(window.innerWidth, window.innerHeight)
  );
  const isDay = resolved === "day";
  const reduceAnim = prefersReducedMotion || shouldUse2DFallback;

  const debugMode =
    Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV) &&
    typeof window !== "undefined" &&
    window.location.search.includes("debugOcean=1");

  useLayoutEffect(() => {
    const onResize = () => {
      setCamera(computeStageCamera(window.innerWidth, window.innerHeight));
    };
    onResize();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  // Smoothly interpolated ship progress (initializes directly on mount for hard refresh)
  const [animatedProgress, setAnimatedProgress] = useState<number>(shipProgress);
  const progressRef = useRef<number>(shipProgress);
  const isSailingRef = useRef<boolean>(false);

  useEffect(() => {
    const startVal = progressRef.current;
    const targetVal = shipProgress;
    if (Math.abs(targetVal - startVal) < 0.002 || reduceAnim) {
      progressRef.current = targetVal;
      setAnimatedProgress(targetVal);
      isSailingRef.current = false;
      return;
    }

    let raf = 0;
    const duration = 950;
    const startTime = performance.now();
    isSailingRef.current = true;

    const step = (now: number) => {
      const elapsed = now - startTime;
      const p = Math.min(1, elapsed / duration);
      const eased = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
      const current = startVal + (targetVal - startVal) * eased;
      progressRef.current = current;
      setAnimatedProgress(current);

      if (p < 1) {
        raf = window.requestAnimationFrame(step);
      } else {
        isSailingRef.current = false;
      }
    };

    raf = window.requestAnimationFrame(step);
    return () => {
      if (raf) window.cancelAnimationFrame(raf);
      isSailingRef.current = false;
    };
  }, [shipProgress, reduceAnim]);

  useEffect(() => {
    if (reduceAnim || isMobileViewport) {
      setParallax({ x: 0, y: 0 });
      return;
    }
    const onMove = (e: MouseEvent) => {
      const nx = (e.clientX / window.innerWidth - 0.5) * 2;
      const ny = (e.clientY / window.innerHeight - 0.5) * 2;
      setParallax({ x: nx, y: ny });
    };
    window.addEventListener("mousemove", onMove, { passive: true });
    return () => window.removeEventListener("mousemove", onMove);
  }, [reduceAnim, isMobileViewport]);

  const shipPose = evalWorldRoute(animatedProgress);
  const shipPoseRef = useRef(shipPose);
  shipPoseRef.current = shipPose;

  // World-space water canvas (960x540 internal buffer mapped to 1920x1080 stage for crisp performance)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const CW = 960;
    const CH = 540;
    canvas.width = CW;
    canvas.height = CH;
    const sx = CW / SCENE_W;
    const sy = CH / SCENE_H;

    let rafId = 0;

    const drawFrame = (timeMs: number) => {
      const t = reduceAnim ? 0 : timeMs * 0.00072;
      ctx.clearRect(0, 0, CW, CH);

      const waterTop = WATERLINE_Y * sy;
      const waterH = CH - waterTop;

      // 1. Fresnel horizon reflection -> deeper foreground ocean
      const grad = ctx.createLinearGradient(0, waterTop, 0, CH);
      if (isDay) {
        grad.addColorStop(0, "rgba(118, 186, 222, 0.34)");
        grad.addColorStop(0.18, "rgba(32, 118, 168, 0.64)");
        grad.addColorStop(0.6, "rgba(11, 72, 118, 0.86)");
        grad.addColorStop(1, "rgba(5, 36, 66, 0.95)");
      } else {
        grad.addColorStop(0, "rgba(28, 62, 108, 0.38)");
        grad.addColorStop(0.2, "rgba(12, 34, 68, 0.74)");
        grad.addColorStop(0.62, "rgba(6, 19, 42, 0.92)");
        grad.addColorStop(1, "rgba(3, 10, 22, 0.98)");
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, waterTop, CW, waterH);

      // 2. Preserved irregular swell bands
      const swellCount = isMobileViewport ? 5 : 9;
      for (let s = 0; s < swellCount; s++) {
        const norm = s / swellCount;
        const yBase = waterTop + 6 + Math.pow(norm, 1.35) * (waterH - 12);
        const swellAmp = 1.4 + norm * 3.0;
        const step = isMobileViewport ? 22 : 12;

        ctx.beginPath();
        ctx.moveTo(0, yBase);
        for (let x = 0; x <= CW + step; x += step) {
          const wave1 = Math.sin(x * (0.011 - norm * 0.003) + t * (0.6 + norm * 0.4) + s * 1.7) * swellAmp;
          const wave2 = Math.cos(x * 0.024 - t * 0.45 + s * 2.3) * (swellAmp * 0.45);
          ctx.lineTo(x, yBase + wave1 + wave2);
        }
        ctx.strokeStyle = isDay
          ? `rgba(186, 230, 253, ${0.08 + norm * 0.12})`
          : `rgba(125, 211, 252, ${0.04 + norm * 0.07})`;
        ctx.lineWidth = 0.7 + norm * 0.8;
        ctx.stroke();
      }

      // 3. Irregular Sun / Moon Glitter Fragments (vary size, brightness, lifetime, orientation)
      const reflX = 1410 * sx;
      const glintCount = isMobileViewport ? 48 : 190;
      for (let i = 0; i < glintCount; i++) {
        const norm = (i % 42) / 42;
        const py = waterTop + 5 + Math.pow(norm, 1.22) * (waterH - 12);
        const lifetime = Math.sin(t * (1.2 + (i % 5) * 0.25) + i * 0.73);
        if (lifetime < (isDay ? -0.1 : 0.08)) continue;

        const pathSpread = (isDay ? 16 : 9) + norm * (isDay ? 78 : 42);
        const pseudoRand = Math.sin(i * 12.9898) * 43758.5453;
        const frac = pseudoRand - Math.floor(pseudoRand) - 0.5;
        const gx = reflX + frac * pathSpread + Math.sin(py * 0.16 + t * 1.5) * (3.5 + norm * 8.5);
        const gw = (1.4 + (i % 4) * 0.9 + norm * 6.5) * (0.55 + 0.45 * lifetime);
        const gh = 0.7 + (i % 3) * 0.35;
        const alpha = (isDay ? 0.34 : 0.22) * (1 - norm * 0.65) * Math.max(0.2, lifetime);

        ctx.save();
        ctx.translate(gx, py);
        ctx.rotate(Math.sin(i * 1.7 + t) * 0.14);
        ctx.fillStyle = isDay ? `rgba(255, 251, 230, ${alpha})` : `rgba(204, 232, 255, ${alpha})`;
        ctx.fillRect(-gw * 0.5, -gh * 0.5, gw, gh);
        ctx.restore();
      }

      // 3b. Subtle dynamic water-reflected light near lower wet coastal rocks & waterfall sparkle
      const rockPulse = 0.07 + 0.05 * Math.sin(t * 1.4);
      ctx.fillStyle = isDay
        ? `rgba(186, 230, 253, ${rockPulse})`
        : `rgba(125, 211, 252, ${rockPulse * 0.6})`;
      ctx.beginPath();
      ctx.ellipse(1480 * sx, 760 * sy, 75 * sx, 8 * sy, -0.08, 0, Math.PI * 2);
      ctx.fill();

      // 4. Waterfall Base Contact Foam, Mist & Expanding Ripples (world-space)
      const wfX = WATERFALL_CONTACT.x * sx;
      const wfY = WATERFALL_CONTACT.y * sy;
      const wfMist = ctx.createRadialGradient(wfX, wfY, 2, wfX, wfY, isMobileViewport ? 20 : 32);
      wfMist.addColorStop(0, isDay ? "rgba(255, 255, 255, 0.48)" : "rgba(186, 230, 253, 0.28)");
      wfMist.addColorStop(0.55, isDay ? "rgba(224, 242, 254, 0.2)" : "rgba(125, 211, 252, 0.11)");
      wfMist.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = wfMist;
      ctx.beginPath();
      ctx.ellipse(wfX, wfY, isMobileViewport ? 22 : 34, 9, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let r = 0; r < 2; r++) {
        const phase = (t * 0.8 + r * 0.5) % 1;
        const rx = 10 + phase * 22;
        const ry = 2.5 + phase * 4.5;
        ctx.strokeStyle = isDay
          ? `rgba(255, 255, 255, ${(1 - phase) * 0.28})`
          : `rgba(186, 230, 253, ${(1 - phase) * 0.16})`;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.ellipse(wfX, wfY + 2, rx, ry, 0, 0, Math.PI * 2);
        ctx.stroke();
      }

      // 5. Synchronized Ship Contact Shadow, Wake & Broken Reflection (world-space)
      const pose = shipPoseRef.current;
      const shipX = pose.x * sx;
      const waterlineY = pose.y * sy;
      const shipW = 186 * sx;
      const wakeBoost = isSailingRef.current ? 1.5 : 1.0;

      const contactGrad = ctx.createRadialGradient(shipX, waterlineY + 1, 2, shipX, waterlineY + 1, shipW * 0.55);
      contactGrad.addColorStop(0, isDay ? "rgba(4, 24, 46, 0.44)" : "rgba(2, 6, 16, 0.56)");
      contactGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
      ctx.fillStyle = contactGrad;
      ctx.beginPath();
      ctx.ellipse(shipX, waterlineY + 1, shipW * 0.5, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();

      for (let w = 0; w < 2; w++) {
        const wakeOffset = w * 3;
        const wakeAlpha = Math.min(0.45, (isDay ? 0.28 : 0.15) * wakeBoost * (1 - w * 0.4));
        ctx.strokeStyle = isDay ? `rgba(245, 250, 255, ${wakeAlpha})` : `rgba(186, 230, 253, ${wakeAlpha})`;
        ctx.lineWidth = (0.95 - w * 0.3) * (isSailingRef.current ? 1.15 : 1);
        ctx.beginPath();
        ctx.moveTo(shipX + shipW * 0.42, waterlineY + wakeOffset);
        ctx.quadraticCurveTo(
          shipX - shipW * 0.15,
          waterlineY + 3 + Math.sin(t * 1.7 + w) * 1.3 + wakeOffset,
          shipX - shipW * (0.72 * wakeBoost),
          waterlineY + 7 + w * 2.5 + Math.cos(t * 1.3 + w) * 1.4
        );
        ctx.stroke();
      }

      const bowX = shipX + shipW * 0.44;
      ctx.fillStyle = isDay
        ? `rgba(255, 255, 255, ${0.34 * wakeBoost})`
        : `rgba(186, 230, 253, ${0.2 * wakeBoost})`;
      ctx.beginPath();
      ctx.ellipse(bowX, waterlineY + 0.5, 5.5 + Math.sin(t * 2) * 1.1, 1.3, -0.1, 0, Math.PI * 2);
      ctx.fill();

      const reflRows = isMobileViewport ? 5 : 10;
      for (let r = 0; r < reflRows; r++) {
        const norm = r / reflRows;
        const ry = waterlineY + 4 + r * 2.6;
        const disp = Math.sin(t * 1.9 + r * 0.9) * (2 + norm * 4);
        const rw = shipW * (0.62 - norm * 0.34);

        ctx.fillStyle = isDay ? `rgba(12, 30, 52, ${0.22 - norm * 0.16})` : `rgba(4, 10, 24, ${0.32 - norm * 0.22})`;
        ctx.fillRect(shipX - rw * 0.5 + disp, ry, rw, 1.4);

        if (!isDay && r < 6) {
          const lanternX = shipX - shipW * 0.25 + Math.sin(t * 2.1 + r) * 2.2;
          ctx.fillStyle = `rgba(251, 191, 36, ${0.28 - r * 0.04})`;
          ctx.fillRect(lanternX, ry, 8 - r * 0.9, 1.2);
        }
      }

      if (!reduceAnim && !document.hidden) {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    const startOrStop = () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      if (reduceAnim || document.hidden) {
        drawFrame(0);
      } else {
        rafId = window.requestAnimationFrame(drawFrame);
      }
    };

    startOrStop();
    document.addEventListener("visibilitychange", startOrStop);

    return () => {
      document.removeEventListener("visibilitychange", startOrStop);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [isDay, isMobileViewport, reduceAnim]);

  const worldDaySrc = isMobileViewport ? "/assets/world-day-mobile.webp" : "/assets/world-day.webp";
  const worldNightSrc = isMobileViewport ? "/assets/world-night-mobile.webp" : "/assets/world-night.webp";

  return (
    <div
      aria-hidden="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 0,
        pointerEvents: "none",
        overflow: "hidden",
      }}
    >
      {/* Master Shared-Coordinate 1920x1080 OceanStage */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          width: SCENE_W,
          height: SCENE_H,
          transformOrigin: "0 0",
          transform: `translate3d(${camera.offsetX + parallax.x * 3}px, ${camera.offsetY + parallax.y * 2}px, 0) scale(${camera.scale})`,
          transition: "transform 0.35s ease-out",
        }}
      >
        {/* Z0-Z5: Environment Artwork (1920x1080 world space) */}
        <img
          src={worldDaySrc}
          alt=""
          decoding="async"
          style={{
            position: "absolute",
            inset: 0,
            width: SCENE_W,
            height: SCENE_H,
            objectFit: "fill",
            opacity: isDay ? 1 : 0,
            transition: "opacity 0.95s ease",
          }}
        />
        <img
          src={worldNightSrc}
          alt=""
          decoding="async"
          style={{
            position: "absolute",
            inset: 0,
            width: SCENE_W,
            height: SCENE_H,
            objectFit: "fill",
            opacity: isDay ? 0 : 1,
            transition: "opacity 0.95s ease",
          }}
        />

        {/* Z7-Z8: Real Coastline-Masked Animated Ocean Canvas (1920x1080 world space) */}
        <canvas
          ref={canvasRef}
          style={{
            position: "absolute",
            inset: 0,
            width: SCENE_W,
            height: SCENE_H,
            maskImage: "url(/assets/ocean-mask.webp)",
            WebkitMaskImage: "url(/assets/ocean-mask.webp)",
            maskSize: "100% 100%",
            WebkitMaskSize: "100% 100%",
            maskRepeat: "no-repeat",
            WebkitMaskRepeat: "no-repeat",
          }}
        />

        {/* Z10: World-Space Bezier Route inside Lower Open-Ocean Corridor */}
        <svg
          viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
          style={{
            position: "absolute",
            inset: 0,
            width: SCENE_W,
            height: SCENE_H,
            opacity: routeAccent ? (isDay ? 0.38 : 0.34) : isDay ? 0.2 : 0.18,
            transition: "opacity 0.6s ease",
          }}
        >
          <path
            d="M 740 808 Q 1045 782 1340 812"
            fill="none"
            stroke={isDay ? "#0d9488" : "#38bdf8"}
            strokeWidth="2"
            strokeDasharray="6 10"
          />
          {WAYPOINTS.filter((w) => w.key !== "overview").map((wp) => {
            const pt = evalWorldRoute(wp.t);
            return (
              <circle
                key={wp.key}
                cx={pt.x}
                cy={pt.y}
                r="4"
                fill="none"
                stroke={isDay ? "#0d9488" : "#7dd3fc"}
                strokeWidth="1.6"
              />
            );
          })}
        </svg>

        {/* Z6: One Persistent Ship positioned in World Space (~25% larger, crisp silhouette) */}
        <div
          style={{
            position: "absolute",
            left: shipPose.x,
            top: shipPose.y,
            width: 192,
            transform: `translate(-50%, -90%) rotate(${shipPose.tiltDeg}deg)`,
            animation: reduceAnim ? "none" : "forgeShipRock 6.5s ease-in-out infinite",
            zIndex: 2,
          }}
        >
          <div style={{ position: "relative", width: "100%", aspectRatio: "560 / 435" }}>
            <img
              src="/assets/ship-day.webp"
              alt=""
              decoding="async"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "contain",
                opacity: isDay ? 1 : 0,
                transition: "opacity 0.95s ease",
                filter: "contrast(1.07) saturate(1.04) drop-shadow(0 6px 12px rgba(8, 25, 48, 0.34))",
              }}
            />
            <img
              src="/assets/ship-night.webp"
              alt=""
              decoding="async"
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                objectFit: "contain",
                opacity: isDay ? 0 : 1,
                transition: "opacity 0.95s ease",
                filter: "contrast(1.08) brightness(1.06) drop-shadow(0 6px 14px rgba(2, 6, 18, 0.6))",
              }}
            />
            {/* Subtle blue ocean bounce light on lower hull */}
            <div
              style={{
                position: "absolute",
                left: "12%",
                right: "10%",
                bottom: "4%",
                height: "24%",
                background: isDay
                  ? "radial-gradient(ellipse at center bottom, rgba(56, 189, 248, 0.16), transparent 72%)"
                  : "radial-gradient(ellipse at center bottom, rgba(56, 189, 248, 0.1), transparent 72%)",
                pointerEvents: "none",
              }}
            />
          </div>
        </div>

        {/* DEV-ONLY OceanStage Debug Overlay (?debugOcean=1) */}
        {debugMode && (
          <svg
            viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}
            style={{ position: "absolute", inset: 0, width: SCENE_W, height: SCENE_H, zIndex: 99 }}
          >
            <rect x="2" y="2" width={SCENE_W - 4} height={SCENE_H - 4} fill="none" stroke="#22d3ee" strokeWidth="3" />
            <line x1="0" y1={WATERLINE_Y} x2={SCENE_W} y2={WATERLINE_Y} stroke="#f59e0b" strokeWidth="2" strokeDasharray="10 6" />
            <text x="24" y={WATERLINE_Y - 10} fill="#f59e0b" fontSize="18" fontFamily="monospace">
              WATERLINE_Y = {WATERLINE_Y}
            </text>
            <rect
              x={SHIP_CORRIDOR.xMin}
              y={SHIP_CORRIDOR.yMin}
              width={SHIP_CORRIDOR.xMax - SHIP_CORRIDOR.xMin}
              height={SHIP_CORRIDOR.yMax - SHIP_CORRIDOR.yMin}
              fill="rgba(56, 189, 248, 0.12)"
              stroke="#38bdf8"
              strokeWidth="2"
              strokeDasharray="8 6"
            />
            <circle cx={WATERFALL_CONTACT.x} cy={WATERFALL_CONTACT.y} r="14" fill="none" stroke="#34d399" strokeWidth="3" />
            {WAYPOINTS.map((wp) => {
              const pt = evalWorldRoute(wp.t);
              return (
                <g key={wp.key}>
                  <circle cx={pt.x} cy={pt.y} r="7" fill="#fb7185" />
                  <text x={pt.x} y={pt.y - 14} fill="#fff" fontSize="14" fontFamily="monospace" textAnchor="middle">
                    {wp.label}
                  </text>
                </g>
              );
            })}
            <circle cx={shipPose.x} cy={shipPose.y} r="11" fill="none" stroke="#facc15" strokeWidth="3" />
          </svg>
        )}
      </div>

      {/* Z9: Localized Readability Scrim */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "var(--content-scrim)",
          transition: "background 0.95s ease",
        }}
      />

      <style>{`
        @keyframes forgeShipRock {
          0%, 100% { transform: translate(-50%, -90%) translateY(0px) rotate(-0.4deg); }
          50% { transform: translate(-50%, -90%) translateY(-2.5px) rotate(0.5deg); }
        }
      `}</style>
    </div>
  );
};
