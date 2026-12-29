import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cacheGet, cacheSet, bustUser } from "@/lib/api-cache";
import { normalizeSubjectIcon } from "@/lib/subject-icons";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const __ck = `u${user.id}:subjects`;
  const __hit = cacheGet(__ck);
  if (__hit) return NextResponse.json(__hit);
  const db = await getDb();
  const rows = await db.all(
    `SELECT s.*, COALESCE(SUM(se.duration_sec),0) as total_sec, COUNT(se.id) as session_count
     FROM subjects s LEFT JOIN sessions se ON se.subject_id = s.id
     WHERE s.user_id = ? GROUP BY s.id ORDER BY s.created_at ASC`,
    user.id
  );
  const __data = { subjects: rows };
  cacheSet(__ck, __data);
  return NextResponse.json(__data);
}

export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const { name, color, icon, target_minutes } = await req.json().catch(() => ({}));
  const cleanName = String(name || "").trim().slice(0, 60);
  if (!cleanName) return NextResponse.json({ error: "Subject name is required" }, { status: 400 });
  const cleanColor = typeof color === "string" && /^#[0-9a-fA-F]{3,8}$/.test(color) ? color : "#6366f1";
  const tgt = Number(target_minutes ?? 300);
  const cleanTarget = Number.isFinite(tgt) ? Math.max(0, Math.min(10080, Math.round(tgt))) : 300;
  const db = await getDb();
  const safeIcon = normalizeSubjectIcon(icon);
  const info = await db.run(
    "INSERT INTO subjects (user_id, name, color, icon, target_minutes, created_at) VALUES (?,?,?,?,?,?)",
    user.id, cleanName, cleanColor, safeIcon, cleanTarget, new Date().toISOString()
  );
  const row = await db.get("SELECT * FROM subjects WHERE id = ? AND user_id = ?", info.lastInsertRowid, user.id);
  return NextResponse.json({ subject: row }, { status: 201 });
}
