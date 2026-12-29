import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cacheGet, cacheSet, bustUser } from "@/lib/api-cache";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const KINDS = ["daily_minutes", "weekly_minutes", "monthly_minutes", "weekly_sessions"];

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const __ck = `u${user.id}:goals`;
  const __hit = cacheGet(__ck);
  if (__hit) return NextResponse.json(__hit);
  const db = await getDb();
  const __data = { goals: await db.all("SELECT * FROM goals WHERE user_id = ? ORDER BY created_at ASC", user.id) };
  cacheSet(__ck, __data);
  return NextResponse.json(__data);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const { title, kind, target } = await req.json().catch(() => ({}));
  const cleanTitle = String(title || "").trim().slice(0, 80);
  const tgt = Number(target);
  if (!cleanTitle) return NextResponse.json({ error: "Goal title is required" }, { status: 400 });
  if (!KINDS.includes(kind)) return NextResponse.json({ error: "Invalid goal kind" }, { status: 400 });
  if (!Number.isFinite(tgt) || tgt <= 0 || tgt > 50000) return NextResponse.json({ error: "Target must be between 1 and 50000" }, { status: 400 });
  const db = await getDb();
  const info = await db.run(
    "INSERT INTO goals (user_id, title, kind, target, created_at) VALUES (?,?,?,?,?)",
    user.id, cleanTitle, kind, Math.round(tgt), new Date().toISOString()
  );
  return NextResponse.json({ goal: await db.get("SELECT * FROM goals WHERE id = ? AND user_id = ?", info.lastInsertRowid, user.id) }, { status: 201 });
}
