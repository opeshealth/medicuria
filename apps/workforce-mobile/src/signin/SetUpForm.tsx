/** First sign-in or reset: the person chooses a new password and PIN. */
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { Note } from '../drawn/parts';
import { Vb } from '../drawn/ui';
import { Field, secretInput, ShowTyped, type InputHandle } from './SignInForm';
import { checkSetUp, NO_VALUES, SIGN_IN_TEXT, type SetUpValues } from './words';

type Name = keyof SetUpValues;
type Props = {
  step: 'first' | 'pin';
  pinLength: number;
  /** The hospital's own messages, by field name, already in the person's language. */
  errors: Readonly<Record<string, string>>;
  busy: boolean;
  message: string | null;
  /** Answers true when the hospital was not reached, so what was typed can be sent again; otherwise it is cleared. */
  onSubmit: (v: SetUpValues) => Promise<boolean>;
  onStartAgain: () => void;
};

/** First sign-in: an own password and PIN; after a reset: a new PIN only. */
export function SetUpForm({ step, pinLength, errors, busy, message, onSubmit, onStartAgain }: Props) {
  const { palette, language } = useA11y();
  const w = SIGN_IN_TEXT[language === 'fr' ? 'fr' : 'en'];
  const [v, setV] = useState<SetUpValues>(NO_VALUES);
  const [shown, setShown] = useState(false);
  /** Problems found on the phone; null while the hospital's own messages stand. */
  const [found, setFound] = useState<Record<string, string> | null>(null);
  const refs = useRef<Partial<Record<Name, InputHandle | null>>>({});
  const names: Name[] = step === 'first' ? ['new_password', 'new_password2', 'new_pin', 'new_pin2'] : ['new_pin', 'new_pin2'];
  const problems = found ?? errors;
  const label: Record<Name, string> = { new_password: w.newPassword, new_password2: w.newPassword2, new_pin: w.newPin, new_pin2: w.newPin2 };
  const hint: Partial<Record<Name, string>> = { new_password: w.newPasswordHint, new_pin: w.newPinHint(pinLength) };

  async function submit() {
    if (busy) return;
    const e = checkSetUp(step, v, pinLength, w), first = names.find((n) => e[n]);
    if (first) {
      setFound(e);
      AccessibilityInfo.announceForAccessibility(Object.values(e).join(' '));
      refs.current[first]?.focus();
      return;
    }
    setFound(null);
    if (!await onSubmit(v)) setV(NO_VALUES);
  }

  return (
    <View style={{ gap: space(3) }}>
      <AppText accessibilityRole="header" variant="headline" weight="bold" color={palette.nightNavy}>{step === 'first' ? w.firstTitle : w.pinTitle}</AppText>
      <AppText variant="secondary" color={palette.slate}>{step === 'first' ? w.firstIntro : w.pinIntro}</AppText>
      {names.map((n, i) => {
        const pin = n === 'new_pin' || n === 'new_pin2', next = names[i + 1];
        return (
          <Field key={n} label={label[n]} icon={pin ? 'grid' : 'lock'} hint={hint[n]} problem={problems[n]} value={v[n]} editable={!busy}
            inputRef={(el) => { refs.current[n] = el; }} onChangeText={(text) => setV((was) => ({ ...was, [n]: text }))}
            {...secretInput(pin ? 'PIN' : 'PASSWORD', shown, true)} maxLength={pin ? pinLength : 256}
            returnKeyType={next ? 'next' : 'go'} onSubmitEditing={() => { if (next) refs.current[next]?.focus(); else void submit(); }} />
        );
      })}
      <ShowTyped shown={shown} onChange={setShown} />
      {message ? <Note tone="bad" text={message} /> : null}
      <Vb go alone icon="check" label={busy ? w.saving : w.save} disabled={busy} onPress={() => { void submit(); }} />
      <Vb alone icon="back" label={w.startAgain} disabled={busy} onPress={onStartAgain} />
    </View>
  );
}
