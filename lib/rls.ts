// App-layer row-level security helper for SQLite/Turso (SQLite has no native Postgres RLS policies).
// Always injects `user_id = ?` and restricts table names to an explicit tenant-owned allowlist.
import type { DB } from "./db";

export const TENANT_TABLES = new Set([
  "sessions",
  "subjects",
  "goals",
  "timetables",
  "expenses",
  "recurring_expenses",
  "habits",
  "habit_logs",
  "planner_blocks",
  "dpdp_grievances",
  "dpdp_consent_logs",
  "xp_purchases",
  "time_transfers",
  "freeze_days",
  "sprint_tasks",
  "push_subscriptions",
]);

function assertTable(table: string) {
  if (!TENANT_TABLES.has(table)) throw new Error(`RLS rejected non-tenant table: ${table}`);
}

export function scopedDb(db: DB, userId: number) {
  if (!Number.isInteger(userId) || userId <= 0) throw new Error("RLS requires a positive integer userId");
  return {
    list<T = any>(table: string, limit = 500): Promise<T[]> {
      assertTable(table);
      const safeLimit = Math.max(1, Math.min(2000, Math.round(limit)));
      return db.all<T>(`SELECT * FROM ${table} WHERE user_id = ? ORDER BY id DESC LIMIT ?`, userId, safeLimit);
    },
    getById<T = any>(table: string, id: number): Promise<T | undefined> {
      assertTable(table);
      return db.get<T>(`SELECT * FROM ${table} WHERE id = ? AND user_id = ?`, id, userId);
    },
    deleteById(table: string, id: number) {
      assertTable(table);
      return db.run(`DELETE FROM ${table} WHERE id = ? AND user_id = ?`, id, userId);
    },
  };
}
