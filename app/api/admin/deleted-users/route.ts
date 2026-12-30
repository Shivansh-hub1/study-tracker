import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { SOFT_DELETE_DAYS } from "@/lib/soft-delete";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const db = await getDb();
  const rows = await db.all<any>(
    `SELECT id, original_user_id, email, username, name, role, deleted_by, deleted_by_email, summary_json, deleted_at, purge_after
     FROM deleted_users
     ORDER BY deleted_at DESC, id DESC
     LIMIT 100`
  );
  const nowMs = Date.now();
  const deletedUsers = rows.map((r) => {
    let summary = {};
    try { summary = JSON.parse(r.summary_json || "{}"); } catch {}
    const daysLeft = Math.max(0, Math.ceil((new Date(r.purge_after).getTime() - nowMs) / 86400_000));
    return {
      id: r.id,
      original_user_id: r.original_user_id,
      email: r.email,
      username: r.username,
      name: r.name,
      role: r.role,
      deleted_by: r.deleted_by,
      deleted_by_email: r.deleted_by_email,
      summary,
      deleted_at: r.deleted_at,
      purge_after: r.purge_after,
      days_left: daysLeft,
    };
  });
  return NextResponse.json({ deletedUsers, retentionDays: SOFT_DELETE_DAYS });
}
