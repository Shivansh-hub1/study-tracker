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

export const FOCUSIFY_BGS = [
  { id: "castle" as const, name: "Misty Castle", src: "/themes/focusify-castle.webp" },
  { id: "lake" as const, name: "Highland Lake", src: "/themes/focusify-lake.webp" },
  { id: "city" as const, name: "Tokyo Twilight", src: "/themes/focusify-city.webp" },
] as const;

export type ThemeId = (typeof THEMES)[number]["id"];
export type FocusifyBg = (typeof FOCUSIFY_BGS)[number]["id"];

export const DEFAULT_THEME_ID: ThemeId = "dark";
export const DEFAULT_FOCUSIFY_BG: FocusifyBg = "castle";

const VALID_THEME_IDS = new Set<string>(THEMES.map((t) => t.id));
const VALID_FOCUSIFY_BGS = new Set<string>(FOCUSIFY_BGS.map((b) => b.id));

export function normalizeThemeId(v: unknown): ThemeId {
  return typeof v === "string" && VALID_THEME_IDS.has(v) ? (v as ThemeId) : DEFAULT_THEME_ID;
}

export function normalizeFocusifyBg(v: unknown): FocusifyBg {
  return typeof v === "string" && VALID_FOCUSIFY_BGS.has(v) ? (v as FocusifyBg) : DEFAULT_FOCUSIFY_BG;
}

export function isValidThemeId(v: unknown): v is ThemeId {
  return typeof v === "string" && VALID_THEME_IDS.has(v);
}

export function isValidFocusifyBg(v: unknown): v is FocusifyBg {
  return typeof v === "string" && VALID_FOCUSIFY_BGS.has(v);
}
