import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser, bustAuthUser } from "@/lib/auth";
import { logAudit } from "@/lib/audit";
import { bustUser } from "@/lib/api-cache";
import { limit, tooMany } from "@/lib/rate-limit";
import {
  DPDP_NOTICE_VERSION,
  DPDP_PURPOSES,
  GRIEVANCE_OFFICER,
  makeGrievanceRef,
  sanitizeGrievanceInput,
  sanitizeNomineeInput,
} from "@/lib/dpdp";

export const dynamic = "force-dynamic";
export const runtime = "edge";

async function logConsent(db: any, userId: number, action: string, scope: string, detail: string) {
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    userId,
    action,
    scope,
    detail.slice(0, 240),
    new Date().toISOString()
  ).catch(() => {});
  await logAudit(db, { category: "dpdp", action: `dpdp.${scope}.${action}`, actorUserId: userId, detail });
}

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const [u, pushRow, sessCnt, subjCnt, expCnt, recCnt, grievances, consentLogs] = await Promise.all([
    db.get<any>(
      "SELECT id, name, email, username, emails_opt_out, public_profile, consent_version, consent_given_at, nominee_name, nominee_email FROM users WHERE id = ?",
      user.id
    ),
    db.get<any>("SELECT COUNT(*) as c FROM push_subscriptions WHERE user_id = ?", user.id),
    db.get<any>("SELECT COUNT(*) as c FROM sessions WHERE user_id = ?", user.id),
    db.get<any>("SELECT COUNT(*) as c FROM subjects WHERE user_id = ?", user.id),
    db.get<any>("SELECT COUNT(*) as c FROM expenses WHERE user_id = ?", user.id),
    db.get<any>("SELECT COUNT(*) as c FROM recurring_expenses WHERE user_id = ?", user.id),
    db.all<any>(
      "SELECT id, reference_code, category, subject, details, status, resolution_note, created_at, updated_at FROM dpdp_grievances WHERE user_id = ? ORDER BY id DESC LIMIT 20",
      user.id
    ),
    db.all<any>(
      "SELECT id, action, scope, detail, created_at FROM dpdp_consent_logs WHERE user_id = ? ORDER BY id DESC LIMIT 25",
      user.id
    ),
  ]);

  return NextResponse.json({
    dpdpVersion: DPDP_NOTICE_VERSION,
    grievanceOfficer: GRIEVANCE_OFFICER,
    purposes: DPDP_PURPOSES,
    consent: {
      consent_version: u?.consent_version || DPDP_NOTICE_VERSION,
      consent_given_at: u?.consent_given_at || null,
      emails_opt_out: !!u?.emails_opt_out,
      public_profile: u?.public_profile !== 0,
      has_username: !!(u?.username && String(u.username).trim()),
      push_subscriptions: Number(pushRow?.c || 0),
    },
    nominee: {
      nominee_name: u?.nominee_name || "",
      nominee_email: u?.nominee_email || "",
    },
    dataSummary: {
      sessions: Number(sessCnt?.c || 0),
      subjects: Number(subjCnt?.c || 0),
      expenses: Number(expCnt?.c || 0),
      recurring_expenses: Number(recCnt?.c || 0),
    },
    grievances,
    consentLogs,
  });
}

export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const db = await getDb();
  let changed = false;

  if (typeof b.emails_opt_out === "boolean") {
    await db.run("UPDATE users SET emails_opt_out = ? WHERE id = ?", b.emails_opt_out ? 1 : 0, user.id);
    await logConsent(db, user.id, b.emails_opt_out ? "withdrawn" : "granted", "study_emails", b.emails_opt_out ? "User opted out of automated/manual emails" : "User opted into study reminder emails");
    changed = true;
  }

  if (typeof b.public_profile === "boolean") {
    await db.run("UPDATE users SET public_profile = ? WHERE id = ?", b.public_profile ? 1 : 0, user.id);
    await logConsent(db, user.id, b.public_profile ? "granted" : "withdrawn", "public_profile", b.public_profile ? "Public /u/handle visibility enabled" : "Public /u/handle hidden");
    changed = true;
  }

  if (b.withdraw_push === true) {
    const info = await db.run("DELETE FROM push_subscriptions WHERE user_id = ?", user.id);
    await logConsent(db, user.id, "withdrawn", "web_push", `Deleted ${info.changes} push subscription(s)`);
    changed = true;
  }

  if (b.reaffirm_consent === true) {
    const now = new Date().toISOString();
    await db.run("UPDATE users SET consent_version = ?, consent_given_at = ? WHERE id = ?", DPDP_NOTICE_VERSION, now, user.id);
    await logConsent(db, user.id, "granted", "privacy_notice", `Accepted notice v${DPDP_NOTICE_VERSION}`);
    changed = true;
  }

  if (b.nominee_name !== undefined || b.nominee_email !== undefined) {
    const { data, error } = sanitizeNomineeInput(b);
    if (error || !data) return NextResponse.json({ error: error || "Invalid nominee" }, { status: 400 });
    await db.run("UPDATE users SET nominee_name = ?, nominee_email = ? WHERE id = ?", data.nominee_name, data.nominee_email, user.id);
    await logConsent(
      db,
      user.id,
      data.nominee_name ? "updated" : "cleared",
      "nominee",
      data.nominee_name ? `Nominee set: ${data.nominee_name}` : "Nominee removed"
    );
    changed = true;
  }

  if (!changed) return NextResponse.json({ error: "No valid DPDP update fields supplied" }, { status: 400 });
  bustUser(user.id);
  bustAuthUser(user.id);
  return NextResponse.json({ ok: true });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!(await limit(`grievance:${user.id}`, 10, 3600))) return tooMany(3600);

  const b = await req.json().catch(() => ({}));
  const { data, error } = sanitizeGrievanceInput(b);
  if (error || !data) return NextResponse.json({ error: error || "Invalid grievance" }, { status: 400 });

  const db = await getDb();
  const now = new Date().toISOString();
  const ins = await db.run(
    "INSERT INTO dpdp_grievances (user_id, reference_code, category, subject, details, status, resolution_note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?)",
    user.id,
    "FF-GRV-PENDING",
    data.category,
    data.subject,
    data.details,
    "open",
    "",
    now,
    now
  );
  const ref = makeGrievanceRef(ins.lastInsertRowid);
  await db.run("UPDATE dpdp_grievances SET reference_code = ? WHERE id = ?", ref, ins.lastInsertRowid);
  await logConsent(db, user.id, "submitted", `grievance:${data.category}`, `${ref}: ${data.subject}`);
  const grievance = await db.get("SELECT * FROM dpdp_grievances WHERE id = ?", ins.lastInsertRowid);
  return NextResponse.json({ grievance }, { status: 201 });
}
