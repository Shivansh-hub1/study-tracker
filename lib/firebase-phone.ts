import { createRemoteJWKSet, jwtVerify, type JWTVerifyGetKey } from "jose";

const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const DEFAULT_JWKS = createRemoteJWKSet(new URL(FIREBASE_JWKS_URL));
const MAX_AUTH_AGE_SEC = 300;

export function firebaseClientConfig() {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY?.trim() || process.env.FIREBASE_API_KEY?.trim() || "";
  const authDomain = process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN?.trim() || process.env.FIREBASE_AUTH_DOMAIN?.trim() || "";
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID?.trim() || process.env.FIREBASE_PROJECT_ID?.trim() || "";
  return {
    configured: Boolean(apiKey && authDomain && projectId),
    apiKey,
    authDomain,
    projectId,
  };
}

export function normalizeE164(raw: unknown): string | null {
  const cleaned = String(raw || "").replace(/[\s\-().]/g, "");
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  return null;
}

export function maskPhone(phone: string | null | undefined): string {
  if (!phone) return "";
  if (phone.length <= 6) return "••••";
  return `${phone.slice(0, 3)}${"•".repeat(Math.max(4, phone.length - 7))}${phone.slice(-4)}`;
}

export function adminPhoneAllowlist(): Set<string> {
  const out = new Set<string>();
  const raw = process.env.ADMIN_PHONE_ALLOWLIST || "";
  for (const part of raw.split(",")) {
    const n = normalizeE164(part.trim());
    if (n) out.add(n);
  }
  return out;
}

export async function verifyFirebasePhoneToken(
  idToken: string,
  opts?: { projectId?: string; jwks?: JWTVerifyGetKey; nowSec?: number }
): Promise<{ phone: string; uid: string; authTime: number } | null> {
  const projectId = opts?.projectId ?? firebaseClientConfig().projectId;
  if (!projectId || !idToken || typeof idToken !== "string") return null;

  try {
    const { payload } = await jwtVerify(idToken, opts?.jwks ?? DEFAULT_JWKS, {
      issuer: `https://securetoken.google.com/${projectId}`,
      audience: projectId,
      algorithms: ["RS256"],
    });
    const fb = payload.firebase as { sign_in_provider?: string } | undefined;
    if (fb?.sign_in_provider !== "phone") return null;
    const phone = normalizeE164(payload.phone_number);
    if (!phone || typeof payload.sub !== "string" || !payload.sub) return null;
    const authTime = Number(payload.auth_time ?? 0);
    const nowSec = opts?.nowSec ?? Math.floor(Date.now() / 1000);
    // shortcut: 5-min Firebase idToken freshness window; persist token hashes if stricter single-exchange guard is needed.
    if (!Number.isFinite(authTime) || authTime <= 0 || nowSec - authTime > MAX_AUTH_AGE_SEC || authTime - nowSec > 60) {
      return null;
    }
    return { phone, uid: payload.sub, authTime };
  } catch {
    return null;
  }
}
