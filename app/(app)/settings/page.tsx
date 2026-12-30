"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  User, Save, Palette, Check, FileJson, FileSpreadsheet,
  LogOut, Smile, Lock, Bell, Timer, Database, Volume2, Shield, Trash2,
} from "lucide-react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
const TwoFactorCard = dynamic(() => import("@/components/TwoFactorCard"), { ssr: false });
import { useFetch, api, bustCache, clearClientSession } from "@/lib/client";
import { Spinner, Modal } from "@/components/ui";
import { FOCUSIFY_BGS, NAV_STYLES, THEMES, usePrefs, useTheme, useToast } from "@/components/Providers";
import { isSoundEnabled, playSound, setSoundEnabled, soundEngine } from "@/lib/sounds";

type TabId = "appearance" | "study" | "reminders" | "account";

const TABS: { id: TabId; label: string; Icon: React.ComponentType<{ size?: number }> }[] = [
  { id: "appearance", label: "Appearance", Icon: Palette },
  { id: "study", label: "Focus & Study", Icon: Timer },
  { id: "reminders", label: "Reminders", Icon: Bell },
  { id: "account", label: "Account & Data", Icon: User },
];

const POMO_PRESETS = [
  { label: "25 / 5 Classic", work: "25", short: "5", long: "15", rounds: "4" },
  { label: "50 / 10 Deep", work: "50", short: "10", long: "25", rounds: "3" },
  { label: "90 / 20 Ultra", work: "90", short: "20", long: "30", rounds: "2" },
];

const GOAL_PRESETS = [60, 120, 180, 240, 360];

function isValidTab(v: string | null): v is TabId {
  return v === "appearance" || v === "study" || v === "reminders" || v === "account";
}

function SwitchRow({
  title,
  desc,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  desc: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="ff-switch-row" data-disabled={disabled ? "true" : undefined}>
      <span className="ff-switch-text" style={{ display: "block" }}>
        <span className="ff-switch-title" style={{ display: "block" }}>{title}</span>
        <span className="ff-switch-desc" style={{ display: "block" }}>{desc}</span>
      </span>
      <span className={`ff-switch ${checked ? "on" : ""}`}>
        <input
          type="checkbox"
          role="switch"
          checked={checked}
          disabled={disabled}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span className="ff-switch-thumb" aria-hidden="true" />
      </span>
    </label>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const { toast } = useToast();
  const { theme, setTheme } = useTheme();
  const {
    focusifyBg, setFocusifyBg,
    navStyle, setNavStyle,
    navAutoHide, setNavAutoHide,
    motion, setMotion,
    density, setDensity,
    showQuotes, setShowQuotes,
    showDaysLeft, setShowDaysLeft,
    tabTimer, setTabTimer,
    zenFocus, setZenFocus,
    resetUiPrefs,
  } = usePrefs();

  const [tab, setTab] = useState<TabId>("appearance");
  const [themeFilter, setThemeFilter] = useState<"all" | "dark" | "light" | "unlocked">("all");
  const tabRefs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const panelRefs = useRef<Partial<Record<TabId, HTMLDivElement | null>>>({});

  const selectTab = useCallback((next: TabId) => {
    setTab(next);
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        url.searchParams.set("tab", next);
        window.history.replaceState(null, "", url.toString());
      } catch {}
    }
  }, []);

  useEffect(() => {
    try {
      const q = new URLSearchParams(window.location.search).get("tab");
      if (isValidTab(q)) setTab(q);
    } catch {}
  }, []);

  useEffect(() => {
    for (const t of TABS) {
      const el = panelRefs.current[t.id];
      if (!el) continue;
      if (t.id === tab) el.removeAttribute("hidden");
      else el.setAttribute("hidden", "until-found");
    }
  }, [tab]);

  useEffect(() => {
    const cleanups: (() => void)[] = [];
    for (const t of TABS) {
      const el = panelRefs.current[t.id];
      if (!el) continue;
      const onMatch = () => selectTab(t.id);
      el.addEventListener("beforematch", onMatch);
      cleanups.push(() => el.removeEventListener("beforematch", onMatch));
    }
    return () => cleanups.forEach((fn) => fn());
  }, [selectTab]);

  const onTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = -1;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;
    if (nextIdx < 0) return;
    e.preventDefault();
    const nextTab = TABS[nextIdx].id;
    selectTab(nextTab);
    tabRefs.current[nextTab]?.focus();
  };

  const { data: shopData } = useFetch("/api/shop");
  const { data: dpdpData, reload: reloadDpdp } = useFetch("/api/dpdp");
  const ownedThemes = new Set((shopData?.items || []).filter((i: any) => i.key.startsWith("theme_") && i.owned).map((i: any) => i.key.replace("theme_", "")));
  const ownedAvatars = (shopData?.items || []).filter((i: any) => i.key.startsWith("avatar_") && i.owned);
  const ownedTitles = (shopData?.items || []).filter((i: any) => i.key.startsWith("title_") && i.owned);
  const ownedPets = (shopData?.items || []).filter((i: any) => i.key.startsWith("pet_") && i.owned);

  const [avatar, setAvatar] = useState("");
  const [title, setTitle] = useState("");
  const [pet, setPet] = useState("");
  const [nameVal, setNameVal] = useState("");
  const [usernameVal, setUsernameVal] = useState("");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");
  const [acctBusy, setAcctBusy] = useState(false);

  // DPDP Rights & Consent state
  const [nomName, setNomName] = useState("");
  const [nomEmail, setNomEmail] = useState("");
  const [grvCat, setGrvCat] = useState("general");
  const [grvSubj, setGrvSubj] = useState("");
  const [grvDetails, setGrvDetails] = useState("");
  const [dpdpBusy, setDpdpBusy] = useState(false);
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseText, setEraseText] = useState("");

  useEffect(() => {
    if (dpdpData?.nominee) {
      setNomName(dpdpData.nominee.nominee_name || "");
      setNomEmail(dpdpData.nominee.nominee_email || "");
    }
  }, [dpdpData]);

  const [soundOn, setSoundOn] = useState(true);
  useEffect(() => {
    setSoundOn(isSoundEnabled());
    const onSound = (e: Event) => {
      const next = (e as CustomEvent).detail;
      if (typeof next === "boolean") setSoundOn(next);
    };
    window.addEventListener("ff:sound", onSound);
    return () => window.removeEventListener("ff:sound", onSound);
  }, []);

  const [pushStatus, setPushStatus] = useState<"checking" | "unsupported" | "denied" | "off" | "on" | "unconfigured">("checking");
  const [pushBusy, setPushBusy] = useState(false);

  useEffect(() => {
    (async () => {
      if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window)) {
        setPushStatus("unsupported"); return;
      }
      if (typeof Notification === "undefined") { setPushStatus("unsupported"); return; }
      if (Notification.permission === "denied") { setPushStatus("denied"); return; }
      try {
        const reg = await navigator.serviceWorker.ready;
        const sub = await reg.pushManager.getSubscription();
        if (sub && Notification.permission === "granted") { setPushStatus("on"); return; }
        const res = await fetch("/api/push/key");
        const j = await res.json().catch(() => ({}));
        setPushStatus(res.ok && j?.key ? "off" : "unconfigured");
      } catch { setPushStatus("unsupported"); }
    })();
  }, []);

  const urlBase64ToUint8Array = (b64: string) => {
    const padding = "=".repeat((4 - (b64.length % 4)) % 4);
    const base64 = (b64 + padding).replace(/-/g, "+").replace(/_/g, "/");
    const raw = window.atob(base64);
    return Uint8Array.from(raw.split("").map((c) => c.charCodeAt(0)));
  };

  const enablePush = async () => {
    setPushBusy(true);
    try {
      const perm = await Notification.requestPermission();
      if (perm !== "granted") { setPushStatus("denied"); toast("Notification permission was blocked", "error"); return; }
      const keyRes = await fetch("/api/push/key");
      const keyJson = await keyRes.json().catch(() => ({}));
      if (!keyRes.ok || !keyJson?.key) { setPushStatus("unconfigured"); toast("Push is not configured on the server", "error"); return; }
      const { key } = keyJson;
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
      }
      await api("/api/push/subscribe", { method: "POST", body: JSON.stringify(sub.toJSON()) });
      setPushStatus("on");
      playSound("success");
      toast("Streak reminders enabled", "success");
    } catch (e: any) {
      toast(e?.message || "Could not enable notifications", "error");
    }
    setPushBusy(false);
  };

  const disablePush = async () => {
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await api("/api/push/unsubscribe", { method: "POST", body: JSON.stringify({ endpoint: sub.endpoint }) });
        await sub.unsubscribe();
      }
      setPushStatus("off");
      toast("Notifications off", "success");
    } catch (e: any) {
      toast(e?.message || "Something went wrong", "error");
    }
    setPushBusy(false);
  };

  useEffect(() => {
    try {
      setAvatar(localStorage.getItem("ff_avatar") || "");
      setTitle(localStorage.getItem("ff_title") || "");
      setPet(localStorage.getItem("ff_pet") || "");
    } catch {}
  }, [shopData]);

  const pickFlair = (kind: "avatar" | "title" | "pet", key: string) => {
    playSound("click");
    if (kind === "avatar") { setAvatar(key); localStorage.setItem("ff_avatar", key); }
    else if (kind === "title") { setTitle(key); localStorage.setItem("ff_title", key); }
    else { setPet(key); localStorage.setItem("ff_pet", key); }
    try { window.dispatchEvent(new Event("ff:flair")); } catch {}
  };

  const pickTheme = (t: any) => {
    if (t.shop && !ownedThemes.has(t.id)) {
      playSound("error");
      toast(`${t.name} is a premium theme — unlock it in the Shop for ${t.shop} XP`, "error");
      return;
    }
    playSound("click");
    setTheme(t.id);
  };

  const { data: me, reload: reloadMe } = useFetch("/api/auth/me");
  useEffect(() => {
    if (me?.user?.name) setNameVal(me.user.name);
    if ((me?.user as any)?.username) setUsernameVal((me.user as any).username);
  }, [me?.user?.name, (me?.user as any)?.username]);

  const { data: settingsData, loading, setData } = useFetch("/api/settings");
  const s = settingsData?.settings;

  const [work, setWork] = useState("25");
  const [short, setShort] = useState("5");
  const [long, setLong] = useState("15");
  const [rounds, setRounds] = useState("4");
  const [autoNext, setAutoNext] = useState(true);
  const [dailyTarget, setDailyTarget] = useState("120");
  const [weekStart, setWeekStart] = useState<0 | 1>(1);
  const [emailTime, setEmailTime] = useState("19:00");
  const [emailBusy, setEmailBusy] = useState(false);
  const [studyBusy, setStudyBusy] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (s) {
      setWork(String(s.pomo_work));
      setShort(String(s.pomo_short));
      setLong(String(s.pomo_long));
      setRounds(String(s.pomo_rounds));
      setAutoNext(s.auto_next === 1);
      if (s.daily_target_min) setDailyTarget(String(s.daily_target_min));
      if (s.week_start === 0 || s.week_start === 1) {
        setWeekStart(s.week_start);
        try { localStorage.setItem("ff_week_start", String(s.week_start)); } catch {}
      }
      if (s.daily_email_time) setEmailTime(s.daily_email_time);
    } else {
      try {
        const stored = localStorage.getItem("ff_daily_target_min");
        if (stored) setDailyTarget(stored);
        const ws = localStorage.getItem("ff_week_start");
        if (ws === "0" || ws === "1") setWeekStart(Number(ws) as 0 | 1);
      } catch {}
    }
  }, [s]);

  const EMAIL_SLOTS = Array.from({ length: 48 }, (_, i) => {
    const h = Math.floor(i / 2);
    const m = i % 2 ? "30" : "00";
    const val = `${String(h).padStart(2, "0")}:${m}`;
    const h12 = h % 12 || 12;
    const ampm = h < 12 ? "AM" : "PM";
    return { val, label: `${h12}:${m} ${ampm} IST` };
  });

  const saveEmailTime = async () => {
    setEmailBusy(true);
    const prev = s;
    setData({ settings: { ...s, daily_email_time: emailTime } } as any);
    try {
      const res: any = await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ daily_email_time: emailTime }),
      }, { queueOffline: true });
      if (res?.settings) setData({ settings: res.settings } as any);
      playSound("success");
      toast(res?._queued ? "Offline — email time saved, will sync" : "Daily email time saved", "success");
    } catch (e: any) {
      setData({ settings: prev } as any);
      toast(e.message, "error");
    }
    setEmailBusy(false);
  };

  const savePomo = async () => {
    setBusy(true);
    const prev = s;
    const optimistic = { ...s, pomo_work: Number(work), pomo_short: Number(short), pomo_long: Number(long), pomo_rounds: Number(rounds), auto_next: autoNext ? 1 : 0 };
    setData({ settings: optimistic } as any);
    try {
      const res: any = await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ pomo_work: Number(work), pomo_short: Number(short), pomo_long: Number(long), pomo_rounds: Number(rounds), auto_next: autoNext }),
      }, { queueOffline: true });
      if (res?.settings) setData({ settings: res.settings } as any);
      playSound("success");
      toast(res?._queued ? "Offline — defaults saved, will sync" : "Pomodoro defaults saved", "success");
    } catch (e: any) {
      setData({ settings: prev } as any);
      toast(e.message, "error");
    }
    setBusy(false);
  };

  const saveStudyPrefs = async () => {
    const targetVal = Math.max(15, Math.min(720, Math.round(Number(dailyTarget) || 120)));
    setDailyTarget(String(targetVal));
    try {
      localStorage.setItem("ff_daily_target_min", String(targetVal));
      localStorage.setItem("ff_week_start", String(weekStart));
      window.dispatchEvent(new CustomEvent("ff:goal-updated", { detail: targetVal }));
      window.dispatchEvent(new Event("ff:week-start"));
    } catch {}
    setStudyBusy(true);
    const prev = s;
    setData({ settings: { ...s, daily_target_min: targetVal, week_start: weekStart } } as any);
    try {
      const res: any = await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify({ dailyTargetMin: targetVal, week_start: weekStart }),
      }, { queueOffline: true });
      if (res?.settings) setData({ settings: res.settings } as any);
      playSound("success");
      toast(res?._queued ? "Offline — study preferences saved, will sync" : "Study preferences saved", "success");
    } catch (e: any) {
      setData({ settings: prev } as any);
      toast(e.message, "error");
    }
    setStudyBusy(false);
  };

  const toggleSound = (next: boolean) => {
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSound("click");
  };

  const uploadPfp = async (dataUrl: string) => {
    setAcctBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify({ pfp: dataUrl }) });
      playSound("success");
      toast("Profile picture updated", "success");
      bustCache("/api/auth/me");
      reloadMe();
      router.refresh();
    } catch (e: any) { playSound("error"); toast(e.message, "error"); }
    finally { setAcctBusy(false); }
  };

  const onPickPfp = (e: any) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) { playSound("error"); toast("Please pick an image file", "error"); return; }
    const img = new Image();
    img.onload = () => {
      const size = 160;
      const canvas = document.createElement("canvas");
      canvas.width = size; canvas.height = size;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const min = Math.min(img.width, img.height);
      ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, 0, 0, size, size);
      URL.revokeObjectURL(img.src);
      uploadPfp(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { playSound("error"); toast("Could not read that image", "error"); };
    img.src = URL.createObjectURL(file);
    e.target.value = "";
  };

  const removePfp = async () => {
    soundEngine.trash();
    setAcctBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify({ pfp: null }) });
      toast("Picture removed", "success");
      bustCache("/api/auth/me");
      reloadMe();
      router.refresh();
    } catch (e: any) { playSound("error"); toast(e.message, "error"); }
    finally { setAcctBusy(false); }
  };

  const saveAccount = async () => {
    const trimmed = nameVal.trim();
    const body: any = {};
    if (trimmed && trimmed !== me?.user?.name) body.name = trimmed;
    const uname = usernameVal.trim().toLowerCase();
    if (uname !== ((me?.user as any)?.username || "")) body.username = uname;
    if (newPw || newPw2) {
      if (!oldPw) { playSound("error"); toast("Enter your current password to change it", "error"); return; }
      if (newPw !== newPw2) { playSound("error"); toast("New passwords do not match", "error"); return; }
      if (newPw.length < 6) { playSound("error"); toast("New password must be at least 6 characters", "error"); return; }
      body.oldPassword = oldPw;
      body.newPassword = newPw;
    }
    if (!Object.keys(body).length) { toast("Nothing to save", "info"); return; }
    setAcctBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify(body) });
      playSound("success");
      toast(body.newPassword ? "Account updated — password changed" : "Account updated", "success");
      setOldPw(""); setNewPw(""); setNewPw2("");
      bustCache("/api/auth/me");
      reloadMe();
      router.refresh();
    } catch (e: any) { playSound("error"); toast(e.message, "error"); }
    finally { setAcctBusy(false); }
  };

  const logout = async () => {
    playSound("whoosh");
    try { await fetch("/api/auth/logout", { method: "POST" }); } catch {}
    clearClientSession();
    toast("Signed out. See you soon!", "success");
    router.push("/login");
    router.refresh();
  };

  const patchDpdp = async (payload: any, msg: string) => {
    setDpdpBusy(true);
    try {
      await api("/api/dpdp", { method: "PATCH", body: JSON.stringify(payload) });
      playSound("success");
      toast(msg, "success");
      reloadDpdp();
    } catch (e: any) {
      playSound("error");
      toast(e.message || "Update failed", "error");
    } finally {
      setDpdpBusy(false);
    }
  };

  const submitGrievance = async () => {
    setDpdpBusy(true);
    try {
      const res: any = await api("/api/dpdp", {
        method: "POST",
        body: JSON.stringify({ category: grvCat, subject: grvSubj, details: grvDetails }),
      });
      playSound("success");
      toast(`Grievance logged (${res?.grievance?.reference_code || "saved"})`, "success");
      setGrvSubj("");
      setGrvDetails("");
      reloadDpdp();
    } catch (e: any) {
      playSound("error");
      toast(e.message || "Could not submit grievance", "error");
    } finally {
      setDpdpBusy(false);
    }
  };

  const eraseAccount = async () => {
    setDpdpBusy(true);
    try {
      await api("/api/account", { method: "DELETE", body: JSON.stringify({ confirm: eraseText.trim() }) });
      clearClientSession();
      playSound("whoosh");
      toast("Your account and personal data have been erased.", "success");
      setEraseOpen(false);
      router.push("/login");
      router.refresh();
    } catch (e: any) {
      playSound("error");
      toast(e.message || "Erasure failed", "error");
    } finally {
      setDpdpBusy(false);
    }
  };

  return (
    <div className="settings-shell">
      <div className="settings-tabs" role="tablist" aria-label="Settings sections">
        {TABS.map(({ id, label, Icon }, i) => {
          const active = tab === id;
          return (
            <button
              key={id}
              ref={(el) => { tabRefs.current[id] = el; }}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={active}
              tabIndex={active ? 0 : -1}
              className="settings-tab"
              onClick={() => { playSound("click"); selectTab(id); }}
              onKeyDown={(e) => onTabKeyDown(e, i)}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      <div className="settings-panels">
        {/* APPEARANCE TAB */}
        <div
          ref={(el) => { panelRefs.current.appearance = el; }}
          id="panel-appearance"
          role="tabpanel"
          aria-labelledby="tab-appearance"
          tabIndex={tab === "appearance" ? 0 : undefined}
          hidden={tab !== "appearance"}
          className="settings-panel"
        >
          <div className="settings-panel-inner">
            <div className="grid grid-2" style={{ alignItems: "stretch" }}>
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Palette size={16} /> Navigation &amp; Interface
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
                  Pick your navigation layout and customize how FocusFlow behaves.
                </p>

                <div className="label" style={{ marginBottom: 8 }}>Navigation bar</div>
                <div className="nav-style-grid">
                  {NAV_STYLES.map((n) => {
                    const active = navStyle === n.id;
                    return (
                      <button
                        key={n.id}
                        type="button"
                        aria-pressed={active}
                        className={`nav-style-card ${active ? "active" : ""}`}
                        onClick={() => { playSound("click"); setNavStyle(n.id); }}
                      >
                        <div className="nav-preview" aria-hidden="true">
                          {n.id === "floating" ? (
                            <>
                              <div className="nav-preview-top">
                                <span className="nav-preview-pill" style={{ width: "22%" }} />
                                <span className="nav-preview-pill" style={{ width: "48%" }} />
                                <span className="nav-preview-dot" />
                              </div>
                              <div style={{ flex: 1, borderRadius: 4, background: "var(--surface)", border: "1px solid var(--border)", opacity: 0.7 }} />
                            </>
                          ) : n.id === "dock" ? (
                            <>
                              <div style={{ flex: 1, borderRadius: 4, background: "var(--surface)", border: "1px solid var(--border)", opacity: 0.7 }} />
                              <div className="nav-preview-top">
                                <span className="nav-preview-pill" style={{ width: "22%" }} />
                                <span className="nav-preview-pill" style={{ width: "48%" }} />
                                <span className="nav-preview-dot" />
                              </div>
                            </>
                          ) : (
                            <div className="nav-preview-side">
                              <div className="nav-preview-rail"><span /><span /><span /></div>
                              <div style={{ flex: 1, borderRadius: 4, background: "var(--surface)", border: "1px solid var(--border)", opacity: 0.7 }} />
                            </div>
                          )}
                        </div>
                        <div style={{ fontSize: 13, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <span>{n.name}</span>
                          {active && <Check size={15} style={{ color: "var(--accent)" }} />}
                        </div>
                        <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 2 }}>{n.desc}</div>
                      </button>
                    );
                  })}
                </div>

                <div className="field" style={{ marginBottom: 14 }}>
                  <div className="label" style={{ marginBottom: 6 }}>Interface density</div>
                  <div className="seg-group" role="group" aria-label="Interface density">
                    <button
                      type="button"
                      className={`seg-btn ${density === "comfortable" ? "active" : ""}`}
                      onClick={() => { playSound("click"); setDensity("comfortable"); }}
                    >
                      Comfortable
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${density === "compact" ? "active" : ""}`}
                      onClick={() => { playSound("click"); setDensity("compact"); }}
                    >
                      Compact
                    </button>
                  </div>
                </div>

                <div className="label" style={{ marginBottom: 8 }}>Interface &amp; Motion</div>
                <div className="ff-switch-list">
                  <SwitchRow
                    title="Auto-hide floating bar on scroll"
                    desc={navStyle === "floating" || navStyle === "dock" ? "Tuck the floating bar away when scrolling down" : "Applies to Floating Top Bar and Bottom Dock"}
                    checked={navAutoHide}
                    disabled={navStyle === "sidebar"}
                    onChange={(next) => { playSound("click"); setNavAutoHide(next); }}
                  />
                  <SwitchRow
                    title="Smooth UI animations"
                    desc="Animate navigation transitions, hovers, and tab switches"
                    checked={motion === "full"}
                    onChange={(next) => { playSound("click"); setMotion(next ? "full" : "reduced"); }}
                  />
                  <SwitchRow
                    title="Daily Dev Quote bar"
                    desc="Show a daily motivational quote banner below the top header"
                    checked={showQuotes}
                    onChange={(next) => { playSound("click"); setShowQuotes(next); }}
                  />
                  <SwitchRow
                    title="Year countdown badge"
                    desc="Display days remaining in the year in the page header"
                    checked={showDaysLeft}
                    onChange={(next) => { playSound("click"); setShowDaysLeft(next); }}
                  />
                </div>
              </div>

              {/* Profile flair */}
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Smile size={16} /> Profile flair
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
                  Avatars, pets, and titles you unlock in the Shop appear here and show next to your name.
                </p>
                {ownedAvatars.length === 0 && ownedTitles.length === 0 && ownedPets.length === 0 ? (
                  <div style={{ fontSize: 13, color: "var(--muted)" }}>
                    Nothing unlocked yet — grab avatars, pets, and titles in the{" "}
                    <Link href="/shop" style={{ color: "var(--accent)", fontWeight: 700 }}>XP Shop</Link>.
                  </div>
                ) : (
                  <div className="grid" style={{ gap: 16 }}>
                    {ownedPets.length > 0 && (
                      <div>
                        <div className="label" style={{ marginBottom: 8 }}>Pet (sits on your pages)</div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button type="button" className="btn" style={pet ? {} : { borderColor: "var(--accent)", borderWidth: 2 }} onClick={() => pickFlair("pet", "")}>None</button>
                          {ownedPets.map((p: any) => (
                            <button key={p.key} type="button" className="btn" style={{ fontSize: 17, ...(pet === p.key ? { borderColor: "var(--accent)", borderWidth: 2 } : {}) }} onClick={() => pickFlair("pet", p.key)}>{p.icon}</button>
                          ))}
                        </div>
                      </div>
                    )}
                    {ownedAvatars.length > 0 && (
                      <div>
                        <div className="label" style={{ marginBottom: 8 }}>Avatar</div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button type="button" className="btn" style={avatar ? {} : { borderColor: "var(--accent)", borderWidth: 2 }} onClick={() => pickFlair("avatar", "")}>None</button>
                          {ownedAvatars.map((a: any) => (
                            <button key={a.key} type="button" className="btn" style={{ fontSize: 17, ...(avatar === a.key ? { borderColor: "var(--accent)", borderWidth: 2 } : {}) }} onClick={() => pickFlair("avatar", a.key)}>{a.icon}</button>
                          ))}
                        </div>
                        {me?.user?.pfp && avatar && (
                          <div style={{ fontSize: 11.5, color: "var(--muted)", marginTop: 6 }}>
                            Custom profile photo takes priority in the navbar — remove it in Account &amp; Data to display this avatar.
                          </div>
                        )}
                      </div>
                    )}
                    {ownedTitles.length > 0 && (
                      <div>
                        <div className="label" style={{ marginBottom: 8 }}>Title</div>
                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <button type="button" className="btn" style={title ? {} : { borderColor: "var(--accent)", borderWidth: 2 }} onClick={() => pickFlair("title", "")}>None</button>
                          {ownedTitles.map((t: any) => (
                            <button key={t.key} type="button" className="btn" style={{ fontWeight: 700, ...(title === t.key ? { borderColor: "var(--accent)", borderWidth: 2 } : {}) }} onClick={() => pickFlair("title", t.key)}>{t.icon} {t.name.replace("Title: ", "")}</button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Theme gallery full width */}
            <div className="card">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
                <div>
                  <h2 style={{ fontSize: 15, marginBottom: 4 }}>Theme</h2>
                  <p style={{ fontSize: 13, color: "var(--muted)" }}>
                    Pick a surface palette — from crisp daylight to frosted glass and OLED darks.
                  </p>
                </div>
                <div className="preset-row" style={{ marginBottom: 0 }}>
                  {([
                    { id: "all", label: `All (${THEMES.length})` },
                    { id: "dark", label: "Dark" },
                    { id: "light", label: "Light" },
                    { id: "unlocked", label: "Unlocked" },
                  ] as const).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      className={`chip ${themeFilter === f.id ? "on" : ""}`}
                      onClick={() => { playSound("click"); setThemeFilter(f.id); }}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="theme-grid">
                {THEMES.filter((t: any) => {
                  if (themeFilter === "dark" || themeFilter === "light") return t.tone === themeFilter;
                  if (themeFilter === "unlocked") return !t.shop || ownedThemes.has(t.id);
                  return true;
                }).map((t: any) => {
                  const active = theme === t.id;
                  const locked = Boolean(t.shop && !ownedThemes.has(t.id));
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => pickTheme(t)}
                      className={`theme-card ${active ? "active" : ""}`}
                    >
                      <div className="theme-swatch" style={{ background: t.swatch }}>
                        {active && <span className="theme-check-pill"><Check size={15} strokeWidth={3} /></span>}
                      </div>
                      <div className="theme-label">
                        {locked ? <><Lock size={12} /> <span>{t.name} · {t.shop} XP</span></> : t.name}
                      </div>
                    </button>
                  );
                })}
              </div>
              {theme === "focusify" && (
                <div style={{ marginTop: 18, paddingTop: 16, borderTop: "1px solid var(--border)" }}>
                  <div style={{ marginBottom: 10 }}>
                    <h3 style={{ fontSize: 14, marginBottom: 3 }}>Glass Backdrop</h3>
                    <p style={{ fontSize: 12.5, color: "var(--muted)" }}>
                      Full-screen atmospheric scene behind the frosted glass UI.
                    </p>
                  </div>
                  <div className="theme-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(170px, 1fr))" }}>
                    {FOCUSIFY_BGS.map((bg) => {
                      const active = focusifyBg === bg.id;
                      return (
                        <button
                          key={bg.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => { playSound("click"); setFocusifyBg(bg.id); }}
                          className={`theme-card ${active ? "active" : ""}`}
                        >
                          <div className="theme-swatch" style={{ height: "auto", aspectRatio: "16 / 9", position: "relative", overflow: "hidden", background: "#0b0b10" }}>
                            <img src={bg.src} alt={bg.name} width={320} height={180} style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />
                            {active && <span className="theme-check-pill" style={{ position: "absolute" }}><Check size={15} strokeWidth={3} /></span>}
                          </div>
                          <div className="theme-label">{bg.name}</div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* FOCUS & STUDY TAB */}
        <div
          ref={(el) => { panelRefs.current.study = el; }}
          id="panel-study"
          role="tabpanel"
          aria-labelledby="tab-study"
          tabIndex={tab === "study" ? 0 : undefined}
          hidden={tab !== "study"}
          className="settings-panel"
        >
          <div className="settings-panel-inner">
            <div className="grid grid-2" style={{ alignItems: "start" }}>
              {/* Pomodoro */}
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Timer size={16} /> Pomodoro defaults
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
                  Choose a focus cadence preset or fine-tune session intervals.
                </p>
                {loading && !s ? (
                  <Spinner />
                ) : (
                  <>
                    <div className="label" style={{ marginBottom: 6 }}>Quick presets</div>
                    <div className="preset-row">
                      {POMO_PRESETS.map((p) => {
                        const matched = work === p.work && short === p.short && long === p.long && rounds === p.rounds;
                        return (
                          <button
                            key={p.label}
                            type="button"
                            className={`chip ${matched ? "on" : ""}`}
                            onClick={() => {
                              playSound("click");
                              setWork(p.work);
                              setShort(p.short);
                              setLong(p.long);
                              setRounds(p.rounds);
                            }}
                          >
                            {p.label}
                          </button>
                        );
                      })}
                    </div>

                    <div className="grid grid-2">
                      <div className="field">
                        <label className="label">Focus length (min)</label>
                        <input className="input" type="number" min={5} max={180} value={work} onChange={(e) => setWork(e.target.value)} />
                      </div>
                      <div className="field">
                        <label className="label">Rounds before long break</label>
                        <input className="input" type="number" min={1} max={12} value={rounds} onChange={(e) => setRounds(e.target.value)} />
                      </div>
                      <div className="field">
                        <label className="label">Short break (min)</label>
                        <input className="input" type="number" min={1} max={60} value={short} onChange={(e) => setShort(e.target.value)} />
                      </div>
                      <div className="field">
                        <label className="label">Long break (min)</label>
                        <input className="input" type="number" min={5} max={120} value={long} onChange={(e) => setLong(e.target.value)} />
                      </div>
                    </div>

                    <div style={{ marginBottom: 14 }}>
                      <SwitchRow
                        title="Auto-start next phase"
                        desc="Automatically begin the break or next focus session when one finishes"
                        checked={autoNext}
                        onChange={(next) => { playSound("click"); setAutoNext(next); }}
                      />
                    </div>
                    <button type="button" className="btn btn-primary" onClick={savePomo} disabled={busy}>
                      <Save size={15} /> {busy ? "Saving…" : "Save timer defaults"}
                    </button>
                  </>
                )}
              </div>

              {/* Goals, Calendar & Sound */}
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Volume2 size={16} /> Goals, Calendar &amp; Sound
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14 }}>
                  Set your daily study target, week start preference, and sound effects.
                </p>

                <div className="field">
                  <label className="label">Daily focus target (min)</label>
                  <div className="preset-row" style={{ marginBottom: 8 }}>
                    {GOAL_PRESETS.map((m) => (
                      <button
                        key={m}
                        type="button"
                        className={`chip ${Number(dailyTarget) === m ? "on" : ""}`}
                        onClick={() => { playSound("click"); setDailyTarget(String(m)); }}
                      >
                        {m}m
                      </button>
                    ))}
                  </div>
                  <input
                    className="input"
                    type="number"
                    min={15}
                    max={720}
                    value={dailyTarget}
                    onChange={(e) => setDailyTarget(e.target.value)}
                    style={{ maxWidth: 180 }}
                  />
                </div>

                <div className="field">
                  <label className="label">Week starts on</label>
                  <div className="seg-group" role="group" aria-label="First day of week">
                    <button
                      type="button"
                      className={`seg-btn ${weekStart === 1 ? "active" : ""}`}
                      onClick={() => { playSound("click"); setWeekStart(1); }}
                    >
                      Monday
                    </button>
                    <button
                      type="button"
                      className={`seg-btn ${weekStart === 0 ? "active" : ""}`}
                      onClick={() => { playSound("click"); setWeekStart(0); }}
                    >
                      Sunday
                    </button>
                  </div>
                </div>

                <button type="button" className="btn btn-primary" onClick={saveStudyPrefs} disabled={studyBusy}>
                  <Save size={15} /> {studyBusy ? "Saving…" : "Save study preferences"}
                </button>

                <hr className="divider" />

                <div className="ff-switch-list">
                  <SwitchRow
                    title="Sound effects"
                    desc="Play chimes on timer completion, button clicks, and streaks"
                    checked={soundOn}
                    onChange={toggleSound}
                  />
                  <SwitchRow
                    title="Zen mode while timer runs"
                    desc="Hide quote banner and floating pet while actively focusing"
                    checked={zenFocus}
                    onChange={(next) => { playSound("click"); setZenFocus(next); }}
                  />
                  <SwitchRow
                    title="Show live countdown in browser tab"
                    desc="Display remaining timer clock in the browser tab title"
                    checked={tabTimer}
                    onChange={(next) => { playSound("click"); setTabTimer(next); }}
                  />
                </div>
                <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 10 }}>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={!soundOn}
                    onClick={() => playSound("success")}
                  >
                    <Volume2 size={14} /> Test chime
                  </button>
                  {!soundOn && <span style={{ fontSize: 12, color: "var(--muted)" }}>Turn sound on to preview</span>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* REMINDERS TAB */}
        <div
          ref={(el) => { panelRefs.current.reminders = el; }}
          id="panel-reminders"
          role="tabpanel"
          aria-labelledby="tab-reminders"
          tabIndex={tab === "reminders" ? 0 : undefined}
          hidden={tab !== "reminders"}
          className="settings-panel"
        >
          <div className="settings-panel-inner">
            <div className="grid grid-2" style={{ alignItems: "stretch" }}>
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Bell size={16} /> Daily email recap
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px" }}>
                  Receive a daily progress recap or streak-risk warning via email.
                </p>
                <div className="field" style={{ marginBottom: 14 }}>
                  <label className="label">Daily email time (IST)</label>
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <select
                      className="input"
                      style={{ maxWidth: 190 }}
                      value={emailTime}
                      onChange={(e) => setEmailTime(e.target.value)}
                    >
                      {EMAIL_SLOTS.map((slot) => (
                        <option key={slot.val} value={slot.val}>{slot.label}</option>
                      ))}
                    </select>
                    <button type="button" className="btn btn-primary" disabled={emailBusy || (loading && !s)} onClick={saveEmailTime}>
                      <Save size={15} /> {emailBusy ? "Saving…" : "Save time"}
                    </button>
                  </div>
                </div>
              </div>

              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Bell size={16} /> Browser push notifications
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px" }}>
                  Get streak alerts on supported browsers and installed PWAs.
                </p>
                {pushStatus === "checking" ? (
                  <button type="button" className="btn" disabled>Checking…</button>
                ) : pushStatus === "unsupported" ? (
                  <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>This browser doesn&apos;t support web push — the daily email still has you covered.</p>
                ) : pushStatus === "denied" ? (
                  <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>Notifications are blocked for this site — allow them in your browser&apos;s site settings, then come back.</p>
                ) : pushStatus === "unconfigured" ? (
                  <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>Push isn&apos;t configured on the server yet (VAPID keys missing).</p>
                ) : (
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" className={pushStatus === "on" ? "btn" : "btn btn-primary"} disabled={pushBusy} onClick={pushStatus === "on" ? disablePush : enablePush}>
                      {pushBusy ? "…" : pushStatus === "on" ? "Turn off" : "Enable notifications"}
                    </button>
                    {pushStatus === "on" && <span className="badge" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><Bell size={12} /> On</span>}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* ACCOUNT & DATA TAB */}
        <div
          ref={(el) => { panelRefs.current.account = el; }}
          id="panel-account"
          role="tabpanel"
          aria-labelledby="tab-account"
          tabIndex={tab === "account" ? 0 : undefined}
          hidden={tab !== "account"}
          className="settings-panel"
        >
          <div className="settings-panel-inner">
            <div className="grid grid-2" style={{ alignItems: "start" }}>
              {/* Account */}
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 14, display: "flex", alignItems: "center", gap: 8 }}>
                  <User size={16} /> Account
                </h2>
                <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
                  <label
                    title="Change profile picture"
                    style={{ width: 64, height: 64, borderRadius: "50%", background: "var(--accent-grad)", display: "grid", placeItems: "center", color: "#fff", fontWeight: 800, fontSize: 18, boxShadow: "var(--glow)", cursor: acctBusy ? "wait" : "pointer", overflow: "hidden", flexShrink: 0 }}
                  >
                    {me?.user?.pfp ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={me.user.pfp} alt={`${me?.user?.name || "User"} profile picture`} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    ) : (
                      (me?.user?.name || "?").split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()
                    )}
                    <input type="file" accept="image/*" style={{ display: "none" }} onChange={onPickPfp} disabled={acctBusy} />
                  </label>
                  <div style={{ flex: 1, minWidth: 170 }}>
                    <div style={{ fontWeight: 700 }}>{me?.user?.name}</div>
                    <div style={{ fontSize: 13, color: "var(--muted)", display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
                      <span>{me?.user?.email} ·</span> <Lock size={12} /> <span>email can&apos;t be changed</span>
                    </div>
                  </div>
                  {me?.user?.pfp && (
                    <button type="button" className="btn" disabled={acctBusy} onClick={removePfp}>Remove picture</button>
                  )}
                </div>

                <div className="grid" style={{ gap: 12, marginTop: 16 }}>
                  <div className="grid grid-2">
                    <div className="field">
                      <label className="label">Display name</label>
                      <input className="input" value={nameVal} maxLength={60} onChange={(e) => setNameVal(e.target.value)} placeholder="Your name" />
                    </div>
                    <div className="field">
                      <label className="label">Public username <span style={{ color: "var(--muted)", fontWeight: 400 }}>(for /u/your-handle)</span></label>
                      <input
                        className="input"
                        value={usernameVal}
                        maxLength={30}
                        onChange={(e) => setUsernameVal(e.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ""))}
                        placeholder="e.g. shivansh_dev"
                      />
                    </div>
                  </div>
                  {usernameVal.length >= 3 && (
                    <p style={{ margin: 0, fontSize: 12, color: "var(--muted)" }}>
                      Your public profile: <Link href={`/u/${usernameVal}`} target="_blank" style={{ color: "var(--accent)" }}>shivanshdev.qzz.io/u/{usernameVal}</Link>
                    </p>
                  )}
                  <div className="grid grid-2">
                    <div className="field">
                      <label className="label">New password</label>
                      <input className="input" type="password" value={newPw} onChange={(e) => setNewPw(e.target.value)} placeholder="min 6 characters" autoComplete="new-password" />
                    </div>
                    <div className="field">
                      <label className="label">Confirm new password</label>
                      <input className="input" type="password" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} autoComplete="new-password" />
                    </div>
                  </div>
                  <div className="field">
                    <label className="label">Current password (only needed to change password)</label>
                    <input className="input" type="password" value={oldPw} onChange={(e) => setOldPw(e.target.value)} autoComplete="current-password" />
                  </div>
                </div>
                <div style={{ display: "flex", gap: 10, marginTop: 4, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-primary" disabled={acctBusy} onClick={saveAccount}>
                    <Save size={15} /> Save changes
                  </button>
                  <button type="button" className="btn" disabled={acctBusy} onClick={logout}>
                    <LogOut size={15} /> Sign out
                  </button>
                </div>
              </div>

              {/* Data export */}
              <div className="card">
                <h2 style={{ fontSize: 15, marginBottom: 6, display: "flex", alignItems: "center", gap: 8 }}>
                  <Database size={16} /> Your data
                </h2>
                <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14, lineHeight: 1.6 }}>
                  Everything is stored in your SQLite database. Export it any time — sessions as a spreadsheet-friendly CSV, or the full account (subjects, sessions, goals, timetables) as JSON.
                </p>
                <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                  <a className="btn" href="/api/export?format=csv"><FileSpreadsheet size={15} /> Sessions CSV</a>
                  <a className="btn" href="/api/export?format=json"><FileJson size={15} /> Full JSON export</a>
                </div>

                <hr className="divider" />
                <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 10 }}>
                  Reset visual preferences (theme, navigation layout, animations, density, and timer display switches) back to defaults.
                </div>
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    playSound("click");
                    resetUiPrefs();
                    toast("Interface defaults restored", "success");
                  }}
                >
                  Reset UI preferences
                </button>
              </div>
            </div>

            {/* Two-Factor Authentication (TOTP) */}
            <TwoFactorCard enabled={!!me?.user?.totpEnabled} onChange={() => { bustCache("/api/auth/me"); reloadMe(); }} />

            {/* DPDP Act 2023 & Rules 2025 Privacy Center */}
            <div id="dpdp" className="card" style={{ marginTop: 18 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
                <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                  <Shield size={16} /> DPDP Privacy, Consent &amp; Data Principal Rights
                </h2>
                <Link href="/privacy" target="_blank" style={{ fontSize: 12.5, color: "var(--accent)", fontWeight: 600 }}>
                  Standalone Notice v{dpdpData?.dpdpVersion || "2025.1"} →
                </Link>
              </div>
              <p style={{ fontSize: 13, color: "var(--muted)", marginBottom: 14, lineHeight: 1.6 }}>
                Manage your consents, designate a nominee, raise privacy grievances, or erase your account permanently under India&apos;s DPDP Act &amp; Rules 2025.
              </p>

              <div className="grid grid-2" style={{ gap: 16, alignItems: "start" }}>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <SwitchRow
                    title="Study reminder &amp; digest emails"
                    desc="Opt in or withdraw consent for daily streak &amp; weekly emails anytime."
                    checked={!(dpdpData?.consent?.emails_opt_out)}
                    disabled={dpdpBusy}
                    onChange={(on) => patchDpdp({ emails_opt_out: !on }, on ? "Email notifications enabled" : "Email consent withdrawn")}
                  />
                  <SwitchRow
                    title="Public profile handle visibility"
                    desc="Allow your /u/handle profile page to be viewed publicly."
                    checked={dpdpData?.consent?.public_profile !== false}
                    disabled={dpdpBusy}
                    onChange={(on) => patchDpdp({ public_profile: on }, on ? "Public profile visible" : "Public profile hidden")}
                  />
                  {(dpdpData?.consent?.push_subscriptions || 0) > 0 && (
                    <button type="button" className="btn btn-sm" disabled={dpdpBusy} onClick={() => patchDpdp({ withdraw_push: true }, "Push subscriptions withdrawn")}>
                      Withdraw all Web Push devices ({dpdpData.consent.push_subscriptions})
                    </button>
                  )}

                  <div style={{ marginTop: 6, paddingTop: 12, borderTop: "1px solid var(--border)" }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5, marginBottom: 8 }}>Right to Nominate (DPDP Sec. 14)</div>
                    <div className="grid grid-2" style={{ gap: 8 }}>
                      <input className="input" value={nomName} onChange={(e) => setNomName(e.target.value)} placeholder="Nominee full name" />
                      <input className="input" type="email" value={nomEmail} onChange={(e) => setNomEmail(e.target.value)} placeholder="Nominee email (optional)" />
                    </div>
                    <button type="button" className="btn btn-sm" style={{ marginTop: 8 }} disabled={dpdpBusy} onClick={() => patchDpdp({ nominee_name: nomName, nominee_email: nomEmail }, "Nominee updated")}>
                      <Save size={13} /> Save Nominee
                    </button>
                  </div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>Grievance Redressal (DPDP Sec. 13)</div>
                  <select className="select" value={grvCat} onChange={(e) => setGrvCat(e.target.value)}>
                    <option value="general">General privacy question</option>
                    <option value="correction">Data correction / completion</option>
                    <option value="consent">Consent withdrawal issue</option>
                    <option value="erasure">Erasure request</option>
                    <option value="breach">Report suspected security/breach issue</option>
                  </select>
                  <input className="input" value={grvSubj} onChange={(e) => setGrvSubj(e.target.value)} placeholder="Brief subject" />
                  <textarea className="input" style={{ minHeight: 72, resize: "vertical" }} value={grvDetails} onChange={(e) => setGrvDetails(e.target.value)} placeholder="Describe your grievance or correction request..." />
                  <button type="button" className="btn btn-primary btn-sm" disabled={dpdpBusy || !grvSubj.trim() || !grvDetails.trim()} onClick={submitGrievance}>
                    Submit Grievance
                  </button>

                  {(dpdpData?.grievances || []).length > 0 && (
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 150, overflowY: "auto", marginTop: 4 }}>
                      {(dpdpData.grievances || []).map((g: any) => (
                        <div key={g.id} style={{ padding: "8px 10px", borderRadius: 8, background: "var(--surface-2)", border: "1px solid var(--border)", fontSize: 12 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 6 }}>
                            <strong>{g.reference_code} · {g.subject}</strong>
                            <span className="badge" style={{ fontSize: 10.5 }}>{g.status}</span>
                          </div>
                          {g.resolution_note ? <div style={{ color: "var(--muted)", marginTop: 3 }}>Reply: {g.resolution_note}</div> : null}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <hr className="divider" />
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                <div style={{ fontSize: 12.5, color: "var(--muted)" }}>
                  <strong style={{ color: "var(--danger)" }}>Right to Erasure (Sec. 12):</strong> Deactivate your account immediately. Archived for 45 days for recovery before automatic permanent purge (ask admin for immediate purge).
                </div>
                <button type="button" className="btn btn-danger btn-sm" onClick={() => { setEraseText(""); setEraseOpen(true); }}>
                  <Trash2 size={14} /> Erase Account &amp; Data
                </button>
              </div>
            </div>

            <Modal open={eraseOpen} onClose={() => setEraseOpen(false)} title="Delete your account?">
              <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
                Your account will be deactivated immediately and archived for 45 days so an admin can restore it if needed, then permanently erased automatically. Export a backup first if needed.
              </p>
              <div className="field">
                <label className="label">Type DELETE to confirm</label>
                <input className="input" value={eraseText} onChange={(e) => setEraseText(e.target.value)} placeholder="DELETE" />
              </div>
              <div className="modal-actions">
                <button type="button" className="btn" onClick={() => setEraseOpen(false)}>Cancel</button>
                <button type="button" className="btn btn-danger" disabled={dpdpBusy || eraseText.trim().toUpperCase() !== "DELETE"} onClick={eraseAccount}>
                  <Trash2 size={14} /> Confirm Permanent Erasure
                </button>
              </div>
            </Modal>
          </div>
        </div>
      </div>
    </div>
  );
}
