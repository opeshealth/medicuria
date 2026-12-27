/** One field of a drawn form, with the keyboard and the example that fit its kind. */
import React from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { AppText, Icon } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { ScanField } from '../transfusion/ScanField';
import { fieldIconFor } from './icons';
import { Choice, Note } from './parts';
import { tr } from './spec';
import { R, Vb } from './ui';
import { dayHint } from './wire/util';
import type { Load } from './useLoad';
import type { Option, WireField } from './wire/types';

const KEYBOARD: Record<string, 'decimal-pad' | 'phone-pad' | 'email-address' | 'numbers-and-punctuation'> = { number: 'decimal-pad', tel: 'phone-pad', email: 'email-address', date: 'numbers-and-punctuation', time: 'numbers-and-punctuation', datetime: 'numbers-and-punctuation', month: 'numbers-and-punctuation' };
/** The example in a field: a day in the order the hospital writes it. */
const hintOf = (ty: string, lang: 'en' | 'fr') => (ty === 'date' ? dayHint(lang) : ty === 'datetime' ? `${dayHint(lang)} HH:MM` : ty === 'time' ? 'HH:MM' : ty === 'month' ? (lang === 'fr' ? 'MM/AAAA' : 'MM/YYYY') : undefined);

export function FormField({ f, id, value, onChange, problem, options, find, disabled }: { f: WireField; id: string; value: string; onChange: (v: string) => void; problem: 'missing' | 'wrong' | null; options: Load<Option[]> | null; find?: (text: string) => Promise<Option[]>; disabled?: boolean }) {
  const { palette, language, highContrast, textScale } = useA11y();
  const fr = language === 'fr';
  const hint = hintOf(f.ty, fr ? 'fr' : 'en');
  const label = tr(f.l, language) + (f.req ? ' *' : '');
  const words = problem === 'missing' ? (fr ? 'À renseigner' : 'Fill this in') : problem === 'wrong' ? (fr ? `À corriger${hint ? ` : ${hint}` : ''}` : `Check this${hint ? `: ${hint}` : ''}`) : '';
  let control: React.ReactNode;
  if (f.options) {
    control = options?.error && !options.data ? <Note tone="bad" text={options.error}><Vb label={fr ? 'Réessayer' : 'Retry'} icon="refresh" onPress={options.reload} /></Note>
      : !options?.data ? <AppText variant="secondary" color={palette.slate}>{fr ? 'Lecture de la liste…' : 'Reading the list…'}</AppText>
      : options.data.length || find ? <Choice options={options.data} find={find} value={value} onChange={onChange} label={label} labelledBy={id} frozen={disabled} />
      : <AppText variant="secondary" color={palette.slate}>{fr ? 'Aucun choix disponible.' : 'No choice available.'}</AppText>;
  } else if (f.o) control = <Choice options={f.o.map((o) => ({ value: tr(o, 'en'), label: tr(o, language) }))} value={value} onChange={onChange} label={label} labelledBy={id} frozen={disabled} />;
  else if (f.ty === 'checkbox') {
    const on = value === 'yes';
    control = (
      <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={() => onChange(on ? '' : 'yes')} style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
        <View style={{ width: 24, height: 24, borderRadius: 4, borderWidth: on ? 0 : 2, borderColor: palette.slate, backgroundColor: on ? palette.techBlue : palette.white, alignItems: 'center', justifyContent: 'center' }}>
          {on ? <Icon name="tick" size={18} color={palette.white} /> : null}
        </View>
        <AppText color={palette.nightNavy} style={{ flex: 1 }}>{label}</AppText>
      </Pressable>
    );
  } else if (f.ty === 'scan') control = <ScanField label={label} value={value} onChange={onChange} />;
  else {
    control = (
      <TextInput accessibilityLabel={label} accessibilityLabelledBy={id} value={value} onChangeText={onChange} multiline={f.ty === 'textarea'} keyboardType={KEYBOARD[f.ty] ?? 'default'} autoComplete="off"
        placeholder={hint} placeholderTextColor={palette.slate}
        style={{ minHeight: f.ty === 'textarea' ? 96 : minTarget, paddingVertical: 10, textAlignVertical: f.ty === 'textarea' ? 'top' : 'center', paddingHorizontal: 10, fontSize: 16 * textScale, color: palette.nightNavy, backgroundColor: palette.white,
          borderWidth: highContrast || problem ? 2 : 1, borderRadius: R.field, borderColor: problem ? palette.danger : highContrast ? palette.ink : palette.silverMist }} />
    );
  }
  return (
    <View pointerEvents={disabled ? 'none' : 'auto'} accessibilityElementsHidden={disabled} style={{ gap: 4, opacity: disabled ? 0.6 : 1 }}>
      {(f.ty === 'checkbox' && !f.o) || f.ty === 'scan' ? null : (
        <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
          <Icon name={fieldIconFor(f.l, f.ty)} size={16} color={palette.clinicalNavy} />
          <AppText nativeID={id} weight="bold" style={{ fontSize: 13, flex: 1 }} color={palette.nightNavy}>{label}</AppText>
        </View>
      )}
      {f.hint ? <AppText variant="secondary" color={palette.slate}>{tr(f.hint, language)}</AppText> : null}
      {control}
      {words ? <AppText accessibilityRole="alert" variant="secondary" weight="semibold" color={palette.danger}>{words}</AppText> : null}
    </View>
  );
}
