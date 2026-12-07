import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, TextInput, Alert, AppState, TouchableOpacity, Animated } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, OfflineSessionPayload, peekCache, queueSessionOffline, readCache, writeCache } from "../api";
import { cancelScheduledNotification, scheduleTimerNotification } from "../notifications";
import { fmtTimer, TABULAR } from "../theme";
import { BadgePill, Btn, Card, Chip, IconBtn, ScreenHeader, SegmentedControl } from "../ui";

type Mode = "pomodoro" | "timer" | "stopwatch";
type Phase = "work" | "short" | "long";

export function TimerScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { theme, uiPrefs, queuedCount, refreshQueued, syncTick } = useApp();
  const pulseAnim = useRef(new Animated.Value(1)).current;

  const [subjects, setSubjects] = useState<any[]>(() => peekCache<any>("subjects")?.subjects || []);
  const [subjectId, setSubjectId] = useState<number | null>(null);
  const [topic, setTopic] = useState("");
  const [notes, setNotes] = useState("");

  const [pomoCfg, setPomoCfg] = useState(() => {
    const s = peekCache<any>("settings")?.settings;
    return {
      work: s?.pomo_work || 25,
      short: s?.pomo_short || 5,
      long: s?.pomo_long || 15,
      rounds: s?.pomo_rounds || 4,
      autoNext: s ? s.auto_next === 1 : true,
    };
  });
  const [mode, setMode] = useState<Mode>("pomodoro");
  const [phase, setPhase] = useState<Phase>("work");
  const [round, setRound] = useState(1);
  const [customMin, setCustomMin] = useState("25");

  const [running, setRunning] = useState(false);
  const [sec, setSec] = useState(25 * 60);
  const [saving, setSaving] = useState(false);
  const [laps, setLaps] = useState<number[]>([]);
  const [ambientOn, setAmbientOn] = useState(uiPrefs.ambientAudio);
  const [hasConfetti, setHasConfetti] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  const chimePlayer = useAudioPlayer(require("../../assets/chime.wav"));
  const ambientPlayer = useAudioPlayer(require("../../assets/ambient.wav"));

  const startedAtRef = useRef<number | null>(null);
  const anchorTimeRef = useRef<number>(0);
  const anchorSecRef = useRef<number>(0);
  const notifIdRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      ambientPlayer.loop = true;
      if (ambientOn) ambientPlayer.play();
      else ambientPlayer.pause();
    } catch {}
  }, [ambientOn, ambientPlayer]);

  useEffect(() => {
    return () => {
      cancelScheduledNotification(notifIdRef.current);
      try { ambientPlayer.pause(); } catch {}
    };
  }, [ambientPlayer]);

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

  useEffect(() => {
    if (!peekCache("subjects")) {
      readCache<any>("subjects").then((su) => { if (su?.subjects) setSubjects(su.subjects); });
    }
    if (!peekCache("settings")) {
      readCache<any>("settings").then((se) => {
        const s = se?.settings;
        if (s) {
          setPomoCfg({
            work: s.pomo_work || 25,
            short: s.pomo_short || 5,
            long: s.pomo_long || 15,
            rounds: s.pomo_rounds || 4,
            autoNext: s.auto_next === 1,
          });
        }
      });
    }
  }, []);

  const syncTimerMeta = useCallback(() => {
    Promise.all([api("/api/subjects"), api("/api/settings"), api("/api/shop").catch(() => null)]).then(([su, se, sh]) => {
      setSubjects(su.subjects || []);
      writeCache("subjects", su);
      const s = se?.settings;
      if (s) {
        writeCache("settings", se);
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
      setHasConfetti(Boolean((sh?.items || []).some((i: any) => i.key === "confetti" && i.owned)));
    }).catch(() => {});
  }, [running, mode, phase]);

  useFocusEffect(
    useCallback(() => {
      if (route.params?.presetSubjectId !== undefined) {
        setSubjectId(route.params.presetSubjectId);
      }
      syncTimerMeta();
    }, [route.params?.presetSubjectId, syncTimerMeta])
  );
  useEffect(() => {
    if (syncTick > 0) syncTimerMeta();
  }, [syncTick, syncTimerMeta]);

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
      cancelScheduledNotification(notifIdRef.current);
      notifIdRef.current = null;
      if (uiPrefs.soundEffects) {
        try {
          chimePlayer.seekTo(0);
          chimePlayer.play();
        } catch {}
      }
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
          if (pomoCfg.autoNext) startWithSec(nextDur, nextPhase === "long" ? "Long break finished!" : "Break finished — back to focus!");
        } else {
          setPhase("work");
          const wDur = phaseDuration("work");
          setSec(wDur);
          if (pomoCfg.autoNext) startWithSec(wDur, "Pomodoro focus block finished!");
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

  const startWithSec = (initialSec: number, overrideNotifTitle?: string) => {
    startedAtRef.current ??= Date.now();
    anchorTimeRef.current = Date.now();
    anchorSecRef.current = initialSec;
    setRunning(true);
    if (uiPrefs.timerNotifications && mode !== "stopwatch" && initialSec > 3) {
      cancelScheduledNotification(notifIdRef.current);
      const title = overrideNotifTitle || (mode === "pomodoro"
        ? (phase === "work" ? "Pomodoro block finished!" : "Break finished — back to focus!")
        : "Focus countdown finished!");
      const body = activeSubject?.name ? `${activeSubject.name} · ${Math.round(initialSec / 60)}m completed.` : "Great focus session!";
      scheduleTimerNotification(initialSec, title, body).then((id) => {
        notifIdRef.current = id;
      });
    }
  };

  const toggleRun = () => {
    if (uiPrefs.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    if (running) {
      computeTick();
      cancelScheduledNotification(notifIdRef.current);
      notifIdRef.current = null;
      setRunning(false);
    } else {
      startWithSec(sec);
    }
  };

  const resetTimer = (targetMode = mode, targetPhase = phase, customM = customMin) => {
    cancelScheduledNotification(notifIdRef.current);
    notifIdRef.current = null;
    setRunning(false);
    startedAtRef.current = null;
    setLaps([]);
    if (targetMode === "stopwatch") setSec(0);
    else if (targetMode === "timer") setSec(Math.max(1, parseInt(customM, 10) || 25) * 60);
    else setSec(phaseDuration(targetPhase));
  };

  const handleResetPress = () => {
    if (uiPrefs.confirmReset && (running || (mode === "stopwatch" && sec >= 15))) {
      Alert.alert("Reset timer?", "Discard current progress on this timer?", [
        { text: "Cancel", style: "cancel" },
        { text: "Reset", style: "destructive", onPress: () => resetTimer() },
      ]);
      return;
    }
    resetTimer();
  };

  const recordLap = () => {
    if (mode !== "stopwatch") return;
    if (sec === 0 && !running) return;
    if (uiPrefs.haptics && uiPrefs.stopwatchLapsHaptic) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    }
    setLaps((prev) => [sec, ...prev]);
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
      if (hasConfetti) {
        setCelebrating(true);
        setTimeout(() => setCelebrating(false), 2600);
      }
      Alert.alert(hasConfetti ? "Session Saved!" : "Session Saved", `Logged ${Math.round(durSec / 60) || 1}m of ${mode}.`);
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
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <IconBtn
                icon={ambientOn ? "musical-notes" : "musical-notes-outline"}
                tone={ambientOn ? "accent" : "surface"}
                label="Toggle ambient focus audio"
                onPress={() => setAmbientOn((v) => !v)}
              />
              {!(uiPrefs.zenFocus && running) ? (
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
              ) : null}
            </View>
          }
        />

        {queuedCount > 0 && (
          <Card style={{ borderColor: theme.warn, backgroundColor: `${theme.warn}18`, flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Ionicons name="cloud-upload-outline" size={16} color={theme.warn} />
            <Text style={{ color: theme.text, fontSize: 12.5, fontWeight: "700", flex: 1 }}>
              {queuedCount} offline session(s) queued — auto-syncing on reconnect
            </Text>
          </Card>
        )}

        {celebrating && (
          <Card style={{ borderColor: theme.success, backgroundColor: `${theme.success}1e`, flexDirection: "row", alignItems: "center", gap: 10 }}>
            <Ionicons name="sparkles" size={18} color={theme.success} />
            <Text style={{ color: theme.success, fontWeight: "800", fontSize: 13.5, flex: 1 }}>
              Session logged! Keep your momentum rolling.
            </Text>
          </Card>
        )}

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

          {mode === "stopwatch" ? (
            (() => {
              const prevLap = laps[0] ?? 0;
              const currentSplit = Math.max(0, sec - prevLap);
              const lapDeltas = laps.map((total, idx) => {
                const earlier = idx + 1 < laps.length ? laps[idx + 1] : 0;
                return Math.max(0, total - earlier);
              });
              const minDelta = lapDeltas.length >= 2 ? Math.min(...lapDeltas) : -1;
              return (
                <>
                  <Animated.View
                    style={{
                      transform: [{ scale: pulseAnim }],
                      width: 222,
                      height: 222,
                      borderRadius: 111,
                      borderWidth: 4,
                      borderColor: running ? theme.accent : theme.border,
                      backgroundColor: theme.surface,
                      alignItems: "center",
                      justifyContent: "center",
                      shadowColor: running ? theme.accent : "#000",
                      shadowOpacity: running ? 0.28 : 0,
                      shadowRadius: 14,
                      elevation: running ? 4 : 0,
                    }}
                  >
                    <View
                      style={{
                        position: "absolute",
                        top: 8, left: 8, right: 8, bottom: 8,
                        borderRadius: 103,
                        borderWidth: 1,
                        borderStyle: "dashed",
                        borderColor: running ? theme.accent + "66" : theme.border,
                      }}
                    />
                    <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700", letterSpacing: 1 }}>
                      {laps.length > 0 ? `LAP ${laps.length + 1}` : "STOPWATCH"}
                    </Text>
                    <Text style={[{ color: theme.text, fontSize: 46, fontWeight: "800", letterSpacing: -1, marginTop: 2 }, TABULAR]}>
                      {fmtTimer(sec)}
                    </Text>
                    {laps.length > 0 ? (
                      <Text style={[{ color: theme.accentText, fontSize: 12.5, fontWeight: "700", marginTop: 4 }, TABULAR]}>
                        Split +{fmtTimer(currentSplit)}
                      </Text>
                    ) : (
                      <Text style={{ color: theme.muted, fontSize: 11, marginTop: 4 }}>
                        {running ? "Tap Lap to mark split" : "Press Start to begin"}
                      </Text>
                    )}
                  </Animated.View>

                  <View style={{ flexDirection: "row", gap: 10, marginTop: 22, width: "100%", alignItems: "center" }}>
                    <Btn
                      variant="primary"
                      label={running ? "Pause" : "Start"}
                      icon={<Ionicons name={running ? "pause" : "play"} size={17} color={theme.onAccent} />}
                      onPress={toggleRun}
                      style={{ flex: 2 }}
                    />
                    <Btn
                      variant="tonal"
                      label="Lap"
                      disabled={!running && sec === 0}
                      icon={<Ionicons name="flag-outline" size={16} color={theme.accentText} />}
                      onPress={recordLap}
                      style={{ flex: 1.2 }}
                    />
                    <IconBtn
                      icon="refresh"
                      label="Reset stopwatch"
                      onPress={handleResetPress}
                    />
                  </View>

                  {laps.length > 0 && (
                    <View style={{ width: "100%", marginTop: 16, borderTopWidth: 1, borderTopColor: theme.border, paddingTop: 12, gap: 6 }}>
                      <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 2 }}>
                        <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700", letterSpacing: 0.6 }}>LAP SPLITS ({laps.length})</Text>
                        <Text style={{ color: theme.muted, fontSize: 11, fontWeight: "700" }}>SPLIT / TOTAL</Text>
                      </View>
                      {laps.slice(0, 8).map((total, idx) => {
                        const lapNum = laps.length - idx;
                        const delta = lapDeltas[idx];
                        const isBest = minDelta >= 0 && delta === minDelta;
                        return (
                          <View
                            key={`${lapNum}-${total}`}
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "space-between",
                              backgroundColor: isBest ? theme.accentSoft : theme.surface,
                              borderRadius: 10,
                              paddingHorizontal: 10,
                              paddingVertical: 7,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                              <Text style={[{ color: theme.text, fontSize: 12.5, fontWeight: "700" }, TABULAR]}>#{lapNum}</Text>
                              {isBest && <BadgePill label="Fastest" tone="success" />}
                            </View>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                              <Text style={[{ color: theme.accentText, fontSize: 12.5, fontWeight: "700" }, TABULAR]}>+{fmtTimer(delta)}</Text>
                              <Text style={[{ color: theme.muted, fontSize: 12 }, TABULAR]}>{fmtTimer(total)}</Text>
                            </View>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </>
              );
            })()
          ) : (
            <>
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
                <Btn label="Reset" icon={<Ionicons name="refresh" size={16} color={theme.text} />} onPress={handleResetPress} style={{ flex: 1 }} />
              </View>
            </>
          )}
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
