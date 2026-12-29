import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { normalizeSlots } from "@/lib/timetable";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const db = await getDb();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  const row = (await db.get("SELECT * FROM timetables WHERE id = ? AND user_id = ?", id, user.id)) as any;
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const body = await req.json().catch(() => ({}));
  const nextSlots = Array.isArray(body.slots) ? JSON.stringify(normalizeSlots(body.slots)) : null;
  const nextConfig = body.config && typeof body.config === "object" ? JSON.stringify(body.config) : null;
  await db.run(
    "UPDATE timetables SET name = COALESCE(?, name), config = COALESCE(?, config), slots = COALESCE(?, slots) WHERE id = ? AND user_id = ?",
    body.name !== undefined ? String(body.name).trim().slice(0, 80) || null : null,
    nextConfig,
    nextSlots,
    id,
    user.id
  );
  const updated = (await db.get("SELECT * FROM timetables WHERE id = ? AND user_id = ?", id, user.id)) as any;
  const safe = (s: string, fb: any) => { try { return JSON.parse(s); } catch { return fb; } };
  return NextResponse.json({ timetable: { ...updated, config: safe(updated.config, {}), slots: normalizeSlots(safe(updated.slots, [])) } });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid id" }, { status: 400 });
  bustUser(user.id);
  const db = await getDb();
  const info = await db.run("DELETE FROM timetables WHERE id = ? AND user_id = ?", id, user.id);
  if (!info.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
