/**
 * "Load Path" design language. Dependencies are treated the way a structural engineer treats a
 * building: what rests on what, and how force travels through it. A deep petrol "stage" carries
 * navigation and the signature route visualisations; quiet white sheets carry the data.
 * Rationale, usage rules and contrast figures: docs/design/design-system.md.
 *
 * Values are plain hex/numbers so they work in CSS (web) and StyleSheet (React Native).
 */

export const palette = {
  ink: {
    950: '#0A1417',
    900: '#0F1D21',
    850: '#14262B',
    800: '#1D333A',
    700: '#2C4750',
    600: '#3F545B',
    500: '#566B72',
    400: '#869CA2',
    300: '#A9BCC0',
    200: '#C9D5D7',
    150: '#DFE7E8',
    100: '#E9F0F0',
    50: '#F3F6F6',
    0: '#FFFFFF',
  },
  petrol: { 950: '#04252B', 900: '#06323A', 800: '#0B414A', 700: '#084F59', 600: '#0A6470', 400: '#62D2D0', 300: '#93E4E1', 100: '#DDF1F1' },
  green: { 600: '#0F7043', 100: '#DFF3E8', 900: '#0E3321' },
  amber: { 600: '#8A5600', 100: '#FBEFD2', 900: '#3A2804' },
  orange: { 600: '#B0440E', 100: '#FCE7DB', 900: '#40190A' },
  red: { 600: '#B4192C', 100: '#FBE2E5', 900: '#420A12' },
  violet: { 600: '#5B45B8', 100: '#ECE8FA', 900: '#221849' },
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
  background: p.ink[0],
  surface: p.ink[0],
  surfaceRaised: p.ink[0],
  surfaceSunken: p.ink[50],
  border: p.ink[150],
  borderStrong: p.ink[200],
  text: '#0A1A1F',
  textMuted: p.ink[600],
  textSubtle: p.ink[500],
  accent: p.petrol[600],
  accentHover: p.petrol[700],
  accentText: p.ink[0],
  accentSoft: p.petrol[100],
  focus: p.petrol[600],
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
    low: { fg: p.petrol[600], bg: p.petrol[100] },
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
  accent: p.petrol[400],
  accentHover: p.petrol[300],
  accentText: p.ink[950],
  accentSoft: '#10393D',
  focus: p.petrol[400],
  danger: '#F87C8B',
  status: {
    healthy: { fg: '#4CC487', bg: p.green[900] },
    degraded: { fg: '#E8B23F', bg: p.amber[900] },
    suspected: { fg: '#F08A55', bg: p.orange[900] },
    outage: { fg: '#F87C8B', bg: p.red[900] },
    unknown: { fg: p.ink[300], bg: p.ink[800] },
    maintenance: { fg: '#A795EE', bg: p.violet[900] },
  },
  severity: {
    critical: { fg: '#F87C8B', bg: p.red[900] },
    high: { fg: '#F08A55', bg: p.orange[900] },
    moderate: { fg: '#E8B23F', bg: p.amber[900] },
    low: { fg: p.petrol[300], bg: '#10393D' },
    unrated: { fg: p.ink[300], bg: p.ink[800] },
  },
};

/**
 * The petrol stage: rail, top bar, page bands, hero visualisations and auth art. Always dark,
 * in both themes; `.stage` on the web re-declares every colour token with these values.
 */
export const stageColors: ThemeColors = {
  background: p.petrol[900],
  surface: p.petrol[800],
  surfaceRaised: p.petrol[800],
  surfaceSunken: p.petrol[950],
  border: '#175059',
  borderStrong: '#2A6670',
  text: '#ECF7F6',
  textMuted: '#A9CBCE',
  textSubtle: '#8FB6BA',
  accent: '#74E0DC',
  accentHover: '#A4EEEA',
  accentText: p.petrol[950],
  accentSoft: '#125059',
  focus: '#74E0DC',
  danger: '#FF8F9B',
  status: {
    healthy: { fg: '#5FD39A', bg: '#0C4A3F' },
    degraded: { fg: '#F0C058', bg: '#3A4128' },
    suspected: { fg: '#F79A66', bg: '#46382F' },
    outage: { fg: '#FF8F9B', bg: '#4A2F3C' },
    unknown: { fg: '#A9CBCE', bg: '#104750' },
    maintenance: { fg: '#BDAEF5', bg: '#2B3C62' },
  },
  severity: {
    critical: { fg: '#FF8F9B', bg: '#4A2F3C' },
    high: { fg: '#F79A66', bg: '#46382F' },
    moderate: { fg: '#F0C058', bg: '#3A4128' },
    low: { fg: '#93E4E1', bg: '#125059' },
    unrated: { fg: '#A9CBCE', bg: '#104750' },
  },
};

/** In the dark theme the stage sinks closer to the canvas so it does not glow. */
export const stageDarkOverrides = { background: '#072A31', surface: '#0B363E', surfaceRaised: '#0B363E', surfaceSunken: '#051E23', border: '#144048' } as const;

export const spacing = { 0: 0, 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48, 16: 64 } as const;

export const radius = { sm: 3, md: 5, lg: 8, xl: 12, full: 9999 } as const;

export const typography = {
  fontSans:
    "'Archivo Variable', Archivo, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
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
