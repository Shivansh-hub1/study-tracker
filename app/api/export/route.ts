import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { limit, tooMany } from "@/lib/rate-limit";
import { DPDP_NOTICE_VERSION, DPDP_PURPOSES, GRIEVANCE_OFFICER } from "@/lib/dpdp";

export const dynamic = "force-dynamic";
export const runtime = "edge";

function csvEsc(v: any) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`export:${user.id}`, 15, 3600))) return tooMany(3600);
  const format = new URL(req.url).searchParams.get("format") || "json";
  const db = await getDb();

  // Log data portability access for DPDP auditability (always free; never locked behind XP Shop)
  const now = new Date().toISOString();
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    user.id,
    "exported",
    "data_portability",
    `Format=${format}`,
    now
  ).catch(() => {});
  await logAudit(db, { category: "account", action: "account.export", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req), detail: `format=${format}` });

  const sessions = (await db.all(
    `SELECT se.id, s.name as subject, se.topic as topic, se.type, se.started_at, se.ended_at, se.duration_sec, se.notes
     FROM sessions se LEFT JOIN subjects s ON s.id = se.subject_id WHERE se.user_id = ? ORDER BY se.started_at DESC`,
    user.id
  )) as any[];

  if (format === "csv") {
    const header = "id,subject,topic,type,started_at,ended_at,duration_minutes,notes\n";
    const body = sessions
      .map((r) => [r.id, r.subject || "Unassigned", r.topic || "", r.type, r.started_at, r.ended_at, Math.round(r.duration_sec / 60), r.notes].map(csvEsc).join(","))
      .join("\n");
    return new NextResponse(header + body, {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="focusflow-sessions.csv"`,
      },
    });
  }

  const [profile, settings, subjects, goals, expenses, recurringExpenses, habits, grievances, consentLogs, timetablesRaw] = await Promise.all([
    db.get("SELECT id, name, email, username, role, emails_opt_out, public_profile, consent_version, consent_given_at, nominee_name, nominee_email, last_active_at, created_at FROM users WHERE id = ?", user.id),
    db.get("SELECT * FROM settings WHERE user_id = ?", user.id),
    db.all("SELECT id, name, color, icon, target_minutes, created_at FROM subjects WHERE user_id = ?", user.id),
    db.all("SELECT id, title, kind, target, created_at FROM goals WHERE user_id = ?", user.id),
    db.all("SELECT id, type, title, amount, category, source, to_source, spent_at, notes, created_at FROM expenses WHERE user_id = ? ORDER BY spent_at DESC", user.id),
    db.all("SELECT id, title, amount, category, source, cadence, due_day, notes, last_logged_at, created_at FROM recurring_expenses WHERE user_id = ?", user.id),
    db.all("SELECT id, name, color, created_at FROM habits WHERE user_id = ?", user.id),
    db.all("SELECT id, reference_code, category, subject, details, status, resolution_note, created_at, updated_at FROM dpdp_grievances WHERE user_id = ? ORDER BY id DESC", user.id),
    db.all("SELECT id, action, scope, detail, created_at FROM dpdp_consent_logs WHERE user_id = ? ORDER BY id DESC LIMIT 50", user.id),
    db.all("SELECT id, name, config, slots, created_at FROM timetables WHERE user_id = ?", user.id),
  ]);

  const payload = {
    exported_at: now,
    dpdp_notice_version: DPDP_NOTICE_VERSION,
    grievance_officer: GRIEVANCE_OFFICER,
    processing_purposes: DPDP_PURPOSES,
    user: profile || { name: user.name, email: user.email },
    settings,
    subjects,
    sessions,
    goals,
    expenses,
    recurring_expenses: recurringExpenses,
    habits,
    timetables: (timetablesRaw as any[]).map((t) => {
      const safe = (s: string, fb: any) => { try { return JSON.parse(s); } catch { return fb; } };
      return { ...t, config: safe(t.config, {}), slots: safe(t.slots, []) };
    }),
    grievances,
    consent_logs: consentLogs,
  };
  return new NextResponse(JSON.stringify(payload, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="focusflow-dpdp-export.json"`,
    },
  });
}
