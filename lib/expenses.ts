export type EntryType = "expense" | "income";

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

export interface NormalizedEntry {
  type: EntryType;
  title: string;
  amount: number;
  category: string;
  source: string;
  spent_at: string;
  notes: string;
}

export function sanitizeEntryInput(raw: any): { data?: NormalizedEntry; error?: string } {
  const type: EntryType = raw?.type === "income" ? "income" : "expense";
  const title = typeof raw?.title === "string" ? raw.title.trim().slice(0, 120) : "";
  const amount = Number(raw?.amount);
  const validCats: readonly string[] = type === "income" ? INCOME_CATS : EXPENSE_CATS;
  const category = validCats.includes(raw?.category) ? String(raw.category) : "Other";
  const rawSource = typeof raw?.source === "string" ? raw.source.trim().slice(0, 40) : "";
  const source = rawSource || (type === "income" ? "Bank" : "UPI");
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
      title,
      amount: Math.round(amount * 100) / 100,
      category,
      source,
      spent_at,
      notes,
    },
  };
}
