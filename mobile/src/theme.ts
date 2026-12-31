export interface ThemePalette {
  id: string;
  name: string;
  dark: boolean;
  bg: string;
  surface: string;
  surfaceAlt: string;
  card: string;
  border: string;
  text: string;
  muted: string;
  accent: string;
  onAccent: string;
  accentText: string;
  accentSoft: string;
  success: string;
  warn: string;
  danger: string;
}

export const TABULAR = { fontVariant: ["tabular-nums"] as ("tabular-nums")[] };

// Shared motion tokens aligned with Emil Kowalski / animate-expo guidelines (no approximated curves).
export const MOTION_BEZIER = {
  easeOut: [0.23, 1, 0.32, 1] as const,
  easeInOut: [0.77, 0, 0.175, 1] as const,
  sheet: [0.32, 0.72, 0, 1] as const,
};

export const MOTION_MS = {
  press: 120,
  toggle: 200,
  toastIn: 260,
  toastOut: 200,
  progress: 380,
};

export const APP_THEMES: Record<string, ThemePalette> = {
  focusify: {
    id: "focusify", name: "Focusify Obsidian", dark: true,
    bg: "#060711", surface: "#0b0e1e", surfaceAlt: "#12162d", card: "#0e1226", border: "#23284a",
    text: "#f8fafc", muted: "#94a3b8", accent: "#6366f1", onAccent: "#ffffff", accentText: "#a5b4fc", accentSoft: "#6366f128",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  amoled: {
    id: "amoled", name: "AMOLED Pure", dark: true,
    bg: "#000000", surface: "#06070a", surfaceAlt: "#0e1017", card: "#0a0b10", border: "#1f2436",
    text: "#f8fafc", muted: "#8c93aa", accent: "#3b82f6", onAccent: "#ffffff", accentText: "#60a5fa", accentSoft: "#3b82f624",
    success: "#10b981", warn: "#f59e0b", danger: "#ef4444",
  },
  dark: {
    id: "dark", name: "Dark", dark: true,
    bg: "#0e0f14", surface: "#16171f", surfaceAlt: "#1c1e28", card: "#1d1e27", border: "#2b2d3b",
    text: "#f4f4f8", muted: "#9597ad", accent: "#7c3aed", onAccent: "#ffffff", accentText: "#c4b5fd", accentSoft: "#7c3aed24",
    success: "#10b981", warn: "#f59e0b", danger: "#ef4444",
  },
  light: {
    id: "light", name: "Light", dark: false,
    bg: "#f4f5f9", surface: "#eef0f6", surfaceAlt: "#e6e9f2", card: "#ffffff", border: "#dfe3ee",
    text: "#151621", muted: "#5a5f75", accent: "#5b5bd6", onAccent: "#ffffff", accentText: "#4338ca", accentSoft: "#5b5bd618",
    success: "#059669", warn: "#d97706", danger: "#dc2626",
  },
  resend: {
    id: "resend", name: "Resend", dark: true,
    bg: "#09090b", surface: "#111114", surfaceAlt: "#18181b", card: "#121215", border: "#27272a",
    text: "#f4f4f5", muted: "#a1a1aa", accent: "#fafafa", onAccent: "#09090b", accentText: "#ffffff", accentSoft: "#ffffff14",
    success: "#34d399", warn: "#f59e0b", danger: "#f43f5e",
  },
  glass: {
    id: "glass", name: "Glass", dark: true,
    bg: "#0c101b", surface: "#161d31", surfaceAlt: "#1e2742", card: "#1c253d", border: "#334168",
    text: "#f1f5f9", muted: "#97a6bc", accent: "#818cf8", onAccent: "#0b1024", accentText: "#a5b4fc", accentSoft: "#818cf826",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  matyou: {
    id: "matyou", name: "Material You", dark: false,
    bg: "#f4effa", surface: "#ebe3f6", surfaceAlt: "#e2d7f2", card: "#fdfbff", border: "#ded3ef",
    text: "#1d192b", muted: "#5c546e", accent: "#6750a4", onAccent: "#ffffff", accentText: "#4f378b", accentSoft: "#6750a41a",
    success: "#146c2e", warn: "#b36200", danger: "#b3261e",
  },
  obsidian: {
    id: "obsidian", name: "Obsidian OLED", dark: true,
    bg: "#000000", surface: "#06060b", surfaceAlt: "#0e0e16", card: "#0a0a11", border: "#25263a",
    text: "#ffffff", muted: "#9294b0", accent: "#6366f1", onAccent: "#ffffff", accentText: "#a5b4fc", accentSoft: "#6366f128",
    success: "#22c55e", warn: "#f59e0b", danger: "#ef4444",
  },
  holo: {
    id: "holo", name: "Holographic", dark: true,
    bg: "#0b0e1a", surface: "#14192d", surfaceAlt: "#1d2440", card: "#1b223b", border: "#2f3b66",
    text: "#f8fafc", muted: "#a5b5d8", accent: "#22d3ee", onAccent: "#081420", accentText: "#67e8f9", accentSoft: "#22d3ee24",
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

export const FLAIR_ICON_MAP: Record<string, string> = {
  // Avatars
  avatar_cat: "paw",
  "🐱": "paw",
  avatar_fox: "flame",
  "🦊": "flame",
  avatar_tiger: "flash",
  "🐯": "flash",
  avatar_dragon: "bonfire",
  "🐲": "bonfire",
  avatar_rocket: "rocket",
  "🚀": "rocket",
  avatar_ninja: "eye",
  "🥷": "eye",
  avatar_diamond: "diamond",
  "💎": "diamond",
  avatar_crystal: "planet",
  "🔮": "planet",
  // Pets
  pet_chick: "egg",
  "🐣": "egg",
  pet_penguin: "snow",
  "🐧": "snow",
  pet_frog: "leaf",
  "🐸": "leaf",
  pet_owl: "moon",
  "🦉": "moon",
  pet_turtle: "shield",
  "🐢": "shield",
  pet_octopus: "git-network",
  "🐙": "git-network",
  pet_alien: "game-controller",
  "👾": "game-controller",
  pet_ghost: "cloud",
  "👻": "cloud",
  pet_unicorn: "sparkles",
  "🦄": "sparkles",
  pet_phoenix: "flame",
  "🐦‍🔥": "flame",
  pet_wizard: "color-wand",
  "🧙": "color-wand",
  // Titles & Cosmetics & Utilities
  title_nightowl: "moon",
  "🌙": "moon",
  title_deepworker: "hourglass",
  "🧘": "hourglass",
  title_codemonkey: "code-slash",
  "💻": "code-slash",
  title_ironwill: "barbell",
  "⚔️": "barbell",
  title_grandmaster: "ribbon",
  "♟️": "ribbon",
  title_zenmaster: "compass",
  "☯️": "compass",
  title_legend: "trophy",
  "🏆": "trophy",
  freeze1: "snow",
  "❄️": "snow",
  deep_freeze: "cube",
  "🧊": "cube",
  cryo: "thermometer",
  "🌡️": "thermometer",
  unlock_year: "calendar",
  "🗓️": "calendar",
  unlock_export: "archive",
  "📦": "archive",
  confetti: "sparkles",
  "🎉": "sparkles",
  flame: "flame",
  "🔥": "flame",
  anim_title: "color-palette",
  "✨": "color-palette",
  rainbow_streak: "sunny",
  "🌈": "sunny",
  pfp_ring: "aperture",
  "💫": "aperture",
};

export function getFlairIconName(keyOrEmoji?: string | null, fallback = "sparkles"): any {
  if (!keyOrEmoji) return fallback;
  if (FLAIR_ICON_MAP[keyOrEmoji]) return FLAIR_ICON_MAP[keyOrEmoji];
  if (keyOrEmoji.startsWith("theme_")) return "color-palette";
  if (keyOrEmoji.startsWith("title_")) return "ribbon";
  if (keyOrEmoji.startsWith("pet_")) return "paw";
  if (keyOrEmoji.startsWith("avatar_")) return "person";
  return fallback;
}
