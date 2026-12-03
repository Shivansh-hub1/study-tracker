import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const rows = await db.all<any>(
    `SELECT n.id, n.title, n.body, n.category, n.target_user_id, n.created_at,
            CASE WHEN r.read_at IS NOT NULL THEN 1 ELSE 0 END as is_read
     FROM app_notifications n
     LEFT JOIN notification_reads r ON r.notification_id = n.id AND r.user_id = ?
     WHERE n.target_user_id IS NULL OR n.target_user_id = ?
     ORDER BY n.id DESC
     LIMIT 40`,
    user.id,
    user.id
  );
  const unreadCount = rows.filter((x) => !x.is_read).length;
  return NextResponse.json({ notifications: rows, unreadCount });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const db = await getDb();
  const now = new Date().toISOString();

  if (body?.all) {
    const rows = await db.all<{ id: number }>(
      "SELECT id FROM app_notifications WHERE target_user_id IS NULL OR target_user_id = ?",
      user.id
    );
    for (const row of rows) {
      await db.run(
        "INSERT OR IGNORE INTO notification_reads (user_id, notification_id, read_at) VALUES (?,?,?)",
        user.id,
        row.id,
        now
      );
    }
    return NextResponse.json({ ok: true });
  }

  const ids: number[] = Array.isArray(body?.ids)
    ? body.ids.map(Number).filter((n: number) => Number.isFinite(n) && n > 0)
    : [];
  for (const id of ids) {
    await db.run(
      "INSERT OR IGNORE INTO notification_reads (user_id, notification_id, read_at) VALUES (?,?,?)",
      user.id,
      id,
      now
    );
  }
  return NextResponse.json({ ok: true });
}
