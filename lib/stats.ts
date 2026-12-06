// Shared stats engine: pure computation over already-fetched rows.
// Used by /api/stats and the combined /api/dashboard endpoint.

function pad(n: number) { return String(n).padStart(2, "0"); }
function dateKey(d: Date) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }

export function computeStats(
  sessions: any[],
  frozenRows: any[],
  revD: any,
  revW: any,
  offsetMin: number,
  spentXp: number = 0,
  transfers: any[] = []
) {
  const safeOffset = Number.isFinite(Number(offsetMin)) ? Math.max(-720, Math.min(840, Math.round(Number(offsetMin)))) : 0;
  const toLocal = (iso: string) => new Date(new Date(iso).getTime() + safeOffset * 60000);
  const nowLocal = new Date(Date.now() + safeOffset * 60000);
  const todayK = dateKey(nowLocal);
  const frozen = new Set((frozenRows || []).map((r) => r.day));

  // per-day buckets: all session days tracked so multi-month/multi-year streaks calculate accurately
  const days: Record<string, { minutes: number; sessions: number }> = {};
  // by-subject totals (last 30d) + overall + hourly + weekday + type
  const bySubject: Record<string, { name: string; color: string; minutes: number; sessions: number }> = {};
  const bySubjectAll: Record<string, { name: string; color: string; minutes: number; sessions: number }> = {};
  const hourly = new Array(24).fill(0);
  const byType: Record<string, number> = { pomodoro: 0, timer: 0, stopwatch: 0, manual: 0 };
  const cutoff30 = new Date(nowLocal); cutoff30.setUTCDate(cutoff30.getUTCDate() - 30);
  const cutoff7 = new Date(nowLocal); cutoff7.setUTCDate(cutoff7.getUTCDate() - 7);

  let todayMin = 0, weekMin = 0, monthMin = 0, weekSessions = 0, totalSec = 0;
  const sundayOffset = (nowLocal.getUTCDay() + 6) % 7; // days since Monday
  const weekStart = new Date(nowLocal); weekStart.setUTCDate(weekStart.getUTCDate() - sundayOffset); weekStart.setUTCHours(0, 0, 0, 0);
  const monthStart = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth(), 1));

  for (const se of sessions) {
    const local = toLocal(se.started_at);
    const k = dateKey(local);
    const min = se.duration_sec / 60;
    totalSec += se.duration_sec;
    byType[se.type] = (byType[se.type] || 0) + se.duration_sec;
    (days[k] ??= { minutes: 0, sessions: 0 }); days[k].minutes += min; days[k].sessions += 1;
    hourly[local.getUTCHours()] += min;
    const sName = se.subject_name || "Unassigned";
    const sColor = se.subject_color || "#64748b";
    (bySubjectAll[sName] ??= { name: sName, color: sColor, minutes: 0, sessions: 0 });
    bySubjectAll[sName].minutes += min; bySubjectAll[sName].sessions += 1;
    if (local >= cutoff30) {
      (bySubject[sName] ??= { name: sName, color: sColor, minutes: 0, sessions: 0 });
      bySubject[sName].minutes += min; bySubject[sName].sessions += 1;
    }
    if (k === todayK) todayMin += min;
    if (local >= weekStart) { weekMin += min; weekSessions += 1; }
    if (local >= monthStart) monthMin += min;
  }

  // time transfers: move minutes between days (does not change totals or XP)
  const parseDay = (k: string) => { const [y, m, d] = (k || "").split("-").map(Number); if (!y || !m || !d) return new Date(NaN); return new Date(Date.UTC(y, m - 1, d)); };
  for (const t of transfers || []) {
    const mv = Number(t.minutes) || 0;
    (days[t.from_day] ??= { minutes: 0, sessions: 0 }); days[t.from_day].minutes -= mv;
    (days[t.to_day] ??= { minutes: 0, sessions: 0 }); days[t.to_day].minutes += mv;
    if (t.from_day === todayK) todayMin -= mv;
    if (t.to_day === todayK) todayMin += mv;
    const fd = parseDay(t.from_day), td = parseDay(t.to_day);
    if (fd >= weekStart) weekMin -= mv;
    if (td >= weekStart) weekMin += mv;
    if (fd >= monthStart) monthMin -= mv;
    if (td >= monthStart) monthMin += mv;
  }

  // streak (consecutive days with study time or freeze; today not required to be finished)
  let streak = 0;
  for (let i = 0; i < 2000; i++) {
    const d = new Date(nowLocal); d.setUTCDate(d.getUTCDate() - i);
    const k = dateKey(d);
    const has = (days[k] && days[k].minutes > 0) || frozen.has(k);
    if (has) streak++;
    else if (i === 0) continue; // today may not be logged yet
    else break;
  }

  // weekly series: last 12 weeks (Mon-Sun)
  const weekly: Array<{ week: string; minutes: number; sessions: number }> = [];
  const weekWindows: Array<{ start: Date; end: Date; idx: number }> = [];
  for (let w = 11; w >= 0; w--) {
    const start = new Date(weekStart); start.setUTCDate(start.getUTCDate() - w * 7);
    const end = new Date(start); end.setUTCDate(end.getUTCDate() + 7);
    let m = 0, c = 0;
    for (const se of sessions) {
      const local = toLocal(se.started_at);
      if (local >= start && local < end) { m += se.duration_sec / 60; c++; }
    }
    weekWindows.push({ start, end, idx: weekly.length });
    weekly.push({ week: `${start.getUTCMonth() + 1}/${start.getUTCDate()}`, minutes: Math.round(m), sessions: c });
  }
  for (const t of transfers || []) {
    const fd = parseDay(t.from_day), td = parseDay(t.to_day);
    for (const w of weekWindows) {
      if (fd >= w.start && fd < w.end) weekly[w.idx].minutes -= Number(t.minutes) || 0;
      if (td >= w.start && td < w.end) weekly[w.idx].minutes += Number(t.minutes) || 0;
    }
  }

  // daily series last 30 days (chronological)
  const daily: Array<{ date: string; minutes: number; sessions: number }> = [];
  for (let i = 29; i >= 0; i--) {
    const d = new Date(nowLocal); d.setUTCDate(d.getUTCDate() - i);
    const k = dateKey(d);
    daily.push({ date: k, minutes: Math.round(days[k]?.minutes || 0), sessions: days[k]?.sessions || 0 });
  }

  // heatmap last 140 days (chronological)
  const heat: Array<{ date: string; minutes: number; sessions: number; frozen: boolean }> = [];
  for (let i = 139; i >= 0; i--) {
    const d = new Date(nowLocal); d.setUTCDate(d.getUTCDate() - i);
    const k = dateKey(d);
    heat.push({
      date: k,
      minutes: Math.round(days[k]?.minutes || 0),
      sessions: days[k]?.sessions || 0,
      frozen: frozen.has(k),
    });
  }

  // monthly series: last 6 months
  const monthly: Array<{ month: string; minutes: number; sessions: number }> = [];
  const monthWindows: Array<{ start: Date; end: Date; idx: number }> = [];
  for (let m = 5; m >= 0; m--) {
    const d = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth() - m, 1));
    const end = new Date(Date.UTC(nowLocal.getUTCFullYear(), nowLocal.getUTCMonth() - m + 1, 1));
    let mm = 0, c = 0;
    for (const se of sessions) {
      const local = toLocal(se.started_at);
      if (local >= d && local < end) { mm += se.duration_sec / 60; c++; }
    }
    monthWindows.push({ start: d, end, idx: monthly.length });
    monthly.push({ month: d.toLocaleString("en", { month: "short", timeZone: "UTC" }), minutes: Math.round(mm), sessions: c });
  }
  for (const t of transfers || []) {
    const fd = parseDay(t.from_day), td = parseDay(t.to_day);
    for (const w of monthWindows) {
      if (fd >= w.start && fd < w.end) monthly[w.idx].minutes -= Number(t.minutes) || 0;
      if (td >= w.start && td < w.end) monthly[w.idx].minutes += Number(t.minutes) || 0;
    }
  }

  // XP + level: 1 XP per focus minute, +5 per revised topic
  const revisedTotal = ((revD?.c ?? 0) + (revW?.c ?? 0)) as number;
  const xp = Math.round(totalSec / 60) + revisedTotal * 5;
  const level = Math.floor(Math.sqrt(xp / 50)) + 1;
  const xpCur = 50 * (level - 1) * (level - 1);
  const xpNext = 50 * level * level;

  // transferable days: >6h net study time, no transfer made from that day yet
  const transferredFrom = new Set((transfers || []).map((t: any) => t.from_day));
  const TRANSFER_THRESHOLD = 360; // minutes (6 hours)
  const transferable = daily
    .filter((d) => d.minutes > TRANSFER_THRESHOLD && !transferredFrom.has(d.date))
    .map((d) => ({ date: d.date, minutes: d.minutes, half: Math.floor(d.minutes / 2) }));

  const safeSpentXp = Number.isFinite(Number(spentXp)) ? Math.max(0, Number(spentXp)) : 0;
  return {
    todayMin: Math.round(todayMin),
    weekMin: Math.round(weekMin),
    monthMin: Math.round(monthMin),
    weekSessions,
    streak,
    xp,
    level,
    xpInto: xp - xpCur,
    xpNeed: xpNext - xpCur,
    xpAvailable: Math.max(0, xp - safeSpentXp),
    revised: revisedTotal,
    totalHours: Math.round((totalSec / 3600) * 10) / 10,
    totalSessions: sessions.length,
    daily,
    weekly,
    monthly,
    heat,
    hourly: hourly.map(Math.round),
    bySubject: Object.values(bySubject).map((s) => ({ ...s, minutes: Math.round(s.minutes) })),
    bySubjectAll: Object.values(bySubjectAll).map((s) => ({ ...s, minutes: Math.round(s.minutes) })),
    byType: Object.entries(byType).map(([type, sec]) => ({ type, minutes: Math.round(sec / 60) })),
    transfers: (transfers || []).map((t: any) => ({ from_day: t.from_day, to_day: t.to_day, minutes: t.minutes })),
    transferable,
  };
}
