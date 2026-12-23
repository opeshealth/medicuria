/**
 * Console kit for the cashier / gate / admin group (CashierTablet, CashierClaims, GatePhone, GateVisitors,
 * AdminTablet, AdminIncident designs). Local to this group: never imported by other groups.
 * Every colour comes from the seal palette; in high contrast everything collapses to black on white.
 */
import React, { useContext } from 'react';
import { AppState , ActivityIndicator, Image, Pressable, ScrollView, StyleProp, TextInput as KInput, View, ViewStyle } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import Svg, { Circle, Path } from 'react-native-svg';
import { AppText, Watermark } from '../components';
import { DarkTopBar } from '../components/Screen';
import { useA11y } from '../a11y/A11yProvider';
import { wireZone } from '../drawn/wire/util';
import { fonts, minTarget, radius, space, tintBorder } from '../theme';

export const KI = {
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  cash: 'M2 7h20v12H2zM12 13a2 2 0 1 0 0-.01M6 10v.01M18 16v.01',
  shield: 'M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z',
  check: 'M5 12l5 5L20 7',
  cross: 'M6 6l12 12M18 6L6 18',
  warn: 'M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0zM12 9v4M12 17h.01',
  qr: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h3v3h-3z',
  frame: 'M10 50V18a8 8 0 0 1 8-8h32M150 10h32a8 8 0 0 1 8 8v32M190 150v32a8 8 0 0 1-8 8h-32M50 190H18a8 8 0 0 1-8-8v-32',
  back: 'M15 6l-6 6 6 6',
  refresh: 'M21 12a9 9 0 1 1-3-6.7L21 8M21 3v5h-5',
};

export function KIcon({ d, size = 22, color, sw = 1.8, ban }: { d?: string; size?: number; color: string; sw?: number; ban?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round">
      {ban ? <><Circle cx={12} cy={12} r={10} /><Path d="M4.9 4.9l14.2 14.2" /></> : <Path d={d ?? ''} />}
    </Svg>
  );
}

/** Colours for a light (Glacier) or dark (Night Navy) console, high-contrast aware.
 *  In the daylight mood the dark consoles render on the light branch instead — the white mood
 *  simply reuses the existing Glacier styling; midnight keeps today's dark-blue look. */
export function useKit(dark: boolean) {
  const { palette: p, highContrast: hc, mood } = useA11y();
  const d = dark && mood !== 'daylight';
  if (hc) {
    return { dark: false, hc, p, bg: '#FFFFFF', panel: '#FFFFFF', panel2: '#FFFFFF', border: '#000000', text: '#000000', muted: '#000000', soft: '#000000', accent: '#000000', primary: '#000000', onPrimary: '#FFFFFF' };
  }
  return d
    ? { dark: d, hc, p, bg: p.nightNavy, panel: p.clinicalNavy, panel2: p.imperial, border: p.imperial, text: p.glacier, muted: p.softSteel, soft: p.silverMist, accent: p.iceCyan, primary: p.techBlue, onPrimary: p.white }
    : { dark: d, hc, p, bg: p.glacier, panel: p.white, panel2: p.glacier, border: p.silverMist, text: p.nightNavy, muted: p.slate, soft: p.slate, accent: p.techBlue, primary: p.techBlue, onPrimary: p.white };
}
export type Kit = ReturnType<typeof useKit>;

/** Full-bleed console screen with the seal watermark (designs: seal centred at ~55% height). */
export function KScreen({ dark, children, label, scroll = true, maxWidth = 1194, padded = true }: { dark: boolean; children: React.ReactNode; label: string; scroll?: boolean; maxWidth?: number; padded?: boolean }) {
  const k = useKit(dark);
  const darkBar = useContext(DarkTopBar);
  const inner: ViewStyle = { padding: padded ? space(5) : 0, gap: space(4), width: '100%', maxWidth, alignSelf: 'center' };
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: k.bg }} accessibilityLabel={label}>
      <StatusBar style={k.dark || darkBar ? 'light' : 'dark'} />
      <Watermark opacity={k.dark ? 0.05 : 0.06} size={k.dark ? 280 : 420} />
      {scroll ? (
        <ScrollView contentContainerStyle={[inner, { flexGrow: 1 }]} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      ) : (
        <View style={[inner, { flex: 1 }]}>{children}</View>
      )}
    </SafeAreaView>
  );
}

export function Seal({ size = 44 }: { size?: number }) {
  return <Image source={require('../../assets/medicuria-seal.png')} style={{ width: size, height: size }} resizeMode="contain" accessibilityIgnoresInvertColors accessible={false} />;
}

/** Eyebrow (13 semibold accent) over a page title. */
export function KHeading({ k, eyebrow, title, big }: { k: Kit; eyebrow?: string; title: string; big?: boolean }) {
  return (
    <View style={{ flexShrink: 1 }}>
      {eyebrow ? <AppText variant={big ? 'secondary' : 'caption'} weight="semibold" color={k.dark ? k.accent : k.hc ? k.text : k.p.techBlue}>{eyebrow}</AppText> : null}
      <AppText variant="title" accessibilityRole="header" color={k.text} style={big ? { fontSize: 28 } : undefined}>{title}</AppText>
    </View>
  );
}

type BtnKind = 'primary' | 'ghost' | 'light' | 'alarm' | 'dashed';
export function KButton({ k, label, onPress, kind = 'primary', icon, disabled, loading, a11yLabel, hint, style, height = 54 }: {
  k: Kit; label: string; onPress: () => void; kind?: BtnKind; icon?: string; disabled?: boolean; loading?: boolean; a11yLabel?: string; hint?: string; style?: StyleProp<ViewStyle>; height?: number;
}) {
  const bg = kind === 'primary' ? k.primary : kind === 'light' ? (k.hc ? '#FFFFFF' : k.p.glacier) : k.dark ? (kind === 'ghost' ? k.panel : 'transparent') : '#FFFFFF';
  const fg = kind === 'primary' ? k.onPrimary : kind === 'light' ? (k.hc ? '#000000' : k.p.clinicalNavy) : k.dark ? k.soft : k.hc ? '#000000' : k.p.clinicalNavy;
  const bd = kind === 'primary' ? 'transparent' : kind === 'alarm' ? (k.hc ? '#000000' : '#D92D20') : kind === 'dashed' ? (k.hc ? '#000000' : k.p.slate) : k.border;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11yLabel ?? label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [{
        minHeight: Math.max(minTarget, height), paddingHorizontal: space(5), borderRadius: radius.lg, backgroundColor: kind === 'dashed' ? 'transparent' : bg,
        borderWidth: kind === 'primary' ? (k.hc ? 2 : 0) : kind === 'alarm' ? 1.5 : 1, borderColor: k.hc ? '#000000' : bd, borderStyle: kind === 'dashed' ? 'dashed' : 'solid',
        flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2), opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      }, style]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <KIcon d={icon} size={20} color={fg} /> : null}
      <AppText variant="button" weight={kind === 'alarm' || kind === 'light' ? 'bold' : 'semibold'} color={fg} center>{label}</AppText>
    </Pressable>
  );
}

/** Rounded panel (white on light, Clinical Navy on dark). */
export function KPanel({ k, children, style, label, tone }: { k: Kit; children: React.ReactNode; style?: StyleProp<ViewStyle>; label?: string; tone?: 'navy' }) {
  const navy = tone === 'navy' && !k.hc;
  return (
    <View accessibilityLabel={label} style={[{ backgroundColor: navy ? k.p.clinicalNavy : k.panel, borderWidth: k.hc ? 2 : navy ? 0 : 1, borderColor: k.border, borderRadius: radius.hero, padding: space(5), gap: space(3) }, style]}>
      {children}
    </View>
  );
}

/** KPI tile: label, big value, optional trend word. */
export function KStat({ k, label, value, note, noteColor, style, size = 34 }: { k: Kit; label: string; value: string; note?: string; noteColor?: string; style?: StyleProp<ViewStyle>; size?: number }) {
  return (
    <View accessible accessibilityLabel={`${label}: ${value}${note ? `, ${note}` : ''}`}
      style={[{ flexGrow: 1, flexBasis: 150, backgroundColor: k.panel, borderWidth: k.hc ? 2 : 1, borderColor: k.border, borderRadius: radius.card, padding: space(4), gap: space(1) }, style]}>
      <AppText variant="caption" weight="regular" color={k.muted}>{label}</AppText>
      <AppText variant="display" color={k.dark ? k.text : k.hc ? k.text : k.p.clinicalNavy} style={{ fontSize: size, letterSpacing: -0.6 }}>{value}</AppText>
      {note ? <AppText variant="caption" color={noteColor ?? k.muted}>{note}</AppText> : null}
    </View>
  );
}

/** Horizontal bar; the number is always printed next to it (not colour alone). */
export function KBar({ k, pct, color, height = 10 }: { k: Kit; pct: number; color: string; height?: number }) {
  const w = Math.max(0, Math.min(100, Math.round(pct)));
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ height, borderRadius: height / 2, backgroundColor: k.hc ? '#FFFFFF' : k.dark ? k.p.imperial : k.p.silverMist, borderWidth: k.hc ? 1 : 0, borderColor: '#000000' }}>
      <View style={{ height: k.hc ? height - 2 : height, width: `${w}%`, borderRadius: height / 2, backgroundColor: k.hc ? '#000000' : color }} />
    </View>
  );
}

export type Tone = 'danger' | 'warning' | 'success' | 'primary' | 'neutral';
export function toneColors(k: Kit, tone: Tone) {
  if (k.hc) return { bg: '#FFFFFF', fg: '#000000', bd: '#000000' };
  const p = k.p;
  switch (tone) {
    case 'danger': return { bg: p.dangerBg, fg: p.danger, bd: tintBorder.danger };
    case 'warning': return { bg: p.warningBg, fg: p.warning, bd: tintBorder.warning };
    case 'success': return { bg: p.successBg, fg: p.success, bd: tintBorder.success };
    case 'primary': return { bg: p.primaryBg, fg: p.techBlue, bd: tintBorder.primary };
    default: return { bg: p.glacier, fg: p.slate, bd: p.silverMist };
  }
}
/** Status word in a tinted pill (word + colour). */
export function KPill({ k, tone, label, width }: { k: Kit; tone: Tone; label: string; width?: number }) {
  const c = toneColors(k, tone);
  return (
    <View style={{ alignSelf: 'flex-start', minWidth: width, paddingHorizontal: space(2.5), paddingVertical: space(1), borderRadius: radius.sm, borderWidth: 1, borderColor: c.bd, backgroundColor: c.bg, alignItems: 'center' }}>
      <AppText variant="caption" weight="bold" color={c.fg}>{label}</AppText>
    </View>
  );
}

/** Live-region banner for results / errors. */
export function KMessage({ k, text, error }: { k: Kit; text: string; error?: boolean }) {
  const c = toneColors(k, error ? 'danger' : 'success');
  return (
    <View accessibilityLiveRegion="polite" accessibilityRole={error ? 'alert' : undefined} style={{ padding: space(3), borderRadius: radius.md, borderWidth: 2, borderColor: c.fg, backgroundColor: c.bg }}>
      <AppText weight="semibold" color={c.fg}>{text}</AppText>
    </View>
  );
}

/** Two-option segmented control (tabs). */
export function KTabs<T extends string>({ k, tabs, value, onChange }: { k: Kit; tabs: { key: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', padding: 4, borderRadius: radius.md, backgroundColor: k.hc ? '#FFFFFF' : k.dark ? k.p.clinicalNavy : k.p.white, borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
      {tabs.map((t) => {
        const sel = t.key === value;
        return (
          <Pressable key={t.key} accessibilityRole="tab" accessibilityLabel={t.label} accessibilityState={{ selected: sel }} onPress={() => onChange(t.key)}
            style={{ flex: 1, minHeight: minTarget, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(3), backgroundColor: sel ? (k.hc ? '#000000' : k.dark ? k.p.imperial : k.p.primaryBg) : 'transparent' }}>
            <AppText variant="secondary" weight={sel ? 'bold' : 'semibold'} color={sel ? (k.hc ? '#FFFFFF' : k.dark ? k.p.glacier : k.p.techBlue) : k.muted}>{t.label}</AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Initials avatar (decorative). */
export function KAvatar({ k, name, size = 40 }: { k: Kit; name: string; size?: number }) {
  const ini = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('') || '?';
  return (
    <View accessible={false} importantForAccessibility="no" style={{ width: size, height: size, borderRadius: 12, backgroundColor: k.hc ? '#000000' : k.p.techBlue, alignItems: 'center', justifyContent: 'center' }}>
      <AppText variant="caption" weight="bold" color={k.hc ? '#FFFFFF' : k.p.glacier}>{ini}</AppText>
    </View>
  );
}

/** The amount without its currency (design shows "6 500" in lists). */
export { figure as amount } from '../money/units';
/** Time of day on the hospital's clock, whatever the phone's own clock zone. */
export const hhmm = (iso?: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: wireZone() }) : '');
/** Elapsed h:mm since an ISO time. */
export function elapsed(iso?: string | null, now = Date.now()) {
  if (!iso) return '';
  const m = Math.max(0, Math.floor((now - new Date(iso).getTime()) / 60000));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
}

/** Labelled input that works on light and dark consoles (text scales with the user's size). */
export function KField({ k, label, ...rest }: import('react-native').TextInputProps & { k: Kit; label: string }) {
  const { textScale } = useA11y();
  return (
    <View style={{ gap: space(1), flexGrow: 1, flexBasis: 180 }}>
      <AppText variant="secondary" weight="semibold" color={k.dark ? k.soft : k.muted}>{label}</AppText>
      <KInput accessibilityLabel={label} placeholderTextColor={k.p.steelGrey} {...rest}
        style={{ minHeight: minTarget, borderRadius: 12, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : k.dark ? k.p.slate : k.p.silverMist,
          backgroundColor: k.hc ? '#FFFFFF' : k.dark ? k.p.clinicalNavy : k.p.white, color: k.hc ? '#000000' : k.dark ? k.p.glacier : k.p.nightNavy,
          paddingHorizontal: space(3), fontSize: 16 * textScale, fontFamily: fonts.regular }} />
    </View>
  );
}

/** Run a loader after mount (and every `ms` when given); deferred so no state is set synchronously in the effect. */
export function usePoll(fn: () => void, ms?: number) {
  React.useEffect(() => {
    let iv: ReturnType<typeof setInterval> | undefined;
    const start = () => { if (ms && iv === undefined) { iv = setInterval(fn, ms); } };
    const stop = () => { if (iv !== undefined) { clearInterval(iv); iv = undefined; } };
    const first = setTimeout(fn, 0);
    start();
    // Stop the timer while the app is backgrounded; refresh on return (staff tablets sleep a lot).
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') { fn(); start(); } else { stop(); } });
    return () => { clearTimeout(first); stop(); sub.remove(); };
  }, [fn, ms]);
}
