import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser, totpKeyMaterial } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { decryptTotpSecret, generateBackupCodes, hashBackupCode, verifyTotp } from "@/lib/totp";
import { limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`2fa-verify:${user.id}`, 10, 900))) return tooMany(900);

  const { code } = await req.json().catch(() => ({}));
  const db = await getDb();
  const row = (await db.get(
    "SELECT totp_secret, totp_enabled FROM users WHERE id = ?",
    user.id
  )) as { totp_secret?: string; totp_enabled?: number } | undefined;

  if (!row?.totp_secret) {
    return NextResponse.json({ error: "Start 2FA setup first" }, { status: 400 });
  }
  if (row.totp_enabled) {
    return NextResponse.json({ error: "2FA is already enabled" }, { status: 400 });
  }
  const secret = await decryptTotpSecret(row.totp_secret, totpKeyMaterial());
  if (!secret) {
    return NextResponse.json({ error: "Stored 2FA secret could not be read; restart setup" }, { status: 500 });
  }
  const matchedStep = await verifyTotp(secret, String(code || ""));
  if (matchedStep === null) {
    return NextResponse.json({ error: "Invalid 6-digit code. Check your authenticator clock." }, { status: 400 });
  }

  const backupCodes = generateBackupCodes(8);
  const hashes = await Promise.all(backupCodes.map(hashBackupCode));
  await db.run(
    "UPDATE users SET totp_enabled = 1, totp_backup_hashes = ?, totp_last_step = ? WHERE id = ?",
    JSON.stringify(hashes),
    matchedStep,
    user.id
  );
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    user.id, "enabled", "two_factor_auth", "TOTP 2FA enabled", new Date().toISOString()
  ).catch(() => {});
  await logAudit(db, { category: "auth", action: "auth.2fa.enabled", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req) });

  return NextResponse.json({ ok: true, backupCodes });
}
