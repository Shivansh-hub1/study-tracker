import React, { useCallback, useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, TextInput, Alert, AppState, TouchableOpacity } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useNavigation, useRoute } from "@react-navigation/native";
import { useAudioPlayer } from "expo-audio";
import * as Haptics from "expo-haptics";
import { Ionicons } from "@expo/vector-icons";
import { useApp } from "../context";
import { api, OfflineSessionPayload, peekCache } from "../api";
import { mutateSWR, useSWR } from "../swr";
import { computeTimerSplit } from "../../../lib/timer-session";
import { resolveSubjectForSlot } from "../../../lib/timetable";
import { cancelScheduledNotification, scheduleTimerNotification } from "../notifications";
import { fmtTimer, TABULAR } from "../theme";
import { BadgePill, Btn, Card, Chip, CircularProgressRing, IconBtn, PressableScale, ScreenHeader, SegmentedControl } from "../ui";

const QUICK_TIMER_PRESETS = [
  { id: "pomo25", label: "25/5", kind: "pomodoro" as const, work: 25, short: 5, long: 15 },
  { id: "deep50", label: "50/10", kind: "pomodoro" as const, work: 50, short: 10, long: 25 },
  { id: "ultra90", label: "90/20", kind: "pomodoro" as const, work: 90, short: 20, long: 30 },
  { id: "mock120", label: "2h Mock", kind: "timer" as const, minutes: 120 },
];

type Mode = "pomodoro" | "timer" | "stopwatch";
type Phase = "work" | "short" | "long";

export function TimerScreen() {
  const nav = useNavigation<any>();
  const route = useRoute<any>();
  const { theme, uiPrefs, queuedCount, refreshQueued, syncTick, showToast } = useApp();
  const [zenToggle, setZenToggle] = useState(false);

  const subjectsSwr = useSWR<{ subjects: any[] }>("subjects", () => api("/api/subjects"), { syncTick });
  const settingsSwr = useSWR<{ settings?: any }>("settings", () => api("/api/settings"), { syncTick });
  const shopSwr = useSWR<{ items?: any[] }>("shop", () => api("/api/shop"), { syncTick });
  const subjects = subjectsSwr.data?.subjects || [];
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
  const [blockTotalSec, setBlockTotalSec] = useState(() => (peekCache<any>("settings")?.settings?.pomo_work || 25) * 60);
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
  const appliedPresetRef = useRef<string>("");
  const pendingPresetSubjectRef = useRef<{ subjectId?: number | null; subjectName?: string; topic?: string } | null>(null);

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
    const s = settingsSwr.data?.settings;
    if (s) {
      const cfg = {
        work: s.pomo_work || 25,
        short: s.pomo_short || 5,
        long: s.pomo_long || 15,
        rounds: s.pomo_rounds || 4,
        autoNext: s.auto_next === 1,
      };
      setPomoCfg(cfg);
      if (!running && mode === "pomodoro" && phase === "work" && !startedAtRef.current) {
        const wSec = cfg.work * 60;
        setSec(wSec);
        setBlockTotalSec(wSec);
      }
    }
  }, [settingsSwr.data, running, mode, phase]);

  useEffect(() => {
    setHasConfetti(Boolean((shopSwr.data?.items || []).some((i: any) => i.key === "confetti" && i.owned)));
  }, [shopSwr.data]);

  useFocusEffect(
    useCallback(() => {
      const rp = route.params || {};
      const key = JSON.stringify([rp.presetNonce, rp.presetMode, rp.presetSubjectId, rp.presetSubjectName, rp.presetMinutes, rp.presetTopic]);
      if (
        rp.presetMode === undefined &&
        rp.presetSubjectId === undefined &&
        rp.presetSubjectName === undefined &&
        rp.presetMinutes === undefined &&
        rp.presetTopic === undefined
      ) {
        return;
      }
      if (appliedPresetRef.current === key) return;
      appliedPresetRef.current = key;

      if (rp.presetMode === "stopwatch") {
        cancelScheduledNotification(notifIdRef.current);
        notifIdRef.current = null;
        setMode("stopwatch");
        setLaps([]);
        setBlockTotalSec(0);
        setSec(0);
        startedAtRef.current = rp.autoStart ? Date.now() : null;
        anchorTimeRef.current = Date.now();
        anchorSecRef.current = 0;
        setRunning(Boolean(rp.autoStart));
        return;
      }

      const matched = subjects.length > 0
        ? resolveSubjectForSlot({ subjectId: rp.presetSubjectId ?? null, subjectName: rp.presetSubjectName || "", title: rp.presetTopic || "" }, subjects)
        : null;
      if (matched) {
        setSubjectId(matched.id);
        pendingPresetSubjectRef.current = null;
      } else {
        setSubjectId(rp.presetSubjectId ?? null);
        if (rp.presetSubjectName || rp.presetTopic) {
          pendingPresetSubjectRef.current = { subjectId: rp.presetSubjectId ?? null, subjectName: rp.presetSubjectName, topic: rp.presetTopic };
        }
      }
      if (typeof rp.presetTopic === "string") setTopic(rp.presetTopic);

      const mins = Number(rp.presetMinutes);
      if (Number.isFinite(mins) && mins >= 1) {
        const clamped = Math.min(600, Math.round(mins));
        const durSec = clamped * 60;
        cancelScheduledNotification(notifIdRef.current);
        notifIdRef.current = null;
        setMode("timer");
        setCustomMin(String(clamped));
        setLaps([]);
        startedAtRef.current = null;
        setBlockTotalSec(durSec);
        setSec(durSec);
        if (rp.autoStart) {
          startedAtRef.current = Date.now();
          anchorTimeRef.current = Date.now();
          anchorSecRef.current = durSec;
          setRunning(true);
        } else {
          setRunning(false);
        }
      }
    // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [route.params])
  );

  useEffect(() => {
    if (!pendingPresetSubjectRef.current || subjects.length === 0) return;
    const pending = pendingPresetSubjectRef.current;
    pendingPresetSubjectRef.current = null;
    const matched = resolveSubjectForSlot(
      { subjectId: pending.subjectId ?? null, subjectName: pending.subjectName || "", title: pending.topic || "" },
      subjects
    );
    if (matched) setSubjectId(matched.id);
  }, [subjects]);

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
          logSession(blockTotalSec, { keepTimer: true });
          const nextPhase: Phase = round >= pomoCfg.rounds ? "long" : "short";
          setPhase(nextPhase);
          const nextDur = phaseDuration(nextPhase);
          setBlockTotalSec(nextDur);
          setSec(nextDur);
          if (nextPhase === "long") setRound(1);
          else setRound((r) => r + 1);
          if (pomoCfg.autoNext) startWithSec(nextDur, nextPhase === "long" ? "Long break finished!" : "Break finished — back to focus!");
        } else {
          setPhase("work");
          const wDur = phaseDuration("work");
          setBlockTotalSec(wDur);
          setSec(wDur);
          if (pomoCfg.autoNext) startWithSec(wDur, "Pomodoro focus block finished!");
        }
      } else {
        logSession(blockTotalSec, { keepTimer: true });
        resetTimer("timer");
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, mode, phase, round, pomoCfg, customMin, blockTotalSec]);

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
    if (targetMode === "stopwatch") {
      setBlockTotalSec(0);
      setSec(0);
    } else if (targetMode === "timer") {
      const tSec = Math.max(1, parseInt(customM, 10) || 25) * 60;
      setBlockTotalSec(tSec);
      setSec(tSec);
    } else {
      const pSec = phaseDuration(targetPhase);
      setBlockTotalSec(pSec);
      setSec(pSec);
    }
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

  const logSession = async (overrideSec?: number, opts?: { keepTimer?: boolean }) => {
    const curLeftSec = running && mode !== "stopwatch"
      ? Math.max(0, anchorSecRef.current - Math.floor((Date.now() - anchorTimeRef.current) / 1000))
      : sec;
    let durSec = overrideSec ?? 0;
    if (!durSec) {
      if (mode === "stopwatch") durSec = sec;
      else if (mode === "timer") durSec = Math.max(0, blockTotalSec - curLeftSec);
      else durSec = phase === "work" ? Math.max(0, blockTotalSec - curLeftSec) : 0;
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
    const tempId = -Date.now();
    try {
      const res: any = await api("/api/sessions", { method: "POST", body: JSON.stringify(payload) }, { queueOffline: true, tempId });
      const activeSubj = subjects.find((s) => s.id === payload.subject_id);
      const nextSess = res?.session || {
        ...payload,
        id: tempId,
        subject_name: activeSubj?.name || null,
        subject_color: activeSubj?.color || null,
        created_at: ended.toISOString(),
      };
      mutateSWR<{ sessions: any[] }>(
        "sessions",
        (prev) => ({ sessions: [nextSess, ...(prev?.sessions || [])] }),
        { revalidate: !res?._queued }
      );
      if (uiPrefs.haptics) Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      if (res?._queued) {
        showToast("Saved offline — will auto-sync on reconnect", "warn");
      } else {
        if (hasConfetti) {
          setCelebrating(true);
          setTimeout(() => setCelebrating(false), 2600);
        }
        showToast(`Logged ${Math.round(durSec / 60) || 1}m of ${mode}`, "success");
      }
      setNotes("");
      if (!overrideSec && !opts?.keepTimer) resetTimer();
    } catch (e: any) {
      Alert.alert("Could not save", e?.message || "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  const liveSecNow = running && mode !== "stopwatch"
    ? Math.max(0, anchorSecRef.current - Math.floor((Date.now() - anchorTimeRef.current) / 1000))
    : sec;
  const timedSplit = mode === "timer" || (mode === "pomodoro" && phase === "work")
    ? computeTimerSplit(blockTotalSec * 1000, liveSecNow * 1000)
    : null;

  const logCompletedAndContinue = async () => {
    const elapsedNow = running ? Math.floor((Date.now() - anchorTimeRef.current) / 1000) : 0;
    const curLeftSec = running ? Math.max(0, anchorSecRef.current - elapsedNow) : sec;
    const liveSplit = computeTimerSplit(blockTotalSec * 1000, curLeftSec * 1000);
    if (!liveSplit.canSplit) {
      Alert.alert("Too short", "Focus at least 10 seconds before logging completed time.");
      return;
    }
    if (uiPrefs.haptics) Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
    startedAtRef.current = Date.now();
    setBlockTotalSec(curLeftSec);
    setSec(curLeftSec);
    startWithSec(curLeftSec);
    await logSession(liveSplit.completedSec, { keepTimer: true });
  };

  const activeSubject = subjects.find((s) => s.id === subjectId);
  const zenActive = zenToggle || (uiPrefs.zenFocus && running);
  const ringProgress =
    mode === "stopwatch"
      ? (sec % 60) / 60
      : blockTotalSec > 0
      ? Math.max(0, Math.min(1, 1 - liveSecNow / blockTotalSec))
      : 0;
  const ringColor =
    mode === "pomodoro" && phase !== "work"
      ? theme.success
      : running
      ? theme.accent
      : theme.muted;

  const applyQuickPreset = (preset: (typeof QUICK_TIMER_PRESETS)[number]) => {
    if (running) return;
    cancelScheduledNotification(notifIdRef.current);
    notifIdRef.current = null;
    startedAtRef.current = null;
    setLaps([]);
    if (preset.kind === "pomodoro") {
      setPomoCfg((cur) => ({ ...cur, work: preset.work, short: preset.short, long: preset.long }));
      setMode("pomodoro");
      setPhase("work");
      setRound(1);
      const dur = preset.work * 60;
      setBlockTotalSec(dur);
      setSec(dur);
      showToast(`Preset: ${preset.label} Pomodoro`, "info");
    } else {
      setMode("timer");
      setCustomMin(String(preset.minutes));
      const dur = preset.minutes * 60;
      setBlockTotalSec(dur);
      setSec(dur);
      showToast(`Preset: ${preset.label}`, "info");
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: theme.bg }} edges={["top"]}>
      <ScrollView contentContainerStyle={{ padding: 16, gap: 14, paddingBottom: 32 }}>
        <ScreenHeader
          title="Focus Timer"
          subtitle={activeSubject ? `Subject: ${activeSubject.name}` : "All subjects · stays accurate in background"}
          right={
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <IconBtn
                icon={zenToggle ? "contract-outline" : "expand-outline"}
                tone={zenToggle ? "accent" : "surface"}
                label="Toggle zen focus mode"
                onPress={() => setZenToggle((v) => !v)}
              />
              <IconBtn
                icon={ambientOn ? "musical-notes" : "musical-notes-outline"}
                tone={ambientOn ? "accent" : "surface"}
                label="Toggle ambient focus audio"
                onPress={() => setAmbientOn((v) => !v)}
              />
              {!zenActive ? (
                <PressableScale
                  onPress={() => nav.navigate("More", { screen: "Room" })}
                  accessibilityRole="button"
                  accessibilityLabel="Open Study Buddy Room"
                  style={{
                    height: 44, flexDirection: "row", alignItems: "center", gap: 6,
                    backgroundColor: theme.card, borderColor: theme.border, borderWidth: 1,
                    borderRadius: 14, paddingHorizontal: 12,
                  }}
                >
                  <Ionicons name="people-outline" size={16} color={theme.accentText} />
                  <Text style={{ color: theme.text, fontSize: 13, fontWeight: "700" }}>Room</Text>
                </PressableScale>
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

        {!running && !zenActive && (
          <View style={{ flexDirection: "row", gap: 8, flexWrap: "wrap", justifyContent: "center" }}>
            {QUICK_TIMER_PRESETS.map((pr) => (
              <Chip
                key={pr.id}
                label={pr.label}
                icon={pr.kind === "pomodoro" ? "flame-outline" : "hourglass-outline"}
                active={
                  pr.kind === "pomodoro"
                    ? mode === "pomodoro" && pomoCfg.work === pr.work && pomoCfg.short === pr.short
                    : mode === "timer" && customMin === String(pr.minutes)
                }
                onPress={() => applyQuickPreset(pr)}
              />
            ))}
          </View>
        )}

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
                  <CircularProgressRing size={232} stroke={8} progress={ringProgress} color={ringColor} trackColor={theme.surfaceAlt}>
                    <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700", letterSpacing: 1 }}>
                      {laps.length > 0 ? `LAP ${laps.length + 1}` : "STOPWATCH"}
                    </Text>
                    <Text style={[{ color: theme.text, fontSize: 44, fontWeight: "800", letterSpacing: -1, marginTop: 2 }, TABULAR]}>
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
                  </CircularProgressRing>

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
              <CircularProgressRing size={236} stroke={8} progress={ringProgress} color={ringColor} trackColor={theme.surfaceAlt}>
                <Text style={{ color: theme.muted, fontSize: 10.5, fontWeight: "700", letterSpacing: 1 }}>
                  {mode === "pomodoro" ? (phase === "work" ? "FOCUS" : "BREAK") : "COUNTDOWN"}
                </Text>
                <Text style={[{ color: theme.text, fontSize: 48, fontWeight: "800", letterSpacing: -1, marginTop: 2 }, TABULAR]}>
                  {fmtTimer(sec)}
                </Text>
                <Text style={[{ color: theme.accentText, fontSize: 11.5, fontWeight: "700", marginTop: 4 }, TABULAR]}>
                  {Math.round(ringProgress * 100)}% complete
                </Text>
              </CircularProgressRing>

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
          {timedSplit && liveSecNow < blockTotalSec && timedSplit.leftSec >= 1 && (
            <Btn
              label={`Log ${fmtTimer(timedSplit.completedSec)} & Continue`}
              variant="primary"
              busy={saving}
              disabled={!timedSplit.canSplit || saving}
              onPress={logCompletedAndContinue}
              style={{ marginTop: 10, width: "100%" }}
            />
          )}
          <Btn
            label="Finish & Save Session"
            variant="tonal"
            busy={saving}
            onPress={() => logSession()}
            style={{ marginTop: 10, width: "100%" }}
          />
        </Card>

        {!zenActive && (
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
