"use client";

import React, { useEffect, useId, useRef, useState } from "react";
import { Smartphone, Send, CheckCircle2 } from "lucide-react";

type PhoneCfg = {
  configured: boolean;
  apiKey: string;
  authDomain: string;
  projectId: string;
};

function toE164(raw: string): string | null {
  const cleaned = raw.replace(/[\s\-().]/g, "");
  if (/^[6-9]\d{9}$/.test(cleaned)) return `+91${cleaned}`;
  if (/^\+[1-9]\d{7,14}$/.test(cleaned)) return cleaned;
  return null;
}

export default function FirebasePhoneOtp({
  buttonLabel = "Send OTP",
  verifyLabel = "Verify OTP",
  phoneHint,
  disabled,
  onVerified,
  onError,
}: {
  buttonLabel?: string;
  verifyLabel?: string;
  phoneHint?: string;
  disabled?: boolean;
  onVerified: (idToken: string, phone: string) => Promise<void> | void;
  onError?: (msg: string) => void;
}) {
  const [cfg, setCfg] = useState<PhoneCfg | null>(null);
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const confirmRef = useRef<any>(null);
  const authRef = useRef<any>(null);
  const recaptchaRef = useRef<any>(null);
  const recaptchaId = "ff-rc-" + useId().replace(/[^a-zA-Z0-9_-]/g, "");

  useEffect(() => {
    let alive = true;
    fetch("/api/auth/phone/config")
      .then((r) => r.json())
      .then((j) => { if (alive) setCfg(j); })
      .catch(() => { if (alive) setCfg({ configured: false, apiKey: "", authDomain: "", projectId: "" }); });
    return () => {
      alive = false;
      try { recaptchaRef.current?.clear?.(); } catch {}
      recaptchaRef.current = null;
    };
  }, []);

  const fail = (msg: string) => {
    setErr(msg);
    onError?.(msg);
  };

  const sendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cfg?.configured) return fail("Firebase Phone Auth is not configured yet.");
    const e164 = toE164(phone);
    if (!e164) return fail("Enter a valid mobile number (e.g. +919876543210 or 10-digit Indian number).");

    setBusy(true);
    setErr(null);
    try {
      const [{ initializeApp, getApps }, authMod] = await Promise.all([
        import("firebase/app"),
        import("firebase/auth"),
      ]);
      const app = getApps().length
        ? getApps()[0]
        : initializeApp({ apiKey: cfg.apiKey, authDomain: cfg.authDomain, projectId: cfg.projectId });
      const auth = authMod.getAuth(app);
      authRef.current = { auth, signOut: authMod.signOut };

      try { recaptchaRef.current?.clear?.(); } catch {}
      const verifier = new authMod.RecaptchaVerifier(auth, recaptchaId, { size: "normal" });
      recaptchaRef.current = verifier;

      confirmRef.current = await authMod.signInWithPhoneNumber(auth, e164, verifier);
      setPhone(e164);
      setStep("otp");
      setOtp("");
    } catch (e: any) {
      const code = String(e?.code || "");
      if (code.includes("too-many-requests")) fail("Too many OTP attempts. Wait a bit and try again.");
      else if (code.includes("quota-exceeded")) fail("Daily free Firebase SMS quota reached (10/day).");
      else if (code.includes("captcha")) fail("reCAPTCHA check failed. Please try again.");
      else fail(e?.message || "Could not send SMS OTP.");
      try { recaptchaRef.current?.clear?.(); } catch {}
      recaptchaRef.current = null;
    }
    setBusy(false);
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!confirmRef.current) return fail("Request an OTP first.");
    const cleanOtp = otp.replace(/\s+/g, "");
    if (!/^\d{6}$/.test(cleanOtp)) return fail("Enter the 6-digit SMS code.");

    setBusy(true);
    setErr(null);
    try {
      const cred = await confirmRef.current.confirm(cleanOtp);
      const idToken = await cred.user.getIdToken(true);
      await onVerified(idToken, cred.user.phoneNumber || phone);
    } catch (e: any) {
      const code = String(e?.code || "");
      if (code.includes("invalid-verification-code")) fail("Incorrect OTP code. Please check the SMS.");
      else if (code.includes("code-expired")) fail("OTP expired. Request a new code.");
      else fail(e?.message || "OTP verification failed.");
    } finally {
      try { await authRef.current?.signOut(authRef.current.auth); } catch {}
      setBusy(false);
    }
  };

  if (cfg === null) {
    return <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>Checking Firebase Phone Auth…</p>;
  }
  if (!cfg.configured) {
    return (
      <div style={{ padding: 12, borderRadius: 10, border: "1px solid var(--border)", background: "var(--surface-2)", fontSize: 12.5, color: "var(--muted)", lineHeight: 1.55 }}>
        Firebase Phone Auth is not configured yet. Set <code>NEXT_PUBLIC_FIREBASE_API_KEY</code>,{" "}
        <code>NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN</code>, and <code>NEXT_PUBLIC_FIREBASE_PROJECT_ID</code>{" "}
        (plus <code>ADMIN_PHONE_ALLOWLIST</code> for OTP admin signup).
      </div>
    );
  }

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, minWidth: 0 }}>
      {err && (
        <div style={{ padding: "8px 10px", borderRadius: 8, border: "1px solid var(--danger)", background: "rgba(235,87,87,0.08)", color: "var(--danger)", fontSize: 12.5 }}>
          {err}
        </div>
      )}
      {step === "phone" ? (
        <form onSubmit={sendOtp} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, minWidth: 0 }}>
          <div className="field" style={{ margin: 0 }}>
            <label className="label" style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <Smartphone size={13} /> Mobile number {phoneHint ? `(linked: ${phoneHint})` : ""}
            </label>
            <input
              className="input"
              type="tel"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+919876543210"
              autoComplete="tel"
            />
          </div>
          <div id={recaptchaId} style={{ overflowX: "auto", maxWidth: "100%" }} />
          <button type="submit" className="btn btn-primary btn-block" disabled={busy || disabled}>
            <Send size={15} /> {busy ? "Sending OTP…" : buttonLabel}
          </button>
        </form>
      ) : (
        <form onSubmit={verifyOtp} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, minWidth: 0 }}>
          <div className="field" style={{ margin: 0 }}>
            <label className="label">6-digit SMS OTP sent to {phone}</label>
            <input
              className="input"
              inputMode="numeric"
              pattern="[0-9\s]{6,8}"
              maxLength={8}
              required
              autoFocus
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
              autoComplete="one-time-code"
            />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="submit" className="btn btn-primary" disabled={busy} style={{ flex: "1 1 140px" }}>
              <CheckCircle2 size={15} /> {busy ? "Verifying…" : verifyLabel}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setStep("phone");
                setOtp("");
                confirmRef.current = null;
                try { recaptchaRef.current?.clear?.(); } catch {}
                recaptchaRef.current = null;
              }}
            >
              Change number
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
