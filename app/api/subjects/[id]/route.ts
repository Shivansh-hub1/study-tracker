import { NextRequest, NextResponse } from "next/server";
import { getDb, DB } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { normalizeSubjectIcon } from "@/lib/subject-icons";

export const dynamic = "force-dynamic";
export const runtime = "edge";

async function own(db: DB, userId: number, id: number) {
  return db.get("SELECT * FROM subjects WHERE id = ? AND user_id = ?", id, userId);
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const db = await getDb();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if (!(await own(db, user.id, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const { name, color, target_minutes } = body;
  const cleanColor = color === undefined ? null : (typeof color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : null);
  let cleanTarget: number | null = null;
  if (target_minutes != null) {
    const t = Number(target_minutes);
    if (!Number.isFinite(t) || t < 0 || t > 10080) return NextResponse.json({ error: "target_minutes must be 0–10080" }, { status: 400 });
    cleanTarget = Math.round(t);
  }
  const hasIcon = Object.prototype.hasOwnProperty.call(body, "icon");
  const nextIcon = hasIcon ? normalizeSubjectIcon(body.icon) : null;
  await db.run(
    "UPDATE subjects SET name = COALESCE(?, name), color = COALESCE(?, color), icon = COALESCE(?, icon), target_minutes = COALESCE(?, target_minutes) WHERE id = ? AND user_id = ?",
    name !== undefined ? String(name).trim().slice(0, 60) || null : null,
    cleanColor,
    nextIcon,
    cleanTarget,
    id,
    user.id
  );
  return NextResponse.json({ subject: await db.get("SELECT * FROM subjects WHERE id = ? AND user_id = ?", id, user.id) });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const db = await getDb();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  if (!(await own(db, user.id, id))) return NextResponse.json({ error: "Not found" }, { status: 404 });
  await db.run("UPDATE sessions SET subject_id = NULL WHERE subject_id = ? AND user_id = ?", id, user.id);
  await db.run("UPDATE planner_blocks SET subject_id = NULL WHERE subject_id = ? AND user_id = ?", id, user.id);
  await db.run("DELETE FROM subjects WHERE id = ? AND user_id = ?", id, user.id);
  return NextResponse.json({ ok: true });
}
