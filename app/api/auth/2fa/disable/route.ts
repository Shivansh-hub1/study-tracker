import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser, totpKeyMaterial } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { consumeBackupCode, decryptTotpSecret, verifyTotp } from "@/lib/totp";
import { limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`2fa-disable:${user.id}`, 10, 900))) return tooMany(900);

  const { code } = await req.json().catch(() => ({}));
  const cleanCode = String(code || "").trim();
  if (!cleanCode) return NextResponse.json({ error: "Enter a 6-digit code or backup code" }, { status: 400 });

  const db = await getDb();
  const row = (await db.get(
    "SELECT totp_secret, totp_enabled, totp_backup_hashes, totp_last_step FROM users WHERE id = ?",
    user.id
  )) as { totp_secret?: string; totp_enabled?: number; totp_backup_hashes?: string; totp_last_step?: number } | undefined;

  if (!row?.totp_enabled || !row.totp_secret) {
    return NextResponse.json({ error: "2FA is not enabled" }, { status: 400 });
  }
  const secret = await decryptTotpSecret(row.totp_secret, totpKeyMaterial());
  const totpStep = secret ? await verifyTotp(secret, cleanCode, Number(row.totp_last_step ?? -1)) : null;
  let valid = totpStep !== null;
  if (!valid) {
    const bk = await consumeBackupCode(cleanCode, row.totp_backup_hashes || "[]");
    valid = bk.ok;
  }
  if (!valid) {
    return NextResponse.json({ error: "Invalid authenticator or backup code" }, { status: 400 });
  }

  await db.run(
    "UPDATE users SET totp_enabled = 0, totp_secret = NULL, totp_backup_hashes = '[]', totp_last_step = -1 WHERE id = ?",
    user.id
  );
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    user.id, "disabled", "two_factor_auth", "TOTP 2FA disabled", new Date().toISOString()
  ).catch(() => {});
  await logAudit(db, { category: "auth", action: "auth.2fa.disabled", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req) });

  return NextResponse.json({ ok: true });
}
