"use client";

import React, { useMemo, useState } from "react";
import {
  Users, Eye, Pencil, Trash2, ShieldCheck, Clock, Activity, UserCheck,
  KeyRound, Search, BookOpen, Target, ListChecks, Mail, BellOff, Bell, Send,
  RotateCcw, ScrollText, Archive, RefreshCw,
} from "lucide-react";
import { useFetch, api } from "@/lib/client";
import { fmtMinutes, timeAgo, prettyDate, prettyDT } from "@/lib/utils";
import { Modal, EmptyState, Spinner, Stat, CardSkeleton, Dot, FieldError } from "@/components/ui";
import { useToast, THEMES, FOCUSIFY_BGS } from "@/components/Providers";
import { playSound } from "@/lib/sounds";
import { bustCache } from "@/lib/client";


export default function AdminPage() {
  const { toast } = useToast();
  const { data, loading, error, setData, reload: reloadUsers } = useFetch("/api/admin/users");
  const { data: notifData, reload: reloadNotifs } = useFetch("/api/admin/notifications");
  const { data: grievData, reload: reloadGriev } = useFetch("/api/admin/grievances");
  const { data: flagsData, reload: reloadFlags } = useFetch("/api/admin/settings");
  const { data: errData, reload: reloadErrors } = useFetch("/api/admin/errors");
  const { data: healthData, reload: reloadHealth } = useFetch("/api/health");
  const { data: deletedData, reload: reloadDeleted } = useFetch("/api/admin/deleted-users");
  const [logCat, setLogCat] = useState("all");
  const [logQ, setLogQ] = useState("");
  const logsUrl = `/api/admin/logs?category=${encodeURIComponent(logCat)}${logQ.trim() ? `&q=${encodeURIComponent(logQ.trim())}` : ""}`;
  const { data: logsData, reload: reloadLogs } = useFetch(logsUrl);
  const sentNotifs: any[] = notifData?.notifications || [];
  const grievances: any[] = grievData?.grievances || [];
  const errorLogs: any[] = errData?.errors || [];
  const deletedUsers: any[] = deletedData?.deletedUsers || [];
  const auditLogs: any[] = logsData?.logs || [];
  const logCounts: Record<string, number> = logsData?.counts || {};

  const restoreUser = async (d: any) => {
    try {
      const res = await api(`/api/admin/deleted-users/${d.id}`, { method: "POST" });
      toast(`Restored ${res.name || d.name} (${res.restoredRows} record(s))${res.usernameCleared ? " — username cleared due to conflict" : ""}`, "success");
      reloadDeleted();
      reloadUsers();
      reloadLogs();
    } catch (e: any) {
      toast(e.message || "Restore failed", "error");
    }
  };

  const purgeUser = async (d: any) => {
    if (!window.confirm(`Permanently erase ${d.name} (${d.email}) from the archive? This cannot be undone.`)) return;
    try {
      await api(`/api/admin/deleted-users/${d.id}`, { method: "DELETE" });
      toast(`${d.email} permanently purged`, "success");
      reloadDeleted();
      reloadLogs();
    } catch (e: any) {
      toast(e.message || "Purge failed", "error");
    }
  };

  const clearAuditLogs = async () => {
    if (!window.confirm("Clear all stored audit logs?")) return;
    try {
      await api("/api/admin/logs", { method: "DELETE" });
      toast("Audit logs cleared", "success");
      reloadLogs();
    } catch (e: any) {
      toast(e.message || "Failed to clear logs", "error");
    }
  };

  const toggleFlag = async (feature: string, nextVal: boolean) => {
    try {
      await api("/api/admin/settings", { method: "POST", body: JSON.stringify({ feature, value: nextVal }) });
      toast(`${feature} ${nextVal ? "enabled" : "disabled"}`, "success");
      reloadFlags();
      reloadLogs();
    } catch (e: any) {
      toast(e.message || "Failed to update flag", "error");
    }
  };

  const setDefaultAppearance = async (patch: { defaultTheme?: string; defaultFocusifyBg?: string }) => {
    try {
      await api("/api/admin/settings", { method: "POST", body: JSON.stringify(patch) });
      toast("Default app theme updated for new visitors (users can still override in Settings)", "success");
      reloadFlags();
      reloadLogs();
    } catch (e: any) {
      toast(e.message || "Failed to update default theme", "error");
    }
  };

  const clearErrors = async (id?: number) => {
    try {
      await api(id ? `/api/admin/errors?id=${id}` : "/api/admin/errors", { method: "DELETE" });
      toast(id ? "Error dismissed" : "Error log cleared", "success");
      reloadErrors();
      reloadLogs();
    } catch (e: any) {
      toast(e.message || "Failed to clear errors", "error");
    }
  };
  const [nTitle, setNTitle] = useState("");
  const [nBody, setNBody] = useState("");
  const [nCat, setNCat] = useState("announcement");
  const [nTarget, setNTarget] = useState("");
  const [nWebPush, setNWebPush] = useState(true);
  const [nBusy, setNBusy] = useState(false);


  const users = useMemo(() => data?.users || [], [data]);
  const [q, setQ] = useState("");

  const [viewUser, setViewUser] = useState<any | null>(null);
  const [viewData, setViewData] = useState<any | null>(null);
  const [viewLoading, setViewLoading] = useState(false);

  const [editUser, setEditUser] = useState<any | null>(null);
  const [eName, setEName] = useState("");
  const [eEmail, setEEmail] = useState("");
  const [eRole, setERole] = useState("user");
  const [ePass, setEPass] = useState("");
  const [eOptOut, setEOptOut] = useState(false);
  const [eErr, setEErr] = useState<string | null>(null);

  const [mailUser, setMailUser] = useState<any | null>(null);
  const [mTpl, setMTpl] = useState("streak");
  const [mSubject, setMSubject] = useState("");
  const [mBody, setMBody] = useState("");
  const [mPreview, setMPreview] = useState<any | null>(null);
  const [mBusy, setMBusy] = useState(false);
  const [mErr, setMErr] = useState<string | null>(null);

  const TEMPLATES = [
    { id: "streak", label: "Streak warning (live streak data)" },
    { id: "progress", label: "Progress recap (today's minutes + streak)" },
    { id: "welcome", label: "Welcome" },
    { id: "feedback", label: "Feedback request" },
    { id: "comeback", label: "Come back (inactive user)" },
    { id: "custom", label: "Custom (write your own)" },
  ];

  const openMail = (u: any) => {
    setMailUser(u); setMTpl("streak"); setMSubject(""); setMBody("");
    setMPreview(null); setMErr(null);
  };

  const previewMail = async () => {
    setMBusy(true); setMErr(null); setMPreview(null);
    try {
      const qs = new URLSearchParams({ template: mTpl });
      if (mTpl === "custom") { qs.set("subject", mSubject); qs.set("body", mBody); }
      setMPreview(await api(`/api/admin/users/${mailUser.id}/email?${qs}`));
    } catch (e: any) { setMErr(e.message); }
    setMBusy(false);
  };

  const sendMail = async () => {
    setMBusy(true); setMErr(null);
    try {
      const payload = mTpl === "custom" ? { template: mTpl, subject: mSubject, body: mBody } : { template: mTpl };
      const res = await api(`/api/admin/users/${mailUser.id}/email`, { method: "POST", body: JSON.stringify(payload) });
      playSound("success");
      toast(`Sent to ${res.to}: "${res.subject}"`, "success");
      setMailUser(null);
    } catch (e: any) { setMErr(e.message); playSound("error"); }
    setMBusy(false);
  };
  const [confirmDel, setConfirmDel] = useState<any | null>(null);
  const [busy, setBusy] = useState(false);

  const openView = async (u: any) => {
    setViewUser(u);
    setViewData(null);
    setViewLoading(true);
    try {
      setViewData(await api(`/api/admin/users/${u.id}`));
    } catch (e: any) {
      toast(e.message, "error");
      setViewUser(null);
    }
    setViewLoading(false);
  };

  const openEdit = (u: any) => {
    setEName(u.name);
    setEEmail(u.email || "");
    setERole(u.role);
    setEPass("");
    setEOptOut(!!u.emails_opt_out);
    setEErr(null);
    setEditUser(u);
  };

  const saveEdit = async () => {
    setBusy(true);
    setEErr(null);
    const prev = users;
    const optimistic = users.map((x: any) => (x.id === editUser.id ? { ...x, name: eName || x.name, email: eEmail || x.email, role: eRole, emails_opt_out: eOptOut ? 1 : 0 } : x));
    setData({ users: optimistic } as any);
    try {
      const { user } = await api(`/api/admin/users/${editUser.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: eName, email: eEmail || undefined, role: eRole, password: ePass || undefined, emailsOptOut: eOptOut }),
      });
      setData({ users: prev.map((x: any) => (x.id === editUser.id ? { ...x, ...user } : x)) } as any);
      toast("User updated", "success");
      setEditUser(null);
    } catch (e: any) {
      setData({ users: prev } as any);
      setEErr(e.message);
    }
    setBusy(false);
  };

  const remove = async () => {
    const u = confirmDel;
    setConfirmDel(null);
    const prev = users;
    setData({ users: users.filter((x: any) => x.id !== u.id) } as any);
    try {
      await api(`/api/admin/users/${u.id}`, { method: "DELETE" });
      toast(`${u.name} moved to Deleted Accounts (45-day recovery)`, "success");
      reloadDeleted();
      reloadLogs();
    } catch (e: any) {
      setData({ users: prev } as any);
      toast(e.message, "error");
    }
  };

  const pushCustomNotification = async () => {
    setNBusy(true);
    try {
      const res = await api("/api/admin/notifications", {
        method: "POST",
        body: JSON.stringify({
          title: nTitle,
          body: nBody,
          category: nCat,
          target_user_id: nTarget ? Number(nTarget) : null,
          sendWebPush: nWebPush,
        }),
      });
      playSound("success");
      toast(`Notification pushed (${res.webPushSent || 0} web push delivered)`, "success");
      setNTitle("");
      setNBody("");
      reloadNotifs();
    } catch (e: any) {
      toast(e.message || "Failed to send notification", "error");
    } finally {
      setNBusy(false);
    }
  };

  const deleteNotification = async (id: number) => {
    try {
      await api(`/api/admin/notifications?id=${id}`, { method: "DELETE" });
      toast("Notification removed", "success");
      reloadNotifs();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const updateGrievance = async (id: number, status: string, resolution_note: string) => {
    try {
      await api("/api/admin/grievances", {
        method: "PATCH",
        body: JSON.stringify({ id, status, resolution_note }),
      });
      toast(`Grievance updated to ${status}`, "success");
      reloadGriev();
    } catch (e: any) {
      toast(e.message || "Update failed", "error");
    }
  };

  if (error) {
    return (
      <div className="card">
        <EmptyState icon={<ShieldCheck size={26} />} title="Admins only" hint="Your account doesn't have permission to view the admin panel." />
      </div>
    );
  }

  if (loading && !data) {
    return (
      <div className="grid">
        <div className="grid grid-4"><CardSkeleton height={46} /><CardSkeleton height={46} /><CardSkeleton height={46} /><CardSkeleton height={46} /></div>
        <CardSkeleton height={300} />
      </div>
    );
  }

  const filtered = users.filter((u: any) =>
    `${u.name} ${u.email}`.toLowerCase().includes(q.toLowerCase())
  );
  const totalSec = users.reduce((a: number, u: any) => a + (u.total_sec || 0), 0);
  const activeToday = users.filter((u: any) => u.last_active_at && Date.now() - new Date(u.last_active_at).getTime() < 86400000).length;
  const totalSessions = users.reduce((a: number, u: any) => a + (u.session_count || 0), 0);

  return (
    <div className="grid" style={{ gap: 20 }}>
      <div className="grid grid-4">
        <Stat icon={<Users size={22} />} label="Total users" value={String(users.length)} accent="#0075de" />
        <Stat icon={<UserCheck size={22} />} label="Active today" value={String(activeToday)} accent="#10b981" />
        <Stat icon={<ListChecks size={22} />} label="Total sessions" value={String(totalSessions)} accent="#dd5b00" />
        <Stat icon={<Activity size={22} />} label="Study time (all users)" value={fmtMinutes(Math.round(totalSec / 60))} accent="#ff64c8" />
      </div>

      <div className="grid grid-2" style={{ gap: 16 }}>
        <div className="card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Feature Flags</h2>
            <span className="badge" style={{ fontSize: 11, background: healthData?.status === "ok" ? "#10b98122" : "#f59e0b22", color: healthData?.status === "ok" ? "#10b981" : "#f59e0b", cursor: "pointer" }} onClick={() => { reloadHealth(); }}>
              Health: {healthData?.status || "…"} · {healthData?.latencyMs ?? "—"}ms
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {[
              ["smartPlan", "Smart Plan"],
              ["habits", "Habits"],
              ["planner", "Planner"],
              ["twoFactor", "2FA Login"],
              ["studyRooms", "Study Rooms"],
              ["expenses", "Expenses"],
              ["publicProfiles", "Public Profiles"],
            ].map(([k, lbl]) => {
              const on = flagsData ? flagsData[k] !== false : true;
              return (
                <button key={k} type="button" className={on ? "btn btn-sm btn-primary" : "btn btn-sm"} onClick={() => toggleFlag(k, !on)}>
                  {lbl}: {on ? "ON" : "OFF"}
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 16, paddingTop: 14, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 10 }}>
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 3 }}>Default App Theme</div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                Shown to first-time visitors &amp; anyone who hasn&apos;t picked a personal theme in Settings.
              </div>
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
              <select
                aria-label="Default app theme"
                className="select"
                style={{ minWidth: 200, flex: "1 1 200px" }}
                value={flagsData?.defaultTheme || "dark"}
                onChange={(e) => setDefaultAppearance({ defaultTheme: e.target.value })}
              >
                {THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.tone})
                  </option>
                ))}
              </select>
              {(flagsData?.defaultTheme || "dark") === "focusify" && (
                <select
                  aria-label="Default Focusify glass backdrop"
                  className="select"
                  style={{ minWidth: 180, flex: "1 1 180px" }}
                  value={flagsData?.defaultFocusifyBg || "castle"}
                  onChange={(e) => setDefaultAppearance({ defaultFocusifyBg: e.target.value })}
                >
                  {FOCUSIFY_BGS.map((b) => (
                    <option key={b.id} value={b.id}>
                      Backdrop: {b.name}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>
        </div>

        <div className="card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
            <h2 style={{ fontSize: 15, margin: 0 }}>Recent Errors ({errorLogs.length})</h2>
            {errorLogs.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={() => clearErrors()}>Clear all</button>
            )}
          </div>
          {errorLogs.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No tracked errors logged.</p>
          ) : (
            <div style={{ display: "grid", gap: 8, maxHeight: 200, overflowY: "auto" }}>
              {errorLogs.slice(0, 10).map((e: any) => (
                <div key={e.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "8px 10px", borderRadius: 9, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 12.5, fontWeight: 700, wordBreak: "break-word" }}>
                      {e.message} <span className="badge" style={{ fontSize: 10 }}>×{e.count}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>
                      {e.source} · {e.route || "/"} · {timeAgo(e.last_seen_at)}
                    </div>
                  </div>
                  <button className="iconbtn" style={{ width: 26, height: 26 }} title="Dismiss" onClick={() => clearErrors(e.id)}><Trash2 size={12} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="card">
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
          <Bell size={18} style={{ color: "var(--accent)" }} />
          <h2 style={{ fontSize: 15, margin: 0 }}>Push Custom App Notifications</h2>
        </div>
        <div className="grid grid-2" style={{ gap: 12 }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <input className="input" value={nTitle} onChange={(e) => setNTitle(e.target.value)} placeholder="Notification title (e.g. Mock Test Tonight)" />
            <textarea className="input" style={{ minHeight: 84, resize: "vertical" }} value={nBody} onChange={(e) => setNBody(e.target.value)} placeholder="Message shown in app & Android notification shade..." />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <select className="select" style={{ flex: 1 }} value={nTarget} onChange={(e) => setNTarget(e.target.value)}>
                <option value="">Broadcast: All Users</option>
                {users.map((u: any) => <option key={u.id} value={u.id}>User: {u.name} ({u.email})</option>)}
              </select>
              <select className="select" style={{ width: 150 }} value={nCat} onChange={(e) => setNCat(e.target.value)}>
                <option value="announcement">Announcement</option>
                <option value="reminder">Reminder</option>
                <option value="update">Update</option>
                <option value="alert">Alert</option>
                <option value="breach">DPDP Breach Notice (Rule 7)</option>
              </select>
            </div>
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
              <input type="checkbox" checked={nWebPush} onChange={(e) => setNWebPush(e.target.checked)} />
              Also trigger Web Push for subscribed browsers
            </label>
            <button className="btn btn-primary" disabled={nBusy || !nTitle.trim() || !nBody.trim()} onClick={pushCustomNotification}>
              <Send size={15} /> {nBusy ? "Pushing…" : "Send Notification to App"}
            </button>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 260, overflowY: "auto" }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", textTransform: "uppercase" }}>Recent Sent ({sentNotifs.length})</div>
            {sentNotifs.length === 0 ? (
              <p style={{ fontSize: 13, color: "var(--muted)" }}>No custom notifications pushed yet.</p>
            ) : sentNotifs.map((n: any) => (
              <div key={n.id} style={{ display: "flex", gap: 8, alignItems: "flex-start", padding: "9px 11px", background: "var(--surface-2)", borderRadius: 10, border: "1px solid var(--border)" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 13 }}>{n.title} <span className="badge" style={{ fontSize: 10 }}>{n.category}</span></div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 2 }}>{n.body}</div>
                  <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 4 }}>
                    {n.target_user_id ? `To ${n.target_name || `User #${n.target_user_id}`}` : "Broadcast (All Users)"} · {timeAgo(n.created_at)}
                  </div>
                </div>
                <button className="iconbtn" style={{ width: 28, height: 28 }} title="Delete" onClick={() => deleteNotification(n.id)}><Trash2 size={12} /></button>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
          <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <ShieldCheck size={17} style={{ color: "var(--accent)" }} /> DPDP Grievances Queue ({grievances.length})
          </h2>
        </div>
        {grievances.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No Data Principal grievances submitted.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {grievances.map((g: any) => (
              <div key={g.id} style={{ padding: "10px 12px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)", display: "grid", gap: 6 }}>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5 }}>
                    {g.reference_code} · {g.subject} <span className="badge" style={{ fontSize: 10.5 }}>{g.category}</span>
                  </div>
                  <span className="badge" style={{ fontSize: 11 }}>{g.status}</span>
                </div>
                <div style={{ fontSize: 12.5, color: "var(--muted)" }}>{g.details}</div>
                <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                  From: {g.user_name || `User #${g.user_id}`} ({g.user_email || "—"}) · {timeAgo(g.created_at)}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
                  {g.status !== "in_review" && (
                    <button className="btn btn-sm" onClick={() => updateGrievance(g.id, "in_review", g.resolution_note || "Under DPDP officer review")}>
                      Mark In Review
                    </button>
                  )}
                  {g.status !== "resolved" && (
                    <button className="btn btn-primary btn-sm" onClick={() => updateGrievance(g.id, "resolved", g.resolution_note || "Resolved under DPDP grievance process")}>
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card card-pad-0">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 20px", flexWrap: "wrap" }}>
          <h2 style={{ fontSize: 15, flex: 1 }}>All users</h2>
          <div style={{ position: "relative" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
            <input className="input" style={{ paddingLeft: 30, width: 220 }} placeholder="Search users…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead>
              <tr><th>User</th><th>Role</th><th>Joined</th><th>Last active</th><th>Sessions</th><th>Study time</th><th style={{ width: 120 }}></th></tr>
            </thead>
            <tbody>
              {filtered.map((u: any) => (
                <tr key={u.id}>
                  <td>
                    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                      <div style={{
                        width: 32, height: 32, borderRadius: "50%", flexShrink: 0,
                        background: u.role === "admin" ? "var(--accent-grad)" : "var(--surface-2)",
                        border: u.role === "admin" ? "none" : "1px solid var(--border)",
                        display: "grid", placeItems: "center", fontSize: 11, fontWeight: 800,
                        color: u.role === "admin" ? "#fff" : "var(--muted)",
                        boxShadow: u.role === "admin" ? "var(--glow)" : "none",
                      }}>
                        {u.name.split(" ").map((w: string) => w[0]).slice(0, 2).join("").toUpperCase()}
                      </div>
                      <div>
                        <div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.name}</div>
                        <div style={{ fontSize: 12, color: "var(--muted)" }}>
                          {u.email}{u.emails_opt_out ? <span title="Emails disabled" style={{ cursor: "help", display: "inline-flex", alignItems: "center", marginLeft: 4 }}><BellOff size={11} color="var(--muted)" /></span> : null}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td>
                    {u.role === "admin" ? (
                      <span className="badge"><ShieldCheck size={11} /> Admin</span>
                    ) : (
                      <span className="badge" style={{ background: "var(--surface-2)", color: "var(--muted)" }}>User</span>
                    )}
                  </td>
                  <td style={{ color: "var(--muted)", fontSize: 13, whiteSpace: "nowrap" }}>{prettyDate(u.created_at)}</td>
                  <td style={{ color: "var(--muted)", fontSize: 13, whiteSpace: "nowrap" }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                      {u.last_active_at && Date.now() - new Date(u.last_active_at).getTime() < 15 * 60000 && (
                        <span style={{ width: 8, height: 8, borderRadius: "50%", background: "#10b981", boxShadow: "0 0 8px #10b981" }} title="Online now" />
                      )}
                      {timeAgo(u.last_active_at)}
                    </span>
                  </td>
                  <td style={{ fontWeight: 600 }}>{u.session_count}</td>
                  <td style={{ fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{fmtMinutes(Math.round((u.total_sec || 0) / 60))}</td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="iconbtn" style={{ width: 30, height: 30 }} title="View details" onClick={() => openView(u)}><Eye size={13} /></button>
                      <button className="iconbtn" style={{ width: 30, height: 30 }} title={u.emails_opt_out ? "Send email (disabled for this user)" : "Send email"} onClick={() => openMail(u)}><Mail size={13} /></button>
                      <button className="iconbtn" style={{ width: 30, height: 30 }} title="Edit" onClick={() => openEdit(u)}><Pencil size={13} /></button>
                      <button className="iconbtn" style={{ width: 30, height: 30 }} title="Delete user" onClick={() => setConfirmDel(u)}><Trash2 size={13} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: "center", color: "var(--muted)", padding: 30 }}>No users match “{q}”.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ---------- View modal ---------- */}
      <Modal open={!!viewUser} onClose={() => setViewUser(null)} title={viewUser ? `${viewUser.name}` : ""} wide>
        {viewLoading || !viewData ? (
          <Spinner lg />
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13.5 }}>
              <span><b>{viewData.totals.sessions}</b> <span style={{ color: "var(--muted)" }}>sessions</span></span>
              <span><b>{fmtMinutes(Math.round(viewData.totals.total_sec / 60))}</b> <span style={{ color: "var(--muted)" }}>total</span></span>
              <span><b>{viewData.subjects.length}</b> <span style={{ color: "var(--muted)" }}>subjects</span></span>
              <span><b>{viewData.goals.length}</b> <span style={{ color: "var(--muted)" }}>goals</span></span>
              <span style={{ color: "var(--muted)" }}><Clock size={12} style={{ verticalAlign: -2 }} /> last session: {timeAgo(viewData.totals.last_session)}</span>
            </div>
            <div style={{ fontSize: 13, color: "var(--muted)" }}>{viewData.user.email} · joined {prettyDate(viewData.user.created_at)}</div>
            {viewData.subjects.length > 0 && (
              <div>
                <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}><BookOpen size={13} /> Subjects</div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {viewData.subjects.map((s: any) => (
                    <span key={s.id} className="badge" style={{ background: `${s.color}22`, color: s.color }}>
                      <Dot color={s.color} /> {s.name}
                    </span>
                  ))}
                </div>
              </div>
            )}
            {viewData.goals.length > 0 && (
              <div>
                <div className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}><Target size={13} /> Goals</div>
                <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: "var(--muted)", lineHeight: 1.7 }}>
                  {viewData.goals.map((g: any) => <li key={g.id}>{g.title} <b style={{ color: "var(--text)" }}>({g.target})</b></li>)}
                </ul>
              </div>
            )}
            <div>
              <div className="label">Recent sessions</div>
              {viewData.recent.length === 0 ? (
                <p style={{ fontSize: 13, color: "var(--muted)" }}>No sessions yet.</p>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {viewData.recent.map((s: any) => (
                    <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, padding: "8px 10px", background: "var(--surface-2)", borderRadius: 8 }}>
                      <Dot color={s.subject_color || "#64748b"} />
                      <span style={{ flex: 1, fontWeight: 600 }}>{s.subject_name || "Unassigned"}</span>
                      <span className="badge" style={{ textTransform: "capitalize" }}>{s.type}</span>
                      <b style={{ fontVariantNumeric: "tabular-nums" }}>{fmtMinutes(Math.round(s.duration_sec / 60))}</b>
                      <span style={{ color: "var(--muted)", fontSize: 12 }}>{prettyDT(s.started_at)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ---------- Edit modal ---------- */}
      <Modal open={!!editUser} onClose={() => setEditUser(null)} title={`Edit ${editUser?.name ?? "user"}`}>
        <FieldError msg={eErr} />
        <div className="field">
          <label className="label">Name</label>
          <input className="input" value={eName} onChange={(e) => setEName(e.target.value)} />
          <label style={{ fontSize: 13, fontWeight: 700, marginBottom: 5, display: "block" }}>Email (login + notifications)</label>
          <input className="input" type="email" value={eEmail} onChange={(e) => setEEmail(e.target.value)} placeholder="user@email.com" />
        </div>
        <div className="field">
          <label className="label">Role</label>
          <select className="select" value={eRole} onChange={(e) => setERole(e.target.value)}>
            <option value="user">User</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div className="field">
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13.5, fontWeight: 700, cursor: "pointer" }}>
            <input type="checkbox" checked={!eOptOut} onChange={(e) => setEOptOut(!e.target.checked)} />
            Send automated emails (welcome + daily streak)
          </label>
          {eOptOut && <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 4 }}>Disabled — the daily cron, welcome emails and manual sends all skip this user.</div>}
        </div>
        <div className="field">
          <label className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}><KeyRound size={13} /> Reset password (leave blank to keep current)</label>
          <input className="input" type="text" minLength={6} value={ePass} onChange={(e) => setEPass(e.target.value)} placeholder="New password, min 6 characters" />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => setEditUser(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={saveEdit} disabled={busy || !eName.trim()}>Save changes</button>
        </div>
      </Modal>

      {/* ---------- Send email modal ---------- */}
      <Modal open={!!mailUser} onClose={() => setMailUser(null)} title={mailUser ? `Email ${mailUser.name}` : ""} wide>
        {mailUser?.emails_opt_out ? (
          <div className="card" style={{ padding: "12px 16px", marginBottom: 14, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><BellOff size={14} color="var(--muted)" /> <span><b>Emails are disabled for this user.</b> Enable them via <b>Edit</b> to send.</span></span>
          </div>
        ) : null}
        <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 12 }}>{mailUser?.email}</div>
        <div className="field">
          <label className="label">Template</label>
          <select className="select" value={mTpl} onChange={(e) => { setMTpl(e.target.value); setMPreview(null); }}>
            {TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </div>
        {mTpl === "custom" && (
          <>
            <div className="field">
              <label className="label">Subject</label>
              <input className="input" value={mSubject} onChange={(e) => setMSubject(e.target.value)} placeholder="e.g. New feature: weekly report" />
            </div>
            <div className="field">
              <label className="label">Message (blank line = new paragraph)</label>
              <textarea className="input" style={{ minHeight: 110, resize: "vertical" }} value={mBody} onChange={(e) => setMBody(e.target.value)} placeholder={"Hi!\n\nQuick update from FocusFlow…"} />
            </div>
          </>
        )}
        <FieldError msg={mErr} />
        {mPreview && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12.5, color: "var(--muted)", marginBottom: 6 }}>
              Preview · subject: <b style={{ color: "var(--text)" }}>{mPreview.subject}</b>
            </div>
            <iframe title="email preview" sandbox="" srcDoc={mPreview.html} style={{ width: "100%", height: 380, border: "1px solid var(--border)", borderRadius: 10, background: "#f1f5f9" }} />
          </div>
        )}
        <div className="modal-actions">
          <button className="btn" onClick={() => setMailUser(null)}>Close</button>
          <button className="btn" onClick={previewMail} disabled={mBusy || (mTpl === "custom" && (!mSubject.trim() || !mBody.trim()))}>
            {mBusy ? "…" : "Preview"}
          </button>
          <button className="btn btn-primary" onClick={sendMail} disabled={mBusy || !!mailUser?.emails_opt_out || (mTpl === "custom" && (!mSubject.trim() || !mBody.trim()))}>
            <Mail size={15} /> Send email
          </button>
        </div>
      </Modal>

      <div className="card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <Archive size={17} style={{ color: "var(--accent)" }} /> Deleted Accounts ({deletedUsers.length}) · {deletedData?.retentionDays || 45}-day recovery
          </h2>
          <button type="button" className="btn btn-sm" onClick={() => reloadDeleted()}><RefreshCw size={13} /> Refresh</button>
        </div>
        {deletedUsers.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No archived deleted accounts. Deleted accounts stay recoverable here for 45 days before automatic permanent purge.</p>
        ) : (
          <div style={{ display: "grid", gap: 10 }}>
            {deletedUsers.map((d: any) => (
              <div key={d.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap", padding: "10px 12px", borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)" }}>
                <div style={{ minWidth: 0, flex: "1 1 220px" }}>
                  <div style={{ fontWeight: 700, fontSize: 13.5, wordBreak: "break-word" }}>
                    {d.name} <span style={{ color: "var(--muted)", fontWeight: 500 }}>({d.email})</span>
                  </div>
                  <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3 }}>
                    Deleted by <b>{d.deleted_by}</b>{d.deleted_by_email ? ` (${d.deleted_by_email})` : ""} · {timeAgo(d.deleted_at)} ·{" "}
                    {d.summary?.sessions || 0} sessions, {d.summary?.subjects || 0} subjects, {d.summary?.expenses || 0} expenses
                  </div>
                  <div style={{ marginTop: 4, display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <span className="badge" style={{ fontSize: 10.5 }}>{d.days_left}d left before purge</span>
                    <span className="badge" style={{ fontSize: 10.5, background: "var(--surface)", color: "var(--muted)" }}>Original #{d.original_user_id}</span>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => restoreUser(d)}>
                    <RotateCcw size={13} /> Restore
                  </button>
                  <button type="button" className="btn btn-danger btn-sm" onClick={() => purgeUser(d)}>
                    <Trash2 size={13} /> Purge now
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="card">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
            <ScrollText size={17} style={{ color: "var(--accent)" }} /> Audit &amp; Activity Logs ({logCounts.all || auditLogs.length})
          </h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" className="btn btn-sm" onClick={() => reloadLogs()}><RefreshCw size={13} /> Refresh</button>
            {auditLogs.length > 0 && (
              <button type="button" className="btn btn-sm" onClick={clearAuditLogs}>Clear logs</button>
            )}
          </div>
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
          {["all", "login", "auth", "account", "admin", "dpdp", "system"].map((c) => (
            <button key={c} type="button" className={`chip ${logCat === c ? "on" : ""}`} onClick={() => setLogCat(c)}>
              {c === "all" ? "All" : c[0].toUpperCase() + c.slice(1)} ({logCounts[c] || 0})
            </button>
          ))}
        </div>
        <div style={{ position: "relative", marginBottom: 10 }}>
          <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
          <input className="input" style={{ paddingLeft: 32 }} value={logQ} onChange={(e) => setLogQ(e.target.value)} placeholder="Search action, email, IP, or detail…" />
        </div>
        {auditLogs.length === 0 ? (
          <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No matching audit events logged yet.</p>
        ) : (
          <div style={{ display: "grid", gap: 6, maxHeight: 360, overflowY: "auto" }}>
            {auditLogs.map((l: any) => (
              <div key={l.id} style={{ padding: "8px 10px", borderRadius: 9, background: "var(--surface-2)", border: "1px solid var(--border)", display: "grid", gap: 2 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span className="badge" style={{ fontSize: 10 }}>{l.category}</span>
                    <span className="badge" style={{ fontSize: 10, background: l.status === "fail" ? "rgba(235,87,87,0.16)" : "rgba(16,185,129,0.15)", color: l.status === "fail" ? "var(--danger)" : "#10b981" }}>{l.status}</span>
                    <code style={{ fontSize: 12 }}>{l.action}</code>
                  </div>
                  <span style={{ fontSize: 11, color: "var(--muted)" }}>{prettyDT(l.created_at)}</span>
                </div>
                <div style={{ fontSize: 11.5, color: "var(--muted)", wordBreak: "break-word" }}>
                  {l.actor_email || (l.actor_user_id ? `User #${l.actor_user_id}` : "system")}
                  {l.target_email || l.target_user_id ? ` → ${l.target_email || `User #${l.target_user_id}`}` : ""}
                  {l.ip ? ` · IP ${l.ip}` : ""}
                  {l.detail ? ` · ${l.detail}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* ---------- Delete modal ---------- */}
      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete user?">
        <p style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
          <b style={{ color: "var(--text)" }}>{confirmDel?.name}</b> ({confirmDel?.email}) will be deactivated immediately and archived in <b>Deleted Accounts for 45 days</b> (you can restore or permanently purge anytime).
        </p>
        <div className="modal-actions">
          <button className="btn" onClick={() => setConfirmDel(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={remove}><Trash2 size={15} /> Move to Deleted Accounts</button>
        </div>
      </Modal>
    </div>
  );
}
