"use client";

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";

const GuestContext = createContext(false);
export const useIsGuest = () => useContext(GuestContext);
import dynamic from "next/dynamic";

// Overlays load lazily — not needed for first paint
const AchievementPopup = dynamic(() => import("./AchievementPopup"), { ssr: false });
const Pet = dynamic(() => import("./Pet"), { ssr: false });
import Link from "next/link";
import { Volume2, VolumeX, ShoppingBag } from "lucide-react";
import { playSound, isSoundEnabled, setSoundEnabled } from "@/lib/sounds";
const DevQuoteBar = dynamic(() => import("./DevQuoteBar"), { ssr: false });
import { usePathname } from "next/navigation";
import { usePrefs, useToast } from "./Providers";
import { useOfflineStatus, flushOutbox, loadOutbox } from "@/lib/offline";
import { useFetch, api, warmCachePaths, clearClientSession } from "@/lib/client";
import {
  LayoutDashboard, Timer, CalendarDays, BookOpen, TrendingUp, ShieldCheck, Wallet, WifiOff,
  ListChecks, Settings, GraduationCap, Menu, X, Route, Code2, Bell, RotateCcw,
  Trophy, Users, ChevronDown, Search, Sparkles, Volume2 as VolumeIcon, Compass, LayoutGrid,
} from "lucide-react";
import { useRouter } from "next/navigation";
import DailyGoalRing from "./DailyGoalRing";

const NAV = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard, primary: true },
  { href: "/timer", label: "Focus Timers", icon: Timer, primary: true },
  { href: "/timetable", label: "Timetable", icon: CalendarDays, primary: true },
  { href: "/room", label: "Study Room", icon: Users, primary: false },
  { href: "/subjects", label: "Subjects", icon: BookOpen, primary: true },
  { href: "/dsa", label: "DSA Journey", icon: Route, primary: true },
  { href: "/webdev", label: "Web Dev", icon: Code2, primary: true },
  { href: "/expenses", label: "Expenses", icon: Wallet, primary: true },
  { href: "/achievements", label: "Achievements", icon: Trophy, primary: false },
  { href: "/shop", label: "XP Shop", icon: ShoppingBag, primary: false },
  { href: "/progress", label: "Progress", icon: TrendingUp, primary: false },
  { href: "/sessions", label: "Sessions", icon: ListChecks, primary: false },
  { href: "/settings", label: "Settings", icon: Settings, primary: false },
];

const FOOTER_LINKS = [
  { href: "/blog", label: "Blog" },
  { href: "/about", label: "About" },
  { href: "/privacy", label: "Privacy" },
];

type Me = { id: number; name: string; email: string; role?: string; pfp?: string | null };

function OfflineBadge() {
  const { online, pending, authRequired } = useOfflineStatus();
  const { toast } = useToast();
  useEffect(() => {
    const tryFlush = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) return;
      if (!loadOutbox().length) return;
      const r = await flushOutbox();
      if (r.synced > 0) toast(`Synced ${r.synced} offline change${r.synced === 1 ? "" : "s"}`, "success");
    };
    const onVis = () => {
      if (document.visibilityState === "visible") void tryFlush();
    };
    void tryFlush();
    window.addEventListener("online", tryFlush);
    window.addEventListener("focus", tryFlush);
    document.addEventListener("visibilitychange", onVis);
    const t = setInterval(() => { if (loadOutbox().length) void tryFlush(); }, 20000);
    return () => {
      window.removeEventListener("online", tryFlush);
      window.removeEventListener("focus", tryFlush);
      document.removeEventListener("visibilitychange", onVis);
      clearInterval(t);
    };
  }, [toast]);
  if (authRequired && pending > 0) {
    return (
      <Link href="/login" className="badge" style={{ background: "#f59e0b22", color: "#fbbf24", textDecoration: "none", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 4 }}>
        Sign in to sync ({pending})
      </Link>
    );
  }
  if (!online) {
    return (
      <span className="badge" style={{ background: "#ef444422", color: "#f87171", whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 4 }}>
        <WifiOff size={11} /> {pending > 0 ? `Offline · ${pending} queued` : "Offline"}
      </span>
    );
  }
  if (pending > 0) {
    return (
      <button className="badge" style={{ background: "var(--accent-soft)", color: "var(--accent)", border: "none", cursor: "pointer", whiteSpace: "nowrap" }} onClick={async () => {
        const r = await flushOutbox();
        if (r.synced > 0) toast(`Synced ${r.synced} offline change${r.synced === 1 ? "" : "s"}`, "success");
        else if (r.authRequired) toast("Sign in again to sync queued changes", "error");
        else if (r.failed) toast("Still unreachable — changes stay queued safely", "info");
      }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><RotateCcw size={11} className="animate-spin" /> {pending} to sync</span>
      </button>
    );
  }
  return null;
}

function positionPopoverFallback(trigger: HTMLElement | null, pop: HTMLElement | null, align: "end" | "center" = "end") {
  if (!trigger || !pop) return;
  const tr = trigger.getBoundingClientRect();
  const pr = pop.getBoundingClientRect();
  const pad = 12;
  const spaceBelow = window.innerHeight - tr.bottom - pad;
  const top = spaceBelow >= pr.height || spaceBelow >= tr.top
    ? Math.min(tr.bottom + 8, window.innerHeight - pr.height - pad)
    : Math.max(pad, tr.top - pr.height - 8);
  const rawLeft = align === "center"
    ? tr.left + tr.width / 2 - pr.width / 2
    : tr.right - pr.width;
  const left = Math.max(pad, Math.min(rawLeft, window.innerWidth - pr.width - pad));
  pop.style.top = `${Math.round(top)}px`;
  pop.style.left = `${Math.round(left)}px`;
}

export default function AppShell({ user, children, staleSession = false }: { user: Me; children: React.ReactNode; staleSession?: boolean }) {
  useEffect(() => {
    if (!staleSession) return;
    fetch("/api/auth/logout", { method: "POST" }).catch(() => {}).finally(() => {
      clearClientSession();
      window.location.replace("/login?reauth=1");
    });
  }, [staleSession]);
  const router = useRouter();
  const rawPathname = usePathname();
  const pathname = rawPathname || "";
  const {
    navStyle, setNavStyle,
    navAutoHide,
    motion, setMotion,
    density, setDensity,
    showQuotes, setShowQuotes,
    showDaysLeft,
  } = usePrefs();
  const isFloating = navStyle === "floating" || navStyle === "dock";

  const { data: shopData } = useFetch(user.role === "guest" ? null : "/api/shop");
  const [open, setOpen] = useState(false);
  const [menuPopOpen, setMenuPopOpen] = useState(false);
  const [morePopOpen, setMorePopOpen] = useState(false);
  const [mdockMoreOpen, setMdockMoreOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIdx, setCmdIdx] = useState(0);
  const [navHidden, setNavHidden] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const { data: notifData, reload: reloadNotifs } = useFetch(user.role === "guest" ? null : "/api/notifications");
  const notifs: any[] = notifData?.notifications || [];
  const unreadNotifs: number = notifData?.unreadCount || 0;
  const [soundOn, setSoundOn] = useState(true);
  const [flair, setFlair] = useState<{ avatar: string; title: string }>({ avatar: "", title: "" });
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const moreBtnRef = useRef<HTMLButtonElement>(null);
  const morePopRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSoundOn(isSoundEnabled());
    const onSound = (e: Event) => setSoundOn(Boolean((e as CustomEvent).detail));
    window.addEventListener("ff:sound", onSound);
    return () => window.removeEventListener("ff:sound", onSound);
  }, []);

  // Offline app shell: register SW + lazily prewarm core pages and API caches once per online session
  useEffect(() => {
    if (typeof window === "undefined") return;
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      if (window.location.hostname.endsWith(".vercel.app") && window.location.hostname !== "shivanshdev.qzz.io") {
        navigator.serviceWorker.getRegistrations().then((regs) => { for (const r of regs) r.unregister(); });
      } else {
        navigator.serviceWorker.register("/sw.js").catch(() => {});
      }
    }
    if (user.role === "guest" || !navigator.onLine) return;
    try {
      if (sessionStorage.getItem("ff_prewarm_v10")) return;
    } catch {}
    const timer = setTimeout(() => {
      if (!navigator.onLine) return;
      if ((navigator as any).connection?.saveData) return;
      try { sessionStorage.setItem("ff_prewarm_v10", "1"); } catch {}
      try {
        navigator.serviceWorker?.ready?.then((reg) => {
          (reg.active || navigator.serviceWorker.controller)?.postMessage({ type: "PREWARM_APP" });
        }).catch(() => {});
      } catch {}
      void warmCachePaths([
        `/api/dashboard?offset=${-new Date().getTimezoneOffset()}`,
        "/api/subjects",
        "/api/timetables",
        "/api/sessions?limit=500",
        "/api/expenses",
        "/api/expenses/recurring",
        "/api/dsa",
        "/api/webdev",
        "/api/settings",
      ]);
    }, 3500);
    return () => clearTimeout(timer);
  }, [user.role]);
  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundEnabled(next);
    if (next) playSound("pop");
  };
  const [dateMeta, setDateMeta] = useState<{ label: string; daysLeft: number; year: number } | null>(null);
  useEffect(() => {
    const n = new Date();
    setDateMeta({
      label: n.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" }),
      daysLeft: Math.ceil((new Date(n.getFullYear() + 1, 0, 1).getTime() - n.getTime()) / 86400000),
      year: n.getFullYear(),
    });
  }, []);
  const ownedItem = (key: string) => (shopData?.items || []).some((i: any) => i.key === key && i.owned);
  const avatarItem = flair.avatar ? (shopData?.items || []).find((i: any) => i.key === flair.avatar && i.owned) : null;
  const titleItem = flair.title ? (shopData?.items || []).find((i: any) => i.key === flair.title && i.owned) : null;

  const closeFloatingPopovers = useCallback(() => {
    setMenuPopOpen(false);
    setMorePopOpen(false);
    setMdockMoreOpen(false);
    try { (listRef.current as any)?.hidePopover?.(); } catch {}
    try { (morePopRef.current as any)?.hidePopover?.(); } catch {}
  }, []);

  useEffect(() => {
    setOpen(false);
    setCmdOpen(false);
    setNavHidden(false);
    closeFloatingPopovers();
  }, [pathname, navStyle, closeFloatingPopovers]);

  // Global Quick Jump palette shortcut (Ctrl+K / Cmd+K)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdQuery("");
        setCmdIdx(0);
        setCmdOpen((v) => !v);
      } else if (e.key === "Escape" && cmdOpen) {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen]);

  // Optional auto-hide for floating/dock navbar when scrolling down
  useEffect(() => {
    if (!isFloating || !navAutoHide || typeof window === "undefined") {
      setNavHidden(false);
      return;
    }
    let lastY = window.scrollY;
    const onScroll = () => {
      const maxY = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
      const y = Math.max(0, Math.min(window.scrollY, maxY));
      if (y === lastY) return;
      if (y <= 40 || y < lastY - 4) setNavHidden(false);
      else if (y > lastY && y > 40) setNavHidden(true);
      lastY = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [isFloating, navAutoHide]);

  // Synchronize popover attribute and native toggle events between narrow menu and desktop "More"
  useEffect(() => {
    if (!isFloating || typeof window === "undefined") return;
    const mq = window.matchMedia("(max-width: 1023px)");
    const listEl = listRef.current;
    const moreEl = morePopRef.current;
    const sync = () => {
      if (!listEl || !moreEl) return;
      if (mq.matches) {
        listEl.setAttribute("popover", "auto");
        moreEl.removeAttribute("popover");
        setMorePopOpen(false);
      } else {
        listEl.removeAttribute("popover");
        moreEl.setAttribute("popover", "auto");
        setMenuPopOpen(false);
      }
    };
    const onListToggle = (e: Event) => {
      const openState = (e as any).newState === "open";
      setMenuPopOpen(openState);
      if (openState && !CSS.supports("position-area", "block-end")) positionPopoverFallback(menuBtnRef.current, listEl, "center");
    };
    const onMoreToggle = (e: Event) => {
      const openState = (e as any).newState === "open";
      setMorePopOpen(openState);
      if (openState && !CSS.supports("position-area", "block-end")) positionPopoverFallback(moreBtnRef.current, moreEl, "end");
    };
    sync();
    mq.addEventListener("change", sync);
    listEl?.addEventListener("toggle", onListToggle);
    moreEl?.addEventListener("toggle", onMoreToggle);
    return () => {
      mq.removeEventListener("change", sync);
      listEl?.removeEventListener("toggle", onListToggle);
      moreEl?.removeEventListener("toggle", onMoreToggle);
    };
  }, [isFloating]);

  useEffect(() => {
    try {
      if (ownedItem("bg_anim")) document.documentElement.setAttribute("data-bg-anim", "1");
      else document.documentElement.removeAttribute("data-bg-anim");
    } catch {}
  }, [shopData]);
  useEffect(() => {
    const syncFlair = () => {
      try {
        setFlair({ avatar: localStorage.getItem("ff_avatar") || "", title: localStorage.getItem("ff_title") || "" });
      } catch {}
    };
    syncFlair();
    window.addEventListener("ff:flair", syncFlair);
    return () => window.removeEventListener("ff:flair", syncFlair);
  }, [pathname]);

  const markAllRead = async () => {
    try {
      await api("/api/notifications", { method: "POST", body: JSON.stringify({ all: true }) });
      reloadNotifs();
    } catch {}
  };

  const supportsPopover = () => typeof HTMLElement !== "undefined" && Object.hasOwn(HTMLElement.prototype, "popover");
  const toggleFallback = (which: "list" | "more") => {
    if (supportsPopover()) return;
    if (which === "list") {
      setMenuPopOpen((v) => {
        const next = !v;
        if (next) requestAnimationFrame(() => positionPopoverFallback(menuBtnRef.current, listRef.current, "center"));
        return next;
      });
    } else {
      setMorePopOpen((v) => {
        const next = !v;
        if (next) requestAnimationFrame(() => positionPopoverFallback(moreBtnRef.current, morePopRef.current, "end"));
        return next;
      });
    }
  };

  const renderAvatar = (size: number) => (
    <div className={ownedItem("pfp_ring") ? "pfp-ring" : ""} style={{ flexShrink: 0, padding: size < 32 ? 2 : 2.5, borderRadius: "50%" }}>
      <div
        style={{
          width: size, height: size, borderRadius: "50%", background: "var(--accent-grad)", color: "#fff",
          display: "grid", placeItems: "center", fontWeight: 800, fontSize: size < 32 ? 11.5 : 13, boxShadow: "var(--glow)",
        }}
      >
        {user.pfp ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={user.pfp} alt={`${user.name || "User"} profile picture`} style={{ width: "100%", height: "100%", borderRadius: "50%", objectFit: "cover" }} />
        ) : avatarItem ? <span style={{ fontSize: size < 32 ? 14 : 17 }}>{avatarItem.icon}</span> : (user.name || "User").split(" ").map((w) => w[0]).slice(0, 2).join("").toUpperCase()}
      </div>
    </div>
  );

  const primaryNav = NAV.filter((n) => n.primary);
  const secondaryNav = NAV.filter((n) => !n.primary && n.href !== "/settings");
  const moreActive = secondaryNav.some((n) => pathname.startsWith(n.href)) || (user.role === "admin" && pathname.startsWith("/admin"));

  const mobileTabs = user.role === "guest"
    ? [
        { href: "/", label: "Home", icon: LayoutDashboard },
        { href: "/timer", label: "Timer", icon: Timer },
        { href: "/dsa-tracker", label: "DSA", icon: Route },
        { href: "/webdev-tracker", label: "WebDev", icon: Code2 },
      ]
    : [
        { href: "/dashboard", label: "Home", icon: LayoutDashboard },
        { href: "/timer", label: "Timer", icon: Timer },
        { href: "/dsa", label: "DSA", icon: Route },
        { href: "/subjects", label: "Subjects", icon: BookOpen },
      ];
  const mobileTabHrefs = new Set(mobileTabs.map((t) => t.href));
  const mobileMoreActive = !mobileTabHrefs.has(pathname) && (
    NAV.some((n) => !mobileTabHrefs.has(n.href) && pathname.startsWith(n.href)) ||
    (user.role === "admin" && pathname.startsWith("/admin"))
  );

  const cmdItems = [
    ...NAV.map((n) => ({
      id: `go:${n.href}`,
      label: n.label,
      hint: pathname.startsWith(n.href) ? "Current page" : "Page",
      Icon: n.icon,
      run: () => router.push(n.href),
    })),
    ...(user.role === "admin" ? [{ id: "go:/admin", label: "Admin Panel", hint: "Page", Icon: ShieldCheck, run: () => router.push("/admin") }] : []),
    { id: "set:study", label: "Settings — Focus & Study", hint: "Settings", Icon: Timer, run: () => router.push("/settings?tab=study") },
    { id: "set:reminders", label: "Settings — Reminders", hint: "Settings", Icon: Settings, run: () => router.push("/settings?tab=reminders") },
    { id: "set:account", label: "Settings — Account & Data", hint: "Settings", Icon: Settings, run: () => router.push("/settings?tab=account") },
    {
      id: "act:nav",
      label: `Switch navigation layout (next: ${navStyle === "floating" ? "Bottom Dock" : navStyle === "dock" ? "Sidebar" : "Top Bar"})`,
      hint: "Action",
      Icon: Compass,
      run: () => setNavStyle(navStyle === "floating" ? "dock" : navStyle === "dock" ? "sidebar" : "floating"),
    },
    {
      id: "act:motion",
      label: motion === "full" ? "Disable UI animations" : "Enable smooth UI animations",
      hint: "Action",
      Icon: Sparkles,
      run: () => setMotion(motion === "full" ? "reduced" : "full"),
    },
    {
      id: "act:density",
      label: density === "compact" ? "Switch to Comfortable density" : "Switch to Compact density",
      hint: "Action",
      Icon: Compass,
      run: () => setDensity(density === "compact" ? "comfortable" : "compact"),
    },
    {
      id: "act:quotes",
      label: showQuotes ? "Hide Daily Dev Quote bar" : "Show Daily Dev Quote bar",
      hint: "Action",
      Icon: Code2,
      run: () => setShowQuotes(!showQuotes),
    },
    {
      id: "act:sound",
      label: soundOn ? "Mute sound effects" : "Unmute sound effects",
      hint: "Action",
      Icon: VolumeIcon,
      run: toggleSound,
    },
  ].filter((it) => !cmdQuery.trim() || `${it.label} ${it.hint}`.toLowerCase().includes(cmdQuery.trim().toLowerCase()));

  const renderNavItem = (n: (typeof NAV)[number], cls: string, iconSize: number, onSelect?: () => void) => {
    const Icon = n.icon;
    const active = pathname.startsWith(n.href);
    return (
      <Link
        key={n.href}
        href={n.href}
        prefetch={user.role !== "guest"}
        className={`${cls} ${active ? "active" : ""}`}
        aria-current={active ? "page" : undefined}
        onClick={() => { playSound("click"); onSelect?.(); }}
      >
        <Icon size={iconSize} aria-hidden="true" />
        <span>{n.label}</span>
      </Link>
    );
  };

  return (
    <GuestContext.Provider value={user.role === "guest"}>
    <div className={`app-shell ${isFloating ? "app-shell-floating" : ""} ${navStyle === "dock" ? "app-shell-dock" : ""}`}>
      {navStyle === "sidebar" ? (
        <>
          {open && <div className="sidebar-overlay" onClick={() => setOpen(false)} />}
          <aside className={`sidebar ${open ? "open" : ""}`}>
            <div className="sbrand">
              <div className="logo">
                <GraduationCap size={19} />
              </div>
              <span>
                Focus<span className={ownedItem("anim_title") ? "glow-text brand-anim" : "glow-text"}>Flow</span>
              </span>
            </div>
            <button
              type="button"
              className="snav snav-search"
              onClick={() => { playSound("click"); setCmdQuery(""); setCmdIdx(0); setCmdOpen(true); setOpen(false); }}
            >
              <Search size={15} aria-hidden="true" />
              <span>Quick Jump</span>
              <kbd className="cmdk-kbd">Ctrl K</kbd>
            </button>
            <div className="ssection">Menu</div>
            {NAV.map((n) => renderNavItem(n, "snav", 17))}
            {user.role === "admin" && (
              <Link href="/admin" className={`snav ${pathname.startsWith("/admin") ? "active" : ""}`} aria-current={pathname.startsWith("/admin") ? "page" : undefined} onClick={() => playSound("click")}>
                <ShieldCheck size={17} aria-hidden="true" /> Admin Panel
              </Link>
            )}
            <div style={{ display: "flex", gap: 10, padding: "12px 14px 4px", fontSize: 11, color: "var(--muted)" }}>
              {FOOTER_LINKS.map((f, i) => (
                <React.Fragment key={f.href}>
                  {i > 0 && <span>•</span>}
                  <Link href={f.href} style={{ color: "inherit", textDecoration: "none" }}>{f.label}</Link>
                </React.Fragment>
              ))}
            </div>
            <div className="sspacer" />
            {user.role === "guest" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", background: "var(--surface-2)", borderRadius: 12, margin: "6px 10px 12px", border: "1px solid var(--border)" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text)" }}>Guest Mode</div>
                <div style={{ fontSize: 11, color: "var(--muted)", lineHeight: 1.4 }}>Sign in to save sessions and track your streak.</div>
                <div style={{ display: "flex", gap: 6, marginTop: 4 }}>
                  <Link href="/login" className="btn btn-sm btn-primary" style={{ flex: 1, padding: "5px 8px", fontSize: 11.5, textAlign: "center", textDecoration: "none" }}>Sign in</Link>
                  <Link href="/signup" className="btn btn-sm" style={{ flex: 1, padding: "5px 8px", fontSize: 11.5, textAlign: "center", textDecoration: "none" }}>Sign up</Link>
                </div>
              </div>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 8px 6px", borderTop: "1px solid color-mix(in srgb, var(--border) 60%, transparent)", marginTop: 6 }}>
                {renderAvatar(34)}
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.name}</div>
                  {titleItem && <div style={{ fontSize: 10.5, fontWeight: 800, color: "var(--accent)", letterSpacing: 0.3 }}>{titleItem.name.replace("Title: ", "")}</div>}
                  <div style={{ fontSize: 11.5, color: "var(--muted)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.email}</div>
                </div>
              </div>
            )}
          </aside>
        </>
      ) : (
        <header className={`fnav-wrap no-print ${navStyle === "dock" ? "fnav-wrap-dock" : ""} ${navHidden && !menuPopOpen && !morePopOpen ? "fnav-wrap-hidden" : ""}`}>
          <Link href={user.role === "guest" ? "/timer" : "/dashboard"} className="fnav-pill fnav-brand" onClick={() => playSound("click")}>
            <span className="fnav-logo"><GraduationCap size={17} aria-hidden="true" /></span>
            <span>Focus<span className={ownedItem("anim_title") ? "glow-text brand-anim" : "glow-text"}>Flow</span></span>
          </Link>

          <nav className="fnav-pill fnav-bar" aria-label="Primary">
            <button
              ref={menuBtnRef}
              type="button"
              className="fnav-menu-btn"
              aria-controls="fnav-list"
              aria-expanded={menuPopOpen}
              onClick={() => { playSound("click"); toggleFallback("list"); }}
              {...({ popovertarget: "fnav-list", popovertargetaction: "toggle" } as any)}
            >
              {menuPopOpen ? <X size={16} aria-hidden="true" /> : <Menu size={16} aria-hidden="true" />}
              <span>Menu</span>
            </button>

            <ul
              id="fnav-list"
              ref={listRef}
              className={`fnav-list fnav-pop ${menuPopOpen ? "fnav-pop-open" : ""}`}
            >
              {primaryNav.map((n) => (
                <li key={n.href}>{renderNavItem(n, "fnav-link", 15, closeFloatingPopovers)}</li>
              ))}
              <li className="fnav-more-item">
                <button
                  ref={moreBtnRef}
                  type="button"
                  className={`fnav-link fnav-more-btn ${moreActive ? "active" : ""}`}
                  aria-controls="fnav-more"
                  aria-expanded={morePopOpen}
                  onClick={() => { playSound("click"); toggleFallback("more"); }}
                  {...({ popovertarget: "fnav-more", popovertargetaction: "toggle" } as any)}
                >
                  <span>More</span>
                  {moreActive && <span className="fnav-more-dot" aria-hidden="true" />}
                  <ChevronDown size={14} aria-hidden="true" style={{ transform: morePopOpen ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }} />
                </button>
                <div
                  id="fnav-more"
                  ref={morePopRef}
                  className={`fnav-more-pop fnav-pop ${morePopOpen ? "fnav-pop-open" : ""}`}
                  {...({ popover: "auto" } as any)}
                >
                  {secondaryNav.map((n) => renderNavItem(n, "fnav-pop-link", 15, closeFloatingPopovers))}
                  {user.role === "admin" && (
                    <Link
                      href="/admin"
                      className={`fnav-pop-link ${pathname.startsWith("/admin") ? "active" : ""}`}
                      aria-current={pathname.startsWith("/admin") ? "page" : undefined}
                      onClick={() => { playSound("click"); closeFloatingPopovers(); }}
                    >
                      <ShieldCheck size={15} aria-hidden="true" />
                      <span>Admin Panel</span>
                    </Link>
                  )}
                  <div className="fnav-pop-foot">
                    {FOOTER_LINKS.map((f, i) => (
                      <React.Fragment key={f.href}>
                        {i > 0 && <span aria-hidden="true">·</span>}
                        <Link href={f.href} onClick={closeFloatingPopovers}>{f.label}</Link>
                      </React.Fragment>
                    ))}
                  </div>
                </div>
              </li>
            </ul>
          </nav>

          <div className="fnav-pill fnav-corner">
            <button
              type="button"
              className="fnav-settings-btn fnav-search-btn"
              aria-label="Quick Jump (Ctrl+K)"
              title="Quick Jump (Ctrl+K)"
              onClick={() => { playSound("click"); setCmdQuery(""); setCmdIdx(0); setCmdOpen(true); }}
            >
              <Search size={16} aria-hidden="true" />
            </button>
            <span className="fnav-sep" aria-hidden="true" />
            {user.role === "guest" ? (
              <Link href="/login" className="fnav-guest-btn" onClick={() => playSound("click")}>Sign in</Link>
            ) : (
              <div className="fnav-user" title={`${user.name}${titleItem ? ` · ${titleItem.name.replace("Title: ", "")}` : ""}`}>
                {renderAvatar(28)}
              </div>
            )}
            <span className="fnav-sep" aria-hidden="true" />
            <Link
              href="/settings"
              prefetch={user.role !== "guest"}
              className={`fnav-settings-btn ${pathname.startsWith("/settings") ? "active" : ""}`}
              aria-label="Settings"
              title="Settings"
              aria-current={pathname.startsWith("/settings") ? "page" : undefined}
              onClick={() => playSound("click")}
            >
              <Settings size={17} aria-hidden="true" />
            </Link>
          </div>
        </header>
      )}

      {navStyle === "dock" && (
        <>
          {mdockMoreOpen && (
            <div className="mdock-sheet-overlay no-print" onClick={() => setMdockMoreOpen(false)}>
              <div
                className="mdock-sheet"
                role="dialog"
                aria-modal="true"
                aria-label="More navigation"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mdock-sheet-head">
                  <span className="mdock-sheet-title">
                    <GraduationCap size={16} aria-hidden="true" />
                    Focus<span className="glow-text">Flow</span>
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <button
                      type="button"
                      className="iconbtn"
                      aria-label="Quick Jump"
                      title="Quick Jump"
                      onClick={() => {
                        playSound("click");
                        setMdockMoreOpen(false);
                        setCmdQuery("");
                        setCmdIdx(0);
                        setCmdOpen(true);
                      }}
                      style={{ width: 32, height: 32, borderRadius: 999 }}
                    >
                      <Search size={15} aria-hidden="true" />
                    </button>
                    <button type="button" className="iconbtn" aria-label="Close menu" onClick={() => setMdockMoreOpen(false)} style={{ width: 32, height: 32, borderRadius: 999 }}>
                      <X size={16} aria-hidden="true" />
                    </button>
                  </span>
                </div>
                <div className="mdock-sheet-grid">
                  {NAV.filter((n) => !mobileTabHrefs.has(n.href)).map((n) => {
                    const Icon = n.icon;
                    const active = pathname.startsWith(n.href);
                    return (
                      <Link
                        key={n.href}
                        href={n.href}
                        prefetch={user.role !== "guest"}
                        className={`mdock-sheet-item ${active ? "active" : ""}`}
                        aria-current={active ? "page" : undefined}
                        onClick={() => { playSound("click"); setMdockMoreOpen(false); }}
                      >
                        <Icon size={18} aria-hidden="true" />
                        <span>{n.label}</span>
                      </Link>
                    );
                  })}
                  {user.role === "admin" && (
                    <Link
                      href="/admin"
                      className={`mdock-sheet-item ${pathname.startsWith("/admin") ? "active" : ""}`}
                      aria-current={pathname.startsWith("/admin") ? "page" : undefined}
                      onClick={() => { playSound("click"); setMdockMoreOpen(false); }}
                    >
                      <ShieldCheck size={18} aria-hidden="true" />
                      <span>Admin</span>
                    </Link>
                  )}
                </div>
                <div className="mdock-sheet-foot">
                  {user.role === "guest" ? (
                    <Link href="/login" className="btn btn-sm btn-primary" onClick={() => setMdockMoreOpen(false)}>Sign in</Link>
                  ) : (
                    <span className="mdock-sheet-user">
                      {renderAvatar(26)}
                      <span>{user.name}</span>
                    </span>
                  )}
                  <div className="mdock-sheet-links">
                    {FOOTER_LINKS.map((f) => (
                      <Link key={f.href} href={f.href} onClick={() => setMdockMoreOpen(false)}>{f.label}</Link>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          <nav className={`mdock-wrap no-print ${navHidden && !mdockMoreOpen ? "mdock-hidden" : ""}`} aria-label="Mobile navigation">
            <div className="mdock">
              {mobileTabs.map((tab) => {
                const Icon = tab.icon;
                const active = tab.label === "Home"
                  ? pathname === tab.href
                  : pathname.startsWith(tab.href);
                return (
                  <Link
                    key={tab.label}
                    href={tab.href}
                    prefetch={user.role !== "guest"}
                    className={`mdock-item ${active ? "active" : ""}`}
                    aria-current={active ? "page" : undefined}
                    onClick={() => { playSound("click"); setMdockMoreOpen(false); }}
                  >
                    <span className="mdock-ico"><Icon size={19} aria-hidden="true" /></span>
                    <span className="mdock-lbl">{tab.label}</span>
                  </Link>
                );
              })}
              <button
                type="button"
                className={`mdock-item ${mdockMoreOpen || mobileMoreActive ? "active" : ""}`}
                aria-expanded={mdockMoreOpen}
                aria-label="More pages"
                onClick={() => { playSound("click"); setMdockMoreOpen((v) => !v); }}
              >
                <span className="mdock-ico">{mdockMoreOpen ? <X size={19} aria-hidden="true" /> : <LayoutGrid size={19} aria-hidden="true" />}</span>
                <span className="mdock-lbl">More</span>
              </button>
            </div>
          </nav>
        </>
      )}

      <div className="main">
        <div className="topbar no-print">
          {navStyle === "sidebar" && (
            <button className="iconbtn hamb" onClick={() => { playSound("click"); setOpen((o) => !o); }} aria-label="Menu">
              {open ? <X size={18} /> : <Menu size={18} />}
            </button>
          )}
          <div style={{ flex: 1, minWidth: 0 }}>
            <h1>{NAV.find((n) => pathname.startsWith(n.href))?.label ?? (pathname.startsWith("/admin") ? "Admin Panel" : "FocusFlow")}</h1>
            <div className="sub">
              <span>{dateMeta ? dateMeta.label : "\u00a0"}</span>
              {showDaysLeft && dateMeta && (
                <span className="badge" style={{ fontSize: 11, padding: "1px 8px", background: "var(--accent-soft)", color: "var(--accent)", whiteSpace: "nowrap", flexShrink: 0 }}>
                  {dateMeta.daysLeft} {dateMeta.daysLeft === 1 ? "day" : "days"} left in {dateMeta.year}
                </span>
              )}
            </div>
          </div>
          <DailyGoalRing isGuest={user.role === "guest"} />
          {user.role !== "guest" && (
            <button
              className="iconbtn"
              onClick={() => { playSound("click"); setNotifOpen((v) => !v); }}
              title="Notifications"
              aria-label="Notifications"
              style={{ width: 34, height: 34, flexShrink: 0, position: "relative" }}
            >
              <Bell size={16} />
              {unreadNotifs > 0 && (
                <span style={{ position: "absolute", top: 5, right: 5, width: 7, height: 7, borderRadius: "50%", background: "var(--accent)" }} />
              )}
            </button>
          )}
          <button className="iconbtn" onClick={toggleSound} title={soundOn ? "Sound on" : "Sound off"} style={{ width: 34, height: 34, flexShrink: 0 }}>
            {soundOn ? <Volume2 size={16} /> : <VolumeX size={16} />}
          </button>
          <OfflineBadge />
        </div>
        {showQuotes && <DevQuoteBar />}
        <div key={pathname} className="page-enter">{children}</div>
        {user.role !== "guest" && <AchievementPopup />}
        {user.role !== "guest" && <Pet />}
      </div>

      {notifOpen && (
        <div className="modal-overlay" onClick={() => setNotifOpen(false)}>
          <div className="modal" role="dialog" aria-modal="true" aria-label="Notifications" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 460 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
              <h2 style={{ fontSize: 16, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
                <Bell size={16} style={{ color: "var(--accent)" }} /> Notifications
              </h2>
              {unreadNotifs > 0 && (
                <button className="btn btn-sm" onClick={markAllRead}>Mark all read</button>
              )}
            </div>
            {notifs.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: 13.5, margin: "8px 0" }}>No notifications yet.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 360, overflowY: "auto" }}>
                {notifs.map((n) => (
                  <div key={n.id} style={{ padding: "10px 12px", borderRadius: 10, background: n.is_read ? "var(--surface)" : "var(--accent-soft)", border: "1px solid var(--border)" }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                      <b style={{ fontSize: 13.5 }}>{n.title}</b>
                      <span className="badge" style={{ fontSize: 10 }}>{n.category}</span>
                    </div>
                    <p style={{ fontSize: 12.5, color: "var(--muted)", margin: "4px 0 0", lineHeight: 1.45 }}>{n.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {cmdOpen && (
        <div className="modal-overlay cmdk-overlay" onClick={() => setCmdOpen(false)}>
          <div className="modal cmdk-modal" role="dialog" aria-modal="true" aria-label="Quick jump navigation" onClick={(e) => e.stopPropagation()}>
            <div className="cmdk-input-wrap">
              <Search size={16} aria-hidden="true" style={{ color: "var(--muted)", flexShrink: 0 }} />
              <input
                autoFocus
                className="cmdk-input"
                value={cmdQuery}
                placeholder="Jump to a page, settings tab, or toggle..."
                onChange={(e) => { setCmdQuery(e.target.value); setCmdIdx(0); }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setCmdIdx((i) => Math.min(i + 1, Math.max(0, cmdItems.length - 1))); }
                  else if (e.key === "ArrowUp") { e.preventDefault(); setCmdIdx((i) => Math.max(i - 1, 0)); }
                  else if (e.key === "Enter" && cmdItems[cmdIdx]) {
                    e.preventDefault();
                    playSound("click");
                    cmdItems[cmdIdx].run();
                    setCmdOpen(false);
                  }
                }}
              />
              <kbd className="cmdk-kbd">Esc</kbd>
            </div>
            <div className="cmdk-list">
              {cmdItems.length === 0 ? (
                <div className="cmdk-empty">No matching pages or actions</div>
              ) : cmdItems.map((it, idx) => {
                const Icon = it.Icon;
                return (
                  <button
                    key={it.id}
                    type="button"
                    className={`cmdk-item ${idx === cmdIdx ? "active" : ""}`}
                    onMouseEnter={() => setCmdIdx(idx)}
                    onClick={() => { playSound("click"); it.run(); setCmdOpen(false); }}
                  >
                    <Icon size={15} aria-hidden="true" />
                    <span className="cmdk-item-label">{it.label}</span>
                    <span className="cmdk-item-hint">{it.hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
    </GuestContext.Provider>
  );
}
