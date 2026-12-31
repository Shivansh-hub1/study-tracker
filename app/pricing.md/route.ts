import { NextRequest, NextResponse } from "next/server";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET(req: NextRequest) {
  const base = new URL(req.url).origin;
  const md = `# Pricing — FocusFlow (Focus Flow)

Last verified: 2026-12-31

## Free Forever
- **Price**: $0/month (no credit card required, no trials, no ads)
- **Creator**: Shivansh Vishwakarma (https://github.com/Shivansh-hub1)
- **Limits**: Unlimited focus timer sessions, unlimited subjects, full 18-module DSA & WebDev roadmaps, unlimited study streaks and SM-2 revisions
- **Guest Access**: Focus timer available without creating an account at ${base}/timer
- **Included Features**:
  - Pomodoro, countdown, and stopwatch focus timers & counters with background tracking
  - JEE study tracking (Physics, Chemistry, Maths) with cross-midnight timetables
  - 18-module DSA tracker with SM-2 spaced repetition revision queue
  - 18-module full-stack WebDev roadmap tracker
  - GitHub-style 20-week study consistency heatmaps & weekly analytics
  - Custom timetables, habit tracking, goals, and live study rooms
  - Downloadable PNG profile share cards & optional public profile (${base}/u/<username>)
  - Multiple visual themes (including Notion Daylight/Graphite and Focusify Obsidian Glass)
  - Progressive Web App (PWA) with offline queue & cloud sync
  - Optional TOTP 2FA login with local QR setup
  - DPDP Act 2023 privacy controls: full data export and self-service account erasure
- **Paid Plans**: None. FocusFlow does not sell subscriptions or display advertisements.

## Key URLs
- Home: ${base}/
- Free Timer & Counter (no signup): ${base}/timer
- JEE Tracker: ${base}/jee-tracker
- DSA Tracker: ${base}/dsa-tracker
- WebDev Tracker: ${base}/webdev-tracker
- Study Tracker: ${base}/study-tracker
- Privacy Notice: ${base}/privacy
- About: ${base}/about
`;

  return new NextResponse(md, {
    headers: {
      "Content-Type": "text/markdown; charset=utf-8",
      "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=86400",
      "CDN-Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
    },
  });
}
