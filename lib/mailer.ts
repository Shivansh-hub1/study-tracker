import { CANONICAL_SITE_URL } from "./seo";

/*
 * FocusFlow mailer — Resend HTTP API (Edge/Cloudflare) with SMTP fallback (Node).
 * If neither RESEND_API_KEY nor SMTP env vars are set, sending is a no-op.
 *
 * Env vars:
 *   RESEND_API_KEY  re_... API key (used first; works on Cloudflare Workers)
 *   MAIL_FROM       default "FocusFlow <no-reply@devshivansh.in>" (verified Resend domain)
 *   SMTP_HOST       optional Node fallback SMTP host
 *   SMTP_PORT       default 465 (587 = STARTTLS)
 *   SMTP_USER       optional Node fallback SMTP username
 *   SMTP_PASS       optional Node fallback SMTP password
 */

const DEFAULT_FROM_EMAIL = "no-reply@devshivansh.in";

function fromAddr(): string {
  return (process.env.MAIL_FROM || `FocusFlow <${DEFAULT_FROM_EMAIL}>`).trim();
}

export function parseMailbox(raw: string): { email: string; name?: string } {
  const s = String(raw || "").trim();
  const m = s.match(/^(.*?)<([^>]+)>$/);
  if (m) {
    const name = m[1].trim().replace(/^["']|["']$/g, "");
    return name ? { email: m[2].trim(), name } : { email: m[2].trim() };
  }
  return { email: s || DEFAULT_FROM_EMAIL };
}

function unsubEmail(from: string): string {
  return parseMailbox(from).email || DEFAULT_FROM_EMAIL;
}

let cachedTransport: any = null;
let cachedTransportKey = "";

async function transport() {
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  const port = Number(process.env.SMTP_PORT) || 465;
  const key = `${SMTP_HOST}:${port}:${SMTP_USER}:${SMTP_PASS}`;
  if (cachedTransport && cachedTransportKey === key) return cachedTransport;
  try {
    const nodemailer = (await import("nodemailer")).default;
    cachedTransport = nodemailer.createTransport({
      host: SMTP_HOST,
      port,
      secure: port === 465,
      pool: true,
      maxConnections: 3,
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
    cachedTransportKey = key;
    return cachedTransport;
  } catch {
    return null;
  }
}

export function mailConfigured(): boolean {
  if (process.env.RESEND_API_KEY) return true;
  const { SMTP_HOST, SMTP_USER, SMTP_PASS } = process.env;
  return !!(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

async function send(to: string, subject: string, html: string, text: string, unsubscribeUrl?: string): Promise<boolean> {
  const from = fromAddr();
  const mailto = `mailto:${unsubEmail(from)}?subject=unsubscribe`;
  const headers: Record<string, string> = unsubscribeUrl
    ? {
        "List-Unsubscribe": `<${unsubscribeUrl}>, <${mailto}>`,
        "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
      }
    : { "List-Unsubscribe": `<${mailto}>` };
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${resendKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to, subject, html, text, headers }),
    });
    if (!res.ok) throw new Error(`Resend error ${res.status}: ${await res.text()}`);
    return true;
  }
  const t = await transport();
  if (!t) {
    console.log(`[mailer] not configured — would send "${subject}" to ${to}`);
    return false;
  }
  await t.sendMail({ from, to, subject, html, text, headers });
  return true;
}

/** Low-level send for admin-composed emails (subject/html/text pre-rendered). */
export async function sendRaw(to: string, subject: string, html: string, text: string, unsubscribeUrl?: string): Promise<boolean> {
  return send(to, subject, html, text, unsubscribeUrl);
}

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || CANONICAL_SITE_URL).replace(/\/$/, "");
}

function siteHost(): string {
  return siteUrl().replace(/^https?:\/\//i, "").replace(/\/.*$/, "");
}

function fmtMinutes(min: number): string {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (h && m) return `${h}h ${m}m`;
  if (h) return `${h}h`;
  return `${m}m`;
}

export function esc(s: string): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export type EmailTemplateId = "welcome" | "streak" | "progress" | "feedback" | "comeback" | "custom" | "digest";
export const EMAIL_TEMPLATE_IDS: EmailTemplateId[] = ["welcome", "streak", "progress", "feedback", "comeback", "custom"];

const FONT_STACK = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
const PREHEADER_PAD = "&zwnj;&nbsp;".repeat(28);

/* ---------- shared dark-mode-safe editorial HTML layout ---------- */
function layout(opts: {
  preheader: string;
  eyebrow: string;
  heading: string;
  body: string;
  ctaText?: string;
  ctaUrl?: string;
  ctaBg?: string;
  footnote?: string;
  unsubscribeUrl?: string;
}): string {
  const base = siteUrl();
  const host = siteHost();
  const privacyEmail = "privacy@devshivansh.in";
  const btnBg = opts.ctaBg || "#18181b";
  const unsubFooter = opts.unsubscribeUrl
    ? `<a href="${esc(opts.unsubscribeUrl)}" style="color:#52525b;text-decoration:underline;">Unsubscribe</a> &nbsp;&middot;&nbsp; <a href="${esc(base)}/settings" style="color:#52525b;text-decoration:underline;">Email preferences</a>`
    : `<a href="${esc(base)}/settings" style="color:#52525b;text-decoration:underline;">Manage email preferences</a>`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <meta name="color-scheme" content="light dark" />
  <meta name="supported-color-schemes" content="light dark" />
  <title>${esc(opts.heading)}</title>
  <style>
    :root { color-scheme: light dark; supported-color-schemes: light dark; }
    body, table, td { font-family: ${FONT_STACK}; }
    @media (max-width: 600px) {
      .ff-wrap { padding: 20px 12px !important; }
      .ff-card { padding: 28px 22px !important; border-radius: 12px !important; }
      .ff-h1 { font-size: 22px !important; }
      .ff-stat-val { font-size: 20px !important; }
      .ff-cta { display: block !important; width: 100% !important; box-sizing: border-box !important; }
    }
    @media (prefers-color-scheme: dark) {
      .ff-bg { background-color: #111113 !important; }
      .ff-card { background-color: #1a1a1d !important; border-color: #2c2c31 !important; }
      .ff-h1, .ff-strong, .ff-stat-val, .ff-wordmark { color: #f4f4f5 !important; }
      .ff-copy { color: #c4c4cc !important; }
      .ff-muted, .ff-footer, .ff-footer a { color: #8c8c96 !important; }
      .ff-rule { border-color: #2c2c31 !important; }
      .ff-eyebrow { color: #60a5fa !important; }
      .ff-cta-default { background-color: #2e8cff !important; color: #ffffff !important; }
      .ff-callout { background-color: #222226 !important; border-color: #34343b !important; }
    }
  </style>
</head>
<body class="ff-bg" style="margin:0;padding:0;background-color:#f4f4f5;color:#18181b;-webkit-text-size-adjust:100%;-ms-text-size-adjust:100%;">
  <div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all;">${esc(opts.preheader)}${PREHEADER_PAD}</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ff-bg" style="background-color:#f4f4f5;">
    <tr>
      <td align="center" class="ff-wrap" style="padding:36px 16px 40px;">
        <!--[if mso]><table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
        <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;width:100%;">
          <tr>
            <td style="padding:0 4px 18px;">
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td align="left" style="vertical-align:middle;">
                    <a href="${esc(base)}" class="ff-wordmark" style="text-decoration:none;color:#18181b;font-size:15px;font-weight:700;letter-spacing:-0.02em;">
                      <span style="display:inline-block;width:9px;height:9px;border-radius:999px;background-color:#2e8cff;vertical-align:middle;margin-right:7px;"></span>FocusFlow
                    </a>
                  </td>
                  <td align="right" style="vertical-align:middle;">
                    <a href="${esc(base)}" class="ff-muted" style="text-decoration:none;color:#71717a;font-size:12px;">${esc(host)}</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>
          <tr>
            <td class="ff-card" style="background-color:#ffffff;border:1px solid #e4e4e7;border-radius:14px;padding:38px 36px;">
              <div class="ff-eyebrow" style="margin:0 0 10px;font-size:11px;font-weight:700;letter-spacing:0.09em;text-transform:uppercase;color:#0075de;">${esc(opts.eyebrow)}</div>
              <h1 class="ff-h1" style="margin:0 0 18px;font-size:25px;line-height:1.25;font-weight:700;letter-spacing:-0.025em;color:#09090b;">${esc(opts.heading)}</h1>
              ${opts.body}
              ${opts.ctaText && opts.ctaUrl ? `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-top:26px;width:100%;">
                <tr>
                  <td align="left">
                    <a href="${esc(opts.ctaUrl)}" class="ff-cta${opts.ctaBg ? "" : " ff-cta-default"}" style="display:inline-block;background-color:${btnBg};color:#ffffff;text-decoration:none;font-size:14.5px;font-weight:600;line-height:1;border-radius:9px;padding:14px 24px;text-align:center;">${esc(opts.ctaText)}</a>
                  </td>
                </tr>
              </table>` : ""}
              ${opts.footnote ? `<div class="ff-muted ff-rule" style="margin-top:22px;padding-top:16px;border-top:1px solid #f0f0f2;font-size:12.5px;line-height:1.6;color:#71717a;">${opts.footnote}</div>` : ""}
            </td>
          </tr>
          <tr>
            <td class="ff-footer" style="padding:20px 6px 0;text-align:center;color:#71717a;font-size:12px;line-height:1.65;">
              FocusFlow &nbsp;&middot;&nbsp; <a href="${esc(base)}" style="color:#52525b;text-decoration:none;">${esc(host)}</a><br />
              ${unsubFooter}<br />
              <span style="color:#a1a1aa;">Privacy &amp; support: <a href="mailto:${esc(privacyEmail)}" style="color:#71717a;text-decoration:none;">${esc(privacyEmail)}</a></span>
            </td>
          </tr>
        </table>
        <!--[if mso]></td></tr></table><![endif]-->
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function stepRow(num: string, title: string, desc: string, isLast = false): string {
  const border = isLast ? "" : "border-bottom:1px solid #e4e4e7;";
  return `<tr>
    <td class="ff-rule" style="padding:13px 0;${border}vertical-align:top;width:30px;font-size:12px;font-weight:700;color:#2e8cff;font-variant-numeric:tabular-nums;">${num}</td>
    <td class="ff-rule" style="padding:13px 0;${border}vertical-align:top;">
      <div class="ff-strong" style="font-size:14.5px;font-weight:600;color:#09090b;margin:0 0 2px;">${title}</div>
      <div class="ff-muted" style="font-size:13.5px;line-height:1.5;color:#52525b;">${desc}</div>
    </td>
  </tr>`;
}

function statCell(value: string, label: string, sub?: string, align = "left"): string {
  return `<td style="padding:14px 10px 14px 0;vertical-align:top;text-align:${align};">
    <div class="ff-stat-val" style="font-size:22px;font-weight:700;letter-spacing:-0.02em;color:#09090b;font-variant-numeric:tabular-nums;line-height:1.2;">${value}</div>
    ${sub ? `<div class="ff-muted" style="font-size:12.5px;font-weight:600;color:#52525b;margin-top:2px;">${sub}</div>` : ""}
    <div class="ff-muted" style="font-size:11px;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:#71717a;margin-top:4px;">${label}</div>
  </td>`;
}

/* ---------- template renderer (single source of truth) ---------- */
export function renderTemplate(
  kind: EmailTemplateId,
  ctx: {
    name: string;
    studiedMin?: number;
    streak?: number;
    freezeStock?: number;
    customSubject?: string;
    customBody?: string;
    weekMin?: number;
    prevWeekMin?: number;
    sessions?: number;
    bestDay?: string;
    bestDayMin?: number;
    topSubject?: string;
    topSubjectMin?: number;
    unsubscribeUrl?: string;
  }
): { subject: string; html: string; text: string } {
  const first = String(ctx.name || "").trim().split(/\s+/)[0] || "there";
  const base = siteUrl();
  const host = siteHost();
  const timerUrl = `${base}/timer`;
  const unsubLine = ctx.unsubscribeUrl
    ? `\nUnsubscribe: ${ctx.unsubscribeUrl}`
    : `\nManage email preferences: ${base}/settings`;

  if (kind === "welcome") {
    const html = layout({
      preheader: "Your FocusFlow workspace is ready — set up your subjects and start your first session.",
      eyebrow: "Welcome",
      heading: `Glad you're here, ${first}.`,
      body: `<p class="ff-copy" style="margin:0 0 18px;color:#3f3f46;font-size:15px;line-height:1.65;">
        Your FocusFlow workspace is ready. Three quick steps get everything working smoothly:
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ff-rule" style="border-top:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;margin:0 0 18px;">
        ${stepRow("01", "Add your subjects", "Every timer session rolls up cleanly into per-subject progress and charts.")}
        ${stepRow("02", "Run your first focus block", "Choose Pomodoro, countdown, or stopwatch — works even when you switch tabs.")}
        ${stepRow("03", "Keep the chain alive", "One short daily session holds your streak; streak freezes cover rest days.", true)}
      </table>
      <p class="ff-muted" style="margin:0;color:#52525b;font-size:14px;line-height:1.6;">
        If you opted into study emails, we'll send a brief evening check-in and a Sunday digest. Turn them off anytime in one click.
      </p>`,
      ctaText: "Start your first session",
      ctaUrl: timerUrl,
      unsubscribeUrl: ctx.unsubscribeUrl,
    });
    const text = `Welcome to FocusFlow, ${first}.

Your workspace is ready. Three quick steps:
01. Add your subjects — every session rolls up into subject stats.
02. Run your first focus block — Pomodoro, countdown, or stopwatch.
03. Keep the chain alive — one daily session holds your streak.

Start your first session: ${timerUrl}

— FocusFlow (${host})${unsubLine}`;
    return { subject: "Welcome to FocusFlow", html, text };
  }

  if (kind === "progress") {
    const studiedMin = ctx.studiedMin || 0;
    const streak = ctx.streak || 0;
    const html = layout({
      preheader: `${fmtMinutes(studiedMin)} focused today. Your ${streak}-day streak is locked in.`,
      eyebrow: "Daily recap",
      heading: `Strong session today, ${first}.`,
      body: `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ff-rule" style="border-top:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;margin:4px 0 20px;">
        <tr>
          ${statCell(fmtMinutes(studiedMin), "Focused today")}
          ${statCell(`${streak} day${streak === 1 ? "" : "s"}`, "Current streak")}
        </tr>
      </table>
      <p class="ff-copy" style="margin:0;color:#3f3f46;font-size:15px;line-height:1.65;">
        Your streak is safe through midnight. Wrap up for the evening or log one more short block — both move the needle.
      </p>`,
      ctaText: "Open dashboard",
      ctaUrl: `${base}/dashboard`,
      unsubscribeUrl: ctx.unsubscribeUrl,
    });
    const text = `Strong session today, ${first}.

Focused today: ${fmtMinutes(studiedMin)}
Current streak: ${streak} day${streak === 1 ? "" : "s"}

Your streak is safe through midnight.
Open dashboard: ${base}/dashboard

— FocusFlow (${host})${unsubLine}`;
    return { subject: `${fmtMinutes(studiedMin)} focused — ${streak}-day streak safe`, html, text };
  }

  if (kind === "streak") {
    const streak = ctx.streak || 0;
    const freezeStock = ctx.freezeStock || 0;
    const freezeCallout = freezeStock > 0
      ? `<div class="ff-callout ff-rule" style="margin:18px 0 0;padding:14px 16px;background-color:#f8fafc;border:1px solid #e4e4e7;border-radius:10px;font-size:13.5px;line-height:1.55;color:#3f3f46;">
          <strong class="ff-strong" style="color:#09090b;">Need a rest day?</strong> You have ${freezeStock} streak freeze${freezeStock === 1 ? "" : "s"} ready in your dashboard. Activate one before midnight to protect your streak.
        </div>`
      : "";
    const html = layout({
      preheader: `Your ${streak}-day streak resets at midnight — a 15-minute block keeps it alive.`,
      eyebrow: "Streak reminder",
      heading: `${first}, your ${streak}-day streak resets tonight.`,
      body: `<p class="ff-copy" style="margin:0 0 14px;color:#3f3f46;font-size:15px;line-height:1.65;">
        No study session has been logged yet today. One <strong class="ff-strong" style="color:#09090b;">15-minute focus block</strong> before midnight is enough to keep your streak intact.
      </p>${freezeCallout}`,
      ctaText: "Start a 15-min session",
      ctaUrl: timerUrl,
      ctaBg: "#dc2626",
      unsubscribeUrl: ctx.unsubscribeUrl,
    });
    const text = `${first}, your ${streak}-day streak resets tonight.

No study session has been logged yet today. One 15-minute focus block keeps the chain alive:
${timerUrl}
${freezeStock > 0 ? `\nNeed a rest day? You have ${freezeStock} streak freeze${freezeStock === 1 ? "" : "s"} available on your dashboard.\n` : ""}
— FocusFlow (${host})${unsubLine}`;
    return { subject: `Reminder: your ${streak}-day streak resets tonight`, html, text };
  }

  if (kind === "feedback") {
    const html = layout({
      preheader: "Quick question — what is working well in FocusFlow, and what should we fix?",
      eyebrow: "Quick check-in",
      heading: `How is FocusFlow working for you, ${first}?`,
      body: `<p class="ff-copy" style="margin:0 0 16px;color:#3f3f46;font-size:15px;line-height:1.65;">
        Reply directly to this email with a line or two — I read every message personally:
      </p>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ff-rule" style="border-top:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;margin:0 0 16px;">
        ${stepRow("01", "Consistency", "Is the daily streak actually helping you sit down and study?")}
        ${stepRow("02", "Friction", "Anything confusing, slow, or annoying on desktop or mobile?")}
        ${stepRow("03", "Missing pieces", "One feature that would make FocusFlow noticeably more useful?", true)}
      </table>`,
      ctaText: "Open your dashboard",
      ctaUrl: `${base}/dashboard`,
      unsubscribeUrl: ctx.unsubscribeUrl,
    });
    const text = `How is FocusFlow working for you, ${first}?

Reply directly to this email — I read every message:
01. Is the daily streak helping you study?
02. Anything confusing, slow, or annoying?
03. One feature you wish existed?

Dashboard: ${base}/dashboard

— FocusFlow (${host})${unsubLine}`;
    return { subject: "Quick question about FocusFlow", html, text };
  }

  if (kind === "comeback") {
    const html = layout({
      preheader: "Even ten quiet minutes restarts the habit.",
      eyebrow: "Check-in",
      heading: `Ready for a fresh block, ${first}?`,
      body: `<p class="ff-copy" style="margin:0 0 14px;color:#3f3f46;font-size:15px;line-height:1.65;">
        It's been a few days since your last session. No pressure — schedules get busy.
      </p>
      <p class="ff-copy" style="margin:0;color:#3f3f46;font-size:15px;line-height:1.65;">
        Your subjects and goals are right where you left them. A single <strong class="ff-strong" style="color:#09090b;">10-minute review</strong> restarts the momentum.
      </p>`,
      ctaText: "Resume studying",
      ctaUrl: timerUrl,
      unsubscribeUrl: ctx.unsubscribeUrl,
    });
    const text = `Ready for a fresh block, ${first}?

It's been a few days since your last session. Your subjects and goals are waiting — even 10 minutes restarts the momentum:
${timerUrl}

— FocusFlow (${host})${unsubLine}`;
    return { subject: "Pick up where you left off on FocusFlow", html, text };
  }

  if (kind === "digest") {
    const weekMin = ctx.weekMin || 0;
    const prevMin = ctx.prevWeekMin || 0;
    const diff = weekMin - prevMin;
    const diffTxt = prevMin === 0
      ? "First tracked week"
      : `${diff >= 0 ? "+" : "-"}${fmtMinutes(Math.abs(diff))} vs previous week`;
    const diffColor = prevMin === 0 ? "#71717a" : diff >= 0 ? "#059669" : "#dc2626";

    if (weekMin === 0) {
      const html = layout({
        preheader: "A quiet week — one 15-minute block resets your momentum.",
        eyebrow: "Weekly digest",
        heading: `A quiet week, ${first}.`,
        body: `<p class="ff-copy" style="margin:0 0 14px;color:#3f3f46;font-size:15px;line-height:1.65;">
          No sessions were logged in the last 7 days. Next week starts fresh — one 15-minute session gets the streak rolling again.
        </p>`,
        ctaText: "Start a session",
        ctaUrl: timerUrl,
        unsubscribeUrl: ctx.unsubscribeUrl,
      });
      const text = `Weekly digest — a quiet week, ${first}.

No sessions logged in the last 7 days. Start fresh with one 15-minute block:
${timerUrl}

— FocusFlow (${host})${unsubLine}`;
      return { subject: "Your week on FocusFlow: a fresh start", html, text };
    }

    const html = layout({
      preheader: `${fmtMinutes(weekMin)} focused across ${ctx.sessions ?? 0} sessions this week.`,
      eyebrow: "Weekly digest",
      heading: `${fmtMinutes(weekMin)} of deep work this week.`,
      body: `<div style="margin:0 0 16px;font-size:13px;font-weight:600;color:${diffColor};">${esc(diffTxt)}</div>
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="ff-rule" style="border-top:1px solid #e4e4e7;border-bottom:1px solid #e4e4e7;margin:0 0 20px;">
        <tr>
          ${statCell(fmtMinutes(weekMin), "Total focus")}
          ${statCell(String(ctx.sessions ?? 0), "Sessions")}
        </tr>
        <tr>
          ${statCell(ctx.bestDay ? esc(ctx.bestDay) : "—", "Best day", ctx.bestDay ? fmtMinutes(ctx.bestDayMin || 0) : undefined)}
          ${statCell(ctx.topSubject ? esc(ctx.topSubject) : "—", "Top subject", ctx.topSubject ? fmtMinutes(ctx.topSubjectMin || 0) : undefined)}
        </tr>
      </table>
      <p class="ff-copy" style="margin:0;color:#3f3f46;font-size:15px;line-height:1.65;">
        ${ctx.streak
          ? `Your streak stands at <strong class="ff-strong" style="color:#09090b;">${ctx.streak} day${ctx.streak === 1 ? "" : "s"}</strong>. Keep showing up for one block a day.`
          : "Start a new streak this week — one focused session a day is enough."}
      </p>`,
      ctaText: "View full analytics",
      ctaUrl: `${base}/progress`,
      unsubscribeUrl: ctx.unsubscribeUrl,
    });
    const text = `Your week on FocusFlow, ${first}:

Total focus: ${fmtMinutes(weekMin)} across ${ctx.sessions ?? 0} sessions
${diffTxt}
Best day: ${ctx.bestDay ? `${ctx.bestDay} (${fmtMinutes(ctx.bestDayMin || 0)})` : "—"}
Top subject: ${ctx.topSubject ? `${ctx.topSubject} (${fmtMinutes(ctx.topSubjectMin || 0)})` : "—"}${ctx.streak ? `\nStreak: ${ctx.streak} day${ctx.streak === 1 ? "" : "s"}` : ""}

Full analytics: ${base}/progress

— FocusFlow (${host})${unsubLine}`;
    return { subject: `Weekly digest: ${fmtMinutes(weekMin)} focused`, html, text };
  }

  // custom (admin-composed)
  const subject = (ctx.customSubject || "A note from FocusFlow").trim();
  const bodyText = (ctx.customBody || "").trim();
  const paragraphs = bodyText
    .split(/\n{2,}/)
    .map((p) => `<p class="ff-copy" style="margin:0 0 14px;color:#3f3f46;font-size:15px;line-height:1.65;">${esc(p).replace(/\n/g, "<br />")}</p>`)
    .join("");
  const html = layout({
    preheader: bodyText.slice(0, 120) || subject,
    eyebrow: "FocusFlow update",
    heading: subject,
    body: paragraphs || `<p class="ff-copy" style="margin:0;color:#3f3f46;font-size:15px;line-height:1.65;">(no content)</p>`,
    ctaText: "Open FocusFlow",
    ctaUrl: `${base}/dashboard`,
    unsubscribeUrl: ctx.unsubscribeUrl,
  });
  const text = `${subject}

${bodyText}

Open FocusFlow: ${base}/dashboard

— FocusFlow (${host})${unsubLine}`;
  return { subject, html, text };
}

/* ---------- automated sends (cron + signup) ---------- */
export async function sendWelcome(to: string, name: string, unsubscribeUrl?: string): Promise<boolean> {
  const r = renderTemplate("welcome", { name, unsubscribeUrl });
  return send(to, r.subject, r.html, r.text, unsubscribeUrl);
}

export async function sendDaily(opts: {
  to: string;
  name: string;
  studiedMin: number;
  streak: number;
  atRisk: boolean;
  frozenToday: boolean;
  freezeStock: number;
  unsubscribeUrl?: string;
}): Promise<boolean> {
  if (opts.studiedMin === 0 && opts.frozenToday) return false;
  const kind: EmailTemplateId = opts.studiedMin > 0 ? "progress" : "streak";
  const r = renderTemplate(kind, {
    name: opts.name,
    studiedMin: opts.studiedMin,
    streak: opts.streak,
    freezeStock: opts.freezeStock,
    unsubscribeUrl: opts.unsubscribeUrl,
  });
  return send(opts.to, r.subject, r.html, r.text, opts.unsubscribeUrl);
}

/* ---------- password reset ---------- */
export async function sendPasswordReset(to: string, name: string, resetUrl: string): Promise<boolean> {
  const first = String(name || "").trim().split(/\s+/)[0] || "there";
  const host = siteHost();
  const html = layout({
    preheader: "Reset your FocusFlow password. This single-use link expires in 60 minutes.",
    eyebrow: "Security",
    heading: `Reset your password, ${first}`,
    body: `<p class="ff-copy" style="margin:0 0 14px;color:#3f3f46;font-size:15px;line-height:1.65;">
      We received a request to reset the password for your FocusFlow account. Use the button below to choose a new one.
    </p>
    <p class="ff-copy" style="margin:0;color:#3f3f46;font-size:14.5px;line-height:1.65;">
      This link expires in <strong class="ff-strong" style="color:#09090b;">60 minutes</strong> and works once. If you didn't request it, you can ignore this email — your password will stay unchanged.
    </p>`,
    ctaText: "Reset password",
    ctaUrl: resetUrl,
    footnote: `If the button doesn't open, paste this link into your browser:<br /><a href="${esc(resetUrl)}" style="color:#2e8cff;word-break:break-all;">${esc(resetUrl)}</a>`,
  });
  const text = `Reset your FocusFlow password, ${first}

Open this single-use link (expires in 60 minutes):
${resetUrl}

If you didn't request this, ignore this email — your password stays unchanged.

— FocusFlow (${host})`;
  return send(to, "Reset your FocusFlow password", html, text);
}

/* ---------- admin OTP login ---------- */
export async function sendAdminOtp(to: string, name: string, code: string): Promise<boolean> {
  const first = String(name || "").trim().split(/\s+/)[0] || "Admin";
  const host = siteHost();
  const html = layout({
    preheader: `Your FocusFlow admin sign-in code is ${code}. Expires in 5 minutes.`,
    eyebrow: "Admin Security",
    heading: `Your admin OTP, ${first}`,
    body: `<p class="ff-copy" style="margin:0 0 18px;color:#3f3f46;font-size:15px;line-height:1.65;">
      Use this one-time verification code to sign in to your FocusFlow admin account:
    </p>
    <div class="ff-callout ff-rule" style="padding:18px 20px;border-radius:12px;background-color:#f4f4f5;border:1px solid #e4e4e7;text-align:center;margin:0 0 18px;">
      <div class="ff-strong" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:32px;font-weight:700;letter-spacing:8px;color:#09090b;">${esc(code)}</div>
    </div>
    <p class="ff-muted" style="margin:0;color:#52525b;font-size:13.5px;line-height:1.6;">
      This code expires in <strong class="ff-strong" style="color:#09090b;">5 minutes</strong> and works once. Never share it with anyone.
    </p>`,
  });
  const text = `Your FocusFlow admin sign-in code: ${code}\n\nThis code expires in 5 minutes and works once. If you didn't request it, ignore this email.\n\n— FocusFlow (${host})`;
  return send(to, `${code} is your FocusFlow admin code`, html, text);
}
