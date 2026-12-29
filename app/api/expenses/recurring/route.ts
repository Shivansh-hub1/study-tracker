import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { sanitizeRecurringInput } from "@/lib/expenses";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const recurring = await db.all(
    "SELECT * FROM recurring_expenses WHERE user_id = ? ORDER BY due_day ASC, id DESC",
    user.id
  );
  return NextResponse.json({ recurring });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const db = await getDb();

  if (body?.action === "log") {
    const id = Number(body.id);
    if (!Number.isInteger(id) || id <= 0) {
      return NextResponse.json({ error: "Invalid recurring bill id" }, { status: 400 });
    }
    const bill = await db.get<any>("SELECT * FROM recurring_expenses WHERE id = ? AND user_id = ?", id, user.id);
    if (!bill) return NextResponse.json({ error: "Recurring bill not found" }, { status: 404 });
    const spentAt =
      typeof body.spent_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.spent_at)
        ? body.spent_at
        : new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();
    const info = await db.run(
      "INSERT INTO expenses (user_id, type, title, amount, category, source, to_source, spent_at, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
      user.id, "expense", bill.title, bill.amount, bill.category, bill.source, "", spentAt, bill.notes || "Recurring bill", now
    );
    await db.run("UPDATE recurring_expenses SET last_logged_at = ? WHERE id = ? AND user_id = ?", spentAt, id, user.id);
    bustUser(user.id);
    const expense = await db.get("SELECT * FROM expenses WHERE id = ?", info.lastInsertRowid);
    return NextResponse.json({ expense, ok: true }, { status: 201 });
  }

  const { data, error } = sanitizeRecurringInput(body);
  if (error || !data) return NextResponse.json({ error: error || "Invalid recurring bill" }, { status: 400 });

  const info = await db.run(
    "INSERT INTO recurring_expenses (user_id, title, amount, category, source, cadence, due_day, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    user.id, data.title, data.amount, data.category, data.source, data.cadence, data.due_day, data.notes, new Date().toISOString()
  );
  const item = await db.get("SELECT * FROM recurring_expenses WHERE id = ?", info.lastInsertRowid);
  return NextResponse.json({ item }, { status: 201 });
}
