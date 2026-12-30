import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

function getSecret(): Uint8Array {
  const s = process.env.ST_SECRET;
  if (s && s.length >= 32) return new TextEncoder().encode(s);
  if (process.env.NODE_ENV === "production") {
    throw new Error("ST_SECRET must be set to a random string of 32+ characters");
  }
  return new TextEncoder().encode("study-tracker-dev-secret-change-me-in-production");
}

const PUBLIC_PATHS = [
  "/login", "/signup", "/forgot", "/reset", "/about", "/privacy", "/terms", "/blog",
  "/timer", "/dsa-tracker", "/webdev-tracker", "/study-tracker", "/u",
];
const AUTH_PATHS = ["/login", "/signup"];

const CANONICAL_HOST = (
  process.env.CANONICAL_HOST ||
  process.env.NEXT_PUBLIC_SITE_URL?.replace(/^https?:\/\//, "") ||
  process.env.VERCEL_PROJECT_PRODUCTION_URL ||
  "shivanshdev.qzz.io"
).toLowerCase();

const isDev = process.env.NODE_ENV !== "production";
const SECURITY_HEADERS: Record<string, string> = {
  "Strict-Transport-Security": "max-age=63072000; includeSubDomains; preload",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "origin-when-cross-origin",
  "X-Frame-Options": "SAMEORIGIN",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
  "Content-Security-Policy": [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://accounts.google.com https://www.google.com https://www.gstatic.com https://apis.google.com`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https:",
    "font-src 'self' data:",
    "connect-src 'self' https://accounts.google.com https://oauth2.googleapis.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://www.google.com",
    "frame-src https://accounts.google.com https://www.google.com https://recaptcha.google.com",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
    "frame-ancestors 'self'",
  ].join("; "),
};

function withSec(res: NextResponse): NextResponse {
  // Cloudflare Workers ignores next.config.mjs headers(), so attach them at the Edge middleware layer.
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) {
    if (!res.headers.has(k)) res.headers.set(k, v);
  }
  return res;
}

function sameOriginRedirect(req: NextRequest, pathname: string, nextPath?: string) {
  const url = req.nextUrl.clone();
  url.pathname = pathname;
  url.search = "";
  if (nextPath) url.searchParams.set("next", nextPath);
  return NextResponse.redirect(url);
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Auth pages: if already signed in, go straight to the app (bypass when ?reauth=1 clears a revoked session)
  if (AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    if (req.nextUrl.searchParams.get("reauth") === "1") return withSec(NextResponse.next());
    const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
    const token = req.cookies.get("st_token")?.value || bearer;
    let valid = false;
    if (token) {
      try { const { payload } = await jwtVerify(token, getSecret()); valid = payload.purpose !== "2fa"; } catch { valid = false; }
    }
    if (valid) return sameOriginRedirect(req, "/dashboard");
    return withSec(NextResponse.next());
  }

  // Always land on ONE canonical domain: any *.vercel.app or *.pages.dev preview URL
  // redirects to the production host, so the login cookie is never split.
  const host = (req.headers.get("host") || "").toLowerCase();
  if (
    pathname !== "/sw.js" &&
    host &&
    host !== CANONICAL_HOST &&
    (host.endsWith(".vercel.app") || host.endsWith(".pages.dev"))
  ) {
    const url = req.nextUrl.clone();
    url.protocol = "https:";
    url.host = CANONICAL_HOST;
    url.port = "";
    return NextResponse.redirect(url, 308);
  }

  if (
    pathname === "/" ||
    pathname === "/sw.js" ||
    pathname === "/offline" ||
    pathname === "/google-site-verification.html" ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.startsWith("/robots.txt") ||
    pathname.startsWith("/llms.txt") ||
    pathname.startsWith("/sitemap.xml") ||
    pathname.startsWith("/manifest") ||
    pathname.startsWith("/opengraph-image") ||
    pathname.startsWith("/apple-icon") ||
    pathname.startsWith("/icon") ||
    pathname.startsWith("/api/auth") ||
    pathname === "/api/unsubscribe" ||
    pathname === "/api/features" ||
    pathname === "/api/health" ||
    pathname === "/api/errors" ||
    pathname === "/api/indexnow" ||
    pathname === "/api/push/key" ||
    pathname.startsWith("/api/cron") ||
    PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
  ) {
    return withSec(NextResponse.next());
  }

  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const token = req.cookies.get("st_token")?.value || bearer;
  let valid = false;
  if (token) {
    try {
      const { payload } = await jwtVerify(token, getSecret());
      valid = payload.purpose !== "2fa";
    } catch {
      valid = false;
    }
  }

  const isApi = pathname.startsWith("/api");
  if (!valid) {
    if (isApi) return withSec(NextResponse.json({ error: "Unauthorized" }, { status: 401 }));
    return sameOriginRedirect(req, "/login", pathname);
  }

  return withSec(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
