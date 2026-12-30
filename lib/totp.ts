// Edge-safe RFC 6238 TOTP + AES-256-GCM secret encryption + SHA-256 backup codes (zero deps).
import { safeEqual } from "./cron-auth";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(bytes: Uint8Array): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(input: string): Uint8Array {
  const clean = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (let i = 0; i < clean.length; i++) {
    const idx = B32.indexOf(clean[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
}

export function generateTotpSecret(): string {
  const bytes = new Uint8Array(20);
  crypto.getRandomValues(bytes);
  return base32Encode(bytes);
}

export function buildOtpAuthUrl(secret: string, email: string, issuer = "FocusFlow"): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

export async function totpCode(secret: string, counter: number): Promise<string> {
  const keyBytes = base32Decode(secret);
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes.buffer.slice(keyBytes.byteOffset, keyBytes.byteOffset + keyBytes.byteLength) as ArrayBuffer,
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"]
  );
  const msg = new ArrayBuffer(8);
  const view = new DataView(msg);
  view.setUint32(0, Math.floor(counter / 0x100000000));
  view.setUint32(4, counter >>> 0);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, msg));
  const offset = mac[mac.length - 1] & 0x0f;
  const bin =
    ((mac[offset] & 0x7f) << 24) |
    ((mac[offset + 1] & 0xff) << 16) |
    ((mac[offset + 2] & 0xff) << 8) |
    (mac[offset + 3] & 0xff);
  return String(bin % 1_000_000).padStart(6, "0");
}

/** Returns the matched 30s time step for replay tracking, or null when invalid/replayed. */
export async function verifyTotp(
  secret: string,
  code: string,
  lastStep = -1,
  nowMs = Date.now()
): Promise<number | null> {
  const clean = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(clean)) return null;
  const step = Math.floor(nowMs / 30_000);
  for (const drift of [0, -1, 1]) {
    const candidate = step + drift;
    if (candidate <= lastStep) continue;
    const expected = await totpCode(secret, candidate);
    if (safeEqual(expected, clean)) return candidate;
  }
  return null;
}

function toB64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

function fromB64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(secretKeyMaterial: string): Promise<CryptoKey> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`totp-enc:${secretKeyMaterial}`)
  );
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function encryptTotpSecret(plain: string, secretKeyMaterial: string): Promise<string> {
  const key = await deriveAesKey(secretKeyMaterial);
  const iv = new Uint8Array(12);
  crypto.getRandomValues(iv);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(plain))
  );
  return `v1:${toB64(iv)}:${toB64(ct)}`;
}

export async function decryptTotpSecret(stored: string, secretKeyMaterial: string): Promise<string | null> {
  const parts = String(stored || "").split(":");
  if (parts.length !== 3 || parts[0] !== "v1") return null;
  try {
    const key = await deriveAesKey(secretKeyMaterial);
    const iv = fromB64(parts[1]);
    const ct = fromB64(parts[2]);
    const pt = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv.buffer.slice(iv.byteOffset, iv.byteOffset + iv.byteLength) as ArrayBuffer },
      key,
      ct.buffer.slice(ct.byteOffset, ct.byteOffset + ct.byteLength) as ArrayBuffer
    );
    return new TextDecoder().decode(pt);
  } catch {
    return null;
  }
}

export function generateBackupCodes(count = 8): string[] {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const rnd = new Uint8Array(8);
    crypto.getRandomValues(rnd);
    let raw = "";
    for (let j = 0; j < 8; j++) raw += chars[rnd[j] % chars.length];
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export async function hashBackupCode(code: string): Promise<string> {
  const norm = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`ff-2fa-bk:${norm}`));
  return Array.from(new Uint8Array(digest)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function consumeBackupCode(code: string, storedJson: string): Promise<{ ok: boolean; nextJson: string }> {
  let hashes: string[] = [];
  try { hashes = JSON.parse(storedJson || "[]"); } catch { hashes = []; }
  if (!Array.isArray(hashes) || hashes.length === 0) return { ok: false, nextJson: "[]" };
  const target = await hashBackupCode(code);
  let matched = -1;
  for (let i = 0; i < hashes.length; i++) {
    if (typeof hashes[i] === "string" && safeEqual(hashes[i], target)) matched = i;
  }
  if (matched === -1) return { ok: false, nextJson: JSON.stringify(hashes) };
  hashes.splice(matched, 1);
  return { ok: true, nextJson: JSON.stringify(hashes) };
}
