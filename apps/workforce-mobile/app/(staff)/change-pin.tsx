/** "Change my PIN": the account PIN itself, changed by the hospital's sign-in service with the person's password (medicuria/signInHere.ts). */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { AppText, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { Note } from '../../src/drawn/parts';
import { Card, Vb } from '../../src/drawn/ui';
import { canResend, changeMyPin, signInWords } from '../../src/medicuria/staffSession';
import { readSignInName } from '../../src/security/pin';
import { useSession } from '../../src/shell';
import { Field, secretInput, ShowTyped } from '../../src/signin/SignInForm';
import { checkPinChange, NO_PIN_CHANGE, SIGN_IN_TEXT, type PinChangeValues } from '../../src/signin/words';

export default function ChangePin() {
  const { language, palette } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en', fr = lang === 'fr';
  const w = SIGN_IN_TEXT[lang];
  const router = useRouter();
  const { id: open, owner } = useSession();
  // A reviewer's PIN is that of their own account, whichever job is open.
  const id = owner?.id ?? open;
  const [v, setV] = useState<PinChangeValues>(NO_PIN_CHANGE);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const running = useRef(false);
  useEffect(() => { let live = true; void readSignInName(id).then((typed) => { if (live && typed) setV((was) => (was.staff_id ? was : { ...was, staff_id: typed })); }); return () => { live = false; }; }, [id]);
  const secretsAway = () => setV((was) => ({ ...NO_PIN_CHANGE, staff_id: was.staff_id }));

  async function send() {
    if (running.current) return;
    const found = checkPinChange(v, w);
    setErrors(found); setMessage(null);
    if (Object.keys(found).length) { AccessibilityInfo.announceForAccessibility(Object.values(found).join(' ')); return; }
    running.current = true; setBusy(true); Keyboard.dismiss();
    try {
      const said = await changeMyPin({ staffId: v.staff_id.trim(), password: v.current, newPin: v.new_pin, newPin2: v.new_pin2, language: lang });
      secretsAway();
      if (said) { setErrors(said); AccessibilityInfo.announceForAccessibility(Object.values(said).join(' ')); } else { setDone(true); AccessibilityInfo.announceForAccessibility(w.changed); }
    } catch (e) {
      const text = signInWords(e, fr);
      setMessage(text);
      if (text) AccessibilityInfo.announceForAccessibility(text);
      if (!canResend(e)) secretsAway();
    } finally { running.current = false; setBusy(false); }
  }
  const field = (name: keyof PinChangeValues, label: string, icon: 'card' | 'lock' | 'grid', hint?: string) => (
    <Field label={label} icon={icon} hint={hint} problem={errors[name]} value={v[name]} editable={!busy} onChangeText={(text) => setV((was) => ({ ...was, [name]: text }))}
      {...(icon === 'card' ? { autoCapitalize: 'none' as const, autoCorrect: false, autoComplete: 'username' as const, maxLength: 120 } : { ...secretInput(icon === 'grid' ? 'PIN' : 'PASSWORD', shown), maxLength: icon === 'grid' ? 8 : 256 })} />
  );

  return (
    <Screen avoidKeyboard>
      <Stack.Screen options={{ title: w.changeTitle }} />
      <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center' }}>
        <Card>
          {done ? <Note tone="ok" text={w.changed} /> : (
            <>
              <AppText variant="secondary" color={palette.slate}>{w.changeIntro}</AppText>
              {field('staff_id', w.staffId, 'card')}
              {field('current', w.current, 'lock')}
              {field('new_pin', w.newPin, 'grid', w.changePinHint)}
              {field('new_pin2', w.newPin2, 'grid')}
              <ShowTyped shown={shown} onChange={setShown} />
              {message ? <Note tone="bad" text={message} /> : null}
              <Vb go alone icon="check" label={busy ? w.saving : w.changeSave} disabled={busy} onPress={() => { void send(); }} />
            </>
          )}
          <Vb alone icon="back" label={w.back} disabled={busy} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/' as never); }} />
        </Card>
      </View>
    </Screen>
  );
}
