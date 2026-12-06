import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb, deleteUserCascade } from "@/lib/db";
import { getSessionUser, bustAuthUser, clearAuthCookie } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";

export const dynamic = "force-dynamic";
export const runtime = "edge";

// Account self-service: name, profile picture, password change.
// Email is intentionally NOT editable. Password change requires the current password.
export async function PATCH(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  const db = await getDb();
  const updates: string[] = [];
  const vals: any[] = [];

  // Display name
  if (body.name !== undefined) {
    const name = String(body.name).trim();
    if (name.length < 1 || name.length > 60) {
      return NextResponse.json({ error: "Name must be 1–60 characters" }, { status: 400 });
    }
    updates.push("name = ?");
    vals.push(name);
  }

  // Username for public /u/[username] profile
  if (body.username !== undefined) {
    if (body.username === "" || body.username === null) {
      updates.push("username = NULL");
    } else {
      const uname = String(body.username).trim().toLowerCase();
      if (!/^[a-z0-9_]{3,30}$/.test(uname))
        return NextResponse.json({ error: "Username: 3–30 chars, letters/numbers/underscore only" }, { status: 400 });
      const taken = await db.get("SELECT id FROM users WHERE LOWER(username) = ? AND id != ?", uname, user.id) as any;
      if (taken) return NextResponse.json({ error: "That username is already taken" }, { status: 409 });
      updates.push("username = ?");
      vals.push(uname);
    }
  }

  // Profile picture — data URI, already resized client-side to a small square
  if (body.pfp !== undefined) {
    if (body.pfp === null || body.pfp === "") {
      updates.push("pfp = NULL");
    } else {
      const pfp = String(body.pfp);
      if (!pfp.startsWith("data:image/") || pfp.length > 400000) {
        return NextResponse.json({ error: "Invalid or too-large picture" }, { status: 400 });
      }
      updates.push("pfp = ?");
      vals.push(pfp);
    }
  }

  // Password change — old password is always required
  if (body.newPassword) {
    const row = (await db.get("SELECT password_hash FROM users WHERE id = ?", user.id)) as any;
    if (!body.oldPassword || !bcrypt.compareSync(String(body.oldPassword), row?.password_hash || "")) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 403 });
    }
    if (String(body.newPassword).length < 6) {
      return NextResponse.json({ error: "New password must be at least 6 characters" }, { status: 400 });
    }
    updates.push("password_hash = ?");
    vals.push(bcrypt.hashSync(String(body.newPassword), 10));
  }

  if (!updates.length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  vals.push(user.id);
  await db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, ...vals);
  bustAuthUser(user.id);
  return NextResponse.json({ ok: true });
}

// Self-service Right to Erasure (DPDP Act 2023 Sec. 12 / Rules 2025 Rule 8)
export async function DELETE(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json().catch(() => ({}));
  if (String(body?.confirm || "").trim().toUpperCase() !== "DELETE") {
    return NextResponse.json({ error: "Type DELETE to confirm permanent account erasure" }, { status: 400 });
  }

  const db = await getDb();
  if (user.role === "admin") {
    const admins = (await db.get("SELECT COUNT(*) as c FROM users WHERE role = 'admin'")) as any;
    if (Number(admins?.c || 0) <= 1) {
      return NextResponse.json({ error: "Promote another admin before erasing the sole admin account" }, { status: 400 });
    }
  }

  await deleteUserCascade(db, user.id);
  bustUser(user.id);
  bustAuthUser(user.id);
  clearAuthCookie();
  return NextResponse.json({ ok: true, erased: true });
}
