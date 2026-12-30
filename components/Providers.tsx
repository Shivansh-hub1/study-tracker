"use client";

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import {
  DEFAULT_FOCUSIFY_BG,
  DEFAULT_THEME_ID,
  FOCUSIFY_BGS,
  type FocusifyBg,
  THEMES,
  normalizeFocusifyBg,
  normalizeThemeId,
} from "@/lib/themes";

export { THEMES, FOCUSIFY_BGS, type FocusifyBg };

/* ---------------- Theme ---------------- */
type ThemeCtx = { theme: string; setTheme: (t: string) => void };
const ThemeContext = createContext<ThemeCtx>({ theme: DEFAULT_THEME_ID, setTheme: () => {} });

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

function defaultNavForViewport(): NavStyle {
  if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) {
    return "dock";
  }
  return "floating";
}

function normalizeMotion(v: string | null | undefined): MotionMode {
  return v === "reduced" || v === "full" ? v : "full";
}

function normalizeDensity(v: string | null | undefined): DensityMode {
  return v === "compact" || v === "comfortable" ? v : "comfortable";
}

type PrefsCtx = {
  focusifyBg: FocusifyBg;
  setFocusifyBg: (b: FocusifyBg) => void;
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
  focusifyBg: "castle",
  setFocusifyBg: () => {},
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

export function Providers({
  children,
  defaultTheme = DEFAULT_THEME_ID,
  defaultFocusifyBg = DEFAULT_FOCUSIFY_BG,
}: {
  children: React.ReactNode;
  defaultTheme?: string;
  defaultFocusifyBg?: FocusifyBg;
}) {
  const safeDefaultTheme = normalizeThemeId(defaultTheme);
  const safeDefaultBg = normalizeFocusifyBg(defaultFocusifyBg);
  const [theme, setThemeState] = useState<string>(safeDefaultTheme);
  const [focusifyBg, setFocusifyBgState] = useState<FocusifyBg>(safeDefaultBg);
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
    let t: string = safeDefaultTheme;
    let fb: FocusifyBg = safeDefaultBg;
    let n: NavStyle = defaultNavForViewport();
    let ah = false;
    let m: MotionMode = "full";
    let d: DensityMode = "comfortable";
    let sq = true;
    let sd = true;
    let tt = true;
    let zf = false;
    let hasStoredNav = false;
    try {
      const storedTheme = localStorage.getItem("ff_theme");
      if (storedTheme) t = normalizeThemeId(storedTheme);
      const storedBg = localStorage.getItem("ff_focusify_bg");
      if (storedBg) fb = normalizeFocusifyBg(storedBg);
      const storedNav = localStorage.getItem("ff_nav_style");
      if (storedNav === "sidebar" || storedNav === "floating" || storedNav === "dock") {
        n = storedNav;
        hasStoredNav = true;
      }
      ah = localStorage.getItem("ff_nav_autohide") === "1";
      const storedMotion = localStorage.getItem("ff_motion");
      if (storedMotion === "reduced" || storedMotion === "full") m = storedMotion;
      d = normalizeDensity(localStorage.getItem("ff_density"));
      sq = localStorage.getItem("ff_show_quotes") !== "0";
      sd = localStorage.getItem("ff_show_days_left") !== "0";
      tt = localStorage.getItem("ff_tab_timer") !== "0";
      zf = localStorage.getItem("ff_zen_focus") === "1";
    } catch {}
    setThemeState(t);
    setFocusifyBgState(fb);
    setNavStyleState(n);
    setNavAutoHideState(ah);
    setMotionState(m);
    setDensityState(d);
    setShowQuotesState(sq);
    setShowDaysLeftState(sd);
    setTabTimerState(tt);
    setZenFocusState(zf);
    document.documentElement.setAttribute("data-theme", t);
    document.documentElement.setAttribute("data-focusify-bg", fb);
    document.documentElement.setAttribute("data-nav", n);
    document.documentElement.setAttribute("data-motion", m);
    document.documentElement.setAttribute("data-density", d);

    if (hasStoredNav || typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 767px)");
    const onChange = (e: MediaQueryListEvent) => {
      try { if (localStorage.getItem("ff_nav_style")) return; } catch {}
      const next: NavStyle = e.matches ? "dock" : "floating";
      setNavStyleState(next);
      document.documentElement.setAttribute("data-nav", next);
    };
    mq.addEventListener?.("change", onChange);
    return () => mq.removeEventListener?.("change", onChange);
  }, [safeDefaultTheme, safeDefaultBg]);

  const setTheme = useCallback((t: string) => {
    setThemeState(t);
    try { localStorage.setItem("ff_theme", t); } catch {}
    document.documentElement.setAttribute("data-theme", t);
  }, []);

  const setFocusifyBg = useCallback((b: FocusifyBg) => {
    const next = normalizeFocusifyBg(b);
    setFocusifyBgState(next);
    try { localStorage.setItem("ff_focusify_bg", next); } catch {}
    document.documentElement.setAttribute("data-focusify-bg", next);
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
    setThemeState(safeDefaultTheme);
    setFocusifyBgState(safeDefaultBg);
    try {
      localStorage.removeItem("ff_theme");
      localStorage.removeItem("ff_focusify_bg");
    } catch {}
    document.documentElement.setAttribute("data-theme", safeDefaultTheme);
    document.documentElement.setAttribute("data-focusify-bg", safeDefaultBg);
    const nextNav = defaultNavForViewport();
    setNavStyleState(nextNav);
    try { localStorage.removeItem("ff_nav_style"); } catch {}
    document.documentElement.setAttribute("data-nav", nextNav);
    setNavAutoHide(false);
    setMotion("full");
    setDensity("comfortable");
    setShowQuotes(true);
    setShowDaysLeft(true);
    setTabTimer(true);
    setZenFocus(false);
  }, [safeDefaultTheme, safeDefaultBg, setNavStyle, setNavAutoHide, setMotion, setDensity, setShowQuotes, setShowDaysLeft, setTabTimer, setZenFocus]);

  const toast = useCallback((msg: string, kind: Toast["kind"] = "info") => {
    const id = ++toastId;
    setToasts((ts) => [...ts, { id, msg, kind }]);
    setTimeout(() => setToasts((ts) => ts.filter((t) => t.id !== id)), 4200);
  }, []);

  const themeVal = useMemo(() => ({ theme, setTheme }), [theme, setTheme]);
  const prefsVal = useMemo(
    () => ({
      focusifyBg, setFocusifyBg,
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
      focusifyBg, setFocusifyBg,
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
