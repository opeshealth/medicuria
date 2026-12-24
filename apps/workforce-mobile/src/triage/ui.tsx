/** Fields and choices of the triage form. */
import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { unclearNumber } from '../drawn/wire/util';
import { minTarget, space, type } from '../theme';

/** Labelled text / number input (label is visible text, scales with the app text size). */
export function Field({ label, value, onChange, numeric, error, multiline, testID, onSubmit }: {
  label: string; value: string; onChange: (v: string) => void; numeric?: boolean; error?: string | null; multiline?: boolean; testID?: string; onSubmit?: () => void;
}) {
  const { palette, highContrast, textScale } = useA11y();
  return (
    <View style={styles.field}>
      <AppText variant="secondary" weight="semibold" color={palette.nightNavy} style={{ marginBottom: 6 }}>{label}</AppText>
      <TextInput
        testID={testID}
        value={value}
        onChangeText={onChange}
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        keyboardType={numeric ? 'decimal-pad' : 'default'}
        multiline={multiline}
        onSubmitEditing={onSubmit}
        returnKeyType={onSubmit ? 'search' : undefined}
        style={{
          minHeight: multiline ? minTarget * 2 : 50,
          borderWidth: error || highContrast ? 2 : 1,
          borderColor: error ? palette.danger : highContrast ? '#000000' : palette.silverMist,
          borderRadius: 14,
          paddingHorizontal: 14,
          paddingVertical: space(2),
          fontSize: type.body * textScale,
          color: palette.clinicalNavy,
          backgroundColor: palette.white,
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
      {error ? <AppText style={{ color: palette.danger, fontSize: type.secondary }}>{error}</AppText> : null}
    </View>
  );
}

/** Single (radio) or multi (checkbox) choice chips. Selected state is shown by a word + border, not colour alone. */
export function Choices<T extends string>({ label, options, value, onChange, multi }: {
  label: string; options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; multi?: boolean;
}) {
  const { palette, haptic, highContrast } = useA11y();
  return (
    <View style={styles.field} accessibilityRole={multi ? undefined : 'radiogroup'} accessibilityLabel={label}>
      <AppText variant="secondary" weight="semibold" color={palette.nightNavy} style={{ marginBottom: 6 }}>{label}</AppText>
      <View style={styles.wrap}>
        {options.map((o) => {
          const on = value.includes(o.value);
          return (
            <Pressable
              key={o.value}
              onPress={() => { haptic('tap'); onChange(multi ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : on ? [] : [o.value]); }}
              accessibilityRole={multi ? 'checkbox' : 'radio'}
              accessibilityState={multi ? { checked: on } : { selected: on }}
              accessibilityLabel={o.label}
              style={[styles.chip, { borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white, borderWidth: on ? 2 : highContrast ? 2 : 1 }]}
            >
              <AppText weight="semibold" color={on ? palette.techBlue : palette.clinicalNavy}>
                {on ? '✓ ' : ''}{o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** The typed figure, comma or point. Anything that is not one whole figure ("12abc", "37.5.2") is undefined, never cut short. */
export const num = (s: string): number | undefined => {
  if (unclearNumber(s)) return undefined;
  const v = s.trim().replace(',', '.');
  const n = /^\d*\.?\d*$/.test(v) ? parseFloat(v) : NaN;
  return Number.isFinite(n) ? n : undefined;
};

const styles = StyleSheet.create({
  field: { marginBottom: space(3) },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  chip: { minHeight: minTarget, minWidth: minTarget, borderRadius: 12, paddingHorizontal: space(4), justifyContent: 'center' },
});
