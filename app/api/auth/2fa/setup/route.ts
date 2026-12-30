import { NextRequest, NextResponse } from "next/server";
import { getDb, featureOn } from "@/lib/db";
import { getSessionUser, totpKeyMaterial } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { buildOtpAuthUrl, encryptTotpSecret, generateTotpSecret } from "@/lib/totp";
import { limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`2fa-setup:${user.id}`, 10, 900))) return tooMany(900);
  const db = await getDb();
  if (!(await featureOn(db, "two_factor"))) {
    return NextResponse.json({ error: "Two-factor authentication is currently turned off" }, { status: 403 });
  }
  if (user.totpEnabled) {
    return NextResponse.json({ error: "2FA is already enabled. Disable it first to rotate keys." }, { status: 400 });
  }

  const secret = generateTotpSecret();
  const encrypted = await encryptTotpSecret(secret, totpKeyMaterial());
  await db.run(
    "UPDATE users SET totp_secret = ?, totp_enabled = 0, totp_last_step = -1 WHERE id = ?",
    encrypted,
    user.id
  );
  await logAudit(db, { category: "auth", action: "auth.2fa.setup", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req) });

  return NextResponse.json({
    secret,
    otpauthUrl: buildOtpAuthUrl(secret, user.email),
  });
}
