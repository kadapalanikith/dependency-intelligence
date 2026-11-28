/**
 * "Ledger" design language — calm, paper-and-ink neutrals with a single cobalt accent and a
 * strict, semantic status palette. Identifiers (package names, versions, endpoints) are set in
 * monospace so the UI reads like an engineering instrument rather than a marketing dashboard.
 *
 * Values are plain hex/numbers so they work in CSS (web) and StyleSheet (React Native).
 */

export const palette = {
  ink: {
    950: '#0B0D12',
    900: '#12151C',
    850: '#181C25',
    800: '#1F2430',
    700: '#2B3242',
    600: '#3D4558',
    500: '#5A6378',
    400: '#828A9C',
    300: '#AEB4C2',
    200: '#D5D9E1',
    150: '#E4E6EB',
    100: '#EEEFF2',
    50: '#F6F6F3',
    0: '#FFFFFF',
  },
  cobalt: { 700: '#1E36B0', 600: '#2A44CF', 500: '#3B5BE6', 400: '#6C86F0', 300: '#A3B3F6', 100: '#E6EBFD', 900: '#141E52' },
  green: { 600: '#14804A', 500: '#1E9C5B', 100: '#E1F4EA', 900: '#0E3321' },
  amber: { 600: '#A86A00', 500: '#C98A0B', 100: '#FBF0D9', 900: '#3A2804' },
  orange: { 600: '#C24E14', 500: '#E0662B', 100: '#FCE6DA', 900: '#40190A' },
  red: { 600: '#B4192C', 500: '#D2283C', 100: '#FBE2E5', 900: '#420A12' },
  violet: { 600: '#5B45B8', 500: '#6E56CF', 100: '#ECE8FA', 900: '#221849' },
} as const;

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceRaised: string;
  surfaceSunken: string;
  border: string;
  borderStrong: string;
  text: string;
  textMuted: string;
  textSubtle: string;
  accent: string;
  accentHover: string;
  accentText: string;
  accentSoft: string;
  focus: string;
  danger: string;
  status: Record<
    'healthy' | 'degraded' | 'suspected' | 'outage' | 'unknown' | 'maintenance',
    { fg: string; bg: string }
  >;
  severity: Record<'critical' | 'high' | 'moderate' | 'low' | 'unrated', { fg: string; bg: string }>;
}

const p = palette;

export const lightColors: ThemeColors = {
  background: p.ink[50],
  surface: p.ink[0],
  surfaceRaised: p.ink[0],
  surfaceSunken: p.ink[100],
  border: p.ink[150],
  borderStrong: p.ink[200],
  text: p.ink[900],
  textMuted: p.ink[600],
  textSubtle: p.ink[500],
  accent: p.cobalt[600],
  accentHover: p.cobalt[700],
  accentText: p.ink[0],
  accentSoft: p.cobalt[100],
  focus: p.cobalt[500],
  danger: p.red[600],
  status: {
    healthy: { fg: p.green[600], bg: p.green[100] },
    degraded: { fg: p.amber[600], bg: p.amber[100] },
    suspected: { fg: p.orange[600], bg: p.orange[100] },
    outage: { fg: p.red[600], bg: p.red[100] },
    unknown: { fg: p.ink[600], bg: p.ink[100] },
    maintenance: { fg: p.violet[600], bg: p.violet[100] },
  },
  severity: {
    critical: { fg: p.red[600], bg: p.red[100] },
    high: { fg: p.orange[600], bg: p.orange[100] },
    moderate: { fg: p.amber[600], bg: p.amber[100] },
    low: { fg: p.cobalt[700], bg: p.cobalt[100] },
    unrated: { fg: p.ink[600], bg: p.ink[100] },
  },
};

export const darkColors: ThemeColors = {
  background: p.ink[950],
  surface: p.ink[900],
  surfaceRaised: p.ink[850],
  surfaceSunken: p.ink[950],
  border: p.ink[800],
  borderStrong: p.ink[700],
  text: p.ink[100],
  textMuted: p.ink[300],
  textSubtle: p.ink[400],
  accent: p.cobalt[400],
  accentHover: p.cobalt[300],
  accentText: p.ink[950],
  accentSoft: p.cobalt[900],
  focus: p.cobalt[400],
  danger: '#F2697A',
  status: {
    healthy: { fg: '#4CC487', bg: p.green[900] },
    degraded: { fg: '#E8B23F', bg: p.amber[900] },
    suspected: { fg: '#F08A55', bg: p.orange[900] },
    outage: { fg: '#F2697A', bg: p.red[900] },
    unknown: { fg: p.ink[300], bg: p.ink[800] },
    maintenance: { fg: '#A795EE', bg: p.violet[900] },
  },
  severity: {
    critical: { fg: '#F2697A', bg: p.red[900] },
    high: { fg: '#F08A55', bg: p.orange[900] },
    moderate: { fg: '#E8B23F', bg: p.amber[900] },
    low: { fg: p.cobalt[300], bg: p.cobalt[900] },
    unrated: { fg: p.ink[300], bg: p.ink[800] },
  },
};

export const spacing = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const radius = { sm: 4, md: 6, lg: 10, xl: 14, full: 9999 } as const;

export const typography = {
  fontSans:
    "'Inter Variable', Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  fontMono: "'JetBrains Mono', ui-monospace, SFMono-Regular, Menlo, Consolas, monospace",
  size: { xs: 12, sm: 13, base: 14, md: 15, lg: 17, xl: 20, '2xl': 24, '3xl': 30, '4xl': 38, '5xl': 52 },
  weight: { regular: '400', medium: '500', semibold: '600', bold: '700' },
  lineHeight: { tight: 1.2, snug: 1.35, normal: 1.5 },
} as const;

export type StatusKey = keyof ThemeColors['status'];

/** Map API health status to a token key. */
export const healthStatusToken = {
  HEALTHY: 'healthy',
  DEGRADED: 'degraded',
  SUSPECTED_OUTAGE: 'suspected',
  CONFIRMED_OUTAGE: 'outage',
  UNKNOWN: 'unknown',
  MAINTENANCE: 'maintenance',
} as const satisfies Record<string, StatusKey>;

export const severityToken = {
  CRITICAL: 'critical',
  HIGH: 'high',
  MODERATE: 'moderate',
  LOW: 'low',
  UNRATED: 'unrated',
} as const;
