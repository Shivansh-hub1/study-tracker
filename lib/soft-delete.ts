import { deleteUserCascade, type DB } from "./db";

export const SOFT_DELETE_DAYS = 45;

// Child tables keyed by user_id. Auth/reset/OTP rows are intentionally excluded so old sessions never resurrect.
const SIMPLE_USER_TABLES = [
  "settings",
  "goals",
  "timetables",
  "sprint_tasks",
  "dsa_progress",
  "web_progress",
  "freeze_days",
  "time_transfers",
  "xp_purchases",
  "push_subscriptions",
  "expenses",
  "recurring_expenses",
  "notification_reads",
  "dpdp_grievances",
  "dpdp_consent_logs",
] as const;

const AUTO_ID_TABLES = new Set([
  "subjects",
  "habits",
  "sessions",
  "planner_blocks",
  "goals",
  "timetables",
  "dsa_progress",
  "web_progress",
  "time_transfers",
  "xp_purchases",
  "expenses",
  "recurring_expenses",
  "dpdp_grievances",
  "dpdp_consent_logs",
  "app_notifications",
]);

export async function softDeleteUser(
  db: DB,
  userId: number,
  deletedBy: "self" | "admin",
  deletedByEmail: string
): Promise<{ deletedId: number; purgeAfter: string; email: string; name: string } | null> {
  const user = (await db.get("SELECT * FROM users WHERE id = ?", userId)) as Record<string, any> | undefined;
  if (!user) return null;

  const tables: Record<string, any[]> = {};
  const allTables = ["subjects", "habits", "sessions", "planner_blocks", "habit_logs", ...SIMPLE_USER_TABLES];
  for (const t of allTables) {
    try {
      tables[t] = await db.all(`SELECT * FROM ${t} WHERE user_id = ?`, userId);
    } catch {
      tables[t] = [];
    }
  }
  try {
    tables.app_notifications = await db.all("SELECT * FROM app_notifications WHERE target_user_id = ?", userId);
  } catch {
    tables.app_notifications = [];
  }

  const now = new Date();
  const deletedAt = now.toISOString();
  const purgeAfter = new Date(now.getTime() + SOFT_DELETE_DAYS * 86400_000).toISOString();
  const summary = {
    sessions: tables.sessions?.length || 0,
    subjects: tables.subjects?.length || 0,
    goals: tables.goals?.length || 0,
    expenses: tables.expenses?.length || 0,
    habits: tables.habits?.length || 0,
    timetables: tables.timetables?.length || 0,
  };

  const ins = await db.run(
    `INSERT INTO deleted_users (original_user_id, email, username, name, role, deleted_by, deleted_by_email, summary_json, snapshot_json, deleted_at, purge_after)
     VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    user.id,
    String(user.email || ""),
    user.username ? String(user.username) : null,
    String(user.name || ""),
    String(user.role || "user"),
    deletedBy,
    String(deletedByEmail || "").toLowerCase(),
    JSON.stringify(summary),
    JSON.stringify({ user, tables }),
    deletedAt,
    purgeAfter
  );

  await deleteUserCascade(db, userId);
  return { deletedId: ins.lastInsertRowid, purgeAfter, email: String(user.email || ""), name: String(user.name || "") };
}

async function tableCols(db: DB, table: string): Promise<Set<string>> {
  const rows = await db.all<{ name: string }>(`PRAGMA table_info(${table})`);
  return new Set(rows.map((r) => r.name));
}

async function insertDynamic(db: DB, table: string, cols: Set<string>, row: Record<string, any>, ignoreDup = true) {
  const keys = Object.keys(row).filter((k) => cols.has(k) && !(AUTO_ID_TABLES.has(table) && k === "id"));
  if (!keys.length) return 0;
  const verb = ignoreDup ? "INSERT OR IGNORE" : "INSERT";
  const sql = `${verb} INTO ${table} (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`;
  const res = await db.run(sql, ...keys.map((k) => row[k]));
  return res.lastInsertRowid;
}

export async function restoreDeletedUser(
  db: DB,
  deletedId: number
): Promise<
  | { ok: true; userId: number; email: string; name: string; usernameCleared: boolean; restoredRows: number }
  | { ok: false; status: number; error: string }
> {
  const rec = (await db.get("SELECT * FROM deleted_users WHERE id = ?", deletedId)) as any;
  if (!rec) return { ok: false, status: 404, error: "Deleted account record not found" };

  let snap: { user: Record<string, any>; tables: Record<string, any[]> };
  try {
    snap = JSON.parse(rec.snapshot_json);
  } catch {
    return { ok: false, status: 500, error: "Snapshot data is corrupted" };
  }
  const u = { ...(snap.user || {}) };
  const email = String(u.email || rec.email || "").toLowerCase().trim();
  if (!email) return { ok: false, status: 500, error: "Snapshot missing email" };

  const emailTaken = await db.get("SELECT id FROM users WHERE LOWER(email) = ?", email);
  if (emailTaken) {
    return { ok: false, status: 409, error: "An active account already uses this email address" };
  }

  let usernameCleared = false;
  if (u.username) {
    const unameTaken = await db.get("SELECT id FROM users WHERE LOWER(username) = ?", String(u.username).toLowerCase());
    if (unameTaken) {
      u.username = null;
      usernameCleared = true;
    }
  }
  if (u.phone) {
    const phoneTaken = await db.get("SELECT id FROM users WHERE phone = ?", u.phone);
    if (phoneTaken) {
      u.phone = null;
      u.phone_verified_at = null;
    }
  }

  const userCols = await tableCols(db, "users");
  const idTaken = await db.get("SELECT id FROM users WHERE id = ?", rec.original_user_id);
  const keys = Object.keys(u).filter((k) => userCols.has(k) && (!idTaken || k !== "id"));
  if (!keys.includes("email")) return { ok: false, status: 500, error: "Snapshot cannot be restored" };
  const ins = await db.run(
    `INSERT INTO users (${keys.join(", ")}) VALUES (${keys.map(() => "?").join(", ")})`,
    ...keys.map((k) => u[k])
  );
  const newUserId = idTaken ? ins.lastInsertRowid : Number(rec.original_user_id);

  let restoredRows = 0;
  const tables = snap.tables || {};

  // Restore parent tables first so child foreign IDs remap cleanly even if IDs shifted.
  const subjectMap = new Map<number, number>();
  const subjCols = await tableCols(db, "subjects");
  for (const r of tables.subjects || []) {
    const newId = await insertDynamic(db, "subjects", subjCols, { ...r, user_id: newUserId }, false);
    if (r.id != null && newId) subjectMap.set(Number(r.id), newId);
    restoredRows++;
  }

  const habitMap = new Map<number, number>();
  const habCols = await tableCols(db, "habits");
  for (const r of tables.habits || []) {
    const newId = await insertDynamic(db, "habits", habCols, { ...r, user_id: newUserId }, false);
    if (r.id != null && newId) habitMap.set(Number(r.id), newId);
    restoredRows++;
  }

  for (const t of ["sessions", "planner_blocks"] as const) {
    const cols = await tableCols(db, t);
    for (const r of tables[t] || []) {
      const mappedSubj = r.subject_id != null ? (subjectMap.get(Number(r.subject_id)) ?? null) : null;
      await insertDynamic(db, t, cols, { ...r, user_id: newUserId, subject_id: mappedSubj });
      restoredRows++;
    }
  }

  const hlCols = await tableCols(db, "habit_logs");
  for (const r of tables.habit_logs || []) {
    const mappedHabit = habitMap.get(Number(r.habit_id));
    if (!mappedHabit) continue;
    await insertDynamic(db, "habit_logs", hlCols, { ...r, user_id: newUserId, habit_id: mappedHabit });
    restoredRows++;
  }

  for (const t of SIMPLE_USER_TABLES) {
    const rows = tables[t] || [];
    if (!rows.length) continue;
    const cols = await tableCols(db, t);
    for (const r of rows) {
      await insertDynamic(db, t, cols, { ...r, user_id: newUserId });
      restoredRows++;
    }
  }

  const notifRows = tables.app_notifications || [];
  if (notifRows.length) {
    const cols = await tableCols(db, "app_notifications");
    for (const r of notifRows) {
      await insertDynamic(db, "app_notifications", cols, { ...r, target_user_id: newUserId });
      restoredRows++;
    }
  }

  await db.run("DELETE FROM deleted_users WHERE id = ?", deletedId);
  return { ok: true, userId: newUserId, email, name: String(u.name || rec.name || ""), usernameCleared, restoredRows };
}

export async function purgeExpiredDeletedUsers(db: DB): Promise<number> {
  const res = await db.run("DELETE FROM deleted_users WHERE purge_after <= ?", new Date().toISOString());
  return res.changes;
}
