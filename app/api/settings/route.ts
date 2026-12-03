import { NextRequest, NextResponse } from "next/server";
import { getDb, ensureSettings } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { CURRENCIES } from "@/lib/expenses";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  await ensureSettings(db, user.id);
  const s = await db.get("SELECT * FROM settings WHERE user_id = ?", user.id);
  return NextResponse.json({ settings: s });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const db = await getDb();
  await ensureSettings(db, user.id);
  const cur = (await db.get("SELECT * FROM settings WHERE user_id = ?", user.id)) as any;
  const b = await req.json().catch(() => ({}));
  const clamp = (v: any, lo: number, hi: number, dflt: number) => {
    const n = Number(v);
    return isNaN(n) ? dflt : Math.min(hi, Math.max(lo, Math.round(n)));
  };
  let emailTime: string = cur?.daily_email_time || "19:00";
  if (b.daily_email_time !== undefined) {
    const t = String(b.daily_email_time).trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)) {
      return NextResponse.json({ error: "Invalid time (expected HH:MM)" }, { status: 400 });
    }
    emailTime = t;
  }
  let dailyTarget = cur?.daily_target_min ?? 120;
  if (b.dailyTargetMin !== undefined || b.daily_target_min !== undefined) {
    dailyTarget = clamp(b.dailyTargetMin ?? b.daily_target_min, 15, 720, 120);
  }
  let monthlyBudget = Number(cur?.monthly_budget) > 0 ? Number(cur.monthly_budget) : 5000;
  if (b.monthly_budget !== undefined) {
    const n = Number(b.monthly_budget);
    if (Number.isFinite(n) && n >= 100 && n <= 10_000_000) monthlyBudget = Math.round(n * 100) / 100;
  }
  let currency: string = (CURRENCIES as readonly string[]).includes(cur?.currency) ? cur.currency : "₹";
  if (b.currency !== undefined && (CURRENCIES as readonly string[]).includes(String(b.currency))) {
    currency = String(b.currency);
  }
  await db.run(
    "UPDATE settings SET pomo_work = ?, pomo_short = ?, pomo_long = ?, pomo_rounds = ?, auto_next = ?, week_start = ?, daily_email_time = ?, daily_target_min = ?, monthly_budget = ?, currency = ? WHERE user_id = ?",
    b.pomo_work !== undefined ? clamp(b.pomo_work, 5, 180, 25) : (cur?.pomo_work ?? 25),
    b.pomo_short !== undefined ? clamp(b.pomo_short, 1, 60, 5) : (cur?.pomo_short ?? 5),
    b.pomo_long !== undefined ? clamp(b.pomo_long, 5, 120, 15) : (cur?.pomo_long ?? 15),
    b.pomo_rounds !== undefined ? clamp(b.pomo_rounds, 1, 12, 4) : (cur?.pomo_rounds ?? 4),
    b.auto_next !== undefined ? (b.auto_next ? 1 : 0) : (cur?.auto_next ?? 1),
    b.week_start !== undefined ? (b.week_start === 0 ? 0 : 1) : (cur?.week_start ?? 1),
    emailTime,
    dailyTarget,
    monthlyBudget,
    currency,
    user.id
  );
  return NextResponse.json({ settings: await db.get("SELECT * FROM settings WHERE user_id = ?", user.id) });
}
