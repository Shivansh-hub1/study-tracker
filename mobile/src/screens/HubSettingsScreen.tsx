import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, TouchableOpacity, TextInput, Switch, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, tzOffsetMin } from "../api";
import { APP_THEMES } from "../theme";
import { Btn, Card, Chip, SectionTitle } from "../ui";

const EMAIL_SLOTS = Array.from({ length: 48 }, (_, i) => {
  const h = Math.floor(i / 2);
  const m = i % 2 ? "30" : "00";
  const val = `${String(h).padStart(2, "0")}:${m}`;
  const h12 = h % 12 || 12;
  return { val, label: `${h12}:${m} ${h < 12 ? "AM" : "PM"} IST` };
});

export function HubScreen() {
  const nav = useNavigation<any>();
  const { theme, user, features, logout } = useApp();

  const items = [
    { screen: "Analytics", title: "Progress & Analytics", sub: "16-week heatmap, subject breakdown, time transfer", icon: "stats-chart" },
    { screen: "Achievements", title: "Achievements & Badges", sub: "Unlockable milestones & XP targets", icon: "trophy" },
    { screen: "Shop", title: "XP Shop", sub: "Spend XP on streak freezes, themes, pets & avatars", icon: "cart" },
    { screen: "Room", title: "Study Buddy Room", sub: "Live synced Pomodoro & reactions with friends", icon: "people" },
    { screen: "Timetables", title: "Timetables", sub: "Weekly study schedule generator", icon: "calendar" },
    ...(features.habits ? [{ screen: "Habits", title: "Habits", sub: "Daily habit streaks", icon: "checkmark-done" }] : []),
    ...(features.planner ? [{ screen: "Planner", title: "Weekly Planner", sub: "Study time blocks", icon: "list" }] : []),
    { screen: "Settings", title: "Settings & Account", sub: "Timer defaults, daily email time, themes, profile", icon: "settings" },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
        <Text style={{ color: theme.text, fontSize: 22, fontWeight: "800", marginBottom: 4 }}>More Tools</Text>
        <Card style={{ marginBottom: 4 }}>
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{user?.name}</Text>
          <Text style={{ color: theme.muted, fontSize: 12.5 }}>{user?.email}</Text>
        </Card>

        {items.map((it) => (
          <TouchableOpacity key={it.screen} onPress={() => nav.navigate(it.screen)} activeOpacity={0.75}>
            <Card style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 38, height: 38, borderRadius: 11, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={it.icon as any} size={19} color={theme.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5 }}>{it.title}</Text>
                <Text style={{ color: theme.muted, fontSize: 12 }}>{it.sub}</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={theme.muted} />
            </Card>
          </TouchableOpacity>
        ))}

        <Btn label="Sign Out" variant="danger" onPress={logout} style={{ marginTop: 8 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

export function SettingsScreen() {
  const { theme, themeId, setThemeId, user, refreshUser, logout } = useApp();
  const [work, setWork] = useState("25");
  const [shortB, setShortB] = useState("5");
  const [longB, setLongB] = useState("15");
  const [rounds, setRounds] = useState("4");
  const [autoNext, setAutoNext] = useState(true);
  const [emailTime, setEmailTime] = useState("19:00");
  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [busy, setBusy] = useState(false);

  useFocusEffect(useCallback(() => {
    api("/api/settings").then((r) => {
      const s = r.settings;
      if (!s) return;
      setWork(String(s.pomo_work ?? 25));
      setShortB(String(s.pomo_short ?? 5));
      setLongB(String(s.pomo_long ?? 15));
      setRounds(String(s.pomo_rounds ?? 4));
      setAutoNext(s.auto_next === 1);
      if (s.daily_email_time) setEmailTime(s.daily_email_time);
    }).catch(() => {});
  }, []));

  const saveSettings = async (patch: any, msg: string) => {
    setBusy(true);
    try {
      await api("/api/settings", { method: "PATCH", body: JSON.stringify(patch) });
      Alert.alert("Saved", msg);
    } catch (e: any) { Alert.alert("Error", e?.message || "Failed"); }
    finally { setBusy(false); }
  };

  const saveAccount = async () => {
    setBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify({ name: name.trim(), username: username.trim().toLowerCase() }) });
      await refreshUser();
      Alert.alert("Saved", "Profile updated");
    } catch (e: any) { Alert.alert("Error", e?.message || "Failed"); }
    finally { setBusy(false); }
  };

  const inputStyle = {
    backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1,
    borderRadius: 10, padding: 10, color: theme.text,
  } as const;

  const emailLabel = EMAIL_SLOTS.find((x) => x.val === emailTime)?.label || `${emailTime} IST`;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
      <Card>
        <SectionTitle title="Daily Email Time (IST)" />
        <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 10 }}>
          Current schedule: <Text style={{ color: theme.text, fontWeight: "700" }}>{emailLabel}</Text>
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 10 }}>
          {["07:00", "09:00", "13:00", "17:00", "19:00", "20:00", "21:00", "21:30", "22:00", "23:00"].map((v) => {
            const lbl = EMAIL_SLOTS.find((x) => x.val === v)?.label || v;
            return <Chip key={v} label={lbl} active={emailTime === v} onPress={() => setEmailTime(v)} />;
          })}
        </ScrollView>
        <Btn label="Save Daily Email Time" variant="primary" busy={busy} onPress={() => saveSettings({ daily_email_time: emailTime }, `Daily emails set to ${emailLabel}`)} />
      </Card>

      <Card>
        <SectionTitle title="Pomodoro Defaults" />
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, marginBottom: 4 }}>Work (min)</Text>
            <TextInput value={work} onChangeText={setWork} keyboardType="numeric" style={inputStyle} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, marginBottom: 4 }}>Short Break</Text>
            <TextInput value={shortB} onChangeText={setShortB} keyboardType="numeric" style={inputStyle} />
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, marginBottom: 4 }}>Long Break</Text>
            <TextInput value={longB} onChangeText={setLongB} keyboardType="numeric" style={inputStyle} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ color: theme.muted, fontSize: 11.5, marginBottom: 4 }}>Rounds</Text>
            <TextInput value={rounds} onChangeText={setRounds} keyboardType="numeric" style={inputStyle} />
          </View>
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
          <Text style={{ color: theme.text, fontSize: 13.5 }}>Auto-start next phase</Text>
          <Switch value={autoNext} onValueChange={setAutoNext} trackColor={{ true: theme.accent }} />
        </View>
        <Btn
          label="Save Timer Defaults"
          variant="primary"
          busy={busy}
          onPress={() => saveSettings({
            pomo_work: Number(work), pomo_short: Number(shortB), pomo_long: Number(longB), pomo_rounds: Number(rounds), auto_next: autoNext,
          }, "Pomodoro settings updated")}
        />
      </Card>

      <Card>
        <SectionTitle title="App Theme" />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
          {Object.values(APP_THEMES).map((t) => (
            <Chip key={t.id} label={t.name} color={t.accent} active={themeId === t.id} onPress={() => setThemeId(t.id)} />
          ))}
        </View>
      </Card>

      <Card>
        <SectionTitle title="Account" />
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Display Name</Text>
        <TextInput value={name} onChangeText={setName} style={{ ...inputStyle, marginBottom: 10 }} />
        <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 4 }}>Public Username (/u/handle)</Text>
        <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" style={{ ...inputStyle, marginBottom: 12 }} />
        <Btn label="Save Profile" variant="primary" busy={busy} onPress={saveAccount} />
        <Btn label="Sign Out" variant="danger" onPress={logout} style={{ marginTop: 10 }} />
      </Card>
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
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 12 }}>
      <View style={{ flexDirection: "row", gap: 8 }}>
        <TextInput value={name} onChangeText={setName} placeholder="New habit..." placeholderTextColor={theme.muted} style={{ flex: 1, backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 10, color: theme.text }} />
        <Btn label="Add" variant="primary" onPress={add} />
      </View>
      {habits.map((h) => (
        <Card key={h.id}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <View>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{h.name}</Text>
              <Text style={{ color: theme.muted, fontSize: 12 }}>{h.streak}d streak · {h.total} check-ins</Text>
            </View>
            <Btn label={h.doneToday ? "Done ✓" : "Check"} variant={h.doneToday ? "primary" : "default"} onPress={() => toggle(h.id)} />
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
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 10 }}>
      {blocks.length === 0 ? <Card><Text style={{ color: theme.muted }}>No planner blocks yet.</Text></Card> : blocks.map((b) => (
        <Card key={b.id}>
          <Text style={{ color: theme.accent, fontSize: 12, fontWeight: "700" }}>{DAYS[b.day]} · {b.minutes}m</Text>
          <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5 }}>{b.title || b.subject_name || "Study Block"}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}
