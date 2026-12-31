import { headers } from "next/headers";

export const SITE_NAME = "FocusFlow";
export const SITE_ALTERNATE_NAMES = [
  "Focus Flow",
  "Focus Flow Tracker",
  "FocusFlow Tracker",
  "Focus Flow DSA Tracker",
  "FocusFlow DSA Tracker",
  "FocusFlow JEE Tracker",
  "DSA Tracker",
  "Web Dev Tracker",
  "JEE Tracker",
  "Study Track",
  "Focus Counter",
  "Focus Flow Study Tracker",
  "FocusFlow by Shivansh Vishwakarma",
];
export const SITE_DESCRIPTION =
  "FocusFlow (Focus Flow) is a free study tracker, JEE tracker, and focus timer built by Shivansh Vishwakarma for students and developers. Track DSA & Web Dev roadmaps, JEE Physics/Chemistry/Maths progress, SM-2 spaced revision, and focus streaks.";

export const CANONICAL_SITE_URL =
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") ||
  (process.env.CF_PAGES_URL ? process.env.CF_PAGES_URL.replace(/\/$/, "") : "") ||
  (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "https://shivanshdev.qzz.io");

export const AUTHOR_INFO = {
  name: "Shivansh Vishwakarma",
  alternateName: ["Shivansh"],
  role: "Full-Stack Developer & Creator of FocusFlow",
  bio: "Full-stack software developer and student. Built FocusFlow to give learners a fast, free study workspace with Pomodoro timers, focus counters, structured JEE, DSA & WebDev roadmaps, SM-2 spaced repetition, and habit heatmaps.",
  url: "https://github.com/Shivansh-hub1",
  avatar: "/icon-192.webp",
};

export const SITE_KEYWORDS = [
  "Focus Flow",
  "FocusFlow",
  "Focus Flow tracker",
  "FocusFlow tracker",
  "study tracker",
  "best study tracker",
  "free study tracker",
  "study track",
  "jee tracker",
  "jee study tracker",
  "DSA tracker",
  "DSA practice tracker",
  "DSA roadmap",
  "web dev tracker",
  "web development tracker",
  "web development roadmap",
  "focus timer",
  "focus counter",
  "timer",
  "online timer",
  "pomodoro timer",
  "spaced repetition SM-2",
  "revision planner",
  "study planner",
  "exam countdown",
  "study streak",
  "habit tracker",
  "developer productivity",
  "LeetCode tracker",
  "coding tracker",
  "shivansh vishwakarma",
  "shivansh vishwakarma focusflow",
];

/** Absolute base URL of the current request (correct on localhost and production). */
export function siteBaseUrl() {
  try {
    const h = headers();
    const host = h.get("host");
    if (host) {
      const proto =
        h.get("x-forwarded-proto") || (host.startsWith("localhost") ? "http" : "https");
      return `${proto}://${host}`;
    }
  } catch {}
  return CANONICAL_SITE_URL;
}

/** Same, but always https and guaranteed for sitemap/robots. */
export function siteBaseUrlHttps() {
  try {
    const base = siteBaseUrl();
    if (base.startsWith("http://localhost")) return base;
    return base.replace(/^http:\/\//, "https://");
  } catch {
    return CANONICAL_SITE_URL;
  }
}
