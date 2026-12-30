import { safeEqual } from "./cron-auth";

export const ADMIN_OTP_TTL_MS = 5 * 60_000;
export const ADMIN_OTP_MAX_ATTEMPTS = 5;

export function generateOtpCode(): string {
  const buf = new Uint32Array(1);
  // Rejection sampling avoids modulo bias across 0..999999.
  const limit = Math.floor(0x1_0000_0000 / 1_000_000) * 1_000_000;
  let n = 0;
  do {
    crypto.getRandomValues(buf);
    n = buf[0];
  } while (n >= limit);
  return String(n % 1_000_000).padStart(6, "0");
}

export async function hashOtpCode(secret: string, userId: number, code: string): Promise<string> {
  const data = new TextEncoder().encode(`${secret}:${userId}:email:${code.trim()}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyOtpHash(expectedHash: string, secret: string, userId: number, code: string): Promise<boolean> {
  const clean = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const candidate = await hashOtpCode(secret, userId, clean);
  return safeEqual(expectedHash, candidate);
}
