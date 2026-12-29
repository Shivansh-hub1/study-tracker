import { NextRequest, NextResponse } from "next/server";
import { getDb, featureOn } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cacheGet, cacheSet, bustUser } from "@/lib/api-cache";
import { parseOffset } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "edge";

function pad(n: number) { return String(n).padStart(2, "0"); }
function dateKey(d: Date) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await featureOn(await getDb(), "habits"))) return NextResponse.json({ disabled: true });
  const offsetMin = parseOffset(new URL(req.url).searchParams.get("offset"));
  const nowLocal = new Date(Date.now() + offsetMin * 60000);

  const __ck = `u${user.id}:habits:${offsetMin}`;
  const __hit = cacheGet(__ck);
  if (__hit) return NextResponse.json(__hit);
  const db = await getDb();
  const habits = (await db.all("SELECT * FROM habits WHERE user_id = ? ORDER BY id ASC", user.id)) as any[];
  const logs = (await db.all("SELECT habit_id, day FROM habit_logs WHERE user_id = ?", user.id)) as any[];
  const byHabit: Record<number, Set<string>> = {};
  for (const l of logs) (byHabit[l.habit_id] ??= new Set()).add(l.day);
  const todayK = dateKey(nowLocal);
  const out = habits.map((h) => {
    const set = byHabit[h.id] || new Set<string>();
    let streak = 0;
    for (let i = 0; i < 365; i++) {
      const d = new Date(nowLocal);
      d.setUTCDate(d.getUTCDate() - i);
      if (set.has(dateKey(d))) streak++;
      else if (i === 0) continue;
      else break;
    }
    const last7: boolean[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(nowLocal);
      d.setUTCDate(d.getUTCDate() - i);
      last7.push(set.has(dateKey(d)));
    }
    return { ...h, streak, doneToday: set.has(todayK), last7, total: set.size };
  });
  const __data = { habits: out };
  cacheSet(__ck, __data);
  return NextResponse.json(__data);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await featureOn(await getDb(), "habits"))) return NextResponse.json({ error: "Habit tracking is currently turned off" }, { status: 403 });

  bustUser(user.id);
  const { name, color } = await req.json().catch(() => ({}));
  if (!name?.trim()) return NextResponse.json({ error: "Habit name is required" }, { status: 400 });
  const db = await getDb();
  const safeColor = /^#[0-9a-fA-F]{3,8}$/.test(String(color || "")) ? String(color) : "#10b981";
  const info = await db.run(
    "INSERT INTO habits (user_id, name, color, created_at) VALUES (?,?,?,?)",
    user.id, String(name).trim().slice(0, 60), safeColor, new Date().toISOString()
  );
  const row = await db.get("SELECT * FROM habits WHERE id = ?", info.lastInsertRowid);
  return NextResponse.json({ habit: row }, { status: 201 });
}

// Toggle a day (default today, user-local YYYY-MM-DD from client).
export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await featureOn(await getDb(), "habits"))) return NextResponse.json({ error: "Habit tracking is currently turned off" }, { status: 403 });

  bustUser(user.id);
  const { id, day } = await req.json().catch(() => ({}));
  const hid = Number(id);
  if (!Number.isInteger(hid) || hid <= 0) return NextResponse.json({ error: "id required" }, { status: 400 });
  const offsetMin = parseOffset(new URL(req.url).searchParams.get("offset"));
  const k = /^\d{4}-\d{2}-\d{2}$/.test(String(day || "")) ? String(day) : dateKey(new Date(Date.now() + offsetMin * 60000));
  const db = await getDb();
  const own = await db.get("SELECT id FROM habits WHERE id = ? AND user_id = ?", hid, user.id);
  if (!own) return NextResponse.json({ error: "Invalid habit" }, { status: 400 });
  const has = await db.get("SELECT day FROM habit_logs WHERE user_id = ? AND habit_id = ? AND day = ?", user.id, hid, k);
  if (has) await db.run("DELETE FROM habit_logs WHERE user_id = ? AND habit_id = ? AND day = ?", user.id, hid, k);
  else await db.run("INSERT OR IGNORE INTO habit_logs (user_id, habit_id, day) VALUES (?,?,?)", user.id, hid, k);
  return NextResponse.json({ ok: true, done: !has });
}

export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await featureOn(await getDb(), "habits"))) return NextResponse.json({ error: "Habit tracking is currently turned off" }, { status: 403 });

  bustUser(user.id);
  const id = Number(new URL(req.url).searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "id required" }, { status: 400 });
  const db = await getDb();
  await db.run("DELETE FROM habit_logs WHERE habit_id = ? AND user_id = ?", id, user.id);
  await db.run("DELETE FROM habits WHERE id = ? AND user_id = ?", id, user.id);
  return NextResponse.json({ ok: true });
}
