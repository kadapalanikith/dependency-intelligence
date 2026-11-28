import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, useColorScheme, View, type TextInputProps, type ViewStyle } from 'react-native';
import { darkColors, healthStatusToken, lightColors, radius, severityToken, spacing, typography, type ThemeColors } from '@di/design-tokens';
import type { HealthStatus, Severity } from '@di/shared-types';

export function useTheme(): ThemeColors {
  return useColorScheme() === 'dark' ? darkColors : lightColors;
}

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export function Pill({ label, fg, bg }: { label: string; fg: string; bg: string }) {
  return (
    <View style={[s.pill, { backgroundColor: bg }]}>
      <Text style={[s.pillText, { color: fg }]}>{label}</Text>
    </View>
  );
}

const STATUS_LABEL: Record<HealthStatus, string> = {
  HEALTHY: 'Healthy',
  DEGRADED: 'Degraded',
  SUSPECTED_OUTAGE: 'Suspected',
  CONFIRMED_OUTAGE: 'Outage',
  UNKNOWN: 'Unknown',
  MAINTENANCE: 'Maintenance',
};
export function StatusPill({ status }: { status: HealthStatus }) {
  const c = useTheme().status[healthStatusToken[status]];
  return <Pill label={STATUS_LABEL[status]} fg={c.fg} bg={c.bg} />;
}
export function SeverityPill({ severity }: { severity: Severity }) {
  const c = useTheme().severity[severityToken[severity]];
  return <Pill label={severity === 'UNRATED' ? 'Unrated' : severity.charAt(0) + severity.slice(1).toLowerCase()} fg={c.fg} bg={c.bg} />;
}

export function Section({ title, children, footer }: { title?: string; children: React.ReactNode; footer?: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: spacing[6] }}>
      {title ? <Text style={[s.sectionTitle, { color: t.textSubtle }]}>{title.toUpperCase()}</Text> : null}
      <View style={[s.group, { backgroundColor: t.surface, borderColor: t.border }]}>{children}</View>
      {footer ? <Text style={[s.footer, { color: t.textSubtle }]}>{footer}</Text> : null}
    </View>
  );
}

/** Native-feeling list row: title, subtitle, trailing accessory and chevron when tappable. */
export function Row({ title, subtitle, right, onPress, last, titleMono }: { title: string; subtitle?: string; right?: React.ReactNode; onPress?: () => void; last?: boolean; titleMono?: boolean }) {
  const t = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      accessibilityRole={onPress ? 'button' : undefined}
      style={({ pressed }) => [s.row, { borderBottomColor: t.border, borderBottomWidth: last ? 0 : StyleSheet.hairlineWidth, backgroundColor: pressed ? t.surfaceSunken : 'transparent' }]}
    >
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text numberOfLines={2} style={[s.rowTitle, { color: t.text }, titleMono && { fontFamily: mono, fontSize: 14 }]}>{title}</Text>
        {subtitle ? <Text numberOfLines={2} style={[s.rowSub, { color: t.textMuted }]}>{subtitle}</Text> : null}
      </View>
      {right}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={t.textSubtle} style={{ marginLeft: 6 }} /> : null}
    </Pressable>
  );
}

export function Metric({ label, value, tone }: { label: string; value: string | number; tone?: string }) {
  const t = useTheme();
  return (
    <View style={[s.metric, { backgroundColor: t.surface, borderColor: t.border }]}>
      <Text style={[s.metricLabel, { color: t.textSubtle }]}>{label}</Text>
      <Text style={[s.metricValue, { color: tone ?? t.text }]}>{value}</Text>
    </View>
  );
}

export function Empty({ icon = 'checkmark-circle-outline', title, body }: { icon?: keyof typeof Ionicons.glyphMap; title: string; body?: string }) {
  const t = useTheme();
  return (
    <View style={s.empty}>
      <Ionicons name={icon} size={28} color={t.textSubtle} />
      <Text style={[s.emptyTitle, { color: t.text }]}>{title}</Text>
      {body ? <Text style={[s.emptyBody, { color: t.textMuted }]}>{body}</Text> : null}
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={s.empty}>
      <ActivityIndicator color={t.accent} />
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useTheme();
  return (
    <View style={s.empty} accessibilityRole="alert">
      <Ionicons name="warning-outline" size={26} color={t.danger} />
      <Text style={[s.emptyTitle, { color: t.text }]}>Couldn’t load</Text>
      <Text style={[s.emptyBody, { color: t.textMuted }]}>{message}</Text>
      {onRetry ? <Button title="Retry" variant="secondary" onPress={onRetry} style={{ marginTop: 12 }} /> : null}
    </View>
  );
}

export function Button({ title, onPress, variant = 'primary', disabled, style }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'danger'; disabled?: boolean; style?: ViewStyle }) {
  const t = useTheme();
  const bg = variant === 'primary' ? t.accent : variant === 'danger' ? t.danger : t.surface;
  const fg = variant === 'secondary' ? t.text : t.accentText;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: bg, borderColor: t.borderStrong, borderWidth: variant === 'secondary' ? 1 : 0, opacity: disabled ? 0.5 : pressed ? 0.85 : 1 }, style]}
    >
      <Text style={[s.buttonText, { color: variant === 'danger' ? '#fff' : fg }]}>{title}</Text>
    </Pressable>
  );
}

export function Input(props: TextInputProps & { label: string }) {
  const t = useTheme();
  return (
    <View style={{ marginBottom: spacing[4] }}>
      <Text style={[s.inputLabel, { color: t.text }]}>{props.label}</Text>
      <TextInput
        placeholderTextColor={t.textSubtle}
        {...props}
        accessibilityLabel={props.label}
        style={[s.input, { color: t.text, backgroundColor: t.surface, borderColor: t.borderStrong }, props.style]}
      />
    </View>
  );
}

export const s = StyleSheet.create({
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, alignSelf: 'flex-start' },
  pillText: { fontSize: 11, fontWeight: typography.weight.semibold, letterSpacing: 0.3 },
  sectionTitle: { fontSize: 12, fontWeight: typography.weight.semibold, letterSpacing: 0.6, marginBottom: 6, marginLeft: spacing[4] },
  group: { borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, overflow: 'hidden' },
  footer: { fontSize: 12, marginTop: 6, marginHorizontal: spacing[4] },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing[4], paddingVertical: spacing[3], minHeight: 48, gap: 8 },
  rowTitle: { fontSize: 16, fontWeight: typography.weight.medium },
  rowSub: { fontSize: 13, marginTop: 2 },
  metric: { flex: 1, minWidth: 140, padding: spacing[3], borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth },
  metricLabel: { fontSize: 11, fontWeight: typography.weight.semibold, letterSpacing: 0.6, textTransform: 'uppercase' },
  metricValue: { fontSize: 26, fontWeight: typography.weight.semibold, marginTop: 4, fontVariant: ['tabular-nums'] },
  empty: { alignItems: 'center', justifyContent: 'center', padding: spacing[10], gap: 6 },
  emptyTitle: { fontSize: 16, fontWeight: typography.weight.semibold, marginTop: 4 },
  emptyBody: { fontSize: 14, textAlign: 'center', maxWidth: 300 },
  button: { height: 48, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing[4] },
  buttonText: { fontSize: 16, fontWeight: typography.weight.semibold },
  inputLabel: { fontSize: 14, fontWeight: typography.weight.medium, marginBottom: 6 },
  input: { height: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing[3], fontSize: 16 },
});

export const ago = (iso: string | null | undefined) => {
  if (!iso) return '—';
  const sec = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
};
