"use client";

import React from "react";
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar, LineChart, Line, PieChart, Pie, Cell,
  RadarChart, Radar, PolarGrid, PolarAngleAxis, XAxis, YAxis, Tooltip, CartesianGrid, Legend,
} from "recharts";
import { fmtMinutes } from "@/lib/utils";

const TT = {
  contentStyle: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12.5 } as React.CSSProperties,
  labelStyle: { fontWeight: 700 } as React.CSSProperties,
};
const AX = { tick: { fontSize: 10.5, fill: "var(--muted)" }, tickLine: false, axisLine: false } as const;
const TYPE_COLORS: Record<string, string> = { pomodoro: "#ec4899", timer: "#6366f1", stopwatch: "#0ea5e9", manual: "#f59e0b" };
const fmtHourTick = (v: number) => (v === 0 ? "0h" : v < 60 ? `${Math.round(v)}m` : `${+(v / 60).toFixed(1)}h`);

export function DailyTrendChart({ data, metric }: { data: any[]; metric: "minutes" | "sessions" }) {
  return (
    <ResponsiveContainer width="100%" height={260}>
      <AreaChart data={data} margin={{ left: -18, right: 8, top: 6 }}>
        <defs>
          <linearGradient id="pGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity={0.5} />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity={0.02} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="date" tickFormatter={(d) => d.slice(5)} minTickGap={24} {...AX} />
        <YAxis allowDecimals={metric === "minutes"} tickFormatter={metric === "minutes" ? fmtHourTick : undefined} {...AX} />
        <Tooltip {...TT} formatter={(v: any) => [metric === "minutes" ? fmtMinutes(Number(v)) : v, metric === "minutes" ? "Focus time" : "Sessions"]} />
        <Area type="monotone" dataKey={metric} stroke="var(--accent)" strokeWidth={2.5} fill="url(#pGrad)" />
      </AreaChart>
    </ResponsiveContainer>
  );
}

export function WeeklyBarChart({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <BarChart data={data} margin={{ left: -18, right: 8, top: 6 }}>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="week" {...AX} />
        <YAxis tickFormatter={fmtHourTick} {...AX} />
        <Tooltip
          {...TT}
          formatter={(v: any, _n: any, p: any) => [`${fmtMinutes(Number(v))} ${p?.payload?.delta ? `(${p.payload.delta > 0 ? "+" : ""}${p.payload.delta}%)` : ""}`, "Focus time"]}
          cursor={{ fill: "var(--accent-soft)" }}
        />
        <Bar dataKey="minutes" fill="var(--accent)" radius={[6, 6, 0, 0]} maxBarSize={34} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function MonthlyLineChart({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer width="100%" height={230}>
      <LineChart data={data} margin={{ left: -18, right: 8, top: 6 }}>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="month" {...AX} />
        <YAxis yAxisId="l" tickFormatter={fmtHourTick} {...AX} />
        <YAxis yAxisId="r" orientation="right" {...AX} />
        <Tooltip {...TT} formatter={(v: any, n: any) => [n === "minutes" ? fmtMinutes(Number(v)) : v, n === "minutes" ? "Focus time" : "Sessions"]} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Line yAxisId="l" type="monotone" dataKey="minutes" stroke="var(--accent)" strokeWidth={2.5} dot={{ r: 3 }} name="minutes" />
        <Line yAxisId="r" type="monotone" dataKey="sessions" stroke="var(--accent-2)" strokeWidth={2} strokeDasharray="5 4" dot={{ r: 3 }} name="sessions" />
      </LineChart>
    </ResponsiveContainer>
  );
}

export function SubjectSplitPie({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={data} dataKey="minutes" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={3} strokeWidth={0}>
          {data.map((s: any) => <Cell key={s.name} fill={s.color} />)}
        </Pie>
        <Tooltip {...TT} formatter={(v: any, n: any) => [fmtMinutes(Number(v)), n]} />
      </PieChart>
    </ResponsiveContainer>
  );
}

export function BalanceRadarChart({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer width="100%" height={300}>
      <RadarChart data={data}>
        <PolarGrid stroke="var(--chart-grid)" />
        <PolarAngleAxis dataKey="subject" tick={{ fontSize: 11, fill: "var(--muted)" }} />
        <Radar dataKey="minutes" stroke="var(--accent)" fill="var(--accent)" fillOpacity={0.35} />
        <Tooltip {...TT} formatter={(v: any) => [fmtMinutes(Number(v)), "Focus time"]} />
      </RadarChart>
    </ResponsiveContainer>
  );
}

export function HourlyBarChart({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ left: -24, right: 4, top: 6 }}>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="hour" tickFormatter={(h) => `${h}h`} interval={2} {...AX} />
        <YAxis tickFormatter={fmtHourTick} {...AX} />
        <Tooltip {...TT} formatter={(v: any) => [fmtMinutes(Number(v)), "Focus time"]} labelFormatter={(h) => `${h}:00`} cursor={{ fill: "var(--accent-soft)" }} />
        <Bar dataKey="minutes" fill="var(--accent-2)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function TypeSplitPie({ data }: { data: any[] }) {
  return (
    <ResponsiveContainer width="100%" height={240}>
      <PieChart>
        <Pie data={data} dataKey="minutes" nameKey="type" outerRadius={90} strokeWidth={0} paddingAngle={3}>
          {data.map((t: any) => <Cell key={t.type} fill={TYPE_COLORS[t.type] || "#6366f1"} />)}
        </Pie>
        <Tooltip {...TT} formatter={(v: any, n: any) => [fmtMinutes(Number(v)), n]} />
        <Legend wrapperStyle={{ fontSize: 12, textTransform: "capitalize" }} />
      </PieChart>
    </ResponsiveContainer>
  );
}
