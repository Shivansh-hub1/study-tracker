import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, TextInput, Alert, AppState, TouchableOpacity, Animated } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, OfflineSessionPayload, queueSessionOffline } from "../api";
import { fmtTimer, TABULAR } from "../theme";
import { BadgePill, Btn, Card, Chip, ScreenHeader, SegmentedControl } from "../ui";

type Mode = "pomodoro" | "timer" | "stopwatch";
type Phase = "work" | "short" | "long";

export function TimerScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { theme, uiPrefs, refreshQueued } = useApp();
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const [subjects, setSubjects] = useState<any[]>([]);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [topic, setTopic] = useState("");
  const [notes, setNotes] = useState("");

  const [pomoCfg, setPomoCfg] = useState({ work: 25, short: 5, long: 15, rounds: 4, autoNext: true });
  const [mode, setMode] = useState<Mode>("pomodoro");
  const [phase, setPhase] = useState<Phase>("work");
  const [round, setRound] = useState(1);
  const [customMin, setCustomMin] = useState("25");

  const [running, setRunning] = useState(false);
  const [sec, setSec] = useState(25 * 60);
  const [saving, setSaving] = useState(false);

  const startedAtRef = useRef<number | null>(null);
  const anchorTimeRef = useRef<number>(0);
  const anchorSecRef = useRef<number>(0);

  useEffect(() => {
    if (!running || !uiPrefs.animations) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 1.03, duration: 950, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 1, duration: 950, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [running, uiPrefs.animations, pulseAnim]);

  useFocusEffect(
    useCallback(() => {
      if (route.params?.presetSubjectId !== undefined) {
        setSubjectId(route.params.presetSubjectId);
      }
      Promise.all([api("/api/subjects"), api("/api/settings")]).then(([su, se]) => {
        setSubjects(su.subjects || []);
        const s = se.settings;
        if (s) {
          const cfg = {
            work: s.pomo_work || 25,
            short: s.pomo_short || 5,
            long: s.pomo_long || 15,
            rounds: s.pomo_rounds || 4,
            autoNext: s.auto_next === 1,
          };
          setPomoCfg(cfg);
          if (!running && mode === "pomodoro" && phase === "work") setSec(cfg.work * 60);
        }
      }).catch(() => {});
    }, [running, mode, phase, route.params?.presetSubjectId])
  );

  const phaseDuration = useCallback((p: Phase) => {
    return (p === "work" ? pomoCfg.work : p === "short" ? pomoCfg.short : pomoCfg.long) * 60;
  }, [pomoCfg]);

  const computeTick = useCallback(() => {
    if (!running) return;
    const elapsedSinceAnchor = Math.floor((Date.now() - anchorTimeRef.current) / 1000);
    if (mode === "stopwatch") {
      setSec(anchorSecRef.current + elapsedSinceAnchor);
      return;
    }
    const rem = Math.max(0, anchorSecRef.current - elapsedSinceAnchor);
    setSec(rem);
    if (rem === 0) {
      setRunning(false);
      if (uiPrefs.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (mode === "pomodoro") {
        if (phase === "work") {
          logSession(phaseDuration("work"));
          const nextPhase: Phase = round >= pomoCfg.rounds ? "long" : "short";
          setPhase(nextPhase);
          const nextDur = phaseDuration(nextPhase);
          setSec(nextDur);
          if (nextPhase === "long") setRound(1);
          else setRound((r) => r + 1);
          if (pomoCfg.autoNext) startWithSec(nextDur);
        } else {
          setPhase("work");
          const wDur = phaseDuration("work");
          setSec(wDur);
          if (pomoCfg.autoNext) startWithSec(wDur);
        }
      } else {
        logSession(Math.max(60, (parseInt(customMin, 10) || 25) * 60));
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, mode, phase, round, pomoCfg, customMin]);

  useEffect(() => {
    if (!running) return;
    const id = setInterval(computeTick, 500);
    const sub = AppState.addEventListener("change", (st) => {
      if (st === "active") computeTick();
    });
    return () => { clearInterval(id); sub.remove(); };
  }, [running, computeTick]);

  const startWithSec = (initialSec: number) => {
    startedAtRef.current ??= Date.now();
    anchorTimeRef.current = Date.now();
    anchorSecRef.current = initialSec;
    setRunning(true);
  };

  const toggleRun = () => {
    if (uiPrefs.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (running) {
      computeTick();
      setRunning(false);
    } else {
      startWithSec(sec);
    }
  };

  const resetTimer = (targetMode = mode, targetPhase = phase, customM = customMin) => {
    setRunning(false);
    startedAtRef.current = null;
    if (targetMode === "stopwatch") setSec(0);
    else if (targetMode === "timer") setSec(Math.max(1, parseInt(customM, 10) || 25) * 60);
    else setSec(phaseDuration(targetPhase));
  };

  const switchMode = (m: Mode) => {
    setMode(m);
    if (m === "pomodoro") setPhase("work");
    resetTimer(m, "work", customMin);
  };

  const logSession = async (overrideSec?: number) => {
    let durSec = overrideSec ?? 0;
    if (!durSec) {
      if (mode === "stopwatch") durSec = sec;
      else if (mode === "timer") durSec = Math.max(0, (parseInt(customMin, 10) || 25) * 60 - sec);
      else durSec = phase === "work" ? Math.max(0, phaseDuration("work") - sec) : 0;
    }
    if (durSec < 10) {
      Alert.alert("Too short", "Focus at least 10 seconds before logging a session.");
      return;
    }
    setSaving(true);
    const ended = new Date();
    const started = new Date(ended.getTime() - durSec * 1000);
    const payload: OfflineSessionPayload = {
      subject_id: subjectId,
      type: mode,
      started_at: started.toISOString(),
      ended_at: ended.toISOString(),
      duration_sec: durSec,
      notes: notes.trim(),
      topic: topic.trim(),
    };
    try {
      await api("/api/sessions", { method: "POST", body: JSON.stringify(payload) });
      if (uiPrefs.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      Alert.alert("Session Saved", `Logged ${Math.round(durSec / 60) || 1}m of ${mode}.`);
      setNotes("");
      if (!overrideSec) resetTimer();
    } catch (e: any) {
      if (/Network|fetch|5\d\d|timeout/i.test(e?.message || "")) {
        await queueSessionOffline(payload);
        await refreshQueued();
        Alert.alert("Saved Offline", "No connection — queued locally and will auto-sync later.");
        if (!overrideSec) resetTimer();
      } else {
        Alert.alert("Could not save", e?.message || "Unknown error");
      }
    } finally {
      setSaving(false);
    }
  };

  const activeSubject = subjects.find((s) => s.id === subjectId);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
        <ScreenHeader
          title="Focus Timer"
          subtitle={activeSubject ? `Subject: ${activeSubject.name}` : "All subjects · stays accurate in background"}
          right={
            !(uiPrefs.zenFocus && running) ? (
              <TouchableOpacity
                onPress={() => nav.navigate("More", { screen: "Room" })}
                activeOpacity={0.8}
                style={{
                  height: 44, flexDirection: "row", alignItems: "center", gap: 6,
                  backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1,
                  borderRadius: 14, paddingHorizontal: 12,
                }}
              >
                <Ionicons name="people-outline" size={16} color={theme.accentText} />
                <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }}>Room</Text>
              </TouchableOpacity>
            ) : undefined
          }
        />

        <SegmentedControl
          value={mode}
          onChange={switchMode}
          options={[
            { id: "pomodoro", label: "Pomodoro" },
            { id: "timer", label: "Countdown" },
            { id: "stopwatch", label: "Stopwatch" },
          ]}
        />

        <Card
          elevated
          style={{
            alignItems: "center", paddingVertical: 24,
            borderColor: running ? theme.accent : theme.border,
          }}
        >
          <View style={{ marginBottom: 14 }}>
            <BadgePill
              label={running ? "Running" : mode === "pomodoro" ? (phase === "work" ? "Focus Block" : "Break") : "Ready"}
              tone={running ? "success" : "accent"}
            />
          </View>

          {mode === "pomodoro" && (
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 16, flexWrap: "wrap", justifyContent: "center" }}>
              {(["work", "short", "long"] as Phase[]).map((p) => (
                <Chip
                  key={p}
                  label={p === "work" ? `Work ${pomoCfg.work}m` : p === "short" ? `Short ${pomoCfg.short}m` : `Long ${pomoCfg.long}m`}
                  active={phase === p}
                  onPress={() => { setPhase(p); resetTimer("pomodoro", p); }}
                />
              ))}
            </View>
          )}

          {mode === "timer" && !running && (
            <View style={{ flexDirection: "row", gap: 8, marginBottom: 16, flexWrap: "wrap", justifyContent: "center" }}>
              {["15", "25", "45", "60", "90"].map((m) => (
                <Chip key={m} label={`${m}m`} active={customMin === m} onPress={() => { setCustomMin(m); resetTimer("timer", phase, m); }} />
              ))}
            </View>
          )}

          <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
            <Text style={[{ color: theme.text, fontSize: 60, fontWeight: "800", letterSpacing: -1 }, TABULAR]}>
              {fmtTimer(sec)}
            </Text>
          </Animated.View>

          {mode === "pomodoro" && (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8, marginTop: 10 }}>
              {Array.from({ length: pomoCfg.rounds }).map((_, idx) => (
                <View
                  key={idx}
                  style={{
                    width: 9, height: 9, borderRadius: 5,
                    backgroundColor: idx < round ? theme.accent : theme.surfaceAlt,
                    borderWidth: 1, borderColor: idx < round ? theme.accent : theme.border,
                  }}
                />
              ))}
              <Text style={{ color: theme.muted, fontSize: 12.5, marginLeft: 4 }}>
                Round {round} of {pomoCfg.rounds}
              </Text>
            </View>
          )}

          <View style={{ flexDirection: "row", gap: 10, marginTop: 22, width: "100%" }}>
            <Btn
              variant="primary"
              label={running ? "Pause" : "Start"}
              icon={<Ionicons name={running ? "pause" : "play"} size={17} color={theme.onAccent} />}
              onPress={toggleRun}
              style={{ flex: 2 }}
            />
            <Btn label="Reset" icon={<Ionicons name="refresh" size={16} color={theme.text} />} onPress={() => resetTimer()} style={{ flex: 1 }} />
          </View>
          <Btn
            label="Finish & Save Session"
            variant="tonal"
            busy={saving}
            onPress={() => logSession()}
            style={{ marginTop: 10, width: "100%" }}
          />
        </Card>

        {!(uiPrefs.zenFocus && running) && (
          <Card>
            <Text style={{ color: theme.text, fontWeight: "700", fontSize: 14.5, marginBottom: 10 }}>Session Tagging</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 6 }}>
              <Chip label="General" active={subjectId === null} onPress={() => setSubjectId(null)} />
              {subjects.map((s) => (
                <Chip key={s.id} label={s.name} color={s.color} active={subjectId === s.id} onPress={() => setSubjectId(s.id)} />
              ))}
            </ScrollView>

            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600", marginTop: 12, marginBottom: 5 }}>Topic (optional)</Text>
            <TextInput
              value={topic}
              onChangeText={setTopic}
              placeholder="e.g. Dynamic Programming"
              placeholderTextColor={theme.muted}
              style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11, color: theme.text }}
            />

            <Text style={{ color: theme.muted, fontSize: 12, fontWeight: "600", marginTop: 10, marginBottom: 5 }}>Session notes</Text>
            <TextInput
              value={notes}
              onChangeText={setNotes}
              placeholder="What did you finish?"
              placeholderTextColor={theme.muted}
              style={{ backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1, borderRadius: 12, padding: 11, color: theme.text }}
            />
          </Card>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}
