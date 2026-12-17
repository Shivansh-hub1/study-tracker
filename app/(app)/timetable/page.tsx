"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CalendarDays, Play, Plus, Pencil, Trash2, Coffee, Code2, BookOpen,
  Zap, RotateCcw, Printer, Clock, Sparkles, Check,
} from "lucide-react";
import { useFetch, api } from "@/lib/client";
import {
  DAY_NAMES, FULL_DAY_NAMES, Slot, SlotCategory,
  buildNightOwlJeeSchedule, calcSlotMinutes, normalizeSlots, parseHM,
  resolveSubjectForSlot, slotCategoryOf, studyOrderMinutes, toHM, todayIsoWeekday,
} from "@/lib/timetable";
import { CardSkeleton, EmptyState, Modal, Dot } from "@/components/ui";
import { useToast } from "@/components/Providers";
import { playSound } from "@/lib/sounds";
import { fmtMinutes } from "@/lib/utils";

const CATEGORIES: Array<{ value: SlotCategory; label: string; icon: React.ReactNode }> = [
  { value: "study", label: "Concept Study", icon: <BookOpen size={13} /> },
  { value: "pyq", label: "PYQ Sprint", icon: <Zap size={13} /> },
  { value: "revision", label: "Revision / Recall", icon: <RotateCcw size={13} /> },
  { value: "webdev", label: "Web Dev / Coding", icon: <Code2 size={13} /> },
  { value: "break", label: "Break / Meal", icon: <Coffee size={13} /> },
];

const QUICK_DURATIONS = [10, 15, 25, 30, 45, 60, 90, 120];

const CORE_SUBJECTS = [
  { name: "Physics", color: "#0ea5e9", target_minutes: 900, re: /phys|physics/i },
  { name: "Chemistry", color: "#10b981", target_minutes: 900, re: /chem|chemistry/i },
  { name: "Maths", color: "#6366f1", target_minutes: 900, re: /math|maths|mathematics/i },
  { name: "Web Dev", color: "#ec4899", target_minutes: 540, re: /web|webdev|coding/i },
];

function fmt12(hm: string): string {
  const m = parseHM(hm);
  if (!Number.isFinite(m)) return hm;
  const h24 = Math.floor(m / 60);
  const min = m % 60;
  const h12 = h24 % 12 || 12;
  return `${h12}:${String(min).padStart(2, "0")} ${h24 < 12 ? "AM" : "PM"}`;
}

function getActiveStudyDay(now = new Date()): number {
  // 00:00–03:59 still belongs to the prior night's 18:00–02:30 study block
  const shifted = new Date(now.getTime() - 4 * 3600_000);
  return todayIsoWeekday(shifted);
}

function isSlotNow(sl: Slot, now = new Date()): boolean {
  if (sl.day !== getActiveStudyDay(now)) return false;
  const cur = now.getHours() * 60 + now.getMinutes();
  const curOrd = cur < 240 ? cur + 1440 : cur;
  const sOrd = studyOrderMinutes(sl.start);
  const eOrd = sOrd + sl.minutes;
  return curOrd >= sOrd && curOrd < eOrd;
}

export default function TimetablePage() {
  const router = useRouter();
  const { toast } = useToast();
  const { data: ttData, loading: ttLoading, setData: setTtData, reload: reloadTt } = useFetch("/api/timetables");
  const { data: subData, loading: subLoading, setData: setSubData } = useFetch("/api/subjects");

  const timetables: any[] = ttData?.timetables || [];
  const subjects: any[] = subData?.subjects || [];

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [viewDay, setViewDay] = useState<number | "all">(() => getActiveStudyDay());
  const [nowTick, setNowTick] = useState(() => new Date());
  const [busy, setBusy] = useState(false);

  // Edit / Add Slot Modal
  const [slotModal, setSlotModal] = useState<null | { slotId?: string }>(null);
  const [fDay, setFDay] = useState<number>(1);
  const [fWeekdaysSync, setFWeekdaysSync] = useState(false);
  const [fCategory, setFCategory] = useState<SlotCategory>("study");
  const [fTitle, setFTitle] = useState("");
  const [fSubjectId, setFSubjectId] = useState<string>("");
  const [fStart, setFStart] = useState("18:00");
  const [fEnd, setFEnd] = useState("19:30");
  const [fNotes, setFNotes] = useState("");

  // Plan Rename Modal
  const [renameModal, setRenameModal] = useState(false);
  const [planName, setPlanName] = useState("");

  const autoSeededRef = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNowTick(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (timetables.length === 0) {
      setSelectedId(null);
      return;
    }
    if (selectedId == null || !timetables.some((t) => t.id === selectedId)) {
      setSelectedId(timetables[0].id);
    }
  }, [timetables, selectedId]);

  const active = useMemo(
    () => timetables.find((t) => t.id === selectedId) || timetables[0] || null,
    [timetables, selectedId]
  );

  // Seed Shivansh's tailored JEE + Web Dev Night-Owl timetable automatically if empty
  useEffect(() => {
    if (ttLoading || subLoading || autoSeededRef.current || timetables.length > 0) return;
    autoSeededRef.current = true;
    void createNightOwlPlan(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ttLoading, subLoading, timetables.length]);

  const missingCoreSubjects = useMemo(
    () => CORE_SUBJECTS.filter((c) => !subjects.some((s: any) => c.re.test(s.name || ""))),
    [subjects]
  );

  const createNightOwlPlan = async (notify = true) => {
    setBusy(true);
    const preset = buildNightOwlJeeSchedule(subjects);
    const tempId = -Date.now();
    const optimisticTt = { id: tempId, name: preset.name, config: preset.config, slots: preset.slots, created_at: new Date().toISOString() };
    const prevList = timetables;
    setTtData({ timetables: [optimisticTt, ...prevList] } as any);
    setSelectedId(tempId);
    try {
      const res: any = await api(
        "/api/timetables",
        {
          method: "POST",
          body: JSON.stringify({
            name: preset.name,
            preset: "night_owl_jee",
            config: preset.config,
            slots: preset.slots,
            save: true,
          }),
        },
        { queueOffline: true, tempId }
      );
      if (!res?._queued && res?.timetable) {
        setTtData({ timetables: [res.timetable, ...prevList] } as any);
        setSelectedId(res.timetable.id);
      }
      if (notify) {
        playSound("success");
        toast(res?._queued ? "Offline — schedule saved locally" : "Loaded JEE 2027 + Web Dev timetable", "success");
      }
    } catch (e: any) {
      setTtData({ timetables: prevList } as any);
      if (notify) toast(e?.message || "Could not save timetable", "error");
    } finally {
      setBusy(false);
    }
  };

  const resetActiveToPreset = async () => {
    if (!active) return createNightOwlPlan(true);
    setBusy(true);
    const preset = buildNightOwlJeeSchedule(subjects);
    const prev = timetables;
    setTtData({
      timetables: timetables.map((t) => (t.id === active.id ? { ...t, slots: preset.slots, config: preset.config } : t)),
    } as any);
    try {
      const res: any = await api(
        `/api/timetables/${active.id}`,
        { method: "PATCH", body: JSON.stringify({ config: preset.config, slots: preset.slots }) },
        { queueOffline: true }
      );
      if (!res?._queued && res?.timetable) {
        setTtData({ timetables: prev.map((t) => (t.id === active.id ? res.timetable : t)) } as any);
      }
      playSound("success");
      toast(res?._queued ? "Offline — reset queued" : "Schedule reset to JEE + Web Dev template", "success");
    } catch (e: any) {
      setTtData({ timetables: prev } as any);
      toast(e?.message || "Could not reset timetable", "error");
    } finally {
      setBusy(false);
    }
  };

  const setupCoreSubjects = async () => {
    if (missingCoreSubjects.length === 0) return;
    setBusy(true);
    const created: any[] = [];
    const current = [...subjects];
    try {
      for (const spec of missingCoreSubjects) {
        const tempId = -(Date.now() + created.length + 1);
        const payload = { name: spec.name, color: spec.color, target_minutes: spec.target_minutes };
        const res: any = await api("/api/subjects", { method: "POST", body: JSON.stringify(payload) }, { queueOffline: true, tempId });
        const subj = !res?._queued && res?.subject
          ? { ...res.subject, total_sec: 0, session_count: 0 }
          : { id: tempId, ...payload, total_sec: 0, session_count: 0 };
        created.push(subj);
      }
      const nextSubjects = [...current, ...created];
      setSubData({ subjects: nextSubjects } as any);

      // Re-link any unlinked slots in the active timetable automatically
      if (active) {
        const relinked = normalizeSlots(
          (active.slots || []).map((sl: Slot) => {
            if (sl.type === "break" || sl.subjectId) return sl;
            const hit = resolveSubjectForSlot(sl, nextSubjects);
            return hit ? { ...sl, subjectId: hit.id, subjectName: hit.name } : sl;
          })
        );
        await saveSlots(relinked, true);
      }
      playSound("success");
      toast(`Added ${created.map((c) => c.name).join(", ")}`, "success");
    } catch (e: any) {
      toast(e?.message || "Could not create subjects", "error");
    } finally {
      setBusy(false);
    }
  };

  const saveSlots = async (nextSlots: Slot[], silent = false) => {
    if (!active) return;
    const normalized = normalizeSlots(nextSlots);
    const prev = timetables;
    setTtData({
      timetables: timetables.map((t) => (t.id === active.id ? { ...t, slots: normalized } : t)),
    } as any);
    try {
      const res: any = await api(
        `/api/timetables/${active.id}`,
        { method: "PATCH", body: JSON.stringify({ slots: normalized }) },
        { queueOffline: true }
      );
      if (!res?._queued && res?.timetable) {
        setTtData({ timetables: prev.map((t) => (t.id === active.id ? res.timetable : t)) } as any);
      }
      if (!silent) {
        playSound("success");
        toast(res?._queued ? "Offline — timetable saved, will sync" : "Timetable updated", "success");
      }
    } catch (e: any) {
      setTtData({ timetables: prev } as any);
      toast(e?.message || "Could not update timetable", "error");
    }
  };

  const openAddSlot = () => {
    playSound("pop");
    const targetDay = viewDay === "all" ? getActiveStudyDay(nowTick) : viewDay;
    const daySlots = normalizeSlots(active?.slots || []).filter((s) => s.day === targetDay);
    const last = daySlots[daySlots.length - 1];
    const start = last ? last.end : "18:00";
    const end = toHM((parseHM(start) || 1080) + 60);
    setFDay(targetDay);
    setFWeekdaysSync(false);
    setFCategory("study");
    setFTitle("");
    setFSubjectId("");
    setFStart(start);
    setFEnd(end);
    setFNotes("");
    setSlotModal({});
  };

  const openEditSlot = (sl: Slot) => {
    playSound("click");
    setFDay(sl.day);
    setFWeekdaysSync(false);
    setFCategory(slotCategoryOf(sl));
    setFTitle(sl.title || "");
    const matched = resolveSubjectForSlot(sl, subjects);
    setFSubjectId(matched ? String(matched.id) : sl.subjectId ? String(sl.subjectId) : "");
    setFStart(sl.start);
    setFEnd(sl.end);
    setFNotes(sl.notes || "");
    setSlotModal({ slotId: sl.id });
  };

  const saveSlotModal = async () => {
    if (!active) return;
    if (!fTitle.trim() && fCategory !== "break") {
      toast("Enter a session title", "error");
      return;
    }
    const sMin = parseHM(fStart);
    const eMin = parseHM(fEnd);
    if (!Number.isFinite(sMin) || !Number.isFinite(eMin)) {
      toast("Enter valid start and end times (HH:MM)", "error");
      return;
    }
    const minutes = calcSlotMinutes(fStart, fEnd);
    const sid = fSubjectId ? Number(fSubjectId) : null;
    const subj = subjects.find((x: any) => x.id === sid);
    const orig = slotModal?.slotId ? (active.slots || []).find((x: Slot) => x.id === slotModal.slotId) : null;
    const targetDays = fWeekdaysSync ? [1, 2, 3, 4, 5, 6] : [fDay];

    let nextSlots: Slot[] = [...(active.slots || [])];
    if (slotModal?.slotId && !fWeekdaysSync) {
      nextSlots = nextSlots.map((sl) =>
        sl.id === slotModal.slotId
          ? {
              ...sl,
              day: fDay,
              start: toHM(sMin),
              end: toHM(eMin),
              type: fCategory === "break" ? "break" : "study",
              category: fCategory,
              title: fTitle.trim() || "Break",
              subjectId: fCategory === "break" ? null : sid,
              subjectName: fCategory === "break" ? "" : subj?.name || sl.subjectName || "",
              notes: fNotes.trim(),
              minutes,
            }
          : sl
      );
    } else {
      const matchStart = orig?.start || toHM(sMin);
      targetDays.forEach((d) => {
        if (slotModal?.slotId && fWeekdaysSync) {
          const existingIdx = nextSlots.findIndex((sl) => sl.day === d && sl.start === matchStart);
          const updated: Slot = {
            id: existingIdx >= 0 ? nextSlots[existingIdx].id : `sl_${d}_${toHM(sMin).replace(":", "")}_${Date.now()}`,
            day: d,
            start: toHM(sMin),
            end: toHM(eMin),
            type: fCategory === "break" ? "break" : "study",
            category: fCategory,
            title: fTitle.trim() || "Break",
            subjectId: fCategory === "break" ? null : sid,
            subjectName: fCategory === "break" ? "" : subj?.name || orig?.subjectName || "",
            notes: fNotes.trim(),
            minutes,
          };
          if (existingIdx >= 0) nextSlots[existingIdx] = updated;
          else nextSlots.push(updated);
        } else {
          nextSlots.push({
            id: `sl_${d}_${toHM(sMin).replace(":", "")}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            day: d,
            start: toHM(sMin),
            end: toHM(eMin),
            type: fCategory === "break" ? "break" : "study",
            category: fCategory,
            title: fTitle.trim() || "Break",
            subjectId: fCategory === "break" ? null : sid,
            subjectName: fCategory === "break" ? "" : subj?.name || "",
            notes: fNotes.trim(),
            minutes,
          });
        }
      });
    }

    setSlotModal(null);
    await saveSlots(nextSlots);
  };

  const deleteSlot = async (sl: Slot) => {
    if (!active) return;
    playSound("delete");
    await saveSlots((active.slots || []).filter((x: Slot) => x.id !== sl.id));
  };

  const savePlanName = async () => {
    if (!active || !planName.trim()) return;
    const prev = timetables;
    setTtData({ timetables: timetables.map((t) => (t.id === active.id ? { ...t, name: planName.trim() } : t)) } as any);
    setRenameModal(false);
    try {
      const res: any = await api(`/api/timetables/${active.id}`, { method: "PATCH", body: JSON.stringify({ name: planName.trim() }) }, { queueOffline: true });
      if (!res?._queued && res?.timetable) {
        setTtData({ timetables: prev.map((t) => (t.id === active.id ? res.timetable : t)) } as any);
      }
      playSound("success");
      toast("Plan renamed", "success");
    } catch (e: any) {
      setTtData({ timetables: prev } as any);
      toast(e?.message || "Could not rename", "error");
    }
  };

  const removeActivePlan = async () => {
    if (!active) return;
    const prev = timetables;
    const dropId = active.id;
    const nextList = timetables.filter((t) => t.id !== dropId);
    setTtData({ timetables: nextList } as any);
    setSelectedId(nextList[0]?.id ?? null);
    try {
      const res: any = await api(`/api/timetables/${dropId}`, { method: "DELETE" }, { queueOffline: true });
      playSound("delete");
      toast(res?._queued ? "Offline — deleted locally" : "Timetable deleted", "success");
      if (nextList.length === 0) void reloadTt(true);
    } catch (e: any) {
      setTtData({ timetables: prev } as any);
      setSelectedId(dropId);
      toast(e?.message || "Could not delete", "error");
    }
  };

  const startSessionFromSlot = (sl: Slot) => {
    playSound("pop");
    const matched = sl.type === "break" ? null : resolveSubjectForSlot(sl, subjects);
    const subjLabel = matched?.name || sl.subjectName || "";
    const qs = new URLSearchParams({
      mode: "countdown",
      minutes: String(Math.max(1, Math.round(sl.minutes || 30))),
      topic: sl.title || subjLabel || "Scheduled block",
      autostart: "1",
    });
    if (matched) qs.set("subjectId", String(matched.id));
    if (subjLabel) qs.set("subject", subjLabel);
    router.push(`/timer?${qs.toString()}`);
  };

  const visibleDays = useMemo(() => (viewDay === "all" ? [1, 2, 3, 4, 5, 6, 7] : [viewDay]), [viewDay]);

  const slotsByDay = useMemo(() => {
    const all = normalizeSlots(active?.slots || []);
    const map: Record<number, Slot[]> = { 1: [], 2: [], 3: [], 4: [], 5: [], 6: [], 7: [] };
    all.forEach((s) => map[s.day]?.push(s));
    return map;
  }, [active]);

  const summary = useMemo(() => {
    const pool = visibleDays.flatMap((d) => slotsByDay[d] || []);
    let jeeMin = 0;
    let codingMin = 0;
    let pyqRevMin = 0;
    let breakMin = 0;
    pool.forEach((sl) => {
      const cat = slotCategoryOf(sl);
      if (cat === "break") breakMin += sl.minutes;
      else if (cat === "webdev") codingMin += sl.minutes;
      else if (cat === "pyq" || cat === "revision") pyqRevMin += sl.minutes;
      else jeeMin += sl.minutes;
    });
    return { jeeMin, pyqRevMin, codingMin, breakMin, totalStudyMin: jeeMin + pyqRevMin + codingMin };
  }, [visibleDays, slotsByDay]);

  const activeDayNumber = getActiveStudyDay(nowTick);

  if (ttLoading && timetables.length === 0) {
    return (
      <div className="grid">
        <CardSkeleton height={110} />
        <CardSkeleton height={420} />
      </div>
    );
  }

  return (
    <div className="grid" style={{ gap: 16 }}>
      {/* HEADER BAR */}
      <div className="card no-print" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", minWidth: 0 }}>
            <div style={{ width: 38, height: 38, borderRadius: 11, background: "var(--accent-soft)", color: "var(--accent)", display: "grid", placeItems: "center", flexShrink: 0 }}>
              <CalendarDays size={19} />
            </div>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <h2 style={{ fontSize: 17, fontWeight: 800, margin: 0 }}>{active?.name || "Study Timetable"}</h2>
                {active && (
                  <button
                    type="button"
                    className="iconbtn"
                    style={{ width: 28, height: 28 }}
                    title="Rename timetable"
                    aria-label="Rename timetable"
                    onClick={() => { setPlanName(active.name || ""); setRenameModal(true); }}
                  >
                    <Pencil size={13} />
                  </button>
                )}
              </div>
              <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                06:30 Wake · 1h Morning Coding · Daytime Classes + 2–3h Nap · 18:00–02:30 PCM + PYQs + 30m Midnight Dev
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            {timetables.length > 1 && (
              <select
                className="select"
                aria-label="Select timetable"
                value={active?.id ?? ""}
                onChange={(e) => setSelectedId(Number(e.target.value))}
                style={{ width: "auto", minWidth: 180 }}
              >
                {timetables.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            )}
            <button className="btn btn-primary btn-sm" onClick={openAddSlot} disabled={!active || busy}>
              <Plus size={14} /> Add Block
            </button>
            <button className="btn btn-sm" onClick={() => (active ? resetActiveToPreset() : createNightOwlPlan(true))} disabled={busy}>
              <RotateCcw size={13} /> {active ? "Reset JEE + WebDev Preset" : "Load JEE + WebDev Preset"}
            </button>
            <button className="btn btn-sm" onClick={() => window.print()} title="Print timetable">
              <Printer size={13} /> Print
            </button>
            {timetables.length > 1 && active && (
              <button className="btn btn-sm btn-danger" onClick={removeActivePlan} disabled={busy} title="Delete this timetable">
                <Trash2 size={13} />
              </button>
            )}
          </div>
        </div>

        {/* MISSING CORE SUBJECTS HELPER */}
        {missingCoreSubjects.length > 0 && (
          <div
            style={{
              display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap",
              padding: "10px 12px", borderRadius: 10, background: "var(--surface-2)", border: "1px dashed var(--border)",
            }}
          >
            <span style={{ fontSize: 12.5, color: "var(--muted)" }}>
              Missing FocusFlow subjects for auto-logging:{" "}
              <b style={{ color: "var(--text)" }}>{missingCoreSubjects.map((m) => m.name).join(", ")}</b>
            </span>
            <button className="btn btn-sm btn-primary" onClick={setupCoreSubjects} disabled={busy}>
              <Sparkles size={13} /> Create & Link Subjects
            </button>
          </div>
        )}

        {/* DAY TABS + STATS STRIP */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {[1, 2, 3, 4, 5, 6, 7].map((d) => {
              const isToday = d === activeDayNumber;
              const on = viewDay === d;
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => { playSound("click"); setViewDay(d); }}
                  className={`chip ${on ? "on" : ""}`}
                  style={{
                    fontWeight: 700,
                    background: on ? "var(--accent)" : undefined,
                    color: on ? "var(--on-accent)" : undefined,
                    borderColor: on ? "var(--accent)" : isToday ? "var(--accent)" : undefined,
                  }}
                >
                  {DAY_NAMES[d]}{isToday ? " · Today" : ""}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => { playSound("click"); setViewDay("all"); }}
              className={`chip ${viewDay === "all" ? "on" : ""}`}
              style={{
                fontWeight: 700,
                background: viewDay === "all" ? "var(--accent)" : undefined,
                color: viewDay === "all" ? "var(--on-accent)" : undefined,
                borderColor: viewDay === "all" ? "var(--accent)" : undefined,
              }}
            >
              All Week
            </button>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
            <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text)", border: "1px solid var(--border)" }}>
              Focus: <b>{fmtMinutes(summary.totalStudyMin)}</b>
            </span>
            <span className="badge">Concept: {fmtMinutes(summary.jeeMin)}</span>
            <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text)" }}>PYQ/Rev: {fmtMinutes(summary.pyqRevMin)}</span>
            <span className="badge" style={{ background: "var(--surface-2)", color: "var(--text)" }}>Web Dev: {fmtMinutes(summary.codingMin)}</span>
            <span style={{ color: "var(--muted)" }}>Breaks: {fmtMinutes(summary.breakMin)}</span>
          </div>
        </div>
      </div>

      {/* PRINT HEADER */}
      <div className="print-only">
        <h2 style={{ marginBottom: 4 }}>{active?.name || "FocusFlow Study Timetable"}</h2>
        <p style={{ fontSize: 12, color: "#555", marginTop: 0 }}>06:30 Wake • 1h Morning Web Dev • 18:00–02:30 Night JEE + PYQs + 30m Dev</p>
      </div>

      {/* TIMELINE */}
      {!active ? (
        <div className="card">
          <EmptyState
            icon={<CalendarDays size={26} />}
            title="No timetable yet"
            hint="Load your tailored 6:30 AM + 6:00 PM–2:30 AM JEE & Web Dev schedule in one click."
            action={<button className="btn btn-primary" onClick={() => createNightOwlPlan(true)}><Plus size={15} /> Load JEE + WebDev Timetable</button>}
          />
        </div>
      ) : (
        <div className="grid print-area" style={{ gap: 16 }}>
          {visibleDays.map((day) => {
            const daySlots = slotsByDay[day] || [];
            const morningSlots = daySlots.filter((s) => studyOrderMinutes(s.start) < 12 * 60);
            const nightSlots = daySlots.filter((s) => studyOrderMinutes(s.start) >= 12 * 60);
            const isToday = day === activeDayNumber;

            const renderSlotRow = (sl: Slot) => {
              const cat = slotCategoryOf(sl);
              const isBreak = cat === "break";
              const matched = isBreak ? null : resolveSubjectForSlot(sl, subjects);
              const live = isSlotNow(sl, nowTick);
              const catMeta = CATEGORIES.find((c) => c.value === cat) || CATEGORIES[0];

              return (
                <div
                  key={sl.id || `${sl.day}_${sl.start}`}
                  role="button"
                  tabIndex={0}
                  onClick={() => startSessionFromSlot(sl)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      startSessionFromSlot(sl);
                    }
                  }}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    flexWrap: "wrap",
                    padding: isBreak ? "9px 12px" : "12px 14px",
                    borderRadius: 12,
                    cursor: "pointer",
                    border: live
                      ? "1.5px solid var(--accent)"
                      : isBreak
                        ? "1px dashed var(--border)"
                        : "1px solid var(--border)",
                    background: live
                      ? "var(--accent-soft)"
                      : isBreak
                        ? "var(--surface-2)"
                        : "var(--surface)",
                    borderLeft: !isBreak && matched?.color ? `4px solid ${matched.color}` : undefined,
                    transition: "border-color 0.15s ease, transform 0.15s ease",
                  }}
                  title="Tap to open Focus Timer with this session"
                >
                  {/* Time column */}
                  <div style={{ minWidth: 138, flexShrink: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 13, fontVariantNumeric: "tabular-nums", display: "flex", alignItems: "center", gap: 6 }}>
                      <Clock size={12} style={{ color: live ? "var(--accent)" : "var(--muted)" }} />
                      <span>{fmt12(sl.start)} – {fmt12(sl.end)}</span>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2, display: "flex", alignItems: "center", gap: 6 }}>
                      <span>{sl.minutes} min</span>
                      {live && (
                        <span className="badge" style={{ padding: "1px 7px", fontSize: 10, background: "var(--accent)", color: "var(--on-accent)" }}>
                          NOW
                        </span>
                      )}
                    </div>
                  </div>

                  {/* Content column */}
                  <div style={{ flex: 1, minWidth: 180 }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: isBreak ? 600 : 700, fontSize: isBreak ? 13 : 14.5, color: isBreak ? "var(--muted)" : "var(--text)" }}>
                        {sl.title || (matched?.name ? `${matched.name} Session` : "Study Session")}
                      </span>
                      <span className="badge" style={{ fontSize: 10.5, padding: "2px 8px", background: "var(--surface-2)", color: "var(--muted)", border: "1px solid var(--border)" }}>
                        {catMeta.icon} {catMeta.label}
                      </span>
                      {(matched || sl.subjectName) && !isBreak && (
                        <span
                          className="badge"
                          style={{
                            fontSize: 10.5,
                            padding: "2px 8px",
                            background: matched ? `${matched.color}20` : "var(--accent-soft)",
                            color: matched ? matched.color : "var(--accent)",
                          }}
                        >
                          {matched && <Dot color={matched.color} />} {matched?.name || sl.subjectName}
                        </span>
                      )}
                    </div>
                    {sl.notes && (
                      <div style={{ fontSize: 12, color: "var(--muted)", marginTop: 3, lineHeight: 1.4 }}>
                        {sl.notes}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div className="no-print" style={{ display: "flex", alignItems: "center", gap: 6, marginLeft: "auto" }}>
                    <button
                      type="button"
                      className={`btn btn-sm ${isBreak ? "" : "btn-primary"}`}
                      onClick={(e) => { e.stopPropagation(); startSessionFromSlot(sl); }}
                      aria-label={`Start ${sl.title || "session"}`}
                    >
                      <Play size={12} /> {isBreak ? "Break Timer" : "Start"}
                    </button>
                    <button
                      type="button"
                      className="iconbtn"
                      style={{ width: 30, height: 30 }}
                      onClick={(e) => { e.stopPropagation(); openEditSlot(sl); }}
                      title="Edit block"
                      aria-label="Edit block"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      className="iconbtn"
                      style={{ width: 30, height: 30, color: "var(--danger)" }}
                      onClick={(e) => { e.stopPropagation(); void deleteSlot(sl); }}
                      title="Delete block"
                      aria-label="Delete block"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            };

            return (
              <div key={day} className="card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>{FULL_DAY_NAMES[day]}</h3>
                    {isToday && <span className="badge">Active Study Day</span>}
                  </div>
                  <span style={{ fontSize: 12, color: "var(--muted)" }}>
                    {daySlots.filter((s) => s.type !== "break").length} focus blocks · Tap any row to launch timer
                  </span>
                </div>

                {daySlots.length === 0 ? (
                  <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>No blocks on {FULL_DAY_NAMES[day]}. Click Add Block above.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {morningSlots.length > 0 && (
                      <>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.08 }}>
                          Morning Slot (06:30 Wake-Up)
                        </div>
                        {morningSlots.map(renderSlotRow)}
                      </>
                    )}

                    <div
                      style={{
                        padding: "8px 12px",
                        borderRadius: 10,
                        background: "var(--surface-2)",
                        border: "1px dashed var(--border)",
                        fontSize: 12,
                        color: "var(--muted)",
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <Check size={13} style={{ color: "var(--accent)", flexShrink: 0 }} />
                      <span>
                        <b style={{ color: "var(--text)" }}>07:45 AM – 06:00 PM:</b> Daytime classes / obligations + 2–3 hr afternoon recovery nap before 6 PM night sprint.
                      </span>
                    </div>

                    {nightSlots.length > 0 && (
                      <>
                        <div style={{ fontSize: 11, fontWeight: 800, color: "var(--muted)", textTransform: "uppercase", letterSpacing: 0.08, marginTop: 4 }}>
                          Night Marathon (06:00 PM – 02:30 AM)
                        </div>
                        {nightSlots.map(renderSlotRow)}
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* EDIT / ADD BLOCK MODAL */}
      <Modal
        open={!!slotModal}
        onClose={() => setSlotModal(null)}
        title={slotModal?.slotId ? "Edit Timetable Block" : "Add Timetable Block"}
      >
        <div className="field">
          <label className="label">Title</label>
          <input
            className="input"
            value={fTitle}
            onChange={(e) => setFTitle(e.target.value)}
            placeholder="e.g. Deep Physics — Electrostatics + Solved PYQs"
          />
        </div>

        <div className="grid grid-2" style={{ gap: 12 }}>
          <div className="field">
            <label className="label">Day</label>
            <select className="select" value={fDay} onChange={(e) => setFDay(Number(e.target.value))}>
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <option key={d} value={d}>{FULL_DAY_NAMES[d]}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label className="label">Type</label>
            <select className="select" value={fCategory} onChange={(e) => setFCategory(e.target.value as SlotCategory)}>
              {CATEGORIES.map((c) => (
                <option key={c.value} value={c.value}>{c.label}</option>
              ))}
            </select>
          </div>
        </div>

        {fCategory !== "break" && (
          <div className="field">
            <label className="label">Linked Timer Subject</label>
            <select className="select" value={fSubjectId} onChange={(e) => setFSubjectId(e.target.value)}>
              <option value="">Auto-match from title (Physics / Chem / Maths / Web Dev)</option>
              {subjects.map((s: any) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-2" style={{ gap: 12 }}>
          <div className="field">
            <label className="label">Start Time</label>
            <input className="input" type="time" value={fStart} onChange={(e) => setFStart(e.target.value)} />
          </div>
          <div className="field">
            <label className="label">End Time ({calcSlotMinutes(fStart, fEnd)}m)</label>
            <input className="input" type="time" value={fEnd} onChange={(e) => setFEnd(e.target.value)} />
          </div>
        </div>

        <div className="field">
          <label className="label">Quick Duration</label>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {QUICK_DURATIONS.map((m) => (
              <button
                key={m}
                type="button"
                className={`chip ${calcSlotMinutes(fStart, fEnd) === m ? "on" : ""}`}
                onClick={() => {
                  const s = parseHM(fStart);
                  if (Number.isFinite(s)) setFEnd(toHM(s + m));
                }}
              >
                {m}m
              </button>
            ))}
          </div>
        </div>

        <div className="field">
          <label className="label">Notes (optional)</label>
          <input
            className="input"
            value={fNotes}
            onChange={(e) => setFNotes(e.target.value)}
            placeholder="Chapters, PYQ target, break instructions..."
          />
        </div>

        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--muted)", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={fWeekdaysSync}
            onChange={(e) => setFWeekdaysSync(e.target.checked)}
          />
          Apply this block across all Mon–Sat weekdays
        </label>

        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setSlotModal(null)}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={saveSlotModal}>Save Block</button>
        </div>
      </Modal>

      {/* RENAME PLAN MODAL */}
      <Modal open={renameModal} onClose={() => setRenameModal(false)} title="Rename Timetable">
        <div className="field">
          <label className="label">Timetable Name</label>
          <input className="input" value={planName} onChange={(e) => setPlanName(e.target.value)} />
        </div>
        <div className="modal-actions">
          <button type="button" className="btn" onClick={() => setRenameModal(false)}>Cancel</button>
          <button type="button" className="btn btn-primary" onClick={savePlanName}>Save Name</button>
        </div>
      </Modal>
    </div>
  );
}
