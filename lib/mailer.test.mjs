import assert from "node:assert/strict";
import { registerHooks } from "node:module";

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "./seo" && context.parentURL?.endsWith("/lib/mailer.ts")) {
      return {
        url: "data:text/javascript,export%20const%20CANONICAL_SITE_URL%20=%20%22https://shivanshdev.qzz.io%22;",
        shortCircuit: true,
      };
    }
    return nextResolve(specifier, context);
  },
});

const {
  esc,
  mailConfigured,
  parseMailbox,
  renderTemplate,
  sendDaily,
  sendPasswordReset,
  sendRaw,
} = await import("./mailer.ts");

// 1. Mailbox parsing
assert.deepEqual(parseMailbox("FocusFlow <no-reply@shivanshdev.qzz.io>"), {
  name: "FocusFlow",
  email: "no-reply@shivanshdev.qzz.io",
});
assert.deepEqual(parseMailbox("user@example.com"), { email: "user@example.com" });

// 2. All templates: domain, dark mode, XSS escaping, unsubscribe line
const unsub = "https://shivanshdev.qzz.io/api/unsubscribe?token=demo.sig";
const xssName = `Ada <script>alert(1)</script>`;
for (const kind of ["welcome", "progress", "streak", "feedback", "comeback", "digest", "custom"]) {
  const out = renderTemplate(kind, {
    name: xssName,
    studiedMin: 95,
    streak: 7,
    freezeStock: 2,
    weekMin: 420,
    prevWeekMin: 300,
    sessions: 9,
    bestDay: "Sunday",
    bestDayMin: 120,
    topSubject: "Physics <img src=x onerror=alert(1)>",
    topSubjectMin: 180,
    customSubject: "Update <script>1</script>",
    customBody: "Line 1 <img src=x onerror=alert(1)>\n\nLine 2",
    unsubscribeUrl: unsub,
  });
  const combined = out.html + "\n" + out.text;
  assert.ok(!/devshivansh\.in|focusflow\.app|api\.resend\.com/i.test(combined), `${kind} leaked old domain`);
  assert.ok(out.html.includes("shivanshdev.qzz.io"), `${kind} missing shivanshdev.qzz.io in HTML`);
  assert.ok(out.text.includes("shivanshdev.qzz.io"), `${kind} missing shivanshdev.qzz.io in text`);
  assert.ok(out.html.includes(unsub), `${kind} missing unsubscribeUrl in HTML`);
  assert.ok(out.text.includes(unsub), `${kind} missing unsubscribeUrl in text`);
  assert.ok(out.html.includes("prefers-color-scheme: dark"), `${kind} missing dark mode CSS`);
  assert.ok(!out.html.includes("<script>alert(1)</script>"), `${kind} unescaped script in HTML`);
  assert.ok(!out.html.includes("<img src=x onerror=alert(1)>"), `${kind} unescaped img in HTML`);
}
assert.ok(esc(`"a'&<>`) === "&quot;a&#39;&amp;&lt;&gt;");

// 3. MailerSend HTTP payload + 422 list_unsubscribe fallback retry
{
  const prevKey = process.env.MAILERSEND_API_KEY;
  const prevFrom = process.env.MAIL_FROM;
  const prevFetch = globalThis.fetch;
  process.env.MAILERSEND_API_KEY = "mlsn.unit_test_key";
  process.env.MAIL_FROM = "FocusFlow <no-reply@shivanshdev.qzz.io>";
  assert.equal(mailConfigured(), true);

  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), auth: init.headers.Authorization, body: JSON.parse(init.body) });
    if (calls.length === 1) {
      return new Response(JSON.stringify({ message: "Custom list_unsubscribe requires a Professional plan." }), { status: 422 });
    }
    return new Response(null, { status: 202 });
  };

  assert.equal(await sendRaw("student@example.com", "Test", "<p>Hi</p>", "Hi", unsub), true);
  assert.equal(calls.length, 2);
  assert.equal(calls[0].url, "https://api.mailersend.com/v1/email");
  assert.equal(calls[0].auth, "Bearer mlsn.unit_test_key");
  assert.deepEqual(calls[0].body.from, { email: "no-reply@shivanshdev.qzz.io", name: "FocusFlow" });
  assert.deepEqual(calls[0].body.to, [{ email: "student@example.com" }]);
  assert.equal(calls[0].body.list_unsubscribe, unsub);
  assert.equal("list_unsubscribe" in calls[1].body, false);

  // sendDaily skips frozenToday without calling fetch
  const before = calls.length;
  assert.equal(
    await sendDaily({
      to: "student@example.com",
      name: "Ada",
      studiedMin: 0,
      streak: 10,
      atRisk: true,
      frozenToday: true,
      freezeStock: 1,
      unsubscribeUrl: unsub,
    }),
    false
  );
  assert.equal(calls.length, before);

  // sendPasswordReset escapes name & includes copy-paste fallback URL
  await sendPasswordReset("student@example.com", "Ada <b>X</b>", "https://shivanshdev.qzz.io/reset?token=abc");
  assert.ok(calls.at(-1).body.html.includes("https://shivanshdev.qzz.io/reset?token=abc"));
  assert.ok(!calls.at(-1).body.html.includes("<b>X</b>"));

  globalThis.fetch = prevFetch;
  if (prevKey === undefined) delete process.env.MAILERSEND_API_KEY; else process.env.MAILERSEND_API_KEY = prevKey;
  if (prevFrom === undefined) delete process.env.MAIL_FROM; else process.env.MAIL_FROM = prevFrom;
}

console.log("MAILER_TESTS_PASSED");
