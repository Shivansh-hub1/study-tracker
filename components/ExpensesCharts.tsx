"use client";

// Recharts lives ONLY in this file so /expenses lazy-loads it without blocking first paint.
import {
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, PieChart, Pie, Cell,
} from "recharts";

const TT = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--border)",
    borderRadius: 10,
    fontSize: 12.5,
  },
};

export function CashflowBarChart({ data }: { data: Array<{ month: string; income: number; expense: number }> }) {
  return (
    <ResponsiveContainer width="100%" height={210}>
      <BarChart data={data} margin={{ left: -16, right: 8 }}>
        <CartesianGrid stroke="var(--chart-grid)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="month" tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
        <YAxis tick={{ fontSize: 11, fill: "var(--muted)" }} axisLine={false} tickLine={false} />
        <Tooltip {...TT} />
        <Bar dataKey="income" name="Added" fill="#10b981" radius={[5, 5, 0, 0]} maxBarSize={22} />
        <Bar dataKey="expense" name="Expenses" fill="#ef4444" radius={[5, 5, 0, 0]} maxBarSize={22} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export function CategoryPieChart({ data }: { data: Array<{ name: string; value: number; color: string }> }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" innerRadius={44} outerRadius={72} paddingAngle={2} strokeWidth={0}>
          {data.map((c) => <Cell key={c.name} fill={c.color} />)}
        </Pie>
        <Tooltip {...TT} />
      </PieChart>
    </ResponsiveContainer>
  );
}
