import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const CATS = new Set(["login", "auth", "account", "admin", "dpdp", "system"]);

export async function GET(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });

  const sp = new URL(req.url).searchParams;
  const cat = (sp.get("category") || "").trim().toLowerCase();
  const q = (sp.get("q") || "").trim().toLowerCase();
  const limitNum = Math.min(300, Math.max(10, Number(sp.get("limit") || 150) || 150));

  const where: string[] = [];
  const args: any[] = [];
  if (cat && cat !== "all" && CATS.has(cat)) {
    where.push("category = ?");
    args.push(cat);
  }
  if (q) {
    where.push("(LOWER(action) LIKE ? OR LOWER(COALESCE(actor_email,'')) LIKE ? OR LOWER(COALESCE(target_email,'')) LIKE ? OR LOWER(detail) LIKE ? OR LOWER(ip) LIKE ?)");
    const like = `%${q}%`;
    args.push(like, like, like, like, like);
  }
  const sql = `SELECT id, category, action, actor_user_id, actor_email, target_user_id, target_email, status, ip, user_agent, detail, created_at
               FROM audit_logs ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
               ORDER BY id DESC LIMIT ?`;
  args.push(limitNum);

  const db = await getDb();
  const [logs, countsRows] = await Promise.all([
    db.all(sql, ...args),
    db.all<{ category: string; c: number }>("SELECT category, COUNT(*) as c FROM audit_logs GROUP BY category"),
  ]);
  const counts: Record<string, number> = { all: 0 };
  for (const r of countsRows) {
    counts[r.category] = Number(r.c || 0);
    counts.all += Number(r.c || 0);
  }
  return NextResponse.json({ logs, counts });
}

export async function DELETE(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const db = await getDb();
  const res = await db.run("DELETE FROM audit_logs");
  await logAudit(db, {
    category: "admin",
    action: "admin.logs.cleared",
    actorUserId: admin.id,
    actorEmail: admin.email,
    ...reqMeta(req),
    detail: `Cleared ${res.changes} log row(s)`,
  });
  return NextResponse.json({ ok: true, cleared: res.changes });
}
