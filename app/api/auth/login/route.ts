import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb, featureOn } from "@/lib/db";
import { signToken, sign2faChallenge, setAuthCookie } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { limit, clientIp, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const { email, password } = await req.json().catch(() => ({}));
  const em = String(email || "").toLowerCase().trim();
  const pw = String(password || "");
  if (!em || !pw) return NextResponse.json({ error: "Email and password are required" }, { status: 400 });
  const ip = clientIp(req);
  if (!(await limit(`login:${ip}`, 30, 900)) || !(await limit(`login:${ip}:${em}`, 10, 900))) return tooMany(900);
  if (pw.length > 128) return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  const db = await getDb();
  const user = (await db.get("SELECT id, password_hash, totp_enabled FROM users WHERE email = ?", em)) as any;
  // compareSync: bcryptjs async calls setImmediate, which crashes the Edge runtime.
  if (!user || !bcrypt.compareSync(pw, user.password_hash)) {
    await logAudit(db, { category: "login", action: "login.password.fail", actorEmail: em, status: "fail", ...reqMeta(req), detail: user ? "Wrong password" : "Unknown email" });
    return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  }
  if (user.totp_enabled && (await featureOn(db, "two_factor"))) {
    const challengeToken = await sign2faChallenge(user.id);
    await logAudit(db, { category: "login", action: "login.2fa.challenge", actorUserId: user.id, actorEmail: em, ...reqMeta(req), detail: "Password OK; awaiting 2FA" });
    return NextResponse.json({ requires2fa: true, challengeToken });
  }
  db.run("UPDATE users SET last_active_at = ? WHERE id = ?", new Date().toISOString(), user.id).catch(() => {});
  const token = await signToken(user.id);
  setAuthCookie(token);
  await logAudit(db, { category: "login", action: "login.password.ok", actorUserId: user.id, actorEmail: em, ...reqMeta(req) });
  return NextResponse.json({ ok: true, token });
}
