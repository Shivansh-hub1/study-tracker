import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APP_THEMES, ThemePalette } from "./theme";
import { api, flushOfflineQueue, getOfflineQueue, getToken, setToken, setUnauthorizedHandler } from "./api";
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
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string, opts?: { dpdpConsent?: boolean; emailConsent?: boolean }) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AppContext = createContext<AppContextValue>(null as any);
export const useApp = () => useContext(AppContext);

const PREF_KEY = "ff_mobile_prefs";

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
    return res.synced;
  }, []);

  const refreshFeatures = useCallback(async () => {
    try {
      const feat = await api<{ habits: boolean; planner: boolean; smartPlan: boolean }>("/api/features");
      setFeatures(feat);
    } catch {}
  }, []);

  const syncServerSettings = useCallback(async () => {
    try {
      const res = await api<{ settings?: any }>("/api/settings");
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
      const res = await api<{ notifications: AppNotification[]; unreadCount: number }>("/api/notifications");
      const list = res.notifications || [];
      setNotifications(list);
      setUnreadCount(res.unreadCount || 0);
      await presentAdminNotifications(list);
    } catch {}
  }, []);

  const markNotificationsRead = useCallback(async () => {
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({ all: true }) });
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: 1 })));
      setUnreadCount(0);
    } catch {}
  }, []);

  const refreshUser = useCallback(async () => {
    const res = await api<{ user: AuthUser }>("/api/auth/me");
    setUser(res.user);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    initNotifications();
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(PREF_KEY);
        if (raw) {
          const p = JSON.parse(raw);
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

      await refreshFeatures();
      await refreshQueued();
      const tok = await getToken();
      if (tok) {
        try {
          await refreshUser();
          await syncOffline();
          await syncServerSettings();
          await refreshNotifications();
        } catch {
          setUser(null);
        }
      }
      setBooting(false);
    })();
  }, [refreshFeatures, refreshNotifications, refreshQueued, refreshUser, syncOffline, syncServerSettings]);

  useEffect(() => {
    if (!user) return;
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") refreshNotifications();
    });
    return () => sub.remove();
  }, [user, refreshNotifications]);

  const login = async (email: string, password: string) => {
    const res = await api<{ ok: boolean; token?: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.token) await setToken(res.token);
    await refreshUser();
    await syncOffline();
    await syncServerSettings();
    await refreshNotifications();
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
    await refreshNotifications();
  };

  const logout = async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    await setToken(null);
    setUser(null);
    setNotifications([]);
    setUnreadCount(0);
  };

  return (
    <AppContext.Provider
      value={{
        booting,
        user,
        theme: APP_THEMES[themeId] || APP_THEMES.amoled,
        themeId,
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
