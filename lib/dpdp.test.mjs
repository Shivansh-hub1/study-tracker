import assert from "node:assert/strict";
import {
  DPDP_PURPOSES,
  GRIEVANCE_OFFICER,
  makeGrievanceRef,
  sanitizeGrievanceInput,
  sanitizeNomineeInput,
} from "./dpdp.ts";
import { computeStats } from "./stats.ts";
import { generateTimetable } from "./timetable.ts";

// 1. DPDP constants & sanitizers
assert.ok(DPDP_PURPOSES.length >= 5);
assert.ok(GRIEVANCE_OFFICER.email.includes("@"));
assert.equal(makeGrievanceRef(42), "FF-GRV-00042");

assert.ok(sanitizeGrievanceInput({ subject: "ab", details: "long enough description" }).error);
assert.ok(sanitizeGrievanceInput({ subject: "Valid Subject", details: "short" }).error);
const g = sanitizeGrievanceInput({ category: "breach", subject: "  Exposure check  ", details: "Detailed report on test incident." });
assert.equal(g.data?.category, "breach");
assert.equal(g.data?.subject, "Exposure check");

assert.deepEqual(sanitizeNomineeInput({ nominee_name: "", nominee_email: "" }).data, { nominee_name: "", nominee_email: "" });
assert.ok(sanitizeNomineeInput({ nominee_name: "Ada", nominee_email: "bad-email" }).error);
assert.equal(sanitizeNomineeInput({ nominee_name: " Ada ", nominee_email: "ADA@EXAMPLE.COM" }).data?.nominee_email, "ada@example.com");

// 2. computeStats timezone-shifted UTC boundary & XP invariants
{
  const now = new Date();
  const istOffset = 330;
  const isoNow = now.toISOString();
  const yesterdayIso = new Date(now.getTime() - 86400_000).toISOString();
  const s = computeStats(
    [
      { subject_id: 1, type: "pomodoro", started_at: yesterdayIso, duration_sec: 1800, subject_name: "Math", subject_color: "#6366f1" },
      { subject_id: 1, type: "timer", started_at: isoNow, duration_sec: 3600, subject_name: "Math", subject_color: "#6366f1" },
    ],
    [],
    { c: 2 },
    { c: 1 },
    istOffset,
    50,
    []
  );
  assert.equal(s.totalSessions, 2);
  assert.equal(s.streak >= 2, true);
  assert.equal(s.xp, 90 + 15);
  assert.equal(s.xpAvailable, 55);
  assert.equal(s.daily.length, 30);
  assert.equal(s.heat.length, 140);
}

// 3. Timetable generator bounds
{
  const empty = generateTimetable({
    days: [], startHour: 8, endHour: 10, sessionMin: 45, breakMin: 10, longBreakMin: 20, subjects: [], intensity: "balanced",
  });
  assert.equal(empty.slots.length, 0);

  const ok = generateTimetable({
    days: [1, 2, 3],
    startHour: 9,
    endHour: 13,
    sessionMin: 50,
    breakMin: 10,
    longBreakMin: 20,
    intensity: "intense",
    subjects: [
      { id: 1, name: "DSA", color: "#6366f1", weeklyMinutes: 250 },
      { id: 2, name: "OS", color: "#10b981", weeklyMinutes: 200 },
    ],
  });
  assert.ok(ok.slots.some((s) => s.type === "study"));
  assert.ok(ok.slots.every((s) => s.minutes > 0));
}

console.log("All DPDP, stats & timetable assertions passed.");
