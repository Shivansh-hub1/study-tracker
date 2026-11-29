import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, Switch, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, tzOffsetMin } from "../api";
import { APP_THEMES, TABULAR } from "../theme";
import {
  BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState,
  ScreenHeader, SectionTitle,
} from "../ui";

const EMAIL_SLOTS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 ? "30" : "00";
  const val = `${String(h).padStart(2, "0")}:${m}`;
  const h12 = h % 12 || 12;
  return { val, label: `${h12}:${m} ${h < 12 ? "AM" : "PM"} IST` };
});

const GOAL_PRESETS = [60, 90, 120, 180, 240, 300];
const QUICK_EMAIL_TIMES = ["07:00", "09:00", "17:00", "19:00", "21:00", "22:00"];
const SHOP_LOCKED_THEMES = new Map<string, number>([
  ["aurora", 100], ["sunset", 100], ["ocean", 120], ["forest", 120], ["sakura", 150],
  ["dracula", 180], ["nord", 180], ["vapor", 200], ["coffee", 200], ["royal", 250],
  ["glass", 260], ["matyou", 220], ["obsidian", 240], ["holo", 320],
]);

export function HubScreen() {
  const nav = useNavigation<any>();
  const { theme, user, flair, features, logout } = useApp();

  const items = [
    ...(user?.role === "admin"
      ? [{ screen: "Admin", title: "Admin Panel", sub: "Users, role edits, feature flags & emails", icon: "shield-checkmark", highlight: true }]
      : []),
    { screen: "Settings", title: "Settings & Account", sub: "Daily focus goal, email time, Pomodoro, themes, password", icon: "settings-outline", highlight: false },
    { screen: "Analytics", title: "Progress & Analytics", sub: "16-week heatmap, subject split, time transfer", icon: "stats-chart-outline", highlight: false },
    { screen: "Achievements", title: "Achievements & Badges", sub: "Milestones, streaks & XP targets", icon: "trophy-outline", highlight: false },
    { screen: "Shop", title: "XP Shop", sub: "Streak freezes, themes, pets & titles", icon: "cart-outline", highlight: false },
    { screen: "Room", title: "Study Buddy Room", sub: "Synced Pomodoro timer & reactions", icon: "people-outline", highlight: false },
    { screen: "Timetables", title: "Timetables", sub: "Weekly study schedule generator", icon: "calendar-outline", highlight: false },
    ...(features.habits ? [{ screen: "Habits", title: "Habits", sub: "Daily habit streaks & check-ins", icon: "checkmark-done-outline", highlight: false }] : []),
    ...(features.planner ? [{ screen: "Planner", title: "Weekly Planner", sub: "Planned study blocks", icon: "list-outline", highlight: false }] : []),
  ];

  const initials = (user?.name || "U")
    .split(" ")
    .map((w) => w[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
        <ScreenHeader title="More" subtitle="Tools, preferences & account" />

        <Card elevated style={{ flexDirection: "row", alignItems: "center", gap: 13 }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, backgroundColor: theme.accent, alignItems: "center", justifyContent: "center" }}>
            <Text style={{ color: "#fff", fontSize: flair.avatar ? 22 : 16, fontWeight: "800" }}>
              {flair.avatar || initials}
            </Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={{ color: theme.text, fontWeight: "800", fontSize: 16 }} numberOfLines={1}>{user?.name}</Text>
              {user?.role === "admin" ? <BadgePill label="Admin" tone="accent" icon="shield-checkmark" /> : null}
              {flair.title ? <BadgePill label={flair.title} tone="success" /> : null}
            </View>
            <Text style={{ color: theme.muted, fontSize: 12.5, marginTop: 2 }} numberOfLines={1}>{user?.email}</Text>
          </View>
        </Card>

        {items.map((it) => (
          <TouchableOpacity key={it.screen} onPress={() => nav.navigate(it.screen)} activeOpacity={0.78}>
            <Card
              style={{
                flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 13,
                borderColor: it.highlight ? `${theme.accent}66` : theme.border,
              }}
            >
              <View style={{
                width: 42, height: 42, borderRadius: 12,
                backgroundColor: it.highlight ? theme.accent : theme.accentSoft,
                alignItems: "center", justifyContent: "center",
              }}>
                <Ionicons name={it.icon as any} size={20} color={it.highlight ? "#ffffff" : theme.accentText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5 }}>{it.title}</Text>
                <Text style={{ color: theme.muted, fontSize: 12, marginTop: 1 }} numberOfLines={1}>{it.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.muted} />
            </Card>
          </TouchableOpacity>
        ))}

        <Btn label="Sign Out" variant="danger" icon={<Ionicons name="log-out-outline" size={17} color="#fff" />} onPress={logout} style={{ marginTop: 8 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

export function SettingsScreen() {
  const { theme, themeId, setThemeId, flair, setFlair, user, refreshUser, logout } = useApp();
  const [dailyTarget, setDailyTarget] = useState("120");
  const [work, setWork] = useState("25");
  const [shortB, setShortB] = useState("5");
  const [longB, setLongB] = useState("15");
  const [rounds, setRounds] = useState("4");
  const [autoNext, setAutoNext] = useState(true);
  const [emailTime, setEmailTime] = useState("19:00");
  const [emailPickerOpen, setEmailPickerOpen] = useState(false);

  const [ownedItems, setOwnedItems] = useState<any[]>([]);
  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    Promise.all([api("/api/settings"), api("/api/shop").catch(() => ({ items: [] }))]).then(([r, sh]) => {
      const s = r.settings;
      if (s) {
        setDailyTarget(String(s.daily_target_min ?? 120));
        setWork(String(s.pomo_work ?? 25));
        setShortB(String(s.pomo_short ?? 5));
        setLongB(String(s.pomo_long ?? 15));
        setRounds(String(s.pomo_rounds ?? 4));
        setAutoNext(s.auto_next === 1);
        if (s.daily_email_time) setEmailTime(s.daily_email_time);
      }
      setOwnedItems((sh.items || []).filter((i: any) => i.owned));
    }).catch(() => {});
  }, []));

  const saveSettings = async (patch: any, msg: string) => {
    setBusy(true);
    try {
      const { settings } = await api("/api/settings", { method: "PATCH", body: JSON.stringify(patch) });
      if (settings?.daily_target_min) setDailyTarget(String(settings.daily_target_min));
      Alert.alert("Saved", msg);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to save settings");
    } finally {
      setBusy(false);
    }
  };

  const saveAccount = async () => {
    const body: any = {};
    if (name.trim() && name.trim() !== user?.name) body.name = name.trim();
    const uname = username.trim().toLowerCase();
    if (uname !== (user?.username || "")) body.username = uname;
    if (newPw || confirmPw) {
      if (!oldPw) return Alert.alert("Current password required", "Enter your current password to set a new one.");
      if (newPw !== confirmPw) return Alert.alert("Mismatch", "New passwords do not match.");
      if (newPw.length < 6) return Alert.alert("Too short", "Password must be at least 6 characters.");
      body.oldPassword = oldPw;
      body.newPassword = newPw;
    }
    if (!Object.keys(body).length) return Alert.alert("Nothing changed", "Update a field first.");
    setBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify(body) });
      await refreshUser();
      setOldPw("");
      setNewPw("");
      setConfirmPw("");
      Alert.alert("Saved", body.newPassword ? "Profile & password updated." : "Profile updated.");
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update account");
    } finally {
      setBusy(false);
    }
  };

  const ownedThemeSet = new Set(
    ownedItems.filter((i) => i.key.startsWith("theme_")).map((i) => i.key.replace("theme_", ""))
  );
  const ownedAvatars = ownedItems.filter((i) => i.key.startsWith("avatar_"));
  const ownedTitles = ownedItems.filter((i) => i.key.startsWith("title_"));
  const ownedPets = ownedItems.filter((i) => i.key.startsWith("pet_"));

  const pickTheme = (tId: string, tName: string) => {
    const cost = SHOP_LOCKED_THEMES.get(tId);
    if (cost && !ownedThemeSet.has(tId)) {
      Alert.alert("Premium Theme", `Unlock "${tName}" in the XP Shop for ${cost} XP first.`);
      return;
    }
    setThemeId(tId);
  };

  const inputStyle = {
    backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: theme.text, fontSize: 14.5,
  } as const;

  const emailLabel = EMAIL_SLOTS.find((x) => x.val === emailTime)?.label || `${emailTime} IST`;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 36 }}>
      <Card>
        <SectionTitle title="Daily Focus Target" right={<BadgePill label={`${dailyTarget}m / day`} tone="accent" />} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
          {GOAL_PRESETS.map((m) => (
            <Chip
              key={m}
              label={m >= 60 ? `${m / 60}h` : `${m}m`}
              active={Number(dailyTarget) === m}
              onPress={() => {
                setDailyTarget(String(m));
                saveSettings({ dailyTargetMin: m }, `Daily goal set to ${m} minutes`);
              }}
            />
          ))}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <TextInput value={dailyTarget} onChangeText={setDailyTarget} keyboardType="numeric" placeholder="15–720 min" placeholderTextColor={theme.muted} style={[inputStyle, { flex: 1 }]} />
          <Btn label="Save Target" variant="primary" busy={busy} onPress={() => saveSettings({ dailyTargetMin: Number(dailyTarget) }, `Daily goal set to ${dailyTarget} minutes`)} />
        </View>
      </Card>

      <Card>
        <SectionTitle title="Daily Email Time (IST)" right={<BadgePill label={emailLabel} tone="success" icon="mail-outline" />} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
          {QUICK_EMAIL_TIMES.map((v) => {
            const lbl = EMAIL_SLOTS.find((x) => x.val === v)?.label || v;
            return <Chip key={v} label={lbl} active={emailTime === v} onPress={() => setEmailTime(v)} />;
          })}
        </ScrollView>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Btn label="All 48 Time Slots" variant="tonal" onPress={() => setEmailPickerOpen(true)} style={{ flex: 1 }} />
          <Btn label="Save Time" variant="primary" busy={busy} onPress={() => saveSettings({ daily_email_time: emailTime }, `Daily emails set to ${emailLabel}`)} style={{ flex: 1 }} />
        </View>
      </Card>

      <Card>
        <SectionTitle title="Pomodoro Defaults" />
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Work (min)</Text>
            <TextInput value={work} onChangeText={setWork} keyboardType="numeric" style={[inputStyle, TABULAR]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Short Break</Text>
            <TextInput value={shortB} onChangeText={setShortB} keyboardType="numeric" style={[inputStyle, TABULAR]} />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Long Break</Text>
            <TextInput value={longB} onChangeText={setLongB} keyboardType="numeric" style={[inputStyle, TABULAR]} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Rounds</Text>
            <TextInput value={rounds} onChangeText={setRounds} keyboardType="numeric" style={[inputStyle, TABULAR]} />
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
          <Text style={{ color: theme.text, fontSize: 14, fontWeight: "600" }}>Auto-start next phase</Text>
          <Switch value={autoNext} onValueChange={setAutoNext} trackColor={{ true: theme.accent }} />
        </View>
        <Btn
          label="Save Timer Defaults"
          variant="primary"
          busy={busy}
          onPress={() => saveSettings({
            pomo_work: Number(work), pomo_short: Number(shortB), pomo_long: Number(longB), pomo_rounds: Number(rounds), auto_next: autoNext,
          }, "Pomodoro defaults saved")}
        />
      </Card>

      <Card>
        <SectionTitle title="App Themes" right={<BadgePill label={theme.name} tone="accent" />} />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {Object.values(APP_THEMES).map((t) => {
            const cost = SHOP_LOCKED_THEMES.get(t.id);
            const locked = Boolean(cost && !ownedThemeSet.has(t.id));
            const active = themeId === t.id;
            return (
              <TouchableOpacity
                key={t.id}
                onPress={() => pickTheme(t.id, t.name)}
                activeOpacity={0.78}
                style={{
                  width: "48.5%", flexDirection: "row", alignItems: "center", gap: 9,
                  backgroundColor: active ? theme.accentSoft : theme.surface,
                  borderColor: active ? theme.accent : theme.border, borderWidth: 1,
                  borderRadius: 12, padding: 10, opacity: locked ? 0.65 : 1,
                }}
              >
                <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
                  {active ? <Ionicons name="checkmark" size={13} color="#fff" /> : locked ? <Ionicons name="lock-closed" size={11} color="#fff" /> : null}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 12.5 }} numberOfLines={1}>{t.name}</Text>
                  <Text style={{ color: theme.muted, fontSize: 10.5 }}>{locked ? `${cost} XP` : t.dark ? "Dark" : "Light"}</Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </Card>

      {(ownedAvatars.length > 0 || ownedTitles.length > 0 || ownedPets.length > 0) && (
        <Card>
          <SectionTitle title="Equipped Flair" />
          {ownedAvatars.length > 0 && (
            <View style={{ marginBottom: 10 }}>
              <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Avatar</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Chip label="None" active={!flair.avatar} onPress={() => setFlair({ avatar: "" })} />
                {ownedAvatars.map((a) => <Chip key={a.key} label={`${a.icon} ${a.name}`} active={flair.avatar === a.icon} onPress={() => setFlair({ avatar: a.icon })} />)}
              </View>
            </View>
          )}
          {ownedTitles.length > 0 && (
            <View style={{ marginBottom: 10 }}>
              <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Title</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Chip label="None" active={!flair.title} onPress={() => setFlair({ title: "" })} />
                {ownedTitles.map((t) => {
                  const lbl = t.name.replace("Title: ", "");
                  return <Chip key={t.key} label={lbl} active={flair.title === lbl} onPress={() => setFlair({ title: lbl })} />;
                })}
              </View>
            </View>
          )}
          {ownedPets.length > 0 && (
            <View>
              <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Buddy Pet</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Chip label="None" active={!flair.pet} onPress={() => setFlair({ pet: "" })} />
                {ownedPets.map((p) => <Chip key={p.key} label={`${p.icon} ${p.name}`} active={flair.pet === p.icon} onPress={() => setFlair({ pet: p.icon })} />)}
              </View>
            </View>
          )}
        </Card>
      )}

      <Card>
        <SectionTitle title="Account & Security" />
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Display Name</Text>
        <TextInput value={name} onChangeText={setName} style={[inputStyle, { marginBottom: 10 }]} />
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Public Username (/u/handle)</Text>
        <TextInput value={username} onChangeText={(v) => setUsername(v.toLowerCase().replace(/[^a-z0-9_]/g, ""))} autoCapitalize="none" placeholder="e.g. shivansh_dev" placeholderTextColor={theme.muted} style={[inputStyle, { marginBottom: 10 }]} />
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Current Password (only for password change)</Text>
        <TextInput value={oldPw} onChangeText={setOldPw} secureTextEntry placeholder="Current password" placeholderTextColor={theme.muted} style={[inputStyle, { marginBottom: 10 }]} />
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
          <TextInput value={newPw} onChangeText={setNewPw} secureTextEntry placeholder="New password" placeholderTextColor={theme.muted} style={[inputStyle, { flex: 1 }]} />
          <TextInput value={confirmPw} onChangeText={setConfirmPw} secureTextEntry placeholder="Confirm" placeholderTextColor={theme.muted} style={[inputStyle, { flex: 1 }]} />
        </View>
        <Btn label="Save Account Changes" variant="primary" busy={busy} onPress={saveAccount} />
        <Btn label="Sign Out" variant="danger" onPress={logout} style={{ marginTop: 10 }} />
      </Card>

      <BottomSheetModal visible={emailPickerOpen} onClose={() => setEmailPickerOpen(false)} title="Select Daily Email Time (IST)" scrollable>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {EMAIL_SLOTS.map((slot) => (
            <Chip
              key={slot.val}
              label={slot.label.replace(" IST", "")}
              active={emailTime === slot.val}
              onPress={() => {
                setEmailTime(slot.val);
                setEmailPickerOpen(false);
                saveSettings({ daily_email_time: slot.val }, `Daily emails set to ${slot.label}`);
              }}
            />
          ))}
        </View>
      </BottomSheetModal>
    </ScrollView>
  );
}

export function HabitsScreen() {
  const { theme } = useApp();
  const [habits, setHabits] = useState<any[]>([]);
  const [name, setName] = useState("");
  const load = useCallback(async () => {
    const r = await api(`/api/habits?offset=${tzOffsetMin()}`);
    if (!r.disabled) setHabits(r.habits || []);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));

  const toggle = async (id: number) => {
    await api("/api/habits", { method: "PATCH", body: JSON.stringify({ id }) });
    load();
  };
  const add = async () => {
    if (!name.trim()) return;
    await api("/api/habits", { method: "POST", body: JSON.stringify({ name: name.trim() }) });
    setName("");
    load();
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={name} onChangeText={setName} placeholder="New daily habit..." placeholderTextColor={theme.muted} style={{ flex: 1, backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: theme.text }} />
        <Btn label="Add" variant="primary" onPress={add} />
      </View>
      {habits.length === 0 ? (
        <Card><EmptyState icon="checkmark-done-outline" title="No habits yet" hint="Add a small daily ritual above to start a habit streak." /></Card>
      ) : habits.map((h) => (
        <Card key={h.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{h.name}</Text>
              <Text style={[{ color: theme.muted, fontSize: 12, marginTop: 2 }, TABULAR]}>{h.streak}d streak · {h.total} check-ins</Text>
            </View>
            <Btn label={h.doneToday ? "Done" : "Check"} icon={h.doneToday ? <Ionicons name="checkmark" size={15} color="#fff" /> : undefined} variant={h.doneToday ? "primary" : "default"} onPress={() => toggle(h.id)} />
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

export function PlannerScreen() {
  const { theme } = useApp();
  const [blocks, setBlocks] = useState<any[]>([]);
  const load = useCallback(async () => {
    const r = await api("/api/planner");
    if (!r.disabled) setBlocks(r.blocks || []);
  }, []);
  useFocusEffect(useCallback(() => { load(); }, [load]));
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
      {blocks.length === 0 ? (
        <Card><EmptyState icon="list-outline" title="No planner blocks yet" hint="Study blocks added to your weekly planner appear here." /></Card>
      ) : blocks.map((b) => (
        <Card key={b.id}>
          <BadgePill label={`${DAYS[b.day]} · ${b.minutes}m`} tone="accent" />
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15, marginTop: 8 }}>{b.title || b.subject_name || "Study Block"}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}
