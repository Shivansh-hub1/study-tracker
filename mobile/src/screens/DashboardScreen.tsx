import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, TextInput, Alert, Share } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, PUBLIC_URL, tzOffsetMin } from "../api";
import { useSWR } from "../swr";
import { fmtMinutes, getFlairIconName, TABULAR, timeAgo } from "../theme";
import {
  AnimatedEntrance, BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState, FocusLogo,
  IconBtn, PressableScale, ProgressBar, ScreenHeader, SectionTitle, StatTile, UserAvatar,
} from "../ui";

const GOAL_KINDS = [
  { id: "daily_minutes", label: "Daily min" },
  { id: "weekly_minutes", label: "Weekly min" },
  { id: "monthly_minutes", label: "Monthly min" },
  { id: "weekly_sessions", label: "Weekly sessions" },
] as const;

export function DashboardScreen() {
  const nav = useNavigation<any>();
  const {
    theme, user, flair, uiPrefs, queuedCount, syncOffline, syncTick,
    notifications, unreadCount, refreshNotifications, markNotificationsRead, showToast,
  } = useApp();
  const [freezeBusy, setFreezeBusy] = useState(false);

  const [notifModal, setNotifModal] = useState(false);
  const [shareModal, setShareModal] = useState(false);
  const [goalModal, setGoalModal] = useState(false);
  const [gTitle, setGTitle] = useState("");
  const [gKind, setGKind] = useState<string>("daily_minutes");
  const [gTarget, setGTarget] = useState("120");
  const [gBusy, setGBusy] = useState(false);

  const off = tzOffsetMin();
  const dashSwr = useSWR<any>(`dash_${off}`, () => api(`/api/dashboard?offset=${off}`), { syncTick });
  const smartSwr = useSWR<any>(`smartplan_${off}`, () => api(`/api/smart-plan?offset=${off}`), { syncTick });
  const settingsSwr = useSWR<any>("settings", () => api("/api/settings"), { syncTick });

  const dash = dashSwr.data;
  const smart = smartSwr.data;
  const dailyTargetMin = Number(settingsSwr.data?.settings?.daily_target_min || 120);
  const syncErr = Boolean(dashSwr.error && dash);

  const onRefresh = useCallback(async () => {
    await Promise.allSettled([
      syncOffline(),
      dashSwr.refresh(),
      smartSwr.refresh(),
      settingsSwr.refresh(),
      refreshNotifications(),
    ]);
  }, [syncOffline, dashSwr.refresh, smartSwr.refresh, settingsSwr.refresh, refreshNotifications]);

  const toggleFreeze = async () => {
    if (!dash) return;
    setFreezeBusy(true);
    try {
      const res = await api(
        `/api/streak?offset=${tzOffsetMin()}`,
        { method: "POST", body: JSON.stringify({ action: dash.frozenToday ? "unfreeze" : "freeze" }) },
        { queueOffline: true }
      );
      if (res?._queued) {
        dashSwr.mutate((prev: any) =>
          prev
            ? {
                ...prev,
                frozenToday: !prev.frozenToday,
                stock: Math.max(0, (prev.stock ?? 0) + (prev.frozenToday ? 1 : -1)),
              }
            : prev
        , { revalidate: false });
        showToast("Streak freeze queued offline", "warn");
      } else {
        dashSwr.mutate((prev: any) =>
          prev ? { ...prev, stock: res.stock, frozenToday: res.frozenToday } : prev
        );
        showToast(res.frozenToday ? "Today frozen — streak protected" : "Streak freeze removed", "success");
      }
    } catch (e: any) {
      Alert.alert("Streak Freeze", e?.message || "Cannot update freeze");
    } finally {
      setFreezeBusy(false);
    }
  };

  const addGoal = async () => {
    if (!gTitle.trim() || !(Number(gTarget) > 0)) return;
    setGBusy(true);
    const tempId = -Date.now();
    try {
      const res = await api<{ goal?: any; _queued?: boolean }>(
        "/api/goals",
        { method: "POST", body: JSON.stringify({ title: gTitle.trim(), kind: gKind, target: Number(gTarget) }) },
        { queueOffline: true, tempId }
      );
      const created = res?.goal || { id: tempId, title: gTitle.trim(), kind: gKind, target: Number(gTarget) };
      setGoalModal(false);
      setGTitle("");
      dashSwr.mutate((prev: any) =>
        prev ? { ...prev, goals: [created, ...(prev.goals || [])] } : prev
      , { revalidate: !res?._queued });
      showToast(res?._queued ? "Goal queued offline" : "Study goal added", res?._queued ? "warn" : "success");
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
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await api<{ _queued?: boolean }>(`/api/goals/${id}`, { method: "DELETE" }, { queueOffline: true });
            dashSwr.mutate((prev: any) =>
              prev ? { ...prev, goals: (prev.goals || []).filter((g: any) => g.id !== id) } : prev
            , { revalidate: !res?._queued });
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Failed to delete goal");
          }
        },
      },
    ]);
  };

  const stats = dash?.stats;
  const todayMin = stats?.todayMin || 0;
  const dailyRatio = Math.min(1, todayMin / Math.max(1, dailyTargetMin));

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
        contentContainerStyle={{ padding: 16, gap: 13, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={dashSwr.isRefreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
      >
        {syncErr && (
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6, backgroundColor: `${theme.warn}18`, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, borderWidth: 1, borderColor: `${theme.warn}44` }}>
            <Ionicons name="cloud-offline-outline" size={14} color={theme.warn} />
            <Text style={{ color: theme.muted, fontSize: 11.5, flex: 1 }}>Showing cached stats — pull down to retry sync</Text>
          </View>
        )}
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <FocusLogo size={24} />
            <Text style={{ color: theme.text, fontWeight: "800", fontSize: 14, letterSpacing: -0.2 }}>FocusFlow</Text>
          </View>
          {uiPrefs.showDailyQuote && (
            <Text style={{ color: theme.muted, fontSize: 11.5, fontStyle: "italic" }} numberOfLines={1}>
              Small daily reps compound.
            </Text>
          )}
        </View>

        <ScreenHeader
          left={<UserAvatar size={42} name={user?.name} pfp={user?.pfp} flairAvatar={flair.avatar} />}
          title={`Hi, ${user?.name?.split(" ")[0] || "Learner"}`}
          titleRight={
            flair.pet ? (
              <View style={{ width: 24, height: 24, borderRadius: 8, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={getFlairIconName(flair.pet, "paw")} size={14} color={theme.accentText} />
              </View>
            ) : null
          }
          subtitle={`${flair.title ? `${flair.title} · ` : ""}Level ${stats?.level ?? 1} · ${stats?.xpAvailable ?? 0} XP`}
          right={
            <>
              {user?.role === "admin" ? (
                <IconBtn
                  icon="shield-checkmark-outline"
                  tone="accent"
                  label="Open Admin Panel"
                  onPress={() => nav.navigate("More", { screen: "Admin" })}
                />
              ) : null}
              <IconBtn
                icon="share-social-outline"
                label="Share progress card"
                onPress={() => setShareModal(true)}
              />
              <IconBtn
                icon="notifications-outline"
                badge={unreadCount > 0}
                label="Notifications"
                onPress={() => { refreshNotifications(); setNotifModal(true); }}
              />
              <IconBtn
                icon="settings-outline"
                label="Open Settings"
                onPress={() => nav.navigate("More", { screen: "Settings" })}
              />
              <PressableScale
                onPress={() => nav.navigate("Timer")}
                accessibilityRole="button"
                accessibilityLabel="Open Focus Timer"
                style={{
                  height: 44, backgroundColor: theme.accent, borderRadius: 14,
                  paddingHorizontal: 14, flexDirection: "row", alignItems: "center", gap: 5,
                }}
              >
                <Ionicons name="play" size={14} color={theme.onAccent} />
                <Text style={{ color: theme.onAccent, fontWeight: "700", fontSize: 13.5 }}>Focus</Text>
              </PressableScale>
            </>
          }
        />

        {queuedCount > 0 && (
          <Card style={{ borderColor: theme.warn, backgroundColor: `${theme.warn}18` }}>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <Text style={{ color: theme.text, fontSize: 13, fontWeight: "600", flex: 1 }}>
                {queuedCount} offline session(s) ready to sync
              </Text>
              <Btn
                label="Sync"
                variant="primary"
                onPress={async () => {
                  const n = await syncOffline();
                  showToast(`Synced ${n} offline change${n === 1 ? "" : "s"}`, "success");
                  onRefresh();
                }}
                style={{ minHeight: 36, paddingVertical: 6, paddingHorizontal: 12 }}
              />
            </View>
          </Card>
        )}

        <AnimatedEntrance delay={0}>
          <View style={{ flexDirection: "row", gap: 10 }}>
            <StatTile label="TODAY" value={fmtMinutes(todayMin)} sub={`${Math.round(dailyRatio * 100)}% of ${dailyTargetMin}m`} icon="time" color={theme.accent} />
            <StatTile label="STREAK" value={`${stats?.streak || 0}d`} sub={`${dash?.stock ?? 0} freeze`} icon="flame" color={theme.warn} />
            <StatTile label="WEEK" value={fmtMinutes(stats?.weekMin || 0)} sub={`${stats?.weekSessions || 0} runs`} icon="calendar" color={theme.success} />
          </View>
        </AnimatedEntrance>

        <AnimatedEntrance delay={40}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
            {[
              { label: "25m Sprint", icon: "flash-outline" as const, params: { presetMinutes: 25, autoStart: true, presetNonce: Date.now() } },
              { label: "50m Deep", icon: "flame-outline" as const, params: { presetMinutes: 50, autoStart: true, presetNonce: Date.now() } },
              { label: "90m Ultra", icon: "hourglass-outline" as const, params: { presetMinutes: 90, autoStart: true, presetNonce: Date.now() } },
              { label: "Stopwatch", icon: "stopwatch-outline" as const, params: { presetMode: "stopwatch", autoStart: true, presetNonce: Date.now() } },
            ].map((q) => (
              <Chip
                key={q.label}
                label={q.label}
                icon={q.icon}
                onPress={() => nav.navigate("Timer", { ...q.params, presetNonce: Date.now() })}
              />
            ))}
          </ScrollView>
        </AnimatedEntrance>

        <AnimatedEntrance delay={80}>
        <Card elevated>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5 }}>
              Daily Target & Level {stats?.level ?? 1}
            </Text>
            <BadgePill
              label={todayMin >= dailyTargetMin ? "Target hit" : `${Math.max(0, dailyTargetMin - todayMin)}m left`}
              tone={todayMin >= dailyTargetMin ? "success" : "accent"}
            />
          </View>
          <ProgressBar ratio={dailyRatio} color={todayMin >= dailyTargetMin ? theme.success : theme.accent} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 12 }}>
            <Text style={[{ color: theme.muted, fontSize: 12.5 }, TABULAR]}>
              {stats ? `${stats.xpInto}/${stats.xpNeed} XP to Lv ${(stats.level ?? 1) + 1}` : "—"} · {dash?.frozenToday ? "Today frozen" : `${dash?.stock ?? 0} freeze left`}
            </Text>
            <Btn
              label={dash?.frozenToday ? "Unfreeze" : "Freeze Today"}
              busy={freezeBusy}
              variant="tonal"
              onPress={toggleFreeze}
              style={{ minHeight: 36, paddingVertical: 6, paddingHorizontal: 11 }}
              textStyle={{ fontSize: 12 }}
            />
          </View>
        </Card>
        </AnimatedEntrance>

        {(stats?.heat?.length || 0) > 0 && (
          <AnimatedEntrance delay={120}>
            <Card>
              <SectionTitle
                title="12-Week Consistency"
                right={
                  <TouchableOpacity onPress={() => nav.navigate("More", { screen: "Analytics" })} hitSlop={8}>
                    <Text style={{ color: theme.accentText, fontWeight: "700", fontSize: 12.5 }}>Analytics</Text>
                  </TouchableOpacity>
                }
              />
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
                {(stats.heat as Array<{ date: string; minutes: number; frozen?: boolean }>).slice(-84).map((d) => {
                  const bg = d.frozen
                    ? "#38bdf8"
                    : d.minutes >= 180 ? theme.accent
                    : d.minutes >= 60 ? `${theme.accent}aa`
                    : d.minutes > 0 ? `${theme.accent}55`
                    : theme.surfaceAlt;
                  return <View key={d.date} style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: bg }} />;
                })}
              </View>
            </Card>
          </AnimatedEntrance>
        )}

        <View style={{ flexDirection: "row", gap: 10 }}>
          <TouchableOpacity
            onPress={() => nav.navigate("More", { screen: "Analytics" })}
            activeOpacity={0.8}
            style={{ flex: 1 }}
          >
            <Card style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 }}>
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="stats-chart-outline" size={17} color={theme.accentText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>Progress</Text>
                <Text style={{ color: theme.muted, fontSize: 11 }} numberOfLines={1}>Trends & Mastery</Text>
              </View>
            </Card>
          </TouchableOpacity>
          <TouchableOpacity
            onPress={() => nav.navigate("More", { screen: "Roadmaps" })}
            activeOpacity={0.8}
            style={{ flex: 1 }}
          >
            <Card style={{ flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 12 }}>
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name="map-outline" size={17} color={theme.accentText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>Roadmaps</Text>
                <Text style={{ color: theme.muted, fontSize: 11 }} numberOfLines={1}>DSA & WebDev</Text>
              </View>
            </Card>
          </TouchableOpacity>
        </View>

        {smart?.enabled !== false && (smart?.plan?.length || 0) > 0 && (
          <Card>
            <SectionTitle title="Smart Plan" right={<BadgePill label="Auto" tone="accent" icon="sparkles" />} />
            <View style={{ gap: 8 }}>
              {smart.plan.map((item: any, idx: number) => (
                <TouchableOpacity
                  key={idx}
                  activeOpacity={0.75}
                  onPress={() => (item.href === "/revision" ? nav.navigate("More", { screen: "Roadmaps" }) : nav.navigate("Timer"))}
                  style={{
                    flexDirection: "row", alignItems: "center", gap: 11,
                    padding: 11, borderRadius: 13, backgroundColor: theme.surface,
                    borderWidth: 1, borderColor: theme.border,
                  }}
                >
                  <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                    <Ionicons
                      name={item.icon === "repeat" ? "repeat" : item.icon === "check" ? "checkmark-circle" : "flash"}
                      size={16}
                      color={theme.accentText}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }} numberOfLines={1}>{item.title}</Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }} numberOfLines={1}>{item.sub}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={theme.muted} />
                </TouchableOpacity>
              ))}
            </View>
          </Card>
        )}

        <Card>
          <SectionTitle
            title="Study Goals"
            right={
              <TouchableOpacity onPress={() => setGoalModal(true)} hitSlop={8}>
                <Text style={{ color: theme.accentText, fontWeight: "700", fontSize: 13 }}>+ Add Goal</Text>
              </TouchableOpacity>
            }
          />
          {!dash?.goals?.length ? (
            <EmptyState icon="flag-outline" title="No goals set" hint="Create a daily or weekly minutes goal to track momentum." />
          ) : (
            <View style={{ gap: 12 }}>
              {dash.goals.map((g: any) => {
                const p = goalProgress(g);
                return (
                  <TouchableOpacity key={g.id} onLongPress={() => deleteGoal(g.id)}>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 5 }}>
                      <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }}>{g.title}</Text>
                      <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{p.label}</Text>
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
              <TouchableOpacity onPress={() => nav.navigate("Subjects", { screenTab: "sessions" })} hitSlop={8}>
                <Text style={{ color: theme.accentText, fontWeight: "700", fontSize: 13 }}>View All</Text>
              </TouchableOpacity>
            }
          />
          {!dash?.sessions?.length ? (
            <EmptyState icon="timer-outline" title="No sessions yet" hint="Start the Focus Timer to record your first study block." />
          ) : (
            <View style={{ gap: 4 }}>
              {dash.sessions.map((se: any, i: number) => (
                <View
                  key={se.id}
                  style={{
                    flexDirection: "row", alignItems: "center", justifyContent: "space-between",
                    paddingVertical: 9,
                    borderBottomWidth: i === dash.sessions.length - 1 ? 0 : 0.75,
                    borderBottomColor: theme.border,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 9, flex: 1, minWidth: 0 }}>
                    <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: se.subject_color || theme.accent }} />
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ color: theme.text, fontWeight: "600", fontSize: 13.5 }} numberOfLines={1}>
                        {se.subject_name || "General"}{se.topic ? ` · ${se.topic}` : ""}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 11.5 }}>{se.type} · {timeAgo(se.started_at)}</Text>
                    </View>
                  </View>
                  <Text style={[{ color: theme.text, fontWeight: "700", fontSize: 13.5 }, TABULAR]}>
                    {fmtMinutes(Math.round(se.duration_sec / 60))}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </Card>
      </ScrollView>

      <BottomSheetModal visible={goalModal} onClose={() => setGoalModal(false)} title="New Study Goal">
        <TextInput
          value={gTitle}
          onChangeText={setGTitle}
          placeholder="Goal title (e.g. Daily Deep Work)"
          placeholderTextColor={theme.muted}
          style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12, color: theme.text, fontSize: 14.5 }}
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
          style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 12, color: theme.text, fontSize: 14.5 }}
        />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn label="Cancel" onPress={() => setGoalModal(false)} style={{ flex: 1 }} />
          <Btn label="Save Goal" variant="primary" busy={gBusy} onPress={addGoal} style={{ flex: 1 }} />
        </View>
      </BottomSheetModal>

      <BottomSheetModal visible={shareModal} onClose={() => setShareModal(false)} title="Share Progress Card">
        <Card elevated style={{ gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
            <UserAvatar size={52} name={user?.name} pfp={user?.pfp} flairAvatar={flair.avatar} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={{ color: theme.text, fontSize: 17, fontWeight: "800" }} numberOfLines={1}>{user?.name}</Text>
              <Text style={{ color: theme.muted, fontSize: 12.5 }} numberOfLines={1}>
                {user?.username ? `@${user.username} · ` : ""}Level {stats?.level ?? 1}
              </Text>
            </View>
            <BadgePill label="FocusFlow" tone="accent" icon="flame" />
          </View>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <StatTile label="STREAK" value={`${stats?.streak || 0}d`} color={theme.warn} icon="flame" />
            <StatTile label="TOTAL" value={`${stats?.totalHours || 0}h`} color={theme.accent} icon="time" />
            <StatTile label="XP" value={`${stats?.xp ?? 0}`} color={theme.success} icon="trophy" />
          </View>
          {user?.username ? (
            <Text style={{ color: theme.accentText, fontSize: 12, fontWeight: "700", textAlign: "center" }}>
              {PUBLIC_URL}/u/{user.username}
            </Text>
          ) : null}
        </Card>
        <Btn
          label="Share Progress"
          variant="primary"
          icon={<Ionicons name="share-social-outline" size={17} color={theme.onAccent} />}
          onPress={() => {
            const url = user?.username ? `\n${PUBLIC_URL}/u/${user.username}` : `\n${PUBLIC_URL}`;
            Share.share({
              title: "My FocusFlow Study Progress",
              message: `${user?.name || "My FocusFlow"} — ${stats?.streak || 0}d streak · ${stats?.totalHours || 0}h focused · Level ${stats?.level ?? 1} (${stats?.xp ?? 0} XP) on FocusFlow${url}`,
            }).catch(() => {});
          }}
        />
      </BottomSheetModal>

      <BottomSheetModal visible={notifModal} onClose={() => setNotifModal(false)} title="Notifications" scrollable>
        {unreadCount > 0 && (
          <Btn label={`Mark all ${unreadCount} read`} variant="tonal" onPress={markNotificationsRead} />
        )}
        {!notifications.length ? (
          <EmptyState icon="notifications-off-outline" title="No notifications yet" hint="Custom alerts pushed from the Admin web console appear here." />
        ) : (
          <View style={{ gap: 9 }}>
            {notifications.map((n) => (
              <Card
                key={n.id}
                style={{
                  padding: 12,
                  backgroundColor: n.is_read ? theme.surface : theme.accentSoft,
                  borderColor: n.is_read ? theme.border : theme.accent,
                }}
              >
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: theme.text, fontWeight: "800", fontSize: 14, flex: 1 }}>{n.title}</Text>
                  <BadgePill label={n.category || "alert"} tone={n.is_read ? "muted" : "accent"} />
                </View>
                <Text style={{ color: theme.text, fontSize: 13, marginTop: 4, lineHeight: 18 }}>{n.body}</Text>
                <Text style={{ color: theme.muted, fontSize: 11, marginTop: 6 }}>{timeAgo(n.created_at)}</Text>
              </Card>
            ))}
          </View>
        )}
      </BottomSheetModal>
    </SafeAreaView>
  );
}
