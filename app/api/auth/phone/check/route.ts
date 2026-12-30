import { NextRequest, NextResponse } from "next/server";
import { getDb, featureOn } from "@/lib/db";
import { firebaseClientConfig, maskPhone } from "@/lib/firebase-phone";
import { clientIp, limit, tooMany } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest) {
  if (!(await limit(`phone-check:${clientIp(req)}`, 20, 900))) return tooMany(900);
  const { email } = await req.json().catch(() => ({}));
  const em = String(email || "").toLowerCase().trim();
  if (!em || em.length > 254 || !em.includes("@")) {
    return NextResponse.json({ adminPrompt: false });
  }
  const db = await getDb();
  const user = (await db.get(
    "SELECT role, totp_enabled, phone FROM users WHERE email = ?",
    em
  )) as { role?: string; totp_enabled?: number; phone?: string | null } | undefined;

  if (!user || user.role !== "admin") {
    return NextResponse.json({ adminPrompt: false });
  }
  const twoFaActive = !!user.totp_enabled && (await featureOn(db, "two_factor"));
  return NextResponse.json({
    adminPrompt: true,
    has2fa: twoFaActive,
    hasPhone: !!user.phone,
    phoneHint: maskPhone(user.phone),
    otpConfigured: firebaseClientConfig().configured,
  });
}
