import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  QueuedMutation,
  enqueueWithCoalescing,
  extractCreatedRealId,
  invalidationPrefixesForPath,
  isAuthSyncError,
  isRetryableSyncError,
  normalizeOutboxItem,
  resolveBodyTempIds,
  resolvePathTempIds,
} from "../../lib/offline-sync";

export const BASE_URL = "https://studytracker.newtonsir869.workers.dev";
export const PUBLIC_URL = "https://shivanshdev.qzz.io";
const TOKEN_KEY = "ff_auth_token";
const LEGACY_QUEUE_KEY = "ff_offline_sessions";
const QUEUE_KEY = "ff_offline_queue_v2";
const IDMAP_KEY = "ff_offline_idmap_v1";
const CACHE_PREFIX = "ff_swr_";
const REQUEST_TIMEOUT_MS = 15000;
const PROBE_TIMEOUT_MS = 4500;

let memToken: string | null | undefined = undefined;
let onUnauthorized: (() => void) | null = null;
const memCache = new Map<string, any>();
const inflightGets = new Map<string, Promise<any>>();
let activeFlush: Promise<{ synced: number; remaining: number; authRequired?: boolean }> | null = null;
let cacheInvalidator: ((prefixes: string[]) => void) | null = null;
let cacheResetHandler: (() => void) | null = null;

let networkOnline = true;
let queuedCountCache = 0;
let authSyncRequired = false;
const syncListeners = new Set<() => void>();

function notifySyncListeners() {
  for (const cb of syncListeners) cb();
}

export function isNetworkOnline(): boolean {
  return networkOnline;
}

export function getSyncStatusSnapshot() {
  return {
    online: networkOnline,
    queuedCount: queuedCountCache,
    authRequired: authSyncRequired,
  };
}

export function subscribeSyncStatus(cb: () => void): () => void {
  syncListeners.add(cb);
  return () => syncListeners.delete(cb);
}

export function setNetworkOnline(next: boolean) {
  if (networkOnline !== next) {
    networkOnline = next;
    notifySyncListeners();
  }
}

export function setCacheInvalidator(fn: (prefixes: string[]) => void) {
  cacheInvalidator = fn;
}

export function setCacheResetHandler(fn: () => void) {
  cacheResetHandler = fn;
}

export function isTransientFetchError(err: any): boolean {
  return isRetryableSyncError(err?.status, err);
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
    const cacheKeys = keys.filter(
      (k) =>
        k.startsWith(CACHE_PREFIX) ||
        k === "ff_boot_v1" ||
        k === QUEUE_KEY ||
        k === LEGACY_QUEUE_KEY ||
        k === IDMAP_KEY
    );
    if (cacheKeys.length) await AsyncStorage.multiRemove(cacheKeys);
  } catch {}
  queuedCountCache = 0;
  authSyncRequired = false;
  notifySyncListeners();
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
      const dead = keys.filter(
        (k) =>
          k.startsWith(CACHE_PREFIX) &&
          prefixes.some((p) => k.slice(CACHE_PREFIX.length).startsWith(p))
      );
      if (dead.length) return AsyncStorage.multiRemove(dead);
    })
    .catch(() => {});
}

function invalidateForMutation(path: string) {
  const prefixes = invalidationPrefixesForPath(path);
  if (prefixes.length) cacheInvalidator?.(prefixes);
}

export function tzOffsetMin(): number {
  return -new Date().getTimezoneOffset();
}

function makeTransientError(message: string, status?: number): Error {
  const e = new Error(message) as any;
  e.transient = true;
  if (status !== undefined) e.status = status;
  return e;
}

async function execApiRequest<T>(
  path: string,
  opts: RequestInit,
  method: string,
  retriesLeft: number,
  skipAutoInvalidation = false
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
  const timer = controller
    ? setTimeout(() => {
        timedOut = true;
        controller.abort();
      }, REQUEST_TIMEOUT_MS)
    : null;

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
      return execApiRequest<T>(path, opts, method, retriesLeft - 1, skipAutoInvalidation);
    }
    if (!opts.signal?.aborted) setNetworkOnline(false);
    if (timedOut || err?.name === "AbortError" || /cancel|abort/i.test(String(err?.message || ""))) {
      throw makeTransientError("Connection interrupted or timed out — check your internet connection");
    }
    if (isTransientFetchError(err)) {
      throw makeTransientError("Network error — check your internet connection");
    }
    throw err;
  }
  if (timer) clearTimeout(timer);

  if (res.status >= 502 && res.status <= 504 && method === "GET" && retriesLeft > 0 && !opts.signal?.aborted) {
    await new Promise((r) => setTimeout(r, 260));
    return execApiRequest<T>(path, opts, method, retriesLeft - 1, skipAutoInvalidation);
  }

  if (res.status < 500) {
    const wasOffline = !networkOnline;
    setNetworkOnline(true);
    if (wasOffline && queuedCountCache > 0 && !skipAutoInvalidation && !activeFlush && !path.startsWith("/api/auth/")) {
      void flushOfflineQueue();
    }
  } else {
    setNetworkOnline(false);
  }

  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || `HTTP ${res.status}` };
  }

  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    await setToken(null);
    onUnauthorized?.();
  }
  if (!res.ok) {
    const err = new Error(data?.error || data?.message || `Request failed (${res.status})`) as any;
    err.status = res.status;
    if (isRetryableSyncError(res.status)) err.transient = true;
    throw err;
  }
  if (!skipAutoInvalidation && method !== "GET" && method !== "HEAD") {
    invalidateForMutation(path);
  }
  return data as T;
}

export async function probeServerReachable(): Promise<boolean> {
  const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS) : null;
  try {
    const res = await fetch(`${BASE_URL}/api/features`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: ctrl?.signal,
    });
    if (timer) clearTimeout(timer);
    const ok = res.status < 500;
    setNetworkOnline(ok);
    return ok;
  } catch {
    if (timer) clearTimeout(timer);
    setNetworkOnline(false);
    return false;
  }
}

export async function api<T = any>(
  path: string,
  opts: RequestInit = {},
  offlineOpts?: { queueOffline?: boolean; tempId?: number }
): Promise<T> {
  const method = (opts.method || "GET").toUpperCase();
  const bodyStr = typeof opts.body === "string" ? opts.body : undefined;

  if (!networkOnline && offlineOpts?.queueOffline && method !== "GET") {
    await enqueueOfflineMutation(path, method, bodyStr, offlineOpts.tempId);
    return { _queued: true, _tempId: offlineOpts.tempId } as T;
  }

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

  try {
    return await execApiRequest<T>(path, opts, method, method === "GET" && !opts.signal ? 1 : 0);
  } catch (err: any) {
    if (
      offlineOpts?.queueOffline &&
      method !== "GET" &&
      isRetryableSyncError(err?.status, err) &&
      !isAuthSyncError(err?.status, err)
    ) {
      await enqueueOfflineMutation(path, method, bodyStr, offlineOpts.tempId);
      return { _queued: true, _tempId: offlineOpts.tempId } as T;
    }
    throw err;
  }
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

async function readStoredQueue(): Promise<QueuedMutation[]> {
  try {
    const [rawV2, rawLegacy] = await Promise.all([
      AsyncStorage.getItem(QUEUE_KEY),
      AsyncStorage.getItem(LEGACY_QUEUE_KEY),
    ]);
    const v2List: QueuedMutation[] = rawV2
      ? (JSON.parse(rawV2) as any[]).map(normalizeOutboxItem).filter((x): x is QueuedMutation => Boolean(x))
      : [];
    const legacyList: QueuedMutation[] = rawLegacy
      ? (JSON.parse(rawLegacy) as any[]).map(normalizeOutboxItem).filter((x): x is QueuedMutation => Boolean(x))
      : [];
    const merged = legacyList.length ? [...legacyList, ...v2List] : v2List;
    if (legacyList.length) {
      await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(merged));
      await AsyncStorage.removeItem(LEGACY_QUEUE_KEY);
    }
    queuedCountCache = merged.length;
    return merged;
  } catch {
    return [];
  }
}

async function writeStoredQueue(items: QueuedMutation[]): Promise<void> {
  queuedCountCache = items.length;
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  notifySyncListeners();
}

async function readIdMap(): Promise<Record<number, number>> {
  try {
    const raw = await AsyncStorage.getItem(IDMAP_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

async function writeIdMap(idMap: Record<number, number>): Promise<void> {
  const keys = Object.keys(idMap);
  if (!keys.length) {
    await AsyncStorage.removeItem(IDMAP_KEY).catch(() => {});
    return;
  }
  const trimmed = keys.slice(-60).reduce<Record<string, number>>((acc, k) => {
    acc[k] = idMap[Number(k)];
    return acc;
  }, {});
  await AsyncStorage.setItem(IDMAP_KEY, JSON.stringify(trimmed)).catch(() => {});
}

export async function getOfflineQueue(): Promise<QueuedMutation[]> {
  return readStoredQueue();
}

export async function enqueueOfflineMutation(
  path: string,
  method: string,
  body?: string,
  tempId?: number
): Promise<number> {
  const list = await readStoredQueue();
  const next = enqueueWithCoalescing(list, { path, method, body, tempId });
  await writeStoredQueue(next);
  return next.length;
}

export async function queueSessionOffline(item: OfflineSessionPayload): Promise<number> {
  return enqueueOfflineMutation("/api/sessions", "POST", JSON.stringify(item));
}

export async function flushOfflineQueue(): Promise<{ synced: number; remaining: number; authRequired?: boolean }> {
  if (activeFlush) return activeFlush;
  activeFlush = (async () => {
    const initial = await readStoredQueue();
    if (!initial.length) {
      authSyncRequired = false;
      notifySyncListeners();
      return { synced: 0, remaining: 0, authRequired: false };
    }

    const idMap = await readIdMap();
    const touchedPrefixes = new Set<string>();
    let synced = 0;
    let needAuth = false;

    while (true) {
      const current = await readStoredQueue();
      const item = current[0];
      if (!item) break;

      const resolvedPath = resolvePathTempIds(item.path, idMap);
      const resolvedBody = resolveBodyTempIds(item.body, idMap);

      try {
        const resData = await execApiRequest<any>(
          resolvedPath,
          { method: item.method, ...(resolvedBody !== undefined ? { body: resolvedBody } : {}) },
          item.method,
          0,
          true
        );
        if (item.tempId && item.tempId < 0) {
          const realId = extractCreatedRealId(resolvedPath, resData);
          if (realId) {
            idMap[item.tempId] = realId;
            await writeIdMap(idMap);
          }
        }
        for (const p of invalidationPrefixesForPath(resolvedPath)) touchedPrefixes.add(p);
        await writeStoredQueue((await readStoredQueue()).filter((x) => x.id !== item.id));
        synced++;
      } catch (e: any) {
        if (isAuthSyncError(e?.status, e)) {
          needAuth = true;
          break;
        }
        if (isRetryableSyncError(e?.status, e)) {
          break;
        }
        // Deterministic 4xx error: discard bad mutation so rest of queue isn't permanently wedged
        await writeStoredQueue((await readStoredQueue()).filter((x) => x.id !== item.id));
      }
    }

    authSyncRequired = needAuth;
    const remainingList = await readStoredQueue();
    if (!remainingList.length) await writeIdMap({});
    notifySyncListeners();

    if (synced > 0 && touchedPrefixes.size > 0) {
      cacheInvalidator?.(Array.from(touchedPrefixes));
    }
    return { synced, remaining: remainingList.length, authRequired: needAuth };
  })();
  try {
    return await activeFlush;
  } finally {
    activeFlush = null;
  }
}
