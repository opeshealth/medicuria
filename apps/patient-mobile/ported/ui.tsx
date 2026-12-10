import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import type { StyleProp, TextProps, TextStyle, ViewProps, ViewStyle } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colors as palette, lineHeight, minTarget, monoFont, radius, space, type as typeScale } from './theme';

/* Visual primitives of the parked patient screens (apps/workforce-mobile/src/components), ported without expo-router,
 * expo-speech, expo-haptics or react-native-svg, none of which this app has. Same sizes, radii and colours. */

export type TextSize = 'normal' | 'large' | 'larger';
const SCALE: Record<TextSize, number> = { normal: 1, large: 1.15, larger: 1.3 };
type A11y = { textSize: TextSize; textScale: number; highContrast: boolean; set: (p: Partial<{ textSize: TextSize; highContrast: boolean }>) => void };
const KEY = 'medicuria.patient.display';
const Ctx = createContext<A11y>({ textSize: 'normal', textScale: 1, highContrast: false, set: () => undefined });

/** Text size and high contrast, kept on this phone only (no server setting exists for them in portal-core). */
export function DisplayProvider({ children }: { children: React.ReactNode }) {
 const [state, setState] = useState<{ textSize: TextSize; highContrast: boolean }>({ textSize: 'normal', highContrast: false });
 useEffect(() => {
  void AsyncStorage.getItem(KEY).then(v => {
   if (!v) return;
   try { const p = JSON.parse(v) as { textSize?: TextSize; highContrast?: boolean }; setState({ textSize: p.textSize && SCALE[p.textSize] ? p.textSize : 'normal', highContrast: !!p.highContrast }); } catch { /* ignore a damaged value */ }
  }).catch(() => undefined);
 }, []);
 const value = useMemo<A11y>(() => ({
  ...state, textScale: SCALE[state.textSize],
  set: p => setState(s => { const n = { ...s, ...p }; void AsyncStorage.setItem(KEY, JSON.stringify(n)).catch(() => undefined); return n; })
 }), [state]);
 return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
export const useDisplay = () => useContext(Ctx);

export function AppText({ variant = 'body', weight, color, inverse, center, mono, style, ...rest }: TextProps & {
 variant?: keyof typeof typeScale; weight?: 'regular' | 'medium' | 'semibold' | 'bold'; color?: string; inverse?: boolean; center?: boolean; mono?: boolean;
}) {
 const { textScale } = useDisplay();
 const heading = variant === 'display' || variant === 'title' || variant === 'headline';
 const w = weight ?? (heading || variant === 'button' || variant === 'caption' ? (variant === 'headline' || variant === 'button' || variant === 'caption' ? 'semibold' : 'bold') : 'regular');
 const fw: Record<string, TextStyle['fontWeight']> = { regular: '400', medium: '500', semibold: '600', bold: '700' };
 const base: TextStyle = {
  fontFamily: mono ? monoFont : undefined, fontWeight: fw[w], fontSize: typeScale[variant] * textScale,
  lineHeight: Math.round(lineHeight[variant] * textScale), textAlign: center ? 'center' : undefined,
  color: color ?? (inverse ? palette.glacier : variant === 'secondary' || variant === 'caption' ? palette.slate : palette.nightNavy)
 };
 return <Text allowFontScaling maxFontSizeMultiplier={2} accessibilityRole={heading ? 'header' : 'text'} style={StyleSheet.flatten([base, style])} {...rest} />;
}

export function Card({ children, style, dark, elevated, ...rest }: ViewProps & { children: React.ReactNode; style?: StyleProp<ViewStyle>; dark?: boolean; elevated?: boolean }) {
 const { highContrast } = useDisplay();
 return <View style={[{ backgroundColor: highContrast ? palette.white : dark ? palette.clinicalNavy : palette.white, borderRadius: elevated ? radius.hero : radius.card,
  borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000000' : dark ? palette.imperial : palette.silverMist, padding: elevated ? 18 : space(4), gap: space(3) }, style]} {...rest}>{children}</View>;
}

export function Button({ label, onPress, variant = 'primary', size = 'normal', disabled, loading, icon, accessibilityHint, style }: {
 label: string; onPress?: () => void; variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'normal' | 'large'; disabled?: boolean; loading?: boolean;
 icon?: IconName; accessibilityHint?: string; style?: StyleProp<ViewStyle>;
}) {
 const { highContrast } = useDisplay();
 const inactive = disabled || loading;
 const scheme = {
  primary: { bg: palette.techBlue, fg: palette.white, border: palette.techBlue },
  secondary: { bg: palette.white, fg: palette.clinicalNavy, border: palette.silverMist },
  danger: { bg: palette.danger, fg: palette.white, border: palette.danger },
  ghost: { bg: highContrast ? palette.white : palette.clinicalNavy, fg: highContrast ? '#000000' : palette.glacier, border: palette.imperial }
 }[variant];
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={accessibilityHint} accessibilityState={{ disabled: !!inactive, busy: !!loading }}
  disabled={inactive} onPress={onPress} hitSlop={4}
  style={({ pressed }) => [{ minHeight: size === 'large' ? 56 : 52, minWidth: minTarget, paddingHorizontal: space(5), paddingVertical: space(3), borderRadius: radius.lg,
   borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000000' : scheme.border, backgroundColor: scheme.bg, alignItems: 'center', justifyContent: 'center',
   opacity: inactive ? 0.5 : pressed ? 0.85 : 1 }, style]}>
  <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap', justifyContent: 'center' }}>
   {loading ? <ActivityIndicator color={scheme.fg} /> : icon ? <Icon name={icon} color={scheme.fg} size={20} /> : null}
   <AppText variant="button" color={scheme.fg} center>{label}</AppText>
  </View>
 </Pressable>;
}

export type BadgeTone = 'primary' | 'danger' | 'warning' | 'success' | 'neutral';
export function Badge({ tone = 'neutral', label }: { tone?: BadgeTone; label: string }) {
 const { highContrast } = useDisplay();
 const map = { primary: [palette.primaryBg, palette.techBlue], danger: [palette.dangerBg, palette.danger], warning: [palette.warningBg, palette.warning],
  success: [palette.successBg, palette.success], neutral: [palette.glacier, palette.slate] }[tone];
 return <View accessible accessibilityRole="text" accessibilityLabel={label} style={{ alignSelf: 'flex-start', backgroundColor: map[0], borderRadius: radius.pill,
  borderWidth: highContrast ? 2 : 0, borderColor: '#000000', paddingHorizontal: 10, paddingVertical: space(1) }}>
  <AppText variant="caption" weight="bold" color={map[1]}>{label}</AppText>
 </View>;
}

/* The approved icons are SVG stroke paths (react-native-svg). Until that library is added to this app, each icon is drawn
 * as a plain typographic mark of the same size, so every item still carries one. Decorative: hidden from screen readers. */
const GLYPHS = {
 arrowRight: '→', back: '←', chevronRight: '›', bell: '◔', checkIn: '✓', calendar: '▦', flask: '⚗', pill: '◖', card: '▭', records: '▤',
 profile: '◉', message: '✉', settings: '⚙', shieldCheck: '◈', refresh: '↻', info: 'ⓘ', door: '▯', tick: '✓', home: '⌂', globe: '◍', lock: '▣', people: '◎', edit: '✎'
} as const;
export type IconName = keyof typeof GLYPHS;
export function Icon({ name, size = 24, color = palette.slate }: { name: IconName; size?: number; color?: string }) {
 return <Text accessibilityElementsHidden importantForAccessibility="no-hide-descendants" allowFontScaling={false}
  style={{ fontSize: size * 0.9, lineHeight: size, width: size, textAlign: 'center', color }}>{GLYPHS[name]}</Text>;
}

/** Navy screen header of the parked designs, with a back control when the screen was opened from another one. */
export function NavyHeader({ title, subtitle, onBack, backLabel, children }: { title: string; subtitle?: string; onBack?: () => void; backLabel?: string; children?: React.ReactNode }) {
 const { highContrast, textScale } = useDisplay();
 return <View style={{ backgroundColor: highContrast ? palette.white : palette.clinicalNavy, paddingVertical: space(5), paddingHorizontal: space(5), gap: space(2), borderBottomWidth: highContrast ? 2 : 0, borderRadius: radius.card }}>
  {onBack ? <Pressable accessibilityRole="button" accessibilityLabel={backLabel} onPress={onBack} hitSlop={8}
   style={{ minHeight: minTarget, minWidth: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(1), alignSelf: 'flex-start' }}>
   <Icon name="back" color={highContrast ? '#000' : palette.glacier} />
   <AppText color={highContrast ? '#000' : palette.glacier}>{backLabel}</AppText>
  </Pressable> : null}
  {subtitle ? <AppText variant="secondary" color={highContrast ? '#000' : palette.softSteel}>{subtitle}</AppText> : null}
  <AppText variant="title" inverse={!highContrast} accessibilityRole="header" style={{ fontSize: 26 * textScale }}>{title}</AppText>
  {children}
 </View>;
}

/** Tile of the parked home shortcuts. */
export function Tile({ label, icon, onPress, hint, wide }: { label: string; icon: IconName; onPress: () => void; hint?: string; wide?: boolean }) {
 const { highContrast } = useDisplay();
 const ink = highContrast ? '#000' : palette.clinicalNavy;
 return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} onPress={onPress}
  style={{ flexBasis: wide ? '22%' : '30%', flexGrow: 1, maxWidth: wide ? '24%' : '32%', minHeight: 96, backgroundColor: palette.white, borderRadius: radius.card,
   paddingVertical: 14, paddingHorizontal: space(2), alignItems: 'center', gap: space(2), borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist }}>
  <View style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}><Icon name={icon} size={28} color={ink} /></View>
  <AppText variant="caption" color={ink} center>{label}</AppText>
 </Pressable>;
}

/** A list row that opens something. */
export function LinkRow({ label, detail, icon, onPress }: { label: string; detail?: string; icon: IconName; onPress: () => void }) {
 return <Pressable accessibilityRole="button" accessibilityLabel={detail ? label + '. ' + detail : label} onPress={onPress}
  style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3), borderBottomWidth: 1, borderColor: palette.silverMist }}>
  <Icon name={icon} color={palette.clinicalNavy} />
  <View style={{ flex: 1, minWidth: 0 }}><AppText weight="semibold">{label}</AppText>{detail ? <AppText variant="secondary">{detail}</AppText> : null}</View>
  <Icon name="chevronRight" color={palette.slate} />
 </Pressable>;
}

/** Plain-words message in a tinted box. */
export function Notice({ text, tone = 'neutral', alert }: { text: string; tone?: BadgeTone; alert?: boolean }) {
 const map = { primary: [palette.primaryBg, palette.techBlue], danger: [palette.dangerBg, palette.danger], warning: [palette.warningBg, palette.warning],
  success: [palette.successBg, palette.success], neutral: [palette.glacier, palette.nightNavy] }[tone];
 return <View accessibilityRole={alert ? 'alert' : undefined} accessibilityLiveRegion={alert ? 'polite' : undefined}
  style={{ backgroundColor: map[0], borderRadius: radius.md, padding: space(3) }}><AppText color={map[1]}>{text}</AppText></View>;
}
export { palette };
