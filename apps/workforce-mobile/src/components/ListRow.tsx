/** One line of a list: title, details, values and its buttons. */
import React from 'react';
import { Pressable, View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, radius, space } from '../theme';
import { AppText } from './AppText';

export type ListRowValue = { label: string; value: string; tone?: 'normal' | 'danger' | 'warning' | 'success' };

export type ListRowProps = {
  /** Main line (patient name, item name). */
  title: string;
  /** Optional line under the title (MRN, age/sex, ward). */
  subtitle?: string | null;
  /** Leading slot: a badge or icon. */
  leading?: React.ReactNode;
  /** Labelled values shown as "Label  value" columns. */
  values?: ListRowValue[];
  /** Extra content under the values (badges, notes). */
  children?: React.ReactNode;
  /** Trailing worded actions (RowAction). */
  actions?: React.ReactNode;
  /** Whole-row tap (opens the item). */
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
};

/** One strip per item: the shared list design for every patient and work list. Flat, no pressed border change. */
export function ListRow({ title, subtitle, leading, values, children, actions, onPress, accessibilityLabel, accessibilityHint }: ListRowProps) {
  const { palette, highContrast } = useA11y();
  const toneColor = (t?: ListRowValue['tone']) =>
    t === 'danger' ? palette.danger : t === 'warning' ? palette.warning : t === 'success' ? palette.success : palette.nightNavy;
  const body = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        {leading}
        <View style={{ flex: 1, gap: 2 }}>
          <AppText weight="semibold">{title}</AppText>
          {subtitle ? <AppText variant="secondary">{subtitle}</AppText> : null}
        </View>
      </View>
      {values && values.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: space(5), rowGap: space(1) }}>
          {values.map((v) => (
            <View key={v.label} style={{ gap: 0 }}>
              <AppText variant="caption">{v.label}</AppText>
              <AppText variant="secondary" weight="medium" color={toneColor(v.tone)} style={{ fontVariant: ['tabular-nums'] }}>{v.value}</AppText>
            </View>
          ))}
        </View>
      ) : null}
      {children}
      {actions ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), justifyContent: 'flex-end' }}>{actions}</View> : null}
    </>
  );
  const style = {
    minHeight: minTarget,
    backgroundColor: palette.white,
    borderRadius: radius.md,
    borderWidth: highContrast ? 2 : 1,
    borderColor: highContrast ? palette.ink : palette.silverMist,
    paddingHorizontal: space(4),
    paddingVertical: space(3),
    gap: space(2),
  } as const;
  if (!onPress) return <View accessibilityLabel={accessibilityLabel} style={style}>{body}</View>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityHint={accessibilityHint} onPress={onPress}
      style={({ pressed }) => [style, { opacity: pressed ? 0.85 : 1 }]}>
      {body}
    </Pressable>
  );
}
