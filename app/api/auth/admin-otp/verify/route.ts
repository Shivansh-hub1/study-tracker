import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser, setAuthCookie, signToken, totpKeyMaterial } from "@/lib/auth";
import { ADMIN_OTP_MAX_ATTEMPTS, normalizePhone, verifyOtpHash } from "@/lib/admin-otp";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`admin-otp-v:${clientIp(req)}`, 15, 900))) return tooMany(900);
  const body = await req.json().catch(() => ({}));
  const channel = body.channel === "sms" ? "sms" : body.channel === "email" ? "email" : null;
  const purpose = body.purpose === "link" ? "link" : "login";
  const code = String(body.code || "").replace(/\s+/g, "");
  if (!channel || !/^\d{6}$/.test(code)) {
    return NextResponse.json({ error: "Enter a valid 6-digit OTP code" }, { status: 400 });
  }

  const db = await getDb();
  let userId = 0;

  if (purpose === "link") {
    if (channel !== "sms") return NextResponse.json({ error: "Only SMS OTP can link a phone number" }, { status: 400 });
    const admin = await getAdminUser();
    if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    userId = admin.id;
  } else {
    const em = String(body.email || "").toLowerCase().trim();
    const rawPhone = normalizePhone(body.phone);
    const row = (em
      ? await db.get("SELECT id, role FROM users WHERE email = ?", em)
      : rawPhone
        ? await db.get("SELECT id, role FROM users WHERE phone = ?", rawPhone)
        : undefined) as { id: number; role: string } | undefined;
    if (!row || row.role !== "admin") {
      return NextResponse.json({ error: "OTP login is enabled only for admin accounts" }, { status: 403 });
    }
    userId = row.id;
  }

  if (!(await limit(`admin-otp-vu:${userId}`, 10, 900))) return tooMany(900);

  const otpRow = (await db.get(
    `SELECT id, target, code_hash, attempts, expires_at
     FROM admin_otps
     WHERE user_id = ? AND channel = ? AND used_at IS NULL
     ORDER BY id DESC LIMIT 1`,
    userId,
    channel
  )) as { id: number; target: string; code_hash: string; attempts: number; expires_at: string } | undefined;

  const now = new Date().toISOString();
  if (!otpRow || otpRow.expires_at <= now) {
    return NextResponse.json({ error: "OTP expired or not found. Request a new code." }, { status: 401 });
  }
  if (Number(otpRow.attempts) >= ADMIN_OTP_MAX_ATTEMPTS) {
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

  const match = await verifyOtpHash(otpRow.code_hash, totpKeyMaterial(), userId, channel, code);
  if (!match) {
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

  if (purpose === "link") {
    const conflict = await db.get("SELECT id FROM users WHERE phone = ? AND id != ?", otpRow.target, userId);
    if (conflict) {
      return NextResponse.json({ error: "This mobile number is already linked to another account" }, { status: 409 });
    }
    await db.run("UPDATE users SET phone = ?, phone_verified_at = ? WHERE id = ?", otpRow.target, now, userId);
    await db.run(
      "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
      userId, "linked", "admin_sms_otp", "Admin linked phone via Textbelt OTP", now
    ).catch(() => {});
    return NextResponse.json({ ok: true, phone: otpRow.target, phoneVerifiedAt: now });
  }

  await db.run("UPDATE users SET last_active_at = ? WHERE id = ?", now, userId).catch(() => {});
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    userId, "login", `admin_${channel}_otp`, `Admin signed in via ${channel} OTP`, now
  ).catch(() => {});
  const token = await signToken(userId);
  setAuthCookie(token);
  return NextResponse.json({ ok: true, token });
}
