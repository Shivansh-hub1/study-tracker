const { URL } = require("node:url");

const DEFAULT_APP_URL = "https://studytracker.newtonsir869.workers.dev";
const DEFAULT_RELEASES_URL = "https://github.com/Shivansh-hub1/study-tracker/releases/tag/desktop-latest";

const OAUTH_HOSTS = new Set([
  "accounts.google.com",
  "apis.google.com",
  "oauth2.googleapis.com",
  "ssl.gstatic.com",
  "accounts.youtube.com",
]);

const QUICK_ROUTES = [
  { label: "Dashboard", path: "/dashboard", accelerator: "CmdOrCtrl+1" },
  { label: "Focus Timer", path: "/timer", accelerator: "CmdOrCtrl+2" },
  { label: "Timetable", path: "/timetable", accelerator: "CmdOrCtrl+9" },
  { label: "Subjects & Log", path: "/subjects", accelerator: "CmdOrCtrl+3" },
  { label: "DSA Journey", path: "/dsa", accelerator: "CmdOrCtrl+4" },
  { label: "Web Dev Roadmap", path: "/webdev", accelerator: "CmdOrCtrl+5" },
  { label: "Expense Tracker", path: "/expenses", accelerator: "CmdOrCtrl+6" },
  { label: "Study Room", path: "/room", accelerator: "CmdOrCtrl+7" },
  { label: "Progress & Analytics", path: "/progress", accelerator: "CmdOrCtrl+8" },
  { label: "Achievements", path: "/achievements" },
  { label: "XP Shop", path: "/shop" },
  { label: "Settings & Privacy", path: "/settings", accelerator: "CmdOrCtrl+," },
  { label: "Admin Panel", path: "/admin" },
];

const COMPACT_BOUNDS = { width: 460, height: 700 };
const DEFAULT_BOUNDS = { width: 1280, height: 820 };

function resolveAppOrigin(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return DEFAULT_APP_URL;
  try {
    const u = new URL(rawUrl.trim());
    const localHttp = u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
    if (u.protocol === "https:" || localHttp) return u.origin;
  } catch {}
  return DEFAULT_APP_URL;
}

function normalizeRoutePath(routePath) {
  if (typeof routePath !== "string") return "/dashboard";
  const trimmed = routePath.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return "/dashboard";
  return trimmed;
}

function buildAppUrl(appOrigin, routePath = "/dashboard") {
  return `${resolveAppOrigin(appOrigin)}${normalizeRoutePath(routePath)}`;
}

function classifyNavigationUrl(targetUrl, appOrigin) {
  if (!targetUrl || typeof targetUrl !== "string") return "deny";
  let parsed;
  try {
    parsed = new URL(targetUrl);
  } catch {
    return "deny";
  }

  if (parsed.protocol === "mailto:") return "external";
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return "deny";

  const trustedOrigin = resolveAppOrigin(appOrigin);
  if (parsed.origin === trustedOrigin) return "in-app";
  if (OAUTH_HOSTS.has(parsed.hostname.toLowerCase())) return "in-app";
  return "external";
}

function isTrustedSender(senderUrl, appOrigin) {
  if (!senderUrl || typeof senderUrl !== "string") return false;
  try {
    return new URL(senderUrl).origin === resolveAppOrigin(appOrigin);
  } catch {
    return false;
  }
}

function sanitizeWindowState(raw, workAreas = []) {
  const src = raw && typeof raw === "object" ? raw : {};
  const compact = Boolean(src.compact);
  const alwaysOnTop = Boolean(src.alwaysOnTop);
  const closeToTray = src.closeToTray !== false;
  const isMaximized = Boolean(src.isMaximized);

  let width = Number(src.width);
  let height = Number(src.height);
  if (!Number.isFinite(width) || width < 360) width = compact ? COMPACT_BOUNDS.width : DEFAULT_BOUNDS.width;
  if (!Number.isFinite(height) || height < 480) height = compact ? COMPACT_BOUNDS.height : DEFAULT_BOUNDS.height;

  const areas = Array.isArray(workAreas) ? workAreas : [];
  let x = Number(src.x);
  let y = Number(src.y);
  let hasValidPos = false;

  if (Number.isFinite(x) && Number.isFinite(y) && areas.length > 0) {
    for (const wa of areas) {
      if (!wa || typeof wa !== "object") continue;
      const right = wa.x + wa.width;
      const bottom = wa.y + wa.height;
      const horizOverlap = Math.min(x + width, right) - Math.max(x, wa.x);
      const topVisible = y >= wa.y - 20 && y <= bottom - 60;
      if (horizOverlap >= 100 && topVisible) {
        width = Math.min(width, wa.width);
        height = Math.min(height, wa.height);
        hasValidPos = true;
        break;
      }
    }
  } else if (areas.length > 0 && areas[0]) {
    width = Math.min(width, areas[0].width);
    height = Math.min(height, areas[0].height);
  }

  return {
    width: Math.round(width),
    height: Math.round(height),
    ...(hasValidPos ? { x: Math.round(x), y: Math.round(y) } : {}),
    compact,
    alwaysOnTop,
    closeToTray,
    isMaximized,
  };
}

module.exports = {
  DEFAULT_APP_URL,
  DEFAULT_RELEASES_URL,
  OAUTH_HOSTS,
  QUICK_ROUTES,
  COMPACT_BOUNDS,
  DEFAULT_BOUNDS,
  resolveAppOrigin,
  normalizeRoutePath,
  buildAppUrl,
  classifyNavigationUrl,
  isTrustedSender,
  sanitizeWindowState,
};
