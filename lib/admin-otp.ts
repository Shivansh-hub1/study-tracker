import { safeEqual } from "./cron-auth";

export const ADMIN_OTP_TTL_MS = 5 * 60_000;
export const ADMIN_OTP_MAX_ATTEMPTS = 5;

export function normalizePhone(raw: unknown): string | null {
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

export async function hashOtpCode(secret: string, userId: number, channel: "email" | "sms", code: string): Promise<string> {
  const data = new TextEncoder().encode(`${secret}:${userId}:${channel}:${code.trim()}`);
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function verifyOtpHash(expectedHash: string, secret: string, userId: number, channel: "email" | "sms", code: string): Promise<boolean> {
  const clean = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return false;
  const candidate = await hashOtpCode(secret, userId, channel, clean);
  return safeEqual(expectedHash, candidate);
}

export async function sendTextbeltSms(
  phone: string,
  message: string
): Promise<{ ok: true; quotaRemaining?: number } | { ok: false; error: string }> {
  const key = process.env.TEXTBELT_KEY?.trim() || "textbelt";
  try {
    const res = await fetch("https://textbelt.com/text", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ phone, message, key }),
    });
    const j = (await res.json().catch(() => null)) as { success?: boolean; error?: string; quotaRemaining?: number } | null;
    if (!res.ok || !j?.success) {
      const msg = String(j?.error || `Textbelt error (${res.status})`);
      if (/quota|only one text/i.test(msg)) {
        return { ok: false, error: "Textbelt free SMS limit reached (1/day per IP). Use Email OTP or configure TEXTBELT_KEY." };
      }
      return { ok: false, error: msg };
    }
    return { ok: true, quotaRemaining: j.quotaRemaining };
  } catch (e: any) {
    return { ok: false, error: e?.message || "Could not reach Textbelt SMS gateway" };
  }
}
