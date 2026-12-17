"use client";

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  Wallet, Plus, Minus, ArrowLeftRight, Download, Trash2, Pencil,
  Repeat, TrendingUp, PiggyBank, Search, CheckCircle2, ChevronDown, Check,
} from "lucide-react";
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell,
} from "recharts";
import { useFetch, api } from "@/lib/client";
import { Modal, Stat, EmptyState, CardSkeleton, FieldError } from "@/components/ui";
import { useToast } from "@/components/Providers";
import { playSound } from "@/lib/sounds";
import {
  EXPENSE_CATS, INCOME_CATS, PAYMENT_SOURCES, INCOME_SOURCES, CURRENCIES,
  EntryType, summarizeEntries, toExpensesCsv,
} from "@/lib/expenses";

const CAT_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#0ea5e9", "#8b5cf6", "#f97316", "#64748b"];
const TT = { contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12.5 } };

function fmtMoney(n: number, sym: string): string {
  const neg = n < 0;
  const v = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
  return `${neg ? "-" : ""}${sym}${Number.isInteger(v) ? v : v.toFixed(2)}`;
}

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function DropdownSelect({
  value,
  options,
  onChange,
  allowCustom,
  customPlaceholder = "Enter custom value...",
  ariaLabel,
}: {
  value: string;
  options: readonly string[];
  onChange: (next: string) => void;
  allowCustom?: boolean;
  customPlaceholder?: string;
  ariaLabel: string;
}) {
  const [open, setOpen] = useState(false);
  const isPreset = options.includes(value);
  const [customMode, setCustomMode] = useState(() => Boolean(allowCustom && value && !isPreset));
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; width: number; maxHeight: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const typedRef = useRef(false);

  const measurePos = useCallback(() => {
    const el = wrapRef.current;
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const spaceBelow = window.innerHeight - r.bottom - 12;
    const spaceAbove = r.top - 12;
    if (spaceBelow >= 170 || spaceBelow >= spaceAbove) {
      return { top: r.bottom + 6, left: r.left, width: r.width, maxHeight: Math.min(240, Math.max(120, spaceBelow)) };
    }
    return { bottom: window.innerHeight - r.top + 6, left: r.left, width: r.width, maxHeight: Math.min(240, Math.max(120, spaceAbove)) };
  }, []);

  useEffect(() => {
    if (!allowCustom) return;
    if (value && !isPreset) {
      setCustomMode(true);
    } else if (isPreset && !typedRef.current) {
      setCustomMode(false);
    }
    typedRef.current = false;
  }, [allowCustom, isPreset, value]);

  useLayoutEffect(() => {
    if (!open) return;
    const place = () => {
      const next = measurePos();
      if (next) setPos(next);
    };
    place();
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t) || menuRef.current?.contains(t)) return;
      setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setOpen(false);
      }
    };
    const onScroll = (e: Event) => {
      if (menuRef.current?.contains(e.target as Node)) return;
      setOpen(false);
    };
    window.addEventListener("pointerdown", onDown, true);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("pointerdown", onDown, true);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", place);
    };
  }, [open, measurePos]);

  return (
    <div ref={wrapRef}>
      {allowCustom && customMode ? (
        <div style={{ display: "flex", gap: 6 }}>
          <input
            autoFocus
            className="input"
            value={value}
            onChange={(e) => { typedRef.current = true; onChange(e.target.value); }}
            placeholder={customPlaceholder}
            aria-label={ariaLabel}
          />
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              setCustomMode(false);
              const next = measurePos();
              if (next) setPos(next);
              setOpen(true);
            }}
            title="Choose from preset sources"
          >
            Presets
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="input"
          role="combobox"
          aria-label={ariaLabel}
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => {
            if (open) {
              setOpen(false);
            } else {
              const next = measurePos();
              if (next) setPos(next);
              setOpen(true);
            }
          }}
          style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            gap: 8, textAlign: "left", cursor: "pointer",
            background: "var(--surface-2)",
            borderColor: open ? "var(--accent)" : undefined,
            boxShadow: open ? "0 0 0 3px var(--ring)" : undefined,
          }}
        >
          <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: value ? "var(--text)" : "var(--muted)" }}>
            {value || "Select..."}
          </span>
          <ChevronDown size={15} style={{ flexShrink: 0, color: "var(--muted)", transform: open ? "rotate(180deg)" : "none", transition: "transform 0.15s ease" }} />
        </button>
      )}
      {open && pos && typeof document !== "undefined" && createPortal(
        <div
          ref={menuRef}
          role="listbox"
          aria-label={ariaLabel}
          onMouseDown={(e) => e.stopPropagation()}
          style={{
            position: "fixed",
            top: pos.top,
            bottom: pos.bottom,
            left: pos.left,
            width: pos.width,
            maxHeight: pos.maxHeight,
            overflowY: "auto",
            zIndex: 240,
            padding: 6,
            borderRadius: 12,
            border: "1px solid var(--border)",
            backgroundColor: "var(--surface-2)",
            background: "color-mix(in srgb, var(--bg) 92%, var(--text) 8%)",
            color: "var(--text)",
            boxShadow: "0 12px 32px rgba(0, 0, 0, 0.35)",
          }}
        >
          {options.map((opt) => {
            const active = opt === value;
            return (
              <button
                key={opt}
                type="button"
                role="option"
                aria-selected={active}
                className={`menu-item ${active ? "on" : ""}`}
                style={{ justifyContent: "space-between" }}
                onClick={() => {
                  setCustomMode(false);
                  onChange(opt);
                  setOpen(false);
                }}
              >
                <span>{opt}</span>
                {active && <Check size={14} />}
              </button>
            );
          })}
          {allowCustom && (
            <button
              type="button"
              role="option"
              aria-selected={false}
              className="menu-item"
              style={{ borderTop: "1px solid var(--border)", marginTop: 4, borderRadius: "0 0 9px 9px", color: "var(--accent)" }}
              onClick={() => {
                setCustomMode(true);
                if (isPreset) onChange("");
                setOpen(false);
              }}
            >
              <span>+ Other / Custom source...</span>
            </button>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}

export default function ExpensesPage() {
  const { toast } = useToast();
  const { data: expData, loading, reload, setData: setExpData } = useFetch("/api/expenses");
  const { data: recData, reload: reloadRec, setData: setRecData } = useFetch("/api/expenses/recurring");
  const { data: setData, reload: reloadSet, setData: setSetData } = useFetch("/api/settings");

  const entries: any[] = expData?.expenses || [];
  const recurring: any[] = recData?.recurring || [];
  const budget = Number(setData?.settings?.monthly_budget) > 0 ? Number(setData.settings.monthly_budget) : 5000;
  const currency = setData?.settings?.currency || "₹";

  const [scope, setScope] = useState<"month" | "all">("month");
  const [typeFilter, setTypeFilter] = useState<"all" | EntryType>("all");
  const [sourceFilter, setSourceFilter] = useState("All");
  const [query, setQuery] = useState("");

  // Entry modal
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [entryType, setEntryType] = useState<EntryType>("expense");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("UPI");
  const [toSource, setToSource] = useState("Cash");
  const [category, setCategory] = useState("Books");
  const [spentAt, setSpentAt] = useState(todayIso);
  const [notes, setNotes] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Budget modal
  const [budgetModal, setBudgetModal] = useState(false);
  const [bVal, setBVal] = useState("");
  const [bCur, setBCur] = useState("₹");

  // Recurring modal
  const [recModal, setRecModal] = useState(false);
  const [rTitle, setRTitle] = useState("");
  const [rAmount, setRAmount] = useState("");
  const [rSource, setRSource] = useState("UPI");
  const [rCat, setRCat] = useState("Subscriptions");
  const [rDay, setRDay] = useState("1");

  const todayStr = todayIso();
  const monthPrefix = todayStr.slice(0, 7);

  const metrics = useMemo(() => {
    const scoped = scope === "month"
      ? entries.filter((e) => String(e.spent_at || "").startsWith(monthPrefix))
      : entries;
    const sum = summarizeEntries(scoped);
    const allSum = summarizeEntries(entries);
    const monthSpent = entries
      .filter((e) => e.type === "expense" && String(e.spent_at || "").startsWith(monthPrefix))
      .reduce((s, e) => s + (Number(e.amount) || 0), 0);

    const catMap = new Map<string, number>();
    for (const e of scoped) {
      if (e.type !== "expense") continue;
      catMap.set(e.category || "Other", (catMap.get(e.category || "Other") || 0) + (Number(e.amount) || 0));
    }
    const categories = Array.from(catMap.entries())
      .map(([name, value], i) => ({ name, value: Math.round(value * 100) / 100, color: CAT_COLORS[i % CAT_COLORS.length] }))
      .sort((a, b) => b.value - a.value);

    const now = new Date();
    const monthly = Array.from({ length: 6 }, (_, i) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - i), 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const rows = entries.filter((e) => String(e.spent_at || "").startsWith(ym));
      const s = summarizeEntries(rows);
      return { month: d.toLocaleString("en", { month: "short" }), income: s.totalIncome, expense: s.totalExpense };
    });

    const sources = Array.from(new Set(entries.flatMap((e) => [e.source, e.to_source]).filter(Boolean)));
    const savingsRate = sum.totalIncome > 0 ? Math.round(((sum.totalIncome - sum.totalExpense) / sum.totalIncome) * 100) : null;
    return { sum, allSum, monthSpent, categories, monthly, sources, savingsRate };
  }, [entries, monthPrefix, scope]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => {
      if (scope === "month" && !String(e.spent_at || "").startsWith(monthPrefix)) return false;
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (sourceFilter !== "All" && e.source !== sourceFilter && e.to_source !== sourceFilter) return false;
      if (q && !`${e.title} ${e.source} ${e.to_source} ${e.category} ${e.notes || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [entries, monthPrefix, query, scope, sourceFilter, typeFilter]);

  const openModal = (kind: EntryType, existing?: any) => {
    setErr(null);
    if (existing) {
      const t: EntryType = existing.type === "income" ? "income" : existing.type === "transfer" ? "transfer" : "expense";
      setEditingId(existing.id);
      setEntryType(t);
      setTitle(existing.title || "");
      setAmount(String(existing.amount || ""));
      setSource(existing.source || (t === "income" ? "Bank" : "UPI"));
      setToSource(existing.to_source || "Cash");
      setCategory(existing.category || (t === "income" ? "Allowance" : "Books"));
      setSpentAt(existing.spent_at || todayIso());
      setNotes(existing.notes || "");
    } else {
      setEditingId(null);
      setEntryType(kind);
      setTitle("");
      setAmount("");
      setSource(kind === "income" ? "Bank" : "UPI");
      setToSource(kind === "transfer" ? "Cash" : "");
      setCategory(kind === "income" ? "Allowance" : kind === "transfer" ? "Transfer" : "Books");
      setSpentAt(todayIso());
      setNotes("");
    }
    setModalOpen(true);
  };

  const saveEntry = async () => {
    setErr(null);
    setBusy(true);
    try {
      const payload = {
        type: entryType,
        title: title.trim() || (entryType === "transfer" ? `${source} → ${toSource}` : `${source} (${category})`),
        amount: Number(amount),
        category,
        source: source.trim(),
        to_source: entryType === "transfer" ? toSource.trim() : "",
        spent_at: spentAt,
        notes: notes.trim(),
      };
      let res: any;
      if (editingId) {
        res = await api(`/api/expenses/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) }, { queueOffline: true });
        if (res?._queued || res?.expense) {
          const updatedRow = res?.expense || { ...payload, id: editingId };
          setExpData((prev: any) => ({
            ...(prev || {}),
            expenses: (prev?.expenses || []).map((x: any) => (x.id === editingId ? { ...x, ...updatedRow } : x)),
          }));
        }
      } else {
        const tempId = -Date.now();
        res = await api("/api/expenses", { method: "POST", body: JSON.stringify(payload) }, { queueOffline: true, tempId });
        const nextRow = res?.expense || { ...payload, id: tempId, created_at: new Date().toISOString() };
        setExpData((prev: any) => ({
          ...(prev || {}),
          expenses: [nextRow, ...(prev?.expenses || [])],
        }));
      }
      playSound("success");
      const okLabel = editingId ? "Updated" : entryType === "income" ? "Money added" : entryType === "transfer" ? "Transferred" : "Expense logged";
      toast(res?._queued ? `Offline — ${okLabel.toLowerCase()}, will sync` : okLabel, "success");
      setModalOpen(false);
      if (!res?._queued) reload();
    } catch (e: any) {
      setErr(e.message || "Failed to save");
    } finally {
      setBusy(false);
    }
  };

  const deleteEntry = async (id: number) => {
    const prev = expData;
    setExpData((cur: any) => ({ ...(cur || {}), expenses: (cur?.expenses || []).filter((x: any) => x.id !== id) }));
    try {
      const res: any = await api(`/api/expenses/${id}`, { method: "DELETE" }, { queueOffline: true });
      playSound("delete");
      toast(res?._queued ? "Offline — removal saved, will sync" : "Removed", "success");
      if (!res?._queued) reload();
    } catch (e: any) {
      setExpData(prev);
      toast(e.message, "error");
    }
  };

  const saveBudget = async () => {
    setBusy(true);
    try {
      const patch = { monthly_budget: Number(bVal) || 5000, currency: bCur };
      const res: any = await api("/api/settings", {
        method: "PATCH",
        body: JSON.stringify(patch),
      }, { queueOffline: true });
      setSetData((prev: any) => ({ ...(prev || {}), settings: { ...(prev?.settings || {}), ...patch } }));
      toast(res?._queued ? "Offline — budget saved, will sync" : "Budget synced", "success");
      setBudgetModal(false);
      if (!res?._queued) reloadSet();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const addRecurring = async () => {
    setBusy(true);
    try {
      const tempId = -Date.now();
      const billPayload = { title: rTitle, amount: Number(rAmount), source: rSource, category: rCat, cadence: "monthly", due_day: Number(rDay) || 1 };
      const res: any = await api("/api/expenses/recurring", {
        method: "POST",
        body: JSON.stringify(billPayload),
      }, { queueOffline: true, tempId });
      const created = res?.recurring || { id: tempId, ...billPayload, last_logged_at: null };
      setRecData((prev: any) => ({ ...(prev || {}), recurring: [created, ...(prev?.recurring || [])] }));
      toast(res?._queued ? "Offline — recurring bill saved, will sync" : "Recurring bill saved", "success");
      setRecModal(false);
      setRTitle("");
      setRAmount("");
      if (!res?._queued) reloadRec();
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };

  const logRecurring = async (id: number) => {
    if (id < 0) {
      toast("Sync this new recurring bill online once before logging it", "info");
      return;
    }
    try {
      const today = todayIso();
      const tempId = -Date.now();
      const res: any = await api("/api/expenses/recurring", { method: "POST", body: JSON.stringify({ action: "log", id, spent_at: today }) }, { queueOffline: true, tempId });
      const bill = recurring.find((r) => r.id === id);
      const logged = res?.expense || {
        id: tempId,
        type: "expense",
        title: bill?.title || "Recurring bill",
        amount: bill?.amount || 0,
        category: bill?.category || "Subscriptions",
        source: bill?.source || "UPI",
        to_source: "",
        spent_at: today,
        notes: "",
        created_at: new Date().toISOString(),
      };
      setExpData((prev: any) => ({ ...(prev || {}), expenses: [logged, ...(prev?.expenses || [])] }));
      setRecData((prev: any) => ({
        ...(prev || {}),
        recurring: (prev?.recurring || []).map((r: any) => (r.id === id ? { ...r, last_logged_at: today } : r)),
      }));
      playSound("success");
      toast(res?._queued ? "Offline — logged bill locally, will sync" : "Logged bill to expenses", "success");
      if (!res?._queued) { reload(); reloadRec(); }
    } catch (e: any) {
      toast(e.message, "error");
    }
  };

  const deleteRecurring = async (id: number) => {
    const prev = recData;
    setRecData((cur: any) => ({ ...(cur || {}), recurring: (cur?.recurring || []).filter((x: any) => x.id !== id) }));
    try {
      const res: any = await api(`/api/expenses/recurring/${id}`, { method: "DELETE" }, { queueOffline: true });
      toast(res?._queued ? "Offline — bill removal saved, will sync" : "Removed bill", "success");
      if (!res?._queued) reloadRec();
    } catch (e: any) {
      setRecData(prev);
      toast(e.message, "error");
    }
  };

  const downloadCsv = () => {
    const csv = toExpensesCsv(filtered);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focusflow-expenses-${scope}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading && !expData) {
    return (
      <div className="grid">
        <div className="grid grid-4"><CardSkeleton height={60} /><CardSkeleton height={60} /><CardSkeleton height={60} /><CardSkeleton height={60} /></div>
        <CardSkeleton height={240} />
      </div>
    );
  }

  const budgetRatio = Math.min(1, metrics.monthSpent / Math.max(1, budget));
  const presetSources = Array.from(new Set([...(entryType === "income" ? INCOME_SOURCES : PAYMENT_SOURCES), ...metrics.sources]));

  return (
    <div className="grid" style={{ gap: 20 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6 }}>
          <button className={`chip ${scope === "month" ? "on" : ""}`} onClick={() => setScope("month")}>This month</button>
          <button className={`chip ${scope === "all" ? "on" : ""}`} onClick={() => setScope("all")}>All time</button>
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn" style={{ borderColor: "#10b98166", color: "#10b981" }} onClick={() => openModal("income")}><Plus size={15} /> Add money</button>
          <button className="btn btn-primary" onClick={() => openModal("expense")}><Minus size={15} /> Add expense</button>
          <button className="btn" onClick={() => openModal("transfer")}><ArrowLeftRight size={15} /> Transfer</button>
          <button className="btn" onClick={downloadCsv} title="Export filtered entries as CSV"><Download size={15} /> CSV</button>
        </div>
      </div>

      <div className="grid grid-4">
        <Stat icon={<Wallet size={22} />} label="Net balance" value={fmtMoney(metrics.sum.balance, currency)} sub={`Overall: ${fmtMoney(metrics.allSum.balance, currency)}`} accent="#3b82f6" />
        <Stat icon={<Plus size={22} />} label="Money added" value={`+${fmtMoney(metrics.sum.totalIncome, currency)}`} sub={metrics.savingsRate !== null ? `${metrics.savingsRate}% saved` : "—"} accent="#10b981" />
        <Stat icon={<Minus size={22} />} label="Expenses" value={`-${fmtMoney(metrics.sum.totalExpense, currency)}`} sub={`Month: ${fmtMoney(metrics.monthSpent, currency)}`} accent="#ef4444" />
        <Stat icon={<PiggyBank size={22} />} label="Monthly budget" value={fmtMoney(budget - metrics.monthSpent, currency)} sub={`of ${fmtMoney(budget, currency)}`} accent={metrics.monthSpent > budget ? "#ef4444" : "#f59e0b"} />
      </div>

      {/* Budget Progress & Source Wallets */}
      <div className="grid grid-2">
        <div className="card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
            <h2 style={{ fontSize: 15 }}>Monthly Expense Budget</h2>
            <button className="btn btn-sm" onClick={() => { setBVal(String(budget)); setBCur(currency); setBudgetModal(true); }}>Edit budget</button>
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, marginBottom: 8 }}>
            <b>{fmtMoney(metrics.monthSpent, currency)} / {fmtMoney(budget, currency)}</b>
            <span style={{ color: "var(--muted)" }}>{Math.round((metrics.monthSpent / Math.max(1, budget)) * 100)}% used</span>
          </div>
          <div style={{ height: 10, borderRadius: 99, background: "var(--surface-2)", overflow: "hidden", border: "1px solid var(--border)" }}>
            <div style={{ height: "100%", width: `${budgetRatio * 100}%`, background: metrics.monthSpent > budget ? "#ef4444" : metrics.monthSpent > budget * 0.8 ? "#f59e0b" : "#10b981" }} />
          </div>

          <h3 style={{ fontSize: 13.5, marginTop: 18, marginBottom: 10 }}>Balances by Source</h3>
          {metrics.sum.bySource.length === 0 ? (
            <p style={{ fontSize: 13, color: "var(--muted)" }}>Add money or expenses with a source (`UPI`, `Cash`, `Bank`...) to see wallet balances.</p>
          ) : (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 8 }}>
              {metrics.sum.bySource.map((s) => (
                <button
                  key={s.source}
                  className={`card ${sourceFilter === s.source ? "active" : ""}`}
                  onClick={() => setSourceFilter(sourceFilter === s.source ? "All" : s.source)}
                  style={{
                    textAlign: "left", padding: "10px 12px", cursor: "pointer",
                    borderColor: sourceFilter === s.source ? "var(--accent)" : "var(--border)",
                  }}
                >
                  <div style={{ fontSize: 12.5, fontWeight: 700 }}>{s.source}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: s.net >= 0 ? "#10b981" : "#ef4444", fontVariantNumeric: "tabular-nums" }}>
                    {s.net >= 0 ? `+${fmtMoney(s.net, currency)}` : fmtMoney(s.net, currency)}
                  </div>
                  <div style={{ fontSize: 11, color: "var(--muted)" }}>+{fmtMoney(s.added, currency)} · -{fmtMoney(s.spent, currency)}</div>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 6-Month Chart */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 10 }}>6-Month Cashflow (Added vs Spent)</h2>
          <ResponsiveContainer width="100%" height={210}>
            <BarChart data={metrics.monthly} margin={{ left: -16, right: 8 }}>
              <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
              <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
              <Tooltip {...TT} />
              <Bar dataKey="income" name="Added" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={22} />
              <Bar dataKey="expense" name="Expenses" fill="#ef4444" radius={[5, 5, 0, 0]} maxBarSize={22} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Category split & Recurring bills */}
      <div className="grid grid-2">
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 10 }}>Expenses by Category</h2>
          {metrics.categories.length === 0 ? (
            <EmptyState icon={<TrendingUp size={24} />} title="No expenses yet" hint="Log an expense to see your category breakdown." />
          ) : (
            <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
              <div style={{ width: 160, height: 160 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={metrics.categories} dataKey="value" nameKey="name" innerRadius={44} outerRadius={72} paddingAngle={2} strokeWidth={0}>
                      {metrics.categories.map((c) => <Cell key={c.name} fill={c.color} />)}
                    </Pie>
                    <Tooltip {...TT} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <div style={{ flex: 1, minWidth: 180, display: "flex", flexDirection: "column", gap: 7 }}>
                {metrics.categories.map((c) => (
                  <div key={c.name} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 13 }}>
                    <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span style={{ width: 9, height: 9, borderRadius: 99, background: c.color }} />
                      {c.name}
                    </span>
                    <b>{fmtMoney(c.value, currency)}</b>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <h2 style={{ fontSize: 15, display: "flex", alignItems: "center", gap: 7 }}><Repeat size={15} /> Recurring Bills & Subscriptions</h2>
            <button className="btn btn-sm" onClick={() => setRecModal(true)}><Plus size={14} /> Add bill</button>
          </div>
          {recurring.length === 0 ? (
            <EmptyState icon={<Repeat size={22} />} title="No recurring bills" hint="Save monthly rent, Wi-Fi, or course subscriptions for 1-click logging." />
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {recurring.map((r) => (
                <div key={r.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", background: "var(--surface-2)", borderRadius: 10, border: "1px solid var(--border)" }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{r.title}</div>
                    <div style={{ fontSize: 11.5, color: "var(--muted)" }}>
                      {fmtMoney(r.amount, currency)} · {r.source} · Day {r.due_day}{r.last_logged_at ? ` · Logged ${r.last_logged_at}` : ""}
                    </div>
                  </div>
                  <button className="btn btn-sm btn-primary" onClick={() => logRecurring(r.id)}><CheckCircle2 size={13} /> Log now</button>
                  <button className="iconbtn" style={{ width: 30, height: 30 }} onClick={() => deleteRecurring(r.id)} title="Remove"><Trash2 size={13} /></button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Transactions table */}
      <div className="card card-pad-0">
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "16px 20px", flexWrap: "wrap" }}>
          <h2 style={{ fontSize: 15 }}>Transactions ({filtered.length})</h2>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {(["all", "expense", "income", "transfer"] as const).map((t) => (
              <button key={t} className={`chip ${typeFilter === t ? "on" : ""}`} onClick={() => setTypeFilter(t)}>
                {t === "all" ? "All" : t === "expense" ? "Expenses" : t === "income" ? "Money Added" : "Transfers"}
              </button>
            ))}
          </div>
          <div style={{ position: "relative", marginLeft: "auto" }}>
            <Search size={14} style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--muted)" }} />
            <input className="input" style={{ paddingLeft: 30, width: 220 }} placeholder="Search title, source..." value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="table">
            <thead><tr><th>Date</th><th>Title</th><th>Type</th><th>Source</th><th>Category</th><th>Amount</th><th style={{ width: 84 }}></th></tr></thead>
            <tbody>
              {filtered.map((e) => (
                <tr key={e.id}>
                  <td style={{ whiteSpace: "nowrap", color: "var(--muted)", fontSize: 12.5 }}>{e.spent_at}</td>
                  <td><b>{e.title}</b>{e.notes ? <div style={{ fontSize: 11.5, color: "var(--muted)" }}>{e.notes}</div> : null}</td>
                  <td>
                    <span className="badge" style={{
                      background: e.type === "income" ? "#10b98122" : e.type === "transfer" ? "var(--accent-soft)" : "#ef444422",
                      color: e.type === "income" ? "#10b981" : e.type === "transfer" ? "var(--accent)" : "#ef4444",
                    }}>
                      {e.type === "income" ? "Added" : e.type === "transfer" ? "Transfer" : "Expense"}
                    </span>
                  </td>
                  <td>{e.type === "transfer" && e.to_source ? `${e.source} → ${e.to_source}` : e.source}</td>
                  <td style={{ color: "var(--muted)" }}>{e.category}</td>
                  <td style={{ fontWeight: 800, fontVariantNumeric: "tabular-nums", color: e.type === "income" ? "#10b981" : e.type === "transfer" ? "var(--text)" : "#ef4444" }}>
                    {e.type === "income" ? `+${fmtMoney(e.amount, currency)}` : e.type === "transfer" ? fmtMoney(e.amount, currency) : `-${fmtMoney(e.amount, currency)}`}
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => openModal(e.type, e)} title="Edit"><Pencil size={12} /></button>
                      <button className="iconbtn" style={{ width: 28, height: 28 }} onClick={() => deleteEntry(e.id)} title="Delete"><Trash2 size={12} /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtered.length === 0 && (
                <tr><td colSpan={7} style={{ textAlign: "center", color: "var(--muted)", padding: 28 }}>No matching transactions found.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Entry Modal */}
      <Modal open={modalOpen} onClose={() => setModalOpen(false)} title={editingId ? "Edit entry" : entryType === "income" ? "Add money" : entryType === "transfer" ? "Transfer between sources" : "Log expense"}>
        <FieldError msg={err} />
        <div style={{ display: "flex", gap: 6, marginBottom: 14 }}>
          {(["expense", "income", "transfer"] as const).map((t) => (
            <button key={t} type="button" className={`chip ${entryType === t ? "on" : ""}`} onClick={() => {
              setEntryType(t);
              setCategory(t === "income" ? "Allowance" : t === "transfer" ? "Transfer" : "Books");
              if (!editingId && (!source || source === "Bank" || source === "UPI")) {
                const nextSrc = t === "income" ? "Bank" : "UPI";
                setSource(nextSrc);
                if (t === "transfer" && (!toSource || toSource.toLowerCase() === nextSrc.toLowerCase())) {
                  setToSource("Cash");
                }
              } else if (t === "transfer" && !toSource) {
                setToSource(source === "Cash" ? "Bank" : "Cash");
              }
            }}>
              {t === "expense" ? "Expense (-)" : t === "income" ? "Add money (+)" : "Transfer (⇄)"}
            </button>
          ))}
        </div>
        <div className="field">
          <label className="label">{entryType === "income" ? "Received into / Source" : entryType === "transfer" ? "From source" : "Paid from source"}</label>
          <DropdownSelect
            ariaLabel={entryType === "income" ? "Received into / Source" : entryType === "transfer" ? "From source" : "Paid from source"}
            value={source}
            options={presetSources}
            onChange={(next) => {
              setSource(next);
              if (entryType === "transfer" && next && next.toLowerCase() === toSource.toLowerCase()) {
                const alt = presetSources.find((s) => s.toLowerCase() !== next.toLowerCase());
                if (alt) setToSource(alt);
              }
            }}
            allowCustom
            customPlaceholder="UPI, Cash, HDFC Bank..."
          />
        </div>
        {entryType === "transfer" && (
          <div className="field">
            <label className="label">Destination source</label>
            <DropdownSelect
              ariaLabel="Destination source"
              value={toSource}
              options={presetSources.filter((s) => s.toLowerCase() !== source.trim().toLowerCase())}
              onChange={setToSource}
              allowCustom
              customPlaceholder="Cash, Bank, Wallet..."
            />
          </div>
        )}
        <div className="field">
          <label className="label">Title</label>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder={entryType === "income" ? "Monthly Allowance" : entryType === "transfer" ? "ATM withdrawal" : "Book, Course, Coffee..."} />
        </div>
        <div className="grid grid-2" style={{ gap: 10 }}>
          <div className="field">
            <label className="label">Amount ({currency})</label>
            <input className="input" type="number" step="0.01" min="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </div>
          <div className="field">
            <label className="label">Date</label>
            <input className="input" type="date" value={spentAt} onChange={(e) => setSpentAt(e.target.value)} />
          </div>
        </div>
        {entryType !== "transfer" && (
          <div className="field">
            <label className="label">Category</label>
            <DropdownSelect
              ariaLabel="Category"
              value={category}
              options={entryType === "income" ? INCOME_CATS : EXPENSE_CATS}
              onChange={setCategory}
            />
          </div>
        )}
        <div className="field">
          <label className="label">Notes (optional)</label>
          <input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional memo" />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => setModalOpen(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={saveEntry} disabled={busy || !(Number(amount) > 0) || !source.trim() || (entryType === "transfer" && !toSource.trim())}>Save</button>
        </div>
      </Modal>

      {/* Budget Modal */}
      <Modal open={budgetModal} onClose={() => setBudgetModal(false)} title="Monthly Expense Budget (Synced)">
        <div className="field">
          <label className="label">Currency</label>
          <DropdownSelect ariaLabel="Currency" value={bCur} options={CURRENCIES} onChange={setBCur} />
        </div>
        <div className="field">
          <label className="label">Monthly Limit ({bCur})</label>
          <input className="input" type="number" min="100" value={bVal} onChange={(e) => setBVal(e.target.value)} />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => setBudgetModal(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={saveBudget} disabled={busy}>Save & Sync</button>
        </div>
      </Modal>

      {/* Recurring Bill Modal */}
      <Modal open={recModal} onClose={() => setRecModal(false)} title="New Recurring Monthly Bill">
        <div className="field">
          <label className="label">Title</label>
          <input className="input" value={rTitle} onChange={(e) => setRTitle(e.target.value)} placeholder="Hostel Rent, Wi-Fi, LeetCode..." />
        </div>
        <div className="grid grid-2" style={{ gap: 10 }}>
          <div className="field">
            <label className="label">Amount ({currency})</label>
            <input className="input" type="number" value={rAmount} onChange={(e) => setRAmount(e.target.value)} />
          </div>
          <div className="field">
            <label className="label">Due day (1–28)</label>
            <input className="input" type="number" min="1" max="28" value={rDay} onChange={(e) => setRDay(e.target.value)} />
          </div>
        </div>
        <div className="grid grid-2" style={{ gap: 10 }}>
          <div className="field">
            <label className="label">Source</label>
            <DropdownSelect
              ariaLabel="Recurring bill source"
              value={rSource}
              options={Array.from(new Set([...PAYMENT_SOURCES, ...metrics.sources]))}
              onChange={setRSource}
              allowCustom
              customPlaceholder="UPI, Cash, HDFC Bank..."
            />
          </div>
          <div className="field">
            <label className="label">Category</label>
            <DropdownSelect ariaLabel="Recurring bill category" value={rCat} options={EXPENSE_CATS} onChange={setRCat} />
          </div>
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => setRecModal(false)}>Cancel</button>
          <button className="btn btn-primary" onClick={addRecurring} disabled={busy || !rTitle.trim() || !(Number(rAmount) > 0) || !rSource.trim()}>Save bill</button>
        </div>
      </Modal>
    </div>
  );
}
