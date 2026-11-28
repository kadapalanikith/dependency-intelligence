'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

const axis = { fontSize: 11, fill: 'var(--color-subtle)' };
const tooltipStyle = {
  contentStyle: { background: 'var(--color-raised)', border: '1px solid var(--color-line)', borderRadius: 6, fontSize: 12, color: 'var(--color-fg)' },
  labelStyle: { color: 'var(--color-muted)' },
};

export function LatencyChart({ data }: { data: { bucketStart: string; avgLatencyMs: number | null; failures: number }[] }) {
  return (
    <div className="h-56" role="img" aria-label="Average latency over time">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -12 }}>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey="bucketStart" tick={axis} tickLine={false} axisLine={false} tickFormatter={(v: string) => new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} minTickGap={32} />
          <YAxis tick={axis} tickLine={false} axisLine={false} unit="ms" width={56} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => new Date(String(v)).toLocaleString()} formatter={(v) => [v == null ? 'no successful checks' : `${v} ms`, 'avg latency']} />
          <Area type="monotone" dataKey="avgLatencyMs" stroke="var(--color-accent)" fill="var(--color-accent-soft)" strokeWidth={1.5} connectNulls={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RiskHistoryChart({ data }: { data: { score: number; computedAt: string }[] }) {
  return (
    <div className="h-40" role="img" aria-label="Risk score history">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey="computedAt" tick={axis} tickLine={false} axisLine={false} tickFormatter={(v: string) => new Date(v).toLocaleDateString([], { month: 'short', day: 'numeric' })} minTickGap={32} />
          <YAxis domain={[0, 100]} tick={axis} tickLine={false} axisLine={false} width={40} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => new Date(String(v)).toLocaleString()} />
          <Line type="stepAfter" dataKey="score" stroke="var(--color-accent)" strokeWidth={1.5} dot={false} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

export function TrendsChart({ data }: { data: { day: string; vulnerabilities: number; incidents: number }[] }) {
  return (
    <div className="h-64" role="img" aria-label="New findings and incidents per day">
      <ResponsiveContainer>
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -20 }}>
          <CartesianGrid stroke="var(--color-line)" vertical={false} />
          <XAxis dataKey="day" tick={axis} tickLine={false} axisLine={false} tickFormatter={(v: string) => v.slice(5)} minTickGap={24} />
          <YAxis allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={40} />
          <Tooltip {...tooltipStyle} />
          <Bar dataKey="vulnerabilities" name="New findings" fill="var(--color-warn)" isAnimationActive={false} />
          <Bar dataKey="incidents" name="Incidents opened" fill="var(--color-down)" isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
