import React, { useCallback, useMemo, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, TextInput, Modal, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { SPRINT_PHASES, SPRINT_TASKS } from "../../../lib/sprint-tasks";
import { useApp } from "../context";
import { api } from "../api";
import { fmtMinutes, timeAgo } from "../theme";
import { Btn, Card, Chip, ProgressBar, SectionTitle } from "../ui";

const COLORS = ["#6366f1", "#10b981", "#ec4899", "#f59e0b", "#0ea5e9", "#8b5cf6", "#ef4444"];

export function TasksSubjectsScreen() {
  const route = useRoute<any>();
  const { theme } = useApp();
  const [tab, setTab] = useState<"sprint" | "subjects" | "sessions">(route.params?.screenTab || "sprint");
  const [loading, setLoading] = useState(true);

  const [completedIds, setCompletedIds] = useState<Set<string>>(new Set());
  const [activeDay, setActiveDay] = useState<number>(1);
  const [mode, setMode] = useState<"standard" | "bed" | "mock">("standard");

  const [subjects, setSubjects] = useState<any[]>([]);
  const [sessions, setSessions] = useState<any[]>([]);

  const [subjModal, setSubjModal] = useState(false);
  const [sName, setSName] = useState("");
  const [sColor, setSColor] = useState(COLORS[0]);
  const [sTarget, setSTarget] = useState("300");

  const [sessModal, setSessModal] = useState(false);
  const [mSubjId, setMSubjId] = useState<number | null>(null);
  const [mMin, setMMin] = useState("30");
  const [mTopic, setMTopic] = useState("");
  const [mNotes, setMNotes] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [tk, su, se] = await Promise.all([
        api("/api/tasks"),
        api("/api/subjects"),
        api("/api/sessions?limit=60"),
      ]);
      setCompletedIds(new Set(tk.completedTaskIds || []));
      setActiveDay(tk.activeDay || 1);
      setMode(tk.mode || "standard");
      setSubjects(su.subjects || []);
      setSessions(se.sessions || []);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not load tasks");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (route.params?.screenTab) setTab(route.params.screenTab);
    load();
  }, [load, route.params?.screenTab]));

  const toggleSprintTask = async (taskId: string) => {
    const nextDone = !completedIds.has(taskId);
    setCompletedIds((prev) => {
      const n = new Set(prev);
      if (nextDone) n.add(taskId);
      else n.delete(taskId);
      return n;
    });
    try {
      await api("/api/tasks", { method: "POST", body: JSON.stringify({ taskId, completed: nextDone }) });
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to update task");
      load();
    }
  };

  const setDayOrMode = async (patch: { activeDay?: number; mode?: "standard" | "bed" | "mock" }) => {
    if (patch.activeDay !== undefined) setActiveDay(patch.activeDay);
    if (patch.mode !== undefined) setMode(patch.mode);
    try {
      await api("/api/tasks", { method: "PATCH", body: JSON.stringify(patch) });
    } catch {}
  };

  const dayTasks = useMemo(() => {
    const targetDay = mode === "bed" ? "bed" : mode === "mock" ? "mock" : activeDay;
    return SPRINT_TASKS.filter((t) => t.day === targetDay);
  }, [mode, activeDay]);

  const activePhase = SPRINT_PHASES.find((p) => {
    if (mode === "bed") return p.id === "bed";
    if (mode === "mock") return p.id === "mock";
    const first = dayTasks[0];
    return p.id === first?.phaseId;
  });

  const saveSubject = async () => {
    if (!sName.trim()) return;
    try {
      await api("/api/subjects", {
        method: "POST",
        body: JSON.stringify({ name: sName.trim(), color: sColor, target_minutes: Number(sTarget) || 300 }),
      });
      setSubjModal(false);
      setSName("");
      load();
    } catch (e: any) { Alert.alert("Error", e?.message || "Failed"); }
  };

  const deleteSubject = (id: number, name: string) => {
    Alert.alert(`Delete "${name}"?`, "Sessions stay logged under General.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { await api(`/api/subjects/${id}`, { method: "DELETE" }); load(); } },
    ]);
  };

  const saveManualSession = async () => {
    const mins = Math.max(1, parseInt(mMin, 10) || 0);
    try {
      await api("/api/sessions", {
        method: "POST",
        body: JSON.stringify({
          subject_id: mSubjId,
          type: "manual",
          duration_sec: mins * 60,
          topic: mTopic.trim(),
          notes: mNotes.trim(),
        }),
      });
      setSessModal(false);
      setMTopic("");
      setMNotes("");
      load();
    } catch (e: any) { Alert.alert("Error", e?.message || "Failed"); }
  };

  const deleteSession = (id: number) => {
    Alert.alert("Delete session?", "Remove this logged study session?", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: async () => { await api(`/api/sessions/${id}`, { method: "DELETE" }); load(); } },
    ]);
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
      >
        <Text style={{ color: theme.text, fontSize: 22, fontWeight: "800" }}>Sprint, Subjects & Log</Text>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Chip label="Sprint Tasks" active={tab === "sprint"} onPress={() => setTab("sprint")} />
          <Chip label={`Subjects (${subjects.length})`} active={tab === "subjects"} onPress={() => setTab("subjects")} />
          <Chip label="Sessions" active={tab === "sessions"} onPress={() => setTab("sessions")} />
        </View>

        {tab === "sprint" && (
          <>
            <Card>
              <View style={{ flexDirection: "row", gap: 8, marginBottom: 10 }}>
                <Chip label="42-Day" active={mode === "standard"} onPress={() => setDayOrMode({ mode: "standard" })} />
                <Chip label="Bed Recovery" active={mode === "bed"} onPress={() => setDayOrMode({ mode: "bed" })} />
                <Chip label="Jan Mock" active={mode === "mock"} onPress={() => setDayOrMode({ mode: "mock" })} />
              </View>
              {mode === "standard" && (
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <Btn label="Prev Day" onPress={() => setDayOrMode({ activeDay: Math.max(1, activeDay - 1) })} style={{ paddingVertical: 6, paddingHorizontal: 10 }} />
                  <Text style={{ color: theme.text, fontWeight: "800", fontSize: 15 }}>Day {activeDay} / 42</Text>
                  <Btn label="Next Day" onPress={() => setDayOrMode({ activeDay: Math.min(42, activeDay + 1) })} style={{ paddingVertical: 6, paddingHorizontal: 10 }} />
                </View>
              )}
              {activePhase && (
                <Text style={{ color: theme.muted, fontSize: 12.5 }}>{activePhase.title} · {activePhase.subtitle}</Text>
              )}
              <View style={{ marginTop: 8 }}>
                <ProgressBar ratio={dayTasks.length ? dayTasks.filter((t) => completedIds.has(t.id)).length / dayTasks.length : 0} />
              </View>
            </Card>

            {dayTasks.map((t) => {
              const done = completedIds.has(t.id);
              return (
                <Card key={t.id}>
                  <TouchableOpacity onPress={() => toggleSprintTask(t.id)} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                    <Ionicons name={done ? "checkbox" : "square-outline"} size={22} color={done ? theme.success : theme.muted} />
                    <View style={{ flex: 1 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                        <Text style={{ color: theme.accent, fontSize: 11.5, fontWeight: "700" }}>{t.subject}</Text>
                        {t.durationMin ? <Text style={{ color: theme.muted, fontSize: 11.5 }}>{t.durationMin}m</Text> : null}
                      </View>
                      <Text style={{ color: done ? theme.muted : theme.text, textDecorationLine: done ? "line-through" : "none", fontWeight: "700", fontSize: 14.5, marginTop: 2 }}>
                        {t.title}
                      </Text>
                      <Text style={{ color: theme.muted, fontSize: 12.5, marginTop: 3 }}>{t.details}</Text>
                    </View>
                  </TouchableOpacity>
                </Card>
              );
            })}
          </>
        )}

        {tab === "subjects" && (
          <>
            <Btn label="+ Add Subject" variant="primary" onPress={() => setSubjModal(true)} />
            {subjects.map((s) => {
              const mins = Math.round((s.total_sec || 0) / 60);
              return (
                <Card key={s.id}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <View style={{ width: 12, height: 12, borderRadius: 12, backgroundColor: s.color }} />
                      <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>{s.name}</Text>
                    </View>
                    <TouchableOpacity onPress={() => deleteSubject(s.id, s.name)}>
                      <Ionicons name="trash-outline" size={18} color={theme.danger} />
                    </TouchableOpacity>
                  </View>
                  <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 6 }}>
                    {fmtMinutes(mins)} total · {s.session_count || 0} sessions · Target {fmtMinutes(s.target_minutes)}/wk
                  </Text>
                  <ProgressBar ratio={s.target_minutes ? mins / s.target_minutes : 0} color={s.color} />
                </Card>
              );
            })}
          </>
        )}

        {tab === "sessions" && (
          <>
            <Btn label="+ Log Manual Session" variant="primary" onPress={() => setSessModal(true)} />
            <Card>
              <SectionTitle title={`Recent (${sessions.length})`} />
              {sessions.map((se) => (
                <View key={se.id} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 8, borderBottomWidth: 0.5, borderBottomColor: theme.border }}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ color: theme.text, fontWeight: "700", fontSize: 13.5 }}>
                      {se.subject_name || "General"}{se.topic ? ` · ${se.topic}` : ""}
                    </Text>
                    <Text style={{ color: theme.muted, fontSize: 12 }}>
                      {fmtMinutes(Math.round(se.duration_sec / 60))} · {se.type} · {timeAgo(se.started_at)}
                    </Text>
                    {se.notes ? <Text style={{ color: theme.muted, fontSize: 11.5, marginTop: 2 }}>{se.notes}</Text> : null}
                  </View>
                  <TouchableOpacity onPress={() => deleteSession(se.id)}>
                    <Ionicons name="trash-outline" size={17} color={theme.danger} />
                  </TouchableOpacity>
                </View>
              ))}
            </Card>
          </>
        )}
      </ScrollView>

      <Modal visible={subjModal} transparent animationType="slide" onRequestClose={() => setSubjModal(false)}>
        <View style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 12 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: "800" }}>New Subject</Text>
            <TextInput value={sName} onChangeText={setSName} placeholder="Subject name" placeholderTextColor={theme.muted} style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              {COLORS.map((c) => (
                <TouchableOpacity key={c} onPress={() => setSColor(c)} style={{ width: 28, height: 28, borderRadius: 28, backgroundColor: c, borderWidth: sColor === c ? 3 : 0, borderColor: "#fff" }} />
              ))}
            </View>
            <TextInput value={sTarget} onChangeText={setSTarget} keyboardType="numeric" placeholder="Weekly target minutes" placeholderTextColor={theme.muted} style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Btn label="Cancel" onPress={() => setSubjModal(false)} style={{ flex: 1 }} />
              <Btn label="Create" variant="primary" onPress={saveSubject} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={sessModal} transparent animationType="slide" onRequestClose={() => setSessModal(false)}>
        <View style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }}>
          <View style={{ backgroundColor: theme.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 18, gap: 10 }}>
            <Text style={{ color: theme.text, fontSize: 17, fontWeight: "800" }}>Log Manual Session</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              <Chip label="General" active={mSubjId === null} onPress={() => setMSubjId(null)} />
              {subjects.map((s) => <Chip key={s.id} label={s.name} color={s.color} active={mSubjId === s.id} onPress={() => setMSubjId(s.id)} />)}
            </ScrollView>
            <TextInput value={mMin} onChangeText={setMMin} keyboardType="numeric" placeholder="Minutes (e.g. 45)" placeholderTextColor={theme.muted} style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }} />
            <TextInput value={mTopic} onChangeText={setMTopic} placeholder="Topic (optional)" placeholderTextColor={theme.muted} style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }} />
            <TextInput value={mNotes} onChangeText={setMNotes} placeholder="Notes (optional)" placeholderTextColor={theme.muted} style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 10, padding: 11, color: theme.text }} />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <Btn label="Cancel" onPress={() => setSessModal(false)} style={{ flex: 1 }} />
              <Btn label="Save Session" variant="primary" onPress={saveManualSession} style={{ flex: 1 }} />
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}
