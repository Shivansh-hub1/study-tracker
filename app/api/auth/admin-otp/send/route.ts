import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { totpKeyMaterial } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { mailConfigured, sendAdminOtp } from "@/lib/mailer";
import { ADMIN_OTP_TTL_MS, generateOtpCode, hashOtpCode } from "@/lib/admin-otp";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`admin-otp-send:${clientIp(req)}`, 10, 900))) return tooMany(900);
  const { email } = await req.json().catch(() => ({}));
  const em = String(email || "").toLowerCase().trim();
  if (!em || !em.includes("@")) {
    return NextResponse.json({ error: "Enter a valid admin email" }, { status: 400 });
  }

  const db = await getDb();
  const row = (await db.get(
    "SELECT id, name, email, role FROM users WHERE email = ?",
    em
  )) as { id: number; name: string; email: string; role: string } | undefined;

  if (!row || row.role !== "admin") {
    await logAudit(db, { category: "login", action: "login.email_otp.denied", actorEmail: em, status: "fail", ...reqMeta(req), detail: "Non-admin or unknown email" });
    return NextResponse.json({ error: "OTP login is enabled only for admin accounts" }, { status: 403 });
  }
  if (!mailConfigured()) {
    return NextResponse.json({ error: "Email OTP is not configured (set RESEND_API_KEY)" }, { status: 503 });
  }
  if (!(await limit(`admin-otp-u:${row.id}:email`, 5, 900))) return tooMany(900);

  const code = generateOtpCode();
  const codeHash = await hashOtpCode(totpKeyMaterial(), row.id, code);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ADMIN_OTP_TTL_MS).toISOString();

  await db.run(
    "UPDATE admin_otps SET used_at = ? WHERE user_id = ? AND channel = 'email' AND used_at IS NULL",
    now,
    row.id
  );
  const ins = await db.run(
    "INSERT INTO admin_otps (user_id, channel, target, code_hash, attempts, expires_at, created_at) VALUES (?,?,?,?,0,?,?)",
    row.id,
    "email",
    row.email,
    codeHash,
    expiresAt,
    now
  );

  try {
    const sent = await sendAdminOtp(row.email, row.name, code);
    if (!sent) throw new Error("Email provider returned false");
  } catch (e: any) {
    await db.run("DELETE FROM admin_otps WHERE id = ?", ins.lastInsertRowid).catch(() => {});
    return NextResponse.json({ error: e?.message || "Failed to send OTP email" }, { status: 502 });
  }

  await logAudit(db, { category: "login", action: "login.email_otp.sent", actorUserId: row.id, actorEmail: row.email, ...reqMeta(req) });
  return NextResponse.json({ ok: true, hint: row.email.replace(/(^.).*(@.*$)/, "$1•••$2") });
}
