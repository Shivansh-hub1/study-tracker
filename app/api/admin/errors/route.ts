import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const errors = await db.all(
    "SELECT id, source, level, route, message, stack, user_id, count, last_seen_at, created_at FROM error_logs ORDER BY last_seen_at DESC, id DESC LIMIT 50"
  );
  return NextResponse.json({ errors });
}

export async function DELETE(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const idParam = new URL(req.url).searchParams.get("id");
  if (!idParam) {
    await db.run("DELETE FROM error_logs");
    await logAudit(db, { category: "admin", action: "admin.errors.cleared", actorUserId: admin.id, actorEmail: admin.email, ...reqMeta(req), detail: "all" });
    return NextResponse.json({ ok: true });
  }
  const id = Number(idParam);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  await db.run("DELETE FROM error_logs WHERE id = ?", id);
  await logAudit(db, { category: "admin", action: "admin.errors.cleared", actorUserId: admin.id, actorEmail: admin.email, ...reqMeta(req), detail: `id=${id}` });
  return NextResponse.json({ ok: true });
}
