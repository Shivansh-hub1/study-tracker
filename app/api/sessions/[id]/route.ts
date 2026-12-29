import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const db = await getDb();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const existing = (await db.get("SELECT * FROM sessions WHERE id = ? AND user_id = ?", id, user.id)) as any;
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  let dur = existing.duration_sec;
  if (body.duration_sec !== undefined) {
    const rawDur = Number(body.duration_sec);
    if (!Number.isFinite(rawDur) || rawDur <= 0 || Math.round(rawDur) < 1) {
      return NextResponse.json({ error: "duration_sec must be positive" }, { status: 400 });
    }
    dur = Math.round(rawDur);
  }
  if (dur > 86400) return NextResponse.json({ error: "duration_sec too long — max 24h per session" }, { status: 400 });
  const cleanType = body.type !== undefined ? String(body.type) : existing.type;
  if (!["manual", "pomodoro", "timer", "stopwatch"].includes(cleanType)) {
    return NextResponse.json({ error: "Invalid session type" }, { status: 400 });
  }
  const started = body.started_at ? new Date(body.started_at) : new Date(existing.started_at);
  const ended = body.ended_at ? new Date(body.ended_at) : new Date(started.getTime() + dur * 1000);
  const MIN_TS = Date.UTC(2000, 0, 1);
  if (
    isNaN(started.getTime()) || isNaN(ended.getTime()) ||
    started.getTime() < MIN_TS || ended.getTime() > Date.now() + 86400_000 ||
    ended.getTime() < started.getTime()
  ) {
    return NextResponse.json({ error: "Invalid dates" }, { status: 400 });
  }
  let subjectId = body.subject_id !== undefined ? body.subject_id : existing.subject_id;
  if (subjectId) {
    const ok = await db.get("SELECT id FROM subjects WHERE id = ? AND user_id = ?", Number(subjectId), user.id);
    if (!ok) return NextResponse.json({ error: "Invalid subject" }, { status: 400 });
  }
  await db.run(
    "UPDATE sessions SET subject_id = ?, type = ?, started_at = ?, ended_at = ?, duration_sec = ?, notes = ?, topic = ? WHERE id = ? AND user_id = ?",
    subjectId ?? null,
    cleanType,
    started.toISOString(),
    ended.toISOString(),
    dur,
    body.notes !== undefined ? String(body.notes).slice(0, 2000) : existing.notes,
    body.topic !== undefined ? String(body.topic).slice(0, 80) : existing.topic,
    id,
    user.id
  );
  const row = await db.get(
    `SELECT se.*, s.name as subject_name, s.color as subject_color FROM sessions se LEFT JOIN subjects s ON s.id = se.subject_id WHERE se.id = ? AND se.user_id = ?`,
    id, user.id
  );
  return NextResponse.json({ session: row });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  bustUser(user.id);
  const db = await getDb();
  const info = await db.run("DELETE FROM sessions WHERE id = ? AND user_id = ?", id, user.id);
  if (!info.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
