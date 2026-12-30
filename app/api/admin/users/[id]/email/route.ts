import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getAdminUser, signUnsubscribeToken } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import { getUserEmailContext } from "@/lib/email-ctx";
import { renderTemplate, sendRaw, mailConfigured, EMAIL_TEMPLATE_IDS, EmailTemplateId } from "@/lib/mailer";

export const dynamic = "force-dynamic";
export const runtime = "edge";

/*
 * Admin email tool — preview (GET) and send (POST) any template to any user.
 * GET  /api/admin/users/[id]/email?template=streak[&subject=&body= for custom]
 * POST /api/admin/users/[id]/email  { template, subject?, body? }
 * Users with emails disabled (emails_opt_out) are protected from sends.
 */

async function resolve(req: NextRequest, idStr: string) {
  const admin = await getAdminUser();
  if (!admin) return { err: NextResponse.json({ error: "Admins only" }, { status: 403 }) };
  const id = Number(idStr);
  if (!Number.isInteger(id) || id <= 0) return { err: NextResponse.json({ error: "Bad id" }, { status: 400 }) };

  const sp = req.nextUrl.searchParams;
  const body = req.method === "POST" ? await req.json().catch(() => ({})) : {};
  const template = (req.method === "POST" ? body.template : sp.get("template")) as EmailTemplateId;
  if (!EMAIL_TEMPLATE_IDS.includes(template)) {
    return { err: NextResponse.json({ error: `template must be one of: ${EMAIL_TEMPLATE_IDS.join(", ")}` }, { status: 400 }) };
  }
  const customSubject = req.method === "POST" ? body.subject : sp.get("subject") || "";
  const customBody = req.method === "POST" ? body.body : sp.get("body") || "";
  if (template === "custom" && req.method === "POST" && (!String(customSubject || "").trim() || !String(customBody || "").trim())) {
    return { err: NextResponse.json({ error: "Custom emails need both a subject and a body" }, { status: 400 }) };
  }

  const db = await getDb();
  const ctx = await getUserEmailContext(db, id);
  if (!ctx) return { err: NextResponse.json({ error: "User not found" }, { status: 404 }) };

  // templates that need live data the user doesn't have
  if (template === "streak" && ctx.streak === 0) {
    return { err: NextResponse.json({ error: "This user has no active streak — try the 'Come back' template instead" }, { status: 400 }) };
  }
  if (template === "progress" && ctx.studiedMin === 0) {
    return { err: NextResponse.json({ error: "This user hasn't studied anything today — the recap would show 0m" }, { status: 400 }) };
  }

  return { admin, db, ctx, template, customSubject: String(customSubject || ""), customBody: String(customBody || "") };
}

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await resolve(req, params.id);
  if (r.err) return r.err;
  const { db, ctx, template, customSubject, customBody } = r as any;
  const rendered = renderTemplate(template, {
    name: ctx.name,
    studiedMin: ctx.studiedMin,
    streak: ctx.streak,
    freezeStock: ctx.freezeStock,
    customSubject,
    customBody,
  });
  return NextResponse.json({
    ...rendered,
    to: ctx.email,
    emailsOptOut: ctx.emailsOptOut,
    mailConfigured: mailConfigured(),
  });
}

export async function POST(req: NextRequest, { params }: { params: { id: string } }) {
  const r = await resolve(req, params.id);
  if (r.err) return r.err;
  const { db, ctx, template, customSubject, customBody } = r as any;

  if (ctx.emailsOptOut) {
    return NextResponse.json({ error: "Emails are disabled for this user — enable them in Edit first" }, { status: 400 });
  }
  if (!mailConfigured()) {
    return NextResponse.json({ error: "Email sending is not configured (set RESEND_API_KEY or SMTP_HOST / SMTP_USER / SMTP_PASS)" }, { status: 400 });
  }

  const baseUrl = (process.env.NEXT_PUBLIC_SITE_URL || "https://shivanshdev.qzz.io").replace(/\/$/, "");
  const unsubUrl = `${baseUrl}/api/unsubscribe?token=${encodeURIComponent(await signUnsubscribeToken(ctx.id))}`;
  const rendered = renderTemplate(template, {
    name: ctx.name,
    studiedMin: ctx.studiedMin,
    streak: ctx.streak,
    freezeStock: ctx.freezeStock,
    customSubject,
    customBody,
    unsubscribeUrl: unsubUrl,
  });
  try {
    await sendRaw(ctx.email, rendered.subject, rendered.html, rendered.text, unsubUrl);
  } catch (e: any) {
    console.error("[admin] email send failed", e);
    return NextResponse.json({ error: "Send failed — check email settings and server logs" }, { status: 502 });
  }
  await logAudit(db, { category: "admin", action: "admin.email.sent", actorUserId: r.admin.id, actorEmail: r.admin.email, targetUserId: ctx.id, targetEmail: ctx.email, ...reqMeta(req), detail: `template=${template}` });
  return NextResponse.json({ ok: true, to: ctx.email, subject: rendered.subject });
}
