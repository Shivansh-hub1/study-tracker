export type EntryType = "expense" | "income" | "transfer";

export const EXPENSE_CATS = [
  "Books",
  "Courses",
  "Exams",
  "Gear",
  "Hostel/Food",
  "Transport",
  "Subscriptions",
  "Other",
] as const;

export const INCOME_CATS = [
  "Allowance",
  "Salary",
  "Freelance",
  "Scholarship",
  "Refund",
  "Gift",
  "Other",
] as const;

export const PAYMENT_SOURCES = ["UPI", "Cash", "Bank", "Card", "Wallet"] as const;
export const INCOME_SOURCES = ["Bank", "UPI", "Cash", "Allowance", "Salary", "Freelance", "Scholarship", "Gift"] as const;
export const CURRENCIES = ["₹", "$", "€", "£"] as const;

export interface NormalizedEntry {
  type: EntryType;
  title: string;
  amount: number;
  category: string;
  source: string;
  to_source: string;
  spent_at: string;
  notes: string;
}

export function sanitizeEntryInput(raw: any): { data?: NormalizedEntry; error?: string } {
  const rawType = String(raw?.type || "").trim().toLowerCase();
  const type: EntryType = rawType === "income" ? "income" : rawType === "transfer" ? "transfer" : "expense";
  const amount = Number(raw?.amount);
  const rawSource = typeof raw?.source === "string" ? raw.source.trim().slice(0, 40) : "";
  const source = rawSource || (type === "income" ? "Bank" : "UPI");
  const rawTo = typeof raw?.to_source === "string" ? raw.to_source.trim().slice(0, 40) : "";
  const to_source = type === "transfer" ? rawTo : "";

  if (type === "transfer") {
    if (!to_source) return { error: "Destination source is required for transfer" };
    if (to_source.toLowerCase() === source.toLowerCase()) {
      return { error: "From and destination sources must differ" };
    }
  }

  const validCats: readonly string[] = type === "income" ? INCOME_CATS : EXPENSE_CATS;
  const category = type === "transfer" ? "Transfer" : validCats.includes(raw?.category) ? String(raw.category) : "Other";
  const defaultTitle = type === "transfer" ? `${source} → ${to_source}` : "";
  const title = (typeof raw?.title === "string" ? raw.title.trim() : "") || defaultTitle;
  const spent_at =
    typeof raw?.spent_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(raw.spent_at)
      ? raw.spent_at
      : new Date().toISOString().slice(0, 10);
  const notes = typeof raw?.notes === "string" ? raw.notes.trim().slice(0, 400) : "";

  if (!title) return { error: type === "income" ? "Description / title is required" : "Expense title is required" };
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    return { error: "Enter a valid positive amount" };
  }

  return {
    data: {
      type,
      title: title.slice(0, 120),
      amount: Math.round(amount * 100) / 100,
      category,
      source,
      to_source,
      spent_at,
      notes,
    },
  };
}

export function sanitizeRecurringInput(raw: any): {
  data?: { title: string; amount: number; category: string; source: string; cadence: string; due_day: number; notes: string };
  error?: string;
} {
  const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "";
  const amount = Number(raw?.amount);
  const category = (EXPENSE_CATS as readonly string[]).includes(raw?.category) ? String(raw.category) : "Subscriptions";
  const source = (typeof raw?.source === "string" ? raw.source.trim().slice(0, 40) : "") || "UPI";
  const cadence = raw?.cadence === "weekly" ? "weekly" : "monthly";
  const dueNum = Math.round(Number(raw?.due_day) || 1);
  const due_day = cadence === "weekly" ? Math.min(7, Math.max(1, dueNum)) : Math.min(28, Math.max(1, dueNum));
  const notes = typeof raw?.notes === "string" ? raw.notes.trim().slice(0, 400) : "";

  if (!title) return { error: "Recurring bill title is required" };
  if (!Number.isFinite(amount) || amount <= 0 || amount > 10_000_000) {
    return { error: "Enter a valid positive amount" };
  }
  return {
    data: { title, amount: Math.round(amount * 100) / 100, category, source, cadence, due_day, notes },
  };
}

export function summarizeEntries(
  rows: Array<{ type?: string; amount?: number | string; source?: string; to_source?: string }>
) {
  let totalIncome = 0;
  let totalExpense = 0;
  let totalTransferred = 0;
  const map = new Map<string, { source: string; added: number; spent: number; transferredIn: number; transferredOut: number; net: number; count: number }>();

  const ensure = (src: string) => {
    let cur = map.get(src);
    if (!cur) {
      cur = { source: src, added: 0, spent: 0, transferredIn: 0, transferredOut: 0, net: 0, count: 0 };
      map.set(src, cur);
    }
    return cur;
  };

  for (const r of rows) {
    const t = String(r.type || "").toLowerCase();
    const amt = Number(r.amount) || 0;
    const src = String(r.source || (t === "income" ? "Bank" : "UPI")).trim() || "UPI";
    const sRow = ensure(src);

    if (t === "income") {
      totalIncome += amt;
      sRow.added += amt;
      sRow.net += amt;
      sRow.count += 1;
    } else if (t === "transfer") {
      const dst = String(r.to_source || "").trim();
      totalTransferred += amt;
      sRow.transferredOut += amt;
      sRow.net -= amt;
      sRow.count += 1;
      if (dst) {
        const dRow = ensure(dst);
        dRow.transferredIn += amt;
        dRow.net += amt;
        dRow.count += 1;
      }
    } else {
      totalExpense += amt;
      sRow.spent += amt;
      sRow.net -= amt;
      sRow.count += 1;
    }
  }

  const r2 = (v: number) => Math.round(v * 100) / 100;
  return {
    totalIncome: r2(totalIncome),
    totalExpense: r2(totalExpense),
    totalTransferred: r2(totalTransferred),
    balance: r2(totalIncome - totalExpense),
    bySource: Array.from(map.values())
      .map((s) => ({
        ...s,
        added: r2(s.added),
        spent: r2(s.spent),
        transferredIn: r2(s.transferredIn),
        transferredOut: r2(s.transferredOut),
        net: r2(s.net),
      }))
      .sort((a, b) => Math.max(b.added + b.transferredIn, b.spent + b.transferredOut) - Math.max(a.added + a.transferredIn, a.spent + a.transferredOut)),
  };
}

function csvCell(v: any) {
  let s = String(v ?? "");
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toExpensesCsv(rows: Array<any>): string {
  const header = "date,type,title,amount,source,to_source,category,notes\n";
  const lines = rows.map((r) =>
    [r.spent_at, r.type || "expense", r.title, r.amount, r.source || "UPI", r.to_source || "", r.category || "Other", r.notes || ""]
      .map(csvCell)
      .join(",")
  );
  return header + lines.join("\n");
}
