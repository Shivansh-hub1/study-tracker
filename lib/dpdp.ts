export const DPDP_NOTICE_VERSION = "2025.1";

export const GRIEVANCE_OFFICER = {
  name: "Shivansh (Data Protection & Grievance Officer)",
  email: "privacy@shivanshdev.qzz.io",
  responseSla: "Acknowledge within 24 hours; resolve within 30 days (DPDP Act 2023 Sec. 13 / Rules 2025)",
  portalUrl: "/settings#dpdp",
} as const;

export const DPDP_PURPOSES = [
  {
    id: "account",
    category: "Account & Authentication Data",
    fields: "Name, email address, bcrypt password hash, optional profile photo & public username handle",
    purpose: "Create and authenticate your FocusFlow account, reset forgotten passwords, and show your optional /u/handle profile when explicitly enabled.",
    retention: "Retained until self-service account erasure (immediate cascade deletion).",
    required: true,
  },
  {
    id: "study",
    category: "Study Telemetry & Roadmaps",
    fields: "Study sessions, timestamps, durations, subjects, goals, timetables, habits, planner blocks, DSA/WebDev progress",
    purpose: "Render focus analytics, streaks, heatmaps, XP/level calculations, and study plans requested by you.",
    retention: "Retained while account is active; erased immediately upon account deletion.",
    required: true,
  },
  {
    id: "finance",
    category: "Personal Expense & Wallet Logs (Optional)",
    fields: "Income/expense/transfer entries, sources, recurring bill templates, monthly budget & currency preference",
    purpose: "Provide optional personal study budget and source wallet tracking on Web & Mobile.",
    retention: "User-controlled; individual rows or full account can be deleted anytime.",
    required: false,
  },
  {
    id: "comms",
    category: "Optional Study Emails & Push Notifications",
    fields: "Email opt-in preference, preferred daily reminder time, Web Push VAPID endpoint keys, notification read receipts",
    purpose: "Send streak warnings, weekly study digests, and admin/local study reminders only when not withdrawn.",
    retention: "Withdrawable in 1 tap anytime in Settings; push endpoints deleted immediately on opt-out.",
    required: false,
  },
  {
    id: "security",
    category: "Consent & Grievance Audit Records",
    fields: "Consent version/timestamp, withdrawal actions, Data Principal grievance tickets, nominee contact",
    purpose: "Maintain demonstrable compliance records under DPDP Rules 2025 (Rules 3, 4, 6, 8) and fulfill nomination rights.",
    retention: "Kept only while account is active or as required by applicable law; deleted upon account erasure.",
    required: true,
  },
] as const;

export const GRIEVANCE_CATEGORIES = ["general", "correction", "erasure", "consent", "breach"] as const;
export type GrievanceCategory = (typeof GRIEVANCE_CATEGORIES)[number];

export function sanitizeGrievanceInput(raw: any): {
  data?: { category: GrievanceCategory; subject: string; details: string };
  error?: string;
} {
  const catRaw = String(raw?.category || "general").trim().toLowerCase();
  const category: GrievanceCategory = (GRIEVANCE_CATEGORIES as readonly string[]).includes(catRaw)
    ? (catRaw as GrievanceCategory)
    : "general";
  const subject = typeof raw?.subject === "string" ? raw.subject.trim().slice(0, 140) : "";
  const details = typeof raw?.details === "string" ? raw.details.trim().slice(0, 2000) : "";

  if (!subject || subject.length < 3) return { error: "Please enter a brief grievance subject (min 3 chars)" };
  if (!details || details.length < 10) return { error: "Please describe your request or concern (min 10 chars)" };
  return { data: { category, subject, details } };
}

export function sanitizeNomineeInput(raw: any): {
  data?: { nominee_name: string; nominee_email: string };
  error?: string;
} {
  const nominee_name = typeof raw?.nominee_name === "string" ? raw.nominee_name.trim().slice(0, 80) : "";
  const nominee_email = typeof raw?.nominee_email === "string" ? raw.nominee_email.trim().toLowerCase().slice(0, 254) : "";

  if (!nominee_name && !nominee_email) {
    return { data: { nominee_name: "", nominee_email: "" } };
  }
  if (!nominee_name) return { error: "Nominee name is required when registering a nominee" };
  if (nominee_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nominee_email)) {
    return { error: "Enter a valid nominee email address" };
  }
  return { data: { nominee_name, nominee_email } };
}

export function makeGrievanceRef(id: number): string {
  return `FF-GRV-${String(id).padStart(5, "0")}`;
}
