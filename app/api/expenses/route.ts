import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const CATEGORIES = ["Books", "Courses", "Exams", "Gear", "Hostel/Food", "Other"] as const;

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = await getDb();
  const expenses = await db.all(
    "SELECT * FROM expenses WHERE user_id = ? ORDER BY spent_at DESC, id DESC",
    user.id
  );
  return NextResponse.json({ expenses });
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const { title, amount, category, spent_at, notes } = await req.json().catch(() => ({}));
  const cleanTitle = typeof title === "string" ? title.trim().slice(0, 120) : "";
  const numAmount = Number(amount);
  const cat = CATEGORIES.includes(category) ? category : "Other";
  const dateStr =
    typeof spent_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(spent_at)
      ? spent_at
      : new Date().toISOString().slice(0, 10);
  const cleanNotes = typeof notes === "string" ? notes.trim().slice(0, 400) : "";

  if (!cleanTitle) return NextResponse.json({ error: "Expense title is required" }, { status: 400 });
  if (!Number.isFinite(numAmount) || numAmount <= 0 || numAmount > 10_000_000) {
    return NextResponse.json({ error: "Enter a valid positive amount" }, { status: 400 });
  }

  const db = await getDb();
  const info = await db.run(
    "INSERT INTO expenses (user_id, title, amount, category, spent_at, notes, created_at) VALUES (?,?,?,?,?,?,?)",
    user.id,
    cleanTitle,
    Math.round(numAmount * 100) / 100,
    cat,
    dateStr,
    cleanNotes,
    new Date().toISOString()
  );
  const expense = await db.get("SELECT * FROM expenses WHERE id = ?", info.lastInsertRowid);
  return NextResponse.json({ expense }, { status: 201 });
}
