// Shared subject icon catalog & auto-inference — used by web, mobile, API & tests

export type SubjectIconKey =
  | "book"
  | "code"
  | "globe"
  | "briefcase"
  | "atom"
  | "flask"
  | "sigma"
  | "target"
  | "repeat"
  | "zap"
  | "terminal"
  | "database"
  | "cpu"
  | "brain"
  | "dna"
  | "pen"
  | "languages"
  | "landmark"
  | "trophy"
  | "layers";

export type SubjectIconMeta = {
  key: SubjectIconKey;
  label: string;
  ionicon: string;
  match?: RegExp;
};

export const SUBJECT_ICONS: readonly SubjectIconMeta[] = [
  { key: "code", label: "Code / DSA", ionicon: "code-slash-outline", match: /\b(c\+\+|cpp|dsa|algorithm|algo|coding|code|java|python|rust|go|js|ts|leetcode)\b/i },
  { key: "globe", label: "Web Dev", ionicon: "globe-outline", match: /\b(web\s*dev|web\s*development|webdev|frontend|front-end|backend|back-end|fullstack|full-stack|html|css|react|next\.?js|mern|delta)\b/i },
  { key: "briefcase", label: "Career", ionicon: "briefcase-outline", match: /\b(freelance|career|work|client|job|interview|internship|resume|business)\b/i },
  { key: "atom", label: "Physics", ionicon: "planet-outline", match: /\b(phys|physics|quantum|electro|optics|mechanics|thermo|kinematics)\b/i },
  { key: "flask", label: "Chemistry", ionicon: "flask-outline", match: /\b(chem|chemistry|organic|inorganic|mole|acid|alkali)\b/i },
  { key: "sigma", label: "Maths", ionicon: "calculator-outline", match: /\b(math|maths|mathematics|calculus|algebra|geometry|trig|probability|matrices)\b/i },
  { key: "target", label: "Practice", ionicon: "locate-outline", match: /\b(practice|pratice|drill|exercise|problem|problems|sheet|dpp)\b/i },
  { key: "repeat", label: "Revision", ionicon: "refresh-outline", match: /\b(revision|revise|recap|review|notes|flashcard)\b/i },
  { key: "zap", label: "PYQ / Mock", ionicon: "flash-outline", match: /\b(pyq|pyqs|mock|quiz|test|exam|sprint|jee|neet)\b/i },
  { key: "terminal", label: "Terminal / OS", ionicon: "terminal-outline", match: /\b(linux|bash|shell|devops|docker|git|os|operating\s*system|networking|cn)\b/i },
  { key: "database", label: "Database", ionicon: "server-outline", match: /\b(sql|dbms|database|mongo|mongodb|postgres|mysql|redis|prisma)\b/i },
  { key: "cpu", label: "CS / AI", ionicon: "hardware-chip-outline", match: /\b(computer\s*science|cs|ai|ml|machine\s*learning|hardware|architecture|comp)\b/i },
  { key: "brain", label: "Concepts", ionicon: "bulb-outline", match: /\b(theory|concept|reasoning|aptitude|psychology|logic|philosophy)\b/i },
  { key: "dna", label: "Biology", ionicon: "leaf-outline", match: /\b(bio|biology|botany|zoology|genetics|anatomy)\b/i },
  { key: "pen", label: "Design / Write", ionicon: "create-outline", match: /\b(design|ui|ux|figma|art|sketch|writing|essay)\b/i },
  { key: "languages", label: "Languages", ionicon: "language-outline", match: /\b(english|hindi|sanskrit|german|french|japanese|vocab|grammar|language)\b/i },
  { key: "landmark", label: "Humanities", ionicon: "library-outline", match: /\b(history|polity|civics|economics|econ|finance|geography|geo|law)\b/i },
  { key: "trophy", label: "Contests", ionicon: "trophy-outline", match: /\b(contest|cp|competitive|hackathon|olympiad|goal)\b/i },
  { key: "layers", label: "Projects", ionicon: "layers-outline", match: /\b(project|projects|build|portfolio|app|saas)\b/i },
  { key: "book", label: "General", ionicon: "book-outline" },
] as const;

const ICON_SET = new Set<string>(SUBJECT_ICONS.map((i) => i.key));
const ICON_MAP = new Map<string, SubjectIconMeta>(SUBJECT_ICONS.map((i) => [i.key, i]));

// Check specific multi-word subjects before broad ones (e.g. "WEB DEVELOPMENT" -> globe, "C++/DSA" -> code)
const INFER_ORDER: SubjectIconKey[] = [
  "globe",
  "briefcase",
  "atom",
  "flask",
  "sigma",
  "target",
  "repeat",
  "zap",
  "database",
  "terminal",
  "cpu",
  "dna",
  "pen",
  "languages",
  "landmark",
  "trophy",
  "layers",
  "brain",
  "code",
];

export function normalizeSubjectIcon(raw: unknown): SubjectIconKey | "" {
  const key = String(raw ?? "").trim().toLowerCase();
  return ICON_SET.has(key) ? (key as SubjectIconKey) : "";
}

export function inferSubjectIcon(name: unknown): SubjectIconKey {
  const text = String(name ?? "").replace(/[/_\-]+/g, " ").trim();
  if (!text) return "book";
  for (const key of INFER_ORDER) {
    const meta = ICON_MAP.get(key);
    if (meta?.match?.test(text)) return key;
  }
  return "book";
}

export function resolveSubjectIcon(icon: unknown, name?: unknown): SubjectIconKey {
  const explicit = normalizeSubjectIcon(icon);
  return explicit || inferSubjectIcon(name);
}

export function getSubjectIconMeta(icon: unknown, name?: unknown): SubjectIconMeta {
  return ICON_MAP.get(resolveSubjectIcon(icon, name)) || ICON_MAP.get("book")!;
}
