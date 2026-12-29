import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { sanitizeEntryInput } from "@/lib/expenses";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const SELECT_SQL =
  "SELECT id, user_id, COALESCE(type, 'expense') as type, title, amount, category, COALESCE(NULLIF(source, ''), 'UPI') as source, COALESCE(to_source, '') as to_source, spent_at, notes, created_at FROM expenses";

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid entry id" }, { status: 400 });
  }

  const db = await getDb();
  const existing = await db.get<any>(`${SELECT_SQL} WHERE id = ? AND user_id = ?`, id, user.id);
  if (!existing) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const body = await req.json().catch(() => ({}));
  const { data, error } = sanitizeEntryInput({ ...existing, ...body });
  if (error || !data) return NextResponse.json({ error: error || "Invalid entry" }, { status: 400 });

  bustUser(user.id);
  await db.run(
    "UPDATE expenses SET type = ?, title = ?, amount = ?, category = ?, source = ?, to_source = ?, spent_at = ?, notes = ? WHERE id = ? AND user_id = ?",
    data.type,
    data.title,
    data.amount,
    data.category,
    data.source,
    data.to_source,
    data.spent_at,
    data.notes,
    id,
    user.id
  );
  const expense = await db.get(`${SELECT_SQL} WHERE id = ?`, id);
  return NextResponse.json({ expense });
}

export async function DELETE(_req: NextRequest, { params }: { params: { id: string } }) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) {
    return NextResponse.json({ error: "Invalid expense id" }, { status: 400 });
  }

  bustUser(user.id);
  const db = await getDb();
  const info = await db.run("DELETE FROM expenses WHERE id = ? AND user_id = ?", id, user.id);
  if (!info.changes) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
