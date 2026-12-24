/** A button on a list line, with its icon and its word. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, radius, space } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';

export type RowActionProps = {
  label: string;
  icon: IconName;
  onPress?: () => void;
  /** 'primary' = filled blue, 'secondary' = outlined, 'danger' = outlined red. */
  tone?: 'primary' | 'secondary' | 'danger';
  disabled?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/** Worded row action with its icon (owner rule: row actions show their words). 48px touch target, flat. */
export function RowAction({ label, icon, onPress, tone = 'secondary', disabled, accessibilityLabel, accessibilityHint }: RowActionProps) {
  const { palette, highContrast, haptic } = useA11y();
  const scheme = {
    primary: { bg: palette.techBlue, fg: palette.white, border: palette.techBlue },
    secondary: { bg: palette.white, fg: palette.techBlue, border: palette.silverMist },
    danger: { bg: palette.white, fg: palette.danger, border: palette.danger },
  }[tone];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={4}
      onPress={() => { haptic('tap'); onPress?.(); }}
      style={({ pressed }) => ({
        minHeight: minTarget,
        minWidth: minTarget,
        paddingHorizontal: space(3),
        borderRadius: radius.sm,
        borderWidth: highContrast ? 2 : 1,
        borderColor: highContrast ? palette.ink : scheme.border,
        backgroundColor: scheme.bg,
        justifyContent: 'center',
        opacity: disabled ? 0.5 : pressed ? 0.85 : 1,
      })}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
        <Icon name={icon} size={18} color={scheme.fg} />
        <AppText variant="secondary" weight="semibold" color={scheme.fg}>{label}</AppText>
      </View>
    </Pressable>
  );
}
