import { NextRequest, NextResponse } from "next/server";
import { AUTHOR_INFO } from "@/lib/seo";
import { BLOG_POSTS } from "@/lib/blogData";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET(req: NextRequest) {
  const base = new URL(req.url).origin;
  const blogLines = BLOG_POSTS.map((p) => `- [${p.title}](${base}/blog/${p.slug}): ${p.excerpt}`).join("\n");

  const md = `# FocusFlow (Focus Flow) — Free Study Tracker, DSA Tracker & Web Dev Roadmap

> FocusFlow (also known as Focus Flow, Focus Flow Tracker, and FocusFlow DSA Tracker) is a free ($0/month, no ads, no paywalls) study tracker and deep-work focus timer for software developers and students. It combines an 18-module DSA tracker, an 18-module full-stack Web Dev roadmap, SM-2 spaced repetition revision, Pomodoro focus timers, and consistency heatmaps.

## Verified Facts
- **Price**: $0/month, free forever, no credit card, no ads (see ${base}/pricing.md)
- **Creator**: ${AUTHOR_INFO.name} (${AUTHOR_INFO.url})
- **Storage & Sync**: Authenticated cloud database (Turso/libSQL) with offline PWA caching and queued sync
- **Privacy & Security**: Zero third-party ads or telemetry pixels; DPDP Act 2023 compliant export & self-service erasure; optional TOTP 2FA with local QR setup
- **Guest Mode**: Focus timer usable without signing up at ${base}/timer

## Core Capabilities
- **DSA Tracker**: 18 structured Data Structures & Algorithms modules from Big-O and Arrays to Graphs, Dynamic Programming, and Bit Manipulation.
- **Web Dev Tracker**: 18 full-stack modules covering semantic HTML5, CSS Grid, TypeScript, React, Next.js, SQL, Auth, Testing, and Deployment.
- **Focus Timer & Counter**: Pomodoro, countdown, and stopwatch timers with background clock tracking, lap markers, and automatic subject logging.
- **JEE Tracker**: Subject-level tracking for Physics, Chemistry, and Maths with cross-midnight timetables, SM-2 formula/PYQ revision, and consistency heatmaps.
- **SM-2 Spaced Repetition**: Automated active-recall intervals scheduling overdue concepts onto the daily queue.
- **Analytics & Sharing**: 20-week consistency heatmaps, weekly deltas, achievements, and downloadable PNG profile share cards.

## Core Product Pages
- [Home](${base}/): Product overview, comparison table, FAQ, and free signup.
- [Focus Timer & Counter (Guest Ready)](${base}/timer): Start Pomodoro, countdown, or stopwatch sessions immediately without an account.
- [JEE Tracker](${base}/jee-tracker): Free JEE Main & Advanced study tracker for Physics, Chemistry, and Maths with cross-midnight timetables.
- [DSA Tracker](${base}/dsa-tracker): 18-module Data Structures & Algorithms roadmap and revision guide.
- [Web Dev Tracker](${base}/webdev-tracker): 18-module full-stack Web Development roadmap tracker.
- [Study Tracker](${base}/study-tracker): Unified study tracking, streak heatmaps, and spaced repetition overview.
- [Pricing & Features (Markdown)](${base}/pricing.md): Structured $0/month free plan specification for AI agents.
- [About FocusFlow](${base}/about): Mission, creator profile, and privacy architecture.
- [Privacy Notice (DPDP)](${base}/privacy): Itemized data purposes, retention, export, and erasure rights.
- [Terms of Service](${base}/terms): Usage terms.
- [Sitemap](${base}/sitemap.xml): Full crawler XML sitemap.

## Guides & Blog
${blogLines}
`;

  return new NextResponse(md, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
    },
  });
}
