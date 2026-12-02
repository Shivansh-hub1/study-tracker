import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TextInput, Alert, TouchableOpacity } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { TABULAR } from "../theme";
import {
  BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState, ProgressBar, SectionTitle, StatTile,
} from "../ui";

const EXPENSE_CATS = ["Books", "Courses", "Exams", "Gear", "Hostel/Food", "Other"] as const;

const CAT_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  Books: "book-outline",
  Courses: "school-outline",
  Exams: "document-text-outline",
  Gear: "laptop-outline",
  "Hostel/Food": "cafe-outline",
  Other: "pricetag-outline",
};

function fmtMoney(n: number, sym: string): string {
  const v = Math.round((Number(n) || 0) * 100) / 100;
  return `${sym}${Number.isInteger(v) ? v : v.toFixed(2)}`;
}

export function ExpensesScreen() {
  const { theme, uiPrefs } = useApp();
  const [expenses, setExpenses] = useState<any[]>([]);
  const [filterCat, setFilterCat] = useState<string>("All");
  const [loading, setLoading] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<string>("Books");
  const [spentAt, setSpentAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api<{ expenses: any[] }>("/api/expenses");
      setExpenses(res.expenses || []);
    } catch (e: any) {
      Alert.alert("Sync error", e?.message || "Could not load expenses");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const addExpense = async () => {
    const num = Number(amount);
    if (!title.trim()) {
      Alert.alert("Missing title", "Enter what you spent on.");
      return;
    }
    if (!Number.isFinite(num) || num <= 0) {
      Alert.alert("Invalid amount", "Enter a positive amount.");
      return;
    }
    setSaving(true);
    try {
      await api("/api/expenses", {
        method: "POST",
        body: JSON.stringify({
          title: title.trim(),
          amount: num,
          category,
          spent_at: /^\d{4}-\d{2}-\d{2}$/.test(spentAt) ? spentAt : new Date().toISOString().slice(0, 10),
          notes: notes.trim(),
        }),
      });
      setModalOpen(false);
      setTitle("");
      setAmount("");
      setNotes("");
      await load();
    } catch (e: any) {
      Alert.alert("Save failed", e?.message || "Could not save expense");
    } finally {
      setSaving(false);
    }
  };

  const deleteExpense = (item: any) => {
    Alert.alert("Delete expense?", `Remove "${item.title}" (${fmtMoney(item.amount, uiPrefs.currency)})?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await api(`/api/expenses/${item.id}`, { method: "DELETE" });
            await load();
          } catch (e: any) {
            Alert.alert("Delete failed", e?.message || "Could not delete expense");
          }
        },
      },
    ]);
  };

  const sym = uiPrefs.currency || "₹";
  const todayStr = new Date().toISOString().slice(0, 10);
  const monthPrefix = todayStr.slice(0, 7);

  const monthExpenses = expenses.filter((e) => String(e.spent_at || "").startsWith(monthPrefix));
  const monthTotal = monthExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const todayTotal = expenses.filter((e) => e.spent_at === todayStr).reduce((s, e) => s + (Number(e.amount) || 0), 0);
  const budget = Math.max(1, uiPrefs.monthlyBudget || 5000);
  const budgetRatio = monthTotal / budget;
  const remaining = budget - monthTotal;

  const byCategory = EXPENSE_CATS.map((c) => ({
    cat: c,
    total: monthExpenses.filter((e) => e.category === c).reduce((s, e) => s + (Number(e.amount) || 0), 0),
  })).filter((x) => x.total > 0).sort((a, b) => b.total - a.total);

  const visible = filterCat === "All" ? expenses : expenses.filter((e) => e.category === filterCat);

  const inputStyle = {
    backgroundColor: theme.surface,
    borderColor: theme.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    color: theme.text,
    fontSize: 14.5,
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 13, paddingBottom: 36 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
    >
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile label="THIS MONTH" value={fmtMoney(monthTotal, sym)} sub={`${monthExpenses.length} entries`} icon="wallet" color={theme.accent} />
        <StatTile label="TODAY" value={fmtMoney(todayTotal, sym)} sub={todayStr.slice(5)} icon="today" color={theme.success} />
      </View>

      <Card elevated>
        <SectionTitle
          title="Monthly Budget"
          right={
            <BadgePill
              label={remaining >= 0 ? `${fmtMoney(remaining, sym)} left` : `Over ${fmtMoney(-remaining, sym)}`}
              tone={budgetRatio > 1 ? "danger" : budgetRatio > 0.8 ? "warn" : "success"}
            />
          }
        />
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
          <Text style={[{ color: theme.text, fontWeight: "700", fontSize: 13.5 }, TABULAR]}>
            {fmtMoney(monthTotal, sym)} / {fmtMoney(budget, sym)}
          </Text>
          <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{Math.round(budgetRatio * 100)}%</Text>
        </View>
        <ProgressBar
          ratio={budgetRatio}
          color={budgetRatio > 1 ? theme.danger : budgetRatio > 0.8 ? theme.warn : theme.success}
          height={9}
        />
        <Btn
          label="Add Expense"
          variant="primary"
          icon={<Ionicons name="add-circle-outline" size={18} color={theme.onAccent} />}
          onPress={() => setModalOpen(true)}
          style={{ marginTop: 12 }}
        />
      </Card>

      {byCategory.length > 0 && (
        <Card>
          <SectionTitle title="Monthly Split by Category" />
          <View style={{ gap: 9 }}>
            {byCategory.map((row) => (
              <View key={row.cat}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name={CAT_ICON[row.cat] || "pricetag-outline"} size={14} color={theme.accentText} />
                    <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600" }}>{row.cat}</Text>
                  </View>
                  <Text style={[{ color: theme.muted, fontSize: 12.5 }, TABULAR]}>{fmtMoney(row.total, sym)}</Text>
                </View>
                <ProgressBar ratio={row.total / Math.max(1, monthTotal)} color={theme.accent} height={6} />
              </View>
            ))}
          </View>
        </Card>
      )}

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {["All", ...EXPENSE_CATS].map((c) => (
          <Chip key={c} label={c} active={filterCat === c} onPress={() => setFilterCat(c)} />
        ))}
      </ScrollView>

      <Card>
        <SectionTitle title="Expense History" right={<Text style={{ color: theme.muted, fontSize: 12 }}>{visible.length} total</Text>} />
        {!visible.length ? (
          <EmptyState icon="receipt-outline" title="No expenses logged" hint="Track books, exam fees, courses, and study gear synced to your account." />
        ) : (
          <View style={{ gap: 8 }}>
            {visible.map((e) => (
              <View
                key={e.id}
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
                <View style={{ width: 38, height: 38, borderRadius: 10, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={CAT_ICON[e.category] || "pricetag-outline"} size={18} color={theme.accentText} />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }} numberOfLines={1}>{e.title}</Text>
                  <Text style={[{ color: theme.muted, fontSize: 11.5, marginTop: 1 }, TABULAR]} numberOfLines={1}>
                    {e.category} · {e.spent_at}{e.notes ? ` · ${e.notes}` : ""}
                  </Text>
                </View>
                <Text style={[{ color: theme.text, fontWeight: "800", fontSize: 14 }, TABULAR]}>{fmtMoney(e.amount, sym)}</Text>
                <TouchableOpacity onPress={() => deleteExpense(e)} hitSlop={8} style={{ padding: 4 }}>
                  <Ionicons name="trash-outline" size={16} color={theme.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </View>
        )}
      </Card>

      <BottomSheetModal visible={modalOpen} title="Log Study Expense" onClose={() => setModalOpen(false)}>
        <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>TITLE</Text>
        <TextInput
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Gate Test Series, Clean Code book"
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />

        <View style={{ flexDirection: "row", gap: 10 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>AMOUNT ({sym})</Text>
            <TextInput
              value={amount}
              onChangeText={setAmount}
              keyboardType="decimal-pad"
              placeholder="499"
              placeholderTextColor={theme.muted}
              style={inputStyle}
            />
          </View>
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>DATE (YYYY-MM-DD)</Text>
            <TextInput
              value={spentAt}
              onChangeText={setSpentAt}
              placeholder="2026-12-02"
              placeholderTextColor={theme.muted}
              style={inputStyle}
            />
          </View>
        </View>

        <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>CATEGORY</Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {EXPENSE_CATS.map((c) => (
            <Chip key={c} label={c} active={category === c} onPress={() => setCategory(c)} />
          ))}
        </View>

        <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700" }}>NOTES (OPTIONAL)</Text>
        <TextInput
          value={notes}
          onChangeText={setNotes}
          placeholder="Merchant, course link, or split note"
          placeholderTextColor={theme.muted}
          style={inputStyle}
        />

        <Btn label="Save Expense" variant="primary" busy={saving} onPress={addExpense} />
      </BottomSheetModal>
    </ScrollView>
  );
}
