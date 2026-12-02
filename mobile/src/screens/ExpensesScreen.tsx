import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TextInput, Alert, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import {
  EXPENSE_CATS, INCOME_CATS, INCOME_SOURCES, PAYMENT_SOURCES, EntryType, summarizeEntries,
} from "../../../lib/expenses";
import { useApp } from "../context";
import { api } from "../api";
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
  const { theme, uiPrefs } = useApp();
  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [view, setView] = useState<"tracker" | "analysis">("tracker");
  const [scope, setScope] = useState<"month" | "all">("month");

  // Filters
  const [typeFilter, setTypeFilter] = useState<"all" | "expense" | "income">("all");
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
  const [category, setCategory] = useState("Books");
  const [spentAt, setSpentAt] = useState(() => isoDateOffset(0));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ expenses: any[] }>("/api/expenses");
      setEntries(res.expenses || []);
    } catch (e: any) {
      Alert.alert("Sync error", e?.message || "Could not load finances");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const openModal = (kind: EntryType, existing?: any) => {
    if (existing) {
      const t: EntryType = existing.type === "income" ? "income" : "expense";
      setEditingId(existing.id);
      setEntryType(t);
      setTitle(existing.title || "");
      setAmount(String(existing.amount || ""));
      setSource(existing.source || (t === "income" ? "Bank" : "UPI"));
      setCategory(existing.category || (t === "income" ? "Allowance" : "Books"));
      setSpentAt(existing.spent_at || isoDateOffset(0));
      setNotes(existing.notes || "");
    } else {
      setEditingId(null);
      setEntryType(kind);
      setTitle("");
      setAmount("");
      setSource(kind === "income" ? "Bank" : "UPI");
      setCategory(kind === "income" ? "Allowance" : "Books");
      setSpentAt(isoDateOffset(0));
      setNotes("");
    }
    setModalOpen(true);
  };

  const switchModalType = (t: EntryType) => {
    setEntryType(t);
    setCategory(t === "income" ? "Allowance" : "Books");
    if (!editingId && (!source.trim() || source === "Bank" || source === "UPI")) {
      setSource(t === "income" ? "Bank" : "UPI");
    }
  };

  const saveEntry = async () => {
    const num = Number(amount);
    const cleanSource = source.trim() || (entryType === "income" ? "Bank" : "UPI");
    const finalTitle = title.trim() || `${cleanSource} (${category})`;
    if (!Number.isFinite(num) || num <= 0) {
      Alert.alert("Invalid amount", "Enter a positive amount.");
      return;
    }
    setSaving(true);
    try {
      const payload = {
        type: entryType,
        title: finalTitle,
        amount: num,
        category,
        source: cleanSource,
        spent_at: /^\d{4}-\d{2}-\d{2}$/.test(spentAt) ? spentAt : isoDateOffset(0),
        notes: notes.trim(),
      };
      const res = editingId
        ? await api<{ expense?: any }>(`/api/expenses/${editingId}`, { method: "PATCH", body: JSON.stringify(payload) })
        : await api<{ expense?: any }>("/api/expenses", { method: "POST", body: JSON.stringify(payload) });
      if (res?.expense && res.expense.type !== entryType) {
        Alert.alert(
          "Server schema mismatch",
          `Saved "${payload.title}", but server returned type "${res.expense.type || "unknown"}". Please refresh once deployment finishes.`
        );
      }
      setModalOpen(false);
      await load();
    } catch (e: any) {
      Alert.alert("Save failed", e?.message || "Could not save transaction");
    } finally {
      setSaving(false);
    }
  };

  const deleteEntry = (item: any) => {
    const sym = uiPrefs.currency || "₹";
    Alert.alert(
      "Delete entry?",
      `Remove "${item.title}" (${item.type === "income" ? "+" : "-"}${fmtMoney(item.amount, sym)})?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await api(`/api/expenses/${item.id}`, { method: "DELETE" });
              await load();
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
      type: e.type === "income" ? "income" : "expense",
      source: String(e.source || "UPI").trim() || "UPI",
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

    const allSources = Array.from(new Set(norm.map((e) => e.source)));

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
      if (sourceFilter !== "All" && e.source !== sourceFilter) return false;
      if (q && !`${e.title} ${e.source} ${e.category} ${e.notes || ""}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [metrics.norm, monthPrefix, query, scope, sourceFilter, typeFilter]);

  const modalSources = useMemo(() => {
    const presets: readonly string[] = entryType === "income" ? INCOME_SOURCES : PAYMENT_SOURCES;
    return Array.from(new Set([...presets, ...metrics.allSources, source].filter(Boolean)));
  }, [entryType, metrics.allSources, source]);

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
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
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
      </Card>

      {view === "tracker" ? (
        <>
          {metrics.bySource.length > 0 && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 9 }}>
              {metrics.bySource.map((src) => {
                const active = sourceFilter === src.source;
                return (
                  <TouchableOpacity
                    key={src.source}
                    activeOpacity={0.8}
                    onPress={() => setSourceFilter(active ? "All" : src.source)}
                    style={{
                      minWidth: 124,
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
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
              <Chip label="All" active={typeFilter === "all"} onPress={() => setTypeFilter("all")} />
              <Chip label="Expenses" active={typeFilter === "expense"} onPress={() => setTypeFilter("expense")} />
              <Chip label="Money Added" active={typeFilter === "income"} onPress={() => setTypeFilter("income")} />
            </View>
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder="Search title, source, category, notes..."
              placeholderTextColor={theme.muted}
              style={[inputStyle, { marginBottom: 12 }]}
            />

            {!filtered.length ? (
              <EmptyState icon="receipt-outline" title="No matching entries" hint="Tap '+ Add Money' or '- Add Expense' above to record your cashflow with source." />
            ) : (
              <View style={{ gap: 8 }}>
                {filtered.map((e) => {
                  const isInc = e.type === "income";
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
                          name={CAT_ICON[e.category] || (isInc ? "arrow-down-circle-outline" : "pricetag-outline")}
                          size={18}
                          color={isInc ? theme.success : theme.accentText}
                        />
                      </View>
                      <View style={{ flex: 1, minWidth: 0 }}>
                        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }} numberOfLines={1}>{e.title}</Text>
                        <Text style={[{ color: theme.muted, fontSize: 11.5, marginTop: 1 }, TABULAR]} numberOfLines={1}>
                          {e.source} · {e.category} · {e.spent_at}{e.notes ? ` · ${e.notes}` : ""}
                        </Text>
                      </View>
                      <Text
                        style={[
                          { color: isInc ? theme.success : theme.text, fontWeight: "800", fontSize: 14 },
                          TABULAR,
                        ]}
                      >
                        {isInc ? `+${fmtMoney(e.amount, sym)}` : `-${fmtMoney(e.amount, sym)}`}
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
                  const totalFlow = Math.max(1, row.added + row.spent);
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
                      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        <Text style={[{ color: theme.success, fontSize: 12, fontWeight: "700" }, TABULAR]}>
                          In +{fmtMoney(row.added, sym)}
                        </Text>
                        <Text style={[{ color: theme.danger, fontSize: 12, fontWeight: "700" }, TABULAR]}>
                          Out -{fmtMoney(row.spent, sym)}
                        </Text>
                      </View>
                      <ProgressBar ratio={row.added / totalFlow} color={theme.success} height={6} />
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
        title={editingId ? "Edit Transaction" : entryType === "income" ? "Add Money" : "Add Expense"}
        onClose={() => setModalOpen(false)}
      >
        <SegmentedControl
          value={entryType}
          onChange={switchModalType}
          options={[
            { id: "expense", label: "Expense (-)" },
            { id: "income", label: "Add Money (+)" },
          ]}
        />

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            backgroundColor: entryType === "income" ? `${theme.success}1a` : `${theme.danger}16`,
            borderColor: entryType === "income" ? `${theme.success}55` : `${theme.danger}44`,
            borderWidth: 1,
            borderRadius: 11,
            paddingHorizontal: 11,
            paddingVertical: 8,
          }}
        >
          <Ionicons
            name={entryType === "income" ? "arrow-down-circle" : "arrow-up-circle"}
            size={16}
            color={entryType === "income" ? theme.success : theme.danger}
          />
          <Text style={{ color: entryType === "income" ? theme.success : theme.danger, fontSize: 12, fontWeight: "700", flex: 1 }}>
            {entryType === "income"
              ? "Adding Money (+): increases wallet balance & source"
              : "Adding Expense (-): deducts from balance & monthly budget"}
          </Text>
        </View>

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>
          {entryType === "income" ? "RECEIVED INTO / SOURCE" : "PAID FROM SOURCE"}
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

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>TITLE / DESCRIPTION</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder={entryType === "income" ? "e.g. Monthly Allowance, Internship Stipend" : "e.g. GATE Test Series, Clean Code book"}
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

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>CATEGORY</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {modalCats.map((c) => (
            <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>

        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700" }}>NOTES (OPTIONAL)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Optional note or reference"
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />

        <Btn
          label={editingId ? "Update Entry" : entryType === "income" ? "Save Added Money" : "Save Expense"}
          variant="primary"
          busy={saving}
          onPress={saveEntry}
        />
      </BottomSheetModal>
      </ScrollView>
    </SafeAreaView>
  );
}
