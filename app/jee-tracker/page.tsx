import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, ArrowRight, ChevronRight, Timer, Brain, CalendarClock, Flame, Atom, FlaskConical, Sigma } from "lucide-react";
import { SITE_NAME, CANONICAL_SITE_URL, AUTHOR_INFO } from "@/lib/seo";

export function generateMetadata(): Metadata {
  return {
    title: "JEE Tracker — Free Study Timer, Syllabus & Revision",
    description:
      "Free JEE tracker for Physics, Chemistry, and Maths. Track PYQ & study hours with a Pomodoro focus timer, cross-midnight timetables, SM-2 spaced revision, and heatmaps.",
    keywords: [
      "jee tracker",
      "jee study tracker",
      "jee preparation tracker",
      "jee syllabus tracker",
      "jee focus timer",
      "jee pomodoro timer",
      "jee mains tracker",
      "jee advanced tracker",
      "study track",
      "focus counter",
      "focusflow jee tracker",
      "shivansh vishwakarma",
    ],
    alternates: { canonical: `${CANONICAL_SITE_URL}/jee-tracker` },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: "JEE Tracker — Free Physics, Chemistry & Maths Study Tracker | FocusFlow",
      description:
        "Track JEE Physics, Chemistry & Maths study blocks, cross-midnight timetables, SM-2 spaced revision, and consistency streaks for free with zero ads.",
      url: `${CANONICAL_SITE_URL}/jee-tracker`,
      images: [{ url: `${CANONICAL_SITE_URL}/opengraph-image`, width: 1200, height: 630, alt: "FocusFlow JEE Tracker" }],
    },
    twitter: {
      card: "summary_large_image",
      title: "JEE Tracker — FocusFlow",
      description: "Free JEE study tracker with Pomodoro timer, SM-2 revision, and PCM heatmaps.",
      images: [`${CANONICAL_SITE_URL}/opengraph-image`],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: { index: true, follow: true, "max-image-preview": "large" },
    },
  };
}

const JEE_SUBJECTS = [
  {
    icon: Atom,
    color: "#2e8cff",
    bg: "rgba(46, 140, 255, 0.12)",
    name: "Physics",
    topics: "Mechanics, Rotational Motion, Thermodynamics, Electrostatics, Current Electricity, Magnetism, Optics, and Modern Physics.",
  },
  {
    icon: FlaskConical,
    color: "#1aae39",
    bg: "rgba(26, 174, 57, 0.12)",
    name: "Chemistry",
    topics: "Physical (Mole Concept, Equilibrium, Kinetics, Electrochemistry), Organic reaction mechanisms, and Inorganic NCERT revision.",
  },
  {
    icon: Sigma,
    color: "#f59e0b",
    bg: "rgba(245, 158, 11, 0.12)",
    name: "Mathematics",
    topics: "Calculus, Coordinate Geometry, Algebra (Matrices, Complex Numbers, P&C), Vectors & 3D Geometry, and timed mock drills.",
  },
];

const FAQS = [
  {
    q: "Who built the FocusFlow JEE Tracker?",
    a: `FocusFlow JEE Tracker was created by ${AUTHOR_INFO.name}, a student and full-stack developer who uses it daily to balance JEE preparation with software engineering study blocks.`,
  },
  {
    q: "How does FocusFlow help with JEE Main & Advanced preparation?",
    a: "FocusFlow pairs a distraction-free focus timer and session counter with subject-level hour logs for Physics, Chemistry, and Maths, cross-midnight night-owl timetables, an SM-2 spaced repetition queue for weak formulas and PYQs, and a 20-week consistency heatmap.",
  },
  {
    q: "Can I use a custom study timetable that runs past midnight?",
    a: "Yes. FocusFlow timetables understand late-night schedules (for example 06:30 to 02:30) without splitting a single study day awkwardly at midnight, and clicking any slot opens the focus timer pre-filled with that subject and topic.",
  },
  {
    q: "Is FocusFlow JEE Tracker free and ad-free?",
    a: "Yes. It is $0 forever with no ads, no paywalls, and no limit on subjects, focus sessions, or revision items. You can also try the focus timer immediately in Guest Mode without creating an account.",
  },
  {
    q: "Does it work on mobile and low-end laptops offline?",
    a: "Yes. FocusFlow is a lightweight Progressive Web App (PWA) with a bottom mobile navigation dock, offline session queuing, and automatic cloud sync via Turso (libSQL) when you reconnect.",
  },
];

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${CANONICAL_SITE_URL}/jee-tracker#page`,
      name: "JEE Tracker — Free Physics, Chemistry & Maths Study Tracker",
      description:
        "Free JEE study tracker combining Pomodoro/50-10/90-20 focus timers, cross-midnight timetables, SM-2 revision, and PCM heatmaps.",
      url: `${CANONICAL_SITE_URL}/jee-tracker`,
      isPartOf: { "@id": `${CANONICAL_SITE_URL}/#website` },
    },
    {
      "@type": "SoftwareApplication",
      "@id": `${CANONICAL_SITE_URL}/jee-tracker#app`,
      name: "FocusFlow JEE Tracker",
      alternateName: ["JEE Tracker", "JEE Study Tracker", "FocusFlow JEE", "Focus Flow JEE Tracker"],
      applicationCategory: "EducationalApplication",
      operatingSystem: "Web",
      isAccessibleForFree: true,
      url: `${CANONICAL_SITE_URL}/jee-tracker`,
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
      author: { "@type": "Person", "@id": `${CANONICAL_SITE_URL}/#author`, name: AUTHOR_INFO.name, alternateName: AUTHOR_INFO.alternateName, url: AUTHOR_INFO.url },
      creator: { "@type": "Person", "@id": `${CANONICAL_SITE_URL}/#author`, name: AUTHOR_INFO.name },
      featureList: "Physics/Chemistry/Maths hour tracking, Pomodoro & custom countdown timer, cross-midnight timetable, SM-2 spaced repetition, 20-week consistency heatmap, offline PWA sync",
    },
    {
      "@type": "FAQPage",
      "@id": `${CANONICAL_SITE_URL}/jee-tracker#faq`,
      mainEntity: FAQS.map((f) => ({
        "@type": "Question",
        name: f.q,
        acceptedAnswer: { "@type": "Answer", text: f.a },
      })),
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${CANONICAL_SITE_URL}/jee-tracker#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${CANONICAL_SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "JEE Tracker", item: `${CANONICAL_SITE_URL}/jee-tracker` },
      ],
    },
  ],
};

export default function JeeTrackerPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="land">
        <header className="land-nav">
          <Link href="/" className="land-logo">
            <span className="land-logo-icon"><GraduationCap size={18} /></span>
            Focus<span className="land-logo-flow">Flow</span>
          </Link>
          <nav className="land-links" aria-label="Primary">
            <Link href="/jee-tracker" className="active">JEE Tracker</Link>
            <Link href="/dsa-tracker">DSA Tracker</Link>
            <Link href="/webdev-tracker">WebDev Tracker</Link>
            <Link href="/timer">Focus Timer</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/login" className="btn-notion-utility">Sign in</Link>
            <Link href="/signup" className="btn-notion-primary" style={{ padding: "8px 18px", fontSize: "14px" }}>
              Start free <ArrowRight size={14} />
            </Link>
          </nav>
        </header>

        <main style={{ maxWidth: 960, margin: "0 auto", padding: "40px 20px 80px" }}>
          <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--muted)", marginBottom: 28 }}>
            <Link href="/" style={{ color: "var(--muted)", textDecoration: "none" }}>Home</Link>
            <ChevronRight size={14} />
            <span style={{ color: "var(--fg)", fontWeight: 600 }}>JEE Tracker</span>
          </nav>

          <section className="land-hero" style={{ textAlign: "center", padding: "10px 0 40px" }}>
            <p className="land-badge"><Flame size={14} /> Built for Daily PCM Consistency</p>
            <h1 style={{ fontSize: "clamp(2rem, 4.5vw, 3.4rem)", fontWeight: 800, margin: "14px 0 16px", color: "var(--fg)", lineHeight: 1.15 }}>
              Free Online <span className="land-hero-accent">JEE Tracker</span> &amp; Study Timer
            </h1>
            <p className="land-sub" style={{ maxWidth: 720, margin: "0 auto 28px", color: "var(--muted)", fontSize: 16, lineHeight: 1.6 }}>
              Track Physics, Chemistry, and Maths sessions with a distraction-free focus counter, night-owl cross-midnight timetables, SM-2 spaced revision, and 20-week heatmaps — 100% free with zero ads.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: 14, flexWrap: "wrap" }}>
              <Link href="/signup" className="btn-notion-primary" style={{ padding: "12px 28px", fontSize: 15 }}>
                Start Free JEE Tracker <ArrowRight size={16} />
              </Link>
              <Link href="/timer" className="btn-notion-secondary" style={{ padding: "12px 24px", fontSize: 15 }}>
                Try Focus Timer (No Signup)
              </Link>
            </div>
          </section>

          <section style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16, margin: "40px 0" }}>
            {JEE_SUBJECTS.map((s) => (
              <div key={s.name} className="card" style={{ padding: 24, border: "1px solid var(--border)", background: "var(--surface)" }}>
                <div style={{ width: 40, height: 40, borderRadius: 10, background: s.bg, color: s.color, display: "grid", placeItems: "center", marginBottom: 14 }}>
                  <s.icon size={20} />
                </div>
                <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8, color: "var(--fg)" }}>{s.name}</h2>
                <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>{s.topics}</p>
              </div>
            ))}
          </section>

          <section style={{ margin: "52px 0" }}>
            <div style={{ textAlign: "center", marginBottom: 28 }}>
              <h2 style={{ fontSize: 24, fontWeight: 800, color: "var(--fg)", marginBottom: 8 }}>
                Everything a JEE Aspirant Needs in One Lightweight App
              </h2>
              <p style={{ color: "var(--muted)", fontSize: 14 }}>
                No spreadsheets, no bloated ads, and no lag during long mock-test or PYQ blocks.
              </p>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 16 }}>
              <div className="card" style={{ padding: 22, border: "1px solid var(--border)", background: "var(--surface)" }}>
                <Timer size={20} style={{ color: "#2e8cff", marginBottom: 10 }} />
                <h3 style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6, color: "var(--fg)" }}>Pomodoro, 50/10 &amp; 90/20 Focus Counter</h3>
                <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
                  Switch between Pomodoro, custom countdown, and stopwatch modes. Every completed sprint logs automatically to the right subject.
                </p>
              </div>
              <div className="card" style={{ padding: 22, border: "1px solid var(--border)", background: "var(--surface)" }}>
                <CalendarClock size={20} style={{ color: "#1aae39", marginBottom: 10 }} />
                <h3 style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6, color: "var(--fg)" }}>Cross-Midnight Timetable</h3>
                <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
                  Plan late-night study schedules cleanly past 00:00. Launch the timer directly from your active slot with topic presets intact.
                </p>
              </div>
              <div className="card" style={{ padding: 22, border: "1px solid var(--border)", background: "var(--surface)" }}>
                <Brain size={20} style={{ color: "#f59e0b", marginBottom: 10 }} />
                <h3 style={{ fontSize: 15.5, fontWeight: 700, marginBottom: 6, color: "var(--fg)" }}>SM-2 Formula &amp; PYQ Revision</h3>
                <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.5, margin: 0 }}>
                  Schedule organic reactions, physics derivations, and tricky PYQs with SuperMemo SM-2 intervals so recall stays sharp before exam day.
                </p>
              </div>
            </div>
          </section>

          <section style={{ margin: "60px 0" }}>
            <h2 style={{ fontSize: 22, fontWeight: 800, color: "var(--fg)", marginBottom: 20 }}>
              Frequently Asked Questions About JEE Tracking
            </h2>
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {FAQS.map((f, i) => (
                <div key={i} className="card" style={{ padding: "20px 24px", border: "1px solid var(--border)", background: "var(--surface)" }}>
                  <h3 style={{ fontSize: 15, fontWeight: 700, marginBottom: 8, color: "var(--fg)" }}>{f.q}</h3>
                  <p style={{ fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6, margin: 0 }}>{f.a}</p>
                </div>
              ))}
            </div>
          </section>

          <section className="card" style={{ padding: 40, textAlign: "center", background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 20 }}>
            <h2 style={{ fontSize: 24, fontWeight: 800, marginBottom: 10, color: "var(--fg)" }}>
              Start Logging Your JEE Study Streak Today
            </h2>
            <p style={{ color: "var(--muted)", fontSize: 14.5, maxWidth: 560, margin: "0 auto 24px" }}>
              Create a free account in 20 seconds or open the guest focus timer immediately with zero signup.
            </p>
            <div style={{ display: "flex", justifyContent: "center", gap: 12, flexWrap: "wrap" }}>
              <Link href="/signup" className="btn-notion-primary" style={{ padding: "12px 28px", fontSize: 15 }}>
                Create Free Account <ArrowRight size={16} />
              </Link>
              <Link href="/study-tracker" className="btn-notion-secondary" style={{ padding: "12px 22px", fontSize: 15 }}>
                Explore Study Tracker
              </Link>
            </div>
          </section>
        </main>

        <footer className="land-footer">
          <p><strong>Focus<span className="land-logo-flow">Flow</span></strong> — Free study &amp; JEE tracker created by <strong>{AUTHOR_INFO.name}</strong>.</p>
          <nav aria-label="Footer">
            <Link href="/about">About</Link>
            <Link href="/jee-tracker">JEE Tracker</Link>
            <Link href="/dsa-tracker">DSA Tracker</Link>
            <Link href="/webdev-tracker">WebDev Tracker</Link>
            <Link href="/study-tracker">Study Tracker</Link>
            <Link href="/timer">Focus Timer</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/signup">Create account</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </footer>
      </div>
    </>
  );
}
