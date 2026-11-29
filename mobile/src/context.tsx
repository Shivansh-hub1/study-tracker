import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { APP_THEMES, ThemePalette } from "./theme";
import { api, flushOfflineQueue, getOfflineQueue, getToken, setToken, setUnauthorizedHandler } from "./api";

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

interface AppContextValue {
  booting: boolean;
  user: AuthUser | null;
  theme: ThemePalette;
  themeId: string;
  setThemeId: (id: string) => void;
  flair: FlairState;
  setFlair: (patch: Partial<FlairState>) => void;
  features: { habits: boolean; planner: boolean; smartPlan: boolean };
  refreshFeatures: () => Promise<void>;
  queuedCount: number;
  refreshQueued: () => Promise<void>;
  syncOffline: () => Promise<number>;
  login: (email: string, password: string) => Promise<void>;
  signup: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const AppContext = createContext<AppContextValue>(null as any);
export const useApp = () => useContext(AppContext);

const PREF_KEY = "ff_mobile_prefs";

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [booting, setBooting] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [themeId, setThemeState] = useState("dark");
  const [flair, setFlairState] = useState<FlairState>({ avatar: "", title: "", pet: "" });
  const [features, setFeatures] = useState({ habits: false, planner: false, smartPlan: true });
  const [queuedCount, setQueuedCount] = useState(0);

  const persistPrefs = async (nextTheme: string, nextFlair: FlairState) => {
    try { await AsyncStorage.setItem(PREF_KEY, JSON.stringify({ themeId: nextTheme, flair: nextFlair })); } catch {}
  };

  const setThemeId = useCallback((id: string) => {
    const valid = APP_THEMES[id] ? id : "dark";
    setThemeState(valid);
    persistPrefs(valid, flair);
  }, [flair]);

  const setFlair = useCallback((patch: Partial<FlairState>) => {
    setFlairState((prev) => {
      const next = { ...prev, ...patch };
      persistPrefs(themeId, next);
      return next;
    });
  }, [themeId]);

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

  const refreshUser = useCallback(async () => {
    const res = await api<{ user: AuthUser }>("/api/auth/me");
    setUser(res.user);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => setUser(null));
    (async () => {
      try {
        const raw = await AsyncStorage.getItem(PREF_KEY);
        if (raw) {
          const p = JSON.parse(raw);
          if (p.themeId && APP_THEMES[p.themeId]) setThemeState(p.themeId);
          if (p.flair) setFlairState({ avatar: p.flair.avatar || "", title: p.flair.title || "", pet: p.flair.pet || "" });
        }
      } catch {}

      await refreshFeatures();

      await refreshQueued();
      const tok = await getToken();
      if (tok) {
        try {
          await refreshUser();
          await syncOffline();
        } catch {
          setUser(null);
        }
      }
      setBooting(false);
    })();
  }, [refreshFeatures, refreshQueued, refreshUser, syncOffline]);

  const login = async (email: string, password: string) => {
    const res = await api<{ ok: boolean; token?: string }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    if (res.token) await setToken(res.token);
    await refreshUser();
    await syncOffline();
  };

  const signup = async (name: string, email: string, password: string) => {
    const res = await api<{ ok: boolean; token?: string }>("/api/auth/signup", {
      method: "POST",
      body: JSON.stringify({ name, email, password }),
    });
    if (res.token) await setToken(res.token);
    await refreshUser();
  };

  const logout = async () => {
    try { await api("/api/auth/logout", { method: "POST" }); } catch {}
    await setToken(null);
    setUser(null);
  };

  return (
    <AppContext.Provider
      value={{
        booting,
        user,
        theme: APP_THEMES[themeId] || APP_THEMES.dark,
        themeId,
        setThemeId,
        flair,
        setFlair,
        features,
        refreshFeatures,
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
