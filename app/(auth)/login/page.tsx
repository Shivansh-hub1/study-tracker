"use client";

import { playSound } from "@/lib/sounds";
import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GraduationCap, LogIn, Mail, ShieldCheck, Smartphone } from "lucide-react";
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
  const [adminCheck, setAdminCheck] = useState<{
    adminPrompt: boolean;
    has2fa: boolean;
    hasPhone: boolean;
    phoneHint: string;
    emailConfigured: boolean;
  } | null>(null);
  const [adminOtpChannel, setAdminOtpChannel] = useState<"email" | "sms" | null>(null);
  const [adminOtpHint, setAdminOtpHint] = useState("");
  const checkedEmailRef = useRef("");

  const checkAdminEmail = async (rawEmail: string) => {
    const em = rawEmail.trim().toLowerCase();
    if (!em || !em.includes("@") || checkedEmailRef.current === em) return;
    checkedEmailRef.current = em;
    try {
      const r = await fetch("/api/auth/admin-otp/check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: em }),
      });
      const j = await r.json().catch(() => null);
      setAdminCheck(j?.adminPrompt ? j : null);
    } catch {}
  };

  const sendAdminOtp = async (channel: "email" | "sms") => {
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/auth/admin-otp/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel, purpose: "login", email }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setErr(j.error || `Could not send ${channel.toUpperCase()} OTP`);
      return;
    }
    setAdminOtpChannel(channel);
    setAdminOtpHint(j.hint || "");
    setOtpCode("");
    toast(channel === "email" ? "Admin OTP sent to your email" : "Admin OTP sent via Textbelt SMS", "success");
  };

  const submitAdminOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminOtpChannel) return;
    setBusy(true);
    setErr(null);
    const res = await fetch("/api/auth/admin-otp/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ channel: adminOtpChannel, purpose: "login", email, code: otpCode }),
    });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setErr(j.error || "Invalid OTP code");
      return;
    }
    playSound("success");
    toast("Welcome back!", "success");
    const dest = nextUrl && nextUrl.startsWith("/") && !nextUrl.startsWith("//") ? nextUrl : "/dashboard";
    router.push(dest);
    router.refresh();
  };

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
          ) : adminOtpChannel ? (
            <form onSubmit={submitAdminOtp}>
              <p style={{ fontSize: 13.5, color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.55 }}>
                Enter the 6-digit admin OTP sent via {adminOtpChannel === "email" ? "Resend email" : "Textbelt SMS"}{adminOtpHint ? ` to ${adminOtpHint}` : ""}.
              </p>
              <div className="field">
                <label className="label">6-digit OTP code</label>
                <input
                  className="input"
                  inputMode="numeric"
                  pattern="[0-9\s]{6,8}"
                  maxLength={8}
                  required
                  autoFocus
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                  placeholder="123456"
                  autoComplete="one-time-code"
                />
              </div>
              <button className="btn btn-primary btn-lg btn-block" disabled={busy} style={{ marginTop: 6 }}>
                {busy ? <span className="spinner" style={{ borderColor: "rgba(255,255,255,.3)", borderTopColor: "#fff" }} /> : <LogIn size={17} />}
                Verify &amp; sign in
              </button>
              <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                <button type="button" className="btn" style={{ flex: 1 }} disabled={busy} onClick={() => sendAdminOtp(adminOtpChannel)}>
                  Resend
                </button>
                <button type="button" className="btn" style={{ flex: 1 }} onClick={() => { setAdminOtpChannel(null); setOtpCode(""); setErr(null); }}>
                  Back
                </button>
              </div>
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
              <input
                className="input"
                type="email"
                required
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (adminCheck && e.target.value.trim().toLowerCase() !== checkedEmailRef.current) {
                    setAdminCheck(null);
                  }
                }}
                onBlur={() => checkAdminEmail(email)}
                placeholder="you@example.com"
                autoComplete="email"
              />
            </div>

            {adminCheck?.adminPrompt && (
              <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface-2)", marginBottom: 14, display: "grid", gap: 8 }}>
                <div style={{ fontSize: 12.5, fontWeight: 700, display: "flex", alignItems: "center", gap: 6 }}>
                  <ShieldCheck size={14} style={{ color: "var(--accent)" }} /> Admin verification options
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", lineHeight: 1.45 }}>
                  Use <strong>Password{adminCheck.has2fa ? " + 2FA" : ""}</strong> below, or sign in directly with a one-time code:
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button type="button" className="btn btn-sm" disabled={busy || !adminCheck.emailConfigured} onClick={() => sendAdminOtp("email")}>
                    <Mail size={13} /> Email OTP (Resend)
                  </button>
                  <button type="button" className="btn btn-sm" disabled={busy || !adminCheck.hasPhone} onClick={() => sendAdminOtp("sms")}>
                    <Smartphone size={13} /> SMS OTP (Textbelt)
                  </button>
                </div>
                {!adminCheck.hasPhone && (
                  <div style={{ fontSize: 11.5, color: "var(--muted)" }}>Link your mobile number in Settings → Account &amp; Data to enable SMS OTP.</div>
                )}
              </div>
            )}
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
