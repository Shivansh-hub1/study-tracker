import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BASE_URL = "https://studytracker.newtonsir869.workers.dev";
const TOKEN_KEY = "ff_auth_token";
const QUEUE_KEY = "ff_offline_sessions";
const CACHE_PREFIX = "ff_swr_";
const REQUEST_TIMEOUT_MS = 20000;

let memToken: string | null | undefined = undefined;
let onUnauthorized: (() => void) | null = null;
const memCache = new Map<string, any>();
const inflightGets = new Map<string, Promise<any>>();
let activeFlush: Promise<{ synced: number; remaining: number }> | null = null;
let cacheInvalidator: ((prefixes: string[]) => void) | null = null;
let cacheResetHandler: (() => void) | null = null;

export function setCacheInvalidator(fn: (prefixes: string[]) => void) {
  cacheInvalidator = fn;
}

export function setCacheResetHandler(fn: () => void) {
  cacheResetHandler = fn;
}

export function isTransientFetchError(err: any): boolean {
  if (!err) return false;
  if (err?.name === "AbortError") return true;
  const msg = String(err?.message || err || "");
  return /cancel|aborted|abort|timed out|timeout|network request failed|failed to fetch|load failed|socket|econnreset/i.test(msg);
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function getToken(): Promise<string | null> {
  if (memToken !== undefined) return memToken;
  memToken = (await SecureStore.getItemAsync(TOKEN_KEY)) || null;
  return memToken;
}

export async function clearAllCache(): Promise<void> {
  memCache.clear();
  inflightGets.clear();
  cacheResetHandler?.();
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter((k) => k.startsWith(CACHE_PREFIX) || k === "ff_boot_v1");
    if (cacheKeys.length) await AsyncStorage.multiRemove(cacheKeys);
  } catch {}
}

export async function setToken(token: string | null): Promise<void> {
  memToken = token;
  inflightGets.clear();
  if (token) {
    await SecureStore.setItemAsync(TOKEN_KEY, token);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
    await clearAllCache();
  }
}

export function peekCache<T = any>(key: string): T | null {
  return memCache.has(key) ? (memCache.get(key) as T) : null;
}

export async function readCache<T = any>(key: string): Promise<T | null> {
  if (memCache.has(key)) return memCache.get(key) as T;
  try {
    const raw = await AsyncStorage.getItem(`${CACHE_PREFIX}${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as T;
    memCache.set(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

export function writeCache<T = any>(key: string, data: T): void {
  memCache.set(key, data);
  AsyncStorage.setItem(`${CACHE_PREFIX}${key}`, JSON.stringify(data)).catch(() => {});
}

export function invalidateCache(...prefixes: string[]): void {
  if (!prefixes.length) return;
  for (const k of Array.from(memCache.keys())) {
    if (prefixes.some((p) => k === p || k.startsWith(p))) {
      memCache.delete(k);
    }
  }
  AsyncStorage.getAllKeys()
    .then((keys) => {
      const dead = keys.filter((k) =>
        k.startsWith(CACHE_PREFIX) &&
        prefixes.some((p) => k.slice(CACHE_PREFIX.length).startsWith(p))
      );
      if (dead.length) return AsyncStorage.multiRemove(dead);
    })
    .catch(() => {});
}

function invalidateForMutation(path: string) {
  let prefixes: string[] = [];
  if (path.startsWith("/api/sessions")) prefixes = ["dash", "stats", "sessions", "subjects", "dsa", "webdev", "shop", "smartplan", "streak"];
  else if (path.startsWith("/api/subjects")) prefixes = ["subjects", "dash", "stats", "smartplan", "sessions", "timetables"];
  else if (path.startsWith("/api/timetables")) prefixes = ["timetables"];
  else if (path.startsWith("/api/goals")) prefixes = ["dash", "goals", "stats"];
  else if (path.startsWith("/api/streak") || path.startsWith("/api/transfer")) prefixes = ["dash", "stats", "streak"];
  else if (path.startsWith("/api/expenses/recurring")) prefixes = ["recurring", "expenses"];
  else if (path.startsWith("/api/expenses")) prefixes = ["expenses", "recurring"];
  else if (path.startsWith("/api/dsa")) prefixes = ["dsa", "stats", "dash"];
  else if (path.startsWith("/api/webdev")) prefixes = ["webdev", "stats", "dash"];
  else if (path.startsWith("/api/shop")) prefixes = ["shop", "dash", "stats", "streak"];
  else if (path.startsWith("/api/settings") || path.startsWith("/api/account")) prefixes = ["settings", "dash", "smartplan"];
  else if (path.startsWith("/api/habits")) prefixes = ["habits", "dash"];
  else if (path.startsWith("/api/planner")) prefixes = ["planner", "dash"];
  else if (path.startsWith("/api/notifications")) prefixes = ["notifications"];
  else if (path.startsWith("/api/dpdp")) prefixes = ["dpdp"];
  else if (path.startsWith("/api/admin/settings")) prefixes = ["admin", "features", "smartplan"];
  else if (path.startsWith("/api/admin")) prefixes = ["admin"];
  if (prefixes.length) cacheInvalidator?.(prefixes);
}

export function tzOffsetMin(): number {
  return -new Date().getTimezoneOffset();
}

async function execApiRequest<T>(
  path: string,
  opts: RequestInit,
  method: string,
  retriesLeft: number
): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Content-Type": "application/json",
    ...(opts.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const controller = !opts.signal && typeof AbortController !== "undefined" ? new AbortController() : null;
  let timedOut = false;
  const timer = controller ? setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, REQUEST_TIMEOUT_MS) : null;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...opts,
      headers,
      signal: opts.signal || controller?.signal,
    });
  } catch (err: any) {
    if (timer) clearTimeout(timer);
    if (!opts.signal?.aborted && method === "GET" && retriesLeft > 0 && isTransientFetchError(err)) {
      await new Promise((r) => setTimeout(r, 220));
      return execApiRequest<T>(path, opts, method, retriesLeft - 1);
    }
    if (timedOut || err?.name === "AbortError" || /cancel|abort/i.test(String(err?.message || ""))) {
      throw new Error("Connection interrupted or timed out — check your internet connection");
    }
    if (isTransientFetchError(err)) {
      throw new Error("Network error — check your internet connection");
    }
    throw err;
  }
  if (timer) clearTimeout(timer);

  if (res.status >= 502 && res.status <= 504 && method === "GET" && retriesLeft > 0 && !opts.signal?.aborted) {
    await new Promise((r) => setTimeout(r, 260));
    return execApiRequest<T>(path, opts, method, retriesLeft - 1);
  }

  const text = await res.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text || `HTTP ${res.status}` }; }

  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    await setToken(null);
    onUnauthorized?.();
  }
  if (!res.ok) throw new Error(data?.error || data?.message || `Request failed (${res.status})`);
  if (method !== "GET" && method !== "HEAD") invalidateForMutation(path);
  return data as T;
}

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const method = (opts.method || "GET").toUpperCase();
  const canDedupe = method === "GET" && !opts.signal && !opts.body && !opts.headers;
  if (canDedupe) {
    const token = await getToken();
    const key = `${token ?? "anon"}:${path}`;
    const existing = inflightGets.get(key);
    if (existing) return existing as Promise<T>;
    const pending = execApiRequest<T>(path, opts, method, 1).finally(() => {
      if (inflightGets.get(key) === pending) inflightGets.delete(key);
    });
    inflightGets.set(key, pending);
    return pending;
  }
  return execApiRequest<T>(path, opts, method, method === "GET" && !opts.signal ? 1 : 0);
}

export type OfflineSessionPayload = {
  subject_id: number | null;
  type: "pomodoro" | "timer" | "stopwatch" | "manual";
  started_at: string;
  ended_at: string;
  duration_sec: number;
  notes?: string;
  topic?: string;
};

export async function getOfflineQueue(): Promise<OfflineSessionPayload[]> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export async function queueSessionOffline(item: OfflineSessionPayload): Promise<number> {
  const list = await getOfflineQueue();
  list.push(item);
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(list));
  return list.length;
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number }> {
  if (activeFlush) return activeFlush;
  activeFlush = (async () => {
    const list = await getOfflineQueue();
    if (!list.length) return { synced: 0, remaining: 0 };
    const keep: OfflineSessionPayload[] = [];
    let synced = 0;
    for (const item of list) {
      try {
        await api("/api/sessions", { method: "POST", body: JSON.stringify(item) });
        synced++;
      } catch (e: any) {
        if (isTransientFetchError(e) || /5\d\d|interrupted/i.test(e?.message || "")) keep.push(item);
      }
    }
    await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(keep));
    return { synced, remaining: keep.length };
  })();
  try {
    return await activeFlush;
  } finally {
    activeFlush = null;
  }
}
