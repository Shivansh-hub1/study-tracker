import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, Modal, TextInput, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, tzOffsetMin } from "../api";
import { fmtMinutes, timeAgo } from "../theme";
import { Btn, Card, Chip, ProgressBar, SectionTitle, StatTile } from "../ui";

const GOAL_KINDS = [
  { id: "daily_minutes", label: "Daily min" },
  { id: "weekly_minutes", label: "Weekly min" },
  { id: "monthly_minutes", label: "Monthly min" },
  { id: "weekly_sessions", label: "Weekly sessions" },
] as const;

export function DashboardScreen() {
  const nav = useNavigation<any>();
  const { theme, user, flair, queuedCount, syncOffline } = useApp();
  const [dash, setDash] = useState<any>(null);
  const [smart, setSmart] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [freezeBusy, setFreezeBusy] = useState(false);

  const [goalModal, setGoalModal] = useState(false);
  const [gTitle, setGTitle] = useState("");
  const [gKind, setGKind] = useState<string>("daily_minutes");
  const [gTarget, setGTarget] = useState("120");
  const [gBusy, setGBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const off = tzOffsetMin();
      const [d, sp] = await Promise.all([
        api(`/api/dashboard?offset=${off}`),
        api(`/api/smart-plan?offset=${off}`).catch(() => null),
      ]);
      setDash(d);
      if (sp) setSmart(sp);
    } catch (e: any) {
      Alert.alert("Sync error", e?.message || "Could not load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggleFreeze = async () => {
    if (!dash) return;
    setFreezeBusy(true);
    try {
      const res = await api(`/api/streak?offset=${tzOffsetMin()}`, {
        method: "POST",
        body: JSON.stringify({ action: dash.frozenToday ? "unfreeze" : "freeze" }),
      });
      setDash((prev: any) => ({ ...prev, stock: res.stock, frozenToday: res.frozenToday }));
      await load();
    } catch (e: any) {
      Alert.alert("Streak Freeze", e?.message || "Cannot update freeze");
    } finally {
      setFreezeBusy(false);
    }
  };

  const addGoal = async () => {
    if (!gTitle.trim() || !(Number(gTarget) > 0)) return;
    setGBusy(true);
    try {
      await api("/api/goals", {
        method: "POST",
        body: JSON.stringify({ title: gTitle.trim(), kind: gKind, target: Number(gTarget) }),
      });
      setGoalModal(false);
      setGTitle("");
      await load();
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to add goal");
    } finally {
      setGBusy(false);
    }
  };

  const deleteGoal = (id: number) => {
    Alert.alert("Delete goal?", "Remove this target?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          await api(`/api/goals/${id}`, { method: "DELETE" });
          load();
        },
      },
    ]);
  };

  const stats = dash?.stats;
  const goalProgress = (g: any) => {
    if (!stats) return { cur: 0, label: `0/${g.target}` };
    if (g.kind === "daily_minutes") return { cur: stats.todayMin, label: `${fmtMinutes(stats.todayMin)} / ${fmtMinutes(g.target)}` };
    if (g.kind === "weekly_minutes") return { cur: stats.weekMin, label: `${fmtMinutes(stats.weekMin)} / ${fmtMinutes(g.target)}` };
    if (g.kind === "monthly_minutes") return { cur: stats.monthMin, label: `${fmtMinutes(stats.monthMin)} / ${fmtMinutes(g.target)}` };
    return { cur: stats.weekSessions, label: `${stats.weekSessions} / ${g.target} sessions` };
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 28 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View>
            <Text style={{ color: theme.text, fontSize: 22, fontWeight: "800" }}>
              {flair.avatar ? `${flair.avatar} ` : ""}Hi, {user?.name?.split(" ")[0] || "Learner"} {flair.pet || ""}
            </Text>
            <Text style={{ color: theme.muted, fontSize: 12.5 }}>
              {flair.title ? `${flair.title} · ` : ""}Level {stats?.level ?? 1} · {stats?.xpAvailable ?? 0} XP ready
            </Text>
          </View>
          <TouchableOpacity
            onPress={() => nav.navigate("Timer")}
            style={{ backgroundColor: theme.accent, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 5 }}
          >
            <Ionicons name="play" size={14} color="#fff" />
            <Text style={{ color: "#fff", fontWeight: "700", fontSize: 13 }}>Focus</Text>
          </TouchableOpacity>
        </View>

        {queuedCount > 0 && (
          <Card style={{ borderColor: theme.warn, backgroundColor: `${theme.warn}18` }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600", flex: 1 }}>
                {queuedCount} offline session(s) queued for sync
              </Text>
              <Btn
                label="Sync now"
                onPress={async () => {
                  const n = await syncOffline();
                  Alert.alert("Sync", `Synced ${n} session(s)`);
                  load();
                }}
                style={{ paddingVertical: 6, paddingHorizontal: 10 }}
              />
            </View>
          </Card>
        )}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <StatTile label="TODAY" value={fmtMinutes(stats?.todayMin || 0)} sub="Focus logged" color={theme.accent} />
          <StatTile label="STREAK" value={`${stats?.streak || 0}d`} sub={`${dash?.stock ?? 0} freeze(s)`} color={theme.warn} />
          <StatTile label="THIS WEEK" value={fmtMinutes(stats?.weekMin || 0)} sub={`${stats?.weekSessions || 0} sessions`} color={theme.success} />
        </View>

        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }}>
              Level {stats?.level ?? 1} Progress
            </Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>
              {stats ? `${stats.xpInto}/${stats.xpNeed} XP` : "—"}
            </Text>
          </View>
          <ProgressBar ratio={stats?.xpNeed ? stats.xpInto / stats.xpNeed : 0} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
            <Text style={{ color: theme.muted, fontSize: 12.5 }}>
              {dash?.frozenToday ? "Today is frozen ❄️" : `Streak freeze bank: ${dash?.stock ?? 0}`}
            </Text>
            <Btn
              label={dash?.frozenToday ? "Unfreeze Today" : "Freeze Today"}
              busy={freezeBusy}
              onPress={toggleFreeze}
              style={{ paddingVertical: 6, paddingHorizontal: 11 }}
              textStyle={{ fontSize: 12 }}
            />
          </View>
        </Card>

        {smart?.enabled !== false && (smart?.plan?.length || 0) > 0 && (
          <Card>
            <SectionTitle title="Smart Plan" />
            <View style={{ gap: 8 }}>
              {smart.plan.map((item: any, idx: number) => (
                <TouchableOpacity
                  key={idx}
                  onPress={() => nav.navigate(item.href === "/revision" ? "Roadmaps" : "Timer")}
                  style={{ flexDirection: "row", alignItems: "center", gap: 10, padding: 10, borderRadius: 12, backgroundColor: theme.surface }}
                >
                  <Ionicons
                    name={item.icon === "repeat" ? "repeat" : item.icon === "check" ? "checkmark-circle" : "flash"}
                    size={18}
                    color={theme.accent}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }}>{item.title}</Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }}>{item.sub}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.muted} />
                </TouchableOpacity>
              ))}
            </View>
          </Card>
        )}

        <Card>
          <SectionTitle
            title="Goals"
            right={
              <TouchableOpacity onPress={() => setGoalModal(true)}>
                <Text style={{ color: theme.accent, fontWeight: "700", fontSize: 13 }}>+ Add Goal</Text>
              </TouchableOpacity>
            }
          />
          {!dash?.goals?.length ? (
            <Text style={{ color: theme.muted, fontSize: 13 }}>No goals yet. Add a daily or weekly study target.</Text>
          ) : (
            <View style={{ gap: 12 }}>
              {dash.goals.map((g: any) => {
                const p = goalProgress(g);
                return (
                  <TouchableOpacity key={g.id} onLongPress={() => deleteGoal(g.id)}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                      <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }}>{g.title}</Text>
                      <Text style={{ color: theme.muted, fontSize: 12 }}>{p.label}</Text>
                    </View>
                    <ProgressBar ratio={p.cur / Math.max(1, g.target)} color={p.cur >= g.target ? theme.success : theme.accent} />
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </Card>

        <Card>
          <SectionTitle
            title="Recent Sessions"
            right={
              <TouchableOpacity onPress={() => nav.navigate("Tasks", { screenTab: "sessions" })}>
                <Text style={{ color: theme.accent, fontWeight: "700", fontSize: 13 }}>All</Text>
              </TouchableOpacity>
            }
          />
          {!dash?.sessions?.length ? (
            <Text style={{ color: theme.muted, fontSize: 13 }}>Start your first study session in the Focus tab.</Text>
          ) : (
            <View style={{ gap: 8 }}>
              {dash.sessions.map((se: any) => (
                <View key={se.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 6, borderBottomWidth: 0.5, borderBottomColor: theme.border }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
                    <View style={{ width: 9, height: 9, borderRadius: 9, backgroundColor: se.subject_color || theme.accent }} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }} numberOfLines={1}>
                        {se.subject_name || "General"}{se.topic ? ` · ${se.topic}` : ""}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 11.5 }}>{se.type} · {timeAgo(se.started_at)}</Text>
                    </View>
                  </View>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }}>{fmtMinutes(Math.round(se.duration_sec / 60))}</Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      </ScrollView>

      <Modal visible={goalModal} transparent animationType="slide" onRequestClose={() => setGoalModal(false)}>
        <View style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 12 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: "800" }}>New Study Goal</Text>
            <TextInput
              value={gTitle}
              onChangeText={setGTitle}
              placeholder="Goal title (e.g. Daily Focus)"
              placeholderTextColor={theme.muted}
              style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }}
            />
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {GOAL_KINDS.map((k) => (
                <Chip key={k.id} label={k.label} active={gKind === k.id} onPress={() => setGKind(k.id)} />
              ))}
            </View>
            <TextInput
              value={gTarget}
              onChangeText={setGTarget}
              keyboardType="numeric"
              placeholder="Target value"
              placeholderTextColor={theme.muted}
              style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Btn label="Cancel" onPress={() => setGoalModal(false)} style={{ flex: 1 }} />
              <Btn label="Save Goal" variant="primary" busy={gBusy} onPress={addGoal} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
