// Zero-dependency structured error tracking with PII/secret scrubbing and optional webhook alert.
import type { DB } from "./db";

export function scrubErrorText(raw: unknown, maxLen = 500): string {
  return String(raw ?? "")
    .replace(/Bearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\b(re_|mlsn\.|mssp\.|sk-|eyJ)[A-Za-z0-9._-]{8,}/g, "[redacted]")
    .replace(/([a-zA-Z0-9._%+-]+)@([a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g, "[email]")
    .slice(0, maxLen);
}

export async function reportError(
  db: DB,
  opts: {
    source: "client" | "server" | "edge";
    level?: "error" | "warn";
    route?: string;
    message: unknown;
    stack?: unknown;
    userId?: number | null;
  }
): Promise<void> {
  const level = opts.level === "warn" ? "warn" : "error";
  const route = scrubErrorText(opts.route || "", 120);
  const message = scrubErrorText(opts.message || "Unknown error", 400);
  const stack = opts.stack ? scrubErrorText(opts.stack, 1500) : "";
  const now = new Date().toISOString();
  const hourAgo = new Date(Date.now() - 3600_000).toISOString();

  try {
    const existing = (await db.get(
      "SELECT id FROM error_logs WHERE source = ? AND route = ? AND message = ? AND last_seen_at >= ? ORDER BY id DESC LIMIT 1",
      opts.source,
      route,
      message,
      hourAgo
    )) as { id: number } | undefined;

    if (existing) {
      await db.run(
        "UPDATE error_logs SET count = count + 1, last_seen_at = ? WHERE id = ?",
        now,
        existing.id
      );
    } else {
      await db.run(
        "INSERT INTO error_logs (source, level, route, message, stack, user_id, count, last_seen_at, created_at) VALUES (?,?,?,?,?,?,1,?,?)",
        opts.source,
        level,
        route,
        message,
        stack,
        opts.userId ?? null,
        now,
        now
      );
      // Cap table at latest 500 error rows so bugs never exhaust Turso storage.
      await db.run(
        "DELETE FROM error_logs WHERE id NOT IN (SELECT id FROM error_logs ORDER BY id DESC LIMIT 500)"
      ).catch(() => {});
    }
  } catch (e) {
    console.error("[error-tracker] failed to persist error", e);
  }

  const webhook = process.env.ERROR_WEBHOOK_URL;
  if (webhook && webhook.startsWith("https://")) {
    fetch(webhook, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ app: "FocusFlow", source: opts.source, level, route, message, ts: now }),
    }).catch(() => {});
  }
}
