/** A small second choice on the sign-in and lock pages. */
import React from 'react';
import { Pressable } from 'react-native';
import { AppText, Icon } from '../components';
import type { IconName } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';

/** A small second way on the sign-in and lock pages: words with an icon, no box. */
export function TextLink({ icon, label, hint, disabled, onPress }: { icon: IconName; label: string; hint?: string; disabled?: boolean; onPress: () => void }) {
  const { palette, haptic } = useA11y();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={hint ?? label} accessibilityState={{ disabled: !!disabled }} disabled={disabled} onPress={() => { haptic('tap'); onPress(); }}
      style={({ pressed }) => ({ minHeight: minTarget, flexShrink: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingHorizontal: space(2), opacity: disabled ? 0.5 : pressed ? 0.7 : 1 })}>
      <Icon name={icon} size={18} color={palette.clinicalNavy} />
      <AppText variant="secondary" weight="semibold" color={palette.clinicalNavy} style={{ flexShrink: 1 }}>{label}</AppText>
    </Pressable>
  );
}
