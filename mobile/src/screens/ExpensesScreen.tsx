import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TextInput, Alert, TouchableOpacity, Share } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import {
  EXPENSE_CATS, INCOME_CATS, INCOME_SOURCES, PAYMENT_SOURCES, EntryType, summarizeEntries, toExpensesCsv,
} from "../../../lib/expenses";
import { useApp } from "../context";
import { api } from "../api";
import { useSWR } from "../swr";
import { TABULAR } from "../theme";
import {
  BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState, FocusLogo,
  ProgressBar, ScreenHeader, SectionTitle, SegmentedControl, StatTile,
} from "../ui";

const CAT_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  Books: "book-outline",
  Courses: "school-outline",
  Exams: "document-text-outline",
  Gear: "laptop-outline",
  "Hostel/Food": "cafe-outline",
  Transport: "bus-outline",
  Subscriptions: "card-outline",
  Allowance: "gift-outline",
  Salary: "briefcase-outline",
  Freelance: "code-slash-outline",
  Scholarship: "ribbon-outline",
  Refund: "refresh-circle-outline",
  Gift: "sparkles-outline",
  Other: "pricetag-outline",
};

function fmtMoney(n: number, sym: string): string {
  const neg = n < 0;
  const v = Math.round(Math.abs(Number(n) || 0) * 100) / 100;
  const s = `${sym}${Number.isInteger(v) ? v : v.toFixed(2)}`;
  return neg ? `-${s}` : s;
}

function isoDateOffset(daysAgo: number): string {
  const d = new Date();
  d.setDate(d.getDate() - daysAgo);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function ExpensesScreen() {
  const { theme, uiPrefs, syncServerSettings, syncTick } = useApp();
  const expSwr = useSWR<{ expenses: any[] }>("expenses", () => api<{ expenses: any[] }>("/api/expenses"), { syncTick });
  const recSwr = useSWR<{ recurring: any[] }>("recurring", () => api<{ recurring: any[] }>("/api/expenses/recurring"), { syncTick });
  const entries = expSwr.data?.expenses || [];
  const recurring = recSwr.data?.recurring || [];
  const loading = expSwr.isLoading;
  const [view, setView] = useState<"tracker" | "analysis">("tracker");
  const [scope, setScope] = useState<"month" | "all">("month");

  // Filters
  const [typeFilter, setTypeFilter] = useState<"all" | EntryType>("all");
  const [sourceFilter, setSourceFilter] = useState<string>("All");
  const [query, setQuery] = useState("");

  // Analysis inspection state
  const [selMonthIdx, setSelMonthIdx] = useState<number>(5);
  const [selDayIdx, setSelDayIdx] = useState<number>(13);

  // Add / Edit modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [entryType, setEntryType] = useState<EntryType>("expense");
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [source, setSource] = useState("UPI");
  const [toSource, setToSource] = useState("Cash");
  const [category, setCategory] = useState("Books");
  const [spentAt, setSpentAt] = useState(() => isoDateOffset(0));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  // Recurring bill modal state
  const [recOpen, setRecOpen] = useState(false);
  const [recTitle, setRecTitle] = useState("");
  const [recAmount, setRecAmount] = useState("");
  const [recSource, setRecSource] = useState("UPI");
  const [recCategory, setRecCategory] = useState("Subscriptions");
  const [recDueDay, setRecDueDay] = useState("1");
  const [recSaving, setRecSaving] = useState(false);

  const onRefresh = useCallback(async () => {
    await Promise.allSettled([expSwr.refresh(), recSwr.refresh(), syncServerSettings()]);
  }, [expSwr.refresh, recSwr.refresh, syncServerSettings]);

  const openModal = (kind: EntryType, existing?: any) => {
    if (existing) {
      const t: EntryType = existing.type === "income" ? "income" : existing.type === "transfer" ? "transfer" : "expense";
      const src = existing.source || (t === "income" ? "Bank" : "UPI");
      setEditingId(existing.id);
      setEntryType(t);
      setTitle(existing.title || "");
      setAmount(String(existing.amount || ""));
      setSource(src);
      setToSource(existing.to_source || (src === "Cash" ? "Bank" : "Cash"));
      setCategory(existing.category || (t === "income" ? "Allowance" : t === "transfer" ? "Transfer" : "Books"));
      setSpentAt(existing.spent_at || isoDateOffset(0));
      setNotes(existing.notes || "");
    } else {
      const defSrc = kind === "income" || kind === "transfer" ? "Bank" : "UPI";
      setEditingId(null);
      setEntryType(kind);
      setTitle("");
      setAmount("");
      setSource(defSrc);
      setToSource("Cash");
      setCategory(kind === "income" ? "Allowance" : kind === "transfer" ? "Transfer" : "Books");
      setSpentAt(isoDateOffset(0));
      setNotes("");
    }
    setModalOpen(true);
  };

  const switchModalType = (t: EntryType) => {
    setEntryType(t);
    setCategory(t === "income" ? "Allowance" : t === "transfer" ? "Transfer" : "Books");
    if (!editingId && (!source.trim() || source === "Bank" || source === "UPI")) {
      const nextSrc = t === "income" || t === "transfer" ? "Bank" : "UPI";
      setSource(nextSrc);
      if (toSource.toLowerCase() === nextSrc.toLowerCase()) setToSource("Cash");
    }
  };

  const saveEntry = async () => {
    const num = Number(amount);
    const cleanSource = source.trim() || (entryType === "income" || entryType === "transfer" ? "Bank" : "UPI");
    const cleanTo = toSource.trim();
    if (!Number.isFinite(num) || num <= 0) {
      Alert.alert("Invalid amount", "Enter a positive amount.");
      return;
    }
    if (entryType === "transfer") {
      if (!cleanTo) {
        Alert.alert("Destination needed", "Choose which wallet/source receives the transfer.");
        return;
      }
      if (cleanTo.toLowerCase() === cleanSource.toLowerCase()) {
        Alert.alert("Invalid transfer", "From and destination sources must be different.");
        return;
      }
    }
    const finalTitle = title.trim() || (entryType === "transfer" ? `${cleanSource} → ${cleanTo}` : `${cleanSource} (${category})`);
    setSaving(true);
    try {
      const payload = {
        type: entryType,
        title: finalTitle,
        amount: num,
        category: entryType === "transfer" ? "Transfer" : category,
        source: cleanSource,
        to_source: entryType === "transfer" ? cleanTo : "",
        spent_at: /^\d{4}-\d{2}-\d{2}$/.test(spentAt) ? spentAt : isoDateOffset(0),
        notes: notes.trim(),
      };
      const tempId = editingId || -Date.now();
      const res = editingId
        ? await api<{ expense?: any; _queued?: boolean }>(`/api/expenses/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) }, { queueOffline: true })
        : await api<{ expense?: any; _queued?: boolean }>("/api/expenses", { method: "POST", body: JSON.stringify(payload) }, { queueOffline: true, tempId });
      if (!res?._queued && res?.expense && res.expense.type !== entryType) {
        Alert.alert(
          "Server schema mismatch",
          `Saved "${payload.title}", but server returned type "${res.expense.type || "unknown"}". Please refresh once deployment finishes.`
        );
      }
      const nextEntry = res?.expense || {
        ...payload,
        id: tempId,
        created_at: new Date().toISOString(),
      };
      setModalOpen(false);
      expSwr.mutate((prev) => {
        const list = prev?.expenses || [];
        return {
          ...prev,
          expenses: editingId
            ? list.map((x: any) => (x.id === editingId ? { ...x, ...nextEntry } : x))
            : [nextEntry, ...list],
        };
      }, { revalidate: !res?._queued });
      if (res?._queued) Alert.alert("Saved Offline", "Transaction queued locally and will auto-sync when online.");
    } catch (e: any) {
      Alert.alert("Save failed", e?.message || "Could not save transaction");
    } finally {
      setSaving(false);
    }
  };

  const saveRecurring = async () => {
    const num = Number(recAmount);
    if (!recTitle.trim() || !Number.isFinite(num) || num <= 0) {
      Alert.alert("Invalid bill", "Enter a bill title and positive amount.");
      return;
    }
    setRecSaving(true);
    const tempId = -Date.now();
    try {
      const billPayload = {
        title: recTitle.trim(),
        amount: num,
        source: recSource.trim() || "UPI",
        category: recCategory,
        cadence: "monthly",
        due_day: Math.min(28, Math.max(1, Number(recDueDay) || 1)),
      };
      const res = await api<{ recurring?: any; _queued?: boolean }>("/api/expenses/recurring", {
        method: "POST",
        body: JSON.stringify(billPayload),
      }, { queueOffline: true, tempId });
      setRecOpen(false);
      setRecTitle("");
      setRecAmount("");
      const createdBill = res?.recurring || { id: tempId, ...billPayload, last_logged_at: null };
      recSwr.mutate((prev) => ({ ...prev, recurring: [createdBill, ...(prev?.recurring || [])] }), { revalidate: !res?._queued });
      if (res?._queued) Alert.alert("Saved Offline", "Recurring bill queued locally and will sync later.");
    } catch (e: any) {
      Alert.alert("Save failed", e?.message || "Could not add recurring bill");
    } finally {
      setRecSaving(false);
    }
  };

  const logRecurring = async (bill: any) => {
    if (Number(bill.id) < 0) {
      Alert.alert("Sync required", "Go online once so this new recurring bill syncs before logging it.");
      return;
    }
    const tempId = -Date.now();
    try {
      const today = isoDateOffset(0);
      const res = await api<{ expense?: any; _queued?: boolean }>("/api/expenses/recurring", {
        method: "POST",
        body: JSON.stringify({ action: "log", id: bill.id, spent_at: today }),
      }, { queueOffline: true, tempId });
      const logged = res?.expense || {
        id: tempId,
        type: "expense",
        title: bill.title,
        amount: bill.amount,
        category: bill.category || "Subscriptions",
        source: bill.source || "UPI",
        to_source: "",
        spent_at: today,
        notes: "",
        created_at: new Date().toISOString(),
      };
      expSwr.mutate((prev) => ({ ...prev, expenses: [logged, ...(prev?.expenses || [])] }), { revalidate: !res?._queued });
      recSwr.mutate((prev) => ({
        ...prev,
        recurring: (prev?.recurring || []).map((r: any) => (r.id === bill.id ? { ...r, last_logged_at: today } : r)),
      }), { revalidate: !res?._queued });
    } catch (e: any) {
      Alert.alert("Failed to log", e?.message || "Could not log recurring bill");
    }
  };

  const deleteRecurring = (bill: any) => {
    Alert.alert("Remove recurring bill?", `Stop tracking "${bill.title}"?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Remove",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await api<{ _queued?: boolean }>(`/api/expenses/recurring/${bill.id}`, { method: "DELETE" }, { queueOffline: true });
            recSwr.mutate((prev) => ({
              ...prev,
              recurring: (prev?.recurring || []).filter((x: any) => x.id !== bill.id),
            }), { revalidate: !res?._queued });
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Could not remove recurring bill");
          }
        },
      },
    ]);
  };

  const deleteEntry = (item: any) => {
    const sym = uiPrefs.currency || "₹";
    const prefix = item.type === "income" ? "+" : item.type === "transfer" ? "⇄ " : "-";
    Alert.alert(
      "Delete entry?",
      `Remove "${item.title}" (${prefix}${fmtMoney(item.amount, sym)})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const res = await api<{ _queued?: boolean }>(`/api/expenses/${item.id}`, { method: "DELETE" }, { queueOffline: true });
              expSwr.mutate((prev) => ({
                ...prev,
                expenses: (prev?.expenses || []).filter((x: any) => x.id !== item.id),
              }), { revalidate: !res?._queued });
            } catch (e: any) {
              Alert.alert("Delete failed", e?.message || "Could not delete entry");
            }
          },
        },
      ]
    );
  };

  const sym = uiPrefs.currency || "₹";
  const todayStr = isoDateOffset(0);
  const monthPrefix = todayStr.slice(0, 7);

  const metrics = useMemo(() => {
    const norm = entries.map((e) => ({
      ...e,
      type: (e.type === "income" ? "income" : e.type === "transfer" ? "transfer" : "expense") as EntryType,
      source: String(e.source || "UPI").trim() || "UPI",
      to_source: String(e.to_source || "").trim(),
      amount: Number(e.amount) || 0,
    }));
    const scoped = scope === "month"
      ? norm.filter((e) => String(e.spent_at || "").startsWith(monthPrefix))
      : norm;

    const sumType = (list: typeof norm, kind: EntryType) =>
      list.filter((e) => e.type === kind).reduce((s, e) => s + e.amount, 0);

    const base = summarizeEntries(scoped);
    const allSummary = summarizeEntries(norm);

    const added = base.totalIncome;
    const spent = base.totalExpense;
    const net = base.balance;
    const allNet = allSummary.balance;
    const bySource = base.bySource;

    const monthSpent = norm
      .filter((e) => e.type === "expense" && String(e.spent_at || "").startsWith(monthPrefix))
      .reduce((s, e) => s + e.amount, 0);
    const todaySpent = norm
      .filter((e) => e.type === "expense" && e.spent_at === todayStr)
      .reduce((s, e) => s + e.amount, 0);

    const dayOfMonth = Math.max(1, new Date().getDate());
    const dailyAvgSpend = monthSpent / dayOfMonth;
    const savingsRate = added > 0 ? Math.round(((added - spent) / added) * 100) : null;

    const allSources = Array.from(new Set(norm.flatMap((e) => [e.source, e.to_source]).filter(Boolean)));

    const groupByCat = (kind: EntryType) => {
      const m = new Map<string, number>();
      for (const e of scoped) {
        if (e.type !== kind) continue;
        const c = e.category || "Other";
        m.set(c, (m.get(c) || 0) + e.amount);
      }
      return Array.from(m.entries())
        .map(([cat, total]) => ({ cat, total }))
        .sort((a, b) => b.total - a.total);
    };

    // Last 6 months cashflow
    const now = new Date();
    const monthly = Array.from({ length: 6 }, (_, idx) => {
      const d = new Date(now.getFullYear(), now.getMonth() - (5 - idx), 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = d.toLocaleString("en", { month: "short" });
      const rows = norm.filter((e) => String(e.spent_at || "").startsWith(ym));
      const inc = sumType(rows, "income");
      const exp = sumType(rows, "expense");
      return { ym, label, inc, exp, net: inc - exp };
    });

    // Last 14 days cashflow
    const daily14 = Array.from({ length: 14 }, (_, idx) => {
      const ds = isoDateOffset(13 - idx);
      const rows = norm.filter((e) => e.spent_at === ds);
      return { date: ds, inc: sumType(rows, "income"), exp: sumType(rows, "expense") };
    });

    const topExpenses = scoped
      .filter((e) => e.type === "expense")
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 5);

    return {
      norm, scoped, added, spent, net, allNet,
      monthSpent, todaySpent, dailyAvgSpend, savingsRate,
      bySource, allSources,
      expenseCats: groupByCat("expense"),
      incomeCats: groupByCat("income"),
      monthly, daily14, topExpenses,
    };
  }, [entries, monthPrefix, scope, todayStr]);

  const budget = Math.max(1, uiPrefs.monthlyBudget || 5000);
  const budgetRatio = metrics.monthSpent / budget;
  const budgetLeft = budget - metrics.monthSpent;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return metrics.norm.filter((e) => {
      if (scope === "month" && !String(e.spent_at || "").startsWith(monthPrefix)) return false;
      if (typeFilter !== "all" && e.type !== typeFilter) return false;
      if (sourceFilter !== "All" && e.source !== sourceFilter && e.to_source !== sourceFilter) return false;
      if (q && !`${e.title} ${e.source} ${e.to_source || ""} ${e.category} ${e.notes || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [metrics.norm, monthPrefix, query, scope, sourceFilter, typeFilter]);

  const exportCsv = async () => {
    if (!filtered.length) {
      Alert.alert("Nothing to export", "Add transactions first or clear your active filters.");
      return;
    }
    try {
      await Share.share({
        title: "FocusFlow Expenses CSV",
        message: toExpensesCsv(filtered),
      });
    } catch (e: any) {
      Alert.alert("Export failed", e?.message || "Could not share CSV");
    }
  };

  const modalSources = useMemo(() => {
    const presets: readonly string[] = entryType === "income" ? INCOME_SOURCES : PAYMENT_SOURCES;
    return Array.from(new Set([...presets, ...metrics.allSources, source, toSource].filter(Boolean)));
  }, [entryType, metrics.allSources, source, toSource]);

  const modalCats: readonly string[] = entryType === "income" ? INCOME_CATS : EXPENSE_CATS;

  const inputStyle = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
    color: theme.text,
    fontSize: 14.5,
  };

  const maxMonthlyVal = Math.max(1, ...metrics.monthly.flatMap((m) => [m.inc, m.exp]));
  const maxDailyVal = Math.max(1, ...metrics.daily14.flatMap((d) => [d.inc, d.exp]));
  const selMonth = metrics.monthly[Math.min(5, Math.max(0, selMonthIdx))];
  const selDay = metrics.daily14[Math.min(13, Math.max(0, selDayIdx))];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView
        style={{ flex: 1, backgroundColor: theme.bg }}
        contentContainerStyle={{ padding: 16, gap: 13, paddingBottom: 40 }}
        refreshControl={<RefreshControl refreshing={expSwr.isRefreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
      >
        <ScreenHeader left={<FocusLogo size={30} />} title="Expense Tracker" subtitle="Add money & expenses by source" />

        <SegmentedControl
        value={view}
        onChange={setView}
        options={[
          { id: "tracker", label: "Wallet & Entries" },
          { id: "analysis", label: "Full Analysis" },
        ]}
      />

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="This Month" active={scope === "month"} onPress={() => setScope("month")} />
          <Chip label="All Time" active={scope === "all"} onPress={() => setScope("all")} />
        </View>
        <BadgePill label={`Wallet ${fmtMoney(metrics.allNet, sym)}`} tone={metrics.allNet >= 0 ? "success" : "danger"} />
      </View>

      <Card elevated>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
          <View>
            <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.7 }}>
              {scope === "month" ? "MONTHLY NET CASHFLOW" : "OVERALL BALANCE"}
            </Text>
            <Text
              style={[
                { color: metrics.net >= 0 ? theme.text : theme.danger, fontSize: 28, fontWeight: "800", marginTop: 2 },
                TABULAR,
              ]}
            >
              {metrics.net > 0 ? `+${fmtMoney(metrics.net, sym)}` : fmtMoney(metrics.net, sym)}
            </Text>
          </View>
          <BadgePill
            label={metrics.savingsRate !== null ? `${metrics.savingsRate}% saved` : "No income"}
            tone={metrics.savingsRate !== null && metrics.savingsRate >= 20 ? "success" : "muted"}
          />
        </View>

        <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
          <View style={{ flex: 1, backgroundColor: theme.surface, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: theme.border }}>
            <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700" }}>MONEY ADDED</Text>
            <Text style={[{ color: theme.success, fontSize: 17, fontWeight: "800", marginTop: 2 }, TABULAR]}>
              +{fmtMoney(metrics.added, sym)}
            </Text>
          </View>
          <View style={{ flex: 1, backgroundColor: theme.surface, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: theme.border }}>
            <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700" }}>EXPENSES</Text>
            <Text style={[{ color: theme.danger, fontSize: 17, fontWeight: "800", marginTop: 2 }, TABULAR]}>
              -{fmtMoney(metrics.spent, sym)}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
          <Btn
            label="+ Add Money"
            variant="tonal"
            icon={<Ionicons name="arrow-down-circle-outline" size={17} color={theme.success} />}
            onPress={() => openModal("income")}
            style={{ flex: 1, backgroundColor: `${theme.success}1e`, borderColor: `${theme.success}66` }}
            textStyle={{ color: theme.success }}
          />
          <Btn
            label="- Add Expense"
            variant="primary"
            icon={<Ionicons name="arrow-up-circle-outline" size={17} color={theme.onAccent} />}
            onPress={() => openModal("expense")}
            style={{ flex: 1 }}
          />
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 8 }}>
          <Btn
            label="⇄ Transfer"
            variant="tonal"
            icon={<Ionicons name="swap-horizontal-outline" size={16} color={theme.accentText} />}
            onPress={() => openModal("transfer")}
            style={{ flex: 1 }}
          />
          <Btn
            label="Export CSV"
            variant="ghost"
            icon={<Ionicons name="share-outline" size={16} color={theme.text} />}
            onPress={exportCsv}
            style={{ flex: 1 }}
          />
        </View>
      </Card>

      {view === "tracker" ? (
        <>
          {metrics.bySource.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9 }}>
              {metrics.bySource.map((src) => {
                const active = sourceFilter === src.source;
                const xferNet = (src.transferredIn || 0) - (src.transferredOut || 0);
                return (
                  <TouchableOpacity
                    key={src.source}
                    activeOpacity={0.8}
                    onPress={() => setSourceFilter(active ? "All" : src.source)}
                    style={{
                      minWidth: 128,
                      backgroundColor: active ? theme.accentSoft : theme.card,
                      borderColor: active ? theme.accent : theme.border,
                      borderWidth: active ? 1.5 : 1,
                      borderRadius: 14,
                      padding: 11,
                      gap: 3,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <Text style={{ color: theme.text, fontWeight: "800", fontSize: 13 }} numberOfLines={1}>{src.source}</Text>
                      <Ionicons name="wallet-outline" size={13} color={active ? theme.accentText : theme.muted} />
                    </View>
                    <Text style={[{ color: src.net >= 0 ? theme.success : theme.danger, fontWeight: "800", fontSize: 15 }, TABULAR]}>
                      {src.net >= 0 ? `+${fmtMoney(src.net, sym)}` : fmtMoney(src.net, sym)}
                    </Text>
                    <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>
                      +{fmtMoney(src.added, sym)} · -{fmtMoney(src.spent, sym)}
                    </Text>
                    {xferNet !== 0 && (
                      <Text style={[{ color: theme.accentText, fontSize: 10, fontWeight: "700" }, TABULAR]}>
                        ⇄ {xferNet > 0 ? `+${fmtMoney(xferNet, sym)}` : fmtMoney(xferNet, sym)}
                      </Text>
                    )}
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          )}
          <Card>
            <SectionTitle
              title="Monthly Expense Budget"
              right={
                <BadgePill
                  label={budgetLeft >= 0 ? `${fmtMoney(budgetLeft, sym)} left` : `Over ${fmtMoney(-budgetLeft, sym)}`}
                  tone={budgetRatio > 1 ? "danger" : budgetRatio > 0.8 ? "warn" : "success"}
                />
              }
            />
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
              <Text style={[{ color: theme.text, fontWeight: "700", fontSize: 13 }, TABULAR]}>
                {fmtMoney(metrics.monthSpent, sym)} / {fmtMoney(budget, sym)}
              </Text>
              <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{Math.round(budgetRatio * 100)}%</Text>
            </View>
            <ProgressBar
              ratio={budgetRatio}
              color={budgetRatio > 1 ? theme.danger : budgetRatio > 0.8 ? theme.warn : theme.success}
              height={8}
            />
          </Card>

          <Card>
            <SectionTitle
              title="Recurring Bills"
              right={
                <TouchableOpacity onPress={() => setRecOpen(true)} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name="add-circle-outline" size={16} color={theme.accentText} />
                  <Text style={{ color: theme.accentText, fontWeight: "700", fontSize: 12 }}>Add Bill</Text>
                </TouchableOpacity>
              }
            />
            {!recurring.length ? (
              <Text style={{ color: theme.muted, fontSize: 12 }}>No recurring bills yet. Save subscriptions or hostel rent for 1-tap monthly logging.</Text>
            ) : (
              <View style={{ gap: 8 }}>
                {recurring.map((b) => (
                  <View
                    key={b.id}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                      backgroundColor: theme.surface,
                      borderRadius: 12,
                      padding: 10,
                      borderWidth: 1,
                      borderColor: theme.border,
                    }}
                  >
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }} numberOfLines={1}>{b.title}</Text>
                      <Text style={[{ color: theme.muted, fontSize: 11, marginTop: 1 }, TABULAR]} numberOfLines={1}>
                        {fmtMoney(b.amount, sym)} · {b.source} · Day {b.due_day}{b.last_logged_at ? ` · Logged ${b.last_logged_at}` : ""}
                      </Text>
                    </View>
                    <TouchableOpacity
                      onPress={() => logRecurring(b)}
                      style={{ backgroundColor: theme.accentSoft, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, borderWidth: 1, borderColor: `${theme.accent}55` }}
                    >
                      <Text style={{ color: theme.accentText, fontWeight: "700", fontSize: 11.5 }}>1-Tap Log</Text>
                    </TouchableOpacity>
                    <TouchableOpacity onPress={() => deleteRecurring(b)} hitSlop={8} style={{ padding: 4 }}>
                      <Ionicons name="trash-outline" size={15} color={theme.danger} />
                    </TouchableOpacity>
                  </View>
                ))}
              </View>
            )}
          </Card>

          {metrics.allSources.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Chip label="All Sources" active={sourceFilter === "All"} onPress={() => setSourceFilter("All")} />
              {metrics.allSources.map((src) => (
                <Chip key={src} label={src} icon="wallet-outline" active={sourceFilter === src} onPress={() => setSourceFilter(src)} />
              ))}
            </ScrollView>
          )}

          <Card>
            <SectionTitle title="Transactions" right={<Text style={{ color: theme.muted, fontSize: 12 }}>{filtered.length} entries</Text>} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
              <Chip label="All" active={typeFilter === "all"} onPress={() => setTypeFilter("all")} />
              <Chip label="Expenses" active={typeFilter === "expense"} onPress={() => setTypeFilter("expense")} />
              <Chip label="Money Added" active={typeFilter === "income"} onPress={() => setTypeFilter("income")} />
              <Chip label="Transfers" active={typeFilter === "transfer"} onPress={() => setTypeFilter("transfer")} />
            </ScrollView>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search title, source, category, notes..."
              placeholderTextColor={theme.muted}
              style={[inputStyle, { marginBottom: 12 }]}
            />

            {!filtered.length ? (
              <EmptyState icon="receipt-outline" title="No matching entries" hint="Tap '+ Add Money', '- Add Expense', or '⇄ Transfer' above." />
            ) : (
              <View style={{ gap: 8 }}>
                {filtered.map((e) => {
                  const isInc = e.type === "income";
                  const isXfer = e.type === "transfer";
                  return (
                    <TouchableOpacity
                      key={e.id}
                      activeOpacity={0.78}
                      onPress={() => openModal(e.type, e)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 10,
                        backgroundColor: theme.surface,
                        borderRadius: 12,
                        padding: 10,
                        borderWidth: 1,
                        borderColor: theme.border,
                      }}
                    >
                      <View
                        style={{
                          width: 38, height: 38, borderRadius: 10,
                          backgroundColor: isInc ? `${theme.success}22` : theme.accentSoft,
                          alignItems: "center", justifyContent: "center",
                        }}
                      >
                        <Ionicons
                          name={isXfer ? "swap-horizontal-outline" : CAT_ICON[e.category] || (isInc ? "arrow-down-circle-outline" : "pricetag-outline")}
                          size={18}
                          color={isInc ? theme.success : theme.accentText}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }} numberOfLines={1}>{e.title}</Text>
                        <Text style={[{ color: theme.muted, fontSize: 11.5, marginTop: 1 }, TABULAR]} numberOfLines={1}>
                          {isXfer ? `${e.source} → ${e.to_source || "?"} · ${e.spent_at}` : `${e.source} · ${e.category} · ${e.spent_at}`}{e.notes ? ` · ${e.notes}` : ""}
                        </Text>
                      </View>
                      <Text
                        style={[
                          { color: isInc ? theme.success : isXfer ? theme.accentText : theme.text, fontWeight: "800", fontSize: 14 },
                          TABULAR,
                        ]}
                      >
                        {isInc ? `+${fmtMoney(e.amount, sym)}` : isXfer ? `⇄ ${fmtMoney(e.amount, sym)}` : `-${fmtMoney(e.amount, sym)}`}
                      </Text>
                      <TouchableOpacity onPress={() => deleteEntry(e)} hitSlop={8} style={{ padding: 4 }}>
                        <Ionicons name="trash-outline" size={16} color={theme.danger} />
                      </TouchableOpacity>
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </Card>
        </>
      ) : (
        <>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <StatTile label="TODAY SPENT" value={fmtMoney(metrics.todaySpent, sym)} sub={todayStr.slice(5)} icon="today" color={theme.warn} />
            <StatTile label="DAILY AVG" value={fmtMoney(metrics.dailyAvgSpend, sym)} sub="This month" icon="pulse" color={theme.accent} />
          </View>

          <Card>
            <SectionTitle title="Cashflow by Source (Wallets & Streams)" right={<BadgePill label={`${metrics.bySource.length} sources`} tone="accent" />} />
            {!metrics.bySource.length ? (
              <EmptyState icon="wallet-outline" title="No source activity" hint="Add money or expenses with a source like UPI, Cash, Bank, or Scholarship." />
            ) : (
              <View style={{ gap: 11 }}>
                {metrics.bySource.map((row) => {
                  const totalIn = row.added + (row.transferredIn || 0);
                  const totalOut = row.spent + (row.transferredOut || 0);
                  const totalFlow = Math.max(1, totalIn + totalOut);
                  return (
                    <View
                      key={row.source}
                      style={{
                        backgroundColor: theme.surface,
                        borderRadius: 12,
                        padding: 11,
                        borderWidth: 1,
                        borderColor: theme.border,
                        gap: 6,
                      }}
                    >
                      <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                          <Ionicons name="wallet-outline" size={15} color={theme.accentText} />
                          <Text style={{ color: theme.text, fontWeight: "800", fontSize: 14 }}>{row.source}</Text>
                          <Text style={{ color: theme.muted, fontSize: 11 }}>({row.count})</Text>
                        </View>
                        <Text
                          style={[
                            { color: row.net >= 0 ? theme.success : theme.danger, fontWeight: "800", fontSize: 13.5 },
                            TABULAR,
                          ]}
                        >
                          {row.net >= 0 ? `+${fmtMoney(row.net, sym)}` : fmtMoney(row.net, sym)} net
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
                        <Text style={[{ color: theme.success, fontSize: 12, fontWeight: "700" }, TABULAR]}>
                          In +{fmtMoney(row.added, sym)}
                        </Text>
                        {(row.transferredIn > 0 || row.transferredOut > 0) && (
                          <Text style={[{ color: theme.accentText, fontSize: 11.5, fontWeight: "700" }, TABULAR]}>
                            ⇄ +{fmtMoney(row.transferredIn, sym)} / -{fmtMoney(row.transferredOut, sym)}
                          </Text>
                        )}
                        <Text style={[{ color: theme.danger, fontSize: 12, fontWeight: "700" }, TABULAR]}>
                          Out -{fmtMoney(row.spent, sym)}
                        </Text>
                      </View>
                      <ProgressBar ratio={totalIn / totalFlow} color={theme.success} height={6} />
                    </View>
                  );
                })}
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle
              title="6-Month Added vs Spent"
              right={selMonth ? <BadgePill label={`${selMonth.label}: ${fmtMoney(selMonth.net, sym)}`} tone={selMonth.net >= 0 ? "success" : "danger"} /> : undefined}
            />
            <View style={{ flexDirection: "row", alignItems: "flex-end", height: 108, gap: 8, paddingTop: 10 }}>
              {metrics.monthly.map((m, idx) => {
                const incH = m.inc > 0 ? Math.max(6, Math.round((m.inc / maxMonthlyVal) * 86)) : 3;
                const expH = m.exp > 0 ? Math.max(6, Math.round((m.exp / maxMonthlyVal) * 86)) : 3;
                const active = selMonthIdx === idx;
                return (
                  <TouchableOpacity
                    key={m.ym}
                    onPress={() => setSelMonthIdx(idx)}
                    style={{
                      flex: 1, alignItems: "center", justifyContent: "flex-end",
                      backgroundColor: active ? theme.accentSoft : "transparent",
                      borderRadius: 8, paddingVertical: 4,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 3, height: 88 }}>
                      <View style={{ width: 10, height: incH, borderRadius: 3, backgroundColor: theme.success }} />
                      <View style={{ width: 10, height: expH, borderRadius: 3, backgroundColor: theme.danger }} />
                    </View>
                    <Text style={{ color: active ? theme.accentText : theme.muted, fontSize: 10.5, fontWeight: active ? "800" : "600", marginTop: 4 }}>
                      {m.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {selMonth && (
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 10, paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.border }}>
                <Text style={[{ color: theme.success, fontSize: 12, fontWeight: "700" }, TABULAR]}>+{fmtMoney(selMonth.inc, sym)} added</Text>
                <Text style={[{ color: theme.danger, fontSize: 12, fontWeight: "700" }, TABULAR]}>-{fmtMoney(selMonth.exp, sym)} spent</Text>
                <Text style={[{ color: theme.text, fontSize: 12, fontWeight: "700" }, TABULAR]}>Net {fmtMoney(selMonth.net, sym)}</Text>
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle
              title="14-Day Daily Cashflow"
              right={selDay ? <Text style={[{ color: theme.muted, fontSize: 11.5 }, TABULAR]}>{selDay.date.slice(5)} · +{fmtMoney(selDay.inc, sym)} / -{fmtMoney(selDay.exp, sym)}</Text> : undefined}
            />
            <View style={{ flexDirection: "row", alignItems: "flex-end", height: 84, gap: 4 }}>
              {metrics.daily14.map((d, idx) => {
                const incH = d.inc > 0 ? Math.max(5, Math.round((d.inc / maxDailyVal) * 72)) : 2;
                const expH = d.exp > 0 ? Math.max(5, Math.round((d.exp / maxDailyVal) * 72)) : 2;
                const active = selDayIdx === idx;
                return (
                  <TouchableOpacity
                    key={d.date}
                    onPress={() => setSelDayIdx(idx)}
                    style={{
                      flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%",
                      backgroundColor: active ? theme.accentSoft : "transparent", borderRadius: 4, paddingVertical: 2,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: 1.5 }}>
                      <View style={{ width: 4, height: incH, borderRadius: 2, backgroundColor: d.inc > 0 ? theme.success : theme.surfaceAlt }} />
                      <View style={{ width: 4, height: expH, borderRadius: 2, backgroundColor: d.exp > 0 ? theme.danger : theme.surfaceAlt }} />
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
              <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{metrics.daily14[0]?.date.slice(5)}</Text>
              <Text style={{ color: theme.muted, fontSize: 10.5 }}>Tap any day bar to inspect</Text>
              <Text style={[{ color: theme.accentText, fontSize: 10.5, fontWeight: "700" }, TABULAR]}>Today</Text>
            </View>
          </Card>

          <Card>
            <SectionTitle title="Expense Categories" />
            {!metrics.expenseCats.length ? (
              <EmptyState icon="pie-chart-outline" title="No expenses recorded" hint="Log expenses to inspect category shares." />
            ) : (
              <View style={{ gap: 10 }}>
                {metrics.expenseCats.map((row) => {
                  const pct = metrics.spent > 0 ? Math.round((row.total / metrics.spent) * 100) : 0;
                  return (
                    <View key={row.cat}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Ionicons name={CAT_ICON[row.cat] || "pricetag-outline"} size={14} color={theme.accentText} />
                          <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{row.cat}</Text>
                        </View>
                        <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>
                          {fmtMoney(row.total, sym)} ({pct}%)
                        </Text>
                      </View>
                      <ProgressBar ratio={row.total / Math.max(1, metrics.spent)} color={theme.accent} height={6} />
                    </View>
                  );
                })}
              </View>
            )}
          </Card>

          {metrics.incomeCats.length > 0 && (
            <Card>
              <SectionTitle title="Money Added Streams" />
              <View style={{ gap: 10 }}>
                {metrics.incomeCats.map((row) => {
                  const pct = metrics.added > 0 ? Math.round((row.total / metrics.added) * 100) : 0;
                  return (
                    <View key={row.cat}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                        <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{row.cat}</Text>
                        <Text style={[{ color: theme.success, fontSize: 12, fontWeight: "700" }, TABULAR]}>
                          +{fmtMoney(row.total, sym)} ({pct}%)
                        </Text>
                      </View>
                      <ProgressBar ratio={row.total / Math.max(1, metrics.added)} color={theme.success} height={6} />
                    </View>
                  );
                })}
              </View>
            </Card>
          )}

          {metrics.topExpenses.length > 0 && (
            <Card>
              <SectionTitle title="Top Biggest Expenses" />
              <View style={{ gap: 8 }}>
                {metrics.topExpenses.map((e, idx) => (
                  <View key={e.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 }}>
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600", flex: 1 }} numberOfLines={1}>
                      {idx + 1}. {e.title} ({e.source})
                    </Text>
                    <Text style={[{ color: theme.danger, fontSize: 13, fontWeight: "800" }, TABULAR]}>
                      {fmtMoney(e.amount, sym)}
                    </Text>
                  </View>
                ))}
              </View>
            </Card>
          )}
        </>
      )}

      <BottomSheetModal
        visible={modalOpen}
        scrollable
        title={editingId ? "Edit Transaction" : entryType === "income" ? "Add Money" : entryType === "transfer" ? "Transfer Between Sources" : "Add Expense"}
        onClose={() => setModalOpen(false)}
      >
        <SegmentedControl
          value={entryType}
          onChange={switchModalType}
          options={[
            { id: "expense", label: "Expense (-)" },
            { id: "income", label: "Money (+)" },
            { id: "transfer", label: "Transfer (⇄)" },
          ]}
        />

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: entryType === "income" ? `${theme.success}1a` : entryType === "transfer" ? theme.accentSoft : `${theme.danger}16`,
            borderColor: entryType === "income" ? `${theme.success}55` : entryType === "transfer" ? `${theme.accent}55` : `${theme.danger}44`,
            borderWidth: 1,
            borderRadius: 11,
            paddingHorizontal: 11,
            paddingVertical: 8,
          }}
        >
          <Ionicons
            name={entryType === "income" ? "arrow-down-circle" : entryType === "transfer" ? "swap-horizontal" : "arrow-up-circle"}
            size={16}
            color={entryType === "income" ? theme.success : entryType === "transfer" ? theme.accentText : theme.danger}
          />
          <Text style={{ color: entryType === "income" ? theme.success : entryType === "transfer" ? theme.accentText : theme.danger, fontSize: 12, fontWeight: "700", flex: 1 }}>
            {entryType === "income"
              ? "Adding Money (+): increases wallet balance & source"
              : entryType === "transfer"
              ? "Transfer (⇄): moves balance between sources without affecting total balance"
              : "Adding Expense (-): deducts from balance & monthly budget"}
          </Text>
        </View>

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>
          {entryType === "income" ? "RECEIVED INTO / SOURCE" : entryType === "transfer" ? "FROM SOURCE" : "PAID FROM SOURCE"}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {modalSources.map((src) => (
            <Chip key={src} label={src} icon="wallet-outline" active={source === src} onPress={() => setSource(src)} />
          ))}
        </ScrollView>
        <TextInput
          value={source}
          onChangeText={setSource}
          placeholder="Or enter source (e.g. HDFC Bank, GPay, Cash, Parents)"
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />

        {entryType === "transfer" && (
          <>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>TO DESTINATION SOURCE</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {modalSources.map((src) => (
                <Chip key={`to-${src}`} label={src} icon="arrow-forward-outline" active={toSource === src} onPress={() => setToSource(src)} />
              ))}
            </ScrollView>
            <TextInput
              value={toSource}
              onChangeText={setToSource}
              placeholder="Destination source (e.g. Cash, UPI, Bank)"
              placeholderTextColor={theme.muted}
              style={inputStyle}
            />
          </>
        )}

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>TITLE / DESCRIPTION</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={entryType === "income" ? "e.g. Monthly Allowance, Internship Stipend" : entryType === "transfer" ? "e.g. ATM withdrawal, UPI top-up" : "e.g. GATE Test Series, Clean Code book"}
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>AMOUNT ({sym})</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="500"
              placeholderTextColor={theme.muted}
              style={[inputStyle, TABULAR]}
            />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>DATE (YYYY-MM-DD)</Text>
            <TextInput
              value={spentAt}
              onChangeText={setSpentAt}
              placeholder={todayStr}
              placeholderTextColor={theme.muted}
              style={[inputStyle, TABULAR]}
            />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="Today" active={spentAt === isoDateOffset(0)} onPress={() => setSpentAt(isoDateOffset(0))} />
          <Chip label="Yesterday" active={spentAt === isoDateOffset(1)} onPress={() => setSpentAt(isoDateOffset(1))} />
        </View>

        {entryType !== "transfer" && (
          <>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>CATEGORY</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {modalCats.map((c) => (
                <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
              ))}
            </View>
          </>
        )}

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>NOTES (OPTIONAL)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional note or reference"
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />

        <Btn
          label={editingId ? "Update Entry" : entryType === "income" ? "Save Added Money" : entryType === "transfer" ? "Save Transfer" : "Save Expense"}
          variant="primary"
          busy={saving}
          onPress={saveEntry}
        />
      </BottomSheetModal>

      <BottomSheetModal visible={recOpen} scrollable title="Add Recurring Bill" onClose={() => setRecOpen(false)}>
        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>BILL / SUBSCRIPTION</Text>
        <TextInput
          value={recTitle}
          onChangeText={setRecTitle}
          placeholder="e.g. Hostel Rent, Spotify, Wi-Fi"
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>AMOUNT ({sym})</Text>
            <TextInput
              value={recAmount}
              onChangeText={setRecAmount}
              keyboardType="decimal-pad"
              placeholder="499"
              placeholderTextColor={theme.muted}
              style={[inputStyle, TABULAR]}
            />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>DUE DAY (1–28)</Text>
            <TextInput
              value={recDueDay}
              onChangeText={setRecDueDay}
              keyboardType="number-pad"
              placeholder="1"
              placeholderTextColor={theme.muted}
              style={[inputStyle, TABULAR]}
            />
          </View>
        </View>
        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>PAYMENT SOURCE</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {PAYMENT_SOURCES.map((s) => (
            <Chip key={`rec-${s}`} label={s} active={recSource === s} onPress={() => setRecSource(s)} />
          ))}
        </ScrollView>
        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>CATEGORY</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {EXPENSE_CATS.map((c) => (
            <Chip key={`rc-${c}`} label={c} active={recCategory === c} onPress={() => setRecCategory(c)} />
          ))}
        </View>
        <Btn label="Save Recurring Bill" variant="primary" busy={recSaving} onPress={saveRecurring} />
      </BottomSheetModal>
      </ScrollView>
    </SafeAreaView>
  );
}
