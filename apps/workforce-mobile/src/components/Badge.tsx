/** A small status label. It always carries a word, never colour alone. */
import React from 'react';
import { View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { radius, space } from '../theme';
import { AppText } from './AppText';

export type BadgeTone = 'primary' | 'danger' | 'warning' | 'success' | 'neutral';

/** Status badge. Always carries text so meaning never relies on colour alone. */
export function Badge({
  tone = 'neutral', label, accessibilityLabel, square,
}: {
  tone?: BadgeTone;
  label: string;
  accessibilityLabel?: string;
  /** 8px-radius tag (e.g. urgency GREEN) instead of a pill. */
  square?: boolean;
}) {
  const { palette, highContrast } = useA11y();
  const map = {
    primary: { bg: palette.primaryBg, fg: palette.techBlue },
    danger: { bg: palette.dangerBg, fg: palette.danger },
    warning: { bg: palette.warningBg, fg: palette.warning },
    success: { bg: palette.successBg, fg: palette.success },
    neutral: { bg: palette.glacier, fg: palette.slate },
  }[tone];
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel ?? label}
      style={{
        alignSelf: 'flex-start',
        backgroundColor: map.bg,
        borderRadius: square ? radius.sm : radius.pill,
        borderWidth: highContrast ? 2 : 0,
        borderColor: '#000000',
        paddingHorizontal: square ? space(2) : 10,
        paddingVertical: space(1),
      }}
    >
      <AppText variant="caption" weight="bold" color={map.fg}>
        {label}
      </AppText>
    </View>
  );
}
