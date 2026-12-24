import React, { useState } from 'react';
import { Pressable, TextInput, TextInputProps, View } from 'react-native';
import { AppText, Icon } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { minTarget, radius, space } from '../../../src/theme';

/** PatientRegister field: 14px semibold navy label above a 52px white input. */
export function PatientField({ label, ...rest }: TextInputProps & { label: string }) {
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

/** Segmented option (Sex): selected = Tech Blue border on primary tint, with a tick so it is not colour alone. */
export function Segment({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const { palette, highContrast } = useA11y();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={{
        flex: 1, minHeight: minTarget, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: space(1),
        borderWidth: selected || highContrast ? 2 : 1,
        borderColor: highContrast ? '#000' : selected ? palette.techBlue : palette.silverMist,
        backgroundColor: selected && !highContrast ? palette.primaryBg : palette.white,
      }}
    >
      {selected && <Icon name="tick" size={18} strokeWidth={2.5} color={highContrast ? '#000' : palette.techBlue} />}
      <AppText weight="semibold" color={highContrast ? '#000' : selected ? palette.techBlue : palette.clinicalNavy}>{label}</AppText>
    </Pressable>
  );
}

/** 22px checkbox row with a wrapping secondary label. */
export function CheckRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  const { palette, highContrast } = useA11y();
  const on = highContrast ? '#000' : palette.techBlue;
  return (
    <Pressable
      onPress={() => onChange(!value)}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start', minHeight: minTarget, paddingVertical: space(1) }}
    >
      <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: value ? on : palette.steelGrey, backgroundColor: value ? on : palette.white, alignItems: 'center', justifyContent: 'center', marginTop: 1 }}>
        {value && <Icon name="tick" size={16} strokeWidth={3} color="#FFFFFF" />}
      </View>
      <AppText variant="secondary" style={{ flex: 1 }}>{label}</AppText>
    </Pressable>
  );
}
