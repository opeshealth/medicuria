/**
 * Doctor console kit (DoctorTablet / DoctorPhone / DoctorPhoneConsult / DoctorChart / WardBoard designs).
 * Local to the doctor group: icons, dark-console colours, acuity chip, anatomy figure, vitals tiles.
 */
import React from 'react';
import { Image, Platform, Pressable, StyleProp, StyleSheet, TextStyle, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '../components';
import type { AppTextProps } from '../components/AppText';
import { useA11y } from '../a11y/A11yProvider';
import { fonts, minTarget, space } from '../theme';
import type { Acuity } from '../staff/types';
import type { ConsultPatient } from './api';
import type { G8Strings } from '../i18n/g8';

export const ICON = {
  queue: 'M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01',
  patients: 'M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  lab: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10',
  bed: 'M2 4v16M2 8h18a2 2 0 0 1 2 2v10M2 17h20M6 8v9',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  temp: 'M14 4v10.54a4 4 0 1 1-4 0V4a2 2 0 0 1 4 0z',
  heart: 'M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 12 5a5.5 5.5 0 0 0-10 3.5c0 2.3 1.5 4 3 5.5l7 7z',
  pulse: 'M22 12h-4l-3 9L9 3l-3 9H2',
  drop: 'M12 2.7l5.7 5.7a8 8 0 1 1-11.3 0z',
  wind: 'M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.5 8a2.5 2.5 0 1 1 2 4H2',
  weight: 'M6 3h12l3 18H3zM12 7v4',
  pill: 'M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7zM8.5 8.5l7 7',
  chevronRight: 'M9 6l6 6-6 6',
  chevronLeft: 'M15 6l-6 6 6 6',
  steth: 'M6 3v6a4 4 0 0 0 8 0V3M10 13v2a5 5 0 0 0 10 0v-3M20 10a2 2 0 1 0 0-.01',
  note: 'M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9zM14 3v6h6M8 13h8M8 17h5',
} as const;

export function Icon({ d, size = 24, color, strokeWidth = 1.8 }: { d: string; size?: number; color: string; strokeWidth?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" accessibilityElementsHidden importantForAccessibility="no">
      <Path d={d} />
    </Svg>
  );
}

export const MONO = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

/** Text at a design pixel size that still follows the app text-size preference. */
export function T({ size, mono, style, ...rest }: AppTextProps & { size: number; mono?: boolean }) {
  const { textScale } = useA11y();
  const s = size * textScale;
  const extra: TextStyle = { fontSize: s, lineHeight: Math.round(s * 1.35), ...(mono ? { fontFamily: MONO } : null) };
  return <AppText {...rest} style={[extra, style as TextStyle]} />;
}

/** Dark-console colours (Night / Clinical Navy). High contrast: white on black.
 *  Daylight mood renders the same tokens on white (Glacier branch) — dark blue stays the default. */
export function useConsole() {
  const { palette, highContrast, mood } = useA11y();
  if (highContrast) {
    return {
      bg: '#000000', panel: '#000000', raised: '#000000', border: '#FFFFFF', text: '#FFFFFF',
      sub: '#FFFFFF', muted: '#FFFFFF', accent: '#FFFFFF', selBorder: '#FFFFFF', primary: '#FFFFFF', onPrimary: '#000000', highContrast,
    };
  }
  return mood === 'daylight'
    ? {
        bg: '#F3F7F9', panel: '#FFFFFF', raised: '#FFFFFF', border: palette.silverMist, text: palette.nightNavy,
        sub: palette.slate, muted: palette.steelGrey, accent: palette.techBlue, selBorder: palette.techBlue, primary: palette.techBlue, onPrimary: '#FFFFFF', highContrast,
      }
    : {
        bg: palette.nightNavy, panel: palette.clinicalNavy, raised: palette.imperial, border: palette.imperial, text: palette.glacier,
        sub: palette.softSteel, muted: palette.silverMist, accent: palette.silverMist, selBorder: palette.silverMist, primary: palette.techBlue, onPrimary: '#FFFFFF', highContrast,
      };
}

/** Status words that must read on both moods: light tints on navy, deep hues on white; white in high contrast. */
export function useStatusText() {
  const { mood, highContrast } = useA11y();
  const day = highContrast ? false : mood === 'daylight';
  if (highContrast) return { danger: '#FFFFFF', warning: '#FFFFFF', success: '#FFFFFF', info: '#FFFFFF', media: '#FFFFFF', onChip: '#000000', chipBg: '#FFFFFF' };
  return day
    ? { danger: '#B42318', warning: '#B54708', success: '#067647', info: '#175CD3', media: '#667085', onChip: '#101828', chipBg: '#FFFFFF' }
    : { danger: '#FECDCA', warning: '#FEC84B', success: '#A6F4C5', info: '#12A594', media: '#64748B', onChip: '#051F33', chipBg: '#F3F7F9' };
}

/** Status-badge colours for an acuity (always paired with the word). */
export function useAcuityTone() {
  const { palette } = useA11y();
  return (a: Acuity | null) => {
    switch (a) {
      case 'red': return { bg: palette.dangerBg, fg: palette.danger };
      case 'orange':
      case 'yellow': return { bg: palette.warningBg, fg: palette.warning };
      case 'green': return { bg: palette.successBg, fg: palette.success };
      default: return { bg: palette.primaryBg, fg: palette.techBlue };
    }
  };
}

export function AcuityChip({ acuity, word, suffix, size = 13, minWidth }: { acuity: Acuity | null; word: string; suffix?: string; size?: number; minWidth?: number }) {
  const tone = useAcuityTone()(acuity);
  const { highContrast } = useA11y();
  return (
    <View accessible accessibilityLabel={`${word}${suffix ? ` ${suffix}` : ''}`}
      style={[styles.chip, { backgroundColor: tone.bg, minWidth, borderWidth: highContrast ? 2 : 0, borderColor: '#000000' }]}>
      <T size={size} weight="bold" color={tone.fg}>{word}{suffix ? ` ${suffix}` : ''}</T>
    </View>
  );
}

export const initials = (name?: string | null) =>
  (name ?? '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';

export function Avatar({ name, bg }: { name?: string | null; bg: string }) {
  const { highContrast } = useA11y();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.avatar, { backgroundColor: highContrast ? '#000000' : bg }]}>
      <T size={20} weight="bold" color="#F3F7F9">{initials(name)}</T>
    </View>
  );
}

/** 48px square icon button (back arrow etc.). */
export function IconButton({ d, label, onPress, bg, fg, border }: { d: string; label: string; onPress: () => void; bg: string; fg: string; border?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} hitSlop={4}
      style={[styles.iconBtn, { backgroundColor: bg, borderColor: border ?? bg }]}>
      <Icon d={d} size={26} color={fg} strokeWidth={2} />
    </Pressable>
  );
}

/** Design button: icon + label, 52 tall, rounded 14. */
export function ActionButton({ label, d, onPress, kind = 'light', disabled, pressed, a11yLabel, style }: {
  label: string; d?: string; onPress: () => void; kind?: 'light' | 'dark' | 'primary'; disabled?: boolean; pressed?: boolean; a11yLabel?: string; style?: StyleProp<ViewStyle>;
}) {
  const { palette, highContrast } = useA11y();
  const c = useConsole();
  const s = {
    light: { bg: palette.white, fg: palette.clinicalNavy, border: highContrast ? '#000000' : palette.silverMist, icon: palette.clinicalNavy },
    dark: { bg: c.panel, fg: c.text, border: c.border, icon: c.text },
    primary: { bg: palette.techBlue, fg: '#FFFFFF', border: palette.techBlue, icon: '#FFFFFF' },
  }[kind];
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11yLabel ?? label}
      accessibilityState={{ disabled: !!disabled, ...(pressed !== undefined ? { expanded: pressed } : {}) }}
      style={[styles.action, { backgroundColor: s.bg, borderColor: pressed ? (highContrast ? '#000000' : palette.techBlue) : s.border, borderWidth: pressed ? 2 : 1, opacity: disabled ? 0.5 : 1 }, style]}>
      {d ? <Icon d={d} size={20} color={s.icon} /> : null}
      <T size={15} weight="semibold" color={s.fg}>{label}</T>
    </Pressable>
  );
}

/** Staff bottom tab bar (DoctorPhone design) — same home buttons for every console role. */
export type Tab = { label: string; icon: string; on?: boolean; go: () => void };

export function StaffTabBar({ items, label }: { items: Tab[]; label: string }) {
  const c = useConsole();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.tabBar, { backgroundColor: c.panel, borderTopColor: c.border }]}>
      {items.map((x) => (
        <Pressable key={x.label} onPress={x.go} accessibilityRole="tab" accessibilityLabel={x.label}
          accessibilityState={{ selected: !!x.on }} style={styles.tab}>
          <Icon d={x.icon} size={24} color={x.on ? c.text : c.sub} />
          <T size={13} weight="semibold" color={x.on ? c.text : c.sub}>{x.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

/** Tablet side rail: seal + icon buttons (DoctorTablet / NurseTablet rail). */
export function ConsoleRail({ items, label }: { items: Tab[]; label: string }) {
  const c = useConsole();
  const { highContrast } = useA11y();
  return (
    <View accessibilityRole="menu" accessibilityLabel={label} style={[styles.rail, { backgroundColor: c.bg }]}>
      <Image source={require('../../assets/medicuria-seal.png')} style={{ width: 48, height: 48, marginBottom: 18 }} resizeMode="contain"
        accessibilityIgnoresInvertColors accessible={false} />
      {items.map((r) => (
        <Pressable key={r.label} onPress={r.go} accessibilityRole="button" accessibilityLabel={r.label}
          accessibilityState={{ selected: !!r.on }}
          style={[styles.railBtn, { backgroundColor: r.on ? c.primary : 'transparent', borderWidth: r.on && highContrast ? 2 : 0, borderColor: '#FFFFFF' }]}>
          <Icon d={r.icon} size={28} color={r.on || highContrast ? c.onPrimary : c.sub} />
          <T size={12} weight="semibold" numberOfLines={1} color={r.on || highContrast ? c.onPrimary : c.sub}>{r.label}</T>
        </Pressable>
      ))}
    </View>
  );
}

// ---------- anatomy figure ----------

const FIGURES = {
  man: require('../../assets/anatomy/adult.webp'),
  woman: require('../../assets/anatomy/woman.webp'),
  girl: require('../../assets/anatomy/girl.webp'),
  boy: require('../../assets/anatomy/boy.webp'),
};
export type FigureKind = keyof typeof FIGURES;

/** Figure by sex and age: under 18 = child artwork. */
export function figureFor(p?: { gender?: string | null; age?: number | null } | null): FigureKind {
  const female = (p?.gender ?? '').toLowerCase().startsWith('f');
  const child = typeof p?.age === 'number' && p.age < 18;
  if (child) return female ? 'girl' : 'boy';
  return female ? 'woman' : 'man';
}

/** Anatomy figure as a flat monochrome silhouette (no glow, no pulse dot). */
export function AnatomyFigure({ patient, width, height }: { patient?: ConsultPatient | null; bpm?: number; width: number | `${number}%`; height: number | `${number}%` }) {
  const { highContrast, palette } = useA11y();
  const kind = figureFor(patient);
  return (
    <View pointerEvents="none" style={{ width, height }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Image source={FIGURES[kind]} style={{ width: '100%', height: '100%', tintColor: highContrast ? '#FFFFFF' : palette.slate }} resizeMode="contain" />
    </View>
  );
}

export function figureWord(kind: FigureKind, t: G8Strings) {
  return { man: t.dr.figMan, woman: t.dr.figWoman, boy: t.dr.figBoy, girl: t.dr.figGirl }[kind];
}

// ---------- vitals ----------

const num = (v: Record<string, unknown> | null | undefined, ...keys: string[]) => {
  for (const k of keys) if (v && v[k] != null && v[k] !== '') return String(v[k]);
  return null;
};
export const vitalNum = num;

export type VitalTile = { key: string; short: string; long: string; value: string; unit: string; icon: string; high: boolean };

/** Only vitals that were actually recorded. `high` = outside the usual adult range (shown in words too). */
export function vitalTiles(v: Record<string, unknown> | null | undefined, t: G8Strings): VitalTile[] {
  const sys = num(v, 'bp_sys', 'bp_systolic', 'systolic');
  const dia = num(v, 'bp_dia', 'bp_diastolic', 'diastolic');
  const temp = num(v, 'temp', 'temperature');
  const hr = num(v, 'pulse', 'heart_rate', 'hr');
  const spo2 = num(v, 'spo2', 'oxygen_saturation');
  const rr = num(v, 'rr', 'resp_rate', 'respiratory_rate');
  const wt = num(v, 'weight', 'weight_kg');
  const list: (VitalTile | null)[] = [
    temp ? { key: 'temp', short: t.dr.temp, long: t.temperature, value: temp, unit: '°C', icon: ICON.temp, high: Number(temp) >= 37.5 } : null,
    hr ? { key: 'hr', short: t.dr.heart, long: t.pulse, value: hr, unit: 'bpm', icon: ICON.heart, high: Number(hr) > 100 } : null,
    sys ? { key: 'bp', short: t.dr.bp, long: t.bp, value: `${sys}/${dia ?? '–'}`, unit: 'mmHg', icon: ICON.pulse, high: Number(sys) >= 140 } : null,
    spo2 ? { key: 'spo2', short: t.dr.spo2, long: t.spo2, value: spo2, unit: '%', icon: ICON.drop, high: Number(spo2) < 94 } : null,
    rr ? { key: 'rr', short: t.dr.resp, long: t.rr, value: rr, unit: '/min', icon: ICON.wind, high: Number(rr) > 20 } : null,
    wt ? { key: 'wt', short: t.dr.weight, long: t.weight, value: wt, unit: 'kg', icon: ICON.weight, high: false } : null,
  ];
  return list.filter((x): x is VitalTile => x !== null);
}

export const tewsOf = (v: Record<string, unknown> | null | undefined) => num(v, 'tews', 'tews_score');

/** "F · 29 y" from what the API gives. */
export function sexAge(p: ConsultPatient | null | undefined, t: G8Strings) {
  const g = (p?.gender ?? '').toLowerCase();
  const sex = g.startsWith('f') ? t.dr.f : g.startsWith('m') ? t.dr.m : null;
  return [sex, typeof p?.age === 'number' ? `${p.age} ${t.dr.y}` : null].filter(Boolean).join(' · ');
}

const styles = StyleSheet.create({
  chip: { height: 28, paddingHorizontal: space(2), borderRadius: 8, alignItems: 'center', justifyContent: 'center', alignSelf: 'flex-start' },
  avatar: { width: 56, height: 56, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: minTarget, height: minTarget, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  action: { minHeight: 52, paddingHorizontal: 18, borderRadius: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2) },
  tabBar: { flexDirection: 'row', borderTopWidth: 1, paddingTop: 8, paddingBottom: 12 },
  tab: { flex: 1, minHeight: 56, alignItems: 'center', justifyContent: 'center', gap: 4 },
  rail: { width: 84, alignItems: 'center', paddingVertical: 24, gap: 10 },
  railBtn: { width: 64, minHeight: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 4 },
});

export const fontsBold = fonts.bold;
