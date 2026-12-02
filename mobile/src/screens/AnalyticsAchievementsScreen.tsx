import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, Alert } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { BADGES } from "../../../lib/achievements";
import { useApp } from "../context";
import { api, tzOffsetMin } from "../api";
import { fmtMinutes, TABULAR } from "../theme";
import { BadgePill, Btn, Card, Chip, EmptyState, ProgressBar, SectionTitle, StatTile } from "../ui";

const ACH_CAT_ICON: Record<string, keyof typeof Ionicons.glyphMap> = {
  sessions: "checkmark-done-circle",
  streak: "flame",
  hours: "hourglass",
  level: "star",
  focus: "flash",
  consistency: "calendar",
  time: "moon",
  subjects: "book",
};

const MODE_LABELS: Array<{ key: string; label: string; icon: keyof typeof Ionicons.glyphMap }> = [
  { key: "pomodoro", label: "Pomodoro", icon: "timer-outline" },
  { key: "timer", label: "Countdown", icon: "hourglass-outline" },
  { key: "stopwatch", label: "Stopwatch", icon: "stopwatch-outline" },
  { key: "manual", label: "Manual", icon: "create-outline" },
];

export function AnalyticsScreen() {
  const { theme } = useApp();
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api(`/api/stats?offset=${tzOffsetMin()}`);
      setStats(res.stats);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not load analytics");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const daily: Array<{ date: string; minutes: number }> = stats?.daily || [];
  const weekly: Array<{ week: string; minutes: number; sessions: number }> = stats?.weekly || [];
  const hourly: number[] = stats?.hourly || [];

  const best = daily.slice().sort((a, b) => b.minutes - a.minutes)[0];
  const peakIdx = hourly.reduce((bi, v, i, arr) => (v > arr[bi] ? i : bi), 0);
  const heat = (stats?.heat || []).slice(-112);

  const activeDays30 = daily.filter((d) => d.minutes > 0);
  const sum30 = activeDays30.reduce((s, d) => s + d.minutes, 0);
  const avgActiveMin = activeDays30.length ? Math.round(sum30 / activeDays30.length) : 0;

  const curWeekMin = weekly.length ? weekly[weekly.length - 1].minutes : 0;
  const prevWeekMin = weekly.length > 1 ? weekly[weekly.length - 2].minutes : 0;
  const weekDeltaPct = prevWeekMin > 0
    ? Math.round(((curWeekMin - prevWeekMin) / prevWeekMin) * 100)
    : curWeekMin > 0 ? 100 : 0;

  const maxDaily = Math.max(1, ...daily.map((d) => d.minutes));
  const maxWeekly = Math.max(1, ...weekly.map((w) => w.minutes));
  const maxHourly = Math.max(1, ...hourly);

  const byType: Record<string, number> = stats?.byType || {};
  const totalModeSec = Math.max(1, Object.values(byType).reduce((s, v) => s + (Number(v) || 0), 0));
  const totalSubjectMin = Math.max(1, (stats?.bySubjectAll || []).reduce((s: number, x: any) => s + (x.minutes || 0), 0));

  const doTransfer = (fromDay: string) => {
    const d = new Date(fromDay + "T12:00:00Z");
    d.setUTCDate(d.getUTCDate() - 1);
    const toDay = d.toISOString().slice(0, 10);
    Alert.alert("Transfer half to previous day?", `Move half of ${fromDay} into ${toDay}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Transfer",
        onPress: async () => {
          try {
            await api(`/api/transfer?offset=${tzOffsetMin()}`, { method: "POST", body: JSON.stringify({ fromDay, toDay }) });
            load();
          } catch (e: any) { Alert.alert("Error", e?.message || "Transfer failed"); }
        },
      },
    ]);
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 13, paddingBottom: 36 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
    >
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile label="TOTAL" value={`${stats?.totalHours || 0}h`} sub={`${stats?.totalSessions || 0} sessions`} icon="hourglass" color={theme.accent} />
        <StatTile label="BEST DAY" value={best?.minutes ? fmtMinutes(best.minutes) : "—"} sub={best?.date?.slice(5) || ""} icon="trophy" color={theme.warn} />
        <StatTile label="PEAK HOUR" value={hourly[peakIdx] > 0 ? `${peakIdx}:00` : "—"} sub="Most focus" icon="sunny" color={theme.success} />
      </View>

      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile label="30D ACTIVE AVG" value={avgActiveMin ? fmtMinutes(avgActiveMin) : "—"} sub={`${activeDays30.length}/30 days`} icon="pulse" color={theme.accent} />
        <StatTile
          label="THIS WEEK"
          value={fmtMinutes(curWeekMin)}
          sub={prevWeekMin > 0 ? `${weekDeltaPct >= 0 ? "+" : ""}${weekDeltaPct}% vs last wk` : "Current 7d"}
          icon="trending-up"
          color={weekDeltaPct >= 0 ? theme.success : theme.warn}
        />
      </View>

      <Card>
        <SectionTitle
          title="30-Day Daily Focus"
          right={<BadgePill label={`Total ${fmtMinutes(sum30)}`} tone="accent" />}
        />
        {!daily.length ? (
          <EmptyState icon="bar-chart-outline" title="No recent sessions" hint="Complete a focus session to chart your 30-day progress." />
        ) : (
          <View>
            <View style={{ flexDirection: "row", alignItems: "flex-end", height: 92, gap: 3, paddingTop: 8 }}>
              {daily.map((d, idx) => {
                const h = d.minutes > 0 ? Math.max(6, Math.round((d.minutes / maxDaily) * 80)) : 3;
                const isToday = idx === daily.length - 1;
                return (
                  <View
                    key={d.date}
                    style={{
                      flex: 1,
                      height: h,
                      borderRadius: 3,
                      backgroundColor: isToday ? theme.success : d.minutes > 0 ? theme.accent : theme.surfaceAlt,
                    }}
                  />
                );
              })}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
              <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{daily[0]?.date?.slice(5)}</Text>
              <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>Peak {fmtMinutes(best?.minutes || 0)}</Text>
              <Text style={[{ color: theme.success, fontSize: 10.5, fontWeight: "700" }, TABULAR]}>Today</Text>
            </View>
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle
          title="12-Week Trajectory"
          right={
            <BadgePill
              label={`${weekDeltaPct >= 0 ? "+" : ""}${weekDeltaPct}%`}
              tone={weekDeltaPct >= 0 ? "success" : "warn"}
            />
          }
        />
        {!weekly.length ? (
          <EmptyState icon="stats-chart-outline" title="No weekly history yet" hint="Log focus sessions across weeks to chart your progress." />
        ) : (
          <View>
            <View style={{ flexDirection: "row", alignItems: "flex-end", height: 92, gap: 6, paddingTop: 8 }}>
              {weekly.map((w, idx) => {
                const h = w.minutes > 0 ? Math.max(8, Math.round((w.minutes / maxWeekly) * 76)) : 4;
                const isCur = idx === weekly.length - 1;
                return (
                  <View key={w.week} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%" }}>
                    <View
                      style={{
                        width: "100%",
                        height: h,
                        borderRadius: 5,
                        backgroundColor: isCur ? theme.accent : w.minutes > 0 ? `${theme.accent}77` : theme.surfaceAlt,
                      }}
                    />
                  </View>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
              <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{weekly[0]?.week?.slice(5)}</Text>
              <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{weekly[weekly.length - 1]?.sessions || 0} sessions this wk</Text>
            </View>
          </View>
        )}
      </Card>

      <Card>
        <SectionTitle title="Peak Focus Hours (24h)" right={<Text style={[{ color: theme.accentText, fontSize: 12, fontWeight: "700" }, TABULAR]}>{hourly[peakIdx] > 0 ? `Best ${peakIdx}:00` : "—"}</Text>} />
        <View style={{ flexDirection: "row", alignItems: "flex-end", height: 74, gap: 3 }}>
          {Array.from({ length: 24 }).map((_, h) => {
            const val = hourly[h] || 0;
            const barH = val > 0 ? Math.max(6, Math.round((val / maxHourly) * 64)) : 3;
            const isPeak = val > 0 && h === peakIdx;
            return (
              <View
                key={h}
                style={{
                  flex: 1,
                  height: barH,
                  borderRadius: 2.5,
                  backgroundColor: isPeak ? theme.warn : val > 0 ? `${theme.accent}aa` : theme.surfaceAlt,
                }}
              />
            );
          })}
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
          {["00:00", "06:00", "12:00", "18:00", "23:00"].map((lbl) => (
            <Text key={lbl} style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{lbl}</Text>
          ))}
        </View>
      </Card>

      <Card>
        <SectionTitle title="Session Mode Split" />
        <View style={{ gap: 10 }}>
          {MODE_LABELS.map((m) => {
            const mins = Math.round((Number(byType[m.key]) || 0) / 60);
            const ratio = (Number(byType[m.key]) || 0) / totalModeSec;
            const pct = Math.round(ratio * 100);
            return (
              <View key={m.key}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Ionicons name={m.icon} size={14} color={theme.accentText} />
                    <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13 }}>{m.label}</Text>
                  </View>
                  <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{fmtMinutes(mins)} · {pct}%</Text>
                </View>
                <ProgressBar ratio={ratio} color={theme.accent} height={6} />
              </View>
            );
          })}
        </View>
      </Card>

      <Card>
        <SectionTitle
          title="Activity Heatmap (16 Weeks)"
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
              <Text style={{ color: theme.muted, fontSize: 10.5 }}>Less</Text>
              {[theme.surfaceAlt, `${theme.accent}55`, `${theme.accent}aa`, theme.accent].map((bg, i) => (
                <View key={i} style={{ width: 9, height: 9, borderRadius: 2, backgroundColor: bg }} />
              ))}
              <Text style={{ color: theme.muted, fontSize: 10.5 }}>More</Text>
            </View>
          }
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
          {heat.map((d: any) => {
            const bg = d.frozen
              ? "#38bdf8"
              : d.minutes >= 180 ? theme.accent
              : d.minutes >= 60 ? `${theme.accent}aa`
              : d.minutes > 0 ? `${theme.accent}55`
              : theme.surfaceAlt;
            return <View key={d.date} style={{ width: 15, height: 15, borderRadius: 3, backgroundColor: bg }} />;
          })}
        </View>
      </Card>

      <Card>
        <SectionTitle title="Subject Breakdown & Share" />
        {!stats?.bySubjectAll?.length ? (
          <EmptyState icon="pie-chart-outline" title="No subject logs" hint="Start logging focused study sessions to see breakdown." />
        ) : (
          <View style={{ gap: 11 }}>
            {stats.bySubjectAll.slice().sort((a: any, b: any) => b.minutes - a.minutes).map((s: any) => {
              const share = Math.round(((s.minutes || 0) / totalSubjectMin) * 100);
              return (
                <View key={s.name}>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                    <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }}>{s.name}</Text>
                    <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{fmtMinutes(s.minutes)} ({share}% · {s.sessions})</Text>
                  </View>
                  <ProgressBar ratio={s.minutes / Math.max(1, stats.bySubjectAll[0]?.minutes || 1)} color={s.color || theme.accent} />
                </View>
              );
            })}
          </View>
        )}
      </Card>

      {(stats?.transferable?.length || 0) > 0 && (
        <Card>
          <SectionTitle title="Time Transfer (>6h Days)" />
          {stats.transferable.map((t: any) => (
            <View key={t.date} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 }}>
              <Text style={[{ color: theme.text, fontSize: 13 }, TABULAR]}>{t.date} · {fmtMinutes(t.minutes)}</Text>
              <Btn label={`Move ${fmtMinutes(t.half)} back 1d`} variant="tonal" onPress={() => doTransfer(t.date)} style={{ minHeight: 36, paddingVertical: 6, paddingHorizontal: 10 }} textStyle={{ fontSize: 12 }} />
            </View>
          ))}
        </Card>
      )}
    </ScrollView>
  );
}

const BADGE_CATS = ["all", "sessions", "streak", "hours", "level", "focus", "consistency", "time", "subjects"];

export function AchievementsScreen() {
  const { theme } = useApp();
  const [stats, setStats] = useState<any>(null);
  const [cat, setCat] = useState("all");
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api(`/api/stats?offset=${tzOffsetMin()}`);
      setStats(res.stats);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const unlockedCount = stats ? BADGES.filter((b) => b.test(stats)).length : 0;
  const shown = BADGES.filter((b) => cat === "all" || b.category === cat);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
    >
      <Card elevated>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <Text style={[{ color: theme.text, fontWeight: "800", fontSize: 16.5 }, TABULAR]}>
            {unlockedCount} / {BADGES.length} Unlocked
          </Text>
          <BadgePill label={`${Math.round((unlockedCount / Math.max(1, BADGES.length)) * 100)}%`} tone="success" />
        </View>
        <ProgressBar ratio={BADGES.length ? unlockedCount / BADGES.length : 0} color={theme.success} />
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {BADGE_CATS.map((c) => <Chip key={c} label={c} active={cat === c} onPress={() => setCat(c)} />)}
      </ScrollView>

      {shown.map((b) => {
        const unlocked = stats ? b.test(stats) : false;
        const [cur, max] = stats ? b.prog(stats) : [0, 1];
        return (
          <Card key={b.id} style={{ opacity: unlocked ? 1 : 0.72, borderColor: unlocked ? theme.accent : theme.border }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: unlocked ? theme.accentSoft : theme.surface, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={ACH_CAT_ICON[b.category] || "trophy"} size={20} color={unlocked ? theme.accentText : theme.muted} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5, flex: 1 }}>{b.name}</Text>
                  <BadgePill label={unlocked ? "Unlocked" : b.rarity} tone={unlocked ? "success" : "muted"} />
                </View>
                <Text style={{ color: theme.muted, fontSize: 12.5, marginVertical: 5 }}>{b.desc}</Text>
                <ProgressBar ratio={max ? cur / max : 0} color={unlocked ? theme.success : theme.accent} height={6} />
              </View>
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}
