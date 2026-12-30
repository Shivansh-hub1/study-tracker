"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { GraduationCap, UserPlus } from "lucide-react";
import { FieldError } from "@/components/ui";
import { useToast } from "@/components/Providers";
import GoogleAuthButton from "@/components/GoogleAuthButton";

const FirebasePhoneOtp = dynamic(() => import("@/components/FirebasePhoneOtp"), { ssr: false });

export default function SignupPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [dpdpConsent, setDpdpConsent] = useState(false);
  const [emailConsent, setEmailConsent] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nextUrl, setNextUrl] = useState<string | null>(null);
  const [otpConfigured, setOtpConfigured] = useState(false);
  const [adminOtpMode, setAdminOtpMode] = useState(false);

  useEffect(() => {
    fetch("/api/auth/phone/config")
      .then((r) => r.json())
      .then((j) => setOtpConfigured(!!j?.configured))
      .catch(() => {});
  }, []);

  const finishAdminOtpSignup = async (idToken: string) => {
    if (!dpdpConsent) {
      setErr("Please accept the standalone DPDP Privacy Notice to create an account.");
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/auth/phone/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ idToken, mode: "signup", name, dpdpConsent }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setErr(j.error || "Admin phone OTP sign-up failed");
      return;
    }
    toast("Admin account ready!", "success");
    const dest = nextUrl && nextUrl.startsWith("/") && !nextUrl.startsWith("//") ? nextUrl : "/dashboard";
    router.push(dest);
    router.refresh();
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const n = params.get("next");
    if (n && n.startsWith("/") && !n.startsWith("//")) setNextUrl(n);

    const errorParam = params.get("error");
    if (errorParam) {
      const errorMap: Record<string, string> = {
        google_not_configured: "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.",
        access_denied: "Google sign-up was cancelled.",
        invalid_state: "Authentication session expired. Please try again.",
        token_exchange_failed: "Failed to authenticate with Google. Please try again.",
        userinfo_failed: "Failed to retrieve your Google profile.",
        no_email: "Google did not provide a verified email address.",
      };
      setErr(errorMap[errorParam] || "Google sign-up failed. Please try again.");
    }
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dpdpConsent) {
      setErr("Please accept the standalone DPDP Privacy Notice to create an account.");
      return;
    }
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/auth/signup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, email, password, dpdpConsent, emailConsent }),
    });
    setBusy(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error || "Signup failed");
      return;
    }
    toast("Account created — let's get studying!", "success");
    const dest = nextUrl && nextUrl.startsWith("/") && !nextUrl.startsWith("//") ? nextUrl : "/dashboard";
    router.push(dest);
    router.refresh();
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-hero">
          <div className="logo"><GraduationCap size={28} /></div>
          <h1 style={{ fontSize: 26 }}>Join Focus<span className="glow-text">Flow</span></h1>
          <p style={{ color: "var(--muted)", fontSize: 14, marginTop: 6 }}>Track sessions, follow DSA + WebDev journeys, watch yourself grow</p>
        </div>
        <div className="card">
          <FieldError msg={err} />

          {adminOtpMode ? (
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0 }}>
              <p style={{ fontSize: 13, color: "var(--muted)", margin: 0, lineHeight: 1.55 }}>
                Restricted to allowlisted admin phone numbers (<code>ADMIN_PHONE_ALLOWLIST</code>).
              </p>
              <div className="field" style={{ margin: 0 }}>
                <label className="label">Name</label>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Admin" autoComplete="name" />
              </div>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, fontSize: 12.5, color: "var(--text)", cursor: "pointer" }}>
                <input type="checkbox" checked={dpdpConsent} onChange={(e) => setDpdpConsent(e.target.checked)} style={{ marginTop: 3 }} />
                <span>I agree to the <Link href="/privacy" target="_blank" style={{ color: "var(--accent)", fontWeight: 600 }}>DPDP Privacy Notice</Link> (required).</span>
              </label>
              <FirebasePhoneOtp
                buttonLabel="Send OTP"
                verifyLabel="Verify & create admin"
                disabled={busy || !dpdpConsent}
                onVerified={finishAdminOtpSignup}
                onError={(m) => setErr(m)}
              />
              <button type="button" className="btn btn-block" onClick={() => { setAdminOtpMode(false); setErr(null); }}>
                Back to email sign-up
              </button>
            </div>
          ) : (
            <>
          <GoogleAuthButton mode="signup" nextUrl={nextUrl} />

          <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0", color: "var(--muted)", fontSize: 12 }}>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            <span>OR SIGN UP WITH EMAIL</span>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>

          <form onSubmit={submit}>
            <div className="field">
              <label className="label">Name</label>
              <input className="input" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Ada Lovelace" autoComplete="name" />
            </div>
            <div className="field">
              <label className="label">Email</label>
              <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            </div>
            <div className="field">
              <label className="label">Password</label>
              <input className="input" type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 6 characters" autoComplete="new-password" />
            </div>

            <div style={{ padding: "10px 12px", borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface-2)", marginBottom: 12, fontSize: 12.5, lineHeight: 1.55, color: "var(--muted)" }}>
              <div style={{ fontWeight: 700, color: "var(--text)", marginBottom: 4 }}>DPDP Standalone Notice Summary</div>
              We process your name, email, password hash, study sessions, and optional expense entries solely to run your study tracker (zero ad tracking, withdraw or erase anytime).{" "}
              <Link href="/privacy" target="_blank" style={{ color: "var(--accent)", fontWeight: 600 }}>Read full Privacy Notice →</Link>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 8, color: "var(--text)", cursor: "pointer" }}>
                <input type="checkbox" checked={dpdpConsent} onChange={(e) => setDpdpConsent(e.target.checked)} style={{ marginTop: 3 }} />
                <span>I agree to the processing of my personal data for the core study service (required).</span>
              </label>
              <label style={{ display: "flex", alignItems: "flex-start", gap: 8, marginTop: 6, color: "var(--muted)", cursor: "pointer" }}>
                <input type="checkbox" checked={emailConsent} onChange={(e) => setEmailConsent(e.target.checked)} style={{ marginTop: 3 }} />
                <span>Optional: Send me daily streak warnings &amp; weekly study summary emails.</span>
              </label>
            </div>

            <button className="btn btn-primary btn-lg btn-block" disabled={busy || !dpdpConsent} style={{ marginTop: 6 }}>
              {busy ? <span className="spinner" style={{ borderColor: "rgba(255,255,255,.3)", borderTopColor: "#fff" }} /> : <UserPlus size={17} />}
              Create account
            </button>
          </form>
          {otpConfigured && (
            <p style={{ textAlign: "center", fontSize: 12.5, marginTop: 10 }}>
              <button
                type="button"
                onClick={() => { setAdminOtpMode(true); setErr(null); }}
                style={{ background: "none", border: "none", padding: 0, color: "var(--accent)", fontWeight: 600, cursor: "pointer", fontSize: 12.5 }}
              >
                Admin? Sign up with phone OTP
              </button>
            </p>
          )}
          <hr className="divider" />
          <p style={{ textAlign: "center", fontSize: 13.5, color: "var(--muted)" }}>
            Already have an account?{" "}
            <Link href="/login" style={{ color: "var(--accent)", fontWeight: 600 }}>Sign in</Link>
          </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
