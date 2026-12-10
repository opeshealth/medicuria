import React from 'react';
import { Pressable } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';

/** Toggle chip: selection is shown by border, fill AND a "Selected" word (never colour alone). */
export function Chip({ label, selected, onPress, danger, role = 'checkbox', selectedWord }: {
  label: string;
  selected: boolean;
  onPress: () => void;
  danger?: boolean;
  role?: 'checkbox' | 'radio';
  selectedWord: string;
}) {
  const { palette, highContrast, haptic } = useA11y();
  const accent = danger ? palette.danger : palette.techBlue;
  return (
    <Pressable
      accessibilityRole={role}
      accessibilityLabel={label}
      accessibilityState={role === 'radio' ? { selected } : { checked: selected }}
      onPress={() => {
        haptic('tap');
        onPress();
      }}
      style={{
        minHeight: minTarget,
        minWidth: minTarget,
        justifyContent: 'center',
        paddingHorizontal: space(4),
        borderRadius: 999,
        borderWidth: selected || highContrast ? 2 : 1,
        borderColor: selected ? (highContrast ? '#000000' : accent) : highContrast ? '#000000' : palette.silverMist,
        backgroundColor: selected ? (highContrast ? palette.white : danger ? palette.dangerBg : palette.primaryBg) : palette.white,
      }}
    >
      <AppText weight={selected ? 'bold' : 'medium'} color={selected ? (highContrast ? '#000000' : accent) : palette.nightNavy}>
        {selected ? `${label} · ${selectedWord}` : label}
      </AppText>
    </Pressable>
  );
}
