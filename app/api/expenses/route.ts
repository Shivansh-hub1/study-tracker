import { NextRequest, NextResponse } from "next/server";
import { getDb, featureOn } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { sanitizeEntryInput, summarizeEntries, toExpensesCsv } from "@/lib/expenses";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const SELECT_SQL =
  "SELECT id, user_id, COALESCE(type, 'expense') as type, title, amount, category, COALESCE(NULLIF(source, ''), 'UPI') as source, COALESCE(to_source, '') as to_source, spent_at, notes, created_at FROM expenses";

export async function GET(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  if (!(await featureOn(db, "expenses"))) return NextResponse.json({ error: "Expenses module is currently turned off" }, { status: 403 });
  const expenses = await db.all<any>(`${SELECT_SQL} WHERE user_id = ? ORDER BY spent_at DESC, id DESC`, user.id);

  if (new URL(req.url).searchParams.get("format") === "csv") {
    return new NextResponse(toExpensesCsv(expenses), {
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="focusflow-expenses.csv"`,
      },
    });
  }

  const { totalIncome, totalExpense, totalTransferred, balance } = summarizeEntries(expenses);
  return NextResponse.json({
    expenses,
    summary: { totalIncome, totalExpense, totalTransferred, balance },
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
  if (!(await featureOn(db, "expenses"))) return NextResponse.json({ error: "Expenses module is currently turned off" }, { status: 403 });
  const info = await db.run(
    "INSERT INTO expenses (user_id, type, title, amount, category, source, to_source, spent_at, notes, created_at) VALUES (?,?,?,?,?,?,?,?,?,?)",
    user.id,
    data.type,
    data.title,
    data.amount,
    data.category,
    data.source,
    data.to_source,
    data.spent_at,
    data.notes,
    new Date().toISOString()
  );
  const expense = await db.get(`${SELECT_SQL} WHERE id = ?`, info.lastInsertRowid);
  return NextResponse.json({ expense }, { status: 201 });
}
