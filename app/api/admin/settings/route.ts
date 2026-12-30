import { NextRequest, NextResponse } from "next/server";
import { getDb, featureOn, FEATURE_FLAG_KEYS } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";
import {
  DEFAULT_FOCUSIFY_BG,
  DEFAULT_THEME_ID,
  isValidFocusifyBg,
  isValidThemeId,
  normalizeFocusifyBg,
  normalizeThemeId,
} from "@/lib/themes";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const FEATURES: Record<string, string> = FEATURE_FLAG_KEYS;

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const entries = Object.entries(FEATURES);
  const [vals, dtRow, fbRow] = await Promise.all([
    Promise.all(entries.map(([, key]) => featureOn(db, key))),
    db.get("SELECT value FROM _meta WHERE key = 'default_theme'") as Promise<any>,
    db.get("SELECT value FROM _meta WHERE key = 'default_focusify_bg'") as Promise<any>,
  ]);
  const out: Record<string, boolean | string> = {};
  entries.forEach(([name], i) => { out[name] = vals[i]; });
  out.defaultTheme = dtRow?.value ? normalizeThemeId(dtRow.value) : DEFAULT_THEME_ID;
  out.defaultFocusifyBg = fbRow?.value ? normalizeFocusifyBg(fbRow.value) : DEFAULT_FOCUSIFY_BG;
  return NextResponse.json(out);
}

export async function POST(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json().catch(() => ({}));
  const db = await getDb();

  if ("defaultTheme" in body || "defaultFocusifyBg" in body) {
    const updated: string[] = [];
    if ("defaultTheme" in body) {
      if (!isValidThemeId(body.defaultTheme)) {
        return NextResponse.json({ error: "Invalid theme id" }, { status: 400 });
      }
      await db.run("INSERT OR REPLACE INTO _meta (key, value) VALUES ('default_theme', ?)", body.defaultTheme);
      updated.push(`defaultTheme=${body.defaultTheme}`);
    }
    if ("defaultFocusifyBg" in body) {
      if (!isValidFocusifyBg(body.defaultFocusifyBg)) {
        return NextResponse.json({ error: "Invalid Focusify backdrop id" }, { status: 400 });
      }
      await db.run("INSERT OR REPLACE INTO _meta (key, value) VALUES ('default_focusify_bg', ?)", body.defaultFocusifyBg);
      updated.push(`defaultFocusifyBg=${body.defaultFocusifyBg}`);
    }
    await logAudit(db, {
      category: "admin",
      action: "admin.default_theme.updated",
      actorUserId: admin.id,
      actorEmail: admin.email,
      ...reqMeta(req),
      detail: updated.join(", "),
    });
    return NextResponse.json({ ok: true, updated });
  }

  const { feature, value } = body;
  const key = FEATURES[feature];
  if (!key || typeof value !== "boolean") {
    return NextResponse.json({ error: `feature (${Object.keys(FEATURES).join("|")}) + value boolean required` }, { status: 400 });
  }
  await db.run("INSERT OR REPLACE INTO _meta (key, value) VALUES (?, ?)", key, value ? "1" : "0");
  await logAudit(db, {
    category: "admin",
    action: "admin.flag.toggled",
    actorUserId: admin.id,
    actorEmail: admin.email,
    ...reqMeta(req),
    detail: `${feature}=${value ? "on" : "off"}`,
  });
  return NextResponse.json({ ok: true, feature, value });
}
