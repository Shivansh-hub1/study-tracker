import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { sanitizeEntryInput } from "@/lib/expenses";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const expenses = await db.all<any>(
    "SELECT id, user_id, COALESCE(type, 'expense') as type, title, amount, category, COALESCE(NULLIF(source, ''), 'UPI') as source, spent_at, notes, created_at FROM expenses WHERE user_id = ? ORDER BY spent_at DESC, id DESC",
    user.id
  );

  let totalIncome = 0;
  let totalExpense = 0;
  for (const row of expenses) {
    const amt = Number(row.amount) || 0;
    if (row.type === "income") totalIncome += amt;
    else totalExpense += amt;
  }

  return NextResponse.json({
    expenses,
    summary: {
      totalIncome: Math.round(totalIncome * 100) / 100,
      totalExpense: Math.round(totalExpense * 100) / 100,
      balance: Math.round((totalIncome - totalExpense) * 100) / 100,
    },
  });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const { data, error } = sanitizeEntryInput(body);
  if (error || !data) return NextResponse.json({ error: error || "Invalid entry" }, { status: 400 });

  bustUser(user.id);
  const db = await getDb();
  const info = await db.run(
    "INSERT INTO expenses (user_id, type, title, amount, category, source, spent_at, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
    user.id,
    data.type,
    data.title,
    data.amount,
    data.category,
    data.source,
    data.spent_at,
    data.notes,
    new Date().toISOString()
  );
  const expense = await db.get("SELECT * FROM expenses WHERE id = ?", info.lastInsertRowid);
  return NextResponse.json({ expense }, { status: 201 });
}
