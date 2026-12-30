import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function DELETE() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  const db = await getDb();
  await db.run("UPDATE users SET phone = NULL, phone_verified_at = NULL WHERE id = ?", admin.id);
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    admin.id, "removed", "admin_sms_otp", "Admin unlinked phone number", new Date().toISOString()
  ).catch(() => {});
  return NextResponse.json({ ok: true });
}
