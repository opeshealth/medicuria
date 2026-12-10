import React from 'react';
import { Image, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';

/** Monospace face for codes such as tickets (A102) and batch numbers. */
export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/** Stroke icons copied from the lab / pharmacy designs. */
export const ICONS = {
  scan: 'M3 7V5a2 2 0 0 1 2-2h2M17 3h2a2 2 0 0 1 2 2v2M21 17v2a2 2 0 0 1-2 2h-2M7 21H5a2 2 0 0 1-2-2v-2M7 12h10',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10zM9 12l2 2 4-4',
  back: 'M15 6l-6 6 6 6',
  pill: 'M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7zM8.5 8.5l7 7',
  warn: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
};

export function Icon({ d, size = 24, color, width = 1.8 }: { d: string; size?: number; color: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function Seal({ size = 44 }: { size?: number }) {
  return <Image source={require('../../assets/medicuria-seal.png')} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors accessible={false} />;
}

/** "HH:MM" from an ISO timestamp, or '' */
export function hhmm(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

/** "MM/YYYY" from a YYYY-MM-DD date. */
export function mmYYYY(date: string | null | undefined): string {
  const m = /^(\d{4})-(\d{2})/.exec(date ?? '');
  return m ? `${m[2]}/${m[1]}` : date ?? '';
}

/** Thousands with a thin space, as in the design ("1 240"). */
export const num = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

/** Clinical Navy band at the top of the lab screens (design header, 84px). */
export function NavyHeader({ kicker, title, right, left }: { kicker: string; title: string; right?: React.ReactNode; left?: React.ReactNode }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={[styles.header, { backgroundColor: highContrast ? '#000000' : palette.clinicalNavy }]}>
      {left ?? <Seal />}
      <View style={{ flexShrink: 1 }}>
        <AppText variant="caption" weight="semibold" color={palette.iceCyan}>{kicker}</AppText>
        <AppText variant="headline" weight="bold" color={palette.glacier} accessibilityRole="header">{title}</AppText>
      </View>
      {right ? <View style={styles.headerRight}>{right}</View> : null}
    </View>
  );
}

/** Small square +/- button (design 44px, raised to the 48px minimum). */
export function StepButton({ label, glyph, onPress, disabled }: { label: string; glyph: string; onPress: () => void; disabled?: boolean }) {
  const { palette } = useA11y();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled }}
      style={[styles.step, { borderColor: palette.silverMist, backgroundColor: palette.white, opacity: disabled ? 0.5 : 1 }]}>
      <AppText variant="title" weight="regular" color={palette.clinicalNavy}>{glyph}</AppText>
    </Pressable>
  );
}

/** Rounded pill status label with border (stock table / flags). Text carries the meaning. */
export function Pill({ label, fg, bg, bd, style }: { label: string; fg: string; bg: string; bd?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[{ alignSelf: 'flex-start', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: bd ? 1 : 0, borderColor: bd, backgroundColor: bg }, style]}>
      <AppText variant="caption" weight="bold" color={fg}>{label}</AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: space(4), paddingHorizontal: 28, paddingVertical: space(3), flexWrap: 'wrap' },
  headerRight: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: space(2) },
  step: { width: minTarget, height: minTarget, borderRadius: 12, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
