import { scrubErrorText } from "./errors";
import { clientIp } from "./rate-limit";

export type AuditCategory = "login" | "auth" | "account" | "admin" | "dpdp" | "system";

export interface AuditEntry {
  category: AuditCategory;
  action: string;
  actorUserId?: number | null;
  actorEmail?: string | null;
  targetUserId?: number | null;
  targetEmail?: string | null;
  status?: "ok" | "fail";
  ip?: string | null;
  userAgent?: string | null;
  detail?: string;
}

const MAX_AUDIT_ROWS = 5000;
const AUDIT_RETENTION_DAYS = 90;

export function reqMeta(req?: { headers: { get: (name: string) => string | null } } | null) {
  if (!req) return { ip: "", userAgent: "" };
  return {
    ip: clientIp(req as Request).slice(0, 64),
    userAgent: String(req.headers.get("user-agent") || "").slice(0, 180),
  };
}

export async function logAudit(db: any, entry: AuditEntry) {
  try {
    const now = new Date().toISOString();
    await db.run(
      `INSERT INTO audit_logs (category, action, actor_user_id, actor_email, target_user_id, target_email, status, ip, user_agent, detail, created_at)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
      entry.category,
      String(entry.action || "").slice(0, 80),
      entry.actorUserId ?? null,
      entry.actorEmail ? String(entry.actorEmail).toLowerCase().slice(0, 160) : null,
      entry.targetUserId ?? null,
      entry.targetEmail ? String(entry.targetEmail).toLowerCase().slice(0, 160) : null,
      entry.status === "fail" ? "fail" : "ok",
      String(entry.ip || "").slice(0, 64),
      String(entry.userAgent || "").slice(0, 180),
      scrubErrorText(entry.detail || "").slice(0, 400),
      now
    );
  } catch {
    // Audit logging must never block auth or data mutations.
  }
}

export async function pruneAuditLogs(db: any) {
  try {
    const cutoff = new Date(Date.now() - AUDIT_RETENTION_DAYS * 86400_000).toISOString();
    await db.run("DELETE FROM audit_logs WHERE created_at < ?", cutoff);
    await db.run(
      "DELETE FROM audit_logs WHERE id NOT IN (SELECT id FROM audit_logs ORDER BY id DESC LIMIT ?)",
      MAX_AUDIT_ROWS
    );
  } catch {}
}
