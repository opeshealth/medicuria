import React from 'react';
import { Platform, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';

/** Design-matched building blocks shared by the patient-care screens (check-in, records, pay, book). */

export const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' });

export const ICON = {
  back: 'M15 6l-6 6 6 6',
  flask: 'M9 3h6M10 3v6L4.5 19a1.5 1.5 0 0 0 1.3 2h12.4a1.5 1.5 0 0 0 1.3-2L14 9V3M7 15h10',
  pill: 'M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7zM8.5 8.5l7 7',
  phone: 'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM11 18h2',
  cash: 'M2 7h20v12H2zM2 11h20M6 15h4',
  lock: 'M7 11V7a5 5 0 0 1 10 0v4M5 11h14v10H5z',
  bell: 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.94 1.94 0 0 0 3.4 0',
  check: 'M5 12l5 5L20 7',
  calendar: 'M4 5h16v16H4zM4 10h16M9 3v4M15 3v4',
  chevronDown: 'M6 9l6 6 6-6',
};

export function Icon({ d, size = 24, color, width = 1.8 }: { d: string; size?: number; color: string; width?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Path d={d} stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** 44px slot holding a plain monochrome stroke icon (no tinted tile, no glow). */
export function IconTile({ d, size = 44 }: { d: string; size?: number }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Icon d={d} size={size >= 44 ? 26 : 24} color={highContrast ? '#000' : palette.slate} />
    </View>
  );
}

/** White 20px-radius card with a Silver Mist hairline, as in the designs. */
export function DCard({ children, style, radius = 20, padded = true }: { children: React.ReactNode; style?: StyleProp<ViewStyle>; radius?: number; padded?: boolean }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={[{ backgroundColor: palette.white, borderRadius: radius, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist, padding: padded ? space(4) : 0, gap: space(3), overflow: 'hidden' }, style]}>
      {children}
    </View>
  );
}

/** Top bar: 48px back button, centred title (or step text), spacer. */
export function TopBar({ title, backLabel, onBack }: { title: string; backLabel: string; onBack: () => void }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={backLabel}
        onPress={onBack}
        hitSlop={4}
        style={{ width: minTarget, height: minTarget, borderRadius: 14, backgroundColor: palette.white, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist, alignItems: 'center', justifyContent: 'center' }}
      >
        <Icon d={ICON.back} size={26} width={2} color={highContrast ? '#000' : palette.clinicalNavy} />
      </Pressable>
      <AppText weight="semibold" accessibilityRole="header" center style={{ flex: 1 }}>{title}</AppText>
      <View style={{ width: minTarget }} />
    </View>
  );
}

/** Segmented step progress bars. */
export function StepBars({ index, count }: { index: number; count: number }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ flexDirection: 'row', gap: 6 }} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i < index ? (highContrast ? '#000' : palette.techBlue) : palette.silverMist }} />
      ))}
    </View>
  );
}

/** Uppercase section label (14 bold, tracked). */
export function Eyebrow({ children, color }: { children: string; color?: string }) {
  const { palette } = useA11y();
  return (
    <AppText variant="secondary" weight="bold" accessibilityRole="header" color={color ?? palette.slate} style={{ letterSpacing: 0.84, textTransform: 'uppercase' }}>
      {children}
    </AppText>
  );
}

/** Design pill: filled Tech Blue when on, with a tick so state is never shown by colour alone. */
export function Pill({ label, selected, onPress, role = 'checkbox', disabled }: { label: string; selected: boolean; onPress: () => void; role?: 'checkbox' | 'radio' | 'button'; disabled?: boolean }) {
  const { palette, highContrast, haptic } = useA11y();
  const on = selected;
  const bg = on ? (highContrast ? '#000' : palette.techBlue) : palette.white;
  const fg = on ? '#FFF' : highContrast ? '#000' : palette.clinicalNavy;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'checkbox' ? { checked: on, disabled: !!disabled } : { selected: on, disabled: !!disabled }}
      disabled={disabled}
      onPress={() => { haptic('tap'); onPress(); }}
      style={{ minHeight: minTarget, paddingHorizontal: space(4), borderRadius: 22, borderWidth: 1.5, borderColor: on ? bg : highContrast ? '#000' : palette.silverMist, backgroundColor: bg, flexDirection: 'row', alignItems: 'center', gap: space(1) }}
    >
      {on && <Icon d={ICON.check} size={16} width={2.4} color={fg} />}
      <AppText weight="semibold" color={fg}>{label}</AppText>
    </Pressable>
  );
}

/** Full-width 56px primary action used at the foot of each design. */
export function PrimaryAction({ label, onPress, disabled, loading, icon, danger }: { label: string; onPress: () => void; disabled?: boolean; loading?: boolean; icon?: string; danger?: boolean }) {
  const { palette, highContrast } = useA11y();
  const off = disabled || loading;
  const bg = highContrast ? '#000' : danger ? palette.danger : palette.techBlue;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      disabled={off}
      onPress={onPress}
      style={{ minHeight: 56, borderRadius: 16, backgroundColor: bg, opacity: off ? 0.5 : 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, paddingHorizontal: space(4) }}
    >
      {icon ? <Icon d={icon} size={20} width={2} color="#FFF" /> : null}
      <AppText weight="semibold" color="#FFF" center>{loading ? '…' : label}</AppText>
    </Pressable>
  );
}

/** Radio dot used on choice rows. */
export function RadioDot({ on }: { on: boolean }) {
  const { palette, highContrast } = useA11y();
  const c = highContrast ? '#000' : on ? palette.techBlue : palette.silverMist;
  return (
    <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: c, alignItems: 'center', justifyContent: 'center' }}>
      {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c }} /> : null}
    </View>
  );
}

/** Square checkbox (danger or primary accent), state shown by a tick. */
export function CheckBox({ on, danger }: { on: boolean; danger?: boolean }) {
  const { palette, highContrast } = useA11y();
  const c = highContrast ? '#000' : danger ? palette.danger : palette.techBlue;
  return (
    <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: on ? c : highContrast ? '#000' : palette.steelGrey, backgroundColor: on ? c : '#FFF', alignItems: 'center', justifyContent: 'center' }}>
      {on ? <Icon d={ICON.check} size={16} width={2.6} color="#FFF" /> : null}
    </View>
  );
}
