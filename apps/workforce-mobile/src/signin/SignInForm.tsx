/** The fields of the sign-in form. What is typed is never kept. */
import React, { useRef, useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { AppText, Icon } from '../components';
import type { IconName } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { Note } from '../drawn/parts';
import { R, Vb } from '../drawn/ui';
import { methodOf, SIGN_IN_TEXT, type Method } from './words';

export type InputHandle = React.ComponentRef<typeof TextInput>;

/** What a secret field tells the keyboard and the password manager: a PIN is never offered for saving. */
export const secretInput = (kind: Method, shown: boolean, fresh = false): TextInputProps => ({
  secureTextEntry: !shown, autoCapitalize: 'none', autoCorrect: false, spellCheck: false,
  ...(kind === 'PIN'
    ? { keyboardType: 'number-pad', inputMode: 'numeric', autoComplete: 'off', textContentType: 'none', importantForAutofill: 'no' }
    : { keyboardType: 'default', autoComplete: fresh ? 'new-password' : 'current-password', textContentType: fresh ? 'newPassword' : 'password' }),
});

/** One labelled field of the sign-in pages, with its hint and its message under it. */
export function Field({ label, icon, hint, problem, inputRef, trailing, ...input }: { label: string; icon: IconName; /** A 48px button inside the field, at its end. */ trailing?: React.ReactNode; hint?: string; problem?: string; inputRef?: React.Ref<InputHandle> } & TextInputProps) {
  const { palette, highContrast, textScale } = useA11y();
  return (
    <View style={{ gap: space(1) }}>
      <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
        <Icon name={icon} size={16} color={palette.clinicalNavy} />
        <AppText variant="secondary" weight="bold" color={palette.nightNavy} style={{ flex: 1 }}>{label}</AppText>
      </View>
      {hint ? <AppText variant="secondary" color={palette.slate}>{hint}</AppText> : null}
      <View style={{ justifyContent: 'center' }}>
      <TextInput ref={inputRef} accessibilityLabel={label} accessibilityHint={[problem, hint].filter(Boolean).join(' ') || undefined} submitBehavior="submit" {...input}
        style={{ minHeight: minTarget, paddingVertical: space(2), paddingLeft: space(3), paddingRight: trailing ? minTarget + 4 : space(3), fontSize: 16 * textScale, color: palette.nightNavy, backgroundColor: palette.white,
          borderWidth: highContrast || problem ? 2 : 1, borderRadius: R.field, borderColor: problem ? palette.danger : highContrast ? palette.ink : palette.slate }} />
      {trailing ? <View style={{ position: 'absolute', right: 0 }}>{trailing}</View> : null}
      </View>
      {problem ? <AppText accessibilityRole="alert" variant="secondary" weight="semibold" color={palette.danger}>{problem}</AppText> : null}
    </View>
  );
}

/** Shows or hides what was typed. The icon set has one eye; the bar over it means "hide". */
export function ShowTyped({ shown, onChange }: { shown: boolean; onChange: (shown: boolean) => void }) {
  const { palette, language, haptic } = useA11y();
  const w = SIGN_IN_TEXT[language === 'fr' ? 'fr' : 'en'], label = shown ? w.hide : w.show;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptic('tap'); onChange(!shown); }}
      style={({ pressed }) => ({ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: space(2), paddingRight: space(3), opacity: pressed ? 0.7 : 1 })}>
      <View>
        <Icon name="eye" size={20} color={palette.clinicalNavy} />
        {shown ? <View style={{ position: 'absolute' }}><Icon name="noEntry" size={20} color={palette.clinicalNavy} /></View> : null}
      </View>
      <AppText variant="secondary" weight="semibold" color={palette.clinicalNavy} style={{ flexShrink: 1 }}>{label}</AppText>
    </Pressable>
  );
}

/** A PIN or a password in one line, with the eye inside the field. */
export function SecretField({ method, ...input }: { method: Method; inputRef?: React.Ref<InputHandle> } & TextInputProps) {
  const { palette, language, haptic } = useA11y();
  const w = SIGN_IN_TEXT[language === 'fr' ? 'fr' : 'en'];
  const [shown, setShown] = useState(false);
  const eye = (
    <Pressable accessibilityRole="button" accessibilityLabel={shown ? w.hide : w.show} onPress={() => { haptic('tap'); setShown(!shown); }}
      style={({ pressed }) => ({ width: minTarget, height: minTarget, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      <Icon name="eye" size={20} color={palette.clinicalNavy} />
      {shown ? <View style={{ position: 'absolute' }}><Icon name="noEntry" size={20} color={palette.clinicalNavy} /></View> : null}
    </Pressable>
  );
  return <Field label={method === 'PIN' ? w.pin : w.password} icon="lock" maxLength={256} {...secretInput(method, shown)} returnKeyType="go" {...input} trailing={eye} />;
}

type Props = {
  /** "Sign in" unless the form opens a locked page. */
  submitLabel?: string;
  staffId: string;
  onStaffId: (v: string) => void;
  busy: boolean;
  /** Something else on the page is running (the web page, a job sign-in). */
  disabled: boolean;
  message: string | null;
  onMessage: (text: string | null) => void;
  /** Answers true when the hospital was not reached, so what was typed can be sent again; otherwise the secret is cleared. */
  onSubmit: (v: { staffId: string; secret: string; method: Method }) => Promise<boolean>;
};

/** Staff ID and PIN or password, PIN lit first, as on the web sign-in page. The secret lives in this form only. */
export function SignInForm({ staffId, onStaffId, busy, disabled, message, onMessage, onSubmit, submitLabel }: Props) {
  const { palette, language, highContrast, haptic } = useA11y();
  const w = SIGN_IN_TEXT[language === 'fr' ? 'fr' : 'en'];
  const [method, setMethod] = useState<Method>('PIN');
  const [secret, setSecret] = useState('');
  const idRef = useRef<InputHandle>(null), secretRef = useRef<InputHandle>(null);
  const off = busy || disabled;

  function choose(m: Method) {
    haptic('tap');
    if (m !== method) setSecret('');
    setMethod(m);
  }
  async function submit() {
    if (off) return;
    const id = staffId.trim();
    if (!id || !secret) {
      onMessage(w.needBoth);
      (id ? secretRef : idRef).current?.focus();
      return;
    }
    if (!await onSubmit({ staffId: id, secret, method: methodOf(secret, method) })) setSecret('');
  }

  return (
    <View style={{ gap: space(2) }}>
      <Field label={w.staffId} icon="card" value={staffId} onChangeText={onStaffId} editable={!off} inputRef={idRef} maxLength={120}
        autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="username" textContentType="username"
        returnKeyType="next" onSubmitEditing={() => secretRef.current?.focus()} />
      <View accessibilityRole="radiogroup" accessibilityLabel={w.signInWith} style={{ flexDirection: 'row', gap: space(2) }}>
        {(['PIN', 'PASSWORD'] as const).map((m) => {
          const on = m === method, label = m === 'PIN' ? w.pin : w.password, fg = on ? palette.white : palette.clinicalNavy;
          return (
            <Pressable key={m} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ checked: on, disabled: off }} disabled={off} onPress={() => choose(m)}
              style={({ pressed }) => ({ flex: 1, minHeight: minTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2), padding: space(2), borderRadius: R.button, borderWidth: 1,
                borderColor: highContrast ? palette.ink : on ? palette.techBlue : palette.slate, backgroundColor: on ? palette.techBlue : palette.white, opacity: pressed ? 0.85 : 1 })}>
              <Icon name={m === 'PIN' ? 'grid' : 'lock'} size={20} color={fg} />
              <AppText variant="secondary" weight="semibold" color={fg} style={{ flexShrink: 1 }}>{label}</AppText>
            </Pressable>
          );
        })}
      </View>
      <SecretField key={method} method={method} value={secret} onChangeText={setSecret} editable={!off} inputRef={secretRef} onSubmitEditing={() => { void submit(); }} />
      {message ? <Note tone="bad" text={message} /> : null}
      <Vb go alone icon="check" label={busy ? w.working : submitLabel ?? w.signIn} disabled={off} onPress={() => { void submit(); }} />
    </View>
  );
}
