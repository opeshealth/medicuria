import React from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, TextInput, TextInputProps, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space, type } from '../theme';

/** Announce an important change to screen readers and, when read-aloud is on, by voice. */
export function useAnnounce() {
  const { speak, readAloud } = useA11y();
  return (msg: string) => {
    AccessibilityInfo.announceForAccessibility(msg);
    if (readAloud) speak(msg);
  };
}

export function SectionTitle({ children }: { children: string }) {
  return <AppText variant="headline" accessibilityRole="header" style={{ marginTop: space(2) }}>{children}</AppText>;
}

export function Field({ label, ...rest }: TextInputProps & { label: string }) {
  const { palette, textScale, highContrast } = useA11y();
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="semibold">{label}</AppText>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={palette.steelGrey}
        {...rest}
        style={[
          styles.input,
          { fontSize: type.body * textScale, color: palette.nightNavy, borderColor: highContrast ? '#000000' : palette.softSteel, backgroundColor: palette.white },
          rest.multiline ? { minHeight: minTarget * 2, textAlignVertical: 'top' } : null,
        ]}
      />
    </View>
  );
}

/** Toggle chip: state is always given in words (selected / not selected), never colour alone. */
export function Chip({ label, selected, onPress, a11yLabel }: { label: string; selected: boolean; onPress: () => void; a11yLabel?: string }) {
  const { palette, highContrast } = useA11y();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={a11yLabel ?? label}
      style={[styles.chip, {
        borderColor: selected ? (highContrast ? '#000000' : palette.techBlue) : palette.softSteel,
        backgroundColor: selected ? palette.primaryBg : palette.white,
        borderWidth: selected ? 3 : 1,
      }]}
    >
      <AppText weight={selected ? 'bold' : 'regular'}>{selected ? `✓ ${label}` : label}</AppText>
    </Pressable>
  );
}

export function Tile({ label, value, word }: { label: string; value: string; word?: string }) {
  const { palette, highContrast } = useA11y();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}${word ? `, ${word}` : ''}`}
      style={[styles.tile, { borderColor: highContrast ? '#000000' : palette.silverMist, backgroundColor: palette.glacier }]}
    >
      <AppText variant="caption" color={palette.slate}>{label}</AppText>
      <AppText variant="title">{value}</AppText>
      {word ? <AppText variant="caption" weight="bold">{word}</AppText> : null}
    </View>
  );
}

export const g8styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2) },
  row: { minHeight: minTarget, borderWidth: 1, borderRadius: 12, padding: space(3), gap: space(1) },
});

const styles = StyleSheet.create({
  input: { minHeight: minTarget, borderWidth: 1, borderRadius: 12, paddingHorizontal: space(3), paddingVertical: space(2) },
  chip: { minHeight: minTarget, borderRadius: 24, paddingHorizontal: space(4), justifyContent: 'center' },
  tile: { minWidth: 140, flexGrow: 1, borderWidth: 1, borderRadius: 12, padding: space(3), gap: space(1) },
});
