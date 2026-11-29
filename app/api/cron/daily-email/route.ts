import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getUserEmailContext, istDateKey, istMinutesOfDay, parseTimeMinutes } from "@/lib/email-ctx";
import { sendDaily } from "@/lib/mailer";
import { sendPushToUser } from "@/lib/push";

export const dynamic = "force-dynamic";
export const runtime = "edge";
export const maxDuration = 60;

/*
 * Daily email — runs every 30 min; sends once per day when user's daily_email_time (IST) is reached.
 * For every recently-active user (excluding admin opt-outs):
 *   - studied today  → progress email (streak safe)
 *   - streak > 0, nothing today → "streak breaks tonight" warning
 *   - no streak & nothing today → skipped (no spam)
 * Protect with CRON_SECRET env — Vercel / Cloudflare scheduled handler sends it automatically.
 */

export async function GET(req: NextRequest) {
  if (process.env.CRON_SECRET) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  } else if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 401 });
  }

  const db = await getDb();
  const now = new Date();
  const todayK = istDateKey(now);
  const nowMin = istMinutesOfDay(now);
  const activeCutoff = new Date(now.getTime() - 14 * 86400000).toISOString();

  // recently active users only (logged in within 14 days), emails not disabled
  const users = (await db.all(
    `SELECT u.id, COALESCE(s.daily_email_time, '19:00') as daily_email_time,
            COALESCE(s.last_daily_email_day, '') as last_daily_email_day
     FROM users u
     LEFT JOIN settings s ON s.user_id = u.id
     WHERE u.emails_opt_out = 0
       AND u.last_active_at IS NOT NULL AND u.last_active_at >= ?
     ORDER BY u.id`,
    activeCutoff
  )) as Array<{ id: number; daily_email_time: string; last_daily_email_day: string }>;

  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];
  const atRisk: Array<{ id: number; streak: number }> = [];

  // one pass: fetch each user's stats once, reuse for email + push decision
  for (const { id, daily_email_time, last_daily_email_day } of users) {
    if (last_daily_email_day === todayK || nowMin < parseTimeMinutes(daily_email_time)) {
      skipped++;
      continue;
    }
    try {
      const ctx = await getUserEmailContext(db, id);
      if (!ctx) { skipped++; continue; }

      if (ctx.studiedMin === 0 && ctx.streak === 0) {
        skipped++; // inactive, nothing to say
        continue;
      }

      if (ctx.studiedMin === 0 && ctx.streak > 0) atRisk.push({ id, streak: ctx.streak });

      const ok = await sendDaily({
        to: ctx.email,
        name: ctx.name,
        studiedMin: ctx.studiedMin,
        streak: ctx.streak,
        atRisk: ctx.studiedMin === 0,
        frozenToday: ctx.frozenToday,
        freezeStock: ctx.freezeStock,
      });
      if (ok) {
        sent++;
        await db.run(
          `INSERT INTO settings (user_id, last_daily_email_day) VALUES (?, ?)
           ON CONFLICT(user_id) DO UPDATE SET last_daily_email_day = excluded.last_daily_email_day`,
          id, todayK
        );
      } else skipped++;
    } catch (e: any) {
      errors.push(`user ${id}: ${e?.message || "failed"}`);
    }
  }

  // Web push: only the at-risk users (email already covers the recap).
  // Skips users with no subscription / push not configured.
  let pushed = 0;
  for (const r of atRisk) {
    try {
      pushed += await sendPushToUser(db, r.id, {
        title: `⚠️ ${r.streak}-day streak breaks tonight`,
        body: "One 15-minute session saves it — tap to start one.",
        url: "/timer",
      });
    } catch { /* push must never fail the cron */ }
  }

  return NextResponse.json({ ok: true, users: users.length, sent, skipped, pushed, errors: errors.slice(0, 5) });
}
