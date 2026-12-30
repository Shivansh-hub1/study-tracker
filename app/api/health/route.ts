import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { getRedis } from "@/lib/api-cache";
import { mailConfigured } from "@/lib/mailer";
import { cronAuthorized } from "@/lib/cron-auth";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET(req: NextRequest) {
  const t0 = Date.now();
  let dbStatus: "ok" | "error" = "error";
  let schemaVersion: string | null = null;
  let errorCount24h = 0;

  try {
    const db = await getDb();
    const row = (await db.get("SELECT value FROM _meta WHERE key = 'schema_v'")) as { value?: string } | undefined;
    schemaVersion = row?.value ?? null;
    dbStatus = "ok";

    const detailed = cronAuthorized(req) || !!(await getAdminUser().catch(() => null));
    if (detailed) {
      const since = new Date(Date.now() - 86400_000).toISOString();
      const errRow = (await db.get("SELECT COALESCE(SUM(count), 0) as c FROM error_logs WHERE last_seen_at >= ?", since)) as { c?: number } | undefined;
      errorCount24h = Number(errRow?.c ?? 0);
      let redisStatus: "ok" | "unconfigured" | "error" = "unconfigured";
      const redis = getRedis();
      if (redis) {
        try {
          await Promise.race([redis.ping(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 800))]);
          redisStatus = "ok";
        } catch {
          redisStatus = "error";
        }
      }
      return NextResponse.json(
        {
          status: dbStatus === "ok" && redisStatus !== "error" ? "ok" : "degraded",
          db: dbStatus,
          redis: redisStatus,
          emailConfigured: mailConfigured(),
          schemaVersion,
          errorCount24h,
          latencyMs: Date.now() - t0,
          ts: new Date().toISOString(),
        },
        { status: dbStatus === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } }
      );
    }
  } catch {
    dbStatus = "error";
  }

  return NextResponse.json(
    {
      status: dbStatus === "ok" ? "ok" : "degraded",
      db: dbStatus,
      latencyMs: Date.now() - t0,
      ts: new Date().toISOString(),
    },
    { status: dbStatus === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
