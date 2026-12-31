import React, { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, TextInput, Switch, Alert, Share } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import * as ImagePicker from "expo-image-picker";
import { useApp } from "../context";
import { api, BASE_URL, PUBLIC_URL, getToken, tzOffsetMin } from "../api";
import { useSWR } from "../swr";
import { APP_THEMES, getFlairIconName, TABULAR } from "../theme";
import {
  BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState, FocusLogo,
  ScreenHeader, SectionTitle, SegmentedControl, UserAvatar,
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
const POMO_PRESETS = [
  { label: "25/5 Classic", work: "25", short: "5", long: "15", rounds: "4" },
  { label: "50/10 Deep", work: "50", short: "10", long: "25", rounds: "3" },
  { label: "90/20 Ultra", work: "90", short: "20", long: "30", rounds: "2" },
];
const SHOP_LOCKED_THEMES = new Map<string, number>([
  ["glass", 260], ["matyou", 220], ["obsidian", 240], ["holo", 320],
]);

export function HubScreen() {
  const nav = useNavigation<any>();
  const { theme, user, flair, features, logout } = useApp();

  const items = [
    ...(user?.role === "admin"
      ? [{ screen: "Admin", title: "Admin Panel", sub: "Users, role edits, feature flags & emails", icon: "shield-checkmark", highlight: true }]
      : []),
    { screen: "Settings", title: "Settings & Account", sub: "Profile photo, budget, Pomodoro, themes & security", icon: "settings-outline", highlight: false },
    { screen: "Analytics", title: "Progress & Analytics", sub: "Overview, 30d/12w/6m trends, peak hours & mastery", icon: "stats-chart-outline", highlight: false },
    { screen: "Roadmaps", title: "DSA & WebDev Roadmaps", sub: "Structured coding tracks & module checklists", icon: "map-outline", highlight: false },
    { screen: "Achievements", title: "Achievements & Badges", sub: "Milestones, streaks & XP targets", icon: "trophy-outline", highlight: false },
    { screen: "Shop", title: "XP Shop", sub: "Streak freezes, themes, pets & titles", icon: "cart-outline", highlight: false },
    { screen: "Room", title: "Study Buddy Room", sub: "Synced Pomodoro timer & reactions", icon: "people-outline", highlight: false },
    { screen: "Timetables", title: "Timetables", sub: "Weekly study schedule generator", icon: "calendar-outline", highlight: false },
    ...(features.habits ? [{ screen: "Habits", title: "Habits", sub: "Daily habit streaks & check-ins", icon: "checkmark-done-outline", highlight: false }] : []),
    ...(features.planner ? [{ screen: "Planner", title: "Weekly Planner", sub: "Planned study blocks", icon: "list-outline", highlight: false }] : []),
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}>
        <ScreenHeader left={<FocusLogo size={32} />} title="More" subtitle="Tools, preferences & account" />

        <Card elevated style={{ flexDirection: "row", alignItems: "center", gap: 13 }}>
          <UserAvatar size={48} name={user?.name} pfp={user?.pfp} flairAvatar={flair.avatar} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
              <Text style={{ color: theme.text, fontWeight: "800", fontSize: 16 }} numberOfLines={1}>{user?.name}</Text>
              {user?.role === "admin" ? <BadgePill label="Admin" tone="accent" icon="shield-checkmark" /> : null}
              {flair.title ? <BadgePill label={flair.title} tone="success" /> : null}
              {flair.pet ? (
                <View style={{ width: 22, height: 22, borderRadius: 7, backgroundColor: theme.accentSoft, alignItems: "center", justifyContent: "center" }}>
                  <Ionicons name={getFlairIconName(flair.pet, "paw")} size={13} color={theme.accentText} />
                </View>
              ) : null}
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
                <Ionicons name={it.icon as any} size={20} color={it.highlight ? theme.onAccent : theme.accentText} />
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
  const {
    theme, themeId, setThemeId,
    flair, setFlair,
    uiPrefs, setUiPrefs, resetUiPrefs,
    user, refreshUser, logout, syncTick, showToast,
  } = useApp();
  const [tab, setTab] = useState<"appearance" | "study" | "account">("appearance");
  const [themeFilter, setThemeFilter] = useState<"all" | "dark" | "light" | "unlocked">("all");
  const [dailyTarget, setDailyTarget] = useState("120");
  const [weekStart, setWeekStart] = useState<0 | 1>(1);
  const [work, setWork] = useState("25");
  const [shortB, setShortB] = useState("5");
  const [longB, setLongB] = useState("15");
  const [rounds, setRounds] = useState("4");
  const [autoNext, setAutoNext] = useState(true);
  const [emailTime, setEmailTime] = useState("19:00");
  const [emailPickerOpen, setEmailPickerOpen] = useState(false);

  const [name, setName] = useState(user?.name || "");
  const [username, setUsername] = useState(user?.username || "");
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [budgetDraft, setBudgetDraft] = useState(String(uiPrefs.monthlyBudget || 5000));
  const [pfpBusy, setPfpBusy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nomName, setNomName] = useState("");
  const [nomEmail, setNomEmail] = useState("");
  const [grvSubj, setGrvSubj] = useState("");
  const [grvDetails, setGrvDetails] = useState("");
  const [eraseOpen, setEraseOpen] = useState(false);
  const [eraseConfirm, setEraseConfirm] = useState("");

  const settingsSwr = useSWR<any>("settings", () => api("/api/settings"), { syncTick });
  const shopSwr = useSWR<any>("shop", () => api("/api/shop"), { syncTick });
  const dpdpSwr = useSWR<any>("dpdp", () => api("/api/dpdp"), { syncTick });
  const ownedItems: any[] = (shopSwr.data?.items || []).filter((i: any) => i.owned);
  const dpdp = dpdpSwr.data;

  useEffect(() => {
    const s = settingsSwr.data?.settings;
    if (s) {
      setDailyTarget(String(s.daily_target_min ?? 120));
      if (s.week_start === 0 || s.week_start === 1) setWeekStart(s.week_start);
      setWork(String(s.pomo_work ?? 25));
      setShortB(String(s.pomo_short ?? 5));
      setLongB(String(s.pomo_long ?? 15));
      setRounds(String(s.pomo_rounds ?? 4));
      setAutoNext(s.auto_next === 1);
      if (s.daily_email_time) setEmailTime(s.daily_email_time);
      if (s.monthly_budget || s.currency) {
        const b = Number(s.monthly_budget) > 0 ? Number(s.monthly_budget) : uiPrefs.monthlyBudget;
        setBudgetDraft(String(b));
        setUiPrefs({ monthlyBudget: b, ...(s.currency ? { currency: s.currency } : {}) });
      }
    }
  }, [settingsSwr.data]);

  useEffect(() => {
    const d = dpdpSwr.data;
    if (d) {
      setNomName(d.nominee?.nominee_name || "");
      setNomEmail(d.nominee?.nominee_email || "");
    }
  }, [dpdpSwr.data]);

  const saveSettings = async (patch: any, msg: string) => {
    setBusy(true);
    try {
      const res = await api<{ settings?: any; _queued?: boolean }>("/api/settings", { method: "PATCH", body: JSON.stringify(patch) }, { queueOffline: true });
      const settings = res?.settings;
      if (settings?.daily_target_min) setDailyTarget(String(settings.daily_target_min));
      if (settings?.week_start === 0 || settings?.week_start === 1) setWeekStart(settings.week_start);
      settingsSwr.mutate((prev: any) => ({
        ...(prev || {}),
        settings: settings || { ...(prev?.settings || {}), ...patch },
      }), { revalidate: !res?._queued });
      showToast(res?._queued ? `${msg} (queued offline)` : msg, res?._queued ? "warn" : "success");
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

  const pickProfilePhoto = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      Alert.alert("Permission needed", "Allow photo library access to pick a profile picture.");
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.45,
      base64: true,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    if (!asset.base64) {
      Alert.alert("Error", "Could not read image data.");
      return;
    }
    const mime = asset.mimeType && asset.mimeType.startsWith("image/") ? asset.mimeType : "image/jpeg";
    const dataUrl = `data:${mime};base64,${asset.base64}`;
    if (dataUrl.length > 380000) {
      Alert.alert("Image too large", "Please select a smaller or simpler image.");
      return;
    }
    setPfpBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify({ pfp: dataUrl }) });
      await refreshUser();
      Alert.alert("Updated", "Profile picture saved.");
    } catch (e: any) {
      Alert.alert("Upload failed", e?.message || "Could not upload photo");
    } finally {
      setPfpBusy(false);
    }
  };

  const exportStudyData = async (fmt: "csv" | "json") => {
    setBusy(true);
    try {
      const tok = await getToken();
      const res = await fetch(`${BASE_URL}/api/export?format=${fmt}`, {
        headers: tok ? { Authorization: `Bearer ${tok}` } : {},
      });
      const text = await res.text();
      if (!res.ok) {
        let msg = "Could not export data";
        try { msg = JSON.parse(text).error || msg; } catch {}
        Alert.alert("Export", msg);
        return;
      }
      await Share.share({
        title: `FocusFlow Export (${fmt.toUpperCase()})`,
        message: text,
      });
    } catch (e: any) {
      Alert.alert("Export failed", e?.message || "Could not export");
    } finally {
      setBusy(false);
    }
  };

  const removeProfilePhoto = async () => {
    setPfpBusy(true);
    try {
      await api("/api/account", { method: "PATCH", body: JSON.stringify({ pfp: null }) });
      await refreshUser();
      Alert.alert("Removed", "Profile picture cleared.");
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not remove photo");
    } finally {
      setPfpBusy(false);
    }
  };

  const patchDpdp = async (payload: any, msg: string) => {
    setBusy(true);
    try {
      await api("/api/dpdp", { method: "PATCH", body: JSON.stringify(payload) });
      dpdpSwr.mutate((prev: any) => (prev ? { ...prev, ...payload } : prev));
      Alert.alert("Updated", msg);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to update DPDP preference");
    } finally {
      setBusy(false);
    }
  };

  const submitGrievance = async () => {
    setBusy(true);
    try {
      const res = await api<{ grievance?: any }>("/api/dpdp", {
        method: "POST",
        body: JSON.stringify({ category: "general", subject: grvSubj, details: grvDetails }),
      });
      setGrvSubj("");
      setGrvDetails("");
      if (res?.grievance) {
        dpdpSwr.mutate((prev: any) =>
          prev ? { ...prev, grievances: [res.grievance, ...(prev.grievances || [])] } : prev
        );
      } else {
        dpdpSwr.mutate((prev: any) => prev);
      }
      Alert.alert("Submitted", `Reference ${res?.grievance?.reference_code || "logged"} saved.`);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not submit grievance");
    } finally {
      setBusy(false);
    }
  };

  const eraseAccount = async () => {
    setBusy(true);
    try {
      await api("/api/account", { method: "DELETE", body: JSON.stringify({ confirm: eraseConfirm.trim() }) });
      setEraseOpen(false);
      await logout();
      Alert.alert("Erased", "Your account and all personal data have been permanently deleted.");
    } catch (e: any) {
      Alert.alert("Erasure failed", e?.message || "Could not delete account");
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
    showToast(`Theme: ${tName}`, "info");
  };

  const inputStyle = {
    backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, color: theme.text, fontSize: 14.5,
  } as const;

  const emailLabel = EMAIL_SLOTS.find((x) => x.val === emailTime)?.label || `${emailTime} IST`;
  const allThemes = Object.values(APP_THEMES);
  const visibleThemes = allThemes.filter((t) => {
    if (themeFilter === "dark") return t.dark;
    if (themeFilter === "light") return !t.dark;
    if (themeFilter === "unlocked") {
      const cost = SHOP_LOCKED_THEMES.get(t.id);
      return !cost || ownedThemeSet.has(t.id);
    }
    return true;
  });

  const renderToggleRow = (title: string, desc: string, value: boolean, onChange: (v: boolean) => void) => (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12, paddingVertical: 6 }}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: theme.text, fontSize: 14, fontWeight: "700" }}>{title}</Text>
        <Text style={{ color: theme.muted, fontSize: 12, marginTop: 1 }}>{desc}</Text>
      </View>
      <Switch value={value} onValueChange={onChange} trackColor={{ true: theme.accent }} />
    </View>
  );

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 36 }}>
      <SegmentedControl
        value={tab}
        onChange={setTab}
        options={[
          { id: "appearance", label: "Appearance" },
          { id: "study", label: "Focus & Study" },
          { id: "account", label: "Account" },
        ]}
      />

      {tab === "appearance" && (
        <>
          <Card>
            <SectionTitle title="Navigation Bar" right={<BadgePill label={uiPrefs.navStyle === "floating" ? "Floating Pill" : "Classic Bar"} tone="accent" />} />
            <View style={{ flexDirection: "row", gap: 10, marginBottom: 12 }}>
              {([
                { id: "floating" as const, name: "Floating Pill", desc: "Elevated bottom dock" },
                { id: "classic" as const, name: "Classic Bar", desc: "Docked full-width bar" },
              ]).map((opt) => {
                const active = uiPrefs.navStyle === opt.id;
                return (
                  <TouchableOpacity
                    key={opt.id}
                    onPress={() => setUiPrefs({ navStyle: opt.id })}
                    activeOpacity={0.8}
                    style={{
                      flex: 1, borderRadius: 14, padding: 11,
                      backgroundColor: active ? theme.accentSoft : theme.surface,
                      borderColor: active ? theme.accent : theme.border, borderWidth: active ? 2 : 1,
                    }}
                  >
                    <View style={{ height: 34, borderRadius: 9, backgroundColor: theme.bg, borderWidth: 1, borderColor: theme.border, padding: 4, justifyContent: "flex-end", marginBottom: 8 }}>
                      <View style={{
                        height: opt.id === "floating" ? 10 : 8,
                        borderRadius: opt.id === "floating" ? 99 : 2,
                        marginHorizontal: opt.id === "floating" ? 6 : 0,
                        backgroundColor: active ? theme.accent : theme.muted,
                        opacity: active ? 1 : 0.45,
                      }} />
                    </View>
                    <Text style={{ color: theme.text, fontWeight: "800", fontSize: 13 }}>{opt.name}</Text>
                    <Text style={{ color: theme.muted, fontSize: 11, marginTop: 1 }}>{opt.desc}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            {renderToggleRow("Smooth UI animations", "Animate cards, tabs, timer pulse, and nav transitions", uiPrefs.animations, (v) => setUiPrefs({ animations: v }))}
            {renderToggleRow("Compact density", "Tighter padding to fit more items on screen", uiPrefs.compact, (v) => setUiPrefs({ compact: v }))}
            {renderToggleRow("Haptic feedback", "Vibration feedback on nav taps and timer milestones", uiPrefs.haptics, (v) => setUiPrefs({ haptics: v }))}
            {renderToggleRow("Daily focus quote banner", "Show motivational study quote on Dashboard", uiPrefs.showDailyQuote, (v) => setUiPrefs({ showDailyQuote: v }))}
          </Card>

          <Card>
            <SectionTitle title="App Themes" right={<BadgePill label={theme.name} tone="accent" />} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
              <Chip label={`All (${allThemes.length})`} active={themeFilter === "all"} onPress={() => setThemeFilter("all")} />
              <Chip label="Dark" active={themeFilter === "dark"} onPress={() => setThemeFilter("dark")} />
              <Chip label="Light" active={themeFilter === "light"} onPress={() => setThemeFilter("light")} />
              <Chip label="Unlocked" active={themeFilter === "unlocked"} onPress={() => setThemeFilter("unlocked")} />
            </ScrollView>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
              {visibleThemes.map((t) => {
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
                      borderColor: active ? theme.accent : theme.border, borderWidth: active ? 2 : 1,
                      borderRadius: 12, padding: 10, opacity: locked ? 0.65 : 1,
                    }}
                  >
                    <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
                      {active ? <Ionicons name="checkmark" size={13} color={t.onAccent} /> : locked ? <Ionicons name="lock-closed" size={11} color={t.onAccent} /> : null}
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
                  <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Avatar Icon</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Chip label="None" active={!flair.avatar} onPress={() => setFlair({ avatar: "" })} />
                    {ownedAvatars.map((a) => (
                      <Chip
                        key={a.key}
                        icon={getFlairIconName(a.key, "person")}
                        label={a.name.replace("Avatar: ", "")}
                        active={flair.avatar === a.key || flair.avatar === a.icon}
                        onPress={() => setFlair({ avatar: a.key })}
                      />
                    ))}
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
                      return <Chip key={t.key} icon={getFlairIconName(t.key, "ribbon")} label={lbl} active={flair.title === lbl} onPress={() => setFlair({ title: lbl })} />;
                    })}
                  </View>
                </View>
              )}
              {ownedPets.length > 0 && (
                <View>
                  <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Buddy Pet Icon</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <Chip label="None" active={!flair.pet} onPress={() => setFlair({ pet: "" })} />
                    {ownedPets.map((p) => (
                      <Chip
                        key={p.key}
                        icon={getFlairIconName(p.key, "paw")}
                        label={p.name.replace("Pet: ", "")}
                        active={flair.pet === p.key || flair.pet === p.icon}
                        onPress={() => setFlair({ pet: p.key })}
                      />
                    ))}
                  </View>
                </View>
              )}
            </Card>
          )}
        </>
      )}

      {tab === "study" && (
        <>
          <Card>
            <SectionTitle title="Daily Focus Target & Calendar" right={<BadgePill label={`${dailyTarget}m / day`} tone="accent" />} />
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
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 14 }}>
              <TextInput value={dailyTarget} onChangeText={setDailyTarget} keyboardType="numeric" placeholder="15–720 min" placeholderTextColor={theme.muted} style={[inputStyle, { flex: 1 }]} />
              <Btn label="Save Goal" variant="primary" busy={busy} onPress={() => saveSettings({ dailyTargetMin: Number(dailyTarget), week_start: weekStart }, `Study goal saved (${dailyTarget}m)`)} />
            </View>
            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600", marginBottom: 6 }}>Week starts on</Text>
            <SegmentedControl
              value={String(weekStart) as "0" | "1"}
              onChange={(v) => {
                const ws = v === "0" ? 0 : 1;
                setWeekStart(ws);
                saveSettings({ week_start: ws }, `Week now starts on ${ws === 0 ? "Sunday" : "Monday"}`);
              }}
              options={[
                { id: "1", label: "Monday" },
                { id: "0", label: "Sunday" },
              ]}
            />
          </Card>

          <Card>
            <SectionTitle title="Pomodoro & Focus Mode" />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, marginBottom: 12 }}>
              {POMO_PRESETS.map((p) => {
                const matched = work === p.work && shortB === p.short && longB === p.long && rounds === p.rounds;
                return (
                  <Chip
                    key={p.label}
                    label={p.label}
                    active={matched}
                    onPress={() => { setWork(p.work); setShortB(p.short); setLongB(p.long); setRounds(p.rounds); }}
                  />
                );
              })}
            </ScrollView>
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
            {renderToggleRow("Auto-start next phase", "Begin the next focus or break automatically", autoNext, setAutoNext)}
            {renderToggleRow("Zen focus mode while running", "Hide subject & room cards when timer runs", uiPrefs.zenFocus, (v) => setUiPrefs({ zenFocus: v }))}
            {renderToggleRow("Stopwatch lap haptics", "Tactile tap feedback each time you mark a lap split", uiPrefs.stopwatchLapsHaptic, (v) => setUiPrefs({ stopwatchLapsHaptic: v }))}
            {renderToggleRow("Confirm before timer reset", "Ask before discarding a running or elapsed timer", uiPrefs.confirmReset, (v) => setUiPrefs({ confirmReset: v }))}
            <Btn
              label="Save Timer Defaults"
              variant="primary"
              busy={busy}
              style={{ marginTop: 10 }}
              onPress={() => saveSettings({
                pomo_work: Number(work), pomo_short: Number(shortB), pomo_long: Number(longB), pomo_rounds: Number(rounds), auto_next: autoNext,
              }, "Pomodoro defaults saved")}
            />
          </Card>

          <Card>
            <SectionTitle title="Notifications & Focus Audio" />
            {renderToggleRow("Focus timer alerts", "Android notification when Pomodoro or Countdown ends", uiPrefs.timerNotifications, (v) => setUiPrefs({ timerNotifications: v }))}
            {renderToggleRow("Completion chime sound", "Play soft bell chime when timer finishes", uiPrefs.soundEffects, (v) => setUiPrefs({ soundEffects: v }))}
            {renderToggleRow("Ambient audio by default", "Start focus background audio automatically in timer", uiPrefs.ambientAudio, (v) => setUiPrefs({ ambientAudio: v }))}
            {renderToggleRow("Daily study reminder alert", `Local Android reminder at ${uiPrefs.dailyReminderTime}`, uiPrefs.dailyReminder, (v) => setUiPrefs({ dailyReminder: v }))}
            {uiPrefs.dailyReminder && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                {["18:00", "20:00", "21:30", "22:30"].map((tm) => (
                  <Chip key={tm} label={tm} active={uiPrefs.dailyReminderTime === tm} onPress={() => setUiPrefs({ dailyReminderTime: tm })} />
                ))}
              </View>
            )}
          </Card>

          <Card>
            <SectionTitle title="Expense Budget & Currency" right={<BadgePill label={`${uiPrefs.currency}${uiPrefs.monthlyBudget}`} tone="accent" />} />
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Currency Symbol (synced)</Text>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 12 }}>
              {["₹", "$", "€", "£"].map((c) => (
                <Chip
                  key={c}
                  label={c}
                  active={uiPrefs.currency === c}
                  onPress={() => {
                    setUiPrefs({ currency: c });
                    saveSettings({ currency: c }, `Currency updated to ${c}`);
                  }}
                />
              ))}
            </View>
            <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 6 }}>Monthly Study Budget (synced)</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
              {[2000, 5000, 10000, 20000].map((amt) => (
                <Chip
                  key={amt}
                  label={`${uiPrefs.currency}${amt}`}
                  active={uiPrefs.monthlyBudget === amt}
                  onPress={() => {
                    setBudgetDraft(String(amt));
                    setUiPrefs({ monthlyBudget: amt });
                    saveSettings({ monthly_budget: amt }, `Monthly budget set to ${uiPrefs.currency}${amt}`);
                  }}
                />
              ))}
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <TextInput
                value={budgetDraft}
                onChangeText={setBudgetDraft}
                keyboardType="numeric"
                placeholder="5000"
                placeholderTextColor={theme.muted}
                style={[inputStyle, TABULAR, { flex: 1 }]}
              />
              <Btn
                label="Save Budget"
                variant="tonal"
                busy={busy}
                onPress={() => {
                  const val = Math.max(100, Math.round(Number(budgetDraft) || 5000));
                  setBudgetDraft(String(val));
                  setUiPrefs({ monthlyBudget: val });
                  saveSettings({ monthly_budget: val, currency: uiPrefs.currency }, `Synced budget: ${uiPrefs.currency}${val}`);
                }}
              />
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
        </>
      )}

      {tab === "account" && (
        <>
          <Card elevated>
            <SectionTitle title="Profile Picture" />
            <View style={{ flexDirection: "row", alignItems: "center", gap: 14 }}>
              <UserAvatar size={64} name={user?.name} pfp={user?.pfp} flairAvatar={flair.avatar} />
              <View style={{ flex: 1, gap: 8 }}>
                <Text style={{ color: theme.muted, fontSize: 12 }}>
                  Upload a square photo synced with your FocusFlow web profile.
                </Text>
                <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
                  <Btn
                    label="Choose Photo"
                    variant="primary"
                    busy={pfpBusy}
                    icon={<Ionicons name="image-outline" size={16} color={theme.onAccent} />}
                    onPress={pickProfilePhoto}
                    style={{ minHeight: 38, paddingVertical: 8, paddingHorizontal: 12 }}
                    textStyle={{ fontSize: 12.5 }}
                  />
                  {user?.pfp ? (
                    <Btn
                      label="Remove"
                      variant="tonal"
                      busy={pfpBusy}
                      onPress={removeProfilePhoto}
                      style={{ minHeight: 38, paddingVertical: 8, paddingHorizontal: 12 }}
                      textStyle={{ fontSize: 12.5 }}
                    />
                  ) : null}
                </View>
              </View>
            </View>
          </Card>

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

          <Card>
            <SectionTitle title="Data Export & Public Profile" />
            <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 10 }}>
              Free DPDP data portability: export your complete study &amp; expense history or share your public handle.
            </Text>
            <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap" }}>
              <Btn label="Export CSV" variant="tonal" busy={busy} onPress={() => exportStudyData("csv")} style={{ flex: 1 }} />
              <Btn label="Export JSON" variant="tonal" busy={busy} onPress={() => exportStudyData("json")} style={{ flex: 1 }} />
            </View>
            {user?.username ? (
              <Btn
                label={`Share /u/${user.username}`}
                variant="default"
                icon={<Ionicons name="share-social-outline" size={16} color={theme.text} />}
                style={{ marginTop: 8 }}
                onPress={() => Share.share({ message: `Track my FocusFlow progress: ${PUBLIC_URL}/u/${user.username}` })}
              />
            ) : null}
          </Card>

          <Card>
            <SectionTitle title="DPDP Privacy & Rights" right={<BadgePill label={`v${dpdp?.dpdpVersion || "2025.1"}`} tone="accent" />} />
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8 }}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }}>Study Reminder Emails</Text>
                <Text style={{ color: theme.muted, fontSize: 11.5 }}>Withdraw email consent anytime</Text>
              </View>
              <Switch
                value={!(dpdp?.consent?.emails_opt_out)}
                onValueChange={(on) => patchDpdp({ emails_opt_out: !on }, on ? "Email alerts enabled." : "Email consent withdrawn.")}
                trackColor={{ false: theme.border, true: theme.accent }}
              />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 8 }}>
              <View style={{ flex: 1, paddingRight: 10 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }}>Public Profile Visibility</Text>
                <Text style={{ color: theme.muted, fontSize: 11.5 }}>Allow public access to /u/handle</Text>
              </View>
              <Switch
                value={dpdp?.consent?.public_profile !== false}
                onValueChange={(on) => patchDpdp({ public_profile: on }, on ? "Public profile visible." : "Public profile hidden.")}
                trackColor={{ false: theme.border, true: theme.accent }}
              />
            </View>
            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700", marginTop: 8, marginBottom: 4 }}>NOMINEE (DPDP SEC. 14)</Text>
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 8 }}>
              <TextInput value={nomName} onChangeText={setNomName} placeholder="Nominee name" placeholderTextColor={theme.muted} style={[inputStyle, { flex: 1 }]} />
              <TextInput value={nomEmail} onChangeText={setNomEmail} placeholder="Nominee email" autoCapitalize="none" keyboardType="email-address" placeholderTextColor={theme.muted} style={[inputStyle, { flex: 1 }]} />
            </View>
            <Btn label="Save Nominee" variant="tonal" busy={busy} onPress={() => patchDpdp({ nominee_name: nomName, nominee_email: nomEmail }, "Nominee saved.")} />

            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "700", marginTop: 12, marginBottom: 4 }}>GRIEVANCE REDRESSAL (SEC. 13)</Text>
            <TextInput value={grvSubj} onChangeText={setGrvSubj} placeholder="Subject (e.g. Data correction)" placeholderTextColor={theme.muted} style={[inputStyle, { marginBottom: 8 }]} />
            <TextInput value={grvDetails} onChangeText={setGrvDetails} placeholder="Describe your grievance..." multiline placeholderTextColor={theme.muted} style={[inputStyle, { minHeight: 68, textAlignVertical: "top", marginBottom: 8 }]} />
            <Btn label="Submit Grievance" variant="default" busy={busy} disabled={!grvSubj.trim() || !grvDetails.trim()} onPress={submitGrievance} />

            <Btn
              label="Erase Account & All Data"
              variant="danger"
              icon={<Ionicons name="trash-outline" size={16} color="#fff" />}
              style={{ marginTop: 12 }}
              onPress={() => { setEraseConfirm(""); setEraseOpen(true); }}
            />
          </Card>

          <BottomSheetModal visible={eraseOpen} onClose={() => setEraseOpen(false)} title="Confirm Account Erasure">
            <Text style={{ color: theme.muted, fontSize: 13, lineHeight: 19 }}>
              This permanently deletes your FocusFlow account, sessions, subjects, roadmaps, expenses, and consent history. Type DELETE to confirm.
            </Text>
            <TextInput
              value={eraseConfirm}
              onChangeText={setEraseConfirm}
              autoCapitalize="characters"
              placeholder="Type DELETE"
              placeholderTextColor={theme.muted}
              style={inputStyle}
            />
            <Btn
              label="Delete Everything Permanently"
              variant="danger"
              busy={busy}
              disabled={eraseConfirm.trim().toUpperCase() !== "DELETE"}
              onPress={eraseAccount}
            />
          </BottomSheetModal>

          <Card>
            <SectionTitle title="App Preferences" />
            <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 10 }}>
              Restore default theme, Floating Bottom Pill, animations, density, haptics, and Zen focus toggles.
            </Text>
            <Btn
              label="Reset UI Preferences"
              variant="tonal"
              onPress={() => {
                resetUiPrefs();
                Alert.alert("Restored", "Mobile UI preferences restored to defaults.");
              }}
            />
          </Card>
        </>
      )}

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
  const { theme, syncTick } = useApp();
  const [name, setName] = useState("");
  const off = tzOffsetMin();
  const habitsSwr = useSWR<{ disabled?: boolean; habits?: any[] }>(
    `habits_${off}`,
    () => api(`/api/habits?offset=${off}`),
    { syncTick }
  );
  const habits = habitsSwr.data?.disabled ? [] : (habitsSwr.data?.habits || []);

  const toggle = async (id: number) => {
    try {
      const res = await api<{ _queued?: boolean }>("/api/habits", { method: "PATCH", body: JSON.stringify({ id }) }, { queueOffline: true });
      habitsSwr.mutate((prev) => ({
        ...prev,
        habits: (prev?.habits || []).map((h: any) => {
          if (h.id !== id) return h;
          const nextDone = !h.doneToday;
          return {
            ...h,
            doneToday: nextDone,
            streak: Math.max(0, (h.streak || 0) + (nextDone ? 1 : -1)),
            total: Math.max(0, (h.total || 0) + (nextDone ? 1 : -1)),
          };
        }),
      }), { revalidate: !res?._queued });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not update habit");
    }
  };
  const add = async () => {
    const clean = name.trim();
    if (!clean) return;
    const tempId = -Date.now();
    try {
      const res = await api<{ habit?: any; _queued?: boolean }>("/api/habits", { method: "POST", body: JSON.stringify({ name: clean }) }, { queueOffline: true, tempId });
      setName("");
      const created = res?.habit || { id: tempId, name: clean, streak: 0, total: 0, doneToday: false };
      habitsSwr.mutate((prev) => ({ ...prev, habits: [created, ...(prev?.habits || [])] }), { revalidate: !res?._queued });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not add habit");
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={habitsSwr.isRefreshing} onRefresh={habitsSwr.refresh} tintColor={theme.accent} />}
    >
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
            <Btn label={h.doneToday ? "Done" : "Check"} icon={h.doneToday ? <Ionicons name="checkmark" size={15} color={theme.onAccent} /> : undefined} variant={h.doneToday ? "primary" : "default"} onPress={() => toggle(h.id)} />
          </View>
        </Card>
      ))}
    </ScrollView>
  );
}

export function PlannerScreen() {
  const { theme, syncTick } = useApp();
  const plannerSwr = useSWR<{ disabled?: boolean; blocks?: any[] }>("planner", () => api("/api/planner"), { syncTick });
  const blocks = plannerSwr.data?.disabled ? [] : (plannerSwr.data?.blocks || []);
  const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={plannerSwr.isRefreshing} onRefresh={plannerSwr.refresh} tintColor={theme.accent} />}
    >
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
