import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  Activity,
  Command,
  Database,
  Menu,
  Monitor,
  Moon,
  Settings,
  Sun,
  X,
} from "lucide-react";
import { BrandMark } from "./BrandMark";
import { OceanWorldBackground, WAYPOINTS } from "./OceanWorldBackground";
import { CommandPalette } from "./CommandPalette";
import { useTheme } from "./ThemeContext";
import { useVisualPrefs } from "./VisualPrefsContext";
import type { ProviderStatus } from "../types/api";

interface AppShellProps {
  providers: ProviderStatus[];
  backendOnline: boolean;
}

export type DestinationKey = "forge" | "agents" | "evaluations" | "reports" | "history";

const primaryNav: { key: DestinationKey; to: string; label: string; routeProgress: number }[] = [
  { key: "forge", to: "/forge", label: "Forge", routeProgress: 0.16 },
  { key: "agents", to: "/agents", label: "Agents", routeProgress: 0.36 },
  { key: "evaluations", to: "/evaluations", label: "Evaluations", routeProgress: 0.56 },
  { key: "reports", to: "/reports", label: "Reports", routeProgress: 0.76 },
  { key: "history", to: "/history", label: "History", routeProgress: 0.94 },
];

const utilityNav = [
  { to: "/knowledge", label: "RAG Inspector", icon: Database },
  { to: "/factory-run", label: "Run Inspector", icon: Activity },
  { to: "/settings", label: "Settings", icon: Settings },
];

function resolveDestination(pathname: string): DestinationKey | null {
  if (pathname.startsWith("/forge")) return "forge";
  if (pathname.startsWith("/agents")) return "agents";
  if (pathname.startsWith("/evaluations")) return "evaluations";
  if (pathname.startsWith("/reports")) return "reports";
  if (pathname.startsWith("/history")) return "history";
  return null;
}

export const AppShell: React.FC<AppShellProps> = ({ backendOnline }) => {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [utilitiesOpen, setUtilitiesOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const location = useLocation();
  const { preference, cycleTheme } = useTheme();
  const { prefersReducedMotion } = useVisualPrefs();

  const navRef = useRef<HTMLElement | null>(null);
  const itemRefs = useRef<Record<string, HTMLAnchorElement | null>>({});
  const utilitiesRef = useRef<HTMLDivElement | null>(null);

  const [marker, setMarker] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });
  const [hasInteracted, setHasInteracted] = useState(false);

  // Single source of truth for top navigation + background ship route position
  const activeDestination = resolveDestination(location.pathname);
  const activeNavItem = primaryNav.find((item) => item.key === activeDestination) ?? null;
  const activeWaypoint = WAYPOINTS.find((w) => w.key === (activeDestination ?? "overview"));
  const shipProgress = activeWaypoint ? activeWaypoint.t : 0.04;
  const routeAccent = activeDestination === "evaluations" || activeDestination === "reports";

  const measureActiveMarker = useCallback(() => {
    const navEl = navRef.current;
    if (!navEl || !activeNavItem) {
      setMarker((prev) => (prev.ready ? { left: 0, width: 0, ready: false } : prev));
      return;
    }
    const targetEl = itemRefs.current[activeNavItem.key];
    if (!targetEl) return;

    const navRect = navEl.getBoundingClientRect();
    const itemRect = targetEl.getBoundingClientRect();
    setMarker({
      left: itemRect.left - navRect.left,
      width: itemRect.width,
      ready: true,
    });
  }, [activeNavItem]);

  useLayoutEffect(() => {
    measureActiveMarker();
  }, [measureActiveMarker]);

  useEffect(() => {
    const navEl = navRef.current;
    if (!navEl) return;

    const observer = new ResizeObserver(() => measureActiveMarker());
    observer.observe(navEl);
    window.addEventListener("resize", measureActiveMarker);
    document.fonts?.ready?.then(() => measureActiveMarker());

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureActiveMarker);
    };
  }, [measureActiveMarker]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if (e.key === "Escape") {
        setUtilitiesOpen(false);
        setMobileOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (!utilitiesOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (utilitiesRef.current && !utilitiesRef.current.contains(e.target as Node)) {
        setUtilitiesOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [utilitiesOpen]);

  useEffect(() => {
    if (!mobileOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [mobileOpen]);

  useEffect(() => {
    setUtilitiesOpen(false);
    setMobileOpen(false);
  }, [location.pathname]);

  const ThemeIcon = preference === "day" ? Sun : preference === "night" ? Moon : Monitor;
  const themeLabel = preference === "day" ? "Day" : preference === "night" ? "Night" : "System";

  return (
    <div className="forge-app-shell" style={{ minHeight: "100dvh", position: "relative", display: "flex", flexDirection: "column" }}>
      {/* Z-0 to Z-10: Persistent Synchronized 2.5D Ocean World */}
      <OceanWorldBackground shipProgress={shipProgress} routeAccent={routeAccent} />

      {/* Z-70: Command Palette */}
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />

      {/* Z-40: Stable 3-Zone CSS Grid Header (1fr auto 1fr — zero layout shift) */}
      <header
        className="forge-header-grid"
        style={{
          position: "sticky",
          top: 0,
          zIndex: 40,
          height: 60,
          borderBottom: "1px solid var(--border-subtle)",
          backgroundColor: "var(--bg-surface)",
          boxShadow: "var(--shadow-sm), var(--highlight-top)",
          backdropFilter: "blur(10px)",
          display: "grid",
          gridTemplateColumns: "1fr auto 1fr",
          alignItems: "center",
          padding: "0 20px",
          gap: 12,
          transition: "background-color 0.7s ease, border-color 0.7s ease, box-shadow 0.7s ease",
        }}
      >
        {/* Left: Brand */}
        <div style={{ justifySelf: "start" }}>
          <Link to="/" onClick={() => setHasInteracted(true)} style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
            <BrandMark size={26} />
            <span style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.14em" }}>
              FORGEAI
            </span>
          </Link>
        </div>

        {/* Center: Primary Navigation */}
        <nav
          ref={navRef}
          aria-label="Primary Navigation"
          className="forge-desktop-nav"
          style={{ position: "relative", display: "flex", alignItems: "center", gap: 26, height: 60, justifySelf: "center" }}
        >
          <span
            aria-hidden="true"
            style={{
              position: "absolute",
              left: 6,
              right: 6,
              bottom: 6,
              height: 1,
              backgroundColor: "var(--border-subtle)",
              pointerEvents: "none",
            }}
          />

          {primaryNav.map((item) => {
            const active = activeDestination === item.key;
            return (
              <NavLink
                key={item.key}
                ref={(el) => {
                  itemRefs.current[item.key] = el;
                }}
                to={item.to}
                onClick={() => setHasInteracted(true)}
                style={{
                  position: "relative",
                  padding: "16px 2px 20px",
                  fontSize: 13.5,
                  fontWeight: active ? 600 : 500,
                  color: active ? "var(--text-primary)" : "var(--text-secondary)",
                  transition: "color 0.2s ease",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  whiteSpace: "nowrap",
                }}
              >
                <span>{item.label}</span>
                <span
                  aria-hidden="true"
                  style={{
                    position: "absolute",
                    bottom: 4,
                    width: 4,
                    height: 4,
                    borderRadius: "9999px",
                    backgroundColor: active ? "var(--accent-cyan)" : "var(--text-muted)",
                    opacity: active ? 0 : 0.45,
                  }}
                />
              </NavLink>
            );
          })}

          {marker.ready && (
            <motion.div
              aria-hidden="true"
              initial={false}
              animate={{ x: marker.left, width: marker.width }}
              transition={{
                duration: prefersReducedMotion || !hasInteracted ? 0 : 0.28,
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{
                position: "absolute",
                bottom: 0,
                left: 0,
                height: 12,
                pointerEvents: "none",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <span
                style={{
                  width: 9,
                  height: 9,
                  borderRadius: "9999px",
                  border: "2px solid var(--accent-cyan)",
                  backgroundColor: "var(--bg-surface-solid)",
                  boxShadow: "0 0 8px var(--accent-cyan-soft)",
                }}
              />
            </motion.div>
          )}
        </nav>

        {/* Right: Fixed-Width Controls (zero layout shift) */}
        <div style={{ justifySelf: "end", display: "flex", alignItems: "center", gap: 8 }}>
          <button
            type="button"
            className="forge-btn-secondary forge-desktop-only"
            onClick={() => setPaletteOpen(true)}
            aria-label="Open command palette"
            style={{ width: 56, padding: "5px 8px", minHeight: 32, fontSize: 12, color: "var(--text-secondary)" }}
          >
            <Command size={13} />
            <span className="mono">K</span>
          </button>

          {/* Fixed-width Theme Button with Fixed Internal Icon+Label Grid */}
          <button
            type="button"
            className="forge-btn-secondary forge-theme-btn"
            onClick={cycleTheme}
            aria-label={`Theme: ${themeLabel}. Click to switch`}
            title={`Theme: ${themeLabel}`}
            style={{
              width: 94,
              padding: "5px 10px",
              minHeight: 32,
              fontSize: 12,
              display: "inline-grid",
              gridTemplateColumns: "16px 1fr",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span style={{ display: "inline-flex", justifyContent: "center", width: 16 }}>
              <ThemeIcon size={14} />
            </span>
            <span className="forge-desktop-only" style={{ textAlign: "center", whiteSpace: "nowrap" }}>
              {themeLabel}
            </span>
          </button>

          <div ref={utilitiesRef} style={{ position: "relative" }} className="forge-desktop-only">
            <button
              type="button"
              className="forge-btn-secondary"
              onClick={() => setUtilitiesOpen((p) => !p)}
              aria-label="System utilities and settings"
              aria-expanded={utilitiesOpen}
              style={{ width: 36, padding: "5px 0", minHeight: 32 }}
            >
              <Settings size={14} />
            </button>
            {utilitiesOpen && (
              <div
                className="forge-card"
                style={{
                  position: "absolute",
                  right: 0,
                  top: "calc(100% + 8px)",
                  width: 210,
                  padding: 6,
                  zIndex: 50,
                  backgroundColor: "var(--bg-surface-solid)",
                  boxShadow: "var(--shadow-md), var(--highlight-top)",
                  display: "flex",
                  flexDirection: "column",
                  gap: 2,
                }}
              >
                <div className="mono" style={{ fontSize: 10, color: "var(--text-muted)", padding: "4px 10px" }}>
                  GATEWAY: {backendOnline ? "ONLINE" : "OFFLINE"}
                </div>
                {utilityNav.map((u) => {
                  const Icon = u.icon;
                  return (
                    <Link
                      key={u.to}
                      to={u.to}
                      onClick={() => setHasInteracted(true)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                        padding: "8px 10px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: 12.5,
                        color: "var(--text-primary)",
                      }}
                    >
                      <Icon size={14} color="var(--accent-cyan)" />
                      <span>{u.label}</span>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            className="forge-mobile-only forge-btn-secondary"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation menu"
            aria-expanded={mobileOpen}
            style={{ width: 36, padding: "5px 0", minHeight: 34 }}
          >
            <Menu size={18} />
          </button>
        </div>
      </header>

      {/* Z-50: Mobile Drawer */}
      <AnimatePresence>
        {mobileOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.2 }}
            onClick={() => setMobileOpen(false)}
            style={{
              position: "fixed",
              inset: 0,
              zIndex: 50,
              backgroundColor: "rgba(5, 10, 22, 0.45)",
              display: "flex",
              justifyContent: "flex-end",
            }}
          >
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-label="Navigation Menu"
              initial={{ x: 280 }}
              animate={{ x: 0 }}
              exit={{ x: 280 }}
              transition={{ duration: prefersReducedMotion ? 0.01 : 0.22, ease: "easeOut" }}
              onClick={(e) => e.stopPropagation()}
              style={{
                width: 272,
                height: "100%",
                backgroundColor: "var(--bg-surface-solid)",
                borderLeft: "1px solid var(--border-subtle)",
                boxShadow: "var(--shadow-md)",
                padding: 18,
                display: "flex",
                flexDirection: "column",
                gap: 16,
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span style={{ fontWeight: 700, letterSpacing: "0.12em" }}>FORGEAI</span>
                <button
                  type="button"
                  aria-label="Close navigation menu"
                  onClick={() => setMobileOpen(false)}
                  style={{ background: "transparent", border: "none", color: "var(--text-secondary)", cursor: "pointer" }}
                >
                  <X size={18} />
                </button>
              </div>
              <nav aria-label="Mobile Navigation" style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <NavLink
                  to="/"
                  end
                  onClick={() => setMobileOpen(false)}
                  style={({ isActive }) => ({
                    padding: "10px 12px",
                    borderRadius: "var(--radius-sm)",
                    fontSize: 14,
                    fontWeight: isActive ? 600 : 500,
                    color: isActive ? "var(--accent-cyan)" : "var(--text-primary)",
                    backgroundColor: isActive ? "var(--accent-cyan-soft)" : "transparent",
                  })}
                >
                  Overview
                </NavLink>
                {primaryNav.map((item) => {
                  const active = activeDestination === item.key;
                  return (
                    <NavLink
                      key={item.key}
                      to={item.to}
                      onClick={() => setMobileOpen(false)}
                      style={{
                        padding: "10px 12px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: 14,
                        fontWeight: active ? 600 : 500,
                        color: active ? "var(--accent-cyan)" : "var(--text-primary)",
                        backgroundColor: active ? "var(--accent-cyan-soft)" : "transparent",
                      }}
                    >
                      {item.label}
                    </NavLink>
                  );
                })}
              </nav>
              <hr className="forge-divider" />
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <div className="mono" style={{ fontSize: 10, color: "var(--text-muted)", padding: "0 12px 4px" }}>
                  TECHNICAL UTILITIES
                </div>
                {utilityNav.map((u) => {
                  const Icon = u.icon;
                  return (
                    <NavLink
                      key={u.to}
                      to={u.to}
                      onClick={() => setMobileOpen(false)}
                      style={({ isActive }) => ({
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "9px 12px",
                        borderRadius: "var(--radius-sm)",
                        fontSize: 13,
                        color: isActive ? "var(--accent-cyan)" : "var(--text-secondary)",
                        backgroundColor: isActive ? "var(--accent-cyan-soft)" : "transparent",
                      })}
                    >
                      <Icon size={14} />
                      <span>{u.label}</span>
                    </NavLink>
                  );
                })}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Z-20: Main Content Container */}
      <main
        style={{
          position: "relative",
          zIndex: 20,
          flex: 1,
          width: "100%",
          maxWidth: 1180,
          margin: "0 auto",
          padding: "24px 20px 28px",
          display: "flex",
          flexDirection: "column",
          minHeight: 0,
        }}
      >
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: -4 }}
            transition={{ duration: prefersReducedMotion ? 0.01 : 0.22, ease: "easeOut" }}
            style={{ flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      <style>{`
        .forge-mobile-only { display: none; }
        @media (min-width: 768px) {
          .forge-app-shell { height: 100dvh; overflow: hidden; }
        }
        @media (max-width: 767px) {
          .forge-header-grid { grid-template-columns: 1fr auto !important; }
          .forge-desktop-nav, .forge-desktop-only { display: none !important; }
          .forge-mobile-only { display: inline-flex !important; }
          .forge-theme-btn { width: 38px !important; grid-template-columns: 1fr !important; padding: 5px 0 !important; }
        }
      `}</style>
    </div>
  );
};
