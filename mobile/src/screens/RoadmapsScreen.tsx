import React, { useCallback, useState } from "react";
import { View, Text, ScrollView, RefreshControl, TouchableOpacity, TextInput, Alert } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api } from "../api";
import { fmtMinutes, TABULAR } from "../theme";
import { BadgePill, Btn, Card, EmptyState, ProgressBar, ScreenHeader, SegmentedControl } from "../ui";

type Tab = "dsa" | "webdev" | "revision";

export function RoadmapsScreen() {
  const { theme } = useApp();
  const [tab, setTab] = useState<Tab>("dsa");
  const [dsa, setDsa] = useState<any>(null);
  const [web, setWeb] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, w] = await Promise.all([api("/api/dsa"), api("/api/webdev")]);
      setDsa(d);
      setWeb(w);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Could not load roadmaps");
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const activeData = tab === "webdev" ? web : dsa;
  const endpoint = tab === "webdev" ? "/api/webdev" : "/api/dsa";

  const updateTopic = async (ep: string, body: any) => {
    try {
      const res = await api(ep, { method: "PATCH", body: JSON.stringify(body) });
      if (ep === "/api/dsa") setDsa(res);
      else setWeb(res);
    } catch (e: any) {
      Alert.alert("Update failed", e?.message || "Could not update");
    }
  };

  const postAction = async (ep: string, body: any) => {
    try {
      const res = await api(ep, { method: "POST", body: JSON.stringify(body) });
      if (ep === "/api/dsa") setDsa(res);
      else setWeb(res);
    } catch (e: any) {
      Alert.alert("Error", e?.message || "Action failed");
    }
  };

  const cycleStatus = (t: any) => {
    const next = t.status === "todo" ? "doing" : t.status === "doing" ? "done" : "todo";
    updateTopic(endpoint, { key: t.key, status: next });
  };

  const renderTrack = () => {
    if (!activeData) return null;
    const topics = (activeData.topics || []).filter((t: any) =>
      !q.trim() || `${t.title} ${t.blurb || ""}`.toLowerCase().includes(q.trim().toLowerCase())
    );
    return (
      <>
        <Card elevated>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <Text style={[{ color: theme.text, fontWeight: "700", fontSize: 15 }, TABULAR]}>
              {tab === "dsa" ? "DSA Journey" : "WebDev Roadmap"} ({activeData.done}/{activeData.total})
            </Text>
            <BadgePill label={fmtMinutes(Math.round((activeData.total_sec || 0) / 60))} tone="accent" />
          </View>
          <ProgressBar ratio={activeData.total ? activeData.done / activeData.total : 0} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 10 }}>
            <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>
              Revised: {activeData.revised_count || 0} · Due: {activeData.revision_due?.length || 0}
            </Text>
            <TouchableOpacity
              hitSlop={8}
              onPress={() => Alert.alert("Reset progress?", "Reset all topics in this track back to todo?", [
                { text: "Cancel", style: "cancel" },
                { text: "Reset", style: "destructive", onPress: () => postAction(endpoint, { action: "reset" }) },
              ])}
            >
              <Text style={{ color: theme.danger, fontSize: 12.5, fontWeight: "700" }}>Reset Track</Text>
            </TouchableOpacity>
          </View>
        </Card>

        <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1, borderRadius: 14, paddingHorizontal: 12 }}>
          <Ionicons name="search-outline" size={17} color={theme.muted} />
          <TextInput
            value={q}
            onChangeText={setQ}
            placeholder="Filter modules..."
            placeholderTextColor={theme.muted}
            style={{ flex: 1, paddingHorizontal: 8, paddingVertical: 11, color: theme.text, fontSize: 14.5 }}
          />
          {q ? (
            <TouchableOpacity onPress={() => setQ("")} hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={theme.muted} />
            </TouchableOpacity>
          ) : null}
        </View>

        {topics.length === 0 ? (
          <Card><EmptyState icon="search-outline" title="No modules match" hint="Clear your search filter to view all topics." /></Card>
        ) : topics.map((t: any) => {
          const isOpen = expanded === t.key;
          const tone = t.status === "done" ? "success" : t.status === "doing" ? "accent" : "muted";
          const label = t.status === "done" ? "Done" : t.status === "doing" ? "Doing" : "Todo";
          return (
            <Card key={t.key} style={{ padding: 13 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <TouchableOpacity onPress={() => cycleStatus(t)} hitSlop={6}>
                  <BadgePill label={label} tone={tone} />
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setExpanded(isOpen ? null : t.key)} style={{ flex: 1, minHeight: 36, justifyContent: "center" }}>
                  <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5 }}>{t.title}</Text>
                  <Text style={[{ color: theme.muted, fontSize: 11.5, marginTop: 1 }, TABULAR]} numberOfLines={1}>
                    {t.lectures?.length ? `${t.lecture_idx}/${t.lectures.length} lectures · ` : ""}{fmtMinutes(Math.round((t.seconds || 0) / 60))}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={() => setExpanded(isOpen ? null : t.key)} hitSlop={8} style={{ padding: 6 }}>
                  <Ionicons name={isOpen ? "chevron-up" : "chevron-down"} size={18} color={theme.muted} />
                </TouchableOpacity>
              </View>

              {isOpen && (
                <View style={{ marginTop: 10, paddingTop: 10, borderTopWidth: 0.75, borderTopColor: theme.border, gap: 6 }}>
                  {t.blurb ? <Text style={{ color: theme.muted, fontSize: 12.5, marginBottom: 4 }}>{t.blurb}</Text> : null}
                  <Btn
                    label="Complete All Above"
                    variant="tonal"
                    onPress={() => postAction(endpoint, { action: "complete_above", key: t.key })}
                    style={{ minHeight: 38, paddingVertical: 7, marginBottom: 4 }}
                    textStyle={{ fontSize: 12 }}
                  />
                  {(t.lectures || []).map((lec: string, idx: number) => {
                    const checked = idx < t.lecture_idx;
                    return (
                      <TouchableOpacity
                        key={idx}
                        onPress={() => updateTopic(endpoint, { key: t.key, lecture_idx: checked ? idx : idx + 1 })}
                        style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 40, paddingVertical: 6 }}
                      >
                        <Ionicons name={checked ? "checkbox" : "square-outline"} size={20} color={checked ? theme.success : theme.muted} />
                        <Text style={{ color: checked ? theme.muted : theme.text, textDecorationLine: checked ? "line-through" : "none", fontSize: 13.5, flex: 1 }}>
                          {lec}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
              )}
            </Card>
          );
        })}
      </>
    );
  };

  const renderRevision = () => {
    const due = [
      ...(dsa?.revision_due || []).map((x: any) => ({ ...x, track: "DSA", ep: "/api/dsa" })),
      ...(web?.revision_due || []).map((x: any) => ({ ...x, track: "WebDev", ep: "/api/webdev" })),
    ];
    const upcoming = [
      ...(dsa?.revision_upcoming || []).map((x: any) => ({ ...x, track: "DSA" })),
      ...(web?.revision_upcoming || []).map((x: any) => ({ ...x, track: "WebDev" })),
    ].slice(0, 12);

    return (
      <>
        <Card>
          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 15 }}>SM-2 Revision Queue</Text>
            <BadgePill label={`${due.length} due`} tone={due.length > 0 ? "warn" : "success"} />
          </View>
          <Text style={{ color: theme.muted, fontSize: 12.5 }}>Rate recall to schedule your next interval (+5 XP per topic).</Text>
        </Card>
        {due.length === 0 ? (
          <Card><EmptyState icon="checkmark-done-circle-outline" title="All caught up" hint="Topics finished 3+ days ago appear here for spaced repetition." /></Card>
        ) : (
          due.map((item: any) => (
            <Card key={`${item.track}:${item.key}`}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 6, gap: 8 }}>
                <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5, flex: 1 }}>{item.title}</Text>
                <BadgePill label={item.track} tone="accent" />
              </View>
              <Text style={{ color: theme.muted, fontSize: 12, marginBottom: 12 }}>
                Completed {item.days_ago}d ago{item.rev_days >= 0 ? ` · Revised ${item.rev_days}d ago` : " · Never revised"}
              </Text>
              <View style={{ flexDirection: "row", gap: 8 }}>
                <Btn label="Again" variant="danger" onPress={() => postAction(item.ep, { action: "revise", key: item.key, rating: "again" })} style={{ flex: 1, minHeight: 40, paddingVertical: 8 }} textStyle={{ fontSize: 12.5 }} />
                <Btn label="Hard" onPress={() => postAction(item.ep, { action: "revise", key: item.key, rating: "hard" })} style={{ flex: 1, minHeight: 40, paddingVertical: 8 }} textStyle={{ fontSize: 12.5 }} />
                <Btn label="Good" variant="primary" onPress={() => postAction(item.ep, { action: "revise", key: item.key, rating: "good" })} style={{ flex: 1, minHeight: 40, paddingVertical: 8 }} textStyle={{ fontSize: 12.5 }} />
              </View>
            </Card>
          ))
        )}

        {upcoming.length > 0 && (
          <Card>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14, marginBottom: 8 }}>Upcoming Reviews</Text>
            {upcoming.map((u: any, idx: number) => (
              <View key={`${u.track}:${u.key}`} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 7, borderBottomWidth: idx === upcoming.length - 1 ? 0 : 0.75, borderBottomColor: theme.border }}>
                <Text style={{ color: theme.text, fontSize: 13, flex: 1 }} numberOfLines={1}>{u.title} ({u.track})</Text>
                <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>in {u.days_left}d</Text>
              </View>
            ))}
          </Card>
        )}
      </>
    );
  };

  const dueCount = (dsa?.revision_due?.length || 0) + (web?.revision_due?.length || 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 32 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={theme.accent} />}
      >
        <ScreenHeader title="Roadmaps" subtitle="Structured DSA, WebDev & SM-2 spaced repetition" />
        <SegmentedControl
          value={tab}
          onChange={setTab}
          options={[
            { id: "dsa", label: "DSA" },
            { id: "webdev", label: "WebDev" },
            { id: "revision", label: `Revision (${dueCount})` },
          ]}
        />
        {tab === "revision" ? renderRevision() : renderTrack()}
      </ScrollView>
    </SafeAreaView>
  );
}
