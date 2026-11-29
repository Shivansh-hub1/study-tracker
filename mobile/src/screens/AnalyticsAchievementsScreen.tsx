import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, Alert } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { BADGES } from "../../../lib/achievements";
import { useApp } from "../context";
import { api, tzOffsetMin } from "../api";
import { fmtMinutes, TABULAR } from "../theme";
import { BadgePill, Btn, Card, Chip, EmptyState, ProgressBar, SectionTitle, StatTile } from "../ui";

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

  const best = stats?.daily?.slice().sort((a: any, b: any) => b.minutes - a.minutes)[0];
  const peakIdx = (stats?.hourly || []).reduce((bi: number, v: number, i: number, arr: number[]) => (v > arr[bi] ? i : bi), 0);
  const heat = (stats?.heat || []).slice(-112);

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
      contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
    >
      <View style={{ flexDirection: "row", gap: 10 }}>
        <StatTile label="TOTAL" value={`${stats?.totalHours || 0}h`} sub={`${stats?.totalSessions || 0} sessions`} icon="hourglass" color={theme.accent} />
        <StatTile label="BEST DAY" value={best?.minutes ? fmtMinutes(best.minutes) : "—"} sub={best?.date || ""} icon="trophy" color={theme.warn} />
        <StatTile label="PEAK HOUR" value={stats?.hourly?.[peakIdx] > 0 ? `${peakIdx}:00` : "—"} sub="Most focus" icon="sunny" color={theme.success} />
      </View>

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
        <SectionTitle title="Subject Breakdown" />
        {!stats?.bySubjectAll?.length ? (
          <EmptyState icon="pie-chart-outline" title="No subject logs" hint="Start logging focused study sessions to see breakdown." />
        ) : (
          <View style={{ gap: 11 }}>
            {stats.bySubjectAll.slice().sort((a: any, b: any) => b.minutes - a.minutes).map((s: any) => (
              <View key={s.name}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                  <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }}>{s.name}</Text>
                  <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{fmtMinutes(s.minutes)} ({s.sessions})</Text>
                </View>
                <ProgressBar ratio={s.minutes / Math.max(1, stats.bySubjectAll[0]?.minutes || 1)} color={s.color || theme.accent} />
              </View>
            ))}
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
              <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: theme.surface, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ fontSize: 22 }}>{b.icon}</Text>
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
