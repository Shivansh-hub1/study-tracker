"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { TrendingUp, Play, Award, Clock3, CalendarClock, Lock } from "lucide-react";
import { useStats, useFetch } from "@/lib/client";
import { fmtMinutes } from "@/lib/utils";
import { EmptyState, Dot, CardSkeleton } from "@/components/ui";
import Heatmap from "@/components/Heatmap";

const DailyTrendChart = dynamic(() => import("@/components/ProgressCharts").then((m) => m.DailyTrendChart), { ssr: false, loading: () => <CardSkeleton height={260} /> });
const WeeklyBarChart = dynamic(() => import("@/components/ProgressCharts").then((m) => m.WeeklyBarChart), { ssr: false, loading: () => <CardSkeleton height={230} /> });
const MonthlyLineChart = dynamic(() => import("@/components/ProgressCharts").then((m) => m.MonthlyLineChart), { ssr: false, loading: () => <CardSkeleton height={230} /> });
const SubjectSplitPie = dynamic(() => import("@/components/ProgressCharts").then((m) => m.SubjectSplitPie), { ssr: false, loading: () => <CardSkeleton height={220} /> });
const BalanceRadarChart = dynamic(() => import("@/components/ProgressCharts").then((m) => m.BalanceRadarChart), { ssr: false, loading: () => <CardSkeleton height={300} /> });
const HourlyBarChart = dynamic(() => import("@/components/ProgressCharts").then((m) => m.HourlyBarChart), { ssr: false, loading: () => <CardSkeleton height={200} /> });
const TypeSplitPie = dynamic(() => import("@/components/ProgressCharts").then((m) => m.TypeSplitPie), { ssr: false, loading: () => <CardSkeleton height={240} /> });

export default function ProgressPage() {
  const { data, loading } = useStats();
  const [metric, setMetric] = useState<"minutes" | "sessions">("minutes");
  const stats = data?.stats;
  const { data: shopData } = useFetch("/api/shop");
  const yearView = (shopData?.items || []).some((i: any) => i.key === "unlock_year" && i.owned);

  const best = useMemo(() => {
    if (!stats) return null;
    const b = [...stats.daily].sort((a: any, b: any) => b.minutes - a.minutes)[0];
    return b && b.minutes > 0 ? b : null;
  }, [stats]);

  if (loading && !stats) {
    return (
      <div className="grid">
        <div className="grid grid-3"><CardSkeleton height={70} /><CardSkeleton height={70} /><CardSkeleton height={70} /></div>
        <CardSkeleton height={280} />
        <div className="grid grid-2"><CardSkeleton height={260} /><CardSkeleton height={260} /></div>
      </div>
    );
  }

  if (!stats || stats.totalSessions === 0) {
    return (
      <div className="card">
        <EmptyState
          icon={<TrendingUp size={26} />}
          title="No analytics yet"
          hint="Your daily, weekly and monthly charts appear after your first study session."
          action={<Link className="btn btn-primary" href="/timer"><Play size={15} /> Start a session</Link>}
        />
      </div>
    );
  }

  const weeklyBar = stats.weekly.map((w: any, i: number, arr: any[]) => ({
    ...w, delta: i > 0 && arr[i - 1].minutes > 0 ? Math.round(((w.minutes - arr[i - 1].minutes) / arr[i - 1].minutes) * 100) : 0,
  }));
  const pieType = stats.byType.filter((t: any) => t.minutes > 0);
  const radar = stats.bySubject.slice(0, 6).map((s: any) => ({ subject: s.name.length > 15 ? s.name.slice(0, 14) + "…" : s.name, minutes: s.minutes }));
  const hourlyLabeled = stats.hourly.map((v: number, h: number) => ({ hour: `${h}`, minutes: v }));

  return (
    <div className="grid" style={{ gap: 20 }}>
      {/* Summary band */}
      <div className="grid grid-3">
        <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Award size={22} style={{ color: "var(--warn)" }} />
          <div>
            <div className="stat-label">Best day (last 30d)</div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>{best ? fmtMinutes(best.minutes) : "—"}</div>
            <div style={{ fontSize: 12, color: "var(--muted)" }}>{best ? best.date : ""}</div>
          </div>
        </div>
        <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <Clock3 size={22} style={{ color: "var(--accent)" }} />
          <div>
            <div className="stat-label">Avg per study day (30d)</div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>
              {fmtMinutes(Math.round(stats.daily.reduce((a: number, d: any) => a + d.minutes, 0) / Math.max(1, stats.daily.filter((d: any) => d.minutes > 0).length)))}
            </div>
          </div>
        </div>
        <div className="card" style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <CalendarClock size={22} style={{ color: "#10b981" }} />
          <div>
            <div className="stat-label">Peak focus hour</div>
            <div style={{ fontWeight: 800, fontSize: 18 }}>
              {(() => {
                let bi = 0;
                stats.hourly.forEach((v: number, i: number) => { if (v > stats.hourly[bi]) bi = i; });
                return stats.hourly[bi] > 0 ? `${bi}:00 – ${bi + 1}:00` : "—";
              })()}
            </div>
          </div>
        </div>
      </div>

      {/* Daily trend with metric toggle */}
      <div className="card">
        <div style={{ display: "flex", alignItems: "center", marginBottom: 12, gap: 10, flexWrap: "wrap" }}>
          <h2 style={{ fontSize: 15, flex: 1 }}>Daily trend — last 30 days</h2>
          <button className={`chip ${metric === "minutes" ? "on" : ""}`} onClick={() => setMetric("minutes")}>Minutes</button>
          <button className={`chip ${metric === "sessions" ? "on" : ""}`} onClick={() => setMetric("sessions")}>Sessions</button>
        </div>
        <DailyTrendChart data={stats.daily} metric={metric} />
      </div>

      <div className="grid grid-2">
        {/* Weekly bar */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 12 }}>Weekly comparison — last 12 weeks</h2>
          <WeeklyBarChart data={weeklyBar} />
        </div>

        {/* Monthly line */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 12 }}>Monthly totals — last 6 months</h2>
          <MonthlyLineChart data={stats.monthly} />
        </div>
      </div>

      <div className="grid grid-2">
        {/* Subject breakdown */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 4 }}>Subject split — last 30 days</h2>
          <SubjectSplitPie data={stats.bySubject} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
            {stats.bySubject.slice(0, 5).map((s: any) => {
              const total = stats.bySubject.reduce((a: number, x: any) => a + x.minutes, 0);
              const pct = total ? Math.round((s.minutes / total) * 100) : 0;
              return (
                <div key={s.name} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13 }}>
                  <Dot color={s.color} />
                  <span style={{ flex: 1, fontWeight: 600 }}>{s.name}</span>
                  <span style={{ color: "var(--muted)" }}>{fmtMinutes(s.minutes)}</span>
                  <span className="badge">{pct}%</span>
                </div>
              );
            })}
          </div>
        </div>

        {/* Radar */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 4 }}>Balance radar — last 30 days</h2>
          {radar.length >= 3 ? (
            <BalanceRadarChart data={radar} />
          ) : (
            <EmptyState icon={<TrendingUp size={24} />} title="Need 3+ subjects" hint="Track time across at least three subjects to see your balance radar." />
          )}
        </div>
      </div>

      <div className="grid grid-2">
        {/* Hourly */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 12 }}>When you study — by hour of day</h2>
          <HourlyBarChart data={hourlyLabeled} />
        </div>

        {/* Type split */}
        <div className="card">
          <h2 style={{ fontSize: 15, marginBottom: 4 }}>Timer styles used</h2>
          <TypeSplitPie data={pieType} />
        </div>
      </div>

      {/* Heatmap */}
      <div className="card">
        <h2 style={{ fontSize: 15, marginBottom: 12 }}>Consistency heatmap {yearView ? "— full year" : "— last 20 weeks"}</h2>
        <Heatmap data={stats?.heat || []} weeks={yearView ? 53 : 20} compact />
        {!yearView && <p style={{ fontSize: 12, color: "var(--muted)", marginTop: 10, display: "flex", alignItems: "center", gap: 5 }}><Lock size={12} style={{ color: "var(--muted)" }} /> The 53-week full-year view is a Shop unlock (350 XP).</p>}
        <div style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 10, fontSize: 11.5, color: "var(--muted)" }}>
          Less
          {[0.15, 0.35, 0.55, 0.8, 1].map((o) => (
            <span key={o} className="heat-cell" style={{ background: `color-mix(in srgb, var(--accent) ${o * 100}%, transparent)`, border: "1px solid transparent" }} />
          ))}
          More
        </div>
      </div>
    </div>
  );
}
