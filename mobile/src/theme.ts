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

export const APP_THEMES: Record<string, ThemePalette> = {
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
  aurora: {
    id: "aurora", name: "Aurora", dark: true,
    bg: "#081217", surface: "#0e1d24", surfaceAlt: "#142730", card: "#132630", border: "#1e3a46",
    text: "#ecfeff", muted: "#83b8c3", accent: "#2dd4bf", onAccent: "#071418", accentText: "#5eead4", accentSoft: "#2dd4bf22",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  sunset: {
    id: "sunset", name: "Sunset", dark: true,
    bg: "#160d14", surface: "#22141d", surfaceAlt: "#2b1a25", card: "#291923", border: "#422737",
    text: "#fff1f2", muted: "#cfa7b6", accent: "#fb7185", onAccent: "#1f0910", accentText: "#fda4af", accentSoft: "#fb718524",
    success: "#34d399", warn: "#fbbf24", danger: "#f43f5e",
  },
  ocean: {
    id: "ocean", name: "Ocean", dark: true,
    bg: "#091424", surface: "#0f2038", surfaceAlt: "#162c4b", card: "#142947", border: "#213f69",
    text: "#eff6ff", muted: "#90b4df", accent: "#38bdf8", onAccent: "#071522", accentText: "#7dd3fc", accentSoft: "#38bdf822",
    success: "#34d399", warn: "#fbbf24", danger: "#f87171",
  },
  forest: {
    id: "forest", name: "Forest", dark: true,
    bg: "#0a140f", surface: "#112118", surfaceAlt: "#182d21", card: "#162b1f", border: "#224331",
    text: "#ecfdf5", muted: "#88b89b", accent: "#34d399", onAccent: "#081a10", accentText: "#6ee7b7", accentSoft: "#34d39922",
    success: "#4ade80", warn: "#fbbf24", danger: "#f87171",
  },
  sakura: {
    id: "sakura", name: "Sakura", dark: false,
    bg: "#fff5f7", surface: "#fcecef", surfaceAlt: "#f9dfe6", card: "#ffffff", border: "#f7cad6",
    text: "#3a1624", muted: "#7e485c", accent: "#db2777", onAccent: "#ffffff", accentText: "#be185d", accentSoft: "#ec48991a",
    success: "#059669", warn: "#d97706", danger: "#e11d48",
  },
  dracula: {
    id: "dracula", name: "Dracula", dark: true,
    bg: "#1c1d27", surface: "#262834", surfaceAlt: "#313445", card: "#2e313f", border: "#44475a",
    text: "#f8f8f2", muted: "#abb5d3", accent: "#bd93f9", onAccent: "#1c1d27", accentText: "#d8b4fe", accentSoft: "#bd93f926",
    success: "#50fa7b", warn: "#ffb86c", danger: "#ff5555",
  },
  nord: {
    id: "nord", name: "Nord", dark: true,
    bg: "#222731", surface: "#2c323e", surfaceAlt: "#373e4d", card: "#373e4d", border: "#4c566a",
    text: "#eceff4", muted: "#a7b3c7", accent: "#88c0d0", onAccent: "#1f252e", accentText: "#a3d5e3", accentSoft: "#88c0d026",
    success: "#a3be8c", warn: "#ebcb8b", danger: "#bf616a",
  },
  vapor: {
    id: "vapor", name: "Vaporwave", dark: true,
    bg: "#110824", surface: "#1b0f36", surfaceAlt: "#26164a", card: "#231445", border: "#3d2273",
    text: "#faf5ff", muted: "#bfa9ea", accent: "#06b6d4", onAccent: "#091722", accentText: "#67e8f9", accentSoft: "#06b6d426",
    success: "#34d399", warn: "#fbbf24", danger: "#fb7185",
  },
  coffee: {
    id: "coffee", name: "Coffee", dark: true,
    bg: "#15100c", surface: "#211913", surfaceAlt: "#2c2119", card: "#291e17", border: "#423125",
    text: "#faf4ef", muted: "#c3a896", accent: "#d97706", onAccent: "#1f1207", accentText: "#fbbf24", accentSoft: "#d9770626",
    success: "#4ade80", warn: "#fbbf24", danger: "#f87171",
  },
  royal: {
    id: "royal", name: "Royal Gold", dark: true,
    bg: "#110f19", surface: "#1a1726", surfaceAlt: "#252136", card: "#231f33", border: "#3a3352",
    text: "#fefce8", muted: "#bbb1cd", accent: "#eab308", onAccent: "#1b1404", accentText: "#fde047", accentSoft: "#eab30824",
    success: "#34d399", warn: "#f59e0b", danger: "#f87171",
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
