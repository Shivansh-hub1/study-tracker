import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { setAuthCookie, signToken, totpKeyMaterial } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { ADMIN_OTP_MAX_ATTEMPTS, verifyOtpHash } from "@/lib/admin-otp";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`admin-otp-v:${clientIp(req)}`, 15, 900))) return tooMany(900);
  const { email, code } = await req.json().catch(() => ({}));
  const em = String(email || "").toLowerCase().trim();
  const cleanCode = String(code || "").replace(/\s+/g, "");
  if (!em || !/^\d{6}$/.test(cleanCode)) {
    return NextResponse.json({ error: "Enter a valid 6-digit OTP code" }, { status: 400 });
  }

  const db = await getDb();
  const row = (await db.get("SELECT id, role FROM users WHERE email = ?", em)) as { id: number; role: string } | undefined;
  if (!row || row.role !== "admin") {
    return NextResponse.json({ error: "OTP login is enabled only for admin accounts" }, { status: 403 });
  }
  if (!(await limit(`admin-otp-vu:${row.id}`, 10, 900))) return tooMany(900);

  const otpRow = (await db.get(
    `SELECT id, code_hash, attempts, expires_at
     FROM admin_otps
     WHERE user_id = ? AND channel = 'email' AND used_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    row.id
  )) as { id: number; code_hash: string; attempts: number; expires_at: string } | undefined;

  const now = new Date().toISOString();
  if (!otpRow || otpRow.expires_at <= now) {
    return NextResponse.json({ error: "OTP expired or not found. Request a new code." }, { status: 401 });
  }
  if (Number(otpRow.attempts) >= ADMIN_OTP_MAX_ATTEMPTS) {
    await logAudit(db, { category: "login", action: "login.email_otp.locked", actorUserId: row.id, actorEmail: em, status: "fail", ...reqMeta(req) });
    return NextResponse.json({ error: "Too many wrong attempts. Request a new OTP." }, { status: 429 });
  }

  const bump = await db.run(
    "UPDATE admin_otps SET attempts = attempts + 1 WHERE id = ? AND used_at IS NULL AND attempts < ?",
    otpRow.id,
    ADMIN_OTP_MAX_ATTEMPTS
  );
  if (bump.changes !== 1) {
    return NextResponse.json({ error: "OTP locked or already used. Request a new code." }, { status: 401 });
  }

  const match = await verifyOtpHash(otpRow.code_hash, totpKeyMaterial(), row.id, cleanCode);
  if (!match) {
    await logAudit(db, { category: "login", action: "login.email_otp.fail", actorUserId: row.id, actorEmail: em, status: "fail", ...reqMeta(req), detail: "Wrong OTP" });
    return NextResponse.json({ error: "Incorrect OTP code" }, { status: 401 });
  }

  const consume = await db.run(
    "UPDATE admin_otps SET used_at = ? WHERE id = ? AND used_at IS NULL",
    now,
    otpRow.id
  );
  if (consume.changes !== 1) {
    return NextResponse.json({ error: "OTP already used" }, { status: 401 });
  }

  await db.run("UPDATE users SET last_active_at = ? WHERE id = ?", now, row.id).catch(() => {});
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    row.id, "login", "admin_email_otp", "Admin signed in via email OTP", now
  ).catch(() => {});
  const token = await signToken(row.id);
  setAuthCookie(token);
  await logAudit(db, { category: "login", action: "login.email_otp.ok", actorUserId: row.id, actorEmail: em, ...reqMeta(req) });
  return NextResponse.json({ ok: true, token });
}
