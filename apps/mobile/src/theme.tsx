import { createContext, useContext } from 'react';
import { Platform, Text as RNText, useColorScheme, useWindowDimensions, View, type TextProps as RNTextProps, type TextStyle, type ViewProps } from 'react-native';
import { darkColors, lightColors, stageColors, stageDarkOverrides, type ThemeColors } from '@di/design-tokens';

/**
 * Load Path on native. The stage (headers, tab bar, page bands) is dark petrol in both themes;
 * anything rendered inside <Stage> reads stage colours from context, so components need no variants.
 */
const StageContext = createContext(false);

export function useStageColors(): ThemeColors {
  return useColorScheme() === 'dark' ? { ...stageColors, ...stageDarkOverrides } : stageColors;
}

export function useTheme(): ThemeColors {
  const onStage = useContext(StageContext);
  const stage = useStageColors();
  const dark = useColorScheme() === 'dark';
  return onStage ? stage : dark ? darkColors : lightColors;
}

export function Stage({ style, children, ...rest }: ViewProps) {
  const c = useStageColors();
  return (
    <StageContext.Provider value={true}>
      <View {...rest} style={[{ backgroundColor: c.background }, style]}>{children}</View>
    </StageContext.Provider>
  );
}

/** Tablets and unfolded devices: rail navigation, two columns, the full load map. */
export const useWide = () => useWindowDimensions().width >= 760;

/** Custom fonts carry their weight in the family name; React Native must not synthesise another. */
export const font = {
  regular: 'Archivo_400Regular',
  medium: 'Archivo_500Medium',
  semibold: 'Archivo_600SemiBold',
  bold: 'Archivo_700Bold',
  mono: 'JetBrainsMono_400Regular',
  monoBold: 'JetBrainsMono_600SemiBold',
} as const;

const VARIANT = {
  hero: { fontFamily: font.bold, fontSize: 28, lineHeight: 34, letterSpacing: -0.5 },
  title: { fontFamily: font.bold, fontSize: 24, lineHeight: 30, letterSpacing: -0.4 },
  figure: { fontFamily: font.bold, fontSize: 24, lineHeight: 30, fontVariant: ['tabular-nums'] },
  heading: { fontFamily: font.semibold, fontSize: 17, lineHeight: 22 },
  strong: { fontFamily: font.semibold, fontSize: 15, lineHeight: 20 },
  body: { fontFamily: font.regular, fontSize: 15, lineHeight: 21 },
  small: { fontFamily: font.regular, fontSize: 13, lineHeight: 18 },
  mono: { fontFamily: font.mono, fontSize: 13, lineHeight: 18 },
  monoStrong: { fontFamily: font.monoBold, fontSize: 14, lineHeight: 20 },
  monoTitle: { fontFamily: font.monoBold, fontSize: 21, lineHeight: 28 },
} satisfies Record<string, TextStyle>;
export type Variant = keyof typeof VARIANT;

const HEADINGS: Partial<Record<Variant, 1 | 2>> = { hero: 1, title: 1, monoTitle: 1, heading: 2 };

export function Text({ v = 'body', plain, tone = 'text', color, style, ...rest }: RNTextProps & { v?: Variant; /** Heading size without heading semantics. */ plain?: boolean; tone?: 'text' | 'textMuted' | 'textSubtle' | 'accent' | 'danger'; color?: string }) {
  const t = useTheme();
  const level = plain ? undefined : HEADINGS[v];
  return (
    <RNText
      accessibilityRole={level ? 'header' : undefined}
      {...(level && Platform.OS === 'web' ? { 'aria-level': level } : {})}
      {...rest}
      style={[VARIANT[v], { color: color ?? t[tone] }, style]}
    />
  );
}
