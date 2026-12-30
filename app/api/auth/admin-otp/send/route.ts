import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser, totpKeyMaterial } from "@/lib/auth";
import { mailConfigured, sendAdminOtp } from "@/lib/mailer";
import {
  ADMIN_OTP_TTL_MS,
  generateOtpCode,
  hashOtpCode,
  maskPhone,
  normalizePhone,
  sendTextbeltSms,
} from "@/lib/admin-otp";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`admin-otp-send:${clientIp(req)}`, 10, 900))) return tooMany(900);
  const body = await req.json().catch(() => ({}));
  const channel = body.channel === "sms" ? "sms" : body.channel === "email" ? "email" : null;
  const purpose = body.purpose === "link" ? "link" : "login";
  if (!channel) return NextResponse.json({ error: "channel must be 'email' or 'sms'" }, { status: 400 });

  const db = await getDb();
  let userId = 0;
  let userName = "Admin";
  let userEmail = "";
  let target = "";

  if (purpose === "link") {
    if (channel !== "sms") return NextResponse.json({ error: "Only SMS OTP can link a phone number" }, { status: 400 });
    const admin = await getAdminUser();
    if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
    const phone = normalizePhone(body.phone);
    if (!phone) return NextResponse.json({ error: "Enter a valid mobile number (e.g. +919876543210)" }, { status: 400 });
    const conflict = await db.get("SELECT id FROM users WHERE phone = ? AND id != ?", phone, admin.id);
    if (conflict) return NextResponse.json({ error: "This mobile number is already linked to another account" }, { status: 409 });
    userId = admin.id;
    userName = admin.name;
    target = phone;
  } else {
    const em = String(body.email || "").toLowerCase().trim();
    const rawPhone = normalizePhone(body.phone);
    const row = (em
      ? await db.get("SELECT id, name, email, role, phone FROM users WHERE email = ?", em)
      : rawPhone
        ? await db.get("SELECT id, name, email, role, phone FROM users WHERE phone = ?", rawPhone)
        : undefined) as { id: number; name: string; email: string; role: string; phone?: string | null } | undefined;

    if (!row || row.role !== "admin") {
      return NextResponse.json({ error: "OTP login is enabled only for admin accounts" }, { status: 403 });
    }
    userId = row.id;
    userName = row.name;
    userEmail = row.email;
    if (channel === "email") {
      if (!mailConfigured()) {
        return NextResponse.json({ error: "Email OTP is not configured (set RESEND_API_KEY)" }, { status: 503 });
      }
      target = row.email;
    } else {
      if (!row.phone) {
        return NextResponse.json({ error: "No mobile number linked to this admin account yet" }, { status: 400 });
      }
      target = row.phone;
    }
  }

  if (!(await limit(`admin-otp-u:${userId}:${channel}`, 5, 900))) return tooMany(900);

  const code = generateOtpCode();
  const codeHash = await hashOtpCode(totpKeyMaterial(), userId, channel, code);
  const now = new Date().toISOString();
  const expiresAt = new Date(Date.now() + ADMIN_OTP_TTL_MS).toISOString();

  await db.run(
    "UPDATE admin_otps SET used_at = ? WHERE user_id = ? AND channel = ? AND used_at IS NULL",
    now,
    userId,
    channel
  );
  const ins = await db.run(
    "INSERT INTO admin_otps (user_id, channel, target, code_hash, attempts, expires_at, created_at) VALUES (?,?,?,?,0,?,?)",
    userId,
    channel,
    target,
    codeHash,
    expiresAt,
    now
  );

  if (channel === "email") {
    try {
      const sent = await sendAdminOtp(userEmail, userName, code);
      if (!sent) throw new Error("Email provider returned false");
    } catch (e: any) {
      await db.run("DELETE FROM admin_otps WHERE id = ?", ins.lastInsertRowid).catch(() => {});
      return NextResponse.json({ error: e?.message || "Failed to send OTP email" }, { status: 502 });
    }
    return NextResponse.json({ ok: true, channel: "email", hint: userEmail.replace(/(^.).*(@.*$)/, "$1•••$2") });
  }

  const sms = await sendTextbeltSms(target, `Your FocusFlow admin code is ${code}. Valid for 5 minutes.`);
  if (!sms.ok) {
    await db.run("DELETE FROM admin_otps WHERE id = ?", ins.lastInsertRowid).catch(() => {});
    return NextResponse.json({ error: sms.error }, { status: 502 });
  }
  return NextResponse.json({ ok: true, channel: "sms", hint: maskPhone(target), quotaRemaining: sms.quotaRemaining });
}
