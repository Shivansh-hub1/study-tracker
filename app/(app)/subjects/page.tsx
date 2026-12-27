"use client";

import { playSound } from "@/lib/sounds";
import React, { useState } from "react";
import {
  Atom, BookOpen, Brain, Briefcase, Code2, Cpu, Database, Dna, FlaskConical,
  Globe, Landmark, Languages, Layers, PenTool, Pencil, Plus, RotateCcw, Sigma,
  Target, Terminal, Trash2, Trophy, Zap,
} from "lucide-react";
import { useFetch, api } from "@/lib/client";
import {
  SUBJECT_ICONS, SubjectIconKey, getSubjectIconMeta, inferSubjectIcon, normalizeSubjectIcon, resolveSubjectIcon,
} from "@/lib/subject-icons";
import { fmtMinutes, SUBJECT_COLORS } from "@/lib/utils";
import { Modal, EmptyState } from "@/components/ui";
import { useToast } from "@/components/Providers";

const ICON_MAP: Record<SubjectIconKey, React.ComponentType<{ size?: number; strokeWidth?: number; style?: React.CSSProperties }>> = {
  book: BookOpen,
  code: Code2,
  globe: Globe,
  briefcase: Briefcase,
  atom: Atom,
  flask: FlaskConical,
  sigma: Sigma,
  target: Target,
  repeat: RotateCcw,
  zap: Zap,
  terminal: Terminal,
  database: Database,
  cpu: Cpu,
  brain: Brain,
  dna: Dna,
  pen: PenTool,
  languages: Languages,
  landmark: Landmark,
  trophy: Trophy,
  layers: Layers,
};

function renderSubjectIcon(icon: unknown, name: unknown, size = 20) {
  const key = resolveSubjectIcon(icon, name);
  const Icon = ICON_MAP[key] || BookOpen;
  return <Icon size={size} strokeWidth={2} aria-hidden="true" />;
}

export default function SubjectsPage() {
  const { toast } = useToast();
  const { data, loading, setData } = useFetch("/api/subjects");
  const subjects = data?.subjects || [];

  const [modal, setModal] = useState<null | { id?: number }>(null);
  const [name, setName] = useState("");
  const [color, setColor] = useState(SUBJECT_COLORS[0]);
  const [icon, setIcon] = useState<SubjectIconKey | "">("");
  const [target, setTarget] = useState("300");
  const [confirmDel, setConfirmDel] = useState<any>(null);
  const [busy, setBusy] = useState(false);

  const openCreate = () => {
    playSound("pop");
    setName(""); setColor(SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length]); setIcon(""); setTarget("300");
    setModal({});
  };
  const openEdit = (s: any) => {
    playSound("click");
    setName(s.name); setColor(s.color); setIcon(normalizeSubjectIcon(s.icon)); setTarget(String(s.target_minutes));
    setModal({ id: s.id });
  };

  const save = async () => {
    if (!name.trim()) return;
    setBusy(true);
    const payload = { name: name.trim(), color, icon, target_minutes: Number(target) || 0 };
    const prev = subjects;
    if (modal?.id) {
      // optimistic update
      setData({ subjects: subjects.map((s: any) => (s.id === modal.id ? { ...s, ...payload } : s)) } as any);
      try {
        const res: any = await api(`/api/subjects/${modal.id}`, { method: "PATCH", body: JSON.stringify(payload) }, { queueOffline: true });
        if (!res?._queued && res?.subject) {
          setData({ subjects: prev.map((s: any) => (s.id === modal.id ? { ...s, ...res.subject } : s)) } as any);
        }
        playSound("success"); toast(res?._queued ? "Offline — update saved, will sync" : "Subject updated", "success");
        setModal(null);
      } catch (e: any) {
        setData({ subjects: prev } as any);
        toast(e.message, "error");
      }
    } else {
      const temp = { id: -Date.now(), ...payload, total_sec: 0, session_count: 0 };
      setData({ subjects: [...subjects, temp] } as any);
      try {
        const res: any = await api("/api/subjects", { method: "POST", body: JSON.stringify(payload) }, { queueOffline: true, tempId: temp.id });
        if (!res?._queued && res?.subject) {
          setData({ subjects: [...prev, { ...res.subject, total_sec: 0, session_count: 0 }] } as any);
        }
        playSound("success"); toast(res?._queued ? "Offline — subject saved, will sync" : "Subject created", "success");
        setModal(null);
      } catch (e: any) {
        setData({ subjects: prev } as any);
        toast(e.message, "error");
      }
    }
    setBusy(false);
  };

  const remove = async () => {
    const s = confirmDel;
    setConfirmDel(null);
    const prev = subjects;
    setData({ subjects: subjects.filter((x: any) => x.id !== s.id) } as any);
    try {
      const res: any = await api(`/api/subjects/${s.id}`, { method: "DELETE" }, { queueOffline: true });
      playSound("delete"); toast(res?._queued ? `Offline — deleted "${s.name}", will sync` : `"${s.name}" deleted`, "success");
    } catch (e: any) {
      setData({ subjects: prev } as any);
      toast(e.message, "error");
    }
  };

  const autoKey = inferSubjectIcon(name);
  const previewMeta = getSubjectIconMeta(icon, name);

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 16 }}>
        <button className="btn btn-primary" onClick={openCreate}><Plus size={16} /> New subject</button>
      </div>

      {loading ? (
        <div className="grid grid-3">
          {[0, 1, 2].map((i) => <div key={i} className="card"><div className="skel" style={{ height: 90 }} /></div>)}
        </div>
      ) : subjects.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={<BookOpen size={26} />}
            title="No subjects yet"
            hint="Create your first subject (like DSA or Web Dev) to tag sessions and auto-track journeys."
            action={<button className="btn btn-primary" onClick={openCreate}><Plus size={15} /> Add a subject</button>}
          />
        </div>
      ) : (
        <div className="grid grid-3">
          {subjects.map((s: any) => (
            <div key={s.id} className="card" style={{ position: "relative", overflow: "hidden" }}>
              <div style={{ position: "absolute", inset: "0 0 auto 0", height: 4, background: s.color, boxShadow: `0 0 14px ${s.color}` }} />
              <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginTop: 6 }}>
                <div
                  aria-label={getSubjectIconMeta(s.icon, s.name).label}
                  style={{
                    width: 44, height: 44, borderRadius: 13, background: `${s.color}22`, color: s.color,
                    display: "grid", placeItems: "center", flexShrink: 0, boxShadow: `0 0 16px -4px ${s.color}`,
                  }}
                >
                  {renderSubjectIcon(s.icon, s.name, 20)}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{s.name}</div>
                  <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 2 }}>
                    {fmtMinutes(Math.round((s.total_sec || 0) / 60))} total · {s.session_count} sessions
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="iconbtn" style={{ width: 32, height: 32 }} onClick={() => openEdit(s)} title="Edit"><Pencil size={14} /></button>
                  <button className="iconbtn" style={{ width: 32, height: 32 }} onClick={() => setConfirmDel(s)} title="Delete"><Trash2 size={14} /></button>
                </div>
              </div>
              <div style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "var(--muted)" }}>
                <Target size={13} style={{ color: s.color }} />
                Weekly target: <b style={{ color: "var(--text)" }}>{fmtMinutes(s.target_minutes)}</b>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal open={!!modal} onClose={() => setModal(null)} title={modal?.id ? "Edit subject" : "New subject"}>
        <div className="field">
          <label className="label">Name</label>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Organic Chemistry" autoFocus />
        </div>
        <div className="field">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <label className="label" style={{ marginBottom: 0 }}>Icon</label>
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12, color: "var(--muted)" }}>
              <span style={{ width: 22, height: 22, borderRadius: 7, background: `${color}22`, color, display: "grid", placeItems: "center" }}>
                {renderSubjectIcon(icon, name, 13)}
              </span>
              {icon ? previewMeta.label : `Auto (${previewMeta.label})`}
            </span>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
            <button
              type="button"
              className={`chip ${icon === "" ? "on" : ""}`}
              style={{ height: 32, padding: "0 9px", fontSize: 11.5, fontWeight: 700, borderColor: icon === "" ? color : undefined, color: icon === "" ? color : undefined, background: icon === "" ? `${color}1f` : undefined }}
              onClick={() => { playSound("click"); setIcon(""); }}
              title={`Auto-pick from name (${getSubjectIconMeta("", name).label})`}
            >
              {renderSubjectIcon(autoKey, "", 13)} Auto
            </button>
            {SUBJECT_ICONS.map((item) => {
              const selected = icon === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => { playSound("click"); setIcon(item.key); }}
                  title={item.label}
                  aria-label={item.label}
                  aria-pressed={selected}
                  style={{
                    width: 32, height: 32, borderRadius: 9, cursor: "pointer",
                    display: "grid", placeItems: "center", transition: "all 0.14s ease",
                    border: selected ? `1.5px solid ${color}` : "1px solid var(--border)",
                    background: selected ? `${color}22` : "var(--surface-2)",
                    color: selected ? color : "var(--muted)",
                    boxShadow: selected ? `0 0 10px -4px ${color}` : "none",
                  }}
                >
                  {renderSubjectIcon(item.key, "", 15)}
                </button>
              );
            })}
          </div>
        </div>
        <div className="field">
          <label className="label">Color</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {SUBJECT_COLORS.map((c) => (
              <button key={c} type="button" className={`color-dot ${color === c ? "on" : ""}`} style={{ background: c, color: c }} onClick={() => setColor(c)} aria-label={c} />
            ))}
          </div>
        </div>
        <div className="field">
          <label className="label">Weekly target (minutes)</label>
          <input className="input" type="number" min={0} step={15} value={target} onChange={(e) => setTarget(e.target.value)} />
        </div>
        <div className="modal-actions">
          <button className="btn" onClick={() => setModal(null)}>Cancel</button>
          <button className="btn btn-primary" onClick={save} disabled={busy || !name.trim()}>{modal?.id ? "Save changes" : "Create subject"}</button>
        </div>
      </Modal>

      <Modal open={!!confirmDel} onClose={() => setConfirmDel(null)} title="Delete subject?">
        <p style={{ color: "var(--muted)", fontSize: 14, lineHeight: 1.6 }}>
          <b style={{ color: "var(--text)" }}>{confirmDel?.name}</b> will be removed. Past sessions stay in your history but become unassigned.
        </p>
        <div className="modal-actions">
          <button className="btn" onClick={() => setConfirmDel(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={remove}><Trash2 size={15} /> Delete</button>
        </div>
      </Modal>
    </div>
  );
}
