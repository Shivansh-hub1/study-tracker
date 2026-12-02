import assert from "node:assert/strict";
import { sanitizeEntryInput } from "./expenses.ts";

// 1. Valid income entry with custom source
{
  const res = sanitizeEntryInput({
    type: "income",
    title: "Internship Stipend",
    amount: 5000.456,
    category: "Salary",
    source: "HDFC Bank",
    spent_at: "2026-12-02",
    notes: "Nov payout",
  });
  assert.ok(res.data);
  assert.equal(res.data.type, "income");
  assert.equal(res.data.amount, 5000.46);
  assert.equal(res.data.source, "HDFC Bank");
  assert.equal(res.data.category, "Salary");
}

// 2. Defaults: empty source -> Bank/UPI, unknown category -> Other
{
  const exp = sanitizeEntryInput({ type: "expense", title: "Tea", amount: 25, category: "Invalid", source: "" });
  assert.equal(exp.data?.source, "UPI");
  assert.equal(exp.data?.category, "Other");
  const inc = sanitizeEntryInput({ type: "income", title: "Gift", amount: 100, source: "" });
  assert.equal(inc.data?.source, "Bank");
}

// 3. Reject missing title or non-positive/excessive amounts
{
  assert.ok(sanitizeEntryInput({ title: "  ", amount: 50 }).error);
  assert.ok(sanitizeEntryInput({ title: "Zero", amount: 0 }).error);
  assert.ok(sanitizeEntryInput({ title: "Neg", amount: -10 }).error);
  assert.ok(sanitizeEntryInput({ title: "Huge", amount: 99_999_999 }).error);
}

console.log("All expenses checks passed.");
