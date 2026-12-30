import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { verifyFirebasePhoneToken } from "@/lib/firebase-phone";
import { limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  if (!(await limit(`phone-link:${admin.id}`, 10, 900))) return tooMany(900);

  const { idToken } = await req.json().catch(() => ({}));
  if (typeof idToken !== "string" || !idToken) {
    return NextResponse.json({ error: "Firebase ID token is required" }, { status: 400 });
  }
  const verified = await verifyFirebasePhoneToken(idToken);
  if (!verified) {
    return NextResponse.json({ error: "Invalid or expired phone verification token" }, { status: 401 });
  }

  const db = await getDb();
  const conflict = (await db.get(
    "SELECT id FROM users WHERE phone = ? AND id != ?",
    verified.phone,
    admin.id
  )) as { id: number } | undefined;
  if (conflict) {
    return NextResponse.json({ error: "This mobile number is already linked to another account" }, { status: 409 });
  }

  const now = new Date().toISOString();
  await db.run(
    "UPDATE users SET phone = ?, phone_verified_at = ? WHERE id = ?",
    verified.phone,
    now,
    admin.id
  );
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    admin.id, "linked", "phone_otp", "Admin linked verified phone number", now
  ).catch(() => {});

  return NextResponse.json({ ok: true, phone: verified.phone, phoneVerifiedAt: now });
}

export async function DELETE() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const db = await getDb();
  await db.run("UPDATE users SET phone = NULL, phone_verified_at = NULL WHERE id = ?", admin.id);
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    admin.id, "removed", "phone_otp", "Admin unlinked phone number", new Date().toISOString()
  ).catch(() => {});
  return NextResponse.json({ ok: true });
}
