import { NextRequest, NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { getDb } from "@/lib/db";
import { getSessionUser, bustAuthUser, clearAuthCookie, revokeAllSessions, signToken, setAuthCookie } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { softDeleteUser, SOFT_DELETE_DAYS } from "@/lib/soft-delete";
import { bustUser } from "@/lib/api-cache";
import { limit, tooMany } from "@/lib/rate-limit";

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

  // Profile picture — strict raster base64 data URI (no SVG)
  if (body.pfp !== undefined) {
    if (body.pfp === null || body.pfp === "") {
      updates.push("pfp = NULL");
    } else {
      const pfp = String(body.pfp);
      if (!/^data:image\/(jpeg|png|webp);base64,/.test(pfp) || pfp.length > 400000) {
        return NextResponse.json({ error: "Invalid or too-large picture (JPEG, PNG, or WebP only)" }, { status: 400 });
      }
      updates.push("pfp = ?");
      vals.push(pfp);
    }
  }

  // Password change — old password is always required and rate-limited
  let nextToken: string | null = null;
  if (body.newPassword) {
    if (!(await limit(`acct-pw:${user.id}`, 10, 900))) return tooMany(900);
    const oldPw = String(body.oldPassword || "");
    const newPw = String(body.newPassword);
    if (!oldPw || oldPw.length > 128) {
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 403 });
    }
    const row = (await db.get("SELECT password_hash FROM users WHERE id = ?", user.id)) as any;
    // compareSync/hashSync: bcryptjs async calls setImmediate, unsupported in Edge runtime.
    if (!bcrypt.compareSync(oldPw, row?.password_hash || "")) {
      await logAudit(db, { category: "auth", action: "auth.password.fail", actorUserId: user.id, actorEmail: user.email, status: "fail", ...reqMeta(req), detail: "Wrong current password" });
      return NextResponse.json({ error: "Current password is incorrect" }, { status: 403 });
    }
    if (newPw.length < 6 || newPw.length > 128) {
      return NextResponse.json({ error: "New password must be 6–128 characters" }, { status: 400 });
    }
    updates.push("password_hash = ?");
    vals.push(bcrypt.hashSync(newPw, 10));
    updates.push("token_version = token_version + 1");
  }

  if (!updates.length) return NextResponse.json({ error: "Nothing to update" }, { status: 400 });

  vals.push(user.id);
  try {
    await db.run(`UPDATE users SET ${updates.join(", ")} WHERE id = ?`, ...vals);
  } catch (e: any) {
    if (/unique/i.test(String(e?.message || ""))) {
      return NextResponse.json({ error: "That username is already taken" }, { status: 409 });
    }
    throw e;
  }
  bustAuthUser(user.id);
  if (body.newPassword) {
    await revokeAllSessions(db, user.id);
    nextToken = await signToken(user.id);
    setAuthCookie(nextToken);
    await logAudit(db, { category: "auth", action: "auth.password.changed", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req) });
  } else {
    const fields = Object.keys(body).filter((k) => ["name", "username", "pfp"].includes(k)).join(", ");
    await logAudit(db, { category: "account", action: "account.updated", actorUserId: user.id, actorEmail: user.email, ...reqMeta(req), detail: `fields=${fields}` });
  }
  return NextResponse.json(nextToken ? { ok: true, token: nextToken } : { ok: true });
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

  const archived = await softDeleteUser(db, user.id, "self", user.email);
  await logAudit(db, {
    category: "account",
    action: "account.deleted.self",
    actorUserId: user.id,
    actorEmail: user.email,
    targetUserId: user.id,
    targetEmail: user.email,
    ...reqMeta(req),
    detail: `Archived ${SOFT_DELETE_DAYS}d; purgeAfter=${archived?.purgeAfter || ""}`,
  });
  bustUser(user.id);
  bustAuthUser(user.id);
  clearAuthCookie();
  return NextResponse.json({ ok: true, erased: true, retentionDays: SOFT_DELETE_DAYS });
}
