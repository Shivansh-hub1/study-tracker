"use client";

import { useEffect, useState } from "react";
import { bustCache } from "./client";
import {
  QueuedMutation,
  enqueueWithCoalescing,
  extractCreatedRealId,
  isAuthSyncError,
  isRetryableSyncError,
  normalizeOutboxItem,
  resolveBodyTempIds,
  resolvePathTempIds,
} from "./offline-sync";

export type OutboxItem = QueuedMutation;
const KEY = "ff_outbox_v1";
const IDMAP_KEY = "ff_outbox_idmap_v1";

let authRequired = false;
let onlineHint = typeof navigator === "undefined" ? true : navigator.onLine;
let activeFlush: Promise<{ synced: number; failed: boolean; authRequired: boolean }> | null = null;

function emitOutbox() {
  if (typeof window !== "undefined") window.dispatchEvent(new Event("ff-outbox"));
}

export function setWebOnlineState(next: boolean) {
  if (onlineHint !== next) {
    onlineHint = next;
    emitOutbox();
  }
}

export function isWebOnline(): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return false;
  return onlineHint;
}

export function loadOutbox(): OutboxItem[] {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) || "[]");
    if (!Array.isArray(raw)) return [];
    return raw.map(normalizeOutboxItem).filter((x): x is OutboxItem => Boolean(x));
  } catch {
    return [];
  }
}

function saveOutbox(items: OutboxItem[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(items));
  } catch {}
  emitOutbox();
}

function loadIdMap(): Record<number, number> {
  try {
    const raw = JSON.parse(localStorage.getItem(IDMAP_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

function saveIdMap(idMap: Record<number, number>) {
  try {
    const keys = Object.keys(idMap);
    if (!keys.length) {
      localStorage.removeItem(IDMAP_KEY);
      return;
    }
    const trimmed = keys.slice(-60).reduce<Record<string, number>>((acc, k) => {
      acc[k] = idMap[Number(k)];
      return acc;
    }, {});
    localStorage.setItem(IDMAP_KEY, JSON.stringify(trimmed));
  } catch {}
}

/** Stash a failed mutation on the device; flushOutbox() replays it later. */
export function enqueueOffline(
  path: string,
  method: string,
  body?: string,
  meta?: { tempId?: number }
) {
  const items = loadOutbox();
  const next = enqueueWithCoalescing(items, {
    path,
    method,
    body,
    tempId: meta?.tempId,
  });
  saveOutbox(next);
}

export function clearOutbox() {
  authRequired = false;
  saveOutbox([]);
  try { localStorage.removeItem(IDMAP_KEY); } catch {}
}

export function pendingCount() {
  return typeof window === "undefined" ? 0 : loadOutbox().length;
}

/**
 * Replay queued mutations in order. Stops on network/auth failure while keeping
 * un-synced mutations safely stored on disk.
 */
export async function flushOutbox(): Promise<{ synced: number; failed: boolean; authRequired: boolean }> {
  if (typeof window === "undefined" || !navigator.onLine) {
    return { synced: 0, failed: false, authRequired };
  }
  if (activeFlush) return activeFlush;

  activeFlush = (async () => {
    if (!loadOutbox().length) return { synced: 0, failed: false, authRequired };

    const idMap = loadIdMap();
    let synced = 0;
    let failed = false;
    let needAuth = false;

    while (true) {
      const current = loadOutbox();
      const it = current[0];
      if (!it) break;

      const resolvedPath = resolvePathTempIds(it.path, idMap);
      const resolvedBody = resolveBodyTempIds(it.body, idMap);

      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const timer = ctrl ? setTimeout(() => ctrl.abort(), 15000) : null;

      try {
        const res = await fetch(resolvedPath, {
          method: it.method,
          headers: { "Content-Type": "application/json" },
          body: resolvedBody,
          signal: ctrl?.signal,
        });
        if (timer) clearTimeout(timer);

        onlineHint = true;

        if (!res.ok) {
          if (isRetryableSyncError(res.status)) {
            needAuth = isAuthSyncError(res.status);
            failed = true;
            break;
          }
          // Deterministic 4xx validation/not-found error: remove poisoned item so queue moves forward
          saveOutbox(loadOutbox().filter((x) => x.id !== it.id));
          continue;
        }

        const data = await res.json().catch(() => null);
        if (it.tempId && it.tempId < 0) {
          const realId = extractCreatedRealId(resolvedPath, data);
          if (realId) {
            idMap[it.tempId] = realId;
            saveIdMap(idMap);
          }
        }

        saveOutbox(loadOutbox().filter((x) => x.id !== it.id));
        synced++;
      } catch (err) {
        if (timer) clearTimeout(timer);
        if (isRetryableSyncError(undefined, err)) onlineHint = false;
        failed = true;
        break;
      }
    }

    authRequired = needAuth;
    if (!loadOutbox().length) saveIdMap({});
    emitOutbox();

    if (synced > 0) {
      bustCache();
      window.dispatchEvent(new Event("ff-sync"));
    }
    return { synced, failed, authRequired: needAuth };
  })();

  try {
    return await activeFlush;
  } finally {
    activeFlush = null;
  }
}

export function useOfflineStatus() {
  const [online, setOnline] = useState(
    typeof navigator === "undefined" ? true : navigator.onLine
  );
  const [pending, setPending] = useState(0);
  const [needsAuth, setNeedsAuth] = useState(false);

  useEffect(() => {
    const upd = () => {
      const navOnline = typeof navigator === "undefined" ? true : navigator.onLine;
      if (!navOnline) onlineHint = false;
      setOnline(navOnline && onlineHint);
      setPending(loadOutbox().length);
      setNeedsAuth(authRequired);
    };
    const onOnlineEv = () => {
      onlineHint = true;
      upd();
    };
    upd();
    window.addEventListener("online", onOnlineEv);
    window.addEventListener("offline", upd);
    window.addEventListener("ff-outbox", upd);
    return () => {
      window.removeEventListener("online", onOnlineEv);
      window.removeEventListener("offline", upd);
      window.removeEventListener("ff-outbox", upd);
    };
  }, []);

  return { online, pending, authRequired: needsAuth };
}
