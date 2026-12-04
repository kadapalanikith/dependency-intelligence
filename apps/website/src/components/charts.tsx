'use client';

import { Area, AreaChart, Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { cn, Table, Td, Th } from './ui';

const axis = { fontSize: 12, fill: 'var(--color-subtle)' };
const tooltipStyle = {
  contentStyle: { background: 'var(--color-raised)', border: '1px solid var(--color-line-strong)', borderRadius: 5, fontSize: 12, color: 'var(--color-fg)', padding: '6px 10px' },
  itemStyle: { color: 'var(--color-fg)' },
  labelStyle: { color: 'var(--color-muted)' },
  cursor: { stroke: 'var(--color-subtle)', fill: 'var(--color-sunken)' },
};
const grid = <CartesianGrid stroke="var(--color-line)" vertical={false} />;
const fmtTick = (v: string, span: number) => (span > 48 ? new Date(v).toLocaleDateString([], { month: 'short', day: 'numeric' }) : new Date(v).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
type Bucket = { bucketStart: string; avgLatencyMs: number | null; checks: number; failures: number };

/** One cell per time bucket. Failures are taller as well as red, so the pattern is not colour-only. */
export function Heartbeat({ data }: { data: Bucket[] }) {
  return (
    <div className="flex h-9 items-center gap-px" role="img" aria-label={`${data.filter((b) => b.failures).length} of ${data.length} intervals had failed checks`}>
      {data.map((b) => (
        <span
          key={b.bucketStart}
          title={`${new Date(b.bucketStart).toLocaleString()}: ${b.checks ? `${b.checks - b.failures} of ${b.checks} checks passed` : 'no checks'}`}
          className={cn('min-w-0 flex-1 rounded-[1px] transition-opacity hover:opacity-60', !b.checks ? 'h-1 bg-line-strong' : b.failures === 0 ? 'h-5 bg-ok' : b.failures === b.checks ? 'h-9 bg-down' : 'h-9 bg-warn')}
        />
      ))}
    </div>
  );
}

export function LatencyChart({ data, threshold }: { data: Bucket[]; threshold?: number }) {
  const span = data.length > 1 ? (Date.parse(data.at(-1)!.bucketStart) - Date.parse(data[0]!.bucketStart)) / 36e5 : 24;
  const peak = Math.max(0, ...data.map((d) => d.avgLatencyMs ?? 0));
  const shown = threshold && threshold <= peak * 1.5 ? threshold : undefined;
  return (
    <div className="h-56" role="img" aria-label="Average latency over time">
      <ResponsiveContainer>
        <AreaChart data={data} margin={{ top: 12, right: 8, bottom: 0, left: 0 }}>
          {grid}
          <XAxis dataKey="bucketStart" tick={axis} tickLine={false} axisLine={false} tickFormatter={(v: string) => fmtTick(v, span)} minTickGap={40} />
          <YAxis tick={axis} tickLine={false} axisLine={false} unit=" ms" width={64} domain={[0, (max: number) => Math.ceil((Math.max(max, shown ?? 0) * 1.15) / 100) * 100]} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => new Date(String(v)).toLocaleString()} formatter={(v) => [v == null ? 'no successful checks' : `${v} ms`, 'Average latency']} />
          {shown ? <ReferenceLine y={shown} stroke="var(--color-warn)" label={{ value: `Slow above ${shown} ms`, position: 'insideBottomLeft', fontSize: 12, fill: 'var(--color-muted)' }} /> : null}
          <Area type="monotone" dataKey="avgLatencyMs" stroke="var(--color-accent)" fill="var(--color-accent)" fillOpacity={0.1} strokeWidth={2} activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2 }} connectNulls={false} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function RiskHistoryChart({ data }: { data: { score: number; computedAt: string }[] }) {
  return (
    <div className="h-48" role="img" aria-label={`Risk score history, latest ${data.at(-1)?.score ?? 'unknown'}`}>
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -12 }}>
          {grid}
          <XAxis dataKey="computedAt" tick={axis} tickLine={false} axisLine={false} tickFormatter={(v: string) => fmtTick(v, 999)} minTickGap={40} />
          <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tick={axis} tickLine={false} axisLine={false} width={44} />
          <Tooltip {...tooltipStyle} labelFormatter={(v) => new Date(String(v)).toLocaleString()} formatter={(v) => [String(v), 'Risk score']} />
          <Line type="stepAfter" dataKey="score" stroke="var(--color-accent)" strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: 'var(--color-surface)', strokeWidth: 2 }} isAnimationActive={false} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

type Day = { day: string; vulnerabilities: number; incidents: number; avgRisk: number | null };
const SERIES = [
  { key: 'vulnerabilities', label: 'New findings', kind: 'bar' },
  { key: 'incidents', label: 'Incidents opened', kind: 'bar' },
  { key: 'avgRisk', label: 'Average risk score', kind: 'line' },
] as const;

/** Small multiples on a shared time axis: three different units never share one scale. */
export function Trends({ data, table }: { data: Day[]; table: boolean }) {
  const day = (v: string) => new Date(`${v.slice(0, 10)}T00:00`).toLocaleDateString([], { month: 'short', day: 'numeric' });
  return (
    <>
      {table ? (
        <div className="max-h-96 overflow-y-auto">
          <Table>
            <thead><tr><Th>Day</Th>{SERIES.map((s) => <Th key={s.key} className="text-right">{s.label}</Th>)}</tr></thead>
            <tbody>{data.map((d) => <tr key={d.day}><Td>{day(d.day)}</Td>{SERIES.map((s) => <Td key={s.key} className="tabular text-right">{d[s.key] ?? '—'}</Td>)}</tr>)}</tbody>
          </Table>
        </div>
      ) : (
        <div className="grid gap-x-8 gap-y-6 lg:grid-cols-3">
          {SERIES.map((s) => {
            const last = [...data].reverse().find((d) => d[s.key] !== null)?.[s.key];
            const figure = s.kind === 'bar' ? data.reduce((t, d) => t + (d[s.key] ?? 0), 0) : last != null ? Math.round(last) : '—';
            const common = { data, syncId: 'trends', margin: { top: 8, right: 4, bottom: 0, left: -20 } };
            const axes = [
              <CartesianGrid key="g" stroke="var(--color-line)" vertical={false} />,
              <XAxis key="x" dataKey="day" tick={axis} tickLine={false} axisLine={false} tickFormatter={day} minTickGap={36} />,
              <YAxis key="y" allowDecimals={false} tick={axis} tickLine={false} axisLine={false} width={48} domain={s.kind === 'line' ? [0, 100] : undefined} />,
              <Tooltip key="t" {...tooltipStyle} labelFormatter={(v) => day(String(v))} formatter={(v) => [String(v), s.label]} />,
            ];
            return (
              <figure key={s.key} className="min-w-0">
                <figcaption>
                  <span className="block text-[13px] text-muted">{s.label}{s.kind === 'line' ? ', latest' : ''}</span>
                  <span className="display text-[26px]">{figure}</span>
                </figcaption>
                <div className="mt-2 h-40" role="img" aria-label={`${s.label} per day`}>
                  <ResponsiveContainer>
                    {s.kind === 'bar' ? (
                      <BarChart {...common}>
                        {axes}
                        <Bar dataKey={s.key} fill="var(--color-accent)" maxBarSize={20} radius={[3, 3, 0, 0]} isAnimationActive={false} />
                      </BarChart>
                    ) : (
                      <LineChart {...common}>
                        {axes}
                        <Line type="stepAfter" dataKey={s.key} stroke="var(--color-accent)" strokeWidth={2} dot={false} isAnimationActive={false} />
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                </div>
              </figure>
            );
          })}
        </div>
      )}
    </>
  );
}
