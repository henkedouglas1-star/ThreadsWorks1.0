import React, { createContext, useContext, useState, useEffect, useMemo } from "react";

export type Theme = "light" | "dark";
export type ThemePreference = "light" | "dark" | "system";

interface ThemeContextType {
  theme: Theme;
  preference: ThemePreference;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
  setPreference: (pref: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

function resolveSystemTheme(): Theme {
  if (typeof window === "undefined" || !window.matchMedia) return "dark";
  return window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ThemePreference>(() => {
    try {
      const saved = localStorage.getItem("threadsworks-theme");
      if (saved === "light" || saved === "dark" || saved === "system") return saved;
    } catch {
      // Ignore storage access errors
    }
    return "dark";
  });

  const [systemTheme, setSystemTheme] = useState<Theme>(resolveSystemTheme);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(prefers-color-scheme: light)");
    const listener = (e: MediaQueryListEvent) => setSystemTheme(e.matches ? "light" : "dark");
    mq.addEventListener?.("change", listener);
    return () => mq.removeEventListener?.("change", listener);
  }, []);

  const theme: Theme = preference === "system" ? systemTheme : preference;

  useEffect(() => {
    const root = window.document.documentElement;
    root.classList.remove("light", "dark");
    root.classList.add(theme);
    root.setAttribute("data-theme", theme);
    try {
      localStorage.setItem("threadsworks-theme", preference);
    } catch {
      // Ignore storage quota errors
    }
  }, [theme, preference]);

  const value = useMemo<ThemeContextType>(
    () => ({
      theme,
      preference,
      toggleTheme: () => setPreferenceState((prev) => {
        const currentResolved = prev === "system" ? systemTheme : prev;
        return currentResolved === "light" ? "dark" : "light";
      }),
      setTheme: (next) => setPreferenceState(next),
      setPreference: (pref) => setPreferenceState(pref)
    }),
    [theme, preference, systemTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (context === undefined) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return context;
}

export function useOptionalTheme(): ThemeContextType {
  const context = useContext(ThemeContext);
  if (context) return context;
  return {
    theme: "dark",
    preference: "dark",
    toggleTheme: () => {},
    setTheme: () => {},
    setPreference: () => {}
  };
}
