import React, { createContext, useCallback, useContext, useEffect, useState } from "react";

export type ThemePreference = "day" | "night" | "system";
export type ResolvedTheme = "day" | "night";

interface ThemeContextValue {
  preference: ThemePreference;
  resolved: ResolvedTheme;
  setPreference: (pref: ThemePreference) => void;
  cycleTheme: () => void;
}

const STORAGE_KEY = "forgeai_theme_pref";

const ThemeContext = createContext<ThemeContextValue>({
  preference: "night",
  resolved: "night",
  setPreference: () => undefined,
  cycleTheme: () => undefined,
});

export const useTheme = () => useContext(ThemeContext);

function getSystemTheme(): ResolvedTheme {
  if (typeof window === "undefined" || !window.matchMedia) return "night";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "day" : "night";
}

export const ThemeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved === "day" || saved === "night" || saved === "system") return saved;
    } catch {
      // ignore
    }
    return "night";
  });

  const [systemTheme, setSystemTheme] = useState<ResolvedTheme>(() => getSystemTheme());

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const onChange = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? "day" : "night");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const resolved: ResolvedTheme = preference === "system" ? systemTheme : preference;

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", resolved);
  }, [resolved]);

  const setPreference = useCallback((pref: ThemePreference) => {
    setPreferenceState(pref);
    try {
      localStorage.setItem(STORAGE_KEY, pref);
    } catch {
      // ignore
    }
  }, []);

  const cycleTheme = useCallback(() => {
    setPreference(
      preference === "night" ? "day" : preference === "day" ? "system" : "night"
    );
  }, [preference, setPreference]);

  return (
    <ThemeContext.Provider value={{ preference, resolved, setPreference, cycleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
};
