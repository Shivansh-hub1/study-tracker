import { NextRequest, NextResponse } from "next/server";
import { getDb, featureOn, FEATURE_FLAG_KEYS } from "@/lib/db";
import { getAdminUser } from "@/lib/auth";
import { logAudit, reqMeta } from "@/lib/audit";

export const dynamic = "force-dynamic";
export const runtime = "edge";

const FEATURES: Record<string, string> = FEATURE_FLAG_KEYS;

export async function GET() {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const db = await getDb();
  const entries = Object.entries(FEATURES);
  const vals = await Promise.all(entries.map(([, key]) => featureOn(db, key)));
  const out: Record<string, boolean> = {};
  entries.forEach(([name], i) => { out[name] = vals[i]; });
  return NextResponse.json(out);
}

export async function POST(req: NextRequest) {
  const admin = await getAdminUser();
  if (!admin) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { feature, value } = await req.json().catch(() => ({}));
  const key = FEATURES[feature];
  if (!key || typeof value !== "boolean") {
    return NextResponse.json({ error: `feature (${Object.keys(FEATURES).join("|")}) + value boolean required` }, { status: 400 });
  }
  const db = await getDb();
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
