import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, TextInput, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { useSWR } from "../swr";
import { SUBJECT_ICONS, SubjectIconKey, getSubjectIconMeta, normalizeSubjectIcon } from "../../../lib/subject-icons";
import { fmtMinutes, TABULAR, timeAgo } from "../theme";
import {
  BadgePill, BottomSheetModal, Btn, Card, Chip, EmptyState,
  IconBtn, ProgressBar, ScreenHeader, SegmentedControl,
} from "../ui";

const COLORS = ["#6366f1", "#10b981", "#ec4899", "#f59e0b", "#0ea5e9", "#8b5cf6", "#ef4444"];

export function TasksSubjectsScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { theme, syncOffline, syncTick, showToast } = useApp();
  const initialTab = route.params?.screenTab === "sessions" ? "sessions" : "subjects";
  const [tab, setTab] = useState<"subjects" | "sessions">(initialTab);
  const subSwr = useSWR<{ subjects: any[] }>("subjects", () => api("/api/subjects"), { syncTick });
  const sessSwr = useSWR<{ sessions: any[] }>("sessions", () => api("/api/sessions?limit=60"), { syncTick });
  const subjects = subSwr.data?.subjects || [];
  const sessions = sessSwr.data?.sessions || [];
  const loading = subSwr.isLoading && sessSwr.isLoading;

  const [subjModal, setSubjModal] = useState(false);
  const [editSubjId, setEditSubjId] = useState<number | null>(null);
  const [sName, setSName] = useState("");
  const [sColor, setSColor] = useState(COLORS[0]);
  const [sIcon, setSIcon] = useState<SubjectIconKey | "">("");
  const [sTarget, setSTarget] = useState("300");

  const [sessModal, setSessModal] = useState(false);
  const [mSubjId, setMSubjId] = useState<number | null>(null);
  const [mMin, setMMin] = useState("30");
  const [mTopic, setMTopic] = useState("");
  const [mNotes, setMNotes] = useState("");

  const onRefresh = useCallback(async () => {
    await Promise.allSettled([syncOffline(), subSwr.refresh(), sessSwr.refresh()]);
  }, [syncOffline, subSwr.refresh, sessSwr.refresh]);

  useFocusEffect(useCallback(() => {
    if (route.params?.screenTab === "sessions" || route.params?.screenTab === "subjects") {
      setTab(route.params.screenTab);
    }
  }, [route.params?.screenTab]));

  const openCreateSubject = () => {
    setEditSubjId(null);
    setSName("");
    setSColor(COLORS[subjects.length % COLORS.length]);
    setSIcon("");
    setSTarget("300");
    setSubjModal(true);
  };

  const openEditSubject = (s: any) => {
    setEditSubjId(s.id);
    setSName(s.name || "");
    setSColor(s.color || COLORS[0]);
    setSIcon(normalizeSubjectIcon(s.icon));
    setSTarget(String(s.target_minutes ?? 300));
    setSubjModal(true);
  };

  const saveSubject = async () => {
    if (!sName.trim()) return;
    const payload = { name: sName.trim(), color: sColor, icon: sIcon, target_minutes: Number(sTarget) || 300 };
    try {
      if (editSubjId != null) {
        const res = await api<{ subject?: any; _queued?: boolean }>(
          `/api/subjects/${editSubjId}`,
          { method: "PATCH", body: JSON.stringify(payload) },
          { queueOffline: true }
        );
        setSubjModal(false);
        setEditSubjId(null);
        setSName("");
        subSwr.mutate((prev) => ({
          subjects: (prev?.subjects || []).map((x: any) =>
            x.id === editSubjId ? { ...x, ...payload, ...(res?.subject || {}) } : x
          ),
        }), { revalidate: !res?._queued });
        showToast(res?._queued ? "Subject update queued offline" : "Subject updated", res?._queued ? "warn" : "success");
      } else {
        const tempId = -Date.now();
        const res = await api<{ subject?: any; _queued?: boolean }>(
          "/api/subjects",
          { method: "POST", body: JSON.stringify(payload) },
          { queueOffline: true, tempId }
        );
        const nextSub = res?.subject || { id: tempId, ...payload, total_sec: 0, session_count: 0 };
        setSubjModal(false);
        setSName("");
        subSwr.mutate((prev) => ({ subjects: [...(prev?.subjects || []), nextSub] }), { revalidate: !res?._queued });
        showToast(res?._queued ? "Subject queued offline" : "Subject created", res?._queued ? "warn" : "success");
      }
    } catch (e: any) {
      Alert.alert("Error", e?.message || `Failed to ${editSubjId != null ? "update" : "create"} subject`);
    }
  };

  const deleteSubject = (id: number, name: string) => {
    Alert.alert(`Delete "${name}"?`, "Sessions stay logged under General.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await api<{ _queued?: boolean }>(`/api/subjects/${id}`, { method: "DELETE" }, { queueOffline: true });
            subSwr.mutate((prev) => ({
              subjects: (prev?.subjects || []).filter((s: any) => s.id !== id),
            }), { revalidate: !res?._queued });
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Could not delete subject");
          }
        },
      },
    ]);
  };

  const saveManualSession = async () => {
    const mins = Math.max(1, parseInt(mMin, 10) || 0);
    const tempId = -Date.now();
    try {
      const nowIso = new Date().toISOString();
      const payload = {
        subject_id: mSubjId,
        type: "manual",
        started_at: new Date(Date.now() - mins * 60_000).toISOString(),
        ended_at: nowIso,
        duration_sec: mins * 60,
        topic: mTopic.trim(),
        notes: mNotes.trim(),
      };
      const res = await api<{ session?: any; _queued?: boolean }>(
        "/api/sessions",
        { method: "POST", body: JSON.stringify(payload) },
        { queueOffline: true, tempId }
      );
      const subj = subjects.find((s) => s.id === mSubjId);
      const nextSess = res?.session || {
        id: tempId,
        ...payload,
        subject_name: subj?.name || null,
        subject_color: subj?.color || null,
      };
      setSessModal(false);
      setMTopic("");
      setMNotes("");
      sessSwr.mutate((prev) => ({ sessions: [nextSess, ...(prev?.sessions || [])] }), { revalidate: !res?._queued });
      showToast(res?._queued ? "Session queued offline" : `Logged ${mins}m session`, res?._queued ? "warn" : "success");
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Failed to save session");
    }
  };

  const deleteSession = (id: number) => {
    Alert.alert("Delete session?", "Remove this logged study session?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            const res = await api<{ _queued?: boolean }>(`/api/sessions/${id}`, { method: "DELETE" }, { queueOffline: true });
            sessSwr.mutate((prev) => ({
              sessions: (prev?.sessions || []).filter((se: any) => se.id !== id),
            }), { revalidate: !res?._queued });
          } catch (e: any) {
            Alert.alert("Error", e?.message || "Could not delete session");
          }
        },
      },
    ]);
  };

  const inputStyle = {
    backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1,
    borderRadius: 12, paddingHorizontal: 12, paddingVertical: 11, color: theme.text, fontSize: 14.5,
  } as const;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={subSwr.isRefreshing || sessSwr.isRefreshing} onRefresh={onRefresh} tintColor={theme.accent} />}
      >
        <ScreenHeader
          title="Subjects & Log"
          subtitle={`${subjects.length} subject${subjects.length === 1 ? "" : "s"} · ${sessions.length} recent sessions`}
          right={
            <IconBtn
              icon="add"
              tone="accent"
              label={tab === "subjects" ? "Add subject" : "Log session"}
              onPress={() => (tab === "subjects" ? openCreateSubject() : setSessModal(true))}
            />
          }
        />

        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: "subjects", label: `Subjects (${subjects.length})` },
            { id: "sessions", label: `Session Log (${sessions.length})` },
          ]}
        />

        {tab === "subjects" ? (
          subjects.length === 0 && !loading ? (
            <Card>
              <EmptyState
                icon="book-outline"
                title="No subjects yet"
                hint="Organize your study time by adding subjects with weekly targets."
                action={<Btn label="Add Subject" variant="primary" icon={<Ionicons name="add" size={16} color={theme.onAccent} />} onPress={openCreateSubject} />}
              />
            </Card>
          ) : (
            <View style={{ gap: 10 }}>
              {subjects.map((s) => {
                const mins = Math.round((s.total_sec || 0) / 60);
                const pct = s.target_minutes ? Math.min(100, Math.round((mins / s.target_minutes) * 100)) : 0;
                return (
                  <Card key={s.id}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 }}>
                        <View style={{
                          width: 38, height: 38, borderRadius: 11, backgroundColor: `${s.color}22`,
                          alignItems: "center", justifyContent: "center",
                        }}>
                          <Ionicons name={getSubjectIconMeta(s.icon, s.name).ionicon as any} size={18} color={s.color} />
                        </View>
                        <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15.5, flex: 1 }} numberOfLines={1}>{s.name}</Text>
                      </View>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <TouchableOpacity
                          onPress={() => nav.navigate("Timer", { presetSubjectId: s.id })}
                          style={{
                            flexDirection: "row", alignItems: "center", gap: 4,
                            backgroundColor: theme.accentSoft, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6,
                          }}
                        >
                          <Ionicons name="play" size={12} color={theme.accentText} />
                          <Text style={{ color: theme.accentText, fontSize: 12, fontWeight: "700" }}>Focus</Text>
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => openEditSubject(s)} hitSlop={8} style={{ padding: 6 }}>
                          <Ionicons name="pencil-outline" size={17} color={theme.muted} />
                        </TouchableOpacity>
                        <TouchableOpacity onPress={() => deleteSubject(s.id, s.name)} hitSlop={8} style={{ padding: 6 }}>
                          <Ionicons name="trash-outline" size={18} color={theme.danger} />
                        </TouchableOpacity>
                      </View>
                    </View>
                    <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 6 }}>
                      <Text style={[{ color: theme.muted, fontSize: 12.5 }, TABULAR]}>
                        {fmtMinutes(mins)} total · {s.session_count || 0} sessions
                      </Text>
                      <Text style={[{ color: theme.text, fontSize: 12, fontWeight: "700" }, TABULAR]}>
                        {pct}% of {fmtMinutes(s.target_minutes)}
                      </Text>
                    </View>
                    <ProgressBar ratio={s.target_minutes ? mins / s.target_minutes : 0} color={s.color} />
                  </Card>
                );
              })}
            </View>
          )
        ) : sessions.length === 0 && !loading ? (
          <Card>
            <EmptyState
              icon="time-outline"
              title="No sessions logged"
              hint="Start a Focus Timer or log a manual session to build your history."
              action={<Btn label="Log Manual Session" variant="primary" icon={<Ionicons name="add" size={16} color={theme.onAccent} />} onPress={() => setSessModal(true)} />}
            />
          </Card>
        ) : (
          <Card style={{ paddingVertical: 8 }}>
            {sessions.map((se, i) => (
              <View
                key={se.id}
                style={{
                  flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10,
                  paddingVertical: 11,
                  borderBottomWidth: i === sessions.length - 1 ? 0 : StyleSheetBorderWidth,
                  borderBottomColor: theme.border,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 10, flex: 1, minWidth: 0 }}>
                  <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: se.subject_color || theme.accent, marginTop: 5 }} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14 }} numberOfLines={1}>
                      {se.subject_name || "General"}{se.topic ? ` · ${se.topic}` : ""}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                      <BadgePill label={se.type} tone="muted" />
                      <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>
                        {fmtMinutes(Math.round(se.duration_sec / 60))} · {timeAgo(se.started_at)}
                      </Text>
                    </View>
                    {se.notes ? <Text style={{ color: theme.muted, fontSize: 12, marginTop: 4 }}>{se.notes}</Text> : null}
                  </View>
                </View>
                <TouchableOpacity onPress={() => deleteSession(se.id)} hitSlop={8} style={{ padding: 6 }}>
                  <Ionicons name="trash-outline" size={18} color={theme.danger} />
                </TouchableOpacity>
              </View>
            ))}
          </Card>
        )}
      </ScrollView>

      <BottomSheetModal visible={subjModal} onClose={() => setSubjModal(false)} title={editSubjId != null ? "Edit Subject" : "New Subject"} scrollable>
        <TextInput value={sName} onChangeText={setSName} placeholder="Subject name (e.g. Algorithms)" placeholderTextColor={theme.muted} style={inputStyle} />
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
            <Text style={{ color: theme.muted, fontSize: 12.5, fontWeight: "700" }}>Icon</Text>
            <Text style={{ color: theme.muted, fontSize: 12 }}>
              {sIcon ? getSubjectIconMeta(sIcon, sName).label : `Auto (${getSubjectIconMeta("", sName).label})`}
            </Text>
          </View>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
            <Chip
              label="Auto"
              icon={getSubjectIconMeta("", sName).ionicon as any}
              active={sIcon === ""}
              onPress={() => setSIcon("")}
            />
            {SUBJECT_ICONS.map((item) => {
              const on = sIcon === item.key;
              return (
                <TouchableOpacity
                  key={item.key}
                  onPress={() => setSIcon(item.key)}
                  accessibilityLabel={item.label}
                  style={{
                    width: 38, height: 38, borderRadius: 11,
                    backgroundColor: on ? `${sColor}24` : theme.surface,
                    borderWidth: on ? 1.5 : 1,
                    borderColor: on ? sColor : theme.border,
                    alignItems: "center", justifyContent: "center",
                  }}
                >
                  <Ionicons name={item.ionicon as any} size={18} color={on ? sColor : theme.muted} />
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
        <View style={{ flexDirection: "row", gap: 10, flexWrap: "wrap" }}>
          {COLORS.map((c) => (
            <TouchableOpacity
              key={c}
              onPress={() => setSColor(c)}
              style={{
                width: 34, height: 34, borderRadius: 17, backgroundColor: c,
                borderWidth: sColor === c ? 3 : 0, borderColor: theme.text,
                alignItems: "center", justifyContent: "center",
              }}
            >
              {sColor === c ? <Ionicons name="checkmark" size={16} color="#fff" /> : null}
            </TouchableOpacity>
          ))}
        </View>
        <TextInput value={sTarget} onChangeText={setSTarget} keyboardType="numeric" placeholder="Weekly target minutes (e.g. 300)" placeholderTextColor={theme.muted} style={inputStyle} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn label="Cancel" onPress={() => setSubjModal(false)} style={{ flex: 1 }} />
          <Btn label={editSubjId != null ? "Save Changes" : "Create Subject"} variant="primary" onPress={saveSubject} style={{ flex: 1 }} />
        </View>
      </BottomSheetModal>

      <BottomSheetModal visible={sessModal} onClose={() => setSessModal(false)} title="Log Manual Session">
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Chip label="General" active={mSubjId === null} onPress={() => setMSubjId(null)} />
          {subjects.map((s) => <Chip key={s.id} label={s.name} color={s.color} active={mSubjId === s.id} onPress={() => setMSubjId(s.id)} />)}
        </ScrollView>
        <TextInput value={mMin} onChangeText={setMMin} keyboardType="numeric" placeholder="Duration in minutes (e.g. 45)" placeholderTextColor={theme.muted} style={inputStyle} />
        <TextInput value={mTopic} onChangeText={setMTopic} placeholder="Topic covered (optional)" placeholderTextColor={theme.muted} style={inputStyle} />
        <TextInput value={mNotes} onChangeText={setMNotes} placeholder="Notes (optional)" placeholderTextColor={theme.muted} style={inputStyle} />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Btn label="Cancel" onPress={() => setSessModal(false)} style={{ flex: 1 }} />
          <Btn label="Save Session" variant="primary" onPress={saveManualSession} style={{ flex: 1 }} />
        </View>
      </BottomSheetModal>
    </SafeAreaView>
  );
}

const StyleSheetBorderWidth = 0.75;
