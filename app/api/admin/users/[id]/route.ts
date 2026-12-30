import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getAdminUser, bustAuthUser, revokeAllSessions } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { softDeleteUser, SOFT_DELETE_DAYS } from "@/lib/soft-delete";
import { bustUser } from "@/lib/api-cache";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET(_req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const db = await getDb();
  const id = Number(params.id);
  const user = (await db.get(
    "SELECT id, name, email, role, emails_opt_out, created_at, last_active_at FROM users WHERE id = ?",
    id
  )) as any;
  if (!user) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const subjects = await db.all("SELECT id, name, color, target_minutes FROM subjects WHERE user_id = ?", id);
  const goals = await db.all("SELECT id, title, kind, target FROM goals WHERE user_id = ?", id);
  const recent = await db.all(
    `SELECT se.id, se.type, se.started_at, se.duration_sec, s.name as subject_name, s.color as subject_color
     FROM sessions se LEFT JOIN subjects s ON s.id = se.subject_id
     WHERE se.user_id = ? ORDER BY se.started_at DESC LIMIT 8`,
    id
  );
  const totals = (await db.get(
    "SELECT COUNT(*) as sessions, COALESCE(SUM(duration_sec),0) as total_sec, MAX(started_at) as last_session FROM sessions WHERE user_id = ?",
    id
  )) as any;
  return NextResponse.json({ user, subjects, goals, recent, totals });
}

export async function PATCH(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const db = await getDb();
  const id = Number(params.id);
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "Invalid user id" }, { status: 400 });
  const target = (await db.get("SELECT id, role FROM users WHERE id = ?", id)) as any;
  if (!target) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { name, role, password, email, emailsOptOut } = await req.json().catch(() => ({}));
  if (role && role !== "admin" && role !== "user") {
    return NextResponse.json({ error: "Role must be 'user' or 'admin'" }, { status: 400 });
  }
  // Never let an admin lock themselves out
  if (id === admin.id && role === "user") {
    return NextResponse.json({ error: "You can't remove your own admin role" }, { status: 400 });
  }
  let shouldRevoke = false;
  if (emailsOptOut !== undefined) {
    await db.run("UPDATE users SET emails_opt_out = ? WHERE id = ?", emailsOptOut ? 1 : 0, id);
  }
  if (email !== undefined) {
    const em = String(email).toLowerCase().trim();
    if (em.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) {
      return NextResponse.json({ error: "Invalid email address" }, { status: 400 });
    }
    const dupe = await db.get("SELECT id FROM users WHERE email = ? AND id != ?", em, id);
    if (dupe) return NextResponse.json({ error: "Another account already uses this email" }, { status: 409 });
    await db.run("UPDATE users SET email = ?, token_version = token_version + 1 WHERE id = ?", em, id);
    shouldRevoke = true;
  }
  if (name !== undefined && String(name).trim()) {
    const cleanName = String(name).trim();
    if (cleanName.length > 60) return NextResponse.json({ error: "Name must be 1–60 characters" }, { status: 400 });
    await db.run("UPDATE users SET name = ? WHERE id = ?", cleanName, id);
  }
  if (role) await db.run("UPDATE users SET role = ? WHERE id = ?", role, id);
  if (password) {
    const pw = String(password);
    if (pw.length < 6 || pw.length > 128) return NextResponse.json({ error: "Password must be 6–128 characters" }, { status: 400 });
    await db.run(
      "UPDATE users SET password_hash = ?, token_version = token_version + 1 WHERE id = ?",
      // hashSync: bcryptjs async calls setImmediate, which crashes the Edge runtime.
      bcrypt.hashSync(pw, 10),
      id
    );
    shouldRevoke = true;
  }
  if (shouldRevoke) await revokeAllSessions(db, id);
  const updated = (await db.get("SELECT id, name, email, role, emails_opt_out, created_at, last_active_at FROM users WHERE id = ?", id)) as any;
  const changedFields = [name !== undefined ? "name" : "", email !== undefined ? "email" : "", role ? `role=${role}` : "", password ? "password" : "", emailsOptOut !== undefined ? `emailsOptOut=${emailsOptOut}` : ""].filter(Boolean).join(", ");
  await logAudit(db, {
    category: "admin",
    action: "admin.user.updated",
    actorUserId: admin.id,
    actorEmail: admin.email,
    targetUserId: id,
    targetEmail: updated?.email || null,
    ...reqMeta(req),
    detail: changedFields || "update",
  });
  bustUser(id);
  bustAuthUser(id);
  return NextResponse.json({ user: updated });
}

export async function DELETE(req: NextRequest, { params }: { params: { id: string } }) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Admins only" }, { status: 403 });
  const id = Number(params.id);
  if (id === admin.id) return NextResponse.json({ error: "You can't delete your own account" }, { status: 400 });
  const db = await getDb();
  const target = (await db.get("SELECT id, email FROM users WHERE id = ?", id)) as { id: number; email: string } | undefined;
  if (!target) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const archived = await softDeleteUser(db, id, "admin", admin.email);
  await logAudit(db, {
    category: "admin",
    action: "admin.user.deleted",
    actorUserId: admin.id,
    actorEmail: admin.email,
    targetUserId: id,
    targetEmail: target.email,
    ...reqMeta(req),
    detail: `Archived ${SOFT_DELETE_DAYS}d; purgeAfter=${archived?.purgeAfter || ""}`,
  });
  bustUser(id);
  bustAuthUser(id);
  return NextResponse.json({ ok: true, retentionDays: SOFT_DELETE_DAYS });
}
