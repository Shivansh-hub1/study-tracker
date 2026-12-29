import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { bustAuthUser, verifyUnsubscribeToken } from "@/lib/auth";
import { bustUser } from "@/lib/api-cache";
import { esc } from "@/lib/mailer";

export const dynamic = "force-dynamic";
export const runtime = "edge";

// RFC 8058 one-click unsubscribe: mail clients send POST directly without confirmation.
export async function POST(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  const userId = await verifyUnsubscribeToken(token);
  if (!userId) return NextResponse.json({ error: "Invalid unsubscribe link" }, { status: 400 });
  const db = await getDb();
  await db.run("UPDATE users SET emails_opt_out = 1 WHERE id = ?", userId);
  await db.run(
    "INSERT INTO dpdp_consent_logs (user_id, action, scope, detail, created_at) VALUES (?,?,?,?,?)",
    userId, "withdrawn", "study_emails", "One-click RFC 8058 unsubscribe", new Date().toISOString()
  ).catch(() => {});
  bustAuthUser(userId);
  bustUser(userId);

  const accept = req.headers.get("accept") || "";
  if (accept.includes("text/html")) {
    return new NextResponse(
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribed · FocusFlow</title></head><body style="font-family:system-ui,sans-serif;background:#111;color:#f4f4f5;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px;"><main style="max-width:420px;background:#1c1c1f;border:1px solid #2e2e34;border-radius:14px;padding:28px;text-align:center;"><h1 style="font-size:20px;margin:0 0 10px;">You&apos;re unsubscribed</h1><p style="color:#a1a1aa;font-size:14px;line-height:1.6;margin:0 0 18px;">Automated daily and weekly FocusFlow emails are now off for your account. You can re-enable them any time in Settings.</p><a href="/settings" style="display:inline-block;background:#6366f1;color:#fff;text-decoration:none;font-weight:600;padding:10px 18px;border-radius:10px;font-size:14px;">Open Settings</a></main></body></html>`,
      { headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
  return NextResponse.json({ ok: true });
}

// GET shows a confirm form so automated link scanners never accidentally unsubscribe users.
export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get("token") || "";
  const valid = (await verifyUnsubscribeToken(token)) !== null;
  if (!valid) {
    return new NextResponse(
      `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invalid link · FocusFlow</title></head><body style="font-family:system-ui,sans-serif;background:#111;color:#f4f4f5;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px;"><main style="max-width:420px;background:#1c1c1f;border:1px solid #2e2e34;border-radius:14px;padding:28px;text-align:center;"><h1 style="font-size:20px;margin:0 0 10px;">Invalid unsubscribe link</h1><p style="color:#a1a1aa;font-size:14px;margin:0;">You can manage email preferences directly in Settings.</p></main></body></html>`,
      { status: 400, headers: { "Content-Type": "text/html; charset=utf-8" } }
    );
  }
  return new NextResponse(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Unsubscribe · FocusFlow</title></head><body style="font-family:system-ui,sans-serif;background:#111;color:#f4f4f5;display:grid;place-items:center;min-height:100vh;margin:0;padding:20px;"><main style="max-width:420px;background:#1c1c1f;border:1px solid #2e2e34;border-radius:14px;padding:28px;text-align:center;"><h1 style="font-size:20px;margin:0 0 10px;">Unsubscribe from FocusFlow emails?</h1><p style="color:#a1a1aa;font-size:14px;line-height:1.6;margin:0 0 20px;">Turn off automated daily streak warnings and weekly digests for your account.</p><form method="POST" action="/api/unsubscribe?token=${esc(encodeURIComponent(token))}"><button type="submit" style="background:#ef4444;color:#fff;border:0;font-weight:600;padding:10px 20px;border-radius:10px;font-size:14px;cursor:pointer;">Confirm unsubscribe</button></form></main></body></html>`,
    { headers: { "Content-Type": "text/html; charset=utf-8" } }
  );
}
