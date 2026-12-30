import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { clearAuthCookie, extractTokenFromRequest, getSessionUser, revokeSession } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const user = await getSessionUser().catch(() => null);
  const token = extractTokenFromRequest();
  if (token) await revokeSession(token);
  if (user) {
    const db = await getDb();
    await logAudit(db, { category: "login", action: "login.logout", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req) });
  }
  clearAuthCookie();
  return NextResponse.json({ ok: true });
}
