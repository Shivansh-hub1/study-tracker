import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { parseOffset } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const runtime = "edge";

/*
 * Time transfer: move half of a 6h+ day's study time to an earlier day.
 * - does not create/remove XP (totals unchanged, only the day distribution)
 * - one outgoing transfer per source day
 * - both days must be within the last 139 days and in the user's local timezone
 */

const THRESHOLD = 360; // minutes — more than 6 hours

function pad(n: number) { return String(n).padStart(2, "0"); }
function dateKey(d: Date) { return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; }

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const offsetMin = parseOffset(new URL(req.url).searchParams.get("offset"));
  const body = await req.json().catch(() => ({}));
  const fromDay = String(body.fromDay || "");
  const toDay = String(body.toDay || "");

  if (!DAY_RE.test(fromDay) || !DAY_RE.test(toDay)) {
    return NextResponse.json({ error: "Invalid date format" }, { status: 400 });
  }
  if (toDay >= fromDay) {
    return NextResponse.json({ error: "You can only move time to an earlier day" }, { status: 400 });
  }

  const nowLocal = new Date(Date.now() + offsetMin * 60000);
  const todayK = dateKey(nowLocal);
  const earliest = new Date(nowLocal); earliest.setUTCDate(earliest.getUTCDate() - 139);
  const earliestK = dateKey(earliest);
  if (fromDay > todayK || fromDay < earliestK || toDay < earliestK) {
    return NextResponse.json({ error: "Dates out of range" }, { status: 400 });
  }

  const db = await getDb();

  const existing = await db.get(
    "SELECT id FROM time_transfers WHERE user_id = ? AND from_day = ?",
    user.id, fromDay
  );
  if (existing) {
    return NextResponse.json({ error: "You already moved time from this day" }, { status: 400 });
  }

  const [y, m, d] = fromDay.split("-").map(Number);
  const dayStartUtc = new Date(Date.UTC(y, m - 1, d) - offsetMin * 60000).toISOString();
  const dayEndUtc = new Date(Date.UTC(y, m - 1, d + 1) - offsetMin * 60000).toISOString();
  const [secRow, transfers] = await Promise.all([
    db.get(
      "SELECT COALESCE(SUM(duration_sec),0) as s FROM sessions WHERE user_id = ? AND started_at >= ? AND started_at < ?",
      user.id, dayStartUtc, dayEndUtc
    ),
    db.all(
      "SELECT from_day, to_day, minutes FROM time_transfers WHERE user_id = ? AND (from_day = ? OR to_day = ?)",
      user.id, fromDay, fromDay
    ),
  ]);
  let net = Number((secRow as any)?.s || 0) / 60;
  for (const t of transfers as any[]) {
    if (t.from_day === fromDay) net -= t.minutes;
    if (t.to_day === fromDay) net += t.minutes;
  }
  if (net <= THRESHOLD) {
    return NextResponse.json({ error: "That day doesn't have more than 6 hours of study time" }, { status: 400 });
  }

  const minutes = Math.floor(net / 2);
  const now = new Date().toISOString();
  const ins = await db.run(
    "INSERT OR IGNORE INTO time_transfers (user_id, from_day, to_day, minutes, created_at) VALUES (?,?,?,?,?)",
    user.id, fromDay, toDay, minutes, now
  );
  if (ins.changes !== 1) {
    return NextResponse.json({ error: "You already moved time from this day" }, { status: 400 });
  }
  bustUser(user.id);

  return NextResponse.json({ ok: true, fromDay, toDay, minutes });
}
