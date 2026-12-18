import assert from "node:assert/strict";
import { computeTimerSplit } from "./timer-session.ts";

// 1. Mid-session split preserves exact total duration across consecutive logs
{
  const total90m = 90 * 60_000;
  const left40m23s = 40 * 60_000 + 23_000;
  const s1 = computeTimerSplit(total90m, left40m23s);
  assert.equal(s1.canSplit, true);
  assert.equal(s1.completedSec, 49 * 60 + 37);
  assert.equal(s1.leftSec, 40 * 60 + 23);
  assert.equal(s1.completedMs + s1.leftMs, total90m);

  // Split again from fresh leftMs baseline (40m23s -> 10m00s left)
  const s2 = computeTimerSplit(s1.leftMs, 10 * 60_000);
  assert.equal(s2.canSplit, true);
  assert.equal(s2.completedSec, 30 * 60 + 23);
  assert.equal(s2.leftSec, 10 * 60);
  assert.equal(s1.completedSec + s2.completedSec + s2.leftSec, 90 * 60);
}

// 2. Rejects too-short (<10s) completed or finished (<1s left) splits
{
  assert.equal(computeTimerSplit(60_000, 55_000).canSplit, false);
  assert.equal(computeTimerSplit(60_000, 500).canSplit, false);
  assert.equal(computeTimerSplit(60_000, 50_000).canSplit, true);
}

// 3. Clamps out-of-range inputs safely
{
  const over = computeTimerSplit(60_000, 90_000);
  assert.equal(over.completedMs, 0);
  assert.equal(over.leftMs, 60_000);
  const neg = computeTimerSplit(60_000, -500);
  assert.equal(neg.completedMs, 60_000);
  assert.equal(neg.leftMs, 0);
}

console.log("TIMER_SESSION_TESTS_PASSED");
