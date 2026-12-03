import assert from "node:assert/strict";
import { sanitizeEntryInput, sanitizeRecurringInput, summarizeEntries, toExpensesCsv } from "./expenses.ts";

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
  assert.deepEqual(upi, { source: "UPI", added: 2500, spent: 450, transferredIn: 0, transferredOut: 0, net: 2050, count: 2 });

  const cash = summary.bySource.find((s) => s.source === "Cash");
  assert.deepEqual(cash, { source: "Cash", added: 500, spent: 0, transferredIn: 0, transferredOut: 0, net: 500, count: 1 });

  const card = summary.bySource.find((s) => s.source === "Card");
  assert.deepEqual(card, { source: "Card", added: 0, spent: 150.25, transferredIn: 0, transferredOut: 0, net: -150.25, count: 1 });
}

// 5. Transfers shift source balances without altering totalIncome/totalExpense/balance
{
  assert.ok(sanitizeEntryInput({ type: "transfer", source: "Bank", to_source: "", amount: 100 }).error);
  assert.ok(sanitizeEntryInput({ type: "transfer", source: "Bank", to_source: "bank", amount: 100 }).error);
  const validXfer = sanitizeEntryInput({ type: "transfer", source: "Bank", to_source: "Cash", amount: 500 });
  assert.equal(validXfer.data?.type, "transfer");
  assert.equal(validXfer.data?.title, "Bank → Cash");
  assert.equal(validXfer.data?.category, "Transfer");

  const summary = summarizeEntries([
    { type: "income", amount: 3000, source: "Bank" },
    { type: "transfer", amount: 800, source: "Bank", to_source: "Cash" },
    { type: "expense", amount: 250, source: "Cash" },
  ]);
  assert.equal(summary.totalIncome, 3000);
  assert.equal(summary.totalExpense, 250);
  assert.equal(summary.totalTransferred, 800);
  assert.equal(summary.balance, 2750);

  const bank = summary.bySource.find((s) => s.source === "Bank");
  const cash = summary.bySource.find((s) => s.source === "Cash");
  assert.equal(bank?.net, 2200);
  assert.equal(bank?.transferredOut, 800);
  assert.equal(cash?.net, 550);
  assert.equal(cash?.transferredIn, 800);

  // Sum of net wallets always equals overall balance
  const sumWallets = summary.bySource.reduce((acc, s) => acc + s.net, 0);
  assert.equal(Math.round(sumWallets * 100) / 100, summary.balance);
}

// 6. Recurring bill validation + CSV escaping
{
  assert.ok(sanitizeRecurringInput({ title: "", amount: 100 }).error);
  const rec = sanitizeRecurringInput({ title: "Hostel Wi-Fi", amount: 699.5, source: "UPI", due_day: 31 });
  assert.equal(rec.data?.due_day, 28);
  assert.equal(rec.data?.category, "Subscriptions");

  const csv = toExpensesCsv([
    { spent_at: "2026-12-03", type: "transfer", title: "=FormulaAttack", amount: 500, source: "Bank", to_source: "Cash", category: "Transfer", notes: 'Hello, "world"' },
  ]);
  assert.ok(csv.includes("'=FormulaAttack"));
  assert.ok(csv.includes('"Hello, ""world"""'));
}

console.log("All expenses unit & cashflow math assertions passed.");
