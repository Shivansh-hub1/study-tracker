import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BASE_URL = "https://studytracker.newtonsir869.workers.dev";
const TOKEN_KEY = "ff_auth_token";
const QUEUE_KEY = "ff_offline_sessions";
const CACHE_PREFIX = "ff_swr_";
const REQUEST_TIMEOUT_MS = 12000;

let memToken: string | null | undefined = undefined;
let onUnauthorized: (() => void) | null = null;
const memCache = new Map<string, any>();
let activeFlush: Promise<{ synced: number; remaining: number }> | null = null;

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
  try {
    const keys = await AsyncStorage.getAllKeys();
    const cacheKeys = keys.filter((k) => k.startsWith(CACHE_PREFIX) || k === "ff_boot_v1");
    if (cacheKeys.length) await AsyncStorage.multiRemove(cacheKeys);
  } catch {}
}

export async function setToken(token: string | null): Promise<void> {
  memToken = token;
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
  if (path.startsWith("/api/sessions")) invalidateCache("dash", "stats", "sessions", "subjects", "dsa", "webdev", "shop", "smartplan", "streak");
  else if (path.startsWith("/api/subjects")) invalidateCache("subjects", "dash", "stats", "smartplan", "sessions");
  else if (path.startsWith("/api/goals")) invalidateCache("dash", "goals", "stats");
  else if (path.startsWith("/api/streak")) invalidateCache("dash", "stats", "streak");
  else if (path.startsWith("/api/expenses")) invalidateCache("expenses", "recurring");
  else if (path.startsWith("/api/dsa")) invalidateCache("dsa", "stats", "dash");
  else if (path.startsWith("/api/webdev")) invalidateCache("webdev", "stats", "dash");
  else if (path.startsWith("/api/shop")) invalidateCache("shop", "dash", "stats", "streak");
  else if (path.startsWith("/api/settings")) invalidateCache("settings", "dash", "smartplan");
  else if (path.startsWith("/api/habits")) invalidateCache("habits", "dash");
  else if (path.startsWith("/api/planner")) invalidateCache("planner", "dash");
  else if (path.startsWith("/api/notifications")) invalidateCache("notifications");
  else if (path.startsWith("/api/dpdp")) invalidateCache("dpdp");
}

export function tzOffsetMin(): number {
  return -new Date().getTimezoneOffset();
}

export async function api<T = any>(path: string, opts: RequestInit = {}): Promise<T> {
  const token = await getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(opts.headers as Record<string, string>),
  };
  if (token) headers.Authorization = `Bearer ${token}`;

  const method = (opts.method || "GET").toUpperCase();
  const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...opts,
      headers,
      signal: opts.signal || controller?.signal,
    });
  } catch (err: any) {
    if (timer) clearTimeout(timer);
    if (err?.name === "AbortError") throw new Error("Request timed out — check your internet connection");
    throw err;
  }
  if (timer) clearTimeout(timer);

  const text = await res.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text || `HTTP ${res.status}` }; }

  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    await setToken(null);
    onUnauthorized?.();
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
  if (method !== "GET" && method !== "HEAD") invalidateForMutation(path);
  return data as T;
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
        if (/Network|fetch|timed out|abort|5\d\d|timeout/i.test(e?.message || "")) keep.push(item);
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
