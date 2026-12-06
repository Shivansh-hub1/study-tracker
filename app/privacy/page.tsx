import type { Metadata } from "next";
import Link from "next/link";
import { GraduationCap, ArrowRight, Shield, Database, User, ChevronRight, Scale, Mail, FileCheck2 } from "lucide-react";
import { SITE_NAME, CANONICAL_SITE_URL } from "@/lib/seo";
import { DPDP_NOTICE_VERSION, DPDP_PURPOSES, GRIEVANCE_OFFICER } from "@/lib/dpdp";

export function generateMetadata(): Metadata {
  return {
    title: "Privacy Policy & DPDP Notice",
    description: "Standalone DPDP Act 2023 & Rules 2025 Privacy Notice for FocusFlow: itemized data purposes, granular consent controls, free data portability, and instant erasure.",
    alternates: { canonical: `${CANONICAL_SITE_URL}/privacy` },
    openGraph: {
      type: "website",
      siteName: SITE_NAME,
      title: "Privacy Notice (DPDP Compliant) — FocusFlow",
      description: "Plain-language privacy notice with itemized data purposes, easy consent withdrawal, nomination, and instant self-erasure.",
      url: `${CANONICAL_SITE_URL}/privacy`,
    },
    twitter: { card: "summary", title: "Privacy Notice — FocusFlow", description: "DPDP-compliant privacy notice for FocusFlow." },
    robots: { index: true, follow: true, googleBot: { index: true, follow: true } },
  };
}

const jsonLd = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "WebPage",
      "@id": `${CANONICAL_SITE_URL}/privacy#page`,
      name: "Privacy Policy & DPDP Notice",
      description: "FocusFlow standalone DPDP Rules 2025 privacy notice.",
      url: `${CANONICAL_SITE_URL}/privacy`,
    },
    {
      "@type": "BreadcrumbList",
      "@id": `${CANONICAL_SITE_URL}/privacy#breadcrumb`,
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: `${CANONICAL_SITE_URL}/` },
        { "@type": "ListItem", position: 2, name: "Privacy", item: `${CANONICAL_SITE_URL}/privacy` },
      ],
    },
  ],
};

export default function PrivacyPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <div className="land">
        <header className="land-nav">
          <Link href="/" className="land-logo">
            <span className="land-logo-icon"><GraduationCap size={22} /></span>
            Focus<span className="glow-text">Flow</span>
          </Link>
          <nav className="land-links" aria-label="Primary">
            <Link href="/#features">Features</Link>
            <Link href="/about">About</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/login">Sign in</Link>
            <Link href="/signup" className="btn btn-primary btn-sm">Start free <ArrowRight size={14} /></Link>
          </nav>
        </header>

        <main style={{ maxWidth: 860, margin: "0 auto", padding: "40px 20px" }}>
          <nav aria-label="Breadcrumb" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--muted)", marginBottom: 24 }}>
            <Link href="/" style={{ color: "var(--muted)", textDecoration: "none" }}>Home</Link>
            <ChevronRight size={14} />
            <span style={{ color: "var(--fg)", fontWeight: 600 }}>Standalone Privacy Notice (DPDP)</span>
          </nav>

          <h1 style={{ fontSize: 32, fontWeight: 800, marginBottom: 8, color: "var(--fg)" }}>
            Privacy Notice (DPDP Act 2023 &amp; Rules 2025)
          </h1>
          <p style={{ color: "var(--muted)", marginBottom: 28, fontSize: 14 }}>
            Notice Version <strong>{DPDP_NOTICE_VERSION}</strong> · Standalone plain-language notice (separate from{" "}
            <Link href="/terms" style={{ color: "var(--accent)" }}>Terms of Service</Link>). Zero third-party ads, analytics, or data selling.
          </p>

          <section id="dpdp-notice" style={{ marginBottom: 34 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 14, display: "flex", alignItems: "center", gap: 8, color: "var(--fg)" }}>
              <Shield size={20} className="glow-text" /> 1. Itemized Personal Data &amp; Specified Purposes (Rule 3)
            </h2>
            <div style={{ display: "grid", gap: 12 }}>
              {DPDP_PURPOSES.map((p) => (
                <div key={p.id} style={{ padding: "14px 16px", borderRadius: 12, border: "1px solid var(--border)", background: "var(--surface)" }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
                    <strong style={{ color: "var(--fg)", fontSize: 15 }}>{p.category}</strong>
                    <span style={{ fontSize: 11.5, padding: "2px 8px", borderRadius: 99, background: p.required ? "var(--accent-soft)" : "var(--surface-2)", color: p.required ? "var(--accent)" : "var(--muted)", fontWeight: 700 }}>
                      {p.required ? "Core Service" : "Optional Consent"}
                    </span>
                  </div>
                  <p style={{ margin: "0 0 6px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
                    <strong>Data collected:</strong> {p.fields}
                  </p>
                  <p style={{ margin: "0 0 6px", fontSize: 13.5, color: "var(--muted)", lineHeight: 1.6 }}>
                    <strong>Specified purpose:</strong> {p.purpose}
                  </p>
                  <p style={{ margin: 0, fontSize: 12.5, color: "var(--muted)" }}>
                    <strong>Retention:</strong> {p.retention}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section style={{ marginBottom: 32 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 12, display: "flex", alignItems: "center", gap: 8, color: "var(--fg)" }}>
              <Database size={20} className="glow-text" /> 2. Security Safeguards, Retention &amp; Breach Notice (Rules 6–8)
            </h2>
            <ul style={{ lineHeight: 1.85, color: "var(--muted)", paddingLeft: 20 }}>
              <li><strong>Security Safeguards:</strong> Passwords are salted bcrypt hashes; sessions use signed <code>HttpOnly</code> tokens over TLS; public <code>/u/handle</code> pages only appear when explicitly opted in.</li>
              <li><strong>Purpose Limitation &amp; Deletion:</strong> Password reset links expire in 60 minutes; study room states expire after 24 hours. Erasing your account deletes all personal tables immediately.</li>
              <li><strong>Breach Intimation:</strong> In the event of any personal data breach posing risk, affected users are notified promptly in-app (and via registered email/DPBI workflow under Rule 7).</li>
            </ul>
          </section>

          <section style={{ marginBottom: 32 }}>
            <h2 style={{ fontSize: 20, fontWeight: 700, marginBottom: 12, display: "flex", alignItems: "center", gap: 8, color: "var(--fg)" }}>
              <FileCheck2 size={20} className="glow-text" /> 3. Your DPDP Data Principal Rights
            </h2>
            <ul style={{ lineHeight: 1.85, color: "var(--muted)", paddingLeft: 20 }}>
              <li><strong>Right to Access &amp; Free Export (Sec. 11):</strong> Download your complete CSV/JSON dataset and consent history unconditionally for free in <Link href="/settings" style={{ color: "var(--accent)" }}>Settings</Link> (no XP lock).</li>
              <li><strong>Right to Withdraw Consent (Sec. 6 / Rule 4):</strong> Disable study emails, hide your public profile, or clear push subscriptions in one tap in Settings.</li>
              <li><strong>Right to Correction &amp; Erasure (Sec. 12):</strong> Edit your details or permanently erase your entire account via self-service deletion in Settings.</li>
              <li><strong>Right to Nominate (Sec. 14):</strong> Designate a nominee in Settings to exercise your account rights in the event of incapacity.</li>
            </ul>
          </section>

          <section style={{ marginBottom: 32, padding: 18, borderRadius: 12, border: "1px solid var(--border)", background: "var(--surface)" }}>
            <h2 style={{ fontSize: 18, fontWeight: 700, marginBottom: 10, display: "flex", alignItems: "center", gap: 8, color: "var(--fg)" }}>
              <Scale size={18} className="glow-text" /> 4. Grievance Officer &amp; Complaint Redressal (Sec. 13)
            </h2>
            <p style={{ margin: "0 0 8px", color: "var(--muted)", lineHeight: 1.7, fontSize: 14 }}>
              <strong>Contact:</strong> {GRIEVANCE_OFFICER.name} ·{" "}
              <a href={`mailto:${GRIEVANCE_OFFICER.email}`} style={{ color: "var(--accent)" }}>
                <Mail size={13} style={{ display: "inline", verticalAlign: "middle", marginRight: 4 }} />
                {GRIEVANCE_OFFICER.email}
              </a>
            </p>
            <p style={{ margin: "0 0 8px", color: "var(--muted)", lineHeight: 1.7, fontSize: 13.5 }}>
              <strong>Timeline:</strong> {GRIEVANCE_OFFICER.responseSla}
            </p>
            <p style={{ margin: 0, color: "var(--muted)", fontSize: 13.5 }}>
              Signed-in users can file and track timestamped grievances directly in{" "}
              <Link href="/settings" style={{ color: "var(--accent)", fontWeight: 600 }}>Account &amp; DPDP Settings →</Link>
            </p>
          </section>

          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <Link href="/settings" className="btn btn-primary btn-sm">
              <User size={14} /> Manage Consents &amp; Data
            </Link>
            <Link href="/terms" className="btn btn-sm">Terms of Service</Link>
          </div>
        </main>

        <footer className="land-footer">
          <p><strong>Focus<span className="glow-text">Flow</span></strong> — Deep-focus study tracker.</p>
          <nav aria-label="Footer">
            <Link href="/about">About</Link>
            <Link href="/privacy">Privacy</Link>
            <Link href="/terms">Terms</Link>
            <Link href="/blog">Blog</Link>
            <Link href="/signup">Create account</Link>
            <Link href="/login">Sign in</Link>
          </nav>
        </footer>
      </div>
    </>
  );
}
