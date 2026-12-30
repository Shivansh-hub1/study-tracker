import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb, ensureSettings } from "@/lib/db";
import { setAuthCookie, signToken } from "@/lib/auth";
import { adminPhoneAllowlist, verifyFirebasePhoneToken } from "@/lib/firebase-phone";
import { DPDP_NOTICE_VERSION } from "@/lib/dpdp";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`phone-login:${clientIp(req)}`, 10, 900))) return tooMany(900);
  const { idToken, mode, name, dpdpConsent } = await req.json().catch(() => ({}));
  if (typeof idToken !== "string" || !idToken) {
    return NextResponse.json({ error: "Firebase ID token is required" }, { status: 400 });
  }

  const verified = await verifyFirebasePhoneToken(idToken);
  if (!verified) {
    return NextResponse.json({ error: "Invalid or expired phone verification token" }, { status: 401 });
  }

  const db = await getDb();
  const existing = (await db.get(
    "SELECT id, role FROM users WHERE phone = ?",
    verified.phone
  )) as { id: number; role: string } | undefined;

  const now = new Date().toISOString();
  if (existing) {
    if (existing.role !== "admin") {
      return NextResponse.json({ error: "Phone OTP sign-in is enabled only for admin accounts" }, { status: 403 });
    }
    await db.run("UPDATE users SET last_active_at = ? WHERE id = ?", now, existing.id).catch(() => {});
    await db.run(
      "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
      existing.id, "login", "phone_otp", "Admin signed in via Firebase Phone OTP", now
    ).catch(() => {});
    const token = await signToken(existing.id);
    setAuthCookie(token);
    return NextResponse.json({ ok: true, token });
  }

  if (mode !== "signup") {
    return NextResponse.json({ error: "No admin account is linked to this mobile number" }, { status: 404 });
  }
  if (!adminPhoneAllowlist().has(verified.phone)) {
    return NextResponse.json({ error: "Phone OTP sign-up is restricted to allowlisted admin numbers" }, { status: 403 });
  }
  if (dpdpConsent !== true) {
    return NextResponse.json({ error: "Please accept the DPDP Privacy Notice to create your account" }, { status: 400 });
  }

  const nm = String(name || "Admin").trim().slice(0, 60) || "Admin";
  const digits = verified.phone.replace(/\D/g, "");
  const placeholderEmail = `admin-${digits}@phone.local`;
  const emailTaken = await db.get("SELECT id FROM users WHERE email = ?", placeholderEmail);
  if (emailTaken) {
    return NextResponse.json({ error: "An account already exists for this number" }, { status: 409 });
  }

  const info = await db.run(
    `INSERT INTO users (name, email, password_hash, role, emails_opt_out, consent_version, consent_given_at, phone, phone_verified_at, created_at)
     VALUES (?,?,?,?,?,?,?,?,?,?)`,
    nm,
    placeholderEmail,
    // hashSync: bcryptjs async calls setImmediate, which crashes the Edge runtime.
    bcrypt.hashSync(crypto.randomUUID(), 10),
    "admin",
    1,
    DPDP_NOTICE_VERSION,
    now,
    verified.phone,
    now,
    now
  );
  await ensureSettings(db, info.lastInsertRowid);
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    info.lastInsertRowid, "granted", "phone_otp_signup", `Admin phone signup v${DPDP_NOTICE_VERSION}`, now
  ).catch(() => {});

  const token = await signToken(info.lastInsertRowid);
  setAuthCookie(token);
  return NextResponse.json({ ok: true, token });
}
