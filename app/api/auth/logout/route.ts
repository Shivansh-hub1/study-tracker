import { NextResponse } from "next/server";
import { clearAuthCookie, extractTokenFromRequest, revokeSession } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST() {
  const token = extractTokenFromRequest();
  if (token) await revokeSession(token);
  clearAuthCookie();
  return NextResponse.json({ ok: true });
}
