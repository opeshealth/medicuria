/** Shared field and spoken notice for the cashier and gate pages. */
import React from 'react';
import { AccessibilityInfo, TextInput, TextInputProps, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { fonts, minTarget, space, type } from '../theme';

/** Labelled text field that scales with the user's text size. */
export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const { palette, highContrast, textScale } = useA11y();
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="semibold">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.steelGrey}
        style={{
          minHeight: minTarget, borderRadius: 12, borderWidth: highContrast ? 2 : 1,
          borderColor: highContrast ? '#000000' : palette.silverMist, backgroundColor: palette.white,
          paddingHorizontal: space(3), fontSize: type.body * textScale, fontFamily: fonts.regular, color: palette.nightNavy,
        }}
        {...rest}
      />
    </View>
  );
}

/** Announce to screen readers and, when read-aloud is on, speak. */
export function useAnnounce() {
  const { speak, readAloud } = useA11y();
  return (text: string) => {
    if (readAloud) speak(text);
    else AccessibilityInfo.announceForAccessibility(text);
  };
}
