import * as SecureStore from "expo-secure-store";
import AsyncStorage from "@react-native-async-storage/async-storage";

export const BASE_URL = "https://studytracker.newtonsir869.workers.dev";
const TOKEN_KEY = "ff_auth_token";
const QUEUE_KEY = "ff_offline_sessions";

let memToken: string | null | undefined = undefined;
let onUnauthorized: (() => void) | null = null;

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export async function getToken(): Promise<string | null> {
  if (memToken !== undefined) return memToken;
  memToken = (await SecureStore.getItemAsync(TOKEN_KEY)) || null;
  return memToken;
}

export async function setToken(token: string | null): Promise<void> {
  memToken = token;
  if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
  else await SecureStore.deleteItemAsync(TOKEN_KEY);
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

  const res = await fetch(`${BASE_URL}${path}`, { ...opts, headers });
  const text = await res.text();
  let data: any = {};
  try { data = text ? JSON.parse(text) : {}; } catch { data = { error: text || `HTTP ${res.status}` }; }

  if (res.status === 401 && !path.startsWith("/api/auth/")) {
    await setToken(null);
    onUnauthorized?.();
  }
  if (!res.ok) throw new Error(data?.error || `Request failed (${res.status})`);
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
  const list = await getOfflineQueue();
  if (!list.length) return { synced: 0, remaining: 0 };
  const keep: OfflineSessionPayload[] = [];
  let synced = 0;
  for (const item of list) {
    try {
      await api("/api/sessions", { method: "POST", body: JSON.stringify(item) });
      synced++;
    } catch (e: any) {
      // Keep only transient/network failures; drop invalid payloads so they don't wedge queue forever
      if (/Network|fetch|5\d\d|timeout/i.test(e?.message || "")) keep.push(item);
    }
  }
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(keep));
  return { synced, remaining: keep.length };
}
