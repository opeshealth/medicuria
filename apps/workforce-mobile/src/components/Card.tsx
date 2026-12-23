/** Flat card with a border. */
import React from 'react';
import { StyleProp, View, ViewProps, ViewStyle } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { radius, space } from '../theme';

export type CardProps = ViewProps & {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Navy console card (staff, patient ticket). */
  dark?: boolean;
  /** Hero card: larger radius and padding (flat, no shadow) (patient ticket card). */
  elevated?: boolean;
};

export function Card({ children, style, dark, elevated, ...rest }: CardProps) {
  const { palette, highContrast } = useA11y();
  const bg = highContrast ? palette.white : dark ? palette.clinicalNavy : palette.white;
  return (
    <View
      style={[
        {
          backgroundColor: bg,
          borderRadius: elevated ? radius.hero : radius.card,
          borderWidth: highContrast ? 2 : 1,
          borderColor: highContrast ? '#000000' : dark ? palette.imperial : palette.silverMist,
          padding: elevated ? 18 : space(4),
          gap: space(3),
        },
        style,
      ]}
      {...rest}
    >
      {children}
    </View>
  );
}
