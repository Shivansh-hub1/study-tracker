"use client";

import React, { useEffect, useState } from "react";
import { Share2, Check, ExternalLink, Download, Copy, MessageCircle, Send, Linkedin, Mail } from "lucide-react";
import { Modal } from "@/components/ui";

export type ProfileShareProps = {
  username: string;
  name: string;
  pfp?: string | null;
  joinDate: string;
  level: number;
  xp: number;
  streak: number;
  totalHours: number;
  totalSessions: number;
  milestones: number;
  heat: Array<{ date: string; minutes: number; frozen?: boolean }>;
};

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  if (typeof (ctx as any).roundRect === "function") (ctx as any).roundRect(x, y, w, h, r);
  else ctx.rect(x, y, w, h);
}

function loadSafeImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    if (!src.startsWith("data:")) img.crossOrigin = "anonymous";
    const t = setTimeout(() => resolve(null), 3000);
    img.onload = () => { clearTimeout(t); resolve(img); };
    img.onerror = () => { clearTimeout(t); resolve(null); };
    img.src = src;
  });
}

async function renderProfileCardPng(p: ProfileShareProps, profileUrl: string): Promise<Blob | null> {
  const W = 1200;
  const H = 840;
  const cv = document.createElement("canvas");
  cv.width = W;
  cv.height = H;
  const ctx = cv.getContext("2d");
  if (!ctx) return null;

  // Background matching public profile aesthetic
  ctx.fillStyle = "#141416";
  ctx.fillRect(0, 0, W, H);

  // Outer card 1: Profile Hero
  const cardX = 36, cardY = 36, cardW = W - 72, cardH = 382;
  const heroBg = ctx.createLinearGradient(cardX, cardY, cardX, cardY + cardH);
  heroBg.addColorStop(0, "#1c1c20");
  heroBg.addColorStop(1, "#181326");
  rr(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.fillStyle = heroBg;
  ctx.fill();
  ctx.save();
  rr(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.clip();
  const glow = ctx.createRadialGradient(cardX + cardW - 60, cardY + 20, 0, cardX + cardW - 60, cardY + 20, 320);
  glow.addColorStop(0, "rgba(168,85,247,0.28)");
  glow.addColorStop(1, "rgba(168,85,247,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(cardX, cardY, cardW, cardH);
  ctx.restore();
  rr(ctx, cardX, cardY, cardW, cardH, 24);
  ctx.strokeStyle = "#2e2e36";
  ctx.lineWidth = 2;
  ctx.stroke();

  // Avatar circle (uploaded data: URI or CORS-safe https image; falls back to initials)
  const avX = cardX + 44, avY = cardY + 46, avSize = 112;
  const avGrad = ctx.createLinearGradient(avX, avY, avX + avSize, avY + avSize);
  avGrad.addColorStop(0, "#2e8cff");
  avGrad.addColorStop(1, "#0075de");
  ctx.save();
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.fillStyle = avGrad;
  ctx.fill();
  ctx.clip();
  let drewImg = false;
  if (p.pfp) {
    const img = await loadSafeImage(p.pfp);
    if (img) {
      try {
        const min = Math.min(img.width, img.height);
        ctx.drawImage(img, (img.width - min) / 2, (img.height - min) / 2, min, min, avX, avY, avSize, avSize);
        drewImg = true;
      } catch {}
    }
  }
  if (!drewImg) {
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 40px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText((p.name || "FF").slice(0, 2).toUpperCase(), avX + avSize / 2, avY + avSize / 2 + 2);
  }
  ctx.restore();
  ctx.beginPath();
  ctx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.2)";
  ctx.lineWidth = 4;
  ctx.stroke();

  // Name + Verified Focus badge + meta
  const textX = avX + avSize + 34;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#f4f4f5";
  ctx.font = "800 42px system-ui, -apple-system, sans-serif";
  const maxNameW = cardW - (textX - cardX) - 210;
  let displayName = p.name;
  while (displayName.length > 4 && ctx.measureText(displayName).width > maxNameW) {
    displayName = displayName.slice(0, -2) + "…";
  }
  ctx.fillText(displayName, textX, avY + 52);

  const badgeX = textX + ctx.measureText(displayName).width + 16;
  const badgeY = avY + 24;
  const badgeW = 160, badgeH = 34;
  rr(ctx, badgeX, badgeY, badgeW, badgeH, 17);
  ctx.fillStyle = "rgba(16,185,129,0.16)";
  ctx.fill();
  ctx.strokeStyle = "rgba(16,185,129,0.38)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.fillStyle = "#10b981";
  ctx.font = "700 17px system-ui, -apple-system, sans-serif";
  ctx.fillText("✓ Verified Focus", badgeX + 16, badgeY + 23);

  ctx.font = "600 21px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#2e8cff";
  const handle = `@${p.username}`;
  ctx.fillText(handle, textX, avY + 94);
  const metaX = textX + ctx.measureText(handle).width + 10;
  ctx.font = "500 21px system-ui, -apple-system, sans-serif";
  ctx.fillStyle = "#9b9ba6";
  ctx.fillText(`·  Member since ${p.joinDate}  ·  Level ${p.level}`, metaX, avY + 94);

  // Divider inside hero
  ctx.strokeStyle = "#2e2e36";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(cardX + 44, cardY + 206);
  ctx.lineTo(cardX + cardW - 44, cardY + 206);
  ctx.stroke();

  // 4 metric tiles
  const metrics = [
    { label: "Active Streak", value: String(p.streak), unit: "days", color: "#f97316" },
    { label: "Total Focus", value: String(p.totalHours), unit: "hrs", color: "#38bdf8" },
    { label: "DSA & Web Milestones", value: String(p.milestones), unit: "solved", color: "#a855f7" },
    { label: "Total XP", value: p.xp.toLocaleString(), unit: "xp", color: "#eab308" },
  ];
  const tileGap = 18;
  const tileW = (cardW - 88 - tileGap * 3) / 4;
  const tileY = cardY + 236;
  const tileH = 112;
  metrics.forEach((m, i) => {
    const tx = cardX + 44 + i * (tileW + tileGap);
    rr(ctx, tx, tileY, tileW, tileH, 16);
    ctx.fillStyle = "#242429";
    ctx.fill();
    ctx.strokeStyle = "#32323a";
    ctx.lineWidth = 1;
    ctx.stroke();

    ctx.fillStyle = "#a1a1aa";
    ctx.font = "600 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(m.label, tx + 20, tileY + 34);

    ctx.fillStyle = m.color;
    ctx.font = "800 36px system-ui, -apple-system, sans-serif";
    ctx.fillText(m.value, tx + 20, tileY + 84);
    const valW = ctx.measureText(m.value).width;
    ctx.font = "500 19px system-ui, -apple-system, sans-serif";
    ctx.fillText(m.unit, tx + 20 + valW + 8, tileY + 84);
  });

  // Outer card 2: 20-Week Consistency Heatmap
  const hmX = 36, hmY = 446, hmW = W - 72, hmH = 320;
  rr(ctx, hmX, hmY, hmW, hmH, 24);
  ctx.fillStyle = "#1c1c20";
  ctx.fill();
  ctx.strokeStyle = "#2e2e36";
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = "#f4f4f5";
  ctx.font = "700 24px system-ui, -apple-system, sans-serif";
  ctx.fillText("20-Week Consistency Heatmap", hmX + 40, hmY + 50);
  ctx.textAlign = "right";
  ctx.fillStyle = "#9b9ba6";
  ctx.font = "500 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(`${p.totalSessions} sessions logged`, hmX + hmW - 40, hmY + 48);
  ctx.textAlign = "left";

  // Build 20 x 7 grid aligned Monday-first (matches Heatmap.tsx)
  const byDate: Record<string, number> = {};
  const frozen = new Set<string>();
  let maxMin = 0;
  for (const d of p.heat || []) {
    byDate[d.date] = d.minutes;
    if (d.frozen) frozen.add(d.date);
    if (d.minutes > maxMin) maxMin = d.minutes;
  }
  const dayMs = 86400000;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const weeks = 20;
  const totalDays = weeks * 7;
  const offset = (today.getDay() + 6) % 7;
  const end = new Date(today.getTime() + (6 - offset) * dayMs);
  const cellSize = 22;
  const cellGap = 8;
  const gridX = hmX + 40;
  const gridY = hmY + 100;
  let lastMonth = -1;

  for (let w = 0; w < weeks; w++) {
    const firstDate = new Date(end.getTime() - (totalDays - 1 - w * 7) * dayMs);
    const m = firstDate.getMonth();
    if (m !== lastMonth) {
      ctx.fillStyle = "#9b9ba6";
      ctx.font = "700 14px system-ui, -apple-system, sans-serif";
      ctx.fillText(firstDate.toLocaleString("en", { month: "short" }), gridX + w * (cellSize + cellGap), gridY - 12);
      lastMonth = m;
    }
    for (let dow = 0; dow < 7; dow++) {
      const d = new Date(end.getTime() - (totalDays - 1 - (w * 7 + dow)) * dayMs);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const v = byDate[key] || 0;
      const isFuture = d > today;
      const cx = gridX + w * (cellSize + cellGap);
      const cy = gridY + dow * (cellSize + cellGap);
      rr(ctx, cx, cy, cellSize, cellSize, 5);
      if (isFuture) {
        ctx.fillStyle = "rgba(46,46,54,0.35)";
        ctx.fill();
      } else if (v <= 0 && frozen.has(key)) {
        ctx.fillStyle = "rgba(125,211,252,0.5)";
        ctx.fill();
        ctx.strokeStyle = "rgba(125,211,252,0.9)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      } else if (v <= 0) {
        ctx.fillStyle = "#26262c";
        ctx.fill();
        ctx.strokeStyle = "#32323a";
        ctx.lineWidth = 1;
        ctx.stroke();
      } else {
        const ratio = maxMin > 0 ? v / maxMin : 1;
        ctx.fillStyle =
          ratio > 0.75 ? "#2e8cff"
            : ratio > 0.5 ? "rgba(46,140,255,0.75)"
              : ratio > 0.25 ? "rgba(46,140,255,0.5)"
                : "rgba(46,140,255,0.32)";
        ctx.fill();
      }
    }
  }

  // Intensity legend aligned to bottom-right of heatmap card
  const legY = gridY + 6 * (cellSize + cellGap) + 3;
  const legColors = ["#26262c", "rgba(46,140,255,0.32)", "rgba(46,140,255,0.5)", "rgba(46,140,255,0.75)", "#2e8cff"];
  const legStartX = hmX + hmW - 40 - 44 - legColors.length * 22 - 42;
  ctx.textAlign = "left";
  ctx.fillStyle = "#9b9ba6";
  ctx.font = "600 14px system-ui, -apple-system, sans-serif";
  ctx.fillText("Less", legStartX, legY + 14);
  legColors.forEach((col, i) => {
    rr(ctx, legStartX + 42 + i * 22, legY, 16, 16, 4);
    ctx.fillStyle = col;
    ctx.fill();
  });
  ctx.fillStyle = "#9b9ba6";
  ctx.fillText("More", legStartX + 42 + legColors.length * 22 + 6, legY + 14);

  // Footer strip
  const fY = 800;
  ctx.fillStyle = "#2e8cff";
  rr(ctx, 44, fY - 22, 28, 28, 7);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 17px system-ui, -apple-system, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("F", 58, fY - 2);
  ctx.textAlign = "left";
  ctx.fillStyle = "#e4e4e7";
  ctx.font = "800 20px system-ui, -apple-system, sans-serif";
  ctx.fillText("FocusFlow", 82, fY - 1);
  ctx.textAlign = "right";
  ctx.fillStyle = "#9b9ba6";
  ctx.font = "500 18px system-ui, -apple-system, sans-serif";
  ctx.fillText(profileUrl.replace(/^https?:\/\//, ""), W - 44, fY - 1);

  try {
    return await new Promise<Blob | null>((resolve) => cv.toBlob(resolve, "image/png"));
  } catch {
    return null;
  }
}

export default function ProfileShareButton(props: ProfileShareProps) {
  const { username, name, streak, totalHours } = props;
  const [open, setOpen] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [copiedText, setCopiedText] = useState(false);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [rendering, setRendering] = useState(false);
  const [canShareFile, setCanShareFile] = useState(false);

  const profileUrl = `https://shivanshdev.qzz.io/u/${encodeURIComponent(username)}`;
  const rawMessage = `🔥 Check out my verified ${streak}-day study streak & ${totalHours}h of deep work on FocusFlow!\n\n${profileUrl}`;
  const encodedMsg = encodeURIComponent(rawMessage);
  const encodedUrl = encodeURIComponent(profileUrl);
  const shortTitle = encodeURIComponent(`${name}'s verified ${streak}-day study streak on FocusFlow`);

  useEffect(() => {
    if (!open) {
      setPreviewUrl(null);
      setBlob(null);
      return;
    }
    let alive = true;
    let createdUrl: string | null = null;
    setRendering(true);
    renderProfileCardPng(props, profileUrl).then((b) => {
      if (!alive) return;
      setBlob(b);
      setRendering(false);
      if (b) {
        createdUrl = URL.createObjectURL(b);
        setPreviewUrl(createdUrl);
        try {
          const f = new File([b], `focusflow-${username}.png`, { type: "image/png" });
          setCanShareFile(typeof navigator !== "undefined" && typeof navigator.canShare === "function" && navigator.canShare({ files: [f] }));
        } catch {
          setCanShareFile(false);
        }
      }
    });
    return () => {
      alive = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
    // Re-render card only when modal opens or core identity changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, username, name, streak, totalHours]);

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(profileUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {}
  };

  const copyCaption = async () => {
    try {
      await navigator.clipboard.writeText(rawMessage);
      setCopiedText(true);
      setTimeout(() => setCopiedText(false), 2200);
    } catch {}
  };

  const shareNativeImage = async () => {
    if (!blob) return;
    try {
      const file = new File([blob], `focusflow-${username}.png`, { type: "image/png" });
      await navigator.share({ files: [file], title: `${name} · FocusFlow`, text: rawMessage });
    } catch {}
  };

  const socials = [
    { label: "WhatsApp", href: `https://wa.me/?text=${encodedMsg}`, Icon: MessageCircle, bg: "rgba(37,211,102,0.14)", color: "#25d366", border: "rgba(37,211,102,0.32)" },
    { label: "X", href: `https://twitter.com/intent/tweet?text=${encodedMsg}`, Icon: ExternalLink, bg: "rgba(29,155,240,0.14)", color: "#38bdf8", border: "rgba(29,155,240,0.3)" },
    { label: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${encodedUrl}`, Icon: Linkedin, bg: "rgba(10,102,194,0.16)", color: "#60a5fa", border: "rgba(10,102,194,0.35)" },
    { label: "Telegram", href: `https://t.me/share/url?url=${encodedUrl}&text=${shortTitle}`, Icon: Send, bg: "rgba(42,171,238,0.14)", color: "#38bdf8", border: "rgba(42,171,238,0.32)" },
    { label: "Reddit", href: `https://www.reddit.com/submit?url=${encodedUrl}&title=${shortTitle}`, Icon: ExternalLink, bg: "rgba(255,69,0,0.14)", color: "#fb923c", border: "rgba(255,69,0,0.3)" },
    { label: "Email", href: `mailto:?subject=${shortTitle}&body=${encodedMsg}`, Icon: Mail, bg: "var(--surface-2)", color: "var(--text)", border: "var(--border)" },
  ];

  return (
    <>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="btn"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "var(--surface-2)",
            fontSize: 13,
            padding: "7px 14px",
            borderRadius: 10,
          }}
        >
          <Share2 size={14} />
          Share Profile
        </button>

        <a
          href={`https://twitter.com/intent/tweet?text=${encodedMsg}`}
          target="_blank"
          rel="noopener noreferrer"
          className="btn"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            background: "rgba(29, 155, 240, 0.15)",
            color: "#38bdf8",
            borderColor: "rgba(29, 155, 240, 0.3)",
            fontSize: 13,
            padding: "7px 14px",
            borderRadius: 10,
            textDecoration: "none",
          }}
        >
          <ExternalLink size={14} />
          Post on X
        </a>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Share profile card" wide>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
          <div style={{ borderRadius: 14, overflow: "hidden", border: "1px solid var(--border)", background: "#141416", maxHeight: 410, display: "grid", placeItems: "center" }}>
            {previewUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={previewUrl} alt={`${name} FocusFlow share card`} style={{ width: "100%", maxHeight: 410, display: "block", objectFit: "contain" }} />
            ) : (
              <div style={{ aspectRatio: "1200 / 840", width: "100%", display: "grid", placeItems: "center" }}>
                <span style={{ fontSize: 13, color: "var(--muted)" }}>{rendering ? "Generating PNG card…" : "Could not render preview"}</span>
              </div>
            )}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {previewUrl ? (
              <a
                href={previewUrl}
                download={`focusflow-${username}.png`}
                className="btn btn-primary"
                style={{ textDecoration: "none" }}
              >
                <Download size={15} /> Download PNG
              </a>
            ) : (
              <button type="button" className="btn btn-primary" disabled>
                <Download size={15} /> Download PNG
              </button>
            )}
            {canShareFile && (
              <button type="button" className="btn" onClick={shareNativeImage}>
                <Share2 size={15} /> Share image
              </button>
            )}
            <button type="button" className="btn" onClick={copyLink}>
              {copiedLink ? <Check size={15} color="#10b981" /> : <Copy size={15} />}
              {copiedLink ? "Link copied" : "Copy link"}
            </button>
            <button type="button" className="btn" onClick={copyCaption}>
              {copiedText ? <Check size={15} color="#10b981" /> : <Copy size={15} />}
              {copiedText ? "Caption copied" : "Copy caption"}
            </button>
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: "var(--muted)", marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 }}>
              Share on
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(100px, 1fr))", gap: 8 }}>
              {socials.map(({ label, href, Icon, bg, color, border }) => (
                <a
                  key={label}
                  href={href}
                  target={href.startsWith("mailto:") ? undefined : "_blank"}
                  rel={href.startsWith("mailto:") ? undefined : "noopener noreferrer"}
                  className="btn btn-sm"
                  style={{
                    justifyContent: "center",
                    background: bg,
                    color,
                    borderColor: border,
                    textDecoration: "none",
                    padding: "9px 12px",
                  }}
                >
                  <Icon size={14} /> {label}
                </a>
              ))}
            </div>
          </div>

          <div className="modal-actions" style={{ marginTop: 2 }}>
            <button type="button" className="btn" onClick={() => setOpen(false)}>Close</button>
          </div>
        </div>
      </Modal>
    </>
  );
}
