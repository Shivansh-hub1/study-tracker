"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/* ---------------- Theme ---------------- */
export const THEMES = [
  { id: "light", name: "Notion Daylight", swatch: "linear-gradient(135deg,#f6f5f4,#0075de)" },
  { id: "dark", name: "Notion Graphite", swatch: "linear-gradient(135deg,#202020,#2e8cff)" },
  { id: "nebula", name: "Nebula Neon", swatch: "linear-gradient(135deg,#a855f7,#fb7185)" },
  { id: "matrix", name: "Matrix Neon", swatch: "linear-gradient(135deg,#10b981,#a3e635)" },
  { id: "cyber", name: "Cyber Neon", swatch: "linear-gradient(135deg,#22d3ee,#f0abfc)" },
  { id: "ember", name: "Ember Neon", swatch: "linear-gradient(135deg,#ef4444,#fbbf24)" },
  { id: "glass-light", name: "Frost Light", swatch: "linear-gradient(135deg,#c7d2fe,#f9a8d4,#a5f3fc)" },
  { id: "glass-dark", name: "Frost Dark", swatch: "linear-gradient(135deg,#4c1d95,#9d174d,#0e7490)" },
  { id: "aurora", name: "Aurora", swatch: "linear-gradient(135deg,#22d3ee,#a78bfa,#f472b6)", shop: 250 },
  { id: "sunset", name: "Sunset", swatch: "linear-gradient(135deg,#f97316,#dc2626,#7c3aed)", shop: 250 },
  { id: "ocean", name: "Ocean", swatch: "linear-gradient(135deg,#0369a1,#0e7490,#155e75)", shop: 250 },
  { id: "forest", name: "Forest", swatch: "linear-gradient(135deg,#34d399,#a3e635)", shop: 250 },
  { id: "sakura", name: "Sakura", swatch: "linear-gradient(135deg,#f472b6,#db2777,#be185d)", shop: 250 },
  { id: "dracula", name: "Dracula", swatch: "linear-gradient(135deg,#bd93f9,#ff79c6,#8be9fd)", shop: 300 },
  { id: "nord", name: "Nord", swatch: "linear-gradient(135deg,#8fbcbb,#88c0d0,#81a1c1)", shop: 300 },
  { id: "vapor", name: "Vaporwave", swatch: "linear-gradient(135deg,#f472b6,#a78bfa,#22d3ee)", shop: 300 },
  { id: "coffee", name: "Coffee", swatch: "linear-gradient(135deg,#d4a373,#c08852)", shop: 250 },
  { id: "royal", name: "Royal Gold", swatch: "linear-gradient(135deg,#f5c044,#e8a317)", shop: 400 },
  { id: "glass", name: "Glassmorphism", swatch: "linear-gradient(135deg,rgba(255,255,255,0.9),#818cf8,#f472b6)", shop: 500 },
  { id: "matyou", name: "Material You", swatch: "linear-gradient(135deg,#6750a4,#4f378b)", shop: 500 },
  { id: "obsidian", name: "Obsidian OLED", swatch: "linear-gradient(135deg,#1d4ed8,#2563eb)", shop: 600 },
  { id: "holo", name: "Holographic", swatch: "linear-gradient(135deg,#22d3ee,#a78bfa,#f472b6,#fde68a)", shop: 750 },
] as const;

type ThemeCtx = { theme: string; setTheme: (t: string) => void };
const ThemeContext = createContext<ThemeCtx>({ theme: "dark", setTheme: () => {} });

export function useTheme() {
  return useContext(ThemeContext);
}

/* ---------------- Navigation & App Preferences ---------------- */
export type NavStyle = "floating" | "sidebar";
export type MotionMode = "full" | "reduced";
export const NAV_STYLES = [
  { id: "floating" as const, name: "Floating Top Bar", desc: "Floats on top with settings in the corner" },
  { id: "sidebar" as const, name: "Classic Sidebar", desc: "Full-height left navigation rail" },
] as const;

function normalizeNavStyle(v: string | null | undefined): NavStyle {
  return v === "sidebar" || v === "floating" ? v : "floating";
}

function normalizeMotion(v: string | null | undefined): MotionMode {
  return v === "reduced" || v === "full" ? v : "full";
}

type PrefsCtx = {
  navStyle: NavStyle;
  setNavStyle: (s: NavStyle) => void;
  navAutoHide: boolean;
  setNavAutoHide: (v: boolean) => void;
  motion: MotionMode;
  setMotion: (m: MotionMode) => void;
  showQuotes: boolean;
  setShowQuotes: (v: boolean) => void;
  showDaysLeft: boolean;
  setShowDaysLeft: (v: boolean) => void;
};

const PrefsContext = createContext<PrefsCtx>({
  navStyle: "floating",
  setNavStyle: () => {},
  navAutoHide: false,
  setNavAutoHide: () => {},
  motion: "full",
  setMotion: () => {},
  showQuotes: true,
  setShowQuotes: () => {},
  showDaysLeft: true,
  setShowDaysLeft: () => {},
});

export function usePrefs() {
  return useContext(PrefsContext);
}

export function useNavStyle() {
  const { navStyle, setNavStyle } = useContext(PrefsContext);
  return { navStyle, setNavStyle };
}

/* ---------------- Toast ---------------- */
type Toast = { id: number; msg: string; kind: "success" | "error" | "info" };
type ToastCtx = { toast: (msg: string, kind?: Toast["kind"]) => void };
const ToastContext = createContext<ToastCtx>({ toast: () => {} });

export function useToast() {
  return useContext(ToastContext);
}

let toastId = 0;

export function Providers({ children }: { children: React.ReactNode }) {
  const [theme, setThemeState] = useState("dark");
  const [navStyle, setNavStyleState] = useState<NavStyle>("floating");
  const [navAutoHide, setNavAutoHideState] = useState(false);
  const [motion, setMotionState] = useState<MotionMode>("full");
  const [showQuotes, setShowQuotesState] = useState(true);
  const [showDaysLeft, setShowDaysLeftState] = useState(true);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let t = "dark";
    let n: NavStyle = "floating";
    let ah = false;
    let m: MotionMode = "full";
    let sq = true;
    let sd = true;
    try {
      t = localStorage.getItem("ff_theme") || "dark";
      n = normalizeNavStyle(localStorage.getItem("ff_nav_style"));
      ah = localStorage.getItem("ff_nav_autohide") === "1";
      const storedMotion = localStorage.getItem("ff_motion");
      if (storedMotion === "reduced" || storedMotion === "full") m = storedMotion;
      else if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) m = "reduced";
      sq = localStorage.getItem("ff_show_quotes") !== "0";
      sd = localStorage.getItem("ff_show_days_left") !== "0";
    } catch {}
    setThemeState(t);
    setNavStyleState(n);
    setNavAutoHideState(ah);
    setMotionState(m);
    setShowQuotesState(sq);
    setShowDaysLeftState(sd);
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.setAttribute("data-nav", n);
    document.documentElement.setAttribute("data-motion", m);
  }, []);

  const setTheme = useCallback((t: string) => {
    setThemeState(t);
    try { localStorage.setItem("ff_theme", t); } catch {}
    document.documentElement.setAttribute("data-theme", t);
  }, []);

  const setNavStyle = useCallback((s: NavStyle) => {
    const next = normalizeNavStyle(s);
    setNavStyleState(next);
    try { localStorage.setItem("ff_nav_style", next); } catch {}
    document.documentElement.setAttribute("data-nav", next);
  }, []);

  const setNavAutoHide = useCallback((v: boolean) => {
    setNavAutoHideState(v);
    try { localStorage.setItem("ff_nav_autohide", v ? "1" : "0"); } catch {}
  }, []);

  const setMotion = useCallback((m: MotionMode) => {
    const next = normalizeMotion(m);
    setMotionState(next);
    try { localStorage.setItem("ff_motion", next); } catch {}
    document.documentElement.setAttribute("data-motion", next);
  }, []);

  const setShowQuotes = useCallback((v: boolean) => {
    setShowQuotesState(v);
    try { localStorage.setItem("ff_show_quotes", v ? "1" : "0"); } catch {}
  }, []);

  const setShowDaysLeft = useCallback((v: boolean) => {
    setShowDaysLeftState(v);
    try { localStorage.setItem("ff_show_days_left", v ? "1" : "0"); } catch {}
  }, []);

  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId;
    setToasts((ts) => [...ts, { id, msg, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 4200);
  }, []);

  const themeVal = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  const prefsVal = useMemo(
    () => ({ navStyle, setNavStyle, navAutoHide, setNavAutoHide, motion, setMotion, showQuotes, setShowQuotes, showDaysLeft, setShowDaysLeft }),
    [navStyle, setNavStyle, navAutoHide, setNavAutoHide, motion, setMotion, showQuotes, setShowQuotes, showDaysLeft, setShowDaysLeft]
  );
  const toastVal = useMemo(() => ({ toast }), [toast]);

  return (
    <ThemeContext.Provider value={themeVal}>
      <PrefsContext.Provider value={prefsVal}>
        <ToastContext.Provider value={toastVal}>
          {children}
          <div className="toasts">
            {toasts.map((t) => (
              <div key={t.id} className={`toast ${t.kind}`}>
                {t.msg}
              </div>
            ))}
          </div>
        </ToastContext.Provider>
      </PrefsContext.Provider>
    </ThemeContext.Provider>
  );
}
