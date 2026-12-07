import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, RefreshControl, Alert, TouchableOpacity } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { BADGES } from "../../../lib/achievements";
import { useApp } from "../context";
import { api, peekCache, readCache, tzOffsetMin, writeCache } from "../api";
import { fmtMinutes, TABULAR } from "../theme";
import {
  BadgePill, Btn, Card, Chip, EmptyState, ProgressBar, SectionTitle, SegmentedControl, StatTile,
} from "../ui";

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
  const nav = useNavigation<any>();
  const { theme, syncOffline, syncTick } = useApp();
  const [tab, setTab] = useState<"overview" | "trends" | "mastery">("overview");
  const [dailyMetric, setDailyMetric] = useState<"minutes" | "sessions">("minutes");
  const [selDayIdx, setSelDayIdx] = useState<number>(29);
  const [selWeekIdx, setSelWeekIdx] = useState<number>(11);
  const [selHour, setSelHour] = useState<number | null>(null);

  const [stats, setStats] = useState<any>(() => peekCache<any>("stats")?.stats || null);
  const [dailyTarget, setDailyTarget] = useState<number>(() => peekCache<any>("settings")?.settings?.daily_target_min || 120);
  const [goals, setGoals] = useState<any[]>(() => peekCache<any>("goals")?.goals || []);
  const [dsa, setDsa] = useState<any>(() => peekCache("dsa"));
  const [web, setWeb] = useState<any>(() => peekCache("webdev"));
  const [unlockYear, setUnlockYear] = useState<boolean>(() => Boolean((peekCache<any>("shop")?.items || []).some((i: any) => i.key === "unlock_year" && i.owned)));
  const [loading, setLoading] = useState(() => !peekCache("stats"));

  React.useEffect(() => {
    if (peekCache("stats")) return;
    Promise.all([readCache<any>("stats"), readCache<any>("dsa"), readCache<any>("webdev")]).then(([st, d, w]) => {
      if (st?.stats) { setStats(st.stats); setLoading(false); }
      if (d) setDsa(d);
      if (w) setWeb(w);
    });
  }, []);

  const load = useCallback(async (manual = false) => {
    if (manual || !peekCache("stats")) setLoading(true);
    try {
      await syncOffline();
      const off = tzOffsetMin();
      const [stRes, seRes, gRes, dRes, wRes, shRes] = await Promise.all([
        api(`/api/stats?offset=${off}`),
        api("/api/settings").catch(() => null),
        api("/api/goals").catch(() => null),
        api("/api/dsa").catch(() => null),
        api("/api/webdev").catch(() => null),
        api("/api/shop").catch(() => null),
      ]);
      setStats(stRes.stats);
      writeCache("stats", stRes);
      if (seRes?.settings?.daily_target_min) { setDailyTarget(Number(seRes.settings.daily_target_min)); writeCache("settings", seRes); }
      if (gRes?.goals) { setGoals(gRes.goals); writeCache("goals", gRes); }
      if (dRes) { setDsa(dRes); writeCache("dsa", dRes); }
      if (wRes) { setWeb(wRes); writeCache("webdev", wRes); }
      if (shRes) writeCache("shop", shRes);
      setUnlockYear(Boolean((shRes?.items || []).some((i: any) => i.key === "unlock_year" && i.owned)));
    } catch (e: any) {
      if (manual) Alert.alert("Sync error", e?.message || "Could not load analytics");
    } finally {
      setLoading(false);
    }
  }, [syncOffline]);

  useFocusEffect(useCallback(() => { load(false); }, [load]));
  React.useEffect(() => {
    if (syncTick > 0) load(false);
  }, [syncTick, load]);

  const derived = useMemo(() => {
    const daily: Array<{ date: string; minutes: number; sessions: number }> = stats?.daily || [];
    const weekly: Array<{ week: string; minutes: number; sessions: number }> = stats?.weekly || [];
    const monthly: Array<{ month: string; minutes: number; sessions: number }> = stats?.monthly || [];
    const hourly: number[] = stats?.hourly || Array(24).fill(0);
    const heat: Array<{ date: string; minutes: number; frozen: boolean }> = (stats?.heat || []).slice(unlockYear ? -140 : -84);

    const best = daily.slice().sort((a, b) => b.minutes - a.minutes)[0];
    const peakIdx = hourly.reduce((bi, v, i, arr) => (v > arr[bi] ? i : bi), 0);

    const activeDays30 = daily.filter((d) => d.minutes > 0);
    const sum30 = activeDays30.reduce((s, d) => s + d.minutes, 0);
    const avgActiveMin = activeDays30.length ? Math.round(sum30 / activeDays30.length) : 0;
    const targetHitDays = daily.filter((d) => d.minutes >= dailyTarget).length;
    const consistencyPct = daily.length ? Math.round((activeDays30.length / daily.length) * 100) : 0;

    const curWeek = weekly.length ? weekly[weekly.length - 1] : { minutes: 0, sessions: 0, week: "" };
    const prevWeek = weekly.length > 1 ? weekly[weekly.length - 2] : { minutes: 0, sessions: 0, week: "" };
    const weekDeltaPct = prevWeek.minutes > 0
      ? Math.round(((curWeek.minutes - prevWeek.minutes) / prevWeek.minutes) * 100)
      : curWeek.minutes > 0 ? 100 : 0;

    // stats.byType is Array<{ type: string; minutes: number }> from lib/stats.ts
    const typeMap = new Map<string, number>();
    if (Array.isArray(stats?.byType)) {
      for (const item of stats.byType) {
        typeMap.set(item.type, (typeMap.get(item.type) || 0) + (Number(item.minutes) || 0));
      }
    }
    const totalModeMin = Math.max(1, Array.from(typeMap.values()).reduce((s, v) => s + v, 0));

    // Time of day buckets (Morning 5-11, Afternoon 12-16, Evening 17-21, Night 22-4)
    const buckets = {
      Morning: hourly.slice(5, 12).reduce((s, v) => s + v, 0),
      Afternoon: hourly.slice(12, 17).reduce((s, v) => s + v, 0),
      Evening: hourly.slice(17, 22).reduce((s, v) => s + v, 0),
      Night: [...hourly.slice(22, 24), ...hourly.slice(0, 5)].reduce((s, v) => s + v, 0),
    };

    const totalSubjectMin = Math.max(1, (stats?.bySubjectAll || []).reduce((s: number, x: any) => s + (x.minutes || 0), 0));
    const unlockedCount = stats ? BADGES.filter((b) => b.test(stats)).length : 0;

    return {
      daily, weekly, monthly, hourly, heat,
      best, peakIdx, activeDays30, sum30, avgActiveMin, targetHitDays, consistencyPct,
      curWeek, prevWeek, weekDeltaPct, typeMap, totalModeMin, buckets,
      totalSubjectMin, unlockedCount,
    };
  }, [dailyTarget, stats, unlockYear]);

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

  const goalProgress = (g: any) => {
    if (!stats) return { cur: 0, label: `0/${g.target}` };
    if (g.kind === "daily_minutes") return { cur: stats.todayMin, label: `${fmtMinutes(stats.todayMin)} / ${fmtMinutes(g.target)}` };
    if (g.kind === "weekly_minutes") return { cur: stats.weekMin, label: `${fmtMinutes(stats.weekMin)} / ${fmtMinutes(g.target)}` };
    if (g.kind === "monthly_minutes") return { cur: stats.monthMin, label: `${fmtMinutes(stats.monthMin)} / ${fmtMinutes(g.target)}` };
    return { cur: stats.weekSessions, label: `${stats.weekSessions} / ${g.target} runs` };
  };

  const maxDaily = Math.max(1, ...derived.daily.map((d) => (dailyMetric === "minutes" ? d.minutes : d.sessions)));
  const maxWeekly = Math.max(1, ...derived.weekly.map((w) => w.minutes));
  const maxMonthly = Math.max(1, ...derived.monthly.map((m) => m.minutes));
  const maxHourly = Math.max(1, ...derived.hourly);

  const inspectedDay = derived.daily[Math.min(Math.max(0, selDayIdx), Math.max(0, derived.daily.length - 1))];
  const inspectedWeek = derived.weekly[Math.min(Math.max(0, selWeekIdx), Math.max(0, derived.weekly.length - 1))];
  const activeHour = selHour !== null ? selHour : derived.peakIdx;

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 13, paddingBottom: 40 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(true)} tintColor={theme.accent} />}
    >
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { id: "overview", label: "Overview" },
          { id: "trends", label: "Trends" },
          { id: "mastery", label: "Mastery" },
        ]}
      />

      {tab === "overview" && (
        <>
          <Card elevated>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
              <View>
                <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.7 }}>
                  STUDY LEVEL & MOMENTUM
                </Text>
                <Text style={[{ color: theme.text, fontSize: 22, fontWeight: "800", marginTop: 2 }, TABULAR]}>
                  Level {stats?.level ?? 1} · {stats?.xp ?? 0} XP
                </Text>
              </View>
              <BadgePill label={`${stats?.streak ?? 0}d streak`} tone={stats?.streak > 0 ? "warn" : "muted"} icon="flame" />
            </View>
            <ProgressBar ratio={stats?.xpNeed ? (stats.xpInto || 0) / stats.xpNeed : 0} color={theme.accent} height={8} />
            <Text style={[{ color: theme.muted, fontSize: 12, marginTop: 6 }, TABULAR]}>
              {stats ? `${stats.xpInto}/${stats.xpNeed} XP to Level ${(stats.level ?? 1) + 1}` : "—"} · {stats?.totalSessions || 0} total sessions
            </Text>

            <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
              <View style={{ flex: 1, backgroundColor: theme.surface, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: theme.border }}>
                <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700" }}>30D CONSISTENCY</Text>
                <Text style={[{ color: theme.success, fontSize: 18, fontWeight: "800", marginTop: 2 }, TABULAR]}>
                  {derived.consistencyPct}%
                </Text>
                <Text style={[{ color: theme.muted, fontSize: 11 }, TABULAR]}>{derived.activeDays30.length} / 30 active days</Text>
              </View>
              <View style={{ flex: 1, backgroundColor: theme.surface, borderRadius: 12, padding: 10, borderWidth: 1, borderColor: theme.border }}>
                <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700" }}>GOAL HIT RATE</Text>
                <Text style={[{ color: theme.accentText, fontSize: 18, fontWeight: "800", marginTop: 2 }, TABULAR]}>
                  {derived.targetHitDays} days
                </Text>
                <Text style={[{ color: theme.muted, fontSize: 11 }, TABULAR]}>Hit {fmtMinutes(dailyTarget)}/day</Text>
              </View>
            </View>
          </Card>

          <View style={{ flexDirection: "row", gap: 10 }}>
            <StatTile label="TODAY" value={fmtMinutes(stats?.todayMin || 0)} sub={`Target ${fmtMinutes(dailyTarget)}`} icon="time" color={theme.accent} />
            <StatTile label="THIS MONTH" value={fmtMinutes(stats?.monthMin || 0)} sub={`30d avg ${derived.avgActiveMin ? fmtMinutes(derived.avgActiveMin) : "—"}`} icon="calendar" color={theme.success} />
            <StatTile label="ALL TIME" value={`${stats?.totalHours || 0}h`} sub={`${stats?.totalSessions || 0} runs`} icon="hourglass" color={theme.warn} />
          </View>

          <TouchableOpacity activeOpacity={0.8} onPress={() => nav.navigate("Achievements")}>
            <Card>
              <SectionTitle
                title="Achievements Progress"
                right={<BadgePill label={`${derived.unlockedCount} / ${BADGES.length}`} tone="success" icon="trophy" />}
              />
              <ProgressBar ratio={BADGES.length ? derived.unlockedCount / BADGES.length : 0} color={theme.success} height={8} />
              <Text style={{ color: theme.muted, fontSize: 12, marginTop: 6 }}>
                Tap to inspect all {BADGES.length} study milestones & badge targets.
              </Text>
            </Card>
          </TouchableOpacity>

          {goals.length > 0 && (
            <Card>
              <SectionTitle title="Active Study Goals" />
              <View style={{ gap: 11 }}>
                {goals.map((g) => {
                  const p = goalProgress(g);
                  return (
                    <View key={g.id}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 4 }}>
                        <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }}>{g.title}</Text>
                        <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{p.label}</Text>
                      </View>
                      <ProgressBar ratio={p.cur / Math.max(1, g.target)} color={p.cur >= g.target ? theme.success : theme.accent} />
                    </View>
                  );
                })}
              </View>
            </Card>
          )}

          <Card>
            <SectionTitle
              title={unlockYear ? "Activity Heatmap (20w Unlocked)" : "Activity Heatmap (12 Weeks)"}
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
              {derived.heat.map((d) => {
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
        </>
      )}

      {tab === "trends" && (
        <>
          <Card>
            <SectionTitle
              title="30-Day Daily Trend"
              right={
                <View style={{ flexDirection: "row", gap: 6 }}>
                  <Chip label="Time" active={dailyMetric === "minutes"} onPress={() => setDailyMetric("minutes")} />
                  <Chip label="Runs" active={dailyMetric === "sessions"} onPress={() => setDailyMetric("sessions")} />
                </View>
              }
            />
            {inspectedDay && (
              <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: theme.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 8 }}>
                <Text style={[{ color: theme.text, fontSize: 12.5, fontWeight: "700" }, TABULAR]}>{inspectedDay.date}</Text>
                <Text style={[{ color: theme.accentText, fontSize: 12.5, fontWeight: "800" }, TABULAR]}>
                  {fmtMinutes(inspectedDay.minutes)} · {inspectedDay.sessions} sessions
                </Text>
              </View>
            )}
            {!derived.daily.length ? (
              <EmptyState icon="bar-chart-outline" title="No recent sessions" hint="Complete a focus session to chart your 30-day progress." />
            ) : (
              <View>
                <View style={{ flexDirection: "row", alignItems: "flex-end", height: 98, gap: 2.5, paddingTop: 6 }}>
                  {derived.daily.map((d, idx) => {
                    const val = dailyMetric === "minutes" ? d.minutes : d.sessions;
                    const h = val > 0 ? Math.max(7, Math.round((val / maxDaily) * 86)) : 3;
                    const isSel = idx === selDayIdx;
                    return (
                      <TouchableOpacity
                        key={d.date}
                        onPress={() => setSelDayIdx(idx)}
                        style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%" }}
                      >
                        <View
                          style={{
                            width: "100%",
                            height: h,
                            borderRadius: 3,
                            backgroundColor: isSel ? theme.success : val > 0 ? theme.accent : theme.surfaceAlt,
                          }}
                        />
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6 }}>
                  <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{derived.daily[0]?.date?.slice(5)}</Text>
                  <Text style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>Best {derived.best?.minutes ? fmtMinutes(derived.best.minutes) : "—"}</Text>
                  <Text style={{ color: theme.muted, fontSize: 10.5 }}>Tap bar to inspect</Text>
                </View>
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle
              title="12-Week Progress"
              right={
                <BadgePill
                  label={`${derived.weekDeltaPct >= 0 ? "+" : ""}${derived.weekDeltaPct}% WoW`}
                  tone={derived.weekDeltaPct >= 0 ? "success" : "warn"}
                />
              }
            />
            {inspectedWeek && (
              <View style={{ flexDirection: "row", justifyContent: "space-between", backgroundColor: theme.surface, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7, marginBottom: 8 }}>
                <Text style={[{ color: theme.text, fontSize: 12.5, fontWeight: "700" }, TABULAR]}>Wk of {inspectedWeek.week}</Text>
                <Text style={[{ color: theme.accentText, fontSize: 12.5, fontWeight: "800" }, TABULAR]}>
                  {fmtMinutes(inspectedWeek.minutes)} · {inspectedWeek.sessions} sessions
                </Text>
              </View>
            )}
            {!derived.weekly.length ? (
              <EmptyState icon="stats-chart-outline" title="No weekly history yet" hint="Log focus sessions across weeks to chart your progress." />
            ) : (
              <View style={{ flexDirection: "row", alignItems: "flex-end", height: 92, gap: 6, paddingTop: 6 }}>
                {derived.weekly.map((w, idx) => {
                  const h = w.minutes > 0 ? Math.max(8, Math.round((w.minutes / maxWeekly) * 78)) : 4;
                  const active = idx === selWeekIdx;
                  return (
                    <TouchableOpacity
                      key={w.week}
                      onPress={() => setSelWeekIdx(idx)}
                      style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%" }}
                    >
                      <View
                        style={{
                          width: "100%",
                          height: h,
                          borderRadius: 5,
                          backgroundColor: active ? theme.accent : w.minutes > 0 ? `${theme.accent}77` : theme.surfaceAlt,
                        }}
                      />
                    </TouchableOpacity>
                  );
                })}
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle title="Last 6 Months" right={<Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{stats?.totalHours || 0}h total</Text>} />
            {!derived.monthly.length ? (
              <EmptyState icon="calendar-outline" title="No monthly data" hint="Keep logging sessions to track monthly focus growth." />
            ) : (
              <View style={{ flexDirection: "row", alignItems: "flex-end", height: 96, gap: 10, paddingTop: 6 }}>
                {derived.monthly.map((m, idx) => {
                  const h = m.minutes > 0 ? Math.max(8, Math.round((m.minutes / maxMonthly) * 68)) : 4;
                  const isCur = idx === derived.monthly.length - 1;
                  return (
                    <View key={m.month} style={{ flex: 1, alignItems: "center", justifyContent: "flex-end" }}>
                      <Text style={[{ color: theme.muted, fontSize: 10, marginBottom: 3 }, TABULAR]}>
                        {m.minutes >= 60 ? `${Math.round(m.minutes / 60)}h` : `${m.minutes}m`}
                      </Text>
                      <View
                        style={{
                          width: "100%",
                          height: h,
                          borderRadius: 6,
                          backgroundColor: isCur ? theme.accent : m.minutes > 0 ? `${theme.accent}88` : theme.surfaceAlt,
                        }}
                      />
                      <Text style={{ color: isCur ? theme.accentText : theme.muted, fontSize: 11, fontWeight: isCur ? "800" : "600", marginTop: 4 }}>
                        {m.month}
                      </Text>
                    </View>
                  );
                })}
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle
              title="Peak Focus Windows (24h)"
              right={<BadgePill label={`${activeHour}:00 · ${fmtMinutes(derived.hourly[activeHour] || 0)}`} tone="warn" />}
            />
            <View style={{ flexDirection: "row", alignItems: "flex-end", height: 74, gap: 2.5 }}>
              {Array.from({ length: 24 }).map((_, h) => {
                const val = derived.hourly[h] || 0;
                const barH = val > 0 ? Math.max(6, Math.round((val / maxHourly) * 64)) : 3;
                const isSel = h === activeHour;
                return (
                  <TouchableOpacity
                    key={h}
                    onPress={() => setSelHour(h)}
                    style={{ flex: 1, alignItems: "center", justifyContent: "flex-end", height: "100%" }}
                  >
                    <View
                      style={{
                        width: "100%",
                        height: barH,
                        borderRadius: 2.5,
                        backgroundColor: isSel ? theme.warn : val > 0 ? `${theme.accent}aa` : theme.surfaceAlt,
                      }}
                    />
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 6, marginBottom: 10 }}>
              {["00h", "06h", "12h", "18h", "23h"].map((lbl) => (
                <Text key={lbl} style={[{ color: theme.muted, fontSize: 10.5 }, TABULAR]}>{lbl}</Text>
              ))}
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {Object.entries(derived.buckets).map(([lbl, mins]) => (
                <View key={lbl} style={{ width: "48.5%", backgroundColor: theme.surface, borderRadius: 10, padding: 9, borderWidth: 1, borderColor: theme.border }}>
                  <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700" }}>{lbl}</Text>
                  <Text style={[{ color: theme.text, fontSize: 14, fontWeight: "800", marginTop: 2 }, TABULAR]}>{fmtMinutes(mins)}</Text>
                </View>
              ))}
            </View>
          </Card>

          <Card>
            <SectionTitle title="Timer Mode Split" />
            <View style={{ gap: 10 }}>
              {MODE_LABELS.map((m) => {
                const mins = derived.typeMap.get(m.key) || 0;
                const ratio = mins / derived.totalModeMin;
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
        </>
      )}

      {tab === "mastery" && (
        <>
          <Card>
            <SectionTitle
              title="Curriculum & Roadmap Mastery"
              right={
                <TouchableOpacity onPress={() => nav.navigate("Roadmaps")} hitSlop={8}>
                  <Text style={{ color: theme.accentText, fontWeight: "700", fontSize: 12.5 }}>Open Roadmaps</Text>
                </TouchableOpacity>
              }
            />
            <View style={{ gap: 12 }}>
              {[
                { label: "DSA Journey", icon: "git-branch-outline" as const, data: dsa, color: theme.accent },
                { label: "WebDev Roadmap", icon: "code-slash-outline" as const, data: web, color: theme.success },
              ].map((track) => {
                const total = track.data?.total || 0;
                const done = track.data?.done || 0;
                const pct = total ? Math.round((done / total) * 100) : 0;
                return (
                  <View key={track.label} style={{ backgroundColor: theme.surface, borderRadius: 12, padding: 11, borderWidth: 1, borderColor: theme.border, gap: 6 }}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                        <Ionicons name={track.icon} size={15} color={track.color} />
                        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }}>{track.label}</Text>
                      </View>
                      <Text style={[{ color: theme.text, fontWeight: "800", fontSize: 13 }, TABULAR]}>
                        {done}/{total} ({pct}%)
                      </Text>
                    </View>
                    <ProgressBar ratio={total ? done / total : 0} color={track.color} height={7} />
                    <Text style={[{ color: theme.muted, fontSize: 11.5 }, TABULAR]}>
                      {fmtMinutes(Math.round((track.data?.total_sec || 0) / 60))} focused · {done} completed
                    </Text>
                  </View>
                );
              })}
            </View>
          </Card>

          <Card>
            <SectionTitle title="Subject Mastery (All Time)" />
            {!stats?.bySubjectAll?.length ? (
              <EmptyState icon="pie-chart-outline" title="No subject logs" hint="Start logging focused study sessions to see subject share." />
            ) : (
              <View style={{ gap: 11 }}>
                {stats.bySubjectAll.slice().sort((a: any, b: any) => b.minutes - a.minutes).map((s: any) => {
                  const share = Math.round(((s.minutes || 0) / derived.totalSubjectMin) * 100);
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
        </>
      )}
    </ScrollView>
  );
}

const BADGE_CATS = ["all", "sessions", "streak", "hours", "level", "focus", "consistency", "time", "subjects"];

export function AchievementsScreen() {
  const { theme } = useApp();
  const [stats, setStats] = useState<any>(() => peekCache<any>("stats")?.stats || null);
  const [cat, setCat] = useState("all");
  const [loading, setLoading] = useState(() => !peekCache("stats"));

  const load = useCallback(async (manual = false) => {
    if (manual || !peekCache("stats")) setLoading(true);
    try {
      const res = await api(`/api/stats?offset=${tzOffsetMin()}`);
      setStats(res.stats);
      writeCache("stats", res);
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(false); }, [load]));

  const unlockedCount = stats ? BADGES.filter((b) => b.test(stats)).length : 0;
  const shown = BADGES.filter((b) => cat === "all" || b.category === cat);

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => load(true)} tintColor={theme.accent} />}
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
