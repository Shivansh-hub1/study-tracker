"use client";

import React, { useState } from "react";
import { Smartphone, Trash2, Send, CheckCircle2 } from "lucide-react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";

export default function AdminPhoneCard({ phone, onChange }: { phone?: string | null; onChange: () => void }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [rawPhone, setRawPhone] = useState("");
  const [code, setCode] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const sendCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api("/api/auth/admin-otp/send", {
        method: "POST",
        body: JSON.stringify({ channel: "sms", purpose: "link", phone: rawPhone }),
      });
      setSentTo(res.hint || rawPhone);
      setCode("");
      toast("SMS OTP sent via Textbelt", "success");
    } catch (err: any) {
      toast(err?.message || "Could not send SMS OTP", "error");
    }
    setBusy(false);
  };

  const verifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/auth/admin-otp/verify", {
        method: "POST",
        body: JSON.stringify({ channel: "sms", purpose: "link", code }),
      });
      toast("Admin mobile number verified & linked", "success");
      setEditing(false);
      setSentTo(null);
      setRawPhone("");
      setCode("");
      onChange();
    } catch (err: any) {
      toast(err?.message || "Invalid OTP code", "error");
    }
    setBusy(false);
  };

  const unlink = async () => {
    setBusy(true);
    try {
      await api("/api/auth/admin-otp/link", { method: "DELETE" });
      toast("Admin mobile number removed", "success");
      onChange();
    } catch (err: any) {
      toast(err?.message || "Could not remove mobile number", "error");
    }
    setBusy(false);
  };

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Smartphone size={16} style={{ color: phone ? "#10b981" : "var(--accent)" }} /> Admin OTP Phone (Textbelt SMS)
        </h2>
        <span className="badge" style={phone ? { background: "#10b98122", color: "#10b981" } : { background: "var(--surface-2)", color: "var(--muted)" }}>
          {phone ? "Linked" : "Not linked"}
        </span>
      </div>
      <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 12px", lineHeight: 1.55 }}>
        Admin-only SMS OTP via Textbelt (free key: 1 SMS/day per IP; set <code>TEXTBELT_KEY</code> for more). Email OTP via Resend is always available as backup at login.
      </p>

      {phone && !editing && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <code style={{ fontSize: 13.5, fontWeight: 700 }}>{phone}</code>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => { setEditing(true); setSentTo(null); }}>Change number</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={unlink} style={{ color: "var(--danger)" }}>
            <Trash2 size={13} /> Remove
          </button>
        </div>
      )}

      {!phone && !editing && (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => { setEditing(true); setSentTo(null); }}>
          <Smartphone size={15} /> Link admin mobile number
        </button>
      )}

      {editing && !sentTo && (
        <form onSubmit={sendCode} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", minWidth: 0 }}>
          <div className="field" style={{ flex: "1 1 180px", minWidth: 0, margin: 0 }}>
            <label className="label">Mobile number</label>
            <input className="input" type="tel" required value={rawPhone} onChange={(e) => setRawPhone(e.target.value)} placeholder="+919876543210" autoComplete="tel" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <Send size={14} /> {busy ? "Sending…" : "Send OTP"}
          </button>
          <button type="button" className="btn" onClick={() => setEditing(false)}>Cancel</button>
        </form>
      )}

      {editing && sentTo && (
        <form onSubmit={verifyCode} style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap", minWidth: 0 }}>
          <div className="field" style={{ flex: "1 1 160px", minWidth: 0, margin: 0 }}>
            <label className="label">6-digit code sent to {sentTo}</label>
            <input className="input" inputMode="numeric" pattern="[0-9\s]{6,8}" maxLength={8} required autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" autoComplete="one-time-code" />
          </div>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            <CheckCircle2 size={14} /> {busy ? "Verifying…" : "Verify & link"}
          </button>
          <button type="button" className="btn" onClick={() => { setSentTo(null); setCode(""); }}>Back</button>
        </form>
      )}
    </div>
  );
}
