export interface ThemePalette {
  id: string;
  name: string;
  dark: boolean;
  bg: string;
  surface: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  accentSoft: string;
  success: string;
  warn: string;
  danger: string;
}

export const APP_THEMES: Record<string, ThemePalette> = {
  dark: {
    id: "dark", name: "Dark", dark: true,
    bg: "#111116", surface: "#181820", card: "#1e1e28", border: "#2c2c3a",
    text: "#f4f4f7", muted: "#9494a8", accent: "#7c3aed", accentSoft: "#7c3aed24",
    success: "#10b981", warn: "#f59e0b", danger: "#ef4444",
  },
  light: {
    id: "light", name: "Light", dark: false,
    bg: "#f5f6fa", surface: "#ffffff", card: "#ffffff", border: "#e2e5ef",
    text: "#151621", muted: "#646981", accent: "#6366f1", accentSoft: "#6366f11c",
    success: "#059669", warn: "#d97706", danger: "#dc2626",
  },
  aurora: {
    id: "aurora", name: "Aurora", dark: true,
    bg: "#091318", surface: "#0e1d24", card: "#132630", border: "#1e3a46",
    text: "#ecfeff", muted: "#7fb4bf", accent: "#2dd4bf", accentSoft: "#2dd4bf22",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  sunset: {
    id: "sunset", name: "Sunset", dark: true,
    bg: "#180f16", surface: "#23151e", card: "#2b1a24", border: "#422737",
    text: "#fff1f2", muted: "#cba4b3", accent: "#fb7185", accentSoft: "#fb718524",
    success: "#34d399", warn: "#fbbf24", danger: "#f43f5e",
  },
  ocean: {
    id: "ocean", name: "Ocean", dark: true,
    bg: "#0a1628", surface: "#0f2038", card: "#152a48", border: "#213f69",
    text: "#eff6ff", muted: "#8fb3de", accent: "#38bdf8", accentSoft: "#38bdf822",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  forest: {
    id: "forest", name: "Forest", dark: true,
    bg: "#0b1610", surface: "#112118", card: "#162b1f", border: "#224331",
    text: "#ecfdf5", muted: "#86b599", accent: "#34d399", accentSoft: "#34d39922",
    success: "#4ade80", warn: "#fbbf24", danger: "#f87171",
  },
  sakura: {
    id: "sakura", name: "Sakura", dark: false,
    bg: "#fff5f7", surface: "#ffffff", card: "#ffffff", border: "#fbd5df",
    text: "#3a1624", muted: "#8e5569", accent: "#ec4899", accentSoft: "#ec48991a",
    success: "#059669", warn: "#d97706", danger: "#e11d48",
  },
  dracula: {
    id: "dracula", name: "Dracula", dark: true,
    bg: "#1e1f29", surface: "#282a36", card: "#303341", border: "#44475a",
    text: "#f8f8f2", muted: "#a6b1d0", accent: "#bd93f9", accentSoft: "#bd93f926",
    success: "#50fa7b", warn: "#ffb86c", danger: "#ff5555",
  },
  nord: {
    id: "nord", name: "Nord", dark: true,
    bg: "#242933", surface: "#2e3440", card: "#3b4252", border: "#4c566a",
    text: "#eceff4", muted: "#a5b1c5", accent: "#88c0d0", accentSoft: "#88c0d026",
    success: "#a3be8c", warn: "#ebcb8b", danger: "#bf616a",
  },
  vapor: {
    id: "vapor", name: "Vaporwave", dark: true,
    bg: "#120926", surface: "#1b0f36", card: "#241547", border: "#3d2273",
    text: "#faf5ff", muted: "#bca8e6", accent: "#06b6d4", accentSoft: "#06b6d426",
    success: "#34d399", warn: "#fbbf24", danger: "#fb7185",
  },
  coffee: {
    id: "coffee", name: "Coffee", dark: true,
    bg: "#17120e", surface: "#211913", card: "#2b2018", border: "#423125",
    text: "#faf4ef", muted: "#bfa593", accent: "#d97706", accentSoft: "#d9770626",
    success: "#4ade80", warn: "#fbbf24", danger: "#f87171",
  },
  royal: {
    id: "royal", name: "Royal Gold", dark: true,
    bg: "#12101a", surface: "#1a1726", card: "#231f33", border: "#3a3352",
    text: "#fefce8", muted: "#b7adc9", accent: "#eab308", accentSoft: "#eab30824",
    success: "#34d399", warn: "#f59e0b", danger: "#f87171",
  },
  glass: {
    id: "glass", name: "Glass", dark: true,
    bg: "#0d111d", surface: "#161d31", card: "#1d263f", border: "#334168",
    text: "#f1f5f9", muted: "#94a3b8", accent: "#818cf8", accentSoft: "#818cf826",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  matyou: {
    id: "matyou", name: "Material You", dark: false,
    bg: "#f4effa", surface: "#fdfbff", card: "#ffffff", border: "#e3d9f2",
    text: "#1d192b", muted: "#675f78", accent: "#6750a4", accentSoft: "#6750a41a",
    success: "#146c2e", warn: "#b36200", danger: "#b3261e",
  },
  obsidian: {
    id: "obsidian", name: "Obsidian OLED", dark: true,
    bg: "#000000", surface: "#0a0a0e", card: "#111118", border: "#222230",
    text: "#ffffff", muted: "#8c8ca6", accent: "#3b82f6", accentSoft: "#3b82f626",
    success: "#22c55e", warn: "#f59e0b", danger: "#ef4444",
  },
  holo: {
    id: "holo", name: "Holographic", dark: true,
    bg: "#0d101c", surface: "#151a2e", card: "#1c233d", border: "#2f3b66",
    text: "#f8fafc", muted: "#a3b3d6", accent: "#22d3ee", accentSoft: "#22d3ee24",
    success: "#34d399", warn: "#fbbf24", danger: "#fb7185",
  },
};

export function fmtMinutes(min: number): string {
  const m = Math.max(0, Math.round(min || 0));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  if (h && rem) return `${h}h ${rem}m`;
  if (h) return `${h}h`;
  return `${rem}m`;
}

export function fmtTimer(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(r)}` : `${p(m)}:${p(r)}`;
}

export function timeAgo(iso: string): string {
  const diff = Math.max(0, Date.now() - new Date(iso).getTime());
  const min = Math.floor(diff / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  const h = Math.floor(min / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}
