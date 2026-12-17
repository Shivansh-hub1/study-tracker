import assert from "node:assert/strict";
import {
  applyRoadmapOptimistic,
  enqueueWithCoalescing,
  extractCreatedRealId,
  invalidationPrefixesForPath,
  isAuthSyncError,
  isRetryableSyncError,
  normalizeOutboxItem,
  resolveBodyTempIds,
  resolvePathTempIds,
} from "./offline-sync.ts";

// 1. Legacy mobile session queue migration
{
  const legacy = normalizeOutboxItem({
    subject_id: null,
    type: "pomodoro",
    started_at: "2026-12-01T10:00:00.000Z",
    ended_at: "2026-12-01T10:25:00.000Z",
    duration_sec: 1500,
    notes: "Focus block",
  });
  assert.ok(legacy);
  assert.equal(legacy.path, "/api/sessions");
  assert.equal(legacy.method, "POST");
  assert.equal(JSON.parse(legacy.body || "{}").duration_sec, 1500);
  assert.equal(normalizeOutboxItem({ invalid: true }), null);
}

// 2. Coalescing temp-ID edits/deletes & settings patches
{
  let q = enqueueWithCoalescing([], {
    path: "/api/expenses",
    method: "POST",
    body: JSON.stringify({ title: "Coffee", amount: 50, source: "UPI" }),
    tempId: -101,
  });
  assert.equal(q.length, 1);

  // Edit temp item offline -> merges cleanly into original POST
  q = enqueueWithCoalescing(q, {
    path: "/api/expenses/-101",
    method: "PATCH",
    body: JSON.stringify({ amount: 75 }),
  });
  assert.equal(q.length, 1);
  assert.equal(JSON.parse(q[0].body || "{}").amount, 75);
  assert.equal(JSON.parse(q[0].body || "{}").title, "Coffee");

  // Delete temp item offline -> cancels unsynced POST entirely
  q = enqueueWithCoalescing(q, { path: "/api/expenses/-101", method: "DELETE" });
  assert.equal(q.length, 0);

  // Orphan negative-ID DELETE never enters outbox
  q = enqueueWithCoalescing(q, { path: "/api/goals/-999", method: "DELETE" });
  assert.equal(q.length, 0);

  // Settings patches merge keys
  q = enqueueWithCoalescing(q, {
    path: "/api/settings",
    method: "PATCH",
    body: JSON.stringify({ pomo_work: 50 }),
  });
  q = enqueueWithCoalescing(q, {
    path: "/api/settings",
    method: "PATCH",
    body: JSON.stringify({ dailyTargetMin: 180 }),
  });
  assert.equal(q.length, 1);
  assert.deepEqual(JSON.parse(q[0].body || "{}"), { pomo_work: 50, dailyTargetMin: 180 });
}

// 3. Temp ID resolution when offline Subject creation is followed by offline Session creation
{
  const idMap = { [-101]: 42 };
  const resolvedPath = resolvePathTempIds("/api/subjects/-101", idMap);
  assert.equal(resolvedPath, "/api/subjects/42");
  const resolvedBody = resolveBodyTempIds(
    JSON.stringify({ subject_id: -101, duration_sec: 1200, type: "timer" }),
    idMap
  );
  assert.equal(JSON.parse(resolvedBody || "{}").subject_id, 42);
  assert.equal(extractCreatedRealId("/api/expenses", { expense: { id: 99 } }), 99);
}

// 4. Retryable vs deterministic error classification (prevents silent queue loss!)
{
  assert.equal(isRetryableSyncError(undefined, new Error("Network error — check your internet connection")), true);
  assert.equal(isRetryableSyncError(undefined, new Error("Connection interrupted or timed out — check your internet connection")), true);
  assert.equal(isRetryableSyncError(503), true);
  assert.equal(isRetryableSyncError(429), true);
  assert.equal(isRetryableSyncError(401), true);
  assert.equal(isAuthSyncError(401), true);
  assert.equal(isRetryableSyncError(400), false);
  assert.equal(isRetryableSyncError(404), false);
}

// 5. Optimistic roadmap progression matches server semantics
{
  const base = {
    current: "arrays",
    done: 1,
    total: 3,
    topics: [
      { key: "basics", status: "done", lecture_idx: 1, lectures: ["L1"] },
      { key: "arrays", status: "doing", lecture_idx: 0, lectures: ["A1", "A2"] },
      { key: "trees", status: "todo", lecture_idx: 0, lectures: ["T1"] },
    ],
  };

  // Finish lectures on 'arrays' -> marks done and auto-advances current to first remaining todo ('trees')
  const afterLec = applyRoadmapOptimistic(base, "PATCH", { key: "arrays", lecture_idx: 2 });
  assert.equal(afterLec.topics[1].status, "done");
  assert.equal(afterLec.topics[2].status, "doing");
  assert.equal(afterLec.current, "trees");
  assert.equal(afterLec.done, 2);

  // Complete above 'trees' -> marks 'basics' and 'arrays' done
  const afterAbove = applyRoadmapOptimistic(
    {
      current: "trees",
      done: 0,
      total: 3,
      topics: [
        { key: "basics", status: "todo", lecture_idx: 0, lectures: ["L1"] },
        { key: "arrays", status: "todo", lecture_idx: 0, lectures: ["A1", "A2"] },
        { key: "trees", status: "doing", lecture_idx: 0, lectures: ["T1"] },
      ],
    },
    "POST",
    { action: "complete_above", key: "trees" }
  );
  assert.equal(afterAbove.done, 2);
  assert.equal(afterAbove.topics[0].status, "done");
  assert.equal(afterAbove.topics[1].status, "done");

  // Reset track -> clears all statuses & lecture_idx
  const afterReset = applyRoadmapOptimistic(afterAbove, "POST", { action: "reset" });
  assert.equal(afterReset.done, 0);
  assert.equal(afterReset.topics[0].status, "todo");
}

// 6. Cache invalidation prefixes cover expenses/sessions/roadmap
assert.ok(invalidationPrefixesForPath("/api/expenses/12").includes("expenses"));
assert.ok(invalidationPrefixesForPath("/api/sessions").includes("dash"));

console.log("OFFLINE_SYNC_TESTS_PASSED");
