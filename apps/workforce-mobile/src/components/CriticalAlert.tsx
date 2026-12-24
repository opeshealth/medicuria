/** The one critical alert of the app. */
import React from 'react';
import { View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { radius, space } from '../theme';
import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { RowAction } from './RowAction';

export type CriticalAlertProps = {
  headline: string;
  detail?: string | null;
  /** One outlined red action on the right. */
  actionLabel?: string;
  actionIcon?: IconName;
  onAction?: () => void;
  actionDisabled?: boolean;
  children?: React.ReactNode;
};

/** The one critical alert: pale red banner, warning sign, bold red headline, divider, plain detail, one outlined red action. */
export function CriticalAlert({ headline, detail, actionLabel, actionIcon = 'arrowRight', onAction, actionDisabled, children }: CriticalAlertProps) {
  const { palette, highContrast } = useA11y();
  return (
    <View
      accessibilityRole="alert"
      style={{
        backgroundColor: palette.dangerBg,
        borderRadius: radius.md,
        borderWidth: highContrast ? 2 : 1,
        borderColor: highContrast ? palette.ink : palette.danger,
        padding: space(4),
        gap: space(2),
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <Icon name="alert" size={24} color={palette.danger} />
        <AppText variant="body" weight="bold" color={palette.danger} style={{ flex: 1 }}>{headline}</AppText>
        {actionLabel && onAction ? <RowAction label={actionLabel} icon={actionIcon} tone="danger" onPress={onAction} disabled={actionDisabled} /> : null}
      </View>
      {detail || children ? <View style={{ height: 1, backgroundColor: palette.danger, opacity: 0.3 }} /> : null}
      {detail ? <AppText variant="secondary" color={palette.nightNavy}>{detail}</AppText> : null}
      {children}
    </View>
  );
}
