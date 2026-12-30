import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { restoreDeletedUser } from "@/lib/soft-delete";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const db = await getDb();
  const res = await restoreDeletedUser(db, id);
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  await logAudit(db, {
    category: "admin",
    action: "admin.user.restored",
    actorUserId: admin.id,
    actorEmail: admin.email,
    targetUserId: res.userId,
    targetEmail: res.email,
    ...reqMeta(req),
    detail: `Restored ${res.restoredRows} row(s)${res.usernameCleared ? "; username cleared due to collision" : ""}`,
  });
  return NextResponse.json(res);
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });

  const db = await getDb();
  const rec = (await db.get("SELECT id, original_user_id, email FROM deleted_users WHERE id = ?", id)) as any;
  if (!rec) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.run("DELETE FROM deleted_users WHERE id = ?", id);
  await logAudit(db, {
    category: "admin",
    action: "admin.user.purged",
    actorUserId: admin.id,
    actorEmail: admin.email,
    targetUserId: rec.original_user_id,
    targetEmail: rec.email,
    ...reqMeta(req),
    detail: "Permanently purged from archive",
  });
  return NextResponse.json({ ok: true });
}
