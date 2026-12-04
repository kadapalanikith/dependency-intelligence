/**
 * Illustrated load path: one advisory, routed through the package that carries it to the projects
 * that rest on it. Static example, labelled as such. Two compositions so text never shrinks.
 */
const PROJECTS = [
  { name: 'checkout-web', ver: '4.17.20', hit: true },
  { name: 'admin-portal', ver: '4.17.19', hit: true },
  { name: 'billing-worker', ver: '4.17.20', hit: true },
  { name: 'docs-site', ver: '4.17.21', hit: false },
];

/** Unaffected routes first, so live ones always sit on top. */
const DRAW = [3, 2, 1, 0];

export function ImpactScene() {
  return (
    <figure>
      <Wide />
      <Tall />
      <figcaption className="mt-4 text-[13px] text-subtle">Example trace. Three projects install an affected version; docs-site already has the fix.</figcaption>
    </figure>
  );
}

function Wide() {
  const ys = [40, 130, 220, 310];
  return (
    <svg viewBox="0 0 1120 350" className="hidden w-full lg:block" role="img" aria-label="An advisory against lodash 4.17.20 traced to checkout-web, admin-portal and billing-worker">
      <g fill="none" strokeLinejoin="round">
        {DRAW.map((i) => {
          const y = ys[i]!;
          const path = y < 175 ? `M620 175H700a14 14 0 0 0 14-14V${y + 14}a14 14 0 0 1 14-14H820` : `M620 175H700a14 14 0 0 1 14 14V${y - 14}a14 14 0 0 0 14 14H820`;
          return <path key={y} d={path} className={PROJECTS[i]!.hit ? 'stroke-accent' : 'stroke-line-strong'} strokeWidth={PROJECTS[i]!.hit ? 8 : 3} />;
        })}
        <path d="M280 175H470" className="stroke-accent" strokeWidth="22" />
        <path d="M280 175H470" className="travel stroke-bg" strokeWidth="4" strokeLinecap="round" />
      </g>
      <g>
        <rect x="0" y="95" width="290" height="160" rx="5" className="fill-accent" />
        <text x="28" y="138" className="fill-accent-fg" fontSize="16" fontWeight="600">Advisory published</text>
        <text x="28" y="178" className="fill-accent-fg" fontSize="30" fontWeight="600">High severity</text>
        <text x="28" y="216" className="fill-accent-fg" fontSize="16">Prototype pollution</text>
      </g>
      <g>
        <rect x="454" y="122" width="172" height="106" rx="5" className="fill-bg stroke-accent" strokeWidth="3" />
        <text x="474" y="156" className="fill-fg font-mono" fontSize="20" fontWeight="600">lodash</text>
        <text x="474" y="182" className="fill-muted font-mono" fontSize="14">&lt;4.17.21</text>
        <text x="474" y="208" className="fill-muted" fontSize="14">fixed in 4.17.21</text>
      </g>
      {PROJECTS.map((p, i) => (
        <g key={p.name}>
          <rect x="812" y={ys[i]! - 32} width="300" height="64" rx="5" className={p.hit ? 'fill-surface stroke-accent' : 'fill-bg stroke-line-strong'} strokeWidth="2" />
          <text x="834" y={ys[i]! + 6} className={p.hit ? 'fill-fg' : 'fill-muted'} fontSize="18" fontWeight="600">{p.name}</text>
          <text x="1090" y={ys[i]! + 6} textAnchor="end" className={p.hit ? 'fill-suspect font-mono' : 'fill-ok font-mono'} fontSize="15">{p.ver}</text>
        </g>
      ))}
    </svg>
  );
}

function Tall() {
  return (
    <svg viewBox="0 0 340 420" className="mx-auto w-full max-w-[480px] lg:hidden" role="img" aria-label="An advisory against lodash traced to checkout-web, admin-portal and billing-worker">
      <path d="M40 74V150" className="stroke-accent" strokeWidth="18" />
      {DRAW.map((i) => {
        const p = PROJECTS[i]!;
        const y = 214 + i * 56;
        return <path key={p.name} d={`M40 160V${y - 12}a12 12 0 0 0 12 12H84`} fill="none" className={p.hit ? 'stroke-accent' : 'stroke-line-strong'} strokeWidth={p.hit ? 5 : 2} />;
      })}
      <rect x="1" y="4" width="338" height="72" rx="5" className="fill-accent" />
      <text x="18" y="34" className="fill-accent-fg" fontSize="15" fontWeight="600">High severity advisory</text>
      <text x="18" y="58" className="fill-accent-fg" fontSize="14">Prototype pollution</text>
      <rect x="2" y="104" width="336" height="64" rx="5" className="fill-bg stroke-accent" strokeWidth="2" />
      <text x="18" y="142" className="fill-fg font-mono" fontSize="17" fontWeight="600">lodash</text>
      <text x="322" y="142" textAnchor="end" className="fill-muted font-mono" fontSize="13">&lt;4.17.21</text>
      {PROJECTS.map((p, i) => {
        const y = 214 + i * 56;
        return (
          <g key={p.name}>
            <rect x="82" y={y - 22} width="256" height="44" rx="5" className={p.hit ? 'fill-surface stroke-accent' : 'fill-bg stroke-line-strong'} strokeWidth="1.5" />
            <text x="96" y={y + 5} className={p.hit ? 'fill-fg' : 'fill-muted'} fontSize="15" fontWeight="600">{p.name}</text>
            <text x="324" y={y + 5} textAnchor="end" className={p.hit ? 'fill-suspect font-mono' : 'fill-ok font-mono'} fontSize="13">{p.ver}</text>
          </g>
        );
      })}
    </svg>
  );
}
