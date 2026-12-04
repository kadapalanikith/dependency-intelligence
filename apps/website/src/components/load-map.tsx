'use client';

import type { ProjectRiskDto } from '@di/shared-types';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { cn } from './styles';

/**
 * The signature view. Left: categories of evidence. Right: projects. Each ribbon is the number of
 * risk points that category puts on that project, so width is literally the load it carries.
 *
 * One hue on purpose: severity colours fail colour-vision checks as a categorical set
 * (see docs/design/design-system.md), and identity here comes from direct labels.
 */
export function LoadMap({ risks }: { risks: ProjectRiskDto[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  const [focus, setFocus] = useState<string | null>(null);
  const router = useRouter();
  useEffect(() => {
    if (!box.current) return;
    const ro = new ResizeObserver(([e]) => setW(e!.contentRect.width));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  const { sources, projects, links } = useMemo(() => {
    const loaded = risks.filter((r) => r.factors.length).slice(0, 6);
    const src = new Map<string, { key: string; label: string; total: number }>();
    for (const r of loaded)
      for (const f of r.factors) {
        const s = src.get(f.key) ?? { key: f.key, label: f.label, total: 0 };
        s.total += f.points;
        src.set(f.key, s);
      }
    const sources = [...src.values()].sort((a, b) => b.total - a.total);
    const projects = loaded.map((r) => ({ id: r.projectId, name: r.projectName, score: r.score, total: r.factors.reduce((t, f) => t + f.points, 0) }));
    const links = loaded.flatMap((r) => r.factors.map((f) => ({ s: f.key, p: r.projectId, points: f.points, evidence: f.evidence })));
    return { sources, projects, links };
  }, [risks]);

  if (!projects.length) return null;
  const total = sources.reduce((t, s) => t + s.total, 0);
  const wide = w >= 620;
  // Every node gets a slot tall enough for its two-line label, however thin its band.
  const SLOT = 46;
  const scale = 200 / total;
  const slot = (n: { total: number }) => Math.max(SLOT, n.total * scale + 14);
  const H = Math.max(...[sources, projects].map((l) => l.reduce((t, n) => t + slot(n), 0)));
  const LW = 190;
  const RW = 190;
  const place = <T extends { total: number }>(list: T[]) => {
    const spare = (H - list.reduce((t, n) => t + slot(n), 0)) / list.length;
    let y = 0;
    return list.map((n) => {
      const room = slot(n) + spare;
      const h = n.total * scale;
      const r = { ...n, y: y + (room - h) / 2, h };
      y += room;
      return r;
    });
  };
  const S = place(sources);
  const P = place(projects);
  const outY = new Map(S.map((s) => [s.key, s.y]));
  const inY = new Map(P.map((p) => [p.id, p.y]));
  const x0 = LW + 8;
  const x1 = w - RW - 8;
  const ribbons = S.flatMap((s) =>
    P.flatMap((p) => {
      const l = links.find((k) => k.s === s.key && k.p === p.id);
      if (!l) return [];
      const t = l.points * scale;
      const a = outY.get(s.key)!;
      const b = inY.get(p.id)!;
      outY.set(s.key, a + t);
      inY.set(p.id, b + t);
      const m = (x0 + x1) / 2;
      return [{ ...l, key: `${s.key}-${p.id}`, label: s.label, name: p.name, t, d: `M${x0} ${a}C${m} ${a} ${m} ${b} ${x1} ${b}V${b + t}C${m} ${b + t} ${m} ${a + t} ${x0} ${a + t}Z`, mid: `M${x0} ${a + t / 2}C${m} ${a + t / 2} ${m} ${b + t / 2} ${x1} ${b + t / 2}` }];
    }),
  );
  const lit = (r: { s: string; p: string }) => !focus || focus === r.s || focus === r.p;
  const detail = focus ? links.filter((l) => l.s === focus || l.p === focus) : [];

  return (
    <div ref={box} className="w-full min-w-0">
      {w === 0 ? (
        <div className="skeleton" style={{ height: H }} />
      ) : wide ? (
        <div className="relative" style={{ height: H }} onMouseLeave={() => setFocus(null)}>
          <svg width={w} height={H} aria-hidden className="absolute inset-0 text-accent">
            {ribbons.map((r) => (
              <g key={r.key} onMouseEnter={() => setFocus(r.s)}>
                <path d={r.d} fill="currentColor" className="transition-opacity duration-150" opacity={lit(r) ? (focus ? 0.5 : 0.28) : 0.07} />
                {lit(r) && r.t > 5 ? <path d={r.mid} fill="none" stroke="var(--di-text)" strokeWidth="1.5" strokeLinecap="round" className="travel" opacity=".55" /> : null}
              </g>
            ))}
            {S.map((s) => <rect key={s.key} x={LW} y={s.y} width="8" height={Math.max(2, s.h)} fill="currentColor" />)}
            {P.map((p) => <rect key={p.id} x={w - RW - 8} y={p.y} width="8" height={Math.max(2, p.h)} fill="var(--di-text)" />)}
          </svg>
          {S.map((s) => (
            <button key={s.key} type="button" onMouseEnter={() => setFocus(s.key)} onFocus={() => setFocus(s.key)} onBlur={() => setFocus(null)} aria-label={`${s.label}: ${s.total} points`} className={cn('absolute left-0 -translate-y-1/2 rounded-sm py-0.5 pr-3 text-right transition-opacity', focus && !links.some((l) => l.s === s.key && (l.s === focus || l.p === focus)) && 'opacity-50')} style={{ top: s.y + s.h / 2, width: LW }}>
              <span className="block text-[13px] font-semibold leading-tight">{s.label}</span>
              <span className="text-xs text-muted">{s.total} points</span>
            </button>
          ))}
          {P.map((p) => (
            <button key={p.id} type="button" onMouseEnter={() => setFocus(p.id)} onFocus={() => setFocus(p.id)} onBlur={() => setFocus(null)} onClick={() => router.push(`/dashboard/projects/${p.id}`)} aria-label={`Open ${p.name}, risk ${p.score} of 100`} className={cn('absolute right-0 flex -translate-y-1/2 items-baseline gap-2 rounded-sm py-0.5 pl-3 text-left transition-opacity', focus && !links.some((l) => l.p === p.id && (l.s === focus || l.p === focus)) && 'opacity-50')} style={{ top: p.y + p.h / 2, width: RW }}>
              <span className="display text-xl">{p.score}</span>
              <span className="min-w-0 truncate text-[13px] font-semibold underline-offset-2 hover:underline">{p.name}</span>
            </button>
          ))}
        </div>
      ) : (
        // Narrow screens: the same loads as one proportional bar per project.
        <ul className="space-y-4">
          {P.map((p) => (
            <li key={p.id}>
              <button type="button" className="flex w-full items-baseline gap-2 text-left" onClick={() => router.push(`/dashboard/projects/${p.id}`)} aria-label={`Open ${p.name}, risk ${p.score} of 100`}>
                <span className="display text-xl">{p.score}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">{p.name}</span>
              </button>
              <div className="mt-1 flex h-2 gap-0.5" aria-hidden>
                {links.filter((l) => l.p === p.id).map((l) => <span key={l.s} className="rounded-sm bg-accent" style={{ width: `${(l.points / Math.max(...P.map((x) => x.total))) * 100}%` }} />)}
              </div>
              <p className="mt-1 text-xs text-muted">{links.filter((l) => l.p === p.id).map((l) => `${sources.find((s) => s.key === l.s)!.label} +${l.points}`).join(', ')}</p>
            </li>
          ))}
        </ul>
      )}
      {wide ? (
        // Fixed height: long evidence must not push the page down while pointing at bands.
        <div className="mt-4 h-16 space-y-1 overflow-hidden text-[13px] text-muted" aria-live="polite">
          {detail.length ? (
            detail.slice(0, 3).map((l) => (
              <p key={`${l.s}-${l.p}`} className="truncate">
                <span className="font-medium text-fg">{projects.find((p) => p.id === l.p)!.name}</span> {l.evidence}
              </p>
            ))
          ) : (
            <p>Band width is the number of risk points each kind of evidence puts on a project. Point at a band or a name to see its evidence.</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
