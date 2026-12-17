import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "@react-navigation/native";
import {
  isNetworkOnline,
  peekCache,
  readCache,
  writeCache,
  setCacheInvalidator,
  setCacheResetHandler,
} from "./api";

export interface SWRStorageDeps {
  peekCache: <T = any>(key: string) => T | null;
  readCache: <T = any>(key: string) => Promise<T | null>;
  writeCache: <T = any>(key: string, data: T) => void;
  isOnline?: () => boolean;
}

export interface RevalidateOptions {
  force?: boolean;
  dedupingInterval?: number;
  silent?: boolean;
}

export interface MutateOptions<T> {
  fetcher?: () => Promise<T>;
  revalidate?: boolean;
}

export interface SWRSnapshot<T> {
  data: T | null;
  error: string | null;
  isValidating: boolean;
}

export function createSWRStore(deps: SWRStorageDeps) {
  const fetchers = new Map<string, () => Promise<any>>();
  const inflight = new Map<string, Promise<any>>();
  const lastFetchedAt = new Map<string, number>();
  const errors = new Map<string, string | null>();
  const listeners = new Map<string, Set<() => void>>();
  const activeCounts = new Map<string, number>();

  const notify = (key: string) => {
    const subs = listeners.get(key);
    if (!subs) return;
    for (const cb of subs) cb();
  };

  const subscribe = (key: string, cb: () => void, trackMount = true) => {
    let subs = listeners.get(key);
    if (!subs) {
      subs = new Set();
      listeners.set(key, subs);
    }
    subs.add(cb);
    if (trackMount) activeCounts.set(key, (activeCounts.get(key) || 0) + 1);
    return () => {
      subs?.delete(cb);
      if (subs && subs.size === 0) listeners.delete(key);
      if (trackMount) {
        const next = Math.max(0, (activeCounts.get(key) || 1) - 1);
        if (next === 0) activeCounts.delete(key);
        else activeCounts.set(key, next);
      }
    };
  };

  const getSnapshot = <T = any>(key: string): SWRSnapshot<T> => ({
    data: deps.peekCache<T>(key),
    error: errors.get(key) ?? null,
    isValidating: inflight.has(key),
  });

  const revalidate = async <T = any>(
    key: string,
    fetcher?: () => Promise<T>,
    opts: RevalidateOptions = {}
  ): Promise<T | null> => {
    if (fetcher) fetchers.set(key, fetcher);
    const fn = fetcher || fetchers.get(key);
    if (!fn) return deps.peekCache<T>(key);

    // Avoid firing silent background fetches when offline unless user forced pull-to-refresh
    if (!opts.force && opts.silent !== false && deps.isOnline && !deps.isOnline()) {
      return deps.peekCache<T>(key);
    }

    const existing = inflight.get(key);
    if (existing) {
      if (opts.silent === false) return existing as Promise<T>;
      return (existing as Promise<T>).catch(() => deps.peekCache<T>(key));
    }

    const dedupeMs = opts.dedupingInterval ?? 4000;
    const prev = lastFetchedAt.get(key) ?? 0;
    const cached = deps.peekCache<T>(key);
    if (!opts.force && cached !== null && Date.now() - prev < dedupeMs) {
      return cached;
    }

    let req!: Promise<T>;
    req = (async () => {
      try {
        const fresh = await fn();
        lastFetchedAt.set(key, Date.now());
        errors.set(key, null);
        deps.writeCache(key, fresh);
        return fresh;
      } catch (err: any) {
        const msg = err?.message || "Sync failed";
        errors.set(key, msg);
        throw err;
      } finally {
        if (inflight.get(key) === req) inflight.delete(key);
        notify(key);
      }
    })();

    inflight.set(key, req);
    notify(key);
    if (opts.silent !== false) {
      return req.catch(() => deps.peekCache<T>(key));
    }
    return req;
  };

  const mutate = <T = any>(
    key: string,
    updater: T | ((prev: T | null) => T),
    opts: MutateOptions<T> = {}
  ): T => {
    const prev = deps.peekCache<T>(key);
    const next = typeof updater === "function" ? (updater as (p: T | null) => T)(prev) : updater;
    errors.set(key, null);
    deps.writeCache(key, next);
    notify(key);

    const online = deps.isOnline ? deps.isOnline() : true;
    if (opts.revalidate !== false && online) {
      lastFetchedAt.delete(key);
      const fn = opts.fetcher || fetchers.get(key);
      if (fn) {
        Promise.resolve().then(() => revalidate(key, fn, { force: true, silent: true }).catch(() => undefined));
      }
    }
    return next;
  };

  const warmCache = async <T = any>(key: string, fetcher: () => Promise<T>): Promise<void> => {
    fetchers.set(key, fetcher);
    if (deps.peekCache(key) !== null) return;
    const disk = await deps.readCache<T>(key);
    if (disk !== null) return;
    if (deps.isOnline && !deps.isOnline()) return;
    await revalidate(key, fetcher, { dedupingInterval: 30000, silent: true });
  };

  const invalidatePrefixes = (prefixes: string[], revalidateMounted = true) => {
    const keys = new Set<string>([
      ...fetchers.keys(),
      ...lastFetchedAt.keys(),
      ...listeners.keys(),
    ]);
    const online = deps.isOnline ? deps.isOnline() : true;
    for (const key of keys) {
      if (!prefixes.some((p) => key.startsWith(p))) continue;
      lastFetchedAt.delete(key);
      if (revalidateMounted && online && (activeCounts.get(key) || 0) > 0 && fetchers.has(key)) {
        Promise.resolve().then(() => revalidate(key, undefined, { force: true, silent: true }).catch(() => undefined));
      }
    }
  };

  const revalidateActive = (force = false) => {
    for (const [key, count] of activeCounts.entries()) {
      if (count > 0 && fetchers.has(key)) {
        revalidate(key, undefined, { force, silent: true }).catch(() => undefined);
      }
    }
  };

  const reset = () => {
    inflight.clear();
    lastFetchedAt.clear();
    errors.clear();
    for (const key of listeners.keys()) notify(key);
  };

  return {
    getSnapshot,
    subscribe,
    revalidate,
    mutate,
    warmCache,
    invalidatePrefixes,
    revalidateActive,
    reset,
    _internal: { fetchers, inflight, lastFetchedAt, activeCounts, listeners },
  };
}

export const swrStore = createSWRStore({
  peekCache,
  readCache,
  writeCache,
  isOnline: isNetworkOnline,
});

setCacheInvalidator((prefixes) => swrStore.invalidatePrefixes(prefixes, true));
setCacheResetHandler(() => swrStore.reset());

export function mutateSWR<T = any>(
  key: string,
  updater: T | ((prev: T | null) => T),
  opts?: MutateOptions<T>
): T {
  return swrStore.mutate(key, updater, opts);
}

export function revalidateSWR<T = any>(
  key: string,
  fetcher?: () => Promise<T>,
  opts?: RevalidateOptions
): Promise<T | null> {
  return swrStore.revalidate(key, fetcher, opts);
}

export function revalidateSWRPrefixes(prefixes: string[]) {
  swrStore.invalidatePrefixes(prefixes, true);
}

export interface UseSWROptions {
  dedupingInterval?: number;
  revalidateOnFocus?: boolean;
  syncTick?: number;
  enabled?: boolean;
}

export function useSWR<T = any>(
  key: string | null,
  fetcher: () => Promise<T>,
  options: UseSWROptions = {}
) {
  const { dedupingInterval = 4000, revalidateOnFocus = true, syncTick = 0, enabled = true } = options;
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [, setVersion] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!key || !enabled) return;
    let alive = true;
    const unsub = swrStore.subscribe(key, () => {
      if (alive) setVersion((v) => v + 1);
    });
    if (peekCache(key) === null) {
      readCache<T>(key).then((cached) => {
        if (alive && cached !== null) setVersion((v) => v + 1);
      });
    }
    swrStore.revalidate(key, () => fetcherRef.current(), { dedupingInterval, silent: true });
    return () => {
      alive = false;
      unsub();
    };
  }, [key, enabled, dedupingInterval]);

  useFocusEffect(
    useCallback(() => {
      if (!key || !enabled || !revalidateOnFocus) return;
      swrStore.revalidate(key, () => fetcherRef.current(), { dedupingInterval, silent: true });
    }, [key, enabled, revalidateOnFocus, dedupingInterval])
  );

  useEffect(() => {
    if (!key || !enabled || syncTick <= 0) return;
    swrStore.revalidate(key, () => fetcherRef.current(), { force: true, silent: true });
  }, [key, enabled, syncTick]);

  const refresh = useCallback(async (): Promise<void> => {
    if (!key || !enabled) return;
    setRefreshing(true);
    try {
      await swrStore.revalidate(key, () => fetcherRef.current(), { force: true, silent: false });
    } catch {
      // Stale cached data remains intact; background error state captured on snapshot.
    } finally {
      setRefreshing(false);
    }
  }, [key, enabled]);

  const mutate = useCallback(
    (updater: T | ((prev: T | null) => T), opts?: MutateOptions<T>) => {
      if (!key) return null as unknown as T;
      return swrStore.mutate(key, updater, { ...opts, fetcher: opts?.fetcher || (() => fetcherRef.current()) });
    },
    [key]
  );

  const snap = key ? swrStore.getSnapshot<T>(key) : { data: null, error: null, isValidating: false };
  return {
    data: snap.data,
    error: snap.error,
    isLoading: snap.data === null && snap.isValidating,
    isValidating: snap.isValidating,
    isRefreshing: refreshing,
    refresh,
    mutate,
  };
}
