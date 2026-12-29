"use client";

import { useCallback, useEffect, useState } from "react";
import { clearOutbox, enqueueOffline, flushOutbox, pendingCount, setWebOnlineState } from "./offline";
import { isRetryableSyncError } from "./offline-sync";

// Tiny in-memory GET cache: reopening a section within 60s is instant,
// and any mutation (POST/PATCH/DELETE) busts it so data never goes stale.
const cache = new Map<string, { at: number; data: any }>();
const CACHE_TTL = 60 * 1000;
// Persisted to localStorage so revisits + offline are instant (topics, sessions, roadmaps...)
const LS_PREFIX = "ff_c:";
const MAX_PERSIST = 400_000;
const REQUEST_TIMEOUT_MS = 15_000;

function cacheSet(path: string, at: number, data: any) {
  cache.set(path, { at, data });
  try {
    const raw = JSON.stringify({ at, data });
    if (raw.length <= MAX_PERSIST) localStorage.setItem(LS_PREFIX + path, raw);
  } catch {}
}

export function clearClientSession() {
  bustCache();
  clearOutbox();
  try {
    sessionStorage.removeItem("ff_prewarm_v10");
    for (const k of ["ff_avatar", "ff_title", "ff_pet", "ff_room_mid", "ff_daily_target_min", "ff_week_start"]) {
      localStorage.removeItem(k);
    }
    if ("caches" in window) {
      caches.keys().then((names) => Promise.all(names.map((n) => caches.delete(n)))).catch(() => {});
    }
  } catch {}
  try { navigator.serviceWorker?.controller?.postMessage({ type: "LOGOUT" }); } catch {}
}

export async function warmCachePaths(paths: string[]) {
  if (typeof window === "undefined" || !navigator.onLine) return;
  for (const path of paths) {
    if (!navigator.onLine) break;
    const hit = cache.get(path);
    if (hit && Date.now() - hit.at < CACHE_TTL * 5) continue;
    try {
      const data = await api(path);
      if (data !== undefined) cacheSet(path, Date.now(), data);
    } catch {
      break;
    }
  }
}

// Seed memory cache from localStorage on boot
if (typeof window !== "undefined") {
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(LS_PREFIX)) {
        const raw = JSON.parse(localStorage.getItem(k) || "null");
        if (raw && typeof raw.at === "number" && raw.data !== undefined) {
          cache.set(k.slice(LS_PREFIX.length), raw);
        }
      }
    }
  } catch {}
}
// Dedupes concurrent identical GETs (two components asking at once = one request)
const inflight = new Map<string, Promise<any>>();

export function bustCache(prefix?: string) {
  const drop: string[] = [];
  cache.forEach((_v, k) => { if (!prefix || k.startsWith(prefix)) drop.push(k); });
  for (const k of drop) cache.delete(k);
  if (typeof window !== "undefined") {
    try {
      const lsDrop: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith(LS_PREFIX) && (!prefix || k.slice(LS_PREFIX.length).startsWith(prefix))) {
          lsDrop.push(k);
        }
      }
      for (const k of lsDrop) localStorage.removeItem(k);
    } catch {}
  }
}

export async function api(
  path: string,
  options?: RequestInit,
  opts?: { queueOffline?: boolean; tempId?: number }
) {
  const method = (options?.method || "GET").toUpperCase();
  if (method === "GET" && inflight.has(path)) return inflight.get(path)!;
  const p = apiRequest(path, options, opts);
  if (method === "GET") {
    inflight.set(path, p);
    const clear = () => inflight.delete(path);
    p.then(clear, clear);
  }
  return p;
}

async function apiRequest(
  path: string,
  options?: RequestInit,
  opts?: { queueOffline?: boolean; tempId?: number }
) {
  const method = (options?.method || "GET").toUpperCase();
  const bodyStr = typeof options?.body === "string" ? options.body : undefined;

  if (typeof navigator !== "undefined" && !navigator.onLine) {
    setWebOnlineState(false);
    if (opts?.queueOffline && method !== "GET") {
      enqueueOffline(path, method, bodyStr, { tempId: opts.tempId });
      return { _queued: true, _tempId: opts.tempId } as any;
    }
    throw new Error("No internet connection");
  }

  const ctrl = !options?.signal && typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS) : null;

  let res: Response;
  try {
    res = await fetch(path, {
      ...options,
      headers: { "Content-Type": "application/json", ...(options?.headers || {}) },
      signal: options?.signal || ctrl?.signal,
    });
  } catch {
    if (timer) clearTimeout(timer);
    setWebOnlineState(false);
    // Network failure / timeout: queue mutation instead of losing it.
    if (opts?.queueOffline && method !== "GET") {
      enqueueOffline(path, method, bodyStr, { tempId: opts.tempId });
      return { _queued: true, _tempId: opts.tempId } as any;
    }
    throw new Error("No internet connection");
  }
  if (timer) clearTimeout(timer);

  if (!res.ok) {
    // Server gateway unavailable (e.g. 502/503/504): queue offline mutations cleanly
    if (opts?.queueOffline && method !== "GET" && isRetryableSyncError(res.status) && res.status !== 401) {
      setWebOnlineState(false);
      enqueueOffline(path, method, bodyStr, { tempId: opts.tempId });
      return { _queued: true, _tempId: opts.tempId } as any;
    }
    let msg = `Request failed (${res.status})`;
    try { msg = (await res.json()).error || msg; } catch {}
    throw new Error(msg);
  }

  setWebOnlineState(true);
  if (method !== "GET") bustCache();
  // If an earlier request marked us offline or items are still queued, flush immediately now that server responded.
  if (pendingCount() > 0 && path !== "/api/auth/logout") {
    void flushOutbox();
  }
  return res.json();
}

export function useFetch<T = any>(path: string | null, deps: any[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const persistData = useCallback((nextOrFn: React.SetStateAction<T | null>) => {
    setData((prev) => {
      const resolved =
        typeof nextOrFn === "function"
          ? (nextOrFn as (p: T | null) => T | null)(prev)
          : nextOrFn;
      if (path && resolved != null && !(resolved as any)?._queued) {
        cacheSet(path, Date.now(), resolved);
      }
      return resolved;
    });
  }, [path]);

  const reload = useCallback(async (background = false, bypassCache = false) => {
    if (!path) return null;
    if (bypassCache) bustCache(path);
    if (!background) {
      setLoading(true);
      setError(null);
    }
    try {
      const url = bypassCache ? `${path}${path.includes("?") ? "&" : "?"}refresh=1&_t=${Date.now()}` : path;
      const d = await api(url);
      cacheSet(path, Date.now(), d);
      setData(d);
      setError(null);
      return d;
    } catch (e: any) {
      // Offline: keep showing cached data silently
      if (!background && (typeof navigator === "undefined" || navigator.onLine)) setError(e.message);
      return null;
    } finally {
      if (!background) setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const hit = cache.get(path);
    if (typeof navigator !== "undefined" && !navigator.onLine) {
      if (hit) {
        setData(hit.data);
        setError(null);
      }
      setLoading(false);
      return;
    }
    if (hit) {
      // Show cached data instantly; refresh in background if stale
      setData(hit.data);
      setLoading(false);
      setError(null);
      if (Date.now() - hit.at >= CACHE_TTL) reload(true);
      return;
    }
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload, ...deps]);

  // Refresh when the connection returns — flush pending outbox FIRST so stale GETs never overwrite local edits.
  useEffect(() => {
    const onOnline = async () => {
      if (pendingCount() > 0) {
        const res = await flushOutbox();
        if (res.synced > 0) return; // flushOutbox already triggers ff-sync reload
      }
      reload(true);
    };
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);

  // After offline mutations sync or when a session is saved, visible data refreshes itself.
  useEffect(() => {
    const onSync = () => { reload(true, true); };
    window.addEventListener("ff-sync", onSync);
    window.addEventListener("ff:session-saved", onSync);
    return () => {
      window.removeEventListener("ff-sync", onSync);
      window.removeEventListener("ff:session-saved", onSync);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reload]);

  return { data, loading, error, reload, setData: persistData };
}

export function useStats() {
  const offset = new Date().getTimezoneOffset(); // minutes behind UTC
  return useFetch(`/api/stats?offset=${-offset}`, []);
}

// Optimistic mutation helper
export async function optimistic<T>(
  apply: () => void,
  rollback: () => void,
  request: () => Promise<T>
): Promise<T | null> {
  apply();
  try {
    return await request();
  } catch (e) {
    rollback();
    throw e;
  }
}
