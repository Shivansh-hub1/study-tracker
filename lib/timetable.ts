// Shared timetable generator & daily schedule helpers — used by API (server), web & tests

export type TTSubject = { id: number; name: string; color: string; weeklyMinutes: number };
export type SlotCategory = "study" | "pyq" | "revision" | "webdev" | "break";

export type Slot = {
  id?: string;
  day: number; // 1=Mon ... 7=Sun
  start: string; // "HH:MM"
  end: string;
  type: "study" | "break";
  category?: SlotCategory;
  title?: string;
  subjectId?: number | null;
  subjectName?: string;
  notes?: string;
  minutes: number;
};

export type TTConfig = {
  days: number[]; // selected days 1..7 (1=Mon)
  startHour: number;
  endHour: number;
  sessionMin: number; // focused block length
  breakMin: number; // short break
  longBreakMin: number; // longer break every 3rd block
  subjects: TTSubject[];
  intensity: "light" | "balanced" | "intense";
};

export function toHM(mins: number) {
  const norm = ((Math.round(mins) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function parseHM(hm: string) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hm || "").trim());
  if (!m) return NaN;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return NaN;
  return h * 60 + min;
}

/** Study-day sort key: 04:00–23:59 sorts first, 00:00–03:59 sorts at end of night. */
export function studyOrderMinutes(hm: string): number {
  const m = parseHM(hm);
  if (!Number.isFinite(m)) return 9999;
  return m < 240 ? m + 1440 : m;
}

export function calcSlotMinutes(start: string, end: string): number {
  const s = parseHM(start);
  const e = parseHM(end);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return 30;
  let diff = e - s;
  if (diff <= 0) diff += 1440;
  return Math.max(5, Math.min(600, diff));
}

export const DAY_NAMES = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
export const FULL_DAY_NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export function todayIsoWeekday(date = new Date()): number {
  const js = date.getDay(); // 0=Sun..6=Sat
  return js === 0 ? 7 : js;
}

export function slotCategoryOf(sl: Partial<Slot>): SlotCategory {
  if (sl.category === "study" || sl.category === "pyq" || sl.category === "revision" || sl.category === "webdev" || sl.category === "break") {
    return sl.category;
  }
  return sl.type === "break" ? "break" : "study";
}

export function normalizeSlot(raw: any, idx = 0): Slot | null {
  if (!raw || typeof raw !== "object") return null;
  const day = Number(raw.day);
  if (!Number.isInteger(day) || day < 1 || day > 7) return null;
  const startMin = parseHM(raw.start);
  if (!Number.isFinite(startMin)) return null;
  const endRaw = parseHM(raw.end);
  const minutes = Number.isFinite(endRaw)
    ? calcSlotMinutes(toHM(startMin), toHM(endRaw))
    : Math.max(5, Math.min(600, Math.round(Number(raw.minutes) || 30)));
  const start = toHM(startMin);
  const end = Number.isFinite(endRaw) ? toHM(endRaw) : toHM(startMin + minutes);
  const type: "study" | "break" = raw.type === "break" || raw.category === "break" ? "break" : "study";
  const category = slotCategoryOf({ ...raw, type });
  const sid = Number(raw.subjectId);
  return {
    id: typeof raw.id === "string" && raw.id ? raw.id : `sl_${day}_${start.replace(":", "")}_${idx}`,
    day,
    start,
    end,
    type,
    category,
    title: typeof raw.title === "string" ? raw.title.trim().slice(0, 120) : "",
    subjectId: Number.isFinite(sid) && sid !== 0 ? sid : null,
    subjectName: typeof raw.subjectName === "string" ? raw.subjectName.trim().slice(0, 60) : "",
    notes: typeof raw.notes === "string" ? raw.notes.trim().slice(0, 240) : "",
    minutes,
  };
}

export function normalizeSlots(raw: any): Slot[] {
  if (!Array.isArray(raw)) return [];
  const out: Slot[] = [];
  raw.forEach((item, i) => {
    const n = normalizeSlot(item, i);
    if (n) out.push(n);
  });
  return out.sort((a, b) => a.day - b.day || studyOrderMinutes(a.start) - studyOrderMinutes(b.start));
}

const SUBJECT_ALIASES: Array<[RegExp, RegExp]> = [
  [/math|maths|mathematics/i, /math|maths|mathematics/i],
  [/phys|physics/i, /phys|physics/i],
  [/chem|chemistry/i, /chem|chemistry/i],
  [/web|webdev|coding|code|mern|delta/i, /web|webdev|coding|code|mern|delta|computer science/i],
  [/dsa|algorithm/i, /dsa|algorithm/i],
];

export function resolveSubjectForSlot<T extends { id: number; name: string }>(
  slot: Partial<Slot>,
  subjects: T[]
): T | null {
  if (!Array.isArray(subjects) || subjects.length === 0) return null;
  if (slot.subjectId != null) {
    const byId = subjects.find((s) => s.id === Number(slot.subjectId));
    if (byId) return byId;
  }
  const needle = `${slot.subjectName || ""} ${slot.title || ""}`.trim().toLowerCase();
  if (!needle) return null;
  const exact = subjects.find((s) => needle.includes(s.name.toLowerCase()) || s.name.toLowerCase().includes(needle));
  if (exact) return exact;
  for (const [keyRe, subRe] of SUBJECT_ALIASES) {
    if (keyRe.test(needle)) {
      const hit = subjects.find((s) => subRe.test(s.name));
      if (hit) return hit;
    }
  }
  return null;
}

export function buildNightOwlJeeSchedule(
  subjects: Array<{ id?: number; name: string }> = []
): { name: string; config: Record<string, any>; slots: Slot[] } {
  const link = (name: string) => {
    const matched = resolveSubjectForSlot({ subjectName: name }, subjects.filter((s): s is { id: number; name: string } => typeof s.id === "number"));
    return matched ? matched.id : null;
  };

  const make = (
    day: number,
    start: string,
    end: string,
    category: SlotCategory,
    title: string,
    subjectName: string,
    notes: string
  ): Slot => ({
    id: `jee_${day}_${start.replace(":", "")}`,
    day,
    start,
    end,
    type: category === "break" ? "break" : "study",
    category,
    title,
    subjectName,
    subjectId: category === "break" ? null : link(subjectName),
    notes,
    minutes: calcSlotMinutes(start, end),
  });

  // 2 deep subjects/night + 3rd rotating subject pure PYQ sprint + all-3 end-of-night revision
  const rotation: Record<number, { d1: string; d2: string; sprint: string }> = {
    1: { d1: "Physics", d2: "Chemistry", sprint: "Maths" },
    2: { d1: "Maths", d2: "Physics", sprint: "Chemistry" },
    3: { d1: "Chemistry", d2: "Maths", sprint: "Physics" },
    4: { d1: "Physics", d2: "Chemistry", sprint: "Maths" },
    5: { d1: "Maths", d2: "Physics", sprint: "Chemistry" },
    6: { d1: "Chemistry", d2: "Maths", sprint: "Physics" },
  };

  const slots: Slot[] = [];
  for (let day = 1; day <= 6; day++) {
    const rot = rotation[day];
    slots.push(
      make(day, "06:30", "06:45", "break", "Wake up, hydrate & desk reset", "", "06:30 wake-up before morning coding hour"),
      make(day, "06:45", "07:45", "webdev", "Morning Web Dev & Coding (1 hr)", "Web Dev", "Build / learn React, JS, backend or project milestone"),
      make(day, "18:00", "19:30", "study", `Deep ${rot.d1} — Concept & Notes`, rot.d1, "Priority 12th/11th chapter theory + solved examples"),
      make(day, "19:30", "19:45", "break", "Break — Stretch & Hydrate (15m)", "", "Step away from desk, water & eye rest"),
      make(day, "19:45", "20:45", "pyq", `${rot.d1} — Timed PYQs & Examples`, rot.d1, "25-Q FocusFlow chapter set + mark tough questions"),
      make(day, "20:45", "21:15", "break", "Dinner & Evening Recharge (30m)", "", "Light dinner away from screen"),
      make(day, "21:15", "22:45", "study", `Deep ${rot.d2} — Concept & Notes`, rot.d2, "Core concepts, formulas & derivations"),
      make(day, "22:45", "23:00", "break", "Break — Walk & Reset (15m)", "", "Short walk, splash water & reset"),
      make(day, "23:00", "23:45", "pyq", `${rot.d2} — Timed PYQs & Error Log`, rot.d2, "Solve Priority 1/2 PYQs & log mistakes"),
      make(day, "23:45", "00:00", "break", "Midnight Transition Break (15m)", "", "Stretch before midnight coding refresh"),
      make(day, "00:00", "00:30", "webdev", "Web Dev / Coding Refresh (30m)", "Web Dev", "Quick UI fix, docs reading, or mini commit"),
      make(day, "00:30", "00:40", "break", "Break — Eye Rest (10m)", "", "No screens for 10 min before sprint"),
      make(day, "00:40", "01:40", "pyq", `${rot.sprint} — Pure PYQ Sprint`, rot.sprint, "High-speed PYQ solving + Mistake Vault retry"),
      make(day, "01:40", "01:50", "break", "Break — Hydration Check (10m)", "", "Prepare formulas for final recall block"),
      make(day, "01:50", "02:30", "revision", "All-3 Quick Revision (PCM) & Sleep", "Physics", "Recap today's P/C/M formulas & unattempted questions, sleep by 02:30")
    );
  }

  // Sunday (day 7): 75-Q / 3-Hr Mock + Analysis + Web Dev + Weekly PCM Revision
  slots.push(
    make(7, "06:30", "06:45", "break", "Wake up, hydrate & desk reset", "", "Light stretch after wake-up"),
    make(7, "06:45", "07:45", "webdev", "Sunday Web Dev Project Sprint (1 hr)", "Web Dev", "Ship weekly coding feature or polish repo"),
    make(7, "18:00", "21:00", "pyq", "Full 75-Q JEE Mock Test (3 Hrs)", "Physics", "Run 75Q • 3Hr CBT exam covering P/C/M"),
    make(7, "21:00", "21:35", "break", "Dinner & Full Decompression (35m)", "", "Dinner & walk before mock analysis"),
    make(7, "21:35", "23:05", "revision", "Mock Analysis & Mistake Vault (P+C)", "Chemistry", "Re-solve wrong + unattempted Physics & Chemistry mock Qs"),
    make(7, "23:05", "23:20", "break", "Break — Reset & Water (15m)", "", "Quick stretch & eye rest"),
    make(7, "23:20", "00:00", "revision", "Maths Mock Re-Solve & Formulas", "Maths", "Finish Maths mock mistakes & key identities"),
    make(7, "00:00", "00:30", "webdev", "Web Dev / Coding Refresh (30m)", "Web Dev", "Light coding revision or commit"),
    make(7, "00:30", "00:40", "break", "Break — Short Reset (10m)", "", "Grab water before weak-chapter recovery"),
    make(7, "00:40", "01:50", "study", "Weakest Chapter Recovery Block", "Physics", "Fix lowest-accuracy topic from weekly analytics"),
    make(7, "01:50", "02:00", "break", "Break — Prep Tomorrow (10m)", "", "Wind down"),
    make(7, "02:00", "02:30", "revision", "Next-Week Targets & Light Recall", "Maths", "Set next week's Priority chapters & sleep at 02:30")
  );

  return {
    name: "JEE 2027 + Web Dev Night-Owl Schedule",
    config: {
      preset: "night_owl_jee",
      wakeUp: "06:30",
      morningWindow: "06:30–07:45",
      daytimeNote: "Classes / daytime obligations + 2–3 hr afternoon nap before 18:00",
      nightWindow: "18:00–02:30",
    },
    slots: normalizeSlots(slots),
  };
}

type Block = { subjectId: number; minutes: number };

export function generateTimetable(cfg: TTConfig): { slots: Slot[]; warnings: string[] } {
  const warnings: string[] = [];
  const days = Array.from(new Set(cfg?.days || [])).filter((d) => Number.isInteger(d) && d >= 1 && d <= 7).sort((a, b) => a - b);
  if (days.length === 0) return { slots: [], warnings: ["Select at least one study day."] };
  const subjects = (cfg?.subjects || []).filter((s) => Number(s.weeklyMinutes) > 0);
  if (subjects.length === 0) return { slots: [], warnings: ["Add at least one subject with weekly time."] };

  const sessionMin = Math.max(20, Math.min(180, Number(cfg?.sessionMin) || 45));
  const breakMin = Math.max(0, Math.min(60, Number(cfg?.breakMin) || 10));
  const longBreakMin = Math.max(0, Math.min(90, Number(cfg?.longBreakMin) || 20));
  const rawStart = Number(cfg?.startHour);
  const rawEnd = Number(cfg?.endHour);
  const startHour = Number.isFinite(rawStart) ? Math.max(0, Math.min(23, rawStart)) : 8;
  const endHour = Number.isFinite(rawEnd) ? Math.max(0, Math.min(24, rawEnd)) : 18;

  const windowMin = (endHour - startHour) * 60;
  if (windowMin < sessionMin) return { slots: [], warnings: ["The daily window is too short for even one session."] };

  const factor = cfg.intensity === "light" ? 0.5 : cfg.intensity === "balanced" ? 0.68 : 0.82;
  const dayCapacity = Math.max(sessionMin, Math.floor(windowMin * factor));
  const totalCapacity = dayCapacity * days.length;
  const totalRequested = subjects.reduce((a, s) => a + Number(s.weeklyMinutes), 0);
  const scale = Math.min(1, totalCapacity / totalRequested);
  if (scale < 1) {
    warnings.push(
      `You asked for ${fmtH(totalRequested)}/week but ~${fmtH(totalCapacity)} fits in this schedule — sessions were trimmed proportionally.`
    );
  }

  // Split each subject's weekly minutes into session-sized blocks
  const queues = subjects.map((s) => {
    let left = Math.round(Number(s.weeklyMinutes) * scale);
    const q: Block[] = [];
    while (left >= 20) {
      const m = Math.min(sessionMin, left);
      q.push({ subjectId: s.id, minutes: m });
      left -= m;
    }
    if (q.length === 0 && Number(s.weeklyMinutes) > 0) {
      q.push({ subjectId: s.id, minutes: 20 });
    }
    return { id: s.id, q, totalLeft: () => q.reduce((a, b) => a + b.minutes, 0) };
  });

  // Distribute blocks across days (round-robin over days, biggest backlog first, avoid repeating a subject on a day)
  const dayBlocks: Record<number, Block[]> = {};
  const dayMinutes: Record<number, number> = {};
  days.forEach((d) => {
    dayBlocks[d] = [];
    dayMinutes[d] = 0;
  });

  let guard = 0;
  while (guard++ < 2000) {
    const open = queues.filter((x) => x.q.length > 0);
    if (open.length === 0) break;
    // day with most capacity left
    const freeDays = days.filter((d) => dayMinutes[d] + 20 <= dayCapacity);
    if (freeDays.length === 0) break;
    freeDays.sort((a, b) => dayMinutes[a] - dayMinutes[b]);
    const day = freeDays[0];
    // subject with most minutes left, not already on this day (if possible)
    open.sort((a, b) => b.totalLeft() - a.totalLeft());
    let pick = open.find((o) => !dayBlocks[day].some((b) => b.subjectId === o.id)) || open[0];
    const block = pick.q.shift()!;
    const fitsIn = dayCapacity - dayMinutes[day];
    const m = Math.min(block.minutes, Math.max(20, Math.min(sessionMin, fitsIn)));
    dayBlocks[day].push({ subjectId: pick.id, minutes: m });
    dayMinutes[day] += m + breakMin;
    if (block.minutes - m >= 20) pick.q.unshift({ subjectId: pick.id, minutes: block.minutes - m });
  }

  const leftover = queues.reduce((a, x) => a + x.q.reduce((p, b) => p + b.minutes, 0), 0);
  if (leftover >= 20) warnings.push(`${fmtH(leftover)} couldn't be placed — add more days or widen your daily window.`);

  // Lay out each day chronologically with breaks
  const slots: Slot[] = [];
  days.forEach((day, i) => {
    const blocks = dayBlocks[day];
    // rotate order per day so the same subject doesn't always come first
    const k = blocks.length ? i % blocks.length : 0;
    const ordered = blocks.slice(k).concat(blocks.slice(0, k));
    let t = startHour * 60;
    let count = 0;
    for (let idx = 0; idx < ordered.length; idx++) {
      const b = ordered[idx];
      if (t + b.minutes > endHour * 60 + 30) break;
      slots.push({ day, start: toHM(t), end: toHM(t + b.minutes), type: "study", subjectId: b.subjectId, minutes: b.minutes });
      t += b.minutes;
      count++;
      const isLong = count % 3 === 0;
      const breakLen = isLong ? longBreakMin : breakMin;
      if (t + breakLen <= endHour * 60 && idx < ordered.length - 1) {
        slots.push({ day, start: toHM(t), end: toHM(t + breakLen), type: "break", minutes: breakLen });
        t += breakLen;
      }
    }
  });

  return { slots, warnings };
}

function fmtH(min: number) {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h}h ${m}m` : `${h}h`;
}
