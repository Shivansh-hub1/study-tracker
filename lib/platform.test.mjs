import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./cron-auth" && (context.parentURL?.endsWith("/lib/totp.ts") || context.parentURL?.endsWith("/lib/admin-otp.ts"))) {
      return nextResolve("./cron-auth.ts", context);
    }
    if (specifier === "./errors" && context.parentURL?.endsWith("/lib/audit.ts")) {
      return nextResolve("./errors.ts", context);
    }
    if (specifier === "./rate-limit" && context.parentURL?.endsWith("/lib/audit.ts")) {
      return {
        url: "data:text/javascript,export%20function%20clientIp()%20%7B%20return%20'127.0.0.1';%20%7D",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const {
  base32Decode,
  base32Encode,
  buildOtpAuthUrl,
  consumeBackupCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateBackupCodes,
  generateTotpSecret,
  hashBackupCode,
  totpCode,
  verifyTotp,
} = await import("./totp.ts");
const { scopedDb, TENANT_TABLES } = await import("./rls.ts");
const { scrubErrorText } = await import("./errors.ts");
const { generateOtpCode, hashOtpCode, verifyOtpHash } = await import("./admin-otp.ts");
const { logAudit, reqMeta } = await import("./audit.ts");
const { isValidThemeId, normalizeThemeId, isValidFocusifyBg, normalizeFocusifyBg } = await import("./themes.ts");

// 1. Base32 & RFC 6238 TOTP (known secret "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ" = "12345678901234567890")
{
  const raw = new TextEncoder().encode("12345678901234567890");
  assert.equal(base32Encode(raw), "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.deepEqual(base32Decode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ"), raw);
  // RFC 6238 Appendix B SHA-1 test vector at T=59s (counter=1) -> 287082 (last 6 digits of 94287082)
  assert.equal(await totpCode("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ", 1), "287082");

  const sec = generateTotpSecret();
  assert.ok(sec.length >= 32);
  const url = buildOtpAuthUrl(sec, "ada@example.com");
  assert.ok(url.startsWith("otpauth://totp/") && url.includes("secret=" + sec));

  const now = 1_700_000_000_000;
  const step = Math.floor(now / 30_000);
  const code = await totpCode(sec, step);
  assert.equal(await verifyTotp(sec, code, -1, now), step);
  // Replay rejected once lastStep >= matched step
  assert.equal(await verifyTotp(sec, code, step, now), null);
  assert.equal(await verifyTotp(sec, "000000", -1, now), code === "000000" ? step : null);
}

// 2. AES-256-GCM TOTP secret encryption & tamper rejection
{
  const key = "unit-test-secret-0123456789abcdef0123456789";
  const secret = generateTotpSecret();
  const enc = await encryptTotpSecret(secret, key);
  assert.ok(enc.startsWith("v1:") && !enc.includes(secret));
  assert.equal(await decryptTotpSecret(enc, key), secret);
  assert.equal(await decryptTotpSecret(enc, "wrong-key-0123456789abcdef0123456789"), null);
  const bad = enc.slice(0, -2) + (enc.endsWith("AA") ? "BB" : "AA");
  assert.equal(await decryptTotpSecret(bad, key), null);
}

// 3. Single-use backup codes hashing & consumption
{
  const codes = generateBackupCodes(8);
  assert.equal(codes.length, 8);
  const hashes = await Promise.all(codes.map(hashBackupCode));
  const stored = JSON.stringify(hashes);
  const first = await consumeBackupCode(codes[0].toLowerCase().replace("-", ""), stored);
  assert.equal(first.ok, true);
  assert.equal(JSON.parse(first.nextJson).length, 7);
  const replay = await consumeBackupCode(codes[0], first.nextJson);
  assert.equal(replay.ok, false);
}

// 4. RLS scopedDb allowlist & user_id injection
{
  const seen = [];
  const fakeDb = {
    all: async (sql, ...args) => { seen.push({ sql, args }); return []; },
    get: async (sql, ...args) => { seen.push({ sql, args }); return undefined; },
    run: async (sql, ...args) => { seen.push({ sql, args }); return { lastInsertRowid: 0, changes: 0 }; },
  };
  assert.ok(TENANT_TABLES.has("sessions") && !TENANT_TABLES.has("users"));
  const sdb = scopedDb(fakeDb, 42);
  await sdb.list("sessions", 10);
  await sdb.getById("expenses", 7);
  await sdb.deleteById("goals", 3);
  assert.ok(seen[0].sql.includes("WHERE user_id = ?") && seen[0].args[0] === 42);
  assert.ok(seen[1].sql.includes("WHERE id = ? AND user_id = ?") && seen[1].args[1] === 42);
  assert.ok(seen[2].sql.includes("DELETE FROM goals WHERE id = ? AND user_id = ?") && seen[2].args[1] === 42);
  assert.throws(() => sdb.list("users"));
  assert.throws(() => scopedDb(fakeDb, 0));
}

// 5. Error tracker PII & secret scrubbing
{
  const cleaned = scrubErrorText("Auth Bearer abc.def.ghi failed for ada@example.com with re_1234567890abcdef and mlsn.abcdef123456");
  assert.ok(!cleaned.includes("abc.def.ghi"));
  assert.ok(!cleaned.includes("ada@example.com"));
  assert.ok(!cleaned.includes("re_1234567890abcdef"));
  assert.ok(!cleaned.includes("mlsn.abcdef123456"));
  assert.ok(cleaned.includes("[redacted]") && cleaned.includes("[email]"));
}

// 6. Admin email OTP helpers (Resend)
{
  const code = generateOtpCode();
  assert.match(code, /^\d{6}$/);
  const hash = await hashOtpCode("unit-secret-0123456789", 1, code);
  assert.equal(await verifyOtpHash(hash, "unit-secret-0123456789", 1, code), true);
  assert.equal(await verifyOtpHash(hash, "unit-secret-0123456789", 2, code), false);
  assert.equal(await verifyOtpHash(hash, "unit-secret-0123456789", 1, "000000"), code === "000000");
}

// 7. Audit logger scrubs secrets/emails and never throws
{
  const rows = [];
  const fakeDb = { run: async (sql, ...args) => { rows.push({ sql, args }); return { lastInsertRowid: 1, changes: 1 }; } };
  await logAudit(fakeDb, {
    category: "login",
    action: "login.password.fail",
    actorEmail: "Admin@Example.com",
    status: "fail",
    ...reqMeta({ headers: { get: (k) => (k === "user-agent" ? "TestUA/1.0" : null) } }),
    detail: "Bearer secret.tok ada@example.com re_1234567890abcdef",
  });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].args[3], "admin@example.com");
  assert.equal(rows[0].args[6], "fail");
  assert.equal(rows[0].args[8], "TestUA/1.0");
  assert.ok(!rows[0].args[9].includes("secret.tok") && !rows[0].args[9].includes("ada@example.com") && !rows[0].args[9].includes("re_1234567890abcdef"));

  await logAudit({ run: async () => { throw new Error("db down"); } }, { category: "auth", action: "auth.signup.ok" });
}

// 8. Theme & Focusify backdrop allowlists
{
  assert.equal(isValidThemeId("focusify"), true);
  assert.equal(isValidThemeId("dark"), true);
  assert.equal(isValidThemeId("xss'><script>"), false);
  assert.equal(normalizeThemeId("nope"), "dark");
  assert.equal(normalizeThemeId("focusify"), "focusify");
  assert.equal(isValidFocusifyBg("castle"), true);
  assert.equal(isValidFocusifyBg("lake"), true);
  assert.equal(isValidFocusifyBg("city"), true);
  assert.equal(isValidFocusifyBg("evil"), false);
  assert.equal(normalizeFocusifyBg("evil"), "castle");
}

console.log("PLATFORM_TESTS_PASSED");
