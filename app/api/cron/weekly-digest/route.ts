import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getUserEmailContext, istDateKey } from "@/lib/email-ctx";
import { renderTemplate, sendRaw, mailConfigured } from "@/lib/mailer";
import { cronAuthorized } from "@/lib/cron-auth";
import { signUnsubscribeToken } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "edge";
export const maxDuration = 60;

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export async function GET(req: NextRequest) {
  if (!cronAuthorized(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const db = await getDb();
  const now = new Date();
  const weekTag = istDateKey(now);
  const activeCutoff = new Date(now.getTime() - 14 * 86400000).toISOString();
  const weekStart = new Date(now.getTime() - 7 * 86400000).toISOString();
  const prevWeekStart = new Date(now.getTime() - 14 * 86400000).toISOString();
  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://shivanshdev.qzz.io").replace(/\/$/, "");

  const users = (await db.all(
    `SELECT id FROM users
     WHERE emails_opt_out = 0
       AND last_active_at IS NOT NULL AND last_active_at >= ?
       AND (last_weekly_sent_week IS NULL OR last_weekly_sent_week != ?)
     ORDER BY id`,
    activeCutoff, weekTag
  )) as Array<{ id: number }>;

  let sent = 0;
  let skipped = 0;
  const errors: string[] = [];

  const BATCH = 5;
  for (let i = 0; i < users.length; i += BATCH) {
    await Promise.all(users.slice(i, i + BATCH).map(async ({ id }) => {
      try {
        const [rows, prevRow, ctx] = await Promise.all([
          db.all(
            `SELECT se.started_at, se.duration_sec, s.name as subject_name
             FROM sessions se LEFT JOIN subjects s ON s.id = se.subject_id
             WHERE se.user_id = ? AND se.started_at >= ?`,
            id, weekStart
          ),
          db.get("SELECT COALESCE(SUM(duration_sec),0) as t FROM sessions WHERE user_id = ? AND started_at >= ? AND started_at < ?", id, prevWeekStart, weekStart),
          getUserEmailContext(db, id),
        ]);
        if (!ctx) { skipped++; return; }
        const sessRows = rows as any[];
        const weekSec = sessRows.reduce((a, r) => a + Number(r.duration_sec || 0), 0);
        const prevSec = Number((prevRow as any)?.t || 0);
        if ((weekSec === 0 && prevSec === 0 && ctx.streak === 0) || !mailConfigured()) {
          skipped++;
          return;
        }
        const claim = await db.run(
          "UPDATE users SET last_weekly_sent_week = ? WHERE id = ? AND (last_weekly_sent_week IS NULL OR last_weekly_sent_week != ?)",
          weekTag, id, weekTag
        );
        if (claim.changes !== 1) { skipped++; return; }

        const byDay = new Map<string, number>();
        const bySubject = new Map<string, number>();
        for (const r of sessRows) {
          const k = istDateKey(new Date(r.started_at));
          byDay.set(k, (byDay.get(k) || 0) + r.duration_sec / 60);
          const sk = r.subject_name || "Unassigned";
          bySubject.set(sk, (bySubject.get(sk) || 0) + r.duration_sec / 60);
        }
        let bestDay = "", bestDayMin = 0;
        for (const [k, m] of Array.from(byDay)) if (m > bestDayMin) { bestDayMin = m; bestDay = DAYS[new Date(k + "T12:00:00Z").getUTCDay()] || k; }
        let topSubject = "", topSubjectMin = 0;
        for (const [k, m] of Array.from(bySubject)) if (m > topSubjectMin) { topSubjectMin = m; topSubject = k; }

        const unsubUrl = `${baseUrl}/api/unsubscribe?token=${encodeURIComponent(await signUnsubscribeToken(id))}`;
        const r = renderTemplate("digest", {
          name: ctx.name, weekMin: Math.round(weekSec / 60), prevWeekMin: Math.round(prevSec / 60),
          sessions: sessRows.length, bestDay, bestDayMin: Math.round(bestDayMin),
          topSubject, topSubjectMin: Math.round(topSubjectMin), streak: ctx.streak, unsubscribeUrl: unsubUrl,
        });
        await sendRaw(ctx.email, r.subject, r.html, r.text, unsubUrl);
        sent++;
      } catch (e: any) {
        errors.push(`user ${id}: ${e?.message || "failed"}`);
      }
    }));
  }

  return NextResponse.json({ ok: true, users: users.length, sent, skipped, errors: errors.slice(0, 5) });
}
