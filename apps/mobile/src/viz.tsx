import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path, Rect } from 'react-native-svg';
import { healthStatusToken, radius } from '@di/design-tokens';
import { duration, RISK_BANDS, titleCase, type IncidentDto, type ProjectRiskDto, type RiskFactorDto, type ServiceMetricsDto } from '@di/shared-types';
import { font, Text, useTheme } from './theme';

function useWidth() {
  const [w, setW] = useState(0);
  return [w, (e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)] as const;
}

// ------------------------------------------------------------------ load map

/**
 * The signature view. Phones: one load bar per project, split by kind of evidence, all on one
 * scale. Tablets: ribbons from evidence to project, width = risk points. One hue, direct labels.
 */
export function LoadMap({ risks }: { risks: ProjectRiskDto[] }) {
  const [w, onLayout] = useWidth();
  const loaded = [...risks].filter((r) => r.factors.length).sort((a, b) => b.score - a.score).slice(0, 6);
  return <View onLayout={onLayout}>{w === 0 ? null : w >= 620 ? <Ribbons risks={loaded} w={w} /> : <LoadBars risks={loaded} />}</View>;
}

const pts = (r: ProjectRiskDto) => r.factors.reduce((n, f) => n + f.points, 0);
const open = (id: string) => router.push(`/project/${id}`);

function LoadBars({ risks }: { risks: ProjectRiskDto[] }) {
  const t = useTheme();
  const max = Math.max(1, ...risks.map(pts));
  return (
    <View>
      {risks.map((r) => (
        <Pressable key={r.projectId} accessibilityRole="button" accessibilityLabel={`${r.projectName}, risk ${r.score} of 100. ${r.factors.map((f) => `${f.label} ${f.points}`).join(', ')}`} onPress={() => open(r.projectId)} style={({ pressed }) => ({ paddingVertical: 10, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
            <Text v="figure">{r.score}</Text>
            <Text v="strong" style={{ flex: 1 }} numberOfLines={1}>{r.projectName}</Text>
          </View>
          <View style={{ flexDirection: 'row', gap: 2, height: 10, marginTop: 4, marginBottom: 6, width: `${(pts(r) / max) * 100}%` }}>
            {r.factors.map((f) => <View key={f.key} style={{ flexGrow: f.points, flexBasis: 0, backgroundColor: t.accent, borderRadius: 2 }} />)}
          </View>
          <Text v="small" tone="textMuted">{r.factors.map((f) => `${f.label} +${f.points}`).join(', ')}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Ribbons({ risks, w }: { risks: ProjectRiskDto[]; w: number }) {
  const t = useTheme();
  const [focus, setFocus] = useState<string | null>(null);
  const src = new Map<string, { id: string; label: string; total: number }>();
  for (const r of risks) for (const f of r.factors) {
    const n = src.get(f.key) ?? { id: f.key, label: f.label, total: 0 };
    n.total += f.points;
    src.set(f.key, n);
  }
  const sources = [...src.values()].sort((a, b) => b.total - a.total);
  const projects = risks.map((r) => ({ id: r.projectId, label: r.projectName, score: r.score, total: pts(r) }));
  const total = Math.max(1, sources.reduce((n, x) => n + x.total, 0));
  const scale = 200 / total;
  const slot = (n: { total: number }) => Math.max(50, n.total * scale + 14);
  const H = Math.max(...[sources, projects].map((l) => l.reduce((a, n) => a + slot(n), 0)));
  const place = <N extends { total: number }>(list: N[]) => {
    const spare = (H - list.reduce((a, n) => a + slot(n), 0)) / list.length;
    let y = 0;
    return list.map((n) => {
      const room = slot(n) + spare;
      const h = n.total * scale;
      const out = { ...n, top: y, room, y: y + (room - h) / 2, h };
      y += room;
      return out;
    });
  };
  const S = place(sources);
  const P = place(projects);
  const side = 180;
  const x0 = side + 8;
  const x1 = w - side - 8;
  const outY = new Map(S.map((n) => [n.id, n.y]));
  const inY = new Map(P.map((n) => [n.id, n.y]));
  const m = (x0 + x1) / 2;
  const ribbons = S.flatMap((a) =>
    risks.flatMap((r) => {
      const f = r.factors.find((k) => k.key === a.id);
      if (!f) return [];
      const h = f.points * scale;
      const ya = outY.get(a.id)!;
      const yb = inY.get(r.projectId)!;
      outY.set(a.id, ya + h);
      inY.set(r.projectId, yb + h);
      return [{ s: a.id, p: r.projectId, d: `M${x0} ${ya}C${m} ${ya} ${m} ${yb} ${x1} ${yb}V${yb + h}C${m} ${yb + h} ${m} ${ya + h} ${x0} ${ya + h}Z` }];
    }),
  );
  const evidence = focus ? risks.flatMap((r) => r.factors.filter((f) => f.key === focus).map((f) => ({ name: r.projectName, text: f.evidence }))).slice(0, 3) : [];
  return (
    <View>
      <View style={{ height: H }}>
        <Svg width={w} height={H} style={{ position: 'absolute' }} aria-hidden>
          {ribbons.map((r) => <Path key={`${r.s}${r.p}`} d={r.d} fill={t.accent} opacity={!focus ? 0.4 : focus === r.s ? 0.6 : 0.1} />)}
          {S.map((n) => <Rect key={n.id} x={side} y={n.y} width={8} height={n.h} fill={t.accent} />)}
          {P.map((n) => <Rect key={n.id} x={x1} y={n.y} width={8} height={n.h} fill={t.text} />)}
        </Svg>
        {S.map((n) => (
          <Pressable key={n.id} accessibilityRole="button" accessibilityState={{ expanded: focus === n.id }} accessibilityLabel={`${n.label}, ${n.total} points. Show evidence`} onPress={() => setFocus(focus === n.id ? null : n.id)} style={{ position: 'absolute', left: 0, width: side - 10, top: n.top, height: n.room, justifyContent: 'center' }}>
            <Text v="small" style={{ textAlign: 'right', fontFamily: font.semibold }} numberOfLines={1}>{n.label}</Text>
            <Text v="small" tone="textMuted" style={{ textAlign: 'right' }}>{n.total} points</Text>
          </Pressable>
        ))}
        {P.map((n) => (
          <Pressable key={n.id} accessibilityRole="button" accessibilityLabel={`Open ${n.label}, risk ${n.score} of 100`} onPress={() => open(n.id)} style={{ position: 'absolute', left: x1 + 18, right: 0, top: n.top, height: n.room, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text v="figure">{n.score}</Text>
            <Text v="small" style={{ flex: 1, fontFamily: font.semibold }} numberOfLines={2}>{n.label}</Text>
          </Pressable>
        ))}
      </View>
      <View style={{ minHeight: 62, marginTop: 12, gap: 4 }} accessibilityLiveRegion="polite">
        {evidence.length ? evidence.map((e) => <Text key={e.name} v="small" tone="textMuted" numberOfLines={1}><Text v="small" style={{ fontFamily: font.semibold }}>{e.name}</Text> {e.text}</Text>) : <Text v="small" tone="textMuted">Band width is the number of risk points each kind of evidence puts on a project. Tap a kind of evidence to read it.</Text>}
      </View>
    </View>
  );
}

// ------------------------------------------------------------------ risk

const LEVEL = { LOW: 'healthy', GUARDED: 'accent', ELEVATED: 'degraded', HIGH: 'suspected', SEVERE: 'outage' } as const;

/** Split at the engine's own thresholds, so the filled length explains the level. */
export function RiskGauge({ score, level }: { score: number; level: ProjectRiskDto['level'] }) {
  const t = useTheme();
  const key = LEVEL[level];
  const fill = key === 'accent' ? t.accent : t.status[key].fg;
  return (
    <View accessible accessibilityLabel={`Risk ${score} of 100, ${titleCase(level)}`} accessibilityRole="image" style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text v="hero" plain>{score}</Text>
        <Text v="body" tone="textMuted">of 100, {level.toLowerCase()}</Text>
      </View>
      <View style={{ flexDirection: 'row', gap: 2, height: 8 }}>
        {RISK_BANDS.slice(1).map((end, i) => {
          const start = RISK_BANDS[i]!;
          return (
            <View key={end} style={{ flexGrow: end - start, flexBasis: 0, backgroundColor: t.border, overflow: 'hidden', borderRadius: 1 }}>
              <View style={{ height: 8, width: `${Math.min(1, Math.max(0, (score - start) / (end - start))) * 100}%`, backgroundColor: fill }} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

export function RiskFactors({ factors }: { factors: RiskFactorDto[] }) {
  const t = useTheme();
  if (!factors.length) return <Text v="small" tone="textMuted">No risk evidence recorded for this project.</Text>;
  const max = Math.max(...factors.map((f) => f.points));
  return (
    <View>
      {factors.map((f, i) => (
        <View key={f.key} style={{ paddingVertical: 12, gap: 6, borderTopWidth: i ? 1 : 0, borderTopColor: t.border }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
            <Text v="strong" style={{ flex: 1 }}>{f.label}</Text>
            <Text v="strong">+{f.points}</Text>
          </View>
          <View style={{ height: 4, width: `${(f.points / max) * 100}%`, backgroundColor: t.accent, borderRadius: 2 }} />
          <Text v="small" tone="textMuted">{f.evidence}</Text>
        </View>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ impact route

export interface Stop { id: string; label: string; sub?: string; onPress?: () => void }

/** One origin, routed to everything it reaches. Plain views, so it reads in order to a screen reader. */
export function RouteMap({ origin, stops, empty }: { origin: { label: string; sub?: string; mono?: boolean }; stops: Stop[]; empty: string }) {
  const t = useTheme();
  return (
    <View>
      <View style={{ borderWidth: 2, borderColor: t.accent, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 12 }}>
        <Text v={origin.mono ? 'monoStrong' : 'strong'}>{origin.label}</Text>
        {origin.sub ? <Text v="small" tone="textMuted">{origin.sub}</Text> : null}
      </View>
      {stops.length === 0 ? <Text v="small" tone="textMuted" style={{ marginTop: 12 }}>{empty}</Text> : null}
      {stops.map((n, i) => {
        const card = (
          <View style={{ flex: 1, borderWidth: 1, borderColor: t.borderStrong, borderRadius: radius.md, paddingHorizontal: 14, paddingVertical: 10, minHeight: 48, justifyContent: 'center', backgroundColor: t.surface }}>
            <Text v="strong">{n.label}</Text>
            {n.sub ? <Text v="mono" tone="textMuted">{n.sub}</Text> : null}
          </View>
        );
        return (
          <View key={n.id} style={{ flexDirection: 'row', paddingLeft: 20 }}>
            <View style={{ width: 26 }} aria-hidden>
              <View style={{ position: 'absolute', left: 0, top: 0, bottom: i === stops.length - 1 ? '50%' : 0, width: 2, backgroundColor: t.accent, marginBottom: i === stops.length - 1 ? -5 : 0 }} />
              <View style={{ position: 'absolute', left: 0, right: 0, top: '50%', height: 2, marginTop: 4, backgroundColor: t.accent }} />
            </View>
            <View style={{ flex: 1, paddingTop: 10 }}>
              {n.onPress ? <Pressable accessibilityRole="button" onPress={n.onPress} style={({ pressed }) => ({ flexDirection: 'row', opacity: pressed ? 0.7 : 1 })}>{card}</Pressable> : card}
            </View>
          </View>
        );
      })}
    </View>
  );
}

// ------------------------------------------------------------------ time

const DAY = 864e5;

/** Incidents as spans on a true time scale. */
export function IncidentLanes({ items }: { items: IncidentDto[] }) {
  const t = useTheme();
  const now = Date.now();
  const lanes = [...items].sort((a, b) => Date.parse(b.openedAt) - Date.parse(a.openedAt)).slice(0, 5);
  if (!lanes.length) return null;
  const oldest = Math.min(...lanes.map((i) => Date.parse(i.openedAt)));
  const span = [1, 3, 7, 14, 30, 90].map((d) => d * DAY).find((x) => now - oldest < x * 0.97) ?? 90 * DAY;
  const start = now - span;
  const pct = (x: number) => Math.max(0, Math.min(100, ((x - start) / span) * 100));
  const tone = { OPEN: t.status.outage.fg, MONITORING: t.status.degraded.fg, RESOLVED: t.textSubtle };
  const at = (f: number) => new Date(start + span * f)[span <= DAY ? 'toLocaleTimeString' : 'toLocaleDateString']([], span <= DAY ? { hour: '2-digit', minute: '2-digit' } : { month: 'short', day: 'numeric' });
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <Text v="small" tone="textMuted">{at(0)}</Text>
        <Text v="small" tone="textMuted">{at(0.5)}</Text>
        <Text v="small" style={{ fontFamily: font.semibold }}>Now</Text>
      </View>
      {lanes.map((i) => {
        const a = pct(Date.parse(i.openedAt));
        const b = pct(i.resolvedAt ? Date.parse(i.resolvedAt) : now);
        return (
          <Pressable key={i.id} accessibilityRole="button" accessibilityLabel={`${i.title}, ${i.status.toLowerCase()}, ${duration(i.openedAt, i.resolvedAt)}`} onPress={() => router.push(`/incident/${i.id}`)} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', gap: 4, opacity: pressed ? 0.7 : 1 })}>
            <View style={{ flexDirection: 'row', gap: 12 }}>
              <Text v="small" style={{ flex: 1, fontFamily: font.medium }} numberOfLines={1}>{i.title}</Text>
              <Text v="small" tone="textMuted">{i.resolvedAt ? '' : 'open '}{duration(i.openedAt, i.resolvedAt)}</Text>
            </View>
            <View style={{ height: 10, borderBottomWidth: 1, borderBottomColor: t.border }}>
              <View style={{ position: 'absolute', height: 8, minWidth: 6, borderRadius: 2, backgroundColor: tone[i.status], ...(b > 97 ? { right: 0 } : { left: `${a}%` }), width: `${Math.max(1, b - a)}%` }} />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Updates oldest first, with the time between them spelled out. */
export function Timeline({ events }: { events: NonNullable<IncidentDto['events']> }) {
  const t = useTheme();
  const list = [...events].sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  return (
    <View>
      {list.map((e, i) => (
        <View key={e.id} style={{ flexDirection: 'row', gap: 14 }}>
          <View style={{ width: 12, alignItems: 'center' }} aria-hidden>
            <View style={{ width: 12, height: 12, marginTop: 4, backgroundColor: i === list.length - 1 ? t.accent : t.textSubtle }} />
            {i < list.length - 1 ? <View style={{ width: 2, flex: 1, backgroundColor: t.borderStrong }} /> : null}
          </View>
          <View style={{ flex: 1, paddingBottom: i < list.length - 1 ? 14 : 0, gap: 2 }}>
            <Text v="strong">{titleCase(e.type)}</Text>
            <Text v="small" tone="textMuted">{e.message}</Text>
            <Text v="small" tone="textSubtle">{new Date(e.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</Text>
            {list[i + 1] ? <Text v="small" tone="textSubtle" style={{ marginTop: 8 }}>{duration(e.at, list[i + 1]!.at)} later</Text> : null}
          </View>
        </View>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ charts

const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export function Heartbeat({ series }: { series: ServiceMetricsDto['series'] }) {
  const t = useTheme();
  const bad = series.filter((b) => b.failures > 0).length;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={`${bad} of ${series.length} intervals had failed checks`} style={{ flexDirection: 'row', alignItems: 'center', height: 32, gap: 1 }}>
      {series.map((b) => {
        const all = b.checks > 0 && b.failures >= b.checks;
        const c = !b.checks ? t.borderStrong : all ? t.status[healthStatusToken.CONFIRMED_OUTAGE].fg : b.failures ? t.status.degraded.fg : t.status.healthy.fg;
        return <View key={b.bucketStart} style={{ flex: 1, height: !b.checks ? 3 : b.failures ? 32 : 18, backgroundColor: c, borderRadius: 1 }} />;
      })}
    </View>
  );
}

function Plot({ height = 150, max, unit, xs, label, children }: { height?: number; max: number; unit: string; xs: [string, string]; label: string; children: (w: number, h: number) => React.ReactNode }) {
  const t = useTheme();
  const [w, onLayout] = useWidth();
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ paddingTop: 8 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <View style={{ height, justifyContent: 'space-between', alignItems: 'flex-end', marginVertical: -9, paddingVertical: 0 }}>
          {[max, max / 2, 0].map((v) => <Text key={v} v="small" tone="textMuted">{Math.round(v)}{unit}</Text>)}
        </View>
        <View style={{ flex: 1, height: height - 18 }} onLayout={onLayout}>
          {w ? (
            <Svg width={w} height={height - 18}>
              {[0, 0.5, 1].map((f) => <Line key={f} x1={0} x2={w} y1={f * (height - 19) + 0.5} y2={f * (height - 19) + 0.5} stroke={t.border} />)}
              {children(w, height - 19)}
            </Svg>
          ) : null}
        </View>
      </View>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', paddingLeft: 56, marginTop: 14 }}>
        <Text v="small" tone="textMuted">{xs[0]}</Text>
        <Text v="small" tone="textMuted">{xs[1]}</Text>
      </View>
    </View>
  );
}

export function LatencyChart({ series, threshold }: { series: ServiceMetricsDto['series']; threshold?: number }) {
  const t = useTheme();
  const vals = series.flatMap((b) => (b.avgLatencyMs === null ? [] : [b.avgLatencyMs]));
  if (vals.length < 2) return <Text v="small" tone="textMuted">A chart appears after a few successful checks.</Text>;
  const peak = Math.max(...vals);
  const line = threshold && threshold <= peak * 1.5 ? threshold : undefined;
  const max = Math.ceil((Math.max(peak, line ?? 0) * 1.1) / 100) * 100;
  return (
    <View style={{ gap: 8 }}>
      <Plot max={max} unit=" ms" xs={[clock(series[0]!.bucketStart), clock(series.at(-1)!.bucketStart)]} label={`Average latency, peak ${peak} ms${line ? `, slow above ${line} ms` : ''}`}>
        {(w, h) => {
          const x = (i: number) => (i / Math.max(1, series.length - 1)) * w;
          const y = (v: number) => h - (v / max) * h;
          // Gaps stay gaps: a missing average is never drawn as a value.
          const runs: [number, number][][] = [];
          series.forEach((b, i) => {
            if (b.avgLatencyMs === null) return;
            if (i === 0 || series[i - 1]!.avgLatencyMs === null) runs.push([]);
            runs.at(-1)!.push([x(i), y(b.avgLatencyMs)]);
          });
          return (
            <>
              {runs.map((r) => {
                const d = r.map(([a, b], i) => `${i ? 'L' : 'M'}${a} ${b}`).join('');
                return [<Path key={`a${d}`} d={`${d}L${r.at(-1)![0]} ${h}L${r[0]![0]} ${h}Z`} fill={t.accent} opacity={0.12} />, <Path key={d} d={d} stroke={t.accent} strokeWidth={2} fill="none" />];
              })}
              {line ? <Line x1={0} x2={w} y1={y(line)} y2={y(line)} stroke={t.status.degraded.fg} strokeWidth={1.5} strokeDasharray="5 4" /> : null}
            </>
          );
        }}
      </Plot>
      {line ? <Text v="small" tone="textMuted">Dashed line: slow above {line} ms</Text> : null}
    </View>
  );
}

export function RiskHistory({ history }: { history: { score: number; computedAt: string }[] }) {
  const t = useTheme();
  const day = (iso: string) => new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
  const h0 = [...history].sort((a, b) => Date.parse(a.computedAt) - Date.parse(b.computedAt));
  if (h0.length < 2) return <Text v="small" tone="textMuted">History appears once at least two risk snapshots exist.</Text>;
  const first = Date.parse(h0[0]!.computedAt);
  const range = Math.max(1, Date.parse(h0.at(-1)!.computedAt) - first);
  return (
    <Plot max={100} unit="" xs={[day(h0[0]!.computedAt), day(h0.at(-1)!.computedAt)]} label={`Risk moved from ${h0[0]!.score} to ${h0.at(-1)!.score}`}>
      {(w, h) => {
        const x = (iso: string) => ((Date.parse(iso) - first) / range) * w;
        const y = (v: number) => h - (v / 100) * h;
        return <Path d={h0.map((p, i) => (i ? `H${x(p.computedAt)}V${y(p.score)}` : `M${x(p.computedAt)} ${y(p.score)}`)).join('')} stroke={t.accent} strokeWidth={2} fill="none" />;
      }}
    </Plot>
  );
}
