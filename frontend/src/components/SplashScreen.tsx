import React, { useEffect, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { BrandMark } from "./BrandMark";
import { useTheme } from "./ThemeContext";
import { useVisualPrefs } from "./VisualPrefsContext";

// In-memory flag: replays on every full browser refresh, never on SPA route navigation
let splashShownOnLoad = false;

interface SplashScreenProps {
  onComplete: () => void;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({ onComplete }) => {
  const { resolved } = useTheme();
  const { prefersReducedMotion } = useVisualPrefs();
  const [visible, setVisible] = useState<boolean>(() => !splashShownOnLoad);

  useEffect(() => {
    if (!visible) {
      onComplete();
      return;
    }

    const durationMs = prefersReducedMotion ? 160 : 1000;
    const timer = window.setTimeout(() => {
      splashShownOnLoad = true;
      setVisible(false);
      onComplete();
    }, durationMs);

    return () => window.clearTimeout(timer);
  }, [visible, onComplete, prefersReducedMotion]);

  const isDay = resolved === "day";

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="forgeai-splash"
          initial={{ opacity: 1 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: prefersReducedMotion ? 0.12 : 0.3, ease: "easeOut" }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 90,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: isDay ? "rgba(230, 241, 248, 0.56)" : "rgba(8, 18, 36, 0.68)",
            backdropFilter: "blur(4px)",
            overflow: "hidden",
          }}
          aria-label="ForgeAI Splash"
        >
          {/* 0.00-0.40s: Navigation point + thin route line drawing across the ocean */}
          {!prefersReducedMotion && (
            <div
              style={{
                position: "relative",
                width: 240,
                height: 14,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                marginBottom: 14,
              }}
            >
              <motion.span
                initial={{ scale: 0, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.18, ease: "easeOut" }}
                style={{
                  position: "absolute",
                  left: 0,
                  width: 6,
                  height: 6,
                  borderRadius: "9999px",
                  backgroundColor: "var(--accent-cyan)",
                }}
              />
              <motion.div
                initial={{ scaleX: 0, opacity: 0.25 }}
                animate={{ scaleX: 1, opacity: 0.7 }}
                transition={{ delay: 0.12, duration: 0.3, ease: "easeOut" }}
                style={{
                  width: "100%",
                  height: 1.5,
                  background: "linear-gradient(90deg, var(--accent-cyan), var(--accent-cyan), transparent)",
                  transformOrigin: "left center",
                }}
              />
            </div>
          )}

          {/* 0.25-0.55s: Brand Mark / Ship Emblem */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { scale: 0.88, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.24, duration: prefersReducedMotion ? 0.1 : 0.3, ease: "easeOut" }}
            style={{ position: "relative", zIndex: 2 }}
          >
            <BrandMark size={52} />
          </motion.div>

          {/* 0.35-0.70s: FORGEAI / Autonomous Agent Foundry */}
          <motion.div
            initial={prefersReducedMotion ? { opacity: 1 } : { opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: prefersReducedMotion ? 0 : 0.35, duration: prefersReducedMotion ? 0.1 : 0.32, ease: "easeOut" }}
            style={{
              marginTop: 14,
              textAlign: "center",
              position: "relative",
              zIndex: 2,
            }}
          >
            <div
              style={{
                fontSize: 21,
                fontWeight: 700,
                letterSpacing: "0.24em",
                color: "var(--text-primary)",
              }}
            >
              FORGEAI
            </div>
            <div
              style={{
                marginTop: 5,
                fontSize: 11,
                letterSpacing: "0.1em",
                color: "var(--text-secondary)",
                textTransform: "uppercase",
              }}
            >
              Autonomous Agent Foundry
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
