import bcrypt from "bcryptjs";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { getDb, ensureSettings, featureOn } from "./db";
import { signToken, sign2faChallenge, setAuthCookie, signUnsubscribeToken } from "./auth";
import { sendWelcome } from "./mailer";

const GOOGLE_JWKS = createRemoteJWKSet(new URL("https://www.googleapis.com/oauth2/v3/certs"));

export function getGoogleConfig() {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  return {
    clientId,
    clientSecret,
    isConfigured: Boolean(clientId && clientSecret),
  };
}

export function getGoogleRedirectUri(req?: { headers: { get: (name: string) => string | null } }) {
  if (process.env.GOOGLE_REDIRECT_URI) return process.env.GOOGLE_REDIRECT_URI;
  const configuredBase = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  if (process.env.NODE_ENV === "production") {
    return `${configuredBase || "https://shivanshdev.qzz.io"}/api/auth/google/callback`;
  }
  if (req) {
    const host = req.headers.get("host");
    if (host && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(host)) {
      return `http://${host}/api/auth/google/callback`;
    }
  }
  return `${configuredBase || "http://localhost:3000"}/api/auth/google/callback`;
}

export type GoogleProfile = {
  email: string;
  name?: string | null;
  picture?: string | null;
  emailVerified?: boolean;
};

export async function verifyGoogleIdToken(idToken: string): Promise<GoogleProfile | null> {
  const { clientId } = getGoogleConfig();
  // Reject rather than skip audience verification when GOOGLE_CLIENT_ID is unset.
  if (!clientId) return null;
  try {
    const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
      issuer: ["https://accounts.google.com", "accounts.google.com"],
      audience: clientId,
    });
    if (payload.email && typeof payload.email === "string" && payload.email_verified === true) {
      return {
        email: payload.email,
        name: typeof payload.name === "string" ? payload.name : null,
        picture: typeof payload.picture === "string" ? payload.picture : null,
        emailVerified: true,
      };
    }
  } catch {
    // Fall back to Google's tokeninfo API
  }

  try {
    const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`);
    if (!res.ok) return null;
    const data = await res.json();
    if (data.aud !== clientId) return null;
    if (!data.email || (data.email_verified !== true && data.email_verified !== "true")) return null;
    return {
      email: data.email,
      name: data.name || null,
      picture: data.picture || null,
      emailVerified: true,
    };
  } catch {
    return null;
  }
}

export async function findOrCreateGoogleUser(profile: GoogleProfile) {
  const em = profile.email.toLowerCase().trim();
  const safePic = typeof profile.picture === "string" && profile.picture.startsWith("https://") && profile.picture.length <= 512
    ? profile.picture
    : null;
  const db = await getDb();
  const existing = (await db.get("SELECT id, name, pfp, totp_enabled FROM users WHERE email = ?", em)) as any;

  if (existing) {
    if (existing.totp_enabled && (await featureOn(db, "two_factor"))) {
      const challengeToken = await sign2faChallenge(existing.id);
      return { id: existing.id, isNew: false, token: null as string | null, requires2fa: true, challengeToken };
    }
    if (!existing.pfp && safePic) {
      db.run("UPDATE users SET pfp = ?, last_active_at = ? WHERE id = ?", safePic, new Date().toISOString(), existing.id).catch(() => {});
    } else {
      db.run("UPDATE users SET last_active_at = ? WHERE id = ?", new Date().toISOString(), existing.id).catch(() => {});
    }
    const token = await signToken(existing.id);
    setAuthCookie(token);
    return { id: existing.id, isNew: false, token, requires2fa: false as const, challengeToken: null as string | null };
  }

  const displayName = (profile.name || em.split("@")[0] || "Learner").trim().slice(0, 60);
  // hashSync: bcryptjs async calls setImmediate, which crashes the Edge runtime.
  const randomPwHash = bcrypt.hashSync(crypto.randomUUID(), 10);
  const now = new Date().toISOString();

  const res = await db.run(
    "INSERT INTO users (name, email, password_hash, role, pfp, consent_version, consent_given_at, created_at, last_active_at) VALUES (?, ?, ?, ?, ?, '2025.1', ?, ?, ?)",
    displayName,
    em,
    randomPwHash,
    "user",
    safePic,
    now,
    now,
    now
  );

  const newUserId = res.lastInsertRowid;
  await ensureSettings(db, newUserId);
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    newUserId, "granted", "account", "Google OAuth signup consent (notice v2025.1)", now
  ).catch(() => {});

  try {
    const base = (process.env.NEXT_PUBLIC_SITE_URL || "https://shivanshdev.qzz.io").replace(/\/$/, "");
    await sendWelcome(em, displayName, `${base}/api/unsubscribe?token=${encodeURIComponent(await signUnsubscribeToken(newUserId))}`);
  } catch (e) {
    console.error("Welcome email failed", e);
  }

  const token = await signToken(newUserId);
  setAuthCookie(token);
  return { id: newUserId, isNew: true, token };
}
