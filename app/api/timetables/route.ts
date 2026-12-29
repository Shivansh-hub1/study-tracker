import { NextRequest, NextResponse } from "next/server";
import { getDb } from "@/lib/db";
import { getSessionUser } from "@/lib/auth";
import { cacheGet, cacheSet, bustUser } from "@/lib/api-cache";
import { buildNightOwlJeeSchedule, generateTimetable, normalizeSlots, TTConfig } from "@/lib/timetable";

export const dynamic = "force-dynamic";
export const runtime = "edge";

export async function GET() {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const __ck = `u${user.id}:timetables`;
  const __hit = cacheGet(__ck);
  if (__hit) return NextResponse.json(__hit);

  const db = await getDb();
  const rows = (await db.all("SELECT * FROM timetables WHERE user_id = ? ORDER BY created_at DESC", user.id)) as any[];
  const __data = {
    timetables: rows.map((r) => { const safe = (s: string, fb: any) => { try { return JSON.parse(s); } catch { return fb; } }; return { ...r, config: safe(r.config, {}), slots: normalizeSlots(safe(r.slots, [])) }; }),
  };
  cacheSet(__ck, __data, 300);
  return NextResponse.json(__data);
}

// POST { name?, config?, slots?, preset?, save? } -> supports direct editable slots, night-owl JEE preset, or generator config
export async function POST(req: NextRequest) {
  const user = await getSessionUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  bustUser(user.id);
  const body = await req.json().catch(() => ({}));
  const db = await getDb();

  let name = String(body.name || "").trim().slice(0, 80);
  let config: Record<string, any> = body.config && typeof body.config === "object" && !Array.isArray(body.config) ? body.config : {};
  if (JSON.stringify(config).length > 16000) return NextResponse.json({ error: "Config too large" }, { status: 400 });
  let slots: any[] = [];
  let warnings: string[] = [];

  if (body.preset === "night_owl_jee") {
    const userSubjects = (await db.all("SELECT id, name FROM subjects WHERE user_id = ?", user.id)) as Array<{ id: number; name: string }>;
    const preset = buildNightOwlJeeSchedule(userSubjects);
    name = (name || preset.name).slice(0, 80);
    config = { ...preset.config, ...config };
    slots = Array.isArray(body.slots) && body.slots.length > 0 ? normalizeSlots(body.slots.slice(0, 200)) : preset.slots;
  } else if (Array.isArray(body.slots)) {
    name = name || "Study Timetable";
    slots = normalizeSlots(body.slots.slice(0, 200));
    if (slots.length === 0) return NextResponse.json({ error: "Add at least one valid slot" }, { status: 400 });
  } else {
    const cfg = body.config as TTConfig;
    if (!cfg?.days || !cfg?.subjects) return NextResponse.json({ error: "Invalid config" }, { status: 400 });
    name = name || "Weekly plan";
    const gen = generateTimetable(cfg);
    slots = gen.slots.slice(0, 200);
    warnings = gen.warnings;
  }

  const shouldSave = body.save !== false && !(body.config && !body.slots && !body.preset && body.save === undefined);
  if (shouldSave) {
    const info = await db.run(
      "INSERT INTO timetables (user_id, name, config, slots, created_at) VALUES (?,?,?,?,?)",
      user.id, name, JSON.stringify(config), JSON.stringify(slots), new Date().toISOString()
    );
    const row = (await db.get("SELECT * FROM timetables WHERE id = ?", info.lastInsertRowid)) as any;
    return NextResponse.json({ timetable: { ...row, config, slots }, warnings }, { status: 201 });
  }
  return NextResponse.json({ name, config, slots, warnings });
}
