"use client";

import React, { useState } from "react";
import { Smartphone, Trash2 } from "lucide-react";
import { api } from "@/lib/client";
import { useToast } from "@/components/Providers";
import FirebasePhoneOtp from "@/components/FirebasePhoneOtp";

export default function AdminPhoneCard({ phone, onChange }: { phone?: string | null; onChange: () => void }) {
  const { toast } = useToast();
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);

  const linkVerified = async (idToken: string) => {
    setBusy(true);
    try {
      await api("/api/auth/phone/link", {
        method: "POST",
        body: JSON.stringify({ idToken }),
      });
      toast("Admin mobile number verified & linked", "success");
      setEditing(false);
      onChange();
    } catch (e: any) {
      toast(e?.message || "Could not link mobile number", "error");
    }
    setBusy(false);
  };

  const unlink = async () => {
    setBusy(true);
    try {
      await api("/api/auth/phone/link", { method: "DELETE" });
      toast("Admin mobile number removed", "success");
      onChange();
    } catch (e: any) {
      toast(e?.message || "Could not unlink mobile number", "error");
    }
    setBusy(false);
  };

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <h2 style={{ fontSize: 15, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Smartphone size={16} style={{ color: phone ? "#10b981" : "var(--accent)" }} /> Admin Phone OTP (Firebase)
        </h2>
        <span className="badge" style={phone ? { background: "#10b98122", color: "#10b981" } : { background: "var(--surface-2)", color: "var(--muted)" }}>
          {phone ? "Linked" : "Not linked"}
        </span>
      </div>
      <p style={{ fontSize: 13, color: "var(--muted)", margin: "0 0 12px", lineHeight: 1.55 }}>
        Admin-only SMS OTP sign-in via Firebase Phone Auth (free tier: 10 SMS/day on Blaze plan). Normal users keep standard email login.
      </p>

      {phone && !editing && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <code style={{ fontSize: 13.5, fontWeight: 700 }}>{phone}</code>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={() => setEditing(true)}>Change number</button>
          <button type="button" className="btn btn-sm" disabled={busy} onClick={unlink} style={{ color: "var(--danger)" }}>
            <Trash2 size={13} /> Remove
          </button>
        </div>
      )}

      {!phone && !editing && (
        <button type="button" className="btn btn-primary" disabled={busy} onClick={() => setEditing(true)}>
          <Smartphone size={15} /> Link admin mobile number
        </button>
      )}

      {editing && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, minWidth: 0 }}>
          <FirebasePhoneOtp
            buttonLabel="Send verification SMS"
            verifyLabel="Verify & link number"
            disabled={busy}
            onVerified={linkVerified}
            onError={(m) => toast(m, "error")}
          />
          <button type="button" className="btn btn-sm" style={{ justifySelf: "start" }} onClick={() => setEditing(false)}>
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}
