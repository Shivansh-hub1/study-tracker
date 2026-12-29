import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureSettings, DB } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cacheGet, cacheGetAsync, cacheSet, bustUser } from "@/lib/api-cache";
import { parseOffset } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "edge";

function pad(n: number) { return String(n).padStart(2, "0"); }
function dateKey(d: Date) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }
function mondayKey(nowLocal: Date) {
  const d = new Date(nowLocal);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return dateKey(d);
}

async function getFreezeCap(db: DB, userId: number): Promise<number> {
  const deep = await db.get("SELECT id FROM xp_purchases WHERE user_id = ? AND item = 'deep_freeze'", userId);
  const cryo = await db.get("SELECT id FROM xp_purchases WHERE user_id = ? AND item = 'cryo'", userId);
  return cryo ? 7 : deep ? 5 : 3;
}

// Lazy weekly grant: +1 freeze every Monday, up to user's freeze stock cap (3 default, 5 with Deep Freeze, 7 with Cryo).
async function weekGrant(db: DB, userId: number, week: string, s: any) {
  let stock = Number(s?.freeze_stock ?? 1);
  if ((s?.freeze_week || "") !== week) {
    const cap = await getFreezeCap(db, userId);
    const next = stock < cap ? stock + 1 : stock;
    const upd = await db.run(
      "UPDATE settings SET freeze_stock = ?, freeze_week = ? WHERE user_id = ? AND COALESCE(freeze_week, '') != ?",
      next, week, userId, week
    );
    if (upd.changes) return next;
    const cur = (await db.get("SELECT freeze_stock FROM settings WHERE user_id = ?", userId)) as any;
    return Number(cur?.freeze_stock ?? stock);
  }
  return stock;
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const offsetMin = parseOffset(new URL(req.url).searchParams.get("offset"));

  const __ck = `u${user.id}:streak:${offsetMin}`;
  const __hit = await cacheGetAsync(__ck);
  if (__hit) return NextResponse.json(__hit);
  const db = await getDb();
  const nowLocal = new Date(Date.now() + offsetMin * 60000);
  await ensureSettings(db, user.id);
  const [s, f] = await Promise.all([
    db.get("SELECT freeze_stock, freeze_week FROM settings WHERE user_id = ?", user.id),
    db.get("SELECT day FROM freeze_days WHERE user_id = ? AND day = ?", user.id, dateKey(nowLocal)),
  ]);
  const stock = await weekGrant(db, user.id, mondayKey(nowLocal), s);
  const __data = { stock, frozenToday: !!f };
  cacheSet(__ck, __data);
  return NextResponse.json(__data);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const offsetMin = parseOffset(new URL(req.url).searchParams.get("offset"));
  const body = await req.json().catch(() => ({}));
  if (body.action !== "freeze" && body.action !== "unfreeze") return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const db = await getDb();
  const nowLocal = new Date(Date.now() + offsetMin * 60000);
  const todayK = dateKey(nowLocal);
  await ensureSettings(db, user.id);
  const [s, f0] = await Promise.all([
    db.get("SELECT freeze_stock, freeze_week FROM settings WHERE user_id = ?", user.id),
    db.get("SELECT day FROM freeze_days WHERE user_id = ? AND day = ?", user.id, todayK),
  ]);
  const stock = await weekGrant(db, user.id, mondayKey(nowLocal), s);
  if (body.action === "unfreeze") {
    const del = await db.run("DELETE FROM freeze_days WHERE user_id = ? AND day = ?", user.id, todayK);
    if (!del.changes) return NextResponse.json({ error: "Today isn't frozen" }, { status: 400 });
    const cap = await getFreezeCap(db, user.id);
    await db.run(
      "UPDATE settings SET freeze_stock = MIN(?, freeze_stock + 1) WHERE user_id = ?",
      cap, user.id
    );
    const updated = (await db.get("SELECT freeze_stock FROM settings WHERE user_id = ?", user.id)) as any;
    return NextResponse.json({ ok: true, stock: Number(updated?.freeze_stock ?? 0), frozenToday: false });
  }
  if (stock <= 0) return NextResponse.json({ error: "No freezes left — you earn one every Monday" }, { status: 400 });
  const f = f0;
  if (f) return NextResponse.json({ error: "Today is already frozen" }, { status: 400 });
  // Freeze only counts when today has zero sessions (UTC range of the local day).
  const startLocal = new Date(nowLocal);
  startLocal.setUTCHours(0, 0, 0, 0);
  const startUTC = new Date(startLocal.getTime() - offsetMin * 60000).toISOString();
  const endUTC = new Date(startLocal.getTime() - offsetMin * 60000 + 86400000).toISOString();
  const c = (await db.get(
    "SELECT COUNT(*) as c FROM sessions WHERE user_id = ? AND started_at >= ? AND started_at < ?",
    user.id, startUTC, endUTC
  )) as any;
  if ((c?.c ?? 0) > 0) return NextResponse.json({ error: "You already studied today — no freeze needed" }, { status: 400 });
  const ins = await db.run("INSERT OR IGNORE INTO freeze_days (user_id, day) VALUES (?, ?)", user.id, todayK);
  if (!ins.changes) return NextResponse.json({ error: "Today is already frozen" }, { status: 409 });
  const upd = await db.run("UPDATE settings SET freeze_stock = freeze_stock - 1 WHERE user_id = ? AND freeze_stock > 0", user.id);
  if (!upd.changes) {
    await db.run("DELETE FROM freeze_days WHERE user_id = ? AND day = ?", user.id, todayK);
    return NextResponse.json({ error: "No freezes left — you earn one every Monday" }, { status: 409 });
  }
  const finalRow = (await db.get("SELECT freeze_stock FROM settings WHERE user_id = ?", user.id)) as any;
  return NextResponse.json({ ok: true, stock: Number(finalRow?.freeze_stock ?? 0), frozenToday: true });
}
