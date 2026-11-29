import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { jwtVerify } from "jose";

const SECRET = new TextEncoder().encode(
  process.env.ST_SECRET || "study-tracker-dev-secret-change-me-in-production"
);

const PUBLIC_PATHS = [
  "/login", "/signup", "/forgot", "/reset", "/about", "/privacy", "/terms", "/blog",
  "/timer", "/dsa-tracker", "/webdev-tracker", "/study-tracker", "/u",
];
const AUTH_PATHS = ["/login", "/signup"];

const CANONICAL_HOST = (process.env.CANONICAL_HOST || process.env.NEXT_PUBLIC_SITE_URL?.replace(/^https?:\/\//, "") || process.env.VERCEL_PROJECT_PRODUCTION_URL || "tracker.devshivansh.in").toLowerCase();

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Auth pages: if already signed in, go straight to the app
  if (AUTH_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const token = req.cookies.get("st_token")?.value || bearer;
    let valid = false;
    if (token) {
      try { await jwtVerify(token, SECRET); valid = true; } catch { valid = false; }
    }
    if (valid) {
      const url = req.nextUrl.clone();
      url.pathname = "/dashboard";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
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
      pathname === "/api/features" ||
      pathname === "/api/indexnow" ||
      pathname === "/api/push/key" ||
      pathname.startsWith("/api/cron") ||
      PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"))
    ) {
    return NextResponse.next();
  }

  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  const token = req.cookies.get("st_token")?.value || bearer;
  let valid = false;
  if (token) {
    try {
      await jwtVerify(token, SECRET);
      valid = true;
    } catch {
      valid = false;
    }
  }

  const isApi = pathname.startsWith("/api");
  if (!valid) {
    if (isApi) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
