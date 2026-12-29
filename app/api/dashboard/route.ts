import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureSettings } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cacheGet, cacheGetAsync, cacheSet } from "@/lib/api-cache";
import { computeStats } from "@/lib/stats";
import { parseOffset } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "edge";

// Combined dashboard payload: 1 server call instead of 5, 1 auth check,
// all reads in parallel. Same shapes as the individual endpoints.
function pad(n: number) { return String(n).padStart(2, "0"); }
function dateKey(d: Date) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function mondayKey(nowLocal: Date) {
  const d = new Date(nowLocal);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return dateKey(d);
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const offsetMin = parseOffset(new URL(req.url).searchParams.get("offset"));

  const __ck = `u${user.id}:dash:${offsetMin}`;
  const __hit = await cacheGetAsync(__ck);
  if (__hit) return NextResponse.json(__hit);
  const db = await getDb();
  const nowLocal = new Date(Date.now() + offsetMin * 60000);
  const todayK = dateKey(nowLocal);
  const week = mondayKey(nowLocal);

  await ensureSettings(db, user.id); // cached after first call per instance
  const [sessions, frozenRows, revD, revW, goals, recent, subjects, setRow, fRow, spentRow, transferRows] = await Promise.all([
    db.all(
      `SELECT se.subject_id, se.type, se.started_at, se.duration_sec, s.name as subject_name, s.color as subject_color
       FROM sessions se LEFT JOIN subjects s ON s.id = se.subject_id WHERE se.user_id = ? ORDER BY se.started_at ASC`,
      user.id
    ),
    db.all("SELECT day FROM freeze_days WHERE user_id = ?", user.id),
    db.get("SELECT COUNT(*) as c FROM dsa_progress WHERE user_id = ? AND revised_at IS NOT NULL", user.id),
    db.get("SELECT COUNT(*) as c FROM web_progress WHERE user_id = ? AND revised_at IS NOT NULL", user.id),
    db.all("SELECT * FROM goals WHERE user_id = ? ORDER BY created_at ASC", user.id),
    db.all(
      `SELECT se.*, s.name as subject_name, s.color as subject_color
       FROM sessions se LEFT JOIN subjects s ON s.id = se.subject_id
       WHERE se.user_id = ? ORDER BY se.started_at DESC LIMIT ?`,
      user.id, 6
    ),
    db.all(
      `SELECT s.*, COALESCE(SUM(se.duration_sec),0) as total_sec, COUNT(se.id) as session_count
       FROM subjects s LEFT JOIN sessions se ON se.subject_id = s.id
       WHERE s.user_id = ? GROUP BY s.id ORDER BY s.created_at ASC`,
      user.id
    ),
    db.get("SELECT freeze_stock, freeze_week FROM settings WHERE user_id = ?", user.id),
    db.get("SELECT day FROM freeze_days WHERE user_id = ? AND day = ?", user.id, todayK),
    db.get("SELECT COALESCE(SUM(cost),0) as c FROM xp_purchases WHERE user_id = ?", user.id),
    db.all("SELECT from_day, to_day, minutes FROM time_transfers WHERE user_id = ?", user.id),
  ]);

  // Lazy weekly freeze grant (atomic so concurrent Monday loads never double-grant).
  let stock = Number((setRow as any)?.freeze_stock ?? 1);
  if (((setRow as any)?.freeze_week || "") !== week) {
    const deep = (await db.get("SELECT id FROM xp_purchases WHERE user_id = ? AND item = 'deep_freeze'", user.id)) as any;
    const cryo = (await db.get("SELECT id FROM xp_purchases WHERE user_id = ? AND item = 'cryo'", user.id)) as any;
    const cap = cryo ? 7 : deep ? 5 : 3;
    const next = stock < cap ? stock + 1 : stock;
    const upd = await db.run(
      "UPDATE settings SET freeze_stock = ?, freeze_week = ? WHERE user_id = ? AND COALESCE(freeze_week, '') != ?",
      next, week, user.id, week
    );
    if (upd.changes) stock = next;
    else {
      const cur = (await db.get("SELECT freeze_stock FROM settings WHERE user_id = ?", user.id)) as any;
      stock = Number(cur?.freeze_stock ?? stock);
    }
  }

  const __payload = {
    stats: computeStats(sessions as any[], frozenRows as any[], revD, revW, offsetMin, Number(spentRow?.c || 0), transferRows as any[]),
    goals,
    sessions: recent,
    subjects,
    stock,
    frozenToday: !!fRow,
  };
  cacheSet(__ck, __payload);
  return NextResponse.json(__payload);
}
