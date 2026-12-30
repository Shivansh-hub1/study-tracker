"use client";

import React, { useState } from "react";
import { ShieldCheck, Copy, Check, KeyRound } from "lucide-react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";

export default function TwoFactorCard({ enabled, onChange }: { enabled: boolean; onChange: () => void }) {
  const { toast } = useToast();
  const [setup, setSetup] = useState<{ secret: string; otpauthUrl: string } | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [disableCode, setDisableCode] = useState("");
  const [backups, setBackups] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const startSetup = async () => {
    setBusy(true);
    try {
      const res = await api("/api/auth/2fa/setup", { method: "POST" });
      let nextQr: string | null = null;
      try {
        // Render locally in the browser so otpauth:// secret never leaves the client.
        const QRCode = (await import("qrcode")).default;
        nextQr = await QRCode.toDataURL(res.otpauthUrl, {
          width: 176,
          margin: 2,
          errorCorrectionLevel: "M",
          color: { dark: "#000000", light: "#ffffff" },
        });
      } catch {
        nextQr = null;
      }
      setSetup({ secret: res.secret, otpauthUrl: res.otpauthUrl });
      setQrDataUrl(nextQr);
      setBackups(null);
      setCode("");
    } catch (e: any) {
      toast(e.message || "Could not start 2FA setup", "error");
    }
    setBusy(false);
  };

  const confirmEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api("/api/auth/2fa/verify", {
        method: "POST",
        body: JSON.stringify({ code }),
      });
      setBackups(res.backupCodes || []);
      setSetup(null);
      setQrDataUrl(null);
      setCode("");
      toast("Two-factor authentication enabled", "success");
      onChange();
    } catch (e: any) {
      toast(e.message || "Invalid code", "error");
    }
    setBusy(false);
  };

  const disable = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/auth/2fa/disable", {
        method: "POST",
        body: JSON.stringify({ code: disableCode }),
      });
      setDisableCode("");
      setBackups(null);
      toast("Two-factor authentication turned off", "success");
      onChange();
    } catch (e: any) {
      toast(e.message || "Could not disable 2FA", "error");
    }
    setBusy(false);
  };

  const copy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      toast("Copied to clipboard", "success");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast("Copy failed", "error");
    }
  };

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <ShieldCheck size={16} style={{ color: enabled ? "#10b981" : "var(--accent)" }} /> Two-Factor Authentication (2FA)
        </h2>
        <span className="badge" style={enabled ? { background: "#10b98122", color: "#10b981" } : { background: "var(--surface-2)", color: "var(--muted)" }}>
          {enabled ? "Enabled" : "Off"}
        </span>
      </div>
      <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 14px", lineHeight: 1.55 }}>
        Protect your account with any TOTP authenticator app (Google Authenticator, Authy, 1Password, or Bitwarden).
      </p>

      {backups && backups.length > 0 && (
        <div style={{ padding: 14, borderRadius: 12, background: "var(--surface-2)", border: "1px solid var(--border)", marginBottom: 14 }}>
          <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>Save these single-use backup codes now</div>
          <p style={{ fontSize: 12, color: "var(--muted)", margin: "0 0 10px" }}>They will not be shown again.</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(110px, 1fr))", gap: 6, fontFamily: "monospace", fontSize: 13, marginBottom: 10 }}>
            {backups.map((b) => (
              <span key={b} style={{ padding: "5px 8px", borderRadius: 6, background: "var(--surface)", border: "1px solid var(--border)", textAlign: "center" }}>{b}</span>
            ))}
          </div>
          <button type="button" className="btn btn-sm" onClick={() => copy(backups.join("\n"))}>
            {copied ? <Check size={13} /> : <Copy size={13} />} Copy backup codes
          </button>
        </div>
      )}

      {!enabled && !setup && (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={startSetup}>
          <KeyRound size={15} /> {busy ? "Preparing…" : "Set up authenticator app"}
        </button>
      )}

      {!enabled && setup && (
        <form onSubmit={confirmEnable} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, minWidth: 0 }}>
          <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap", padding: 14, borderRadius: 10, background: "var(--surface-2)", border: "1px solid var(--border)", minWidth: 0 }}>
            {qrDataUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={qrDataUrl}
                alt="2FA authenticator QR code"
                width={176}
                height={176}
                style={{ width: 176, height: 176, borderRadius: 10, background: "#ffffff", padding: 4, flexShrink: 0, display: "block" }}
              />
            )}
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 6 }}>
                {qrDataUrl ? "Scan this QR code in your authenticator app, or enter the setup key manually:" : "Add this setup key in your authenticator app:"}
              </div>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
                <code style={{ fontSize: 13.5, fontWeight: 700, letterSpacing: 1, overflowWrap: "anywhere", wordBreak: "break-word", minWidth: 0, maxWidth: "100%" }}>{setup.secret}</code>
                <button type="button" className="btn btn-sm" onClick={() => copy(setup.secret)}>
                  {copied ? <Check size={13} /> : <Copy size={13} />} Copy
                </button>
                <a className="btn btn-sm" href={setup.otpauthUrl}>Open app</a>
              </div>
            </div>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", minWidth: 0 }}>
            <div className="field" style={{ flex: "1 1 140px", minWidth: 0, margin: 0 }}>
              <label className="label">6-digit code from app</label>
              <input className="input" inputMode="numeric" pattern="[0-9\s]{6,8}" maxLength={8} required value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" autoComplete="one-time-code" />
            </div>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? "Verifying…" : "Enable 2FA"}
            </button>
            <button type="button" className="btn" onClick={() => { setSetup(null); setQrDataUrl(null); }}>Cancel</button>
          </div>
        </form>
      )}

      {enabled && (
        <form onSubmit={disable} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
          <div className="field" style={{ flex: "1 1 200px", margin: 0 }}>
            <label className="label">Authenticator or backup code to turn off</label>
            <input className="input" required value={disableCode} onChange={(e) => setDisableCode(e.target.value)} placeholder="6-digit code or XXXX-XXXX" />
          </div>
          <button type="submit" className="btn" disabled={busy} style={{ color: "var(--danger)" }}>
            {busy ? "Disabling…" : "Disable 2FA"}
          </button>
        </form>
      )}
    </div>
  );
}
