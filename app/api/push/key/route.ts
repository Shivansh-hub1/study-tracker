import { NextResponse } from "next/server";
import { vapidPublicKey } from "@/lib/push";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const key = vapidPublicKey();
  if (!key) return NextResponse.json({ key: null, configured: false }, { headers: { "Cache-Control": "no-store" } });
  return NextResponse.json(
    { key },
    {
      headers: {
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=86400",
        "CDN-Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
        "Vercel-CDN-Cache-Control": "public, max-age=86400, stale-while-revalidate=86400",
      },
    }
  );
}
