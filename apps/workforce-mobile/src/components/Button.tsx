/** The one button. It keeps the smallest touch size and tells a screen reader when it is busy or off. */
import React from 'react';
import { AccessibilityRole, AccessibilityState, ActivityIndicator, Pressable, StyleProp, View, ViewStyle } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, radius, space } from '../theme';
import { AppText } from './AppText';

export type ButtonProps = {
  label: string;
  onPress?: () => void;
  /** 'ghost' = navy console secondary (staff dark screens, patient ticket). */
  variant?: 'primary' | 'secondary' | 'danger' | 'inverse' | 'ghost';
  /** 'large' = 56px call to action (the designs' bottom CTA). */
  size?: 'normal' | 'large';
  disabled?: boolean;
  loading?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  accessibilityRole?: AccessibilityRole;
  accessibilityState?: AccessibilityState;
  icon?: React.ReactNode;
  /** Put the icon after the label (e.g. an arrow). */
  iconRight?: boolean;
  style?: StyleProp<ViewStyle>;
  /** A sentence the person must read before pressing: it stands above the button, never on it. */
  note?: string | null;
};

export function Button({
  label, onPress, variant = 'primary', size = 'normal', disabled, loading, accessibilityLabel, accessibilityHint,
  accessibilityRole, accessibilityState, icon, iconRight, style, note,
}: ButtonProps) {
  const { palette, highContrast, haptic, textScale } = useA11y();
  const inactive = disabled || loading;
  const scheme = {
    primary: { bg: palette.techBlue, fg: palette.white, border: palette.techBlue },
    secondary: { bg: palette.white, fg: palette.clinicalNavy, border: palette.silverMist },
    danger: { bg: palette.danger, fg: palette.white, border: palette.danger },
    inverse: { bg: palette.white, fg: palette.clinicalNavy, border: palette.white },
    ghost: { bg: highContrast ? palette.white : palette.clinicalNavy, fg: highContrast ? '#000000' : palette.glacier, border: palette.imperial },
  }[variant];
  const large = size === 'large';
  const button = (
    <Pressable
      accessibilityRole={accessibilityRole ?? 'button'}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!inactive, busy: !!loading, ...accessibilityState }}
      disabled={inactive}
      onPress={() => {
        haptic('tap');
        onPress?.();
      }}
      hitSlop={4}
      style={({ pressed }) => [
        {
          minHeight: large ? 56 : 52,
          minWidth: minTarget,
          paddingHorizontal: space(5),
          paddingVertical: space(3),
          borderRadius: radius.lg,
          borderWidth: highContrast ? 2 : 1,
          borderColor: highContrast ? '#000000' : scheme.border,
          backgroundColor: scheme.bg,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: inactive ? 0.5 : pressed ? 0.85 : 1,
        },
        style,
      ]}
    >
      <View style={{ flexDirection: iconRight ? 'row-reverse' : 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap', justifyContent: 'center' }}>
        {loading ? <ActivityIndicator color={scheme.fg} /> : icon}
        <AppText variant="button" color={scheme.fg} center style={large ? { fontSize: 17 * textScale } : undefined}>
          {label}
        </AppText>
      </View>
    </Pressable>
  );
  return note ? <View style={{ gap: space(2) }}><AppText accessibilityRole="alert">{note}</AppText>{button}</View> : button;
}
