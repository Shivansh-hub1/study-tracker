import assert from "node:assert/strict";
import { sanitizeEntryInput, summarizeEntries } from "./expenses.ts";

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

// 2. Case-insensitive type + defaults: empty source -> Bank/UPI, unknown category -> Other
{
  const exp = sanitizeEntryInput({ type: "EXPENSE", title: "Tea", amount: 25, category: "Invalid", source: "" });
  assert.equal(exp.data?.type, "expense");
  assert.equal(exp.data?.source, "UPI");
  assert.equal(exp.data?.category, "Other");
  const inc = sanitizeEntryInput({ type: "Income", title: "Gift", amount: 100, source: "" });
  assert.equal(inc.data?.type, "income");
  assert.equal(inc.data?.source, "Bank");
}

// 3. Reject missing title or non-positive/excessive amounts
{
  assert.ok(sanitizeEntryInput({ title: "  ", amount: 50 }).error);
  assert.ok(sanitizeEntryInput({ title: "Zero", amount: 0 }).error);
  assert.ok(sanitizeEntryInput({ title: "Neg", amount: -10 }).error);
  assert.ok(sanitizeEntryInput({ title: "Huge", amount: 99_999_999 }).error);
}

// 4. Money added MUST NEVER add to expenses; verify source wallet math
{
  const summary = summarizeEntries([
    { type: "income", amount: 2500, source: "UPI" },
    { type: "income", amount: 500, source: "Cash" },
    { type: "expense", amount: 450, source: "UPI" },
    { type: "expense", amount: 150.25, source: "Card" },
  ]);
  assert.equal(summary.totalIncome, 3000);
  assert.equal(summary.totalExpense, 600.25);
  assert.equal(summary.balance, 2399.75);

  const upi = summary.bySource.find((s) => s.source === "UPI");
  assert.deepEqual(upi, { source: "UPI", added: 2500, spent: 450, net: 2050, count: 2 });

  const cash = summary.bySource.find((s) => s.source === "Cash");
  assert.deepEqual(cash, { source: "Cash", added: 500, spent: 0, net: 500, count: 1 });

  const card = summary.bySource.find((s) => s.source === "Card");
  assert.deepEqual(card, { source: "Card", added: 0, spent: 150.25, net: -150.25, count: 1 });
}

console.log("All expenses unit & cashflow math assertions passed.");
