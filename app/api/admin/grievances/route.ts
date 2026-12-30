import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const STATUSES = ["open", "in_review", "resolved"] as const;

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const grievances = await db.all(
    `SELECT g.*, u.name as user_name, u.email as user_email
     FROM dpdp_grievances g
     LEFT JOIN users u ON u.id = g.user_id
     ORDER BY CASE WHEN g.status = 'open' THEN 0 WHEN g.status = 'in_review' THEN 1 ELSE 2 END, g.id DESC
     LIMIT 50`
  );
  return NextResponse.json({ grievances });
}

export async function PATCH(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const b = await req.json().catch(() => ({}));
  const id = Number(b?.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid grievance id" }, { status: 400 });
  }
  const status = (STATUSES as readonly string[]).includes(b?.status) ? String(b.status) : null;
  const note = typeof b?.resolution_note === "string" ? b.resolution_note.trim().slice(0, 600) : "";
  if (!status) {
    return NextResponse.json({ error: "status must be open, in_review, or resolved" }, { status: 400 });
  }

  const db = await getDb();
  const info = await db.run(
    "UPDATE dpdp_grievances SET status = ?, resolution_note = ?, updated_at = ? WHERE id = ?",
    status,
    note,
    new Date().toISOString(),
    id
  );
  if (!info.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const grievance = await db.get("SELECT * FROM dpdp_grievances WHERE id = ?", id);
  await logAudit(db, { category: "admin", action: "admin.grievance.updated", actorUserId: admin.id, actorEmail: admin.email, targetUserId: (grievance as any)?.user_id ?? null, ...reqMeta(req), detail: `id=${id} status=${status}` });
  return NextResponse.json({ grievance });
}
