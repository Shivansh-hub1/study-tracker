import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APP_THEMES, ThemePalette } from "./theme";
import { api, BASE_URL, flushOfflineQueue, getOfflineQueue, getToken, setToken, setUnauthorizedHandler } from "./api";
import { revalidateSWR, swrStore } from "./swr";
import { initNotifications, presentAdminNotifications, syncDailyReminderNotification } from "./notifications";

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: string;
  pfp?: string | null;
  username?: string | null;
}

export interface FlairState {
  avatar: string;
  title: string;
  pet: string;
}

export interface AppNotification {
  id: number;
  title: string;
  body: string;
  category: string;
  created_at: string;
  is_read: number;
}

export type MobileNavStyle = "floating" | "classic";

export interface UiPrefsState {
  navStyle: MobileNavStyle;
  animations: boolean;
  compact: boolean;
  haptics: boolean;
  zenFocus: boolean;
  stopwatchLapsHaptic: boolean;
  confirmReset: boolean;
  showDailyQuote: boolean;
  soundEffects: boolean;
  ambientAudio: boolean;
  timerNotifications: boolean;
  dailyReminder: boolean;
  dailyReminderTime: string;
  monthlyBudget: number;
  currency: string;
}

const DEFAULT_UI_PREFS: UiPrefsState = {
  navStyle: "floating",
  animations: true,
  compact: false,
  haptics: true,
  zenFocus: false,
  stopwatchLapsHaptic: true,
  confirmReset: true,
  showDailyQuote: true,
  soundEffects: true,
  ambientAudio: false,
  timerNotifications: true,
  dailyReminder: false,
  dailyReminderTime: "20:00",
  monthlyBudget: 5000,
  currency: "₹",
};

interface AppContextValue {
  booting: boolean;
  user: AuthUser | null;
  theme: ThemePalette;
  themeId: string;
  setThemeId: (id: string) => void;
  flair: FlairState;
  setFlair: (patch: Partial<FlairState>) => void;
  uiPrefs: UiPrefsState;
  setUiPrefs: (patch: Partial<UiPrefsState>) => void;
  resetUiPrefs: () => void;
  features: { habits: boolean; planner: boolean; smartPlan: boolean };
  refreshFeatures: () => Promise<void>;
  notifications: AppNotification[];
  unreadCount: number;
  refreshNotifications: () => Promise<void>;
  markNotificationsRead: () => Promise<void>;
  syncServerSettings: () => Promise<void>;
  queuedCount: number;
  refreshQueued: () => Promise<void>;
  syncOffline: () => Promise<number>;
  syncTick: number;
  bumpSync: () => void;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string, opts?: { dpdpConsent?: boolean; emailConsent?: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AppContext = createContext<AppContextValue>(null as any);
export const useApp = () => useContext(AppContext);

const PREF_KEY = "ff_mobile_prefs";
const BOOT_CACHE_KEY = "ff_boot_v1";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [themeId, setThemeState] = useState("amoled");
  const [flair, setFlairState] = useState<FlairState>({ avatar: "", title: "", pet: "" });
  const [uiPrefs, setUiPrefsState] = useState<UiPrefsState>(DEFAULT_UI_PREFS);
  const [features, setFeatures] = useState({ habits: false, planner: false, smartPlan: true });
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [queuedCount, setQueuedCount] = useState(0);
  const [syncTick, setSyncTick] = useState(0);

  const bumpSync = useCallback(() => {
    setSyncTick((t) => t + 1);
  }, []);

  const persistBootCache = useCallback((patch: Partial<{ user: AuthUser | null; features: any; notifications: AppNotification[]; unreadCount: number }>) => {
    AsyncStorage.getItem(BOOT_CACHE_KEY)
      .then((raw) => {
        const cur = raw ? JSON.parse(raw) : {};
        return AsyncStorage.setItem(BOOT_CACHE_KEY, JSON.stringify({ ...cur, ...patch }));
      })
      .catch(() => {});
  }, []);

  const persistPrefs = async (nextTheme: string, nextFlair: FlairState, nextUi: UiPrefsState) => {
    try {
      await AsyncStorage.setItem(PREF_KEY, JSON.stringify({ themeId: nextTheme, flair: nextFlair, uiPrefs: nextUi }));
    } catch {}
  };

  const setThemeId = useCallback((id: string) => {
    const valid = APP_THEMES[id] ? id : "amoled";
    setThemeState(valid);
    persistPrefs(valid, flair, uiPrefs);
  }, [flair, uiPrefs]);

  const setFlair = useCallback((patch: Partial<FlairState>) => {
    setFlairState((prev) => {
      const next = { ...prev, ...patch };
      persistPrefs(themeId, next, uiPrefs);
      return next;
    });
  }, [themeId, uiPrefs]);

  const setUiPrefs = useCallback((patch: Partial<UiPrefsState>) => {
    setUiPrefsState((prev) => {
      const next: UiPrefsState = {
        ...prev,
        ...patch,
        navStyle: patch.navStyle === "classic" || patch.navStyle === "floating" ? patch.navStyle : prev.navStyle,
      };
      persistPrefs(themeId, flair, next);
      if (patch.dailyReminder !== undefined || patch.dailyReminderTime !== undefined) {
        syncDailyReminderNotification(next.dailyReminder, next.dailyReminderTime);
      }
      return next;
    });
  }, [themeId, flair]);

  const resetUiPrefs = useCallback(() => {
    setThemeState("amoled");
    setUiPrefsState(DEFAULT_UI_PREFS);
    syncDailyReminderNotification(false);
    persistPrefs("amoled", flair, DEFAULT_UI_PREFS);
  }, [flair]);

  const refreshQueued = useCallback(async () => {
    setQueuedCount((await getOfflineQueue()).length);
  }, []);

  const syncOffline = useCallback(async () => {
    const res = await flushOfflineQueue();
    setQueuedCount(res.remaining);
    if (res.synced > 0) {
      swrStore.revalidateActive(true);
      setSyncTick((t) => t + 1);
    }
    return res.synced;
  }, []);

  const refreshFeatures = useCallback(async () => {
    try {
      const feat = await revalidateSWR<{ habits: boolean; planner: boolean; smartPlan: boolean }>(
        "features",
        () => api("/api/features"),
        { dedupingInterval: 4000, silent: false }
      );
      if (feat) {
        setFeatures(feat);
        persistBootCache({ features: feat });
      }
    } catch {}
  }, [persistBootCache]);

  const syncServerSettings = useCallback(async () => {
    try {
      const res = await revalidateSWR<{ settings?: any }>(
        "settings",
        () => api("/api/settings"),
        { dedupingInterval: 4000, silent: false }
      );
      const s = res?.settings;
      if (s && (s.monthly_budget || s.currency)) {
        setUiPrefsState((prev) => {
          const next = {
            ...prev,
            monthlyBudget: Number(s.monthly_budget) > 0 ? Number(s.monthly_budget) : prev.monthlyBudget,
            currency: typeof s.currency === "string" && s.currency ? s.currency : prev.currency,
          };
          persistPrefs(themeId, flair, next);
          return next;
        });
      }
    } catch {}
  }, [themeId, flair]);

  const refreshNotifications = useCallback(async () => {
    try {
      const res = await revalidateSWR<{ notifications: AppNotification[]; unreadCount: number }>(
        "notifications",
        () => api("/api/notifications"),
        { dedupingInterval: 4000, silent: false }
      );
      if (!res) return;
      const list = res.notifications || [];
      const unread = res.unreadCount || 0;
      setNotifications(list);
      setUnreadCount(unread);
      persistBootCache({ notifications: list.slice(0, 20), unreadCount: unread });
      await presentAdminNotifications(list);
    } catch {}
  }, [persistBootCache]);

  const markNotificationsRead = useCallback(async () => {
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({ all: true }) });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
      persistBootCache({ unreadCount: 0 });
      swrStore.mutate<any>("notifications", (prev: any) => ({
        notifications: (prev?.notifications || []).map((n: any) => ({ ...n, is_read: 1 })),
        unreadCount: 0,
      }), { revalidate: false });
    } catch {}
  }, [persistBootCache]);

  const refreshUser = useCallback(async () => {
    const res = await api<{ user: AuthUser }>("/api/auth/me");
    setUser(res.user);
    persistBootCache({ user: res.user });
  }, [persistBootCache]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
      AsyncStorage.removeItem(BOOT_CACHE_KEY).catch(() => {});
    });

    (async () => {
      const [prefRaw, bootRaw, tok, qList] = await Promise.all([
        AsyncStorage.getItem(PREF_KEY).catch(() => null),
        AsyncStorage.getItem(BOOT_CACHE_KEY).catch(() => null),
        getToken(),
        getOfflineQueue(),
      ]);

      try {
        if (prefRaw) {
          const p = JSON.parse(prefRaw);
          if (p.themeId && APP_THEMES[p.themeId]) setThemeState(p.themeId);
          if (p.flair) setFlairState({ avatar: p.flair.avatar || "", title: p.flair.title || "", pet: p.flair.pet || "" });
          if (p.uiPrefs) {
            setUiPrefsState({
              navStyle: p.uiPrefs.navStyle === "classic" ? "classic" : "floating",
              animations: p.uiPrefs.animations !== false,
              compact: Boolean(p.uiPrefs.compact),
              haptics: p.uiPrefs.haptics !== false,
              zenFocus: Boolean(p.uiPrefs.zenFocus),
              stopwatchLapsHaptic: p.uiPrefs.stopwatchLapsHaptic !== false,
              confirmReset: p.uiPrefs.confirmReset !== false,
              showDailyQuote: p.uiPrefs.showDailyQuote !== false,
              soundEffects: p.uiPrefs.soundEffects !== false,
              ambientAudio: Boolean(p.uiPrefs.ambientAudio),
              timerNotifications: p.uiPrefs.timerNotifications !== false,
              dailyReminder: Boolean(p.uiPrefs.dailyReminder),
              dailyReminderTime: typeof p.uiPrefs.dailyReminderTime === "string" ? p.uiPrefs.dailyReminderTime : "20:00",
              monthlyBudget: Number(p.uiPrefs.monthlyBudget) > 0 ? Number(p.uiPrefs.monthlyBudget) : 5000,
              currency: typeof p.uiPrefs.currency === "string" && p.uiPrefs.currency ? p.uiPrefs.currency : "₹",
            });
          }
        }
      } catch {}

      setQueuedCount(qList.length);

      let hydratedUser = false;
      try {
        if (bootRaw && tok) {
          const bc = JSON.parse(bootRaw);
          if (bc?.features) setFeatures(bc.features);
          if (Array.isArray(bc?.notifications)) setNotifications(bc.notifications);
          if (typeof bc?.unreadCount === "number") setUnreadCount(bc.unreadCount);
          if (bc?.user?.id) {
            setUser(bc.user);
            hydratedUser = true;
          }
        }
      } catch {}

      if (hydratedUser || !tok) {
        // Instant paint (<30ms): show cached Dashboard or AuthScreen without waiting on network
        setBooting(false);
      }

      if (tok) {
        await Promise.allSettled([
          refreshFeatures(),
          refreshUser(),
          syncOffline(),
          syncServerSettings(),
          refreshNotifications(),
        ]);
        setBooting(false);
        swrStore.revalidateActive();
      } else {
        refreshFeatures();
      }

      // Defer notification channel/permission setup until after first frame
      initNotifications();
    })();
  }, [refreshFeatures, refreshNotifications, refreshUser, syncOffline, syncServerSettings]);

  const lastFgSyncRef = React.useRef(Date.now());
  useEffect(() => {
    if (!user) return;
    const sub = AppState.addEventListener("change", (st) => {
      if (st !== "active") return;
      const now = Date.now();
      const stale = now - lastFgSyncRef.current > 8000;
      if (!stale && queuedCount === 0) return;
      lastFgSyncRef.current = now;
      Promise.allSettled([
        syncOffline(),
        syncServerSettings(),
        refreshNotifications(),
        refreshUser(),
      ]).then(() => {
        swrStore.revalidateActive();
        setSyncTick((t) => t + 1);
      });
    });
    return () => sub.remove();
  }, [user, queuedCount, refreshNotifications, refreshUser, syncOffline, syncServerSettings]);

  const login = async (email: string, password: string) => {
    const res = await api<{ ok: boolean; token?: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.token) await setToken(res.token);
    await refreshUser();
    Promise.allSettled([syncOffline(), syncServerSettings(), refreshNotifications()]);
    setSyncTick((t) => t + 1);
  };

  const signup = async (name: string, email: string, password: string, opts?: { dpdpConsent?: boolean; emailConsent?: boolean }) => {
    const res = await api<{ ok: boolean; token?: string }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({
        name,
        email,
        password,
        dpdpConsent: opts?.dpdpConsent === true,
        emailConsent: opts?.emailConsent === true,
      }),
    });
    if (res.token) await setToken(res.token);
    await refreshUser();
    refreshNotifications();
    setSyncTick((t) => t + 1);
  };

  const logout = async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    await setToken(null);
    setUser(null);
    setNotifications([]);
    setUnreadCount(0);
    setQueuedCount(0);
  };

  return (
    <AppContext.Provider
      value={{
        booting,
        user,
        theme: APP_THEMES[themeId] || APP_THEMES.amoled,
        themeId: APP_THEMES[themeId] ? themeId : "amoled",
        setThemeId,
        flair,
        setFlair,
        uiPrefs,
        setUiPrefs,
        resetUiPrefs,
        features,
        refreshFeatures,
        notifications,
        unreadCount,
        refreshNotifications,
        markNotificationsRead,
        syncServerSettings,
        queuedCount,
        refreshQueued,
        syncOffline,
        syncTick,
        bumpSync,
        login,
        signup,
        logout,
        refreshUser,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}
