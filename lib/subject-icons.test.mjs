import assert from "node:assert/strict";
import {
  SUBJECT_ICONS,
  getSubjectIconMeta,
  inferSubjectIcon,
  normalizeSubjectIcon,
  resolveSubjectIcon,
} from "./subject-icons.ts";

// User's actual subjects from /subjects screenshot (including "PRATICE" spelling)
assert.equal(inferSubjectIcon("C++/DSA"), "code");
assert.equal(inferSubjectIcon("WEB DEVELOPMENT"), "globe");
assert.equal(inferSubjectIcon("FREELANCE/CAREER"), "briefcase");
assert.equal(inferSubjectIcon("PRATICE"), "target");
assert.equal(inferSubjectIcon("Revision"), "repeat");
assert.equal(inferSubjectIcon("Chemistry"), "flask");
assert.equal(inferSubjectIcon("Physics"), "atom");
assert.equal(inferSubjectIcon("Maths"), "sigma");
assert.equal(inferSubjectIcon("pyq"), "zap");

// Common subjects + fallback
assert.equal(inferSubjectIcon("Biology"), "dna");
assert.equal(inferSubjectIcon("SQL & DBMS"), "database");
assert.equal(inferSubjectIcon("Random Unknown Subject"), "book");
assert.equal(inferSubjectIcon(""), "book");

// Explicit icon overrides auto inference; invalid values fall back to inference
assert.equal(resolveSubjectIcon("trophy", "Maths"), "trophy");
assert.equal(resolveSubjectIcon("INVALID_KEY", "Physics"), "atom");
assert.equal(resolveSubjectIcon("", "Chemistry"), "flask");
assert.equal(normalizeSubjectIcon("  GLOBE "), "globe");
assert.equal(normalizeSubjectIcon("bad"), "");

assert.ok(SUBJECT_ICONS.length >= 18);
assert.equal(getSubjectIconMeta("flask", "Anything").ionicon, "flask-outline");

console.log("SUBJECT_ICON_TESTS_PASSED");
