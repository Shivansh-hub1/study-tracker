import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { sendPushToUser } from "@/lib/push";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const CATS = ["announcement", "reminder", "update", "alert", "breach"] as const;

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const notifications = await db.all(
    `SELECT n.*, u.name as target_name, u.email as target_email
     FROM app_notifications n
     LEFT JOIN users u ON u.id = n.target_user_id
     ORDER BY n.id DESC
     LIMIT 50`
  );
  return NextResponse.json({ notifications });
}

export async function POST(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const title = typeof b.title === "string" ? b.title.trim().slice(0, 100) : "";
  const body = typeof b.body === "string" ? b.body.trim().slice(0, 500) : "";
  const category = (CATS as readonly string[]).includes(b.category) ? String(b.category) : "announcement";
  const targetUserId = b.target_user_id ? Number(b.target_user_id) : null;
  const alsoWebPush = b.sendWebPush !== false;

  if (!title || !body) {
    return NextResponse.json({ error: "Notification title and message are required" }, { status: 400 });
  }
  if (targetUserId !== null && (!Number.isInteger(targetUserId) || targetUserId <= 0)) {
    return NextResponse.json({ error: "Invalid target user" }, { status: 400 });
  }

  const db = await getDb();
  const info = await db.run(
    "INSERT INTO app_notifications (title, body, category, target_user_id, created_by, created_at) VALUES (?,?,?,?,?,?)",
    title,
    body,
    category,
    targetUserId,
    admin.id,
    new Date().toISOString()
  );

  let webPushSent = 0;
  if (alsoWebPush) {
    if (targetUserId) {
      webPushSent = await sendPushToUser(db, targetUserId, { title, body, url: "/dashboard" }).catch(() => 0);
    } else {
      const subs = await db.all<{ user_id: number }>("SELECT DISTINCT user_id FROM push_subscriptions");
      for (let i = 0; i < subs.length; i += 10) {
        const res = await Promise.allSettled(
          subs.slice(i, i + 10).map((s) => sendPushToUser(db, s.user_id, { title, body, url: "/dashboard" }))
        );
        for (const r of res) if (r.status === "fulfilled") webPushSent += r.value;
      }
    }
  }

  const notification = await db.get("SELECT * FROM app_notifications WHERE id = ?", info.lastInsertRowid);
  await logAudit(db, {
    category: "admin",
    action: "admin.notification.sent",
    actorUserId: admin.id,
    actorEmail: admin.email,
    targetUserId: targetUserId,
    ...reqMeta(req),
    detail: `${category}: ${title} (webPush=${webPushSent})`,
  });
  return NextResponse.json({ notification, webPushSent }, { status: 201 });
}

export async function DELETE(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const idParam = new URL(req.url).searchParams.get("id");
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid notification id" }, { status: 400 });
  }
  const db = await getDb();
  await db.run("DELETE FROM notification_reads WHERE notification_id = ?", id);
  const info = await db.run("DELETE FROM app_notifications WHERE id = ?", id);
  if (!info.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await logAudit(db, { category: "admin", action: "admin.notification.deleted", actorUserId: admin.id, actorEmail: admin.email, ...reqMeta(req), detail: `id=${id}` });
  return NextResponse.json({ ok: true });
}
