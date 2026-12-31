import type { MetadataRoute } from "next";
import { CANONICAL_SITE_URL } from "@/lib/seo";
import { BLOG_POSTS } from "@/lib/blogData";

export const runtime = "edge";

const STATIC_ROUTES: Array<{
  path: string;
  lastModified: string;
  changeFrequency: "weekly" | "monthly" | "yearly";
  priority: number;
}> = [
  { path: "", lastModified: "2026-12-31", changeFrequency: "weekly", priority: 1.0 },
  { path: "/jee-tracker", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.9 },
  { path: "/dsa-tracker", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.9 },
  { path: "/webdev-tracker", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.9 },
  { path: "/study-tracker", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.9 },
  { path: "/timer", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.85 },
  { path: "/blog", lastModified: "2026-12-30", changeFrequency: "weekly", priority: 0.85 },
  { path: "/about", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.75 },
  { path: "/pricing.md", lastModified: "2026-12-31", changeFrequency: "monthly", priority: 0.6 },
  { path: "/privacy", lastModified: "2026-10-15", changeFrequency: "yearly", priority: 0.4 },
  { path: "/terms", lastModified: "2026-10-15", changeFrequency: "yearly", priority: 0.4 },
];

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...STATIC_ROUTES.map((r) => ({
      url: `${CANONICAL_SITE_URL}${r.path}`,
      lastModified: r.lastModified,
      changeFrequency: r.changeFrequency,
      priority: r.priority,
    })),
    ...BLOG_POSTS.map((post) => ({
      url: `${CANONICAL_SITE_URL}/blog/${post.slug}`,
      lastModified: post.date,
      changeFrequency: "monthly" as const,
      priority: post.slug === "focus-flow-dsa-tracker-guide" ? 0.9 : 0.8,
    })),
  ];
}
