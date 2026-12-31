// Service Worker for FocusFlow PWA & Desktop Shell
// Provides full offline page shell caching, static chunk caching, and clean auth handling.

if (self.location.hostname !== "shivanshdev.qzz.io" && self.location.hostname.endsWith(".vercel.app")) {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (event) => {
    event.waitUntil(
      self.registration.unregister().then(() => self.clients.claim())
    );
  });
} else {
  const CACHE_NAME = "focusflow-v14";
  const PUBLIC_PRECACHE = [
    "/",
    "/timer",
    "/about",
    "/privacy",
    "/terms",
    "/offline",
    "/manifest.webmanifest",
    "/opengraph-image",
  ];

  // Public auth screens & sensitive admin console stay strictly network-only.
  const SIGN_IN_PAGES = ["/login", "/signup", "/forgot", "/reset", "/admin"];

  const CORE_APP_ROUTES = [
    "/dashboard",
    "/timer",
    "/timetable",
    "/subjects",
    "/sessions",
    "/expenses",
    "/dsa",
    "/webdev",
    "/progress",
    "/achievements",
    "/settings",
    "/shop",
  ];

  let warmedSession = false;

  self.addEventListener("install", (event) => {
    event.waitUntil(
      caches.open(CACHE_NAME).then((cache) =>
        Promise.allSettled(
          PUBLIC_PRECACHE.map((url) => cache.add(new Request(url, { credentials: "same-origin" })))
        )
      )
    );
    self.skipWaiting();
  });

  self.addEventListener("activate", (event) => {
    event.waitUntil(
      (async () => {
        if (self.registration.navigationPreload) {
          try { await self.registration.navigationPreload.enable(); } catch {}
        }
        const cacheNames = await caches.keys();
        await Promise.all(
          cacheNames
            .filter((name) => name !== CACHE_NAME)
            .map((name) => caches.delete(name))
        );
      })()
    );
    self.clients.claim();
  });

  self.addEventListener("message", (event) => {
    const type = event.data?.type;
    if (type === "PREWARM_APP" && !warmedSession) {
      warmedSession = true;
      event.waitUntil(prewarmRoutesAndAssets());
    } else if (type === "LOGOUT") {
      warmedSession = false;
      event.waitUntil(clearHtmlCache());
    }
  });

  async function clearHtmlCache() {
    try {
      const cache = await caches.open(CACHE_NAME);
      const keys = await cache.keys();
      await Promise.all(
        keys
          .filter((req) => {
            const u = new URL(req.url);
            return !u.pathname.startsWith("/_next/") && !/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff2|woff|ttf|webp|avif)$/.test(u.pathname);
          })
          .map((req) => cache.delete(req))
      );
    } catch {}
  }

  async function cacheAssetsFromHtml(cache, html) {
    const matches = html.match(/\/_next\/static\/[^"'\s<>)]+\.(?:js|css|woff2)/g);
    if (!matches || !matches.length) return;
    const unique = Array.from(new Set(matches)).slice(0, 60);
    await Promise.allSettled(
      unique.map(async (assetPath) => {
        const hit = await cache.match(assetPath);
        if (!hit) {
          const res = await fetch(assetPath, { credentials: "same-origin" });
          if (res.ok) await cache.put(assetPath, res);
        }
      })
    );
  }

  async function prewarmRoutesAndAssets() {
    try {
      const cache = await caches.open(CACHE_NAME);
      for (const route of CORE_APP_ROUTES) {
        try {
          const res = await fetch(route, { credentials: "same-origin" });
          const finalPath = new URL(res.url || `${self.location.origin}${route}`).pathname;
          if (!res.ok || res.redirected || SIGN_IN_PAGES.includes(finalPath)) continue;
          const clone = res.clone();
          await cache.put(new Request(route, { credentials: "same-origin" }), res);
          const html = await clone.text();
          await cacheAssetsFromHtml(cache, html);
        } catch {}
      }
    } catch {}
  }

  self.addEventListener("fetch", (event) => {
    const { request } = event;
    const url = new URL(request.url);

    if (request.method !== "GET") return;
    if (url.origin !== location.origin) return;
    if (url.pathname.startsWith("/api/")) return;

    // Login/signup pages must hit network directly so auth redirects stay accurate.
    if (SIGN_IN_PAGES.some((p) => url.pathname === p || url.pathname.startsWith(p + "/"))) {
      if (request.mode === "navigate") {
        event.respondWith(
          fetch(request).catch(() =>
            caches.match("/offline").then((r) => r || new Response("Offline", { status: 503 }))
          )
        );
      }
      return;
    }

    const isStaticAsset =
      url.pathname.startsWith("/_next/static/") ||
      url.pathname.match(/\.(js|css|png|jpg|jpeg|gif|svg|ico|woff2|woff|ttf|eot|webp|avif)$/) ||
      url.pathname === "/opengraph-image" ||
      url.pathname === "/manifest.webmanifest";

    if (isStaticAsset) {
      event.respondWith(cacheFirst(request));
      return;
    }

    // Let Next.js App Router RSC soft navigations fall back to MPA navigation when offline
    if (request.headers.get("RSC") === "1" || url.searchParams.has("_rsc")) {
      return;
    }

    if (request.mode === "navigate" || request.headers.get("accept")?.includes("text/html")) {
      event.respondWith(networkFirstPage(request, event, url));
    }
  });

  async function cacheFirst(request) {
    const cached = await caches.match(request);
    if (cached) return cached;

    try {
      const response = await fetch(request);
      if (response.ok && !response.redirected) {
        const cache = await caches.open(CACHE_NAME);
        cache.put(request, response.clone());
      }
      return response;
    } catch {
      return new Response("Offline", { status: 503 });
    }
  }

  async function networkFirstPage(request, event, url) {
    const cacheKey = new Request(url.pathname, { credentials: "same-origin" });
    try {
      const response = (await event.preloadResponse) || (await fetch(request));
      if (response && response.status >= 502 && response.status <= 504) {
        throw new Error(`Upstream ${response.status}`);
      }
      if (response && response.ok && !response.redirected) {
        const finalPath = new URL(response.url || request.url).pathname;
        if (!SIGN_IN_PAGES.some((p) => finalPath === p || finalPath.startsWith(p + "/"))) {
          const cache = await caches.open(CACHE_NAME);
          const clone = response.clone();
          cache.put(cacheKey, clone);
          // Opportunistically cache referenced _next/static chunks on navigation
          response.clone().text().then((html) => cacheAssetsFromHtml(cache, html)).catch(() => {});
        }
      }
      return response;
    } catch {
      const cached = (await caches.match(cacheKey)) || (await caches.match(request));
      if (cached) return cached;
      // Fallback to cached dashboard shell or offline notice
      return (
        (await caches.match("/offline")) ||
        new Response("Offline", { status: 503 })
      );
    }
  }

  // Push notifications
  self.addEventListener("push", (event) => {
    if (!event.data) return;
    const data = event.data.json();
    event.waitUntil(
      self.registration.showNotification(data.title, {
        body: data.body,
        icon: "/icon-192.webp",
        badge: "/icon-192.webp",
        vibrate: [200, 100, 200],
        data: { url: data.url || "/" },
        actions: [
          { action: "open", title: "Open FocusFlow" },
          { action: "dismiss", title: "Dismiss" },
        ],
      })
    );
  });

  self.addEventListener("notificationclick", (event) => {
    event.notification.close();
    if (event.action === "open" || !event.action) {
      event.waitUntil(
        clients.matchAll({ type: "window", includeUncontrolled: true }).then((clientList) => {
          for (const client of clientList) {
            if (client.url === event.notification.data.url && "focus" in client) {
              return client.focus();
            }
          }
          return clients.openWindow(event.notification.data.url);
        })
      );
    }
  });
}
