"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/* ---------------- Theme ---------------- */
export const THEMES = [
  { id: "light", name: "Notion Daylight", tone: "light", swatch: "linear-gradient(135deg,#f6f5f4,#0075de)" },
  { id: "dark", name: "Notion Graphite", tone: "dark", swatch: "linear-gradient(135deg,#202020,#2e8cff)" },
  { id: "focusify", name: "Focusify Obsidian", tone: "dark", swatch: "linear-gradient(135deg,#0b0b10 0%,#1f1c3a 42%,#4f46e5 75%,#818cf8 100%)" },
  { id: "nebula", name: "Nebula Neon", tone: "dark", swatch: "linear-gradient(135deg,#a855f7,#fb7185)" },
  { id: "matrix", name: "Matrix Neon", tone: "dark", swatch: "linear-gradient(135deg,#10b981,#a3e635)" },
  { id: "cyber", name: "Cyber Neon", tone: "dark", swatch: "linear-gradient(135deg,#22d3ee,#f0abfc)" },
  { id: "ember", name: "Ember Neon", tone: "dark", swatch: "linear-gradient(135deg,#ef4444,#fbbf24)" },
  { id: "glass-light", name: "Frost Light", tone: "light", swatch: "linear-gradient(135deg,#c7d2fe,#f9a8d4,#a5f3fc)" },
  { id: "glass-dark", name: "Frost Dark", tone: "dark", swatch: "linear-gradient(135deg,#4c1d95,#9d174d,#0e7490)" },
  { id: "aurora", name: "Aurora", tone: "dark", swatch: "linear-gradient(135deg,#22d3ee,#a78bfa,#f472b6)", shop: 300 },
  { id: "sunset", name: "Sunset", tone: "dark", swatch: "linear-gradient(135deg,#f97316,#dc2626,#7c3aed)", shop: 300 },
  { id: "ocean", name: "Ocean", tone: "dark", swatch: "linear-gradient(135deg,#0369a1,#0e7490,#155e75)", shop: 300 },
  { id: "forest", name: "Forest", tone: "dark", swatch: "linear-gradient(135deg,#34d399,#a3e635)", shop: 300 },
  { id: "sakura", name: "Sakura", tone: "light", swatch: "linear-gradient(135deg,#f472b6,#db2777,#be185d)", shop: 300 },
  { id: "dracula", name: "Dracula", tone: "dark", swatch: "linear-gradient(135deg,#bd93f9,#ff79c6,#8be9fd)", shop: 350 },
  { id: "nord", name: "Nord", tone: "dark", swatch: "linear-gradient(135deg,#8fbcbb,#88c0d0,#81a1c1)", shop: 350 },
  { id: "vapor", name: "Vaporwave", tone: "dark", swatch: "linear-gradient(135deg,#f472b6,#a78bfa,#22d3ee)", shop: 350 },
  { id: "coffee", name: "Coffee", tone: "dark", swatch: "linear-gradient(135deg,#d4a373,#c08852)", shop: 300 },
  { id: "royal", name: "Royal Gold", tone: "dark", swatch: "linear-gradient(135deg,#f5c044,#e8a317)", shop: 450 },
  { id: "glass", name: "Glassmorphism", tone: "light", swatch: "linear-gradient(135deg,rgba(255,255,255,0.9),#818cf8,#f472b6)", shop: 500 },
  { id: "matyou", name: "Material You", tone: "light", swatch: "linear-gradient(135deg,#6750a4,#4f378b)", shop: 500 },
  { id: "obsidian", name: "Obsidian OLED", tone: "dark", swatch: "linear-gradient(135deg,#1d4ed8,#2563eb)", shop: 600 },
  { id: "holo", name: "Holographic", tone: "dark", swatch: "linear-gradient(135deg,#22d3ee,#a78bfa,#f472b6,#fde68a)", shop: 750 },
] as const;

type ThemeCtx = { theme: string; setTheme: (t: string) => void };
const ThemeContext = createContext<ThemeCtx>({ theme: "dark", setTheme: () => {} });

export function useTheme() {
  return useContext(ThemeContext);
}

/* ---------------- Navigation & App Preferences ---------------- */
export type NavStyle = "floating" | "dock" | "sidebar";
export type MotionMode = "full" | "reduced";
export type DensityMode = "comfortable" | "compact";

export const NAV_STYLES = [
  { id: "floating" as const, name: "Floating Top Bar", desc: "Floats on top with settings in the corner" },
  { id: "dock" as const, name: "Floating Bottom Dock", desc: "Fixed bottom pill dock for one-thumb reach" },
  { id: "sidebar" as const, name: "Classic Sidebar", desc: "Full-height left navigation rail" },
] as const;

function normalizeNavStyle(v: string | null | undefined): NavStyle {
  return v === "sidebar" || v === "floating" || v === "dock" ? v : "floating";
}

function normalizeMotion(v: string | null | undefined): MotionMode {
  return v === "reduced" || v === "full" ? v : "full";
}

function normalizeDensity(v: string | null | undefined): DensityMode {
  return v === "compact" || v === "comfortable" ? v : "comfortable";
}

type PrefsCtx = {
  navStyle: NavStyle;
  setNavStyle: (s: NavStyle) => void;
  navAutoHide: boolean;
  setNavAutoHide: (v: boolean) => void;
  motion: MotionMode;
  setMotion: (m: MotionMode) => void;
  density: DensityMode;
  setDensity: (d: DensityMode) => void;
  showQuotes: boolean;
  setShowQuotes: (v: boolean) => void;
  showDaysLeft: boolean;
  setShowDaysLeft: (v: boolean) => void;
  tabTimer: boolean;
  setTabTimer: (v: boolean) => void;
  zenFocus: boolean;
  setZenFocus: (v: boolean) => void;
  resetUiPrefs: () => void;
};

const PrefsContext = createContext<PrefsCtx>({
  navStyle: "floating",
  setNavStyle: () => {},
  navAutoHide: false,
  setNavAutoHide: () => {},
  motion: "full",
  setMotion: () => {},
  density: "comfortable",
  setDensity: () => {},
  showQuotes: true,
  setShowQuotes: () => {},
  showDaysLeft: true,
  setShowDaysLeft: () => {},
  tabTimer: true,
  setTabTimer: () => {},
  zenFocus: false,
  setZenFocus: () => {},
  resetUiPrefs: () => {},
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
  const [density, setDensityState] = useState<DensityMode>("comfortable");
  const [showQuotes, setShowQuotesState] = useState(true);
  const [showDaysLeft, setShowDaysLeftState] = useState(true);
  const [tabTimer, setTabTimerState] = useState(true);
  const [zenFocus, setZenFocusState] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);

  useEffect(() => {
    let t = "dark";
    let n: NavStyle = "floating";
    let ah = false;
    let m: MotionMode = "full";
    let d: DensityMode = "comfortable";
    let sq = true;
    let sd = true;
    let tt = true;
    let zf = false;
    try {
      t = localStorage.getItem("ff_theme") || "dark";
      n = normalizeNavStyle(localStorage.getItem("ff_nav_style"));
      ah = localStorage.getItem("ff_nav_autohide") === "1";
      const storedMotion = localStorage.getItem("ff_motion");
      if (storedMotion === "reduced" || storedMotion === "full") m = storedMotion;
      else if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) m = "reduced";
      d = normalizeDensity(localStorage.getItem("ff_density"));
      sq = localStorage.getItem("ff_show_quotes") !== "0";
      sd = localStorage.getItem("ff_show_days_left") !== "0";
      tt = localStorage.getItem("ff_tab_timer") !== "0";
      zf = localStorage.getItem("ff_zen_focus") === "1";
    } catch {}
    setThemeState(t);
    setNavStyleState(n);
    setNavAutoHideState(ah);
    setMotionState(m);
    setDensityState(d);
    setShowQuotesState(sq);
    setShowDaysLeftState(sd);
    setTabTimerState(tt);
    setZenFocusState(zf);
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.setAttribute("data-nav", n);
    document.documentElement.setAttribute("data-motion", m);
    document.documentElement.setAttribute("data-density", d);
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

  const setDensity = useCallback((d: DensityMode) => {
    const next = normalizeDensity(d);
    setDensityState(next);
    try { localStorage.setItem("ff_density", next); } catch {}
    document.documentElement.setAttribute("data-density", next);
  }, []);

  const setShowQuotes = useCallback((v: boolean) => {
    setShowQuotesState(v);
    try { localStorage.setItem("ff_show_quotes", v ? "1" : "0"); } catch {}
  }, []);

  const setShowDaysLeft = useCallback((v: boolean) => {
    setShowDaysLeftState(v);
    try { localStorage.setItem("ff_show_days_left", v ? "1" : "0"); } catch {}
  }, []);

  const setTabTimer = useCallback((v: boolean) => {
    setTabTimerState(v);
    try { localStorage.setItem("ff_tab_timer", v ? "1" : "0"); } catch {}
  }, []);

  const setZenFocus = useCallback((v: boolean) => {
    setZenFocusState(v);
    try { localStorage.setItem("ff_zen_focus", v ? "1" : "0"); } catch {}
  }, []);

  const resetUiPrefs = useCallback(() => {
    setTheme("dark");
    setNavStyle("floating");
    setNavAutoHide(false);
    setMotion("full");
    setDensity("comfortable");
    setShowQuotes(true);
    setShowDaysLeft(true);
    setTabTimer(true);
    setZenFocus(false);
  }, [setTheme, setNavStyle, setNavAutoHide, setMotion, setDensity, setShowQuotes, setShowDaysLeft, setTabTimer, setZenFocus]);

  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId;
    setToasts((ts) => [...ts, { id, msg, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 4200);
  }, []);

  const themeVal = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  const prefsVal = useMemo(
    () => ({
      navStyle, setNavStyle,
      navAutoHide, setNavAutoHide,
      motion, setMotion,
      density, setDensity,
      showQuotes, setShowQuotes,
      showDaysLeft, setShowDaysLeft,
      tabTimer, setTabTimer,
      zenFocus, setZenFocus,
      resetUiPrefs,
    }),
    [
      navStyle, setNavStyle,
      navAutoHide, setNavAutoHide,
      motion, setMotion,
      density, setDensity,
      showQuotes, setShowQuotes,
      showDaysLeft, setShowDaysLeft,
      tabTimer, setTabTimer,
      zenFocus, setZenFocus,
      resetUiPrefs,
    ]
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
