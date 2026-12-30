import { NextResponse } from "next/server";
import { getDb, featureOn, FEATURE_FLAG_KEYS } from "@/lib/db";

export const dynamic = "force-dynamic";
export const runtime = "edge";

// Public feature flags (read by AppShell & pages to show/hide features).
export async function GET() {
  const db = await getDb();
  const entries = Object.entries(FEATURE_FLAG_KEYS);
  const vals = await Promise.all(entries.map(([, key]) => featureOn(db, key)));
  const flags: Record<string, boolean> = {};
  entries.forEach(([name], i) => { flags[name] = vals[i]; });
  return NextResponse.json(flags, {
    headers: {
      "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=600",
      "CDN-Cache-Control": "public, max-age=300, stale-while-revalidate=600",
      "Vercel-CDN-Cache-Control": "public, max-age=300, stale-while-revalidate=600",
    },
  });
}
