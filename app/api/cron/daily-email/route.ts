import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { logAudit, pruneAuditLogs } from "@/lib/audit";
import { purgeExpiredDeletedUsers } from "@/lib/soft-delete";
import { getUserEmailContext, istDateKey, istMinutesOfDay, parseTimeMinutes } from "@/lib/email-ctx";
import { sendDaily, mailConfigured } from "@/lib/mailer";
import { sendPushToUser } from "@/lib/push";
import { cronAuthorized } from "@/lib/cron-auth";
import { signUnsubscribeToken } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "edge";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const now = new Date();
  const todayK = istDateKey(now);
  const nowMin = istMinutesOfDay(now);
  const activeCutoff = new Date(now.getTime() - 14 * 86400000).toISOString();
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://shivanshdev.qzz.io").replace(/\/$/, "");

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
  let pushed = 0;
  const errors: string[] = [];

  const BATCH = 5;
  for (let i = 0; i < users.length; i += BATCH) {
    await Promise.all(users.slice(i, i + BATCH).map(async ({ id, daily_email_time, last_daily_email_day }) => {
      if (last_daily_email_day === todayK || nowMin < parseTimeMinutes(daily_email_time)) {
        skipped++;
        return;
      }
      try {
        const ctx = await getUserEmailContext(db, id);
        if (!ctx || (ctx.studiedMin === 0 && ctx.streak === 0) || (ctx.studiedMin === 0 && ctx.frozenToday)) {
          skipped++;
          return;
        }
        let emailSent = false;
        if (mailConfigured()) {
          await db.run("INSERT OR IGNORE INTO settings (user_id) VALUES (?)", id);
          const claim = await db.run(
            "UPDATE settings SET last_daily_email_day = ? WHERE user_id = ? AND COALESCE(last_daily_email_day, '') != ?",
            todayK, id, todayK
          );
          if (claim.changes === 1) {
            const unsubUrl = `${baseUrl}/api/unsubscribe?token=${encodeURIComponent(await signUnsubscribeToken(id))}`;
            emailSent = await sendDaily({
              to: ctx.email,
              name: ctx.name,
              studiedMin: ctx.studiedMin,
              streak: ctx.streak,
              atRisk: ctx.studiedMin === 0,
              frozenToday: ctx.frozenToday,
              freezeStock: ctx.freezeStock,
              unsubscribeUrl: unsubUrl,
            });
          }
        }
        if (emailSent) sent++;
        else skipped++;

        if (ctx.studiedMin === 0 && ctx.streak > 0 && !ctx.frozenToday) {
          try {
            pushed += await sendPushToUser(db, id, {
              title: `⚠️ ${ctx.streak}-day streak breaks tonight`,
              body: "One 15-minute session saves it — tap to start one.",
              url: "/timer",
            });
          } catch {}
        }
      } catch (e: any) {
        errors.push(`user ${id}: ${e?.message || "failed"}`);
      }
    }));
  }

  const purgedUsers = await purgeExpiredDeletedUsers(db).catch(() => 0);
  await pruneAuditLogs(db);
  if (purgedUsers > 0) {
    await logAudit(db, { category: "system", action: "system.deleted_users.purged", detail: `Auto-purged ${purgedUsers} expired account(s)` });
  }
  return NextResponse.json({ ok: true, users: users.length, sent, skipped, pushed, purgedUsers, errors: errors.slice(0, 5) });
}
