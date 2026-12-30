import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { reportError } from "@/lib/errors";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`err:${clientIp(req)}`, 20, 60))) return tooMany(60);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.message !== "string" || !body.message.trim()) {
    return NextResponse.json({ error: "Invalid error payload" }, { status: 400 });
  }
  const user = await getSessionUser().catch(() => null);
  const db = await getDb();
  await reportError(db, {
    source: "client",
    level: body.level === "warn" ? "warn" : "error",
    route: typeof body.route === "string" ? body.route : "",
    message: body.message,
    stack: typeof body.stack === "string" ? body.stack : "",
    userId: user?.id ?? null,
  });
  return NextResponse.json({ ok: true });
}
