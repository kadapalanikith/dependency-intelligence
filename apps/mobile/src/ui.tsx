import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, FlatList, Platform, Pressable, useWindowDimensions, RefreshControl, ScrollView, StyleSheet, TextInput, View, type TextInputProps, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { healthStatusToken, radius, severityToken } from '@di/design-tokens';
import { titleCase, type HealthStatus, type Severity } from '@di/shared-types';
import { RouteArt, SeverityGlyph, StatusGlyph } from './glyphs';
import { errorMessage } from './session';
import { font, Stage, Text, useStageColors, useTheme, useWide } from './theme';

export { Stage, Text, useTheme, useWide } from './theme';

const MAX = 1080;

// ------------------------------------------------------------------ state

const STATUS_LABEL: Record<HealthStatus, string> = { HEALTHY: 'Healthy', DEGRADED: 'Degraded', SUSPECTED_OUTAGE: 'Suspected', CONFIRMED_OUTAGE: 'Outage', UNKNOWN: 'Unknown', MAINTENANCE: 'Maintenance' };

export function Badge({ label, fg, bg, children }: { label: string; fg?: string; bg?: string; children?: React.ReactNode }) {
  const t = useTheme();
  return (
    <View style={[s.badge, { backgroundColor: bg ?? t.surfaceSunken }]}>
      {children}
      <Text v="small" color={fg ?? t.textMuted} style={{ fontFamily: font.medium }}>{label}</Text>
    </View>
  );
}
export function StatusBadge({ status, monitored = true }: { status: HealthStatus; monitored?: boolean }) {
  const c = useTheme().status[healthStatusToken[status]];
  if (!monitored) return <Badge label="Not monitored" />;
  return <Badge label={STATUS_LABEL[status]} fg={c.fg} bg={c.bg}><StatusGlyph status={status} color={c.fg} /></Badge>;
}
export function SeverityBadge({ severity }: { severity: Severity }) {
  const c = useTheme().severity[severityToken[severity]];
  return <Badge label={titleCase(severity)} fg={c.fg} bg={c.bg}><SeverityGlyph severity={severity} color={c.fg} /></Badge>;
}

// ------------------------------------------------------------------ queries

interface Q<D> {
  data: D | undefined;
  error: unknown;
  isError: boolean;
  fetchStatus: string;
  dataUpdatedAt: number;
  isRefetching: boolean;
  refetch: () => unknown;
}

/** Anything already loaded stays on screen when a refresh fails; this says how old it is. */
export function StaleNotice({ q }: { q: Pick<Q<unknown>, 'data' | 'isError' | 'fetchStatus' | 'dataUpdatedAt' | 'refetch'> }) {
  const t = useTheme();
  if (q.data === undefined || !(q.isError || q.fetchStatus === 'paused')) return null;
  return (
    <Pressable accessibilityRole="button" onPress={() => void q.refetch()} style={[s.notice, { backgroundColor: t.status.degraded.bg }]}>
      <Ionicons name="cloud-offline-outline" size={18} color={t.status.degraded.fg} />
      <Text v="small" color={t.status.degraded.fg} style={{ flex: 1 }}>Can’t reach the server. Showing data from {ago(new Date(q.dataUpdatedAt).toISOString())}. Tap to retry.</Text>
    </Pressable>
  );
}

export function Load<D>({ q, children, skeleton = <Skeleton /> }: { q: Q<D>; children: (d: D) => React.ReactNode; skeleton?: React.ReactNode }) {
  if (q.data !== undefined) return children(q.data);
  if (q.isError) return <ErrorView message={errorMessage(q.error)} onRetry={() => void q.refetch()} />;
  if (q.fetchStatus === 'paused') return <ErrorView message="You’re offline. This loads when the connection returns." onRetry={() => void q.refetch()} />;
  return skeleton;
}

export function Skeleton({ rows = 5, figures = false }: { rows?: number; figures?: boolean }) {
  const t = useTheme();
  const bar = (w: ViewStyle['width'], h: number) => <View style={{ width: w, height: h, borderRadius: radius.sm, backgroundColor: t.border }} />;
  return (
    <View accessibilityRole="progressbar" accessibilityLabel="Loading" style={{ gap: 22, paddingVertical: 8 }}>
      {figures ? <View style={{ flexDirection: 'row', gap: 16 }}>{[0, 1, 2].map((i) => <View key={i} style={{ flex: 1, gap: 8 }}>{bar('70%', 10)}{bar('45%', 24)}</View>)}</View> : null}
      {Array.from({ length: rows }, (_, i) => <View key={i} style={{ gap: 8 }}>{bar(`${64 - (i % 3) * 12}%`, 14)}{bar(`${42 + (i % 2) * 20}%`, 10)}</View>)}
    </View>
  );
}

export function Empty({ title, body, clear, action }: { title: string; body?: string; clear?: boolean; action?: { title: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={s.empty}>
      <RouteArt kind={clear ? 'clear' : 'open'} line={t.borderStrong} accent={t.accent} danger={t.danger} />
      <Text v="strong" style={{ textAlign: 'center', marginTop: 6 }}>{title}</Text>
      {body ? <Text v="small" tone="textMuted" style={{ textAlign: 'center', maxWidth: 320 }}>{body}</Text> : null}
      {action ? <Button {...action} variant="secondary" style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

export function ErrorView({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const t = useTheme();
  return (
    <View style={s.empty} accessibilityRole="alert">
      <RouteArt kind="error" line={t.borderStrong} accent={t.accent} danger={t.danger} />
      <Text v="strong" style={{ marginTop: 6 }}>Couldn’t load this data</Text>
      <Text v="small" tone="textMuted" style={{ textAlign: 'center', maxWidth: 320 }}>{message}</Text>
      {onRetry ? <Button title="Try again" variant="secondary" onPress={onRetry} style={{ marginTop: 10 }} /> : null}
    </View>
  );
}

export function Loading() {
  const t = useTheme();
  return (
    <View style={[s.empty, { flex: 1 }]}>
      <ActivityIndicator color={t.accent} accessibilityLabel="Loading" />
    </View>
  );
}

// ------------------------------------------------------------------ layout

/** Full-bleed petrol band under the native header. The tall filler keeps overscroll petrol too. */
export function Band({ children }: { children: React.ReactNode }) {
  return (
    <Stage style={s.band}>
      <Stage style={s.overscroll} />
      <View style={s.measure}>{children}</View>
    </Stage>
  );
}

export function Screen({ band, children, q, avoidKeyboard }: { band?: React.ReactNode; children: React.ReactNode; q?: Pick<Q<unknown>, 'data' | 'isError' | 'fetchStatus' | 'dataUpdatedAt' | 'isRefetching' | 'refetch'>; avoidKeyboard?: boolean }) {
  const c = useStageColors();
  const { bottom } = useSafeAreaInsets();
  return (
    <ScrollView
      contentContainerStyle={{ paddingBottom: 32 + bottom }}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      automaticallyAdjustKeyboardInsets={avoidKeyboard}
      refreshControl={q ? <RefreshControl refreshing={q.isRefetching} onRefresh={() => void q.refetch()} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.surface} /> : undefined}
    >
      {q ? <StaleNotice q={q} /> : null}
      {band ? <Band>{band}</Band> : null}
      <View style={[s.measure, s.body]}>{children}</View>
    </ScrollView>
  );
}

interface ListQ<I> {
  data: { pages: { items: I[]; total: number }[] } | undefined;
  error: unknown;
  isError: boolean;
  isRefetching: boolean;
  fetchStatus: string;
  dataUpdatedAt: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  refetch: () => unknown;
  fetchNextPage: () => unknown;
}
export function ListScreen<I>({ q, head, keyOf, render, empty }: { q: ListQ<I>; head: React.ReactNode; keyOf: (i: I) => string; render: (i: I) => React.ReactNode; empty: React.ReactNode }) {
  const c = useStageColors();
  const items = q.data?.pages.flatMap((p) => p.items) ?? [];
  return (
    <FlatList
      data={items}
      keyExtractor={keyOf}
      renderItem={({ item }) => <View style={s.measure}>{render(item) as React.ReactElement}</View>}
      ListHeaderComponent={<><StaleNotice q={q} />{head}</>}
      ListEmptyComponent={<View style={[s.measure, { paddingHorizontal: 16, paddingTop: 12 }]}><Load q={q}>{() => empty}</Load></View>}
      ListFooterComponent={q.isFetchingNextPage ? <Loading /> : <View style={{ height: 32 }} />}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      onEndReached={() => { if (q.hasNextPage && !q.isFetchingNextPage) void q.fetchNextPage(); }}
      refreshControl={<RefreshControl refreshing={q.isRefetching && !q.isFetchingNextPage} onRefresh={() => void q.refetch()} tintColor={c.accent} colors={[c.accent]} progressBackgroundColor={c.surface} />}
    />
  );
}

/** Two columns on tablets, one on phones. */
export function Columns({ left, right }: { left: React.ReactNode; right: React.ReactNode }) {
  const wide = useWide();
  return (
    <View style={{ flexDirection: wide ? 'row' : 'column', gap: 24 }}>
      <View style={wide ? { flex: 1, minWidth: 0, gap: 24 } : { gap: 24 }}>{left}</View>
      <View style={wide ? { flex: 1, minWidth: 0, gap: 24 } : { gap: 24 }}>{right}</View>
    </View>
  );
}

export function Panel({ title, note, children, flush, action }: { title: string; note?: string; children: React.ReactNode; flush?: boolean; action?: { title: string; onPress: () => void } }) {
  const t = useTheme();
  return (
    <View style={[s.panel, { backgroundColor: t.surface, borderColor: t.border }]}>
      <View style={s.panelHead}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text v="heading">{title}</Text>
          {note ? <Text v="small" tone="textMuted">{note}</Text> : null}
        </View>
        {action ? (
          <Pressable accessibilityRole="button" onPress={action.onPress} style={s.textAction}>
            <Text v="small" tone="accent" style={{ fontFamily: font.medium }}>{action.title}</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={flush ? { paddingBottom: 4 } : { paddingHorizontal: 16, paddingBottom: 16 }}>{children}</View>
    </View>
  );
}

export function Row({ title, sub, mono, left, right, onPress, last, strong = true }: { title: string; sub?: string; mono?: boolean; left?: React.ReactNode; right?: React.ReactNode; onPress?: () => void; last?: boolean; strong?: boolean }) {
  const t = useTheme();
  const body = (
    <>
      {left}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text v={mono ? 'monoStrong' : strong ? 'strong' : 'body'} numberOfLines={2}>{title}</Text>
        {sub ? <Text v="small" tone="textMuted" numberOfLines={3}>{sub}</Text> : null}
      </View>
      {right ? <View style={{ alignSelf: 'center' }}>{right}</View> : null}
      {onPress ? <Ionicons name="chevron-forward" size={16} color={t.textSubtle} aria-hidden /> : null}
    </>
  );
  const line = { borderBottomColor: t.border, borderBottomWidth: last ? 0 : 1 };
  if (!onPress) return <View style={[s.row, line]}>{body}</View>;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" android_ripple={{ color: t.surfaceSunken }} style={({ pressed }) => [s.row, line, pressed && { backgroundColor: t.surfaceSunken }]}>
      {body}
    </Pressable>
  );
}

export function Figures({ items }: { items: { label: string; value: string | number; hint?: string; color?: string }[] }) {
  const { width } = useWindowDimensions();
  const per = width >= 1100 ? Math.min(items.length, 6) : width >= 760 ? (items.length === 4 ? 4 : 3) : 2;
  return (
    <View style={s.figures}>
      {items.map((m) => (
        <View key={m.label} style={{ width: `${100 / per}%`, paddingRight: 12 }}>
          <Text v="small" tone="textMuted">{m.label}</Text>
          <Text v="figure" color={m.color}>{m.value}</Text>
          {m.hint ? <Text v="small" tone="textMuted">{m.hint}</Text> : null}
        </View>
      ))}
    </View>
  );
}

export function Facts({ items }: { items: { label: string; value: string | null | undefined; mono?: boolean }[] }) {
  return (
    <View style={{ gap: 8 }}>
      {items.filter((i) => i.value).map((i) => (
        <View key={i.label} style={{ flexDirection: 'row', gap: 12 }}>
          <Text v="small" tone="textMuted" style={{ width: 104 }}>{i.label}</Text>
          <Text v={i.mono ? 'mono' : 'small'} style={[{ flex: 1, minWidth: 0 }, breakAnywhere]}>{i.value}</Text>
        </View>
      ))}
    </View>
  );
}

// ------------------------------------------------------------------ controls

/** Single choice from a short set. Scrolls sideways only when the options cannot fit. */
export function Chips<K extends string>({ label, options, value, onChange }: { label: string; options: { key: K; label: string; icon?: React.ReactNode }[]; value: K; onChange: (k: K) => void }) {
  const t = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 8, paddingRight: 16 }} accessibilityRole="radiogroup" accessibilityLabel={label}>
      {options.map((o) => {
        const on = o.key === value;
        return (
          <Pressable key={o.key} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => onChange(o.key)} style={[s.chip, { backgroundColor: on ? t.accent : t.surface, borderColor: on ? t.accent : t.borderStrong }]}>
            <Text v="small" color={on ? t.accentText : t.text} style={{ fontFamily: font.medium }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

export function Button({ title, onPress, variant = 'primary', disabled, busy, style }: { title: string; onPress: () => void; variant?: 'primary' | 'secondary'; disabled?: boolean; busy?: boolean; style?: ViewStyle }) {
  const t = useTheme();
  const primary = variant === 'primary';
  const off = disabled || busy;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: off, busy }}
      disabled={off}
      onPress={onPress}
      style={({ pressed }) => [s.button, { backgroundColor: off ? t.surfaceSunken : primary ? (pressed ? t.accentHover : t.accent) : pressed ? t.surfaceSunken : t.surface, borderColor: off ? t.border : primary ? t.accent : t.borderStrong }, style]}
    >
      <Text v="strong" color={off ? t.textMuted : primary ? t.accentText : t.text}>{title}</Text>
    </Pressable>
  );
}

export function Input({ label, hint, style, ...props }: TextInputProps & { label: string; hint?: string }) {
  const t = useTheme();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Text v="small" style={{ fontFamily: font.medium }}>{label}</Text>
      <TextInput
        placeholderTextColor={t.textSubtle}
        {...props}
        accessibilityLabel={label}
        accessibilityHint={hint}
        onFocus={(e) => { setFocus(true); props.onFocus?.(e); }}
        onBlur={(e) => { setFocus(false); props.onBlur?.(e); }}
        style={[s.input, { color: t.text, backgroundColor: t.surface, borderColor: focus ? t.focus : t.borderStrong, borderWidth: focus ? 2 : 1 }, style]}
      />
      {hint ? <Text v="small" tone="textMuted">{hint}</Text> : null}
    </View>
  );
}

export function FormError({ children }: { children: string | null }) {
  return children ? <Text v="small" tone="danger" accessibilityRole="alert">{children}</Text> : null;
}

/** Long identifiers: native breaks them anywhere already. */
const breakAnywhere = Platform.OS === 'web' ? ({ overflowWrap: 'anywhere' } as object) : null;

const s = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.sm, alignSelf: 'flex-start' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 16, paddingVertical: 12 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 36, paddingHorizontal: 16, gap: 6 },
  band: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 22 },
  overscroll: { position: 'absolute', left: 0, right: 0, top: -800, height: 801 },
  measure: { width: '100%', maxWidth: MAX, alignSelf: 'center' },
  body: { padding: 16, gap: 24 },
  panel: { borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' },
  panelHead: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 10 },
  textAction: { minHeight: 44, justifyContent: 'center', marginVertical: -12 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 11, minHeight: 52, gap: 10 },
  figures: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 14, borderRadius: radius.md, borderWidth: 1 },
  button: { minHeight: 48, borderRadius: radius.md, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  input: { minHeight: 48, borderRadius: radius.md, paddingHorizontal: 12, fontSize: 16, fontFamily: font.regular },
});

export const ago = (iso: string | null | undefined) => {
  if (!iso) return 'never';
  const sec = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
};
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export const canWrite = (role: string | undefined) => !!role && role !== 'VIEWER';
