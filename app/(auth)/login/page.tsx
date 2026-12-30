"use client";

import { playSound } from "@/lib/sounds";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, LogIn } from "lucide-react";
import { FieldError } from "@/components/ui";
import { useToast } from "@/components/Providers";
import GoogleAuthButton from "@/components/GoogleAuthButton";

export default function LoginPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [nextUrl, setNextUrl] = useState<string | null>(null);
  const [need2fa, setNeed2fa] = useState(false);
  const [challengeToken, setChallengeToken] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState("");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const n = params.get("next");
    if (n && n.startsWith("/") && !n.startsWith("//")) setNextUrl(n);
    if (params.get("2fa") === "1") setNeed2fa(true);

    const errorParam = params.get("error");
    if (errorParam) {
      const errorMap: Record<string, string> = {
        google_not_configured: "Google Sign-In is not configured yet. Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET in .env.",
        access_denied: "Google sign-in was cancelled.",
        invalid_state: "Authentication session expired. Please try again.",
        token_exchange_failed: "Failed to authenticate with Google. Please try again.",
        userinfo_failed: "Failed to retrieve your Google profile.",
        no_email: "Google did not provide a verified email address.",
      };
      setErr(errorMap[errorParam] || "Google sign-in failed. Please try again.");
    }
  }, []);

  const submit = async (e?: React.FormEvent, creds?: { email: string; password: string }) => {
    e?.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creds || { email, password }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setErr(j.error || "Login failed");
      return;
    }
    if (j.requires2fa) {
      setChallengeToken(j.challengeToken || null);
      setNeed2fa(true);
      setOtpCode("");
      return;
    }
    playSound("success");
    toast("Welcome back!", "success");
    const dest = nextUrl && nextUrl.startsWith("/") && !nextUrl.startsWith("//") ? nextUrl : "/dashboard";
    router.push(dest);
    router.refresh();
  };

  const submit2fa = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/auth/2fa/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ challengeToken, code: otpCode }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setErr(j.error || "Invalid verification code");
      return;
    }
    playSound("success");
    toast("Welcome back!", "success");
    const dest = nextUrl && nextUrl.startsWith("/") && !nextUrl.startsWith("//") ? nextUrl : "/dashboard";
    router.push(dest);
    router.refresh();
  };

  return (
    <div className="auth-wrap">
      <div className="auth-card">
        <div className="auth-hero">
          <div className="logo"><GraduationCap size={28} /></div>
          <h1 style={{ fontSize: 26 }}>Focus<span className="glow-text">Flow</span></h1>
          <p style={{ color: "var(--muted)", fontSize: 14, marginTop: 6 }}>Sign in to continue your learning streak</p>
        </div>
        <div className="card">
          <FieldError msg={err} />

          {need2fa ? (
            <form onSubmit={submit2fa}>
              <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.55 }}>
                Enter the 6-digit code from your authenticator app or a single-use backup code.
              </p>
              <div className="field">
                <label className="label">Verification code</label>
                <input
                  className="input"
                  required
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456 or XXXX-XXXX"
                  autoComplete="one-time-code"
                />
              </div>
              <button className="btn btn-primary btn-lg btn-block" disabled={busy} style={{ marginTop: 6 }}>
                {busy ? <span className="spinner" style={{ borderColor: "rgba(255,255,255,.3)", borderTopColor: "#fff" }} /> : <LogIn size={17} />}
                Verify &amp; sign in
              </button>
              <button
                type="button"
                className="btn btn-block"
                style={{ marginTop: 8 }}
                onClick={() => { setNeed2fa(false); setChallengeToken(null); setOtpCode(""); setErr(null); }}
              >
                Back to password login
              </button>
            </form>
          ) : (
            <>
          <GoogleAuthButton mode="signin" nextUrl={nextUrl} />

          <div style={{ display: "flex", alignItems: "center", gap: 12, margin: "16px 0", color: "var(--muted)", fontSize: 12 }}>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
            <span>OR CONTINUE WITH EMAIL</span>
            <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
          </div>

          <form onSubmit={submit}>
            <div className="field">
              <label className="label">Email</label>
              <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" autoComplete="email" />
            </div>
            <div className="field">
              <label className="label">Password</label>
              <input className="input" type="password" required value={password} onChange={(e) => setPassword(e.target.value)} placeholder="••••••••" autoComplete="current-password" />
            </div>
            <button className="btn btn-primary btn-lg btn-block" disabled={busy} style={{ marginTop: 6 }}>
              {busy ? <span className="spinner" style={{ borderColor: "rgba(255,255,255,.3)", borderTopColor: "#fff" }} /> : <LogIn size={17} />}
              Sign in
            </button>
          </form>
          <p style={{ textAlign: "center", fontSize: 13.5, marginTop: 10 }}>
            <Link href="/forgot" style={{ color: "var(--muted)", fontWeight: 600 }}>Forgot password?</Link>
          </p>
          <hr className="divider" />
          <p style={{ textAlign: "center", fontSize: 13.5, color: "var(--muted)" }}>
            New here?{" "}
            <Link href="/signup" style={{ color: "var(--accent)", fontWeight: 600 }}>Create an account</Link>
          </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
