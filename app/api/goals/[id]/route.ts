import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const KINDS = ["daily_minutes", "weekly_minutes", "monthly_minutes", "weekly_sessions"];

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const db = await getDb();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if (!(await db.get("SELECT id FROM goals WHERE id = ? AND user_id = ?", id, user.id)))
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  const { title, kind, target } = await req.json().catch(() => ({}));
  if (kind !== undefined && !KINDS.includes(kind)) return NextResponse.json({ error: "Invalid goal kind" }, { status: 400 });
  let cleanTarget: number | null = null;
  if (target != null) {
    const t = Number(target);
    if (!Number.isFinite(t) || t <= 0 || t > 50000) return NextResponse.json({ error: "Target must be between 1 and 50000" }, { status: 400 });
    cleanTarget = Math.round(t);
  }
  await db.run(
    "UPDATE goals SET title = COALESCE(?, title), kind = COALESCE(?, kind), target = COALESCE(?, target) WHERE id = ? AND user_id = ?",
    title !== undefined ? String(title).trim().slice(0, 80) || null : null,
    kind || null,
    cleanTarget,
    id,
    user.id
  );
  return NextResponse.json({ goal: await db.get("SELECT * FROM goals WHERE id = ? AND user_id = ?", id, user.id) });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  bustUser(user.id);
  const db = await getDb();
  const info = await db.run("DELETE FROM goals WHERE id = ? AND user_id = ?", id, user.id);
  if (!info.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
