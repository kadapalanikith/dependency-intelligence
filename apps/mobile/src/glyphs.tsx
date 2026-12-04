import Svg, { Circle, Path, Rect } from 'react-native-svg';
import type { HealthStatus, Severity } from '@di/shared-types';

/** Same silhouettes as the website: state never depends on colour alone. Decorative; always beside a label. */
export function StatusGlyph({ status, color, size = 10 }: { status: HealthStatus; color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 12 12" aria-hidden>
      {status === 'HEALTHY' ? <Circle cx="6" cy="6" r="4.5" fill={color} /> : null}
      {status === 'DEGRADED' ? <Path d="M6 .8 11.2 6 6 11.2.8 6Z" fill={color} /> : null}
      {status === 'SUSPECTED_OUTAGE' ? <Path d="M6 1 11.4 10.6H.6Z" fill={color} /> : null}
      {status === 'CONFIRMED_OUTAGE' ? <Path d="M1.4 1.4h9.2v9.2H1.4Z" fill={color} /> : null}
      {status === 'UNKNOWN' ? <Circle cx="6" cy="6" r="3.8" fill="none" stroke={color} strokeWidth="1.6" /> : null}
      {status === 'MAINTENANCE' ? <Path d="M1 4.2h10v3.6H1Z" fill={color} /> : null}
    </Svg>
  );
}

const LEVEL: Record<Severity, number> = { CRITICAL: 4, HIGH: 3, MODERATE: 2, LOW: 1, UNRATED: 0 };
export function SeverityGlyph({ severity, color, size = 14 }: { severity: Severity; color: string; size?: number }) {
  return (
    <Svg width={size} height={(size * 12) / 14} viewBox="0 0 14 12" aria-hidden>
      {[0, 1, 2, 3].map((i) => (
        <Rect key={i} x={i * 3.6} y={9 - i * 2.6} width="2.6" height={3 + i * 2.6} fill={color} opacity={i < LEVEL[severity] ? 1 : 0.25} />
      ))}
    </Svg>
  );
}

export function LogoMark({ color, size = 24 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden>
      <Path d="M5 4v7a3 3 0 0 0 3 3h8a3 3 0 0 1 3 3v3" stroke={color} strokeWidth="2.4" strokeLinejoin="round" />
      <Path d="M5 11v9" stroke={color} strokeWidth="2.4" opacity={0.55} />
      <Rect x="2.5" y="1.5" width="5" height="5" fill={color} />
      <Rect x="2.5" y="17.5" width="5" height="5" fill={color} opacity={0.55} />
      <Rect x="16.5" y="17.5" width="5" height="5" fill={color} />
    </Svg>
  );
}

/** Route motif for empty, clear and error states. */
export function RouteArt({ kind, line, accent, danger }: { kind: 'open' | 'clear' | 'error'; line: string; accent: string; danger: string }) {
  return (
    <Svg width={112} height={44} viewBox="0 0 112 44" fill="none" aria-hidden>
      {kind === 'error' ? (
        <>
          <Path d="M10 22H44M68 22h34" stroke={line} strokeWidth="2" />
          <Rect x="4" y="17" width="10" height="10" fill={line} />
          <Rect x="98" y="17" width="10" height="10" fill={line} />
          <Path d="m50 16 12 12M62 16 50 28" stroke={danger} strokeWidth="2.4" />
        </>
      ) : (
        <>
          <Path d="M10 8h26a8 8 0 0 1 8 8v2a6 6 0 0 0 6 6h8M10 36h26a8 8 0 0 0 8-6" stroke={line} strokeWidth="2" />
          <Rect x="4" y="3" width="10" height="10" fill={line} />
          <Rect x="4" y="31" width="10" height="10" fill={line} />
          {kind === 'clear' ? <Path d="m62 23 6 6 12-13M80 24h26" stroke={accent} strokeWidth="2.4" /> : (
            <>
              <Rect x="60" y="17" width="14" height="14" stroke={accent} strokeWidth="2.4" />
              <Path d="M80 24h26" stroke={line} strokeWidth="2" strokeDasharray="3 5" />
            </>
          )}
        </>
      )}
    </Svg>
  );
}

/** Sign-in art: one signal, many dependents. Live routes are drawn last so they sit on top. */
export function AuthArt({ dim, accent, background, height }: { height: number; dim: string; accent: string; background: string }) {
  const ends = [18, 52, 86, 138, 172];
  const short = height < 200; // phones: only the routes that fit
  return (
    <Svg width="100%" height={height} viewBox={short ? '0 30 400 130' : '0 0 400 190'} preserveAspectRatio="xMidYMid slice" fill="none" aria-hidden>
      {(short ? [2, 1, 3] : [0, 2, 4, 1, 3]).map((i) => {
        const y = ends[i]!;
        const live = i === 1 || i === 3;
        const up = y < 95;
        return <Path key={i} d={`M120 95h10a10 10 0 0 ${up ? '0 10-10' : '1 10 10'}V${up ? y + 10 : y - 10}a10 10 0 0 ${up ? '1 10-10' : '0 10 10'}H600`} stroke={live ? accent : dim} strokeWidth={live ? 4 : 2} />;
      })}
      <Path d="M-200 95H120" stroke={accent} strokeWidth="11" />
      <Rect x="86" y="75" width="40" height="40" fill={accent} />
      {ends.map((y, i) => short && (i === 0 || i === 4) ? null : <Rect key={y} x="290" y={y - 9} width="18" height="18" fill={i === 1 || i === 3 ? accent : background} stroke={i === 1 || i === 3 ? accent : dim} strokeWidth="2" />)}
    </Svg>
  );
}
