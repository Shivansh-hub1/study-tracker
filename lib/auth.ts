import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import { getDb, type DB } from "./db";
import { safeEqual } from "./cron-auth";

const TOKEN_DAYS = 60;
export const COOKIE = "st_token";

function getSecretString(): string {
  const s = process.env.ST_SECRET;
  if (s && s.length >= 32) return s;
  if (process.env.NODE_ENV === "production") {
    throw new Error("ST_SECRET must be set to a random string of 32+ characters");
  }
  return "study-tracker-dev-secret-change-me-in-production";
}

function getSecret(): Uint8Array {
  return new TextEncoder().encode(getSecretString());
}

export type AuthUser = {
  id: number;
  name: string;
  email: string;
  role: string;
  pfp?: string | null;
  username?: string | null;
  emailsOptOut?: boolean;
  totpEnabled?: boolean;
  phone?: string | null;
  phoneVerifiedAt?: string | null;
};

export function totpKeyMaterial(): string {
  return getSecretString();
}

export async function sign2faChallenge(userId: number) {
  const db = await getDb();
  const row = (await db.get("SELECT token_version FROM users WHERE id = ?", userId)) as { token_version?: number } | undefined;
  return new SignJWT({ uid: userId, tv: Number(row?.token_version ?? 0), purpose: "2fa" })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(getSecret());
}

export async function verify2faChallenge(token: string): Promise<{ uid: number; tv: number } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (payload.purpose !== "2fa" || typeof payload.uid !== "number") return null;
    return { uid: payload.uid, tv: Number(payload.tv ?? 0) };
  } catch {
    return null;
  }
}

// No in-memory session cache: Edge route bundles have isolated module scopes, so caching here delays revocation.
export function bustAuthUser(_uid: number) {}

export async function signToken(userId: number) {
  const db = await getDb();
  const row = (await db.get("SELECT token_version FROM users WHERE id = ?", userId)) as { token_version?: number } | undefined;
  const sid = crypto.randomUUID();
  const now = new Date();
  await db.run("DELETE FROM auth_sessions WHERE expires_at < ?", now.toISOString()).catch(() => {});
  await db.run(
    "INSERT INTO auth_sessions (id, user_id, expires_at) VALUES (?, ?, ?)",
    sid,
    userId,
    new Date(now.getTime() + TOKEN_DAYS * 86400_000).toISOString()
  );
  return new SignJWT({ uid: userId, tv: Number(row?.token_version ?? 0), sid })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_DAYS}d`)
    .sign(getSecret());
}

export async function verifyToken(token: string): Promise<{ uid: number; tv: number; sid: string | null } | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    if (payload.purpose === "2fa" || typeof payload.uid !== "number") return null;
    return {
      uid: payload.uid,
      tv: Number(payload.tv ?? 0),
      sid: typeof payload.sid === "string" ? payload.sid : null,
    };
  } catch {
    return null;
  }
}

export async function revokeSession(token: string) {
  const session = await verifyToken(token);
  if (!session?.sid) return;
  const db = await getDb();
  await db.run("DELETE FROM auth_sessions WHERE id = ?", session.sid);
}

export async function revokeAllSessions(db: DB, userId: number) {
  await db.run("DELETE FROM auth_sessions WHERE user_id = ?", userId);
  bustAuthUser(userId);
}

export function extractTokenFromRequest(): string | null {
  const bearer = headers().get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  return cookies().get(COOKIE)?.value || bearer || null;
}

export async function getSessionUser(): Promise<AuthUser | null> {
  const token = extractTokenFromRequest();
  if (!token) return null;
  const session = await verifyToken(token);
  if (!session?.sid) return null;
  const sid = session.sid;
  const db = await getDb();
  const user = (await db.get(
    `SELECT u.id, u.name, u.email, u.role, u.last_active_at, u.pfp, u.username, u.emails_opt_out, u.totp_enabled, u.phone, u.phone_verified_at, u.token_version
     FROM auth_sessions s
     JOIN users u ON u.id = s.user_id
     WHERE s.id = ? AND s.user_id = ? AND s.expires_at > ?`,
    sid,
    session.uid,
    new Date().toISOString()
  )) as (AuthUser & { last_active_at: string | null; emails_opt_out?: number; totp_enabled?: number; phone?: string | null; phone_verified_at?: string | null; token_version?: number }) | undefined;
  if (!user) return null;
  if (session.tv !== Number(user.token_version ?? 0)) return null;
  const stale = !user.last_active_at || Date.now() - new Date(user.last_active_at).getTime() > 15 * 60 * 1000;
  if (stale) {
    db.run("UPDATE users SET last_active_at = ? WHERE id = ?", new Date().toISOString(), session.uid).catch(() => {});
  }
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    pfp: user.pfp ?? null,
    username: user.username ?? null,
    emailsOptOut: !!user.emails_opt_out,
    totpEnabled: !!user.totp_enabled,
    phone: user.phone ?? null,
    phoneVerifiedAt: user.phone_verified_at ?? null,
  };
}

/** Returns the user only if they have the admin role, else null. */
export async function getAdminUser(): Promise<AuthUser | null> {
  const user = await getSessionUser();
  return user?.role === "admin" ? user : null;
}

export function setAuthCookie(token: string) {
  cookies().set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * TOKEN_DAYS,
    secure: process.env.NODE_ENV === "production",
  });
}

export function clearAuthCookie() {
  cookies().set(COOKIE, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
    secure: process.env.NODE_ENV === "production",
  });
}

// Edge-safe Web Crypto HMAC-SHA256 unsubscribe tokens (RFC 8058).
function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function unsubSig(uid: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    getSecret(),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`unsub:${uid}`));
  return toBase64Url(new Uint8Array(sig));
}

export async function signUnsubscribeToken(userId: number): Promise<string> {
  const uid = String(userId);
  return `${uid}.${await unsubSig(uid)}`;
}

export async function verifyUnsubscribeToken(token: string): Promise<number | null> {
  const parts = String(token || "").split(".");
  if (parts.length !== 2 || !/^\d+$/.test(parts[0])) return null;
  if (!safeEqual(parts[1], await unsubSig(parts[0]))) return null;
  const id = Number(parts[0]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}
