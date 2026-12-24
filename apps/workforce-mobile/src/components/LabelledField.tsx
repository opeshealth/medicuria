/** A text field with its label above it. */
import React, { useState } from 'react';
import { TextInput, TextInputProps, View } from 'react-native';
import { AppText } from './AppText';
import { useA11y } from '../a11y/A11yProvider';
import { radius, space } from '../theme';

/** A text field with its label above it. The border thickens while it has the cursor. */
export function LabelledField({ label, ...rest }: TextInputProps & { label: string }) {
  const { palette, highContrast, textScale } = useA11y();
  const [focus, setFocus] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <AppText variant="secondary" weight="semibold" color={highContrast ? '#000' : palette.clinicalNavy}>{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.steelGrey}
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={{
          minHeight: 52, paddingHorizontal: space(4), borderRadius: radius.md, backgroundColor: palette.white,
          borderWidth: highContrast || focus ? 2 : 1, borderColor: highContrast ? '#000' : focus ? palette.techBlue : palette.silverMist,
          fontSize: 16 * textScale, color: palette.nightNavy,
        }}
        {...rest}
      />
    </View>
  );
}
