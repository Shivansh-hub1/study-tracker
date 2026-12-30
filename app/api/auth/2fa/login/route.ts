import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getDb } from "@/lib/db";
import { setAuthCookie, signToken, totpKeyMaterial, verify2faChallenge } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { consumeBackupCode, decryptTotpSecret, verifyTotp } from "@/lib/totp";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const ip = clientIp(req);
  if (!(await limit(`2fa-login:${ip}`, 15, 900))) return tooMany(900);

  const body = await req.json().catch(() => ({}));
  const challengeToken = String(body.challengeToken || "").trim() || cookies().get("ff_2fa_challenge")?.value || "";
  const code = String(body.code || "").trim();
  if (!challengeToken || !code) {
    return NextResponse.json({ error: "Verification code is required" }, { status: 400 });
  }

  const ch = await verify2faChallenge(challengeToken);
  if (!ch) {
    return NextResponse.json({ error: "2FA challenge expired. Please sign in again." }, { status: 401 });
  }
  if (!(await limit(`2fa-login-u:${ch.uid}`, 10, 900))) return tooMany(900);

  const db = await getDb();
  const user = (await db.get(
    "SELECT id, token_version, totp_secret, totp_enabled, totp_backup_hashes, totp_last_step FROM users WHERE id = ?",
    ch.uid
  )) as {
    id: number;
    token_version?: number;
    totp_secret?: string;
    totp_enabled?: number;
    totp_backup_hashes?: string;
    totp_last_step?: number;
  } | undefined;

  if (!user || ch.tv !== Number(user.token_version ?? 0) || !user.totp_enabled || !user.totp_secret) {
    return NextResponse.json({ error: "2FA challenge is no longer valid" }, { status: 401 });
  }

  const secret = await decryptTotpSecret(user.totp_secret, totpKeyMaterial());
  const lastStep = Number(user.totp_last_step ?? -1);
  const matchedStep = secret ? await verifyTotp(secret, code, lastStep) : null;

  if (matchedStep !== null) {
    // Atomic step bump prevents replaying the same 6-digit code concurrently.
    const upd = await db.run(
      "UPDATE users SET totp_last_step = ? WHERE id = ? AND totp_last_step < ?",
      matchedStep,
      user.id,
      matchedStep
    );
    if (upd.changes !== 1) {
      await logAudit(db, { category: "login", action: "login.2fa.fail", actorUserId: user.id, status: "fail", ...reqMeta(req), detail: "TOTP replay blocked" });
      return NextResponse.json({ error: "Code already used. Wait for the next 30-second code." }, { status: 401 });
    }
  } else {
    const oldJson = user.totp_backup_hashes || "[]";
    const bk = await consumeBackupCode(code, oldJson);
    if (!bk.ok) {
      await logAudit(db, { category: "login", action: "login.2fa.fail", actorUserId: user.id, status: "fail", ...reqMeta(req), detail: "Invalid TOTP or backup code" });
      return NextResponse.json({ error: "Invalid verification or backup code" }, { status: 401 });
    }
    // Optimistic CAS ensures each single-use backup code can only succeed once.
    const upd = await db.run(
      "UPDATE users SET totp_backup_hashes = ? WHERE id = ? AND totp_backup_hashes = ?",
      bk.nextJson,
      user.id,
      oldJson
    );
    if (upd.changes !== 1) {
      await logAudit(db, { category: "login", action: "login.2fa.fail", actorUserId: user.id, status: "fail", ...reqMeta(req), detail: "Backup code replay blocked" });
      return NextResponse.json({ error: "Backup code already used" }, { status: 401 });
    }
  }

  cookies().set("ff_2fa_challenge", "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  });
  db.run("UPDATE users SET last_active_at = ? WHERE id = ?", new Date().toISOString(), user.id).catch(() => {});
  const token = await signToken(user.id);
  setAuthCookie(token);
  await logAudit(db, { category: "login", action: "login.2fa.ok", actorUserId: user.id, ...reqMeta(req), detail: matchedStep !== null ? "method=totp" : "method=backup_code" });
  return NextResponse.json({ ok: true, token });
}
