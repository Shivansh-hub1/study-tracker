import bcrypt from "bcryptjs";
import { DSA_TOPICS } from "./dsa";
import { WEBDEV_TOPICS } from "./webdev";

/*
 * Unified async data layer.
 * - Local dev (default): better-sqlite3 file at data/study.db
 * - Production (Vercel): Turso via @libsql/client when TURSO_DATABASE_URL is set
 * Same SQL, same interface (run/get/all) for both.
 */

export interface RunResult {
  lastInsertRowid: number;
  changes: number;
}
export interface DB {
  run(sql: string, ...args: any[]): Promise<RunResult>;
  get<T = any>(sql: string, ...args: any[]): Promise<T | undefined>;
  all<T = any>(sql: string, ...args: any[]): Promise<T[]>;
}

// Admin account comes strictly from env — never hardcode credentials in source.
// shortcut: owner is created once at first init; rotate via Admin Panel or SQL if needed.
function ownerCreds() {
  const email = process.env.OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.OWNER_PASSWORD || "";
  return email && password.length >= 8 ? { email, password } : null;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    pfp TEXT,
    emails_opt_out INTEGER NOT NULL DEFAULT 0,
    last_weekly_sent_week TEXT,
    username TEXT,
    consent_version TEXT NOT NULL DEFAULT '2025.1',
    consent_given_at TEXT,
    public_profile INTEGER NOT NULL DEFAULT 1,
    nominee_name TEXT NOT NULL DEFAULT '',
    nominee_email TEXT NOT NULL DEFAULT '',
    totp_secret TEXT,
    totp_enabled INTEGER NOT NULL DEFAULT 0,
    totp_backup_hashes TEXT NOT NULL DEFAULT '[]',
    totp_last_step INTEGER NOT NULL DEFAULT -1,
    phone TEXT,
    phone_verified_at TEXT,
    token_version INTEGER NOT NULL DEFAULT 0,
    last_active_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#6366f1',
    icon TEXT NOT NULL DEFAULT '',
    target_minutes INTEGER NOT NULL DEFAULT 300,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    subject_id INTEGER,
    type TEXT NOT NULL DEFAULT 'manual',
    started_at TEXT NOT NULL,
    ended_at TEXT NOT NULL,
    duration_sec INTEGER NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    topic TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS goals (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    target INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS timetables (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    config TEXT NOT NULL DEFAULT '{}',
    slots TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS settings (
    user_id INTEGER PRIMARY KEY,
    pomo_work INTEGER NOT NULL DEFAULT 25,
    pomo_short INTEGER NOT NULL DEFAULT 5,
    pomo_long INTEGER NOT NULL DEFAULT 15,
    pomo_rounds INTEGER NOT NULL DEFAULT 4,
    auto_next INTEGER NOT NULL DEFAULT 1,
    week_start INTEGER NOT NULL DEFAULT 1,
    freeze_stock INTEGER NOT NULL DEFAULT 1,
    freeze_week TEXT NOT NULL DEFAULT '',
    sprint_active_day INTEGER NOT NULL DEFAULT 1,
    sprint_mode TEXT NOT NULL DEFAULT 'standard',
    daily_target_min INTEGER NOT NULL DEFAULT 120,
    daily_email_time TEXT NOT NULL DEFAULT '19:00',
    last_daily_email_day TEXT NOT NULL DEFAULT '',
    monthly_budget REAL NOT NULL DEFAULT 5000,
    currency TEXT NOT NULL DEFAULT '₹'
  )`,
  `CREATE TABLE IF NOT EXISTS sprint_tasks (
    user_id INTEGER NOT NULL,
    task_id TEXT NOT NULL,
    completed_at TEXT,
    PRIMARY KEY (user_id, task_id)
  )`,
  `CREATE TABLE IF NOT EXISTS dsa_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    topic_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo',
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, topic_key)
  )`,
  `CREATE TABLE IF NOT EXISTS web_progress (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    topic_key TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'todo',
    lecture_idx INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    UNIQUE(user_id, topic_key)
  )`,
  `CREATE TABLE IF NOT EXISTS freeze_days (
    user_id INTEGER NOT NULL,
    day TEXT NOT NULL,
    UNIQUE(user_id, day)
  )`,
    `CREATE TABLE IF NOT EXISTS planner_blocks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    day INTEGER NOT NULL DEFAULT 0,
    subject_id INTEGER,
    title TEXT NOT NULL DEFAULT '',
    minutes INTEGER NOT NULL DEFAULT 60,
    done_week TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
      `CREATE TABLE IF NOT EXISTS habits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    color TEXT NOT NULL DEFAULT '#10b981',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS habit_logs (
    user_id INTEGER NOT NULL,
    habit_id INTEGER NOT NULL,
    day TEXT NOT NULL,
    UNIQUE(user_id, habit_id, day)
  )`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id, started_at)`,
  `CREATE INDEX IF NOT EXISTS idx_sessions_subject ON sessions(subject_id)`,
  `CREATE INDEX IF NOT EXISTS idx_subjects_user ON subjects(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_goals_user ON goals(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_timetables_user ON timetables(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_dsa_user ON dsa_progress(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_web_user ON web_progress(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_freeze_user_day ON freeze_days(user_id, day)`,
  `CREATE INDEX IF NOT EXISTS idx_planner_user ON planner_blocks(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_habits_user ON habits(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_habit_logs_user_day ON habit_logs(user_id, habit_id, day)`,
      `CREATE TABLE IF NOT EXISTS xp_purchases (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    item TEXT NOT NULL,
    cost INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_xp_purchases_user ON xp_purchases(user_id)`,
  `CREATE TABLE IF NOT EXISTS _meta (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS time_transfers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    from_day TEXT NOT NULL,
    to_day TEXT NOT NULL,
    minutes INTEGER NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    email TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)`,
  `CREATE TABLE IF NOT EXISTS push_subscriptions (
    endpoint TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    p256dh TEXT NOT NULL,
    auth TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id)`,
  `CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    type TEXT NOT NULL DEFAULT 'expense',
    title TEXT NOT NULL,
    amount REAL NOT NULL,
    category TEXT NOT NULL DEFAULT 'Other',
    source TEXT NOT NULL DEFAULT 'UPI',
    to_source TEXT NOT NULL DEFAULT '',
    spent_at TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, spent_at)`,
  `CREATE TABLE IF NOT EXISTS recurring_expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    amount REAL NOT NULL,
    category TEXT NOT NULL DEFAULT 'Other',
    source TEXT NOT NULL DEFAULT 'UPI',
    cadence TEXT NOT NULL DEFAULT 'monthly',
    due_day INTEGER NOT NULL DEFAULT 1,
    notes TEXT NOT NULL DEFAULT '',
    last_logged_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_recurring_expenses_user ON recurring_expenses(user_id)`,
  `CREATE TABLE IF NOT EXISTS app_notifications (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'announcement',
    target_user_id INTEGER,
    created_by INTEGER,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_app_notifications_created ON app_notifications(created_at)`,
  `CREATE TABLE IF NOT EXISTS notification_reads (
    user_id INTEGER NOT NULL,
    notification_id INTEGER NOT NULL,
    read_at TEXT NOT NULL,
    PRIMARY KEY (user_id, notification_id)
  )`,
  `CREATE TABLE IF NOT EXISTS dpdp_grievances (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    reference_code TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',
    subject TEXT NOT NULL,
    details TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    resolution_note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dpdp_grievances_user ON dpdp_grievances(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS dpdp_consent_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    action TEXT NOT NULL,
    scope TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_dpdp_consent_logs_user ON dpdp_consent_logs(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS auth_sessions (
    id TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL,
    expires_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)`,
  `CREATE TABLE IF NOT EXISTS error_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'error',
    route TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    stack TEXT NOT NULL DEFAULT '',
    user_id INTEGER,
    count INTEGER NOT NULL DEFAULT 1,
    last_seen_at TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at)`,
  `CREATE TABLE IF NOT EXISTS admin_otps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    channel TEXT NOT NULL,
    target TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TEXT NOT NULL,
    used_at TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_admin_otps_user ON admin_otps(user_id, created_at)`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    category TEXT NOT NULL,
    action TEXT NOT NULL,
    actor_user_id INTEGER,
    actor_email TEXT,
    target_user_id INTEGER,
    target_email TEXT,
    status TEXT NOT NULL DEFAULT 'ok',
    ip TEXT NOT NULL DEFAULT '',
    user_agent TEXT NOT NULL DEFAULT '',
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_audit_logs_cat ON audit_logs(category, id)`,
  `CREATE TABLE IF NOT EXISTS deleted_users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    original_user_id INTEGER NOT NULL,
    email TEXT NOT NULL,
    username TEXT,
    name TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    deleted_by TEXT NOT NULL DEFAULT 'self',
    deleted_by_email TEXT NOT NULL DEFAULT '',
    summary_json TEXT NOT NULL DEFAULT '{}',
    snapshot_json TEXT NOT NULL,
    deleted_at TEXT NOT NULL,
    purge_after TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS idx_deleted_users_purge ON deleted_users(purge_after)`,
];

const globalForDb = globalThis as typeof globalThis & { __ffDbReady?: Promise<DB> | null };

// Warm-instance caches: seeding is idempotent, so skip the re-check queries.
const seededSettings = new Set<number>();
const seededDsa = new Set<string>();
const seededWeb = new Set<string>();

export function getDb(): Promise<DB> {
  if (!globalForDb.__ffDbReady) {
    globalForDb.__ffDbReady = init().catch((err) => {
      globalForDb.__ffDbReady = null;
      throw err;
    });
  }
  return globalForDb.__ffDbReady;
}

const MIGRATIONS = [
  "ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'",
  "ALTER TABLE users ADD COLUMN last_active_at TEXT",
  "ALTER TABLE sessions ADD COLUMN topic TEXT NOT NULL DEFAULT ''",
  "ALTER TABLE dsa_progress ADD COLUMN lecture_idx INTEGER NOT NULL DEFAULT 0",
  "ALTER TABLE dsa_progress ADD COLUMN revised_at TEXT",
  "ALTER TABLE web_progress ADD COLUMN revised_at TEXT",
  "ALTER TABLE settings ADD COLUMN freeze_stock INTEGER NOT NULL DEFAULT 1",
  "ALTER TABLE settings ADD COLUMN freeze_week TEXT NOT NULL DEFAULT ''",
];

function isBenignSchemaError(err: unknown): boolean {
  const msg = String((err as any)?.message || err || "").toLowerCase();
  return msg.includes("duplicate column") || msg.includes("already exists");
}

async function execAlter(db: DB, sql: string) {
  try {
    await db.run(sql);
  } catch (err) {
    if (!isBenignSchemaError(err)) throw err;
  }
}

async function runMigrations(db: DB, v: number) {
  if (v >= 19) return;
  if (v < 1) {
    for (const sql of MIGRATIONS) await execAlter(db, sql);
  }
  if (v < 2) {
    await execAlter(db, "ALTER TABLE users ADD COLUMN pfp TEXT");
  }
  if (v < 3) {
    await db.run(`CREATE TABLE IF NOT EXISTS time_transfers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      from_day TEXT NOT NULL,
      to_day TEXT NOT NULL,
      minutes INTEGER NOT NULL,
      created_at TEXT NOT NULL
    )`);
  }
  if (v < 4) {
    try { await db.run("ALTER TABLE users ADD COLUMN emails_opt_out INTEGER NOT NULL DEFAULT 0"); } catch {}
  }
  if (v < 5) {
    await db.run(`CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_password_resets_user ON password_resets(user_id)");
    await db.run(`CREATE TABLE IF NOT EXISTS push_subscriptions (
      endpoint TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      p256dh TEXT NOT NULL,
      auth TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user ON push_subscriptions(user_id)");
  }
  if (v < 6) {
    // shortcut: no index on username — table is small, LOWER() scan is fine; add index if users > 10k
    try { await db.run("ALTER TABLE users ADD COLUMN username TEXT"); } catch {}
  }
  if (v < 7) {
    await db.run(`CREATE TABLE IF NOT EXISTS sprint_tasks (
      user_id INTEGER NOT NULL,
      task_id TEXT NOT NULL,
      completed_at TEXT,
      PRIMARY KEY (user_id, task_id)
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_sprint_user ON sprint_tasks(user_id)");
    try { await db.run("ALTER TABLE settings ADD COLUMN sprint_active_day INTEGER NOT NULL DEFAULT 1"); } catch {}
    try { await db.run("ALTER TABLE settings ADD COLUMN sprint_mode TEXT NOT NULL DEFAULT 'standard'"); } catch {}
    try { await db.run("ALTER TABLE settings ADD COLUMN daily_target_min INTEGER NOT NULL DEFAULT 120"); } catch {}
  }
  if (v < 8) {
    try { await db.run("ALTER TABLE settings ADD COLUMN daily_email_time TEXT NOT NULL DEFAULT '19:00'"); } catch {}
    try { await db.run("ALTER TABLE settings ADD COLUMN last_daily_email_day TEXT NOT NULL DEFAULT ''"); } catch {}
  }
  if (v < 9) {
    try {
      await db.run(`CREATE TABLE IF NOT EXISTS expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        type TEXT NOT NULL DEFAULT 'expense',
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        category TEXT NOT NULL DEFAULT 'Other',
        source TEXT NOT NULL DEFAULT 'UPI',
        spent_at TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`);
      await db.run(`CREATE INDEX IF NOT EXISTS idx_expenses_user_date ON expenses(user_id, spent_at)`);
    } catch {}
  }
  if (v < 11) {
    try { await db.run("ALTER TABLE expenses ADD COLUMN type TEXT NOT NULL DEFAULT 'expense'"); } catch {}
    try { await db.run("ALTER TABLE expenses ADD COLUMN source TEXT NOT NULL DEFAULT 'UPI'"); } catch {}
  }
  if (v < 12) {
    try { await db.run("ALTER TABLE expenses ADD COLUMN to_source TEXT NOT NULL DEFAULT ''"); } catch {}
    try { await db.run("ALTER TABLE settings ADD COLUMN monthly_budget REAL NOT NULL DEFAULT 5000"); } catch {}
    try { await db.run("ALTER TABLE settings ADD COLUMN currency TEXT NOT NULL DEFAULT '₹'"); } catch {}
    try {
      await db.run(`CREATE TABLE IF NOT EXISTS recurring_expenses (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        amount REAL NOT NULL,
        category TEXT NOT NULL DEFAULT 'Other',
        source TEXT NOT NULL DEFAULT 'UPI',
        cadence TEXT NOT NULL DEFAULT 'monthly',
        due_day INTEGER NOT NULL DEFAULT 1,
        notes TEXT NOT NULL DEFAULT '',
        last_logged_at TEXT,
        created_at TEXT NOT NULL
      )`);
      await db.run("CREATE INDEX IF NOT EXISTS idx_recurring_expenses_user ON recurring_expenses(user_id)");
      await db.run(`CREATE TABLE IF NOT EXISTS app_notifications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        body TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'announcement',
        target_user_id INTEGER,
        created_by INTEGER,
        created_at TEXT NOT NULL
      )`);
      await db.run("CREATE INDEX IF NOT EXISTS idx_app_notifications_created ON app_notifications(created_at)");
      await db.run(`CREATE TABLE IF NOT EXISTS notification_reads (
        user_id INTEGER NOT NULL,
        notification_id INTEGER NOT NULL,
        read_at TEXT NOT NULL,
        PRIMARY KEY (user_id, notification_id)
      )`);
    } catch {}
  }
  if (v < 13) {
    try { await db.run("ALTER TABLE users ADD COLUMN consent_version TEXT NOT NULL DEFAULT '2025.1'"); } catch {}
    try { await db.run("ALTER TABLE users ADD COLUMN consent_given_at TEXT"); } catch {}
    try { await db.run("ALTER TABLE users ADD COLUMN public_profile INTEGER NOT NULL DEFAULT 1"); } catch {}
    try { await db.run("ALTER TABLE users ADD COLUMN nominee_name TEXT NOT NULL DEFAULT ''"); } catch {}
    try { await db.run("ALTER TABLE users ADD COLUMN nominee_email TEXT NOT NULL DEFAULT ''"); } catch {}
    try {
      await db.run(`CREATE TABLE IF NOT EXISTS dpdp_grievances (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        reference_code TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT 'general',
        subject TEXT NOT NULL,
        details TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'open',
        resolution_note TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )`);
      await db.run("CREATE INDEX IF NOT EXISTS idx_dpdp_grievances_user ON dpdp_grievances(user_id, created_at)");
      await db.run(`CREATE TABLE IF NOT EXISTS dpdp_consent_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        action TEXT NOT NULL,
        scope TEXT NOT NULL,
        detail TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL
      )`);
      await db.run("CREATE INDEX IF NOT EXISTS idx_dpdp_consent_logs_user ON dpdp_consent_logs(user_id, created_at)");
    } catch {}
  }
  if (v < 14) {
    await execAlter(db, "ALTER TABLE subjects ADD COLUMN icon TEXT NOT NULL DEFAULT ''");
  }
  if (v < 15) {
    await execAlter(db, "ALTER TABLE users ADD COLUMN token_version INTEGER NOT NULL DEFAULT 0");
    await execAlter(db, "ALTER TABLE users ADD COLUMN last_weekly_sent_week TEXT");
    await db.run(`CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT NOT NULL
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id)");
    try {
      await db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_time_transfers_unique ON time_transfers(user_id, from_day)");
    } catch (err) {
      console.warn("[db] Could not create unique time_transfers index:", err);
    }
    try {
      await db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_unique ON users(LOWER(username)) WHERE username IS NOT NULL AND username != ''");
    } catch (err) {
      console.warn("[db] Could not create unique username index:", err);
    }
  }
  if (v < 16) {
    await execAlter(db, "ALTER TABLE users ADD COLUMN totp_secret TEXT");
    await execAlter(db, "ALTER TABLE users ADD COLUMN totp_enabled INTEGER NOT NULL DEFAULT 0");
    await execAlter(db, "ALTER TABLE users ADD COLUMN totp_backup_hashes TEXT NOT NULL DEFAULT '[]'");
    await execAlter(db, "ALTER TABLE users ADD COLUMN totp_last_step INTEGER NOT NULL DEFAULT -1");
    await db.run(`CREATE TABLE IF NOT EXISTS error_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      level TEXT NOT NULL DEFAULT 'error',
      route TEXT NOT NULL DEFAULT '',
      message TEXT NOT NULL,
      stack TEXT NOT NULL DEFAULT '',
      user_id INTEGER,
      count INTEGER NOT NULL DEFAULT 1,
      last_seen_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    )`);
    await execAlter(db, "ALTER TABLE sessions ADD COLUMN topic TEXT NOT NULL DEFAULT ''");
    await db.run("CREATE INDEX IF NOT EXISTS idx_error_logs_created ON error_logs(created_at)");
    await db.run("CREATE INDEX IF NOT EXISTS idx_auth_sessions_expires ON auth_sessions(expires_at)");
    await db.run("CREATE INDEX IF NOT EXISTS idx_sessions_user_topic ON sessions(user_id, topic)");
    await db.run("CREATE INDEX IF NOT EXISTS idx_app_notifications_target ON app_notifications(target_user_id, id)");
    await db.run("CREATE INDEX IF NOT EXISTS idx_users_last_active ON users(last_active_at)");
    await db.run("CREATE INDEX IF NOT EXISTS idx_dpdp_grievances_status ON dpdp_grievances(status, id)");
  }
  if (v < 18) {
    // Jump to v18 so DBs that already touched reverted v17 also get admin_otps idempotently.
    await execAlter(db, "ALTER TABLE users ADD COLUMN phone TEXT");
    await execAlter(db, "ALTER TABLE users ADD COLUMN phone_verified_at TEXT");
    try {
      await db.run("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone_unique ON users(phone) WHERE phone IS NOT NULL AND phone != ''");
    } catch (err) {
      console.warn("[db] Could not create unique phone index:", err);
    }
    await db.run(`CREATE TABLE IF NOT EXISTS admin_otps (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      channel TEXT NOT NULL,
      target TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_admin_otps_user ON admin_otps(user_id, created_at)");
  }
  if (v < 19) {
    await db.run(`CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      action TEXT NOT NULL,
      actor_user_id INTEGER,
      actor_email TEXT,
      target_user_id INTEGER,
      target_email TEXT,
      status TEXT NOT NULL DEFAULT 'ok',
      ip TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      detail TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at)");
    await db.run("CREATE INDEX IF NOT EXISTS idx_audit_logs_cat ON audit_logs(category, id)");
    await db.run(`CREATE TABLE IF NOT EXISTS deleted_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      original_user_id INTEGER NOT NULL,
      email TEXT NOT NULL,
      username TEXT,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user',
      deleted_by TEXT NOT NULL DEFAULT 'self',
      deleted_by_email TEXT NOT NULL DEFAULT '',
      summary_json TEXT NOT NULL DEFAULT '{}',
      snapshot_json TEXT NOT NULL,
      deleted_at TEXT NOT NULL,
      purge_after TEXT NOT NULL
    )`);
    await db.run("CREATE INDEX IF NOT EXISTS idx_deleted_users_purge ON deleted_users(purge_after)");
  }
  await db.run("INSERT OR REPLACE INTO _meta (key, value) VALUES ('schema_v', '19')");
}

async function migrateIfNeeded(db: DB) {
  const m = await db.get<{ value: string }>("SELECT value FROM _meta WHERE key = 'schema_v'");
  await runMigrations(db, parseInt(m?.value || "0", 10));
}

async function init(): Promise<DB> {
  if (process.env.TURSO_DATABASE_URL) return initTurso();
  const db = await initLocal();
  await migrateIfNeeded(db);
  await ensureOwner(db);
  return db;
}

/** Read one cell from a libsql batch result set (rows may be objects or arrays). */
function cell(rs: any, name: string): any {
  const r = rs?.rows?.[0];
  if (r == null) return undefined;
  if (Array.isArray(r)) {
    const i = (rs.columns || []).indexOf(name);
    return i >= 0 ? r[i] : undefined;
  }
  return r[name];
}

function wrapTurso(client: any): DB {
  const toObj = (rs: any, r: any) => {
    const o: any = {};
    for (const c of rs.columns ?? Object.keys(r)) o[c] = r[c];
    return o;
  };
  return {
    async run(sql, ...args) {
      const rs = await client.execute({ sql, args });
      return { lastInsertRowid: Number(rs.lastInsertRowid ?? 0), changes: rs.rowsAffected };
    },
    async get(sql, ...args) {
      const rs = await client.execute({ sql, args });
      return rs.rows.length === 0 ? undefined : toObj(rs, rs.rows[0]);
    },
    async all(sql, ...args) {
      const rs = await client.execute({ sql, args });
      return rs.rows.map((r: any) => toObj(rs, r));
    },
  };
}

async function initTurso(): Promise<DB> {
  const { createClient } = await import("@libsql/client/web");
  const client = createClient({
    url: process.env.TURSO_DATABASE_URL!,
    authToken: process.env.TURSO_AUTH_TOKEN,
    // Edge HTTP/2 connection reuse + bounded concurrency pool for Turso.
    concurrency: 20,
    // Prevent Next.js 14 from caching Turso POST /v2/pipeline SQL responses in fetch-cache.
    fetch: (input: RequestInfo | URL, init?: RequestInit) =>
      globalThis.fetch(input, { ...init, cache: "no-store" }),
  });
  await client.batch(SCHEMA.map((sql) => ({ sql, args: [] })), "write");
  const db = wrapTurso(client);
  let snap: { v: string | null; owner: boolean } | null = null;
  try {
    const rs = await client.batch([
      { sql: "SELECT value FROM _meta WHERE key = 'schema_v'", args: [] },
      { sql: "SELECT id FROM users WHERE role = 'admin' LIMIT 1", args: [] },
    ], "read");
    snap = {
      v: (cell(rs[0], "value") as string) ?? null,
      owner: (rs[1]?.rows?.length ?? 0) > 0,
    };
  } catch {
    snap = null;
  }
  if (!snap) {
    const m = await db.get<{ value: string }>("SELECT value FROM _meta WHERE key = 'schema_v'");
    const o = await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
    snap = { v: m?.value ?? null, owner: !!o };
  }
  await runMigrations(db, parseInt(snap.v || "0", 10));
  if (!snap.owner) await createOwner(db);
  return db;
}

async function initLocal(): Promise<DB> {
  const fs = (await import("fs")).default;
  const path = (await import("path")).default;
  const DATA_DIR = path.join(process.cwd(), "data");
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const dbPath = path.join(DATA_DIR, "study.db");

  try {
    const Database = (await import("better-sqlite3")).default;
    const raw = new Database(dbPath);
    raw.pragma("journal_mode = WAL");
    raw.pragma("busy_timeout = 5000");
    raw.pragma("synchronous = NORMAL");
    raw.pragma("cache_size = -64000");
    raw.pragma("temp_store = MEMORY");
    raw.pragma("mmap_size = 268435456");
    for (const s of SCHEMA) raw.exec(s);
    return {
      async run(sql, ...args) {
        const info = raw.prepare(sql).run(...args);
        return { lastInsertRowid: Number(info.lastInsertRowid), changes: info.changes };
      },
      async get(sql, ...args) {
        return raw.prepare(sql).get(...args) as any;
      },
      async all(sql, ...args) {
        return raw.prepare(sql).all(...args) as any;
      },
    };
  } catch {
    // Fallback: @libsql/client file driver (works on Node 24+ without C++ build tools)
    const { createClient } = await import("@libsql/client");
    const client = createClient({ url: `file:${dbPath.replace(/\\/g, "/")}` });
    for (const s of SCHEMA) await client.execute(s);
    return wrapTurso(client);
  }
}

export async function ensureSettings(db: DB, userId: number) {
  if (seededSettings.has(userId)) return;
  await db.run(`INSERT OR IGNORE INTO settings (user_id) VALUES (?)`, userId);
  seededSettings.add(userId);
}

/** Seed the DSA journey (first topic starts as current). Idempotent.
 * Fast path: 1 COUNT query when already seeded (was: 47 sequential INSERTs). */
export async function ensureDsaTopics(db: DB, userId: number) {
  const cacheKey = userId + ":" + DSA_TOPICS.length;
  if (seededDsa.has(cacheKey)) return;
  const row = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM dsa_progress WHERE user_id = ?",
    userId
  );
  if ((row?.c ?? 0) >= DSA_TOPICS.length) { seededDsa.add(cacheKey); return; }
  // Single multi-row INSERT: 1 round trip instead of 47
  const now = new Date().toISOString();
  const values = DSA_TOPICS.map(() => "(?,?,?,?)").join(",");
  const args: any[] = [];
  for (const t of DSA_TOPICS) {
    args.push(userId, t.key, t.key === DSA_TOPICS[0].key ? "doing" : "todo", now);
  }
  await db.run(
    `INSERT OR IGNORE INTO dsa_progress (user_id, topic_key, status, updated_at) VALUES ${values}`,
    ...args
  );
  seededDsa.add(cacheKey);
}

/** Seed the WebDev journey (first topic starts as current). Idempotent, 1-2 queries. */
export async function ensureWebTopics(db: DB, userId: number) {
  const cacheKey = userId + ":" + WEBDEV_TOPICS.length;
  if (seededWeb.has(cacheKey)) return;
  const row = await db.get<{ c: number }>(
    "SELECT COUNT(*) as c FROM web_progress WHERE user_id = ?",
    userId
  );
  if ((row?.c ?? 0) >= WEBDEV_TOPICS.length) { seededWeb.add(cacheKey); return; }
  const now = new Date().toISOString();
  const values = WEBDEV_TOPICS.map(() => "(?,?,?,?)").join(",");
  const args: any[] = [];
  for (const t of WEBDEV_TOPICS) {
    args.push(userId, t.key, t.key === WEBDEV_TOPICS[0].key ? "doing" : "todo", now);
  }
  await db.run(
    `INSERT OR IGNORE INTO web_progress (user_id, topic_key, status, updated_at) VALUES ${values}`,
    ...args
  );
  seededWeb.add(cacheKey);
}

/** Guarantee an owner/admin account when configured via env. */
async function ensureOwner(db: DB) {
  const existing = await db.get("SELECT id FROM users WHERE role = 'admin' LIMIT 1");
  if (existing) return;
  await createOwner(db);
}

async function createOwner(db: DB) {
  const creds = ownerCreds();
  if (!creds) {
    if (process.env.NODE_ENV === "production") {
      console.warn("[db] No admin account. Set OWNER_EMAIL and OWNER_PASSWORD (8+ chars) to create one.");
    }
    return;
  }
  // INSERT OR IGNORE avoids UNIQUE 500s when parallel Edge route bundles cold-start together.
  const info = await db.run(
    "INSERT OR IGNORE INTO users (name, email, password_hash, role, created_at) VALUES (?,?,?,?,?)",
    "Owner",
    creds.email,
    // hashSync: bcryptjs async calls setImmediate, which crashes the Edge runtime.
    bcrypt.hashSync(creds.password, 10),
    "admin",
    new Date().toISOString()
  );
  if (info.changes === 1) {
    await ensureSettings(db, info.lastInsertRowid);
    console.log(`[db] Owner account created: ${creds.email}`);
  }
}

/** Delete a user and ALL their personal data (DPDP Rule 8 / admin cascade). */
export async function deleteUserCascade(db: DB, userId: number) {
  for (const t of [
    "sessions", "subjects", "goals", "timetables", "settings", "sprint_tasks",
    "dsa_progress", "web_progress", "freeze_days", "planner_blocks", "habits",
    "habit_logs", "time_transfers", "xp_purchases", "password_resets",
    "push_subscriptions", "auth_sessions", "expenses", "recurring_expenses",
    "notification_reads", "dpdp_grievances", "dpdp_consent_logs", "admin_otps",
  ]) {
    try { await db.run(`DELETE FROM ${t} WHERE user_id = ?`, userId); } catch {}
  }
  try { await db.run("DELETE FROM app_notifications WHERE target_user_id = ?", userId); } catch {}
  try { await db.run("UPDATE error_logs SET user_id = NULL WHERE user_id = ?", userId); } catch {}
  await db.run("DELETE FROM users WHERE id = ?", userId);
  seededSettings.delete(userId);
}

export const FEATURE_FLAG_KEYS = {
  smartPlan: "smart_plan",
  habits: "habits",
  planner: "planner",
  twoFactor: "two_factor",
  studyRooms: "study_rooms",
  expenses: "expenses",
  publicProfiles: "public_profiles",
} as const;

export async function featureOn(db: any, key: string) {
  // Optional zero-deploy kill-switch: FF_FLAG_TWO_FACTOR=0 overrides DB flag.
  const envVal = process.env[`FF_FLAG_${key.toUpperCase()}`];
  if (envVal === "0" || envVal === "false") return false;
  if (envVal === "1" || envVal === "true") return true;
  // Query _meta directly: Edge route bundles and Worker isolates do not share in-memory caches.
  const m = (await db.get("SELECT value FROM _meta WHERE key = ?", key)) as any;
  return !m || m.value !== "0";
}
