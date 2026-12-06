import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb, ensureSettings } from "@/lib/db";
import { signToken, setAuthCookie } from "@/lib/auth";
import { sendWelcome } from "@/lib/mailer";
import { DPDP_NOTICE_VERSION } from "@/lib/dpdp";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const { name, email, password, dpdpConsent, emailConsent } = await req.json().catch(() => ({}));
  const nm = String(name || "").trim();
  const em = String(email || "").toLowerCase().trim();
  const pw = String(password || "");
  if (!nm || !em || !pw) {
    return NextResponse.json({ error: "Name, email and password are required" }, { status: 400 });
  }
  if (nm.length > 60) {
    return NextResponse.json({ error: "Name must be 1–60 characters" }, { status: 400 });
  }
  if (em.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
    return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
  }
  if (pw.length < 6 || pw.length > 128) {
    return NextResponse.json({ error: "Password must be 6–128 characters" }, { status: 400 });
  }
  if (dpdpConsent !== true) {
    return NextResponse.json(
      { error: "Please accept the DPDP Privacy Notice to create your account" },
      { status: 400 }
    );
  }
  const db = await getDb();
  const exists = await db.get("SELECT id FROM users WHERE email = ?", em);
  if (exists) return NextResponse.json({ error: "An account with this email already exists" }, { status: 409 });

  const now = new Date().toISOString();
  const optInEmail = emailConsent === true;
  const info = await db.run(
    "INSERT INTO users (name, email, password_hash, role, emails_opt_out, consent_version, consent_given_at, created_at) VALUES (?,?,?,?,?,?,?,?)",
    nm,
    em,
    bcrypt.hashSync(pw, 10),
    "user",
    optInEmail ? 0 : 1,
    DPDP_NOTICE_VERSION,
    now,
    now
  );
  await ensureSettings(db, info.lastInsertRowid);
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    info.lastInsertRowid,
    "granted",
    "account",
    `Signup notice v${DPDP_NOTICE_VERSION}; studyEmails=${optInEmail ? "on" : "off"}`,
    now
  ).catch(() => {});

  const token = await signToken(info.lastInsertRowid);
  setAuthCookie(token);
  // Only send welcome email if the user explicitly opted into study emails (DPDP Rule 4)
  if (optInEmail) {
    try {
      await sendWelcome(em, nm);
    } catch (e) {
      console.error("welcome email failed", e);
    }
  }
  return NextResponse.json({ ok: true, token });
}
