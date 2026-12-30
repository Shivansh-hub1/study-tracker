import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { revokeAllSessions } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { limit, clientIp, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

async function sha256Hex(str: string) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function POST(req: NextRequest) {
  if (!(await limit(`reset:${clientIp(req)}`, 20, 900))) return tooMany(900);
  const { token, password } = await req.json().catch(() => ({}));
  const pw = String(password || "");
  if (!token || !pw) return NextResponse.json({ error: "Token and new password are required" }, { status: 400 });
  if (pw.length < 6 || pw.length > 128) return NextResponse.json({ error: "Password must be 6–128 characters" }, { status: 400 });
  const tokenHash = await sha256Hex(String(token));
  const db = await getDb();
  const nowIso = new Date().toISOString();
  const row = (await db.get(
    "SELECT user_id FROM password_resets WHERE token_hash = ? AND used = 0 AND expires_at > ?",
    tokenHash, nowIso
  )) as any;
  if (!row) {
    await logAudit(db, { category: "auth", action: "auth.password_reset.fail", status: "fail", ...reqMeta(req), detail: "Invalid or expired token" });
    return NextResponse.json({ error: "This reset link is invalid or has expired — request a new one" }, { status: 400 });
  }
  // Atomic single-use claim prevents concurrent replays of the same token.
  const claim = await db.run(
    "UPDATE password_resets SET used = 1 WHERE token_hash = ? AND used = 0 AND expires_at > ?",
    tokenHash, nowIso
  );
  if (claim.changes !== 1) {
    return NextResponse.json({ error: "This reset link is invalid or has expired — request a new one" }, { status: 400 });
  }
  await db.run(
    "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
    // hashSync: bcryptjs async calls setImmediate, which crashes the Edge runtime.
    bcrypt.hashSync(pw, 10),
    row.user_id
  );
  await db.run("UPDATE password_resets SET used = 1 WHERE user_id = ? AND used = 0", row.user_id);
  await revokeAllSessions(db, row.user_id);
  await logAudit(db, { category: "auth", action: "auth.password_reset.ok", actorUserId: row.user_id, ...reqMeta(req) });
  return NextResponse.json({ ok: true });
}
