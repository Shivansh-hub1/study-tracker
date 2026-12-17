import React, { useCallback, useEffect, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TextInput, Alert, TouchableOpacity } from "react-native";
import { useNavigation } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { useSWR } from "../swr";
import { APP_THEMES, fmtTimer, getFlairIconName, TABULAR } from "../theme";
import { BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState, SectionTitle } from "../ui";
import {
  DAY_NAMES, Slot, SlotCategory, buildNightOwlJeeSchedule, calcSlotMinutes,
  normalizeSlots, parseHM, resolveSubjectForSlot, slotCategoryOf, todayIsoWeekday, toHM,
} from "../../../lib/timetable";

const SHOP_CATS = ["All", "Utility", "Unlocks", "Themes", "Profile", "Pets", "Cosmetics"];

export function ShopScreen() {
  const { theme, themeId, setThemeId, setFlair, syncTick } = useApp();
  const [cat, setCat] = useState("All");
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const { data, isRefreshing, refresh, mutate } = useSWR<any>(
    "shop",
    () => api("/api/shop"),
    { syncTick }
  );

  const buyOrEquip = async (item: any) => {
    if (item.owned) {
      if (item.key.startsWith("theme_")) setThemeId(item.key.replace("theme_", ""));
      else if (item.key.startsWith("avatar_")) setFlair({ avatar: item.key });
      else if (item.key.startsWith("pet_")) setFlair({ pet: item.key });
      else if (item.key.startsWith("title_")) setFlair({ title: item.name.replace("Title: ", "") });
      Alert.alert("Equipped", item.name);
      return;
    }
    setBusyKey(item.key);
    try {
      const res = await api("/api/shop", { method: "POST", body: JSON.stringify({ item: item.key }) });
      mutate((prev: any) => {
        if (!prev) return prev;
        const nextItems = (prev.items || []).map((x: any) =>
          x.key === item.key && !x.repeatable ? { ...x, owned: true } : x
        );
        const spentNext = typeof res?.spent === "number" ? res.spent : (prev.spent || 0) + (item.cost || 0);
        const xpAvailNext = typeof res?.xpAvailable === "number" ? res.xpAvailable : Math.max(0, (prev.xpAvailable || 0) - (item.cost || 0));
        return { ...prev, items: nextItems, spent: spentNext, xpAvailable: xpAvailNext };
      });
      Alert.alert("Unlocked!", `Purchased ${item.name}`);
    } catch (e: any) {
      Alert.alert("Cannot purchase", e?.message || "Not enough XP");
    } finally {
      setBusyKey(null);
    }
  };

  const items = (data?.items || []).filter(
    (i: any) =>
      !(i.key?.startsWith("theme_") && !APP_THEMES[i.key.replace("theme_", "")]) &&
      (cat === "All" || i.cat === cat)
  );

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={isRefreshing} onRefresh={refresh} tintColor={theme.accent} />}
    >
      <Card elevated>
        <Text style={{ color: theme.muted, fontSize: 11.5, fontWeight: "700", letterSpacing: 0.6 }}>AVAILABLE XP</Text>
        <Text style={[{ color: theme.accentText, fontSize: 30, fontWeight: "800", marginTop: 2 }, TABULAR]}>{data?.xpAvailable ?? 0} XP</Text>
        <Text style={[{ color: theme.muted, fontSize: 12, marginTop: 2 }, TABULAR]}>Total earned: {data?.xp ?? 0} · Spent: {data?.spent ?? 0}</Text>
      </Card>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {SHOP_CATS.map((c) => <Chip key={c} label={c} active={cat === c} onPress={() => setCat(c)} />)}
      </ScrollView>

      {items.map((item: any) => {
        const isEquippedTheme = item.key.startsWith("theme_") && themeId === item.key.replace("theme_", "");
        return (
          <Card key={item.key}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
              <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: theme.accentSoft, borderWidth: 1, borderColor: theme.accent + "33", alignItems: "center", justifyContent: "center" }}>
                <Ionicons name={getFlairIconName(item.key, "sparkles")} size={20} color={theme.accentText} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5 }}>{item.name}</Text>
                <Text style={{ color: theme.muted, fontSize: 12, marginTop: 2 }}>{item.desc}</Text>
              </View>
              <Btn
                variant={item.owned ? "tonal" : "primary"}
                busy={busyKey === item.key}
                label={isEquippedTheme ? "Active" : item.owned ? "Equip" : `${item.cost} XP`}
                onPress={() => buyOrEquip(item)}
                style={{ minHeight: 38, paddingVertical: 8, paddingHorizontal: 12 }}
                textStyle={{ fontSize: 12 }}
              />
            </View>
          </Card>
        );
      })}
    </ScrollView>
  );
}

export function RoomScreen() {
  const { theme, user } = useApp();
  const [codeInput, setCodeInput] = useState("");
  const [activeCode, setActiveCode] = useState<string | null>(null);
  const [room, setRoom] = useState<any>(null);
  const [displayRem, setDisplayRem] = useState(1500);
  const [taskInput, setTaskInput] = useState("");

  const memberId = `u_${user?.id || "anon"}`;

  const join = async (code: string) => {
    const clean = code.trim().toUpperCase();
    if (!clean) return;
    try {
      const res = await api(`/api/room/${clean}`, {
        method: "POST",
        body: JSON.stringify({ action: "join", memberId, name: user?.name || "Student", task: taskInput }),
      });
      setActiveCode(clean);
      setRoom(res);
      setDisplayRem(res.timer?.remainingSec ?? 1500);
    } catch (e: any) { Alert.alert("Room error", e?.message || "Failed to join"); }
  };

  const createRandom = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let c = "";
    for (let i = 0; i < 6; i++) c += chars[Math.floor(Math.random() * chars.length)];
    join(c);
  };

  const act = async (action: string, extra: any = {}) => {
    if (!activeCode) return;
    try {
      const res = await api(`/api/room/${activeCode}`, {
        method: "POST",
        body: JSON.stringify({ action, memberId, from: user?.name || "Buddy", ...extra }),
      });
      setRoom(res);
      setDisplayRem(res.timer?.remainingSec ?? 0);
    } catch {}
  };

  useEffect(() => {
    if (!activeCode) return;
    const poll = setInterval(async () => {
      try {
        const res = await api(`/api/room/${activeCode}`, {
          method: "POST",
          body: JSON.stringify({ action: "heartbeat", memberId, task: taskInput }),
        });
        setRoom(res);
        setDisplayRem(res.timer?.remainingSec ?? 0);
      } catch {}
    }, 3000);
    const tick = setInterval(() => {
      setDisplayRem((r) => (room?.timer?.status === "running" && r > 0 ? r - 1 : r));
    }, 1000);
    return () => { clearInterval(poll); clearInterval(tick); };
  }, [activeCode, memberId, taskInput, room?.timer?.status]);

  if (!activeCode) {
    return (
      <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 14 }}>
        <Card>
          <SectionTitle title="Study Buddy Room" />
          <Text style={{ color: theme.muted, fontSize: 13, marginBottom: 12 }}>
            Share a 6-character code to sync timers and live reactions with friends.
          </Text>
          <TextInput
            value={taskInput}
            onChangeText={setTaskInput}
            placeholder="What are you working on? (optional)"
            placeholderTextColor={theme.muted}
            style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11, color: theme.text, marginBottom: 10 }}
          />
          <Btn label="Create New Room" variant="primary" onPress={createRandom} />
        </Card>

        <Card>
          <SectionTitle title="Join by Code" />
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={codeInput}
              onChangeText={setCodeInput}
              autoCapitalize="characters"
              placeholder="e.g. A7K9P2"
              placeholderTextColor={theme.muted}
              style={{ flex: 1, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11, color: theme.text }}
            />
            <Btn label="Join" variant="primary" onPress={() => join(codeInput)} />
          </View>
        </Card>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={{ flex: 1, backgroundColor: theme.bg }} contentContainerStyle={{ padding: 16, gap: 14 }}>
      <Card elevated style={{ alignItems: "center", paddingVertical: 22 }}>
        <BadgePill label={`ROOM ${activeCode}`} tone="accent" />
        <Text style={[{ color: theme.text, fontSize: 54, fontWeight: "800", marginVertical: 10 }, TABULAR]}>{fmtTimer(displayRem)}</Text>
        <View style={{ flexDirection: "row", gap: 8, width: "100%" }}>
          <Btn
            variant="primary"
            label={room?.timer?.status === "running" ? "Pause" : "Start"}
            onPress={() => act(room?.timer?.status === "running" ? "pause" : "start")}
            style={{ flex: 1 }}
          />
          <Btn label="25m Work" onPress={() => act("reset", { mode: "work", durationSec: 1500 })} />
          <Btn label="5m Break" onPress={() => act("reset", { mode: "break", durationSec: 300 })} />
        </View>
        <View style={{ flexDirection: "row", gap: 10, marginTop: 14 }}>
          {["🔥", "👏", "⚡", "☕"].map((emoji) => (
            <Btn key={emoji} label={emoji} onPress={() => act("react", { emoji })} style={{ minHeight: 38, paddingVertical: 6, paddingHorizontal: 12 }} />
          ))}
        </View>
      </Card>

      {(room?.reactions?.length || 0) > 0 && (
        <Card>
          <Text style={{ color: theme.text, fontSize: 13 }}>
            {room.reactions.slice(-4).map((r: any) => `${r.from}: ${r.emoji}`).join("   ")}
          </Text>
        </Card>
      )}

      <Card>
        <SectionTitle title={`Members (${room?.memberList?.length || 0})`} />
        {(room?.memberList || []).map((m: any) => (
          <View key={m.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 7 }}>
            <Text style={{ color: theme.text, fontWeight: "600" }}>{m.name}</Text>
            <Text style={{ color: theme.muted, fontSize: 12.5 }}>{m.task || "Focusing"}</Text>
          </View>
        ))}
        <Btn
          label="Leave Room"
          variant="danger"
          onPress={async () => { await act("leave"); setActiveCode(null); setRoom(null); }}
          style={{ marginTop: 12 }}
        />
      </Card>
    </ScrollView>
  );
}

const DAY_LABELS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const SLOT_CATS: Array<{ value: SlotCategory; label: string }> = [
  { value: "study", label: "Concept" },
  { value: "pyq", label: "PYQs" },
  { value: "revision", label: "Revision" },
  { value: "webdev", label: "Web Dev" },
  { value: "break", label: "Break" },
];

export function TimetablesScreen() {
  const nav = useNavigation<any>();
  const { theme, syncTick } = useApp();
  const [busy, setBusy] = useState(false);
  const [selectedDay, setSelectedDay] = useState<number>(() => todayIsoWeekday(new Date(Date.now() - 4 * 3600_000)));
  const [editCtx, setEditCtx] = useState<{ ttId: number; slotId?: string } | null>(null);
  const [eTitle, setETitle] = useState("");
  const [eDay, setEDay] = useState(1);
  const [eCat, setECat] = useState<SlotCategory>("study");
  const [eSubId, setESubId] = useState<number | null>(null);
  const [eStart, setEStart] = useState("18:00");
  const [eEnd, setEEnd] = useState("19:30");

  const ttSwr = useSWR<{ timetables: any[] }>("timetables", () => api("/api/timetables"), { syncTick });
  const subSwr = useSWR<{ subjects: any[] }>("subjects", () => api("/api/subjects"), { syncTick });

  const items = ttSwr.data?.timetables || [];
  const subjects = subSwr.data?.subjects || [];
  const loading = ttSwr.isLoading;

  const onRefresh = useCallback(async () => {
    await Promise.all([ttSwr.refresh(), subSwr.refresh()]);
  }, [ttSwr.refresh, subSwr.refresh]);

  const loadNightOwlPreset = async () => {
    setBusy(true);
    try {
      const preset = buildNightOwlJeeSchedule(subjects);
      const tempId = -Date.now();
      const res = await api<{ timetable?: any; _queued?: boolean }>("/api/timetables", {
        method: "POST",
        body: JSON.stringify({ name: preset.name, preset: "night_owl_jee", config: preset.config, slots: preset.slots, save: true }),
      }, { queueOffline: true, tempId });
      const created = res?.timetable || { id: tempId, name: preset.name, config: preset.config, slots: preset.slots };
      ttSwr.mutate((prev) => ({ timetables: [created, ...(prev?.timetables || [])] }), { revalidate: !res?._queued });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not load JEE + WebDev schedule");
    } finally {
      setBusy(false);
    }
  };

  const startSlotInTimer = (sl: Slot) => {
    const matched = sl.type === "break" ? null : resolveSubjectForSlot(sl, subjects);
    const parent = nav.getParent?.();
    const params = {
      presetSubjectId: matched?.id ?? null,
      presetSubjectName: matched?.name || sl.subjectName || "",
      presetMinutes: Math.max(1, Math.round(sl.minutes || 30)),
      presetTopic: sl.title || matched?.name || "Scheduled session",
      autoStart: true,
      presetNonce: Date.now(),
    };
    if (parent) parent.navigate("Timer", params);
    else nav.navigate("Timer", params);
  };

  const openEditModal = (ttId: number, sl?: Slot) => {
    if (sl) {
      setETitle(sl.title || "");
      setEDay(sl.day);
      setECat(slotCategoryOf(sl));
      const matched = resolveSubjectForSlot(sl, subjects);
      setESubId(matched?.id ?? sl.subjectId ?? null);
      setEStart(sl.start);
      setEEnd(sl.end);
      setEditCtx({ ttId, slotId: sl.id });
    } else {
      setETitle("");
      setEDay(selectedDay);
      setECat("study");
      setESubId(null);
      setEStart("18:00");
      setEEnd("19:00");
      setEditCtx({ ttId });
    }
  };

  const saveEditSlot = async () => {
    if (!editCtx) return;
    const tt = items.find((x) => x.id === editCtx.ttId);
    if (!tt) return;
    if (!Number.isFinite(parseHM(eStart)) || !Number.isFinite(parseHM(eEnd))) {
      Alert.alert("Invalid time", "Use HH:MM 24h format (e.g. 06:45 or 18:00).");
      return;
    }
    const mins = calcSlotMinutes(eStart, eEnd);
    const subj = subjects.find((s) => s.id === eSubId);
    const curSlots: Slot[] = normalizeSlots(tt.slots || []);
    let nextSlots: Slot[];
    if (editCtx.slotId) {
      nextSlots = curSlots.map((s) =>
        s.id === editCtx.slotId
          ? {
              ...s,
              day: eDay,
              start: eStart,
              end: eEnd,
              type: eCat === "break" ? "break" : "study",
              category: eCat,
              title: eTitle.trim() || (eCat === "break" ? "Break" : "Study Session"),
              subjectId: eCat === "break" ? null : eSubId,
              subjectName: eCat === "break" ? "" : subj?.name || s.subjectName || "",
              minutes: mins,
            }
          : s
      );
    } else {
      nextSlots = [
        ...curSlots,
        {
          id: `m_${eDay}_${eStart.replace(":", "")}_${Date.now()}`,
          day: eDay,
          start: eStart,
          end: eEnd,
          type: eCat === "break" ? "break" : "study",
          category: eCat,
          title: eTitle.trim() || (eCat === "break" ? "Break" : "Study Session"),
          subjectId: eCat === "break" ? null : eSubId,
          subjectName: eCat === "break" ? "" : subj?.name || "",
          minutes: mins,
        },
      ];
    }
    const normalized = normalizeSlots(nextSlots);
    setEditCtx(null);
    const res = await api<{ timetable?: any; _queued?: boolean }>(
      `/api/timetables/${tt.id}`,
      { method: "PATCH", body: JSON.stringify({ slots: normalized }) },
      { queueOffline: true }
    );
    ttSwr.mutate(
      (prev) => ({
        timetables: (prev?.timetables || []).map((x: any) =>
          x.id === tt.id ? (res?.timetable || { ...x, slots: normalized }) : x
        ),
      }),
      { revalidate: !res?._queued }
    );
  };

  const removeTimetable = async (id: number) => {
    try {
      const res = await api<{ _queued?: boolean }>(`/api/timetables/${id}`, { method: "DELETE" }, { queueOffline: true });
      ttSwr.mutate((prev) => ({
        timetables: (prev?.timetables || []).filter((x: any) => x.id !== id),
      }), { revalidate: !res?._queued });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not delete timetable");
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: theme.bg }}
      contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
      refreshControl={<RefreshControl refreshing={ttSwr.isRefreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
    >
      <Btn label="Load JEE + WebDev Night-Owl Schedule" variant="primary" busy={busy} onPress={loadNightOwlPreset} />

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
        {[1, 2, 3, 4, 5, 6, 7].map((d) => (
          <Chip key={d} label={DAY_NAMES[d]} active={selectedDay === d} onPress={() => setSelectedDay(d)} />
        ))}
      </ScrollView>

      {items.length === 0 && !loading ? (
        <Card><EmptyState icon="calendar-outline" title="No timetables yet" hint="Tap Load JEE + WebDev Schedule above to create your 6:30 AM + 6 PM–2:30 AM plan." /></Card>
      ) : items.map((tt) => {
        const daySlots = normalizeSlots(tt.slots || []).filter((sl) => sl.day === selectedDay);
        return (
          <Card key={tt.id}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 10, gap: 8 }}>
              <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15, flex: 1 }} numberOfLines={1}>{tt.name}</Text>
              <Btn
                label="+ Block"
                variant="tonal"
                onPress={() => openEditModal(tt.id)}
                style={{ minHeight: 34, paddingVertical: 5, paddingHorizontal: 10 }}
                textStyle={{ fontSize: 11.5 }}
              />
              <Btn
                label="Delete"
                variant="danger"
                onPress={() => removeTimetable(tt.id)}
                style={{ minHeight: 34, paddingVertical: 5, paddingHorizontal: 10 }}
                textStyle={{ fontSize: 11.5 }}
              />
            </View>
            {daySlots.length === 0 ? (
              <Text style={{ color: theme.muted, fontSize: 12.5 }}>No slots on {DAY_NAMES[selectedDay]} yet.</Text>
            ) : daySlots.map((sl, i) => {
              const sObj = sl.type === "break" ? null : resolveSubjectForSlot(sl, subjects);
              const isBreak = sl.type === "break";
              return (
                <TouchableOpacity
                  key={sl.id || i}
                  activeOpacity={0.75}
                  onPress={() => startSlotInTimer(sl)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 10,
                    paddingVertical: 9,
                    borderBottomWidth: 0.5,
                    borderBottomColor: theme.border,
                  }}
                >
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[{ color: theme.muted, fontSize: 11.5 }, TABULAR]}>
                      {sl.start}–{sl.end} · {sl.minutes}m
                    </Text>
                    <Text style={{ color: isBreak ? theme.muted : theme.text, fontWeight: "700", fontSize: 13 }} numberOfLines={1}>
                      {sl.title || sObj?.name || (isBreak ? "Break" : "Study")}
                    </Text>
                  </View>
                  <TouchableOpacity
                    onPress={() => openEditModal(tt.id, sl)}
                    hitSlop={8}
                    style={{ paddingHorizontal: 8, paddingVertical: 6, borderRadius: 8, backgroundColor: theme.surfaceAlt }}
                  >
                    <Ionicons name="pencil-outline" size={14} color={theme.text} />
                  </TouchableOpacity>
                  <TouchableOpacity
                    onPress={() => startSlotInTimer(sl)}
                    style={{
                      flexDirection: "row", alignItems: "center", gap: 4,
                      paddingHorizontal: 10, paddingVertical: 6, borderRadius: 9,
                      backgroundColor: isBreak ? theme.surfaceAlt : theme.accent,
                    }}
                  >
                    <Ionicons name="play" size={12} color={isBreak ? theme.text : theme.onAccent} />
                    <Text style={{ color: isBreak ? theme.text : theme.onAccent, fontSize: 11.5, fontWeight: "700" }}>Start</Text>
                  </TouchableOpacity>
                </TouchableOpacity>
              );
            })}
          </Card>
        );
      })}

      <BottomSheetModal visible={!!editCtx} onClose={() => setEditCtx(null)} title={editCtx?.slotId ? "Edit Block" : "Add Block"} scrollable>
        <TextInput
          value={eTitle}
          onChangeText={setETitle}
          placeholder="Session title (e.g. Deep Physics — Theory)"
          placeholderTextColor={theme.muted}
          style={{ backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11 }}
        />
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {SLOT_CATS.map((c) => (
            <Chip key={c.value} label={c.label} active={eCat === c.value} onPress={() => setECat(c.value)} />
          ))}
        </View>
        {eCat !== "break" && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
            <Chip label="Auto Subject" active={eSubId === null} onPress={() => setESubId(null)} />
            {subjects.map((s) => (
              <Chip key={s.id} label={s.name} active={eSubId === s.id} color={s.color} onPress={() => setESubId(s.id)} />
            ))}
          </View>
        )}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <TextInput
            value={eStart}
            onChangeText={setEStart}
            placeholder="Start (HH:MM)"
            placeholderTextColor={theme.muted}
            style={{ flex: 1, backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11 }}
          />
          <TextInput
            value={eEnd}
            onChangeText={setEEnd}
            placeholder="End (HH:MM)"
            placeholderTextColor={theme.muted}
            style={{ flex: 1, backgroundColor: theme.surface, color: theme.text, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11 }}
          />
        </View>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
          {[15, 25, 30, 45, 60, 90].map((m) => (
            <Chip
              key={m}
              label={`${m}m`}
              active={calcSlotMinutes(eStart, eEnd) === m}
              onPress={() => {
                const st = parseHM(eStart);
                if (Number.isFinite(st)) setEEnd(toHM(st + m));
              }}
            />
          ))}
        </View>
        <Btn label="Save Block" variant="primary" onPress={saveEditSlot} />
      </BottomSheetModal>
    </ScrollView>
  );
}
