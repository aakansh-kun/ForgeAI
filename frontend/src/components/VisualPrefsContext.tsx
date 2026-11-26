import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type VisualQualityMode = "auto" | "reduced" | "full";

interface VisualPrefsContextValue {
  qualityMode: VisualQualityMode;
  setQualityMode: (mode: VisualQualityMode) => void;
  prefersReducedMotion: boolean;
  isMobileViewport: boolean;
  shouldUse2DFallback: boolean;
}

const STORAGE_KEY = "forgeai_visual_quality";

const VisualPrefsContext = createContext<VisualPrefsContextValue>({
  qualityMode: "auto",
  setQualityMode: () => undefined,
  prefersReducedMotion: false,
  isMobileViewport: false,
  shouldUse2DFallback: false,
});

export const useVisualPrefs = () => useContext(VisualPrefsContext);

export const VisualPrefsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [qualityMode, setQualityModeState] = useState<VisualQualityMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "auto" || saved === "reduced" || saved === "full") return saved;
    } catch {
      // ignore
    }
    return "auto";
  });

  const [prefersReducedMotion, setPrefersReducedMotion] = useState<boolean>(() => {
    if (typeof window === "undefined" || !window.matchMedia) return false;
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  });

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return window.innerWidth < 768;
  });

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 768);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const setQualityMode = useCallback((mode: VisualQualityMode) => {
    setQualityModeState(mode);
    try {
      localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // ignore
    }
  }, []);

  const shouldUse2DFallback = qualityMode === "reduced";

  return (
    <VisualPrefsContext.Provider
      value={{
        qualityMode,
        setQualityMode,
        prefersReducedMotion,
        isMobileViewport,
        shouldUse2DFallback,
      }}
    >
      {children}
    </VisualPrefsContext.Provider>
  );
};
