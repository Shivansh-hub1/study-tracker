import assert from "node:assert/strict";
import { safeEqual, cronAuthorized } from "./cron-auth.ts";
import { saveSubscription } from "./push.ts";
import { sanitizeGrievanceInput, sanitizeNomineeInput } from "./dpdp.ts";

// 1. Constant-time comparison & CRON_SECRET auth
assert.equal(safeEqual("abc123", "abc123"), true);
assert.equal(safeEqual("abc123", "abc124"), false);
assert.equal(safeEqual("abc", "abcd"), false);

{
  const prevSecret = process.env.CRON_SECRET;
  const prevEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  delete process.env.CRON_SECRET;
  assert.equal(cronAuthorized(new Request("https://shivanshdev.qzz.io/api/cron/daily-email")), false);
  process.env.CRON_SECRET = "top-secret-cron-token";
  assert.equal(cronAuthorized(new Request("https://shivanshdev.qzz.io/api/cron/daily-email")), false);
  assert.equal(
    cronAuthorized(new Request("https://shivanshdev.qzz.io/api/cron/daily-email", { headers: { authorization: "Bearer wrong" } })),
    false
  );
  assert.equal(
    cronAuthorized(new Request("https://shivanshdev.qzz.io/api/cron/daily-email", { headers: { authorization: "Bearer top-secret-cron-token" } })),
    true
  );
  if (prevSecret === undefined) delete process.env.CRON_SECRET; else process.env.CRON_SECRET = prevSecret;
  process.env.NODE_ENV = prevEnv;
}

// 2. Push subscription validation rejects http://, malformed, and oversized payloads
{
  const calls = [];
  const fakeDb = { run: async (sql, ...args) => { calls.push([sql, args]); return { lastInsertRowid: 1, changes: 1 }; } };
  assert.equal(await saveSubscription(fakeDb, 1, null), false);
  assert.equal(await saveSubscription(fakeDb, 1, { endpoint: "http://evil.test/push", keys: { p256dh: "k", auth: "a" } }), false);
  assert.equal(await saveSubscription(fakeDb, 1, { endpoint: "https://push.test/" + "a".repeat(1050), keys: { p256dh: "k", auth: "a" } }), false);
  assert.equal(await saveSubscription(fakeDb, 1, { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "k1", auth: "a1" } }), true);
  assert.equal(calls.length, 1);
}

// 3. DPDP boundary checks
assert.ok(sanitizeGrievanceInput({ subject: "ok!", details: "short" }).error);
assert.ok(sanitizeNomineeInput({ nominee_name: "Test", nominee_email: "not-an-email" }).error);

console.log("SECURITY_TESTS_PASSED");
