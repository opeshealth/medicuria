import React from 'react';
import { AccessibilityInfo, Pressable, TextInput, TextInputProps, View } from 'react-native';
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

/** Selectable chip (radio semantics); selection shown by border + "Selected" word, not colour alone. */
export function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { palette, highContrast } = useA11y();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected, checked: selected }}
      onPress={onPress}
      style={{
        minHeight: minTarget, paddingHorizontal: space(4), justifyContent: 'center', borderRadius: 999,
        borderWidth: selected ? 3 : highContrast ? 2 : 1,
        borderColor: selected ? palette.techBlue : highContrast ? '#000000' : palette.silverMist,
        backgroundColor: selected ? palette.primaryBg : palette.white,
      }}
    >
      <AppText weight={selected ? 'bold' : 'medium'} color={selected ? palette.techBlue : undefined}>
        {selected ? `✓ ${label}` : label}
      </AppText>
    </Pressable>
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
