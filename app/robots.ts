import type { MetadataRoute } from "next";
import { CANONICAL_SITE_URL } from "@/lib/seo";

export const runtime = "edge";

// Single wildcard rule keeps every search-discovery and user-retrieval agent eligible
// (Googlebot, Bingbot, OAI-SearchBot, Claude-SearchBot, PerplexityBot, ChatGPT-User, etc.)
// without silently excluding crawlers omitted from a named allowlist.
// /_next/ is intentionally NOT disallowed so search renderers can load CSS/JS chunks.
const DISALLOWED_ROUTES = [
  "/api/",
  "/dashboard",
  "/admin",
  "/settings",
  "/sessions",
  "/subjects",
  "/expenses",
  "/timetable",
  "/room",
  "/shop",
  "/dsa",
  "/webdev",
  "/revision",
  "/progress",
  "/achievements",
  "/offline",
  "/forgot",
  "/reset",
];

const ALLOWED_ROUTES = [
  "/",
  "/timer",
  "/jee-tracker",
  "/dsa-tracker",
  "/webdev-tracker",
  "/study-tracker",
  "/about",
  "/blog",
  "/blog/*",
  "/u/*",
  "/pricing.md",
  "/llms.txt",
  "/privacy",
  "/terms",
];

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ALLOWED_ROUTES,
        disallow: DISALLOWED_ROUTES,
      },
    ],
    sitemap: `${CANONICAL_SITE_URL}/sitemap.xml`,
    host: CANONICAL_SITE_URL,
  };
}
