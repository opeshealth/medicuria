/**
 * The person's own account PIN, checked by the hospital, in front of a page that waits: after a pause (app/lock.tsx) and when the session ran
 * out (shell/SessionCover.tsx). Only the person already on this phone is let in; anybody else has to sign out first.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { Note } from '../drawn/parts';
import { Vb } from '../drawn/ui';
import { canResend, continueSetUp, tryUnlock, unlockHere, unlockOnWebPage, unlockWords, type HereResult, type SetUp } from '../medicuria/staffSession';
import { readSignInName } from '../security/pin';
import { useSession } from '../shell/session';
import { space } from '../theme';
import { PIN_MIN, PinPad } from './PinPad';
import { SetUpForm } from './SetUpForm';
import { SecretField, SignInForm } from './SignInForm';
import { SignInFrame, useFrame } from './SignInFrame';
import { TextLink } from './TextLink';
import { methodOf, SIGN_IN_TEXT, type Method } from './words';

type Props = {
  /** One line under the name: why the page is here. */
  note?: string;
  head?: React.ReactNode;
  headHeight?: number;
  onIn: () => void;
  /** Signed out: by the person's own button (null), or after too many wrong tries (what to say). */
  onOut: (message: string | null) => void;
  /** Asks and signs out; false when the person stays. */
  askSignOut: () => Promise<boolean>;
  onBio?: () => void;
};

export function UnlockPage({ note, head, headHeight = 0, onIn, onOut, askSignOut, onBio }: Props) {
  const { palette, language, textScale } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en', fr = lang === 'fr';
  const w = SIGN_IN_TEXT[lang];
  const { id: open, name, owner } = useSession();
  // A reviewer unlocks with their own PIN, whichever job is open.
  const id = owner?.id ?? open;
  const insets = useSafeAreaInsets();
  const { height, seal, tablet, short } = useFrame();
  /** The staff ID or e-mail typed at sign-in; null when this phone does not have it, and the whole form is shown. */
  const [saved, setSaved] = useState<string | null | undefined>(undefined);
  const [typedId, setTypedId] = useState('');
  const [method, setMethod] = useState<Method>('PIN');
  const [secret, setSecret] = useState('');
  const [setUp, setSetUp] = useState<SetUp | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const running = useRef(false);
  useEffect(() => { let live = true; void readSignInName(id).then((v) => { if (live) setSaved(v); }); return () => { live = false; }; }, [id]);

  function say(text: string | null) {
    setError(text);
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }
  /** True when the hospital was not reached and the same entry can be sent again. */
  async function run(work: () => Promise<HereResult>): Promise<boolean> {
    if (running.current) return true;
    running.current = true;
    Keyboard.dismiss();
    setBusy(true);
    setError(null);
    try {
      const r = await tryUnlock(work);
      if (r.kind === 'in') { onIn(); return false; }
      if (r.kind === 'out') { onOut(w.signedOut); return false; }
      if (r.kind === 'wrong') { say(`${w.wrong} ${w.triesLeft(r.left)}`); return false; }
      if (r.kind === 'setUp') {
        if (r.setUp.errors.current) { setSetUp(null); say(r.setUp.errors.current); } else setSetUp(r.setUp);
        return false;
      }
      say(unlockWords(r.error, fr));
      if (canResend(r.error)) return true;
      setSetUp(null);
      return false;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }
  async function unlock() {
    if (!saved || !secret) return;
    if (!await run(() => unlockHere({ staffId: saved, secret, method: methodOf(secret, method), language: lang }))) setSecret('');
  }
  const swap = () => { setMethod(method === 'PIN' ? 'PASSWORD' : 'PIN'); setSecret(''); setError(null); };
  const web = <View style={{ alignItems: 'center' }}><TextLink icon="globe" label={w.webPage} hint={w.webPageHint} disabled={busy} onPress={() => { void run(() => unlockOnWebPage(lang)); }} /></View>;

  // Keys take the height left after the fixed parts, never below the touch target.
  const fixed = insets.top + insets.bottom + seal + headHeight + (tablet ? 314 : short ? 256 : 300) * Math.min(textScale, 1.2) + (note ? 28 : 0) + (error ? 64 : 0);
  const key = Math.max(48, Math.min(tablet ? 68 : 60, Math.floor((height - fixed - 18) / 4)));

  const foot = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-around' }}>
      {saved && !setUp ? <TextLink icon={method === 'PIN' ? 'lock' : 'grid'} label={method === 'PIN' ? w.usePassword : w.usePin} disabled={busy} onPress={swap} /> : null}
      <TextLink icon="logout" label={w.signOut} disabled={busy} onPress={() => { void askSignOut().then((out) => { if (out) onOut(null); }); }} />
    </View>
  );
  return (
    <SignInFrame head={head} foot={foot}>
      {name ? <AppText center accessibilityRole="header" weight="bold" color={palette.nightNavy}>{name}</AppText> : null}
      {note ? <AppText center variant="secondary" color={palette.slate}>{note}</AppText> : null}
      {setUp ? (
        <SetUpForm key={setUp.step} step={setUp.step} pinLength={setUp.pinLength} errors={setUp.errors} busy={busy} message={error}
          onStartAgain={() => { setSetUp(null); setError(null); }}
          onSubmit={(v) => run(() => continueSetUp({ newPin: v.new_pin, newPin2: v.new_pin2, ...(setUp.step === 'first' ? { newPassword: v.new_password, newPassword2: v.new_password2 } : null) }))} />
      ) : saved === undefined ? null : saved === null ? (
        <>
          <SignInForm staffId={typedId} onStaffId={setTypedId} busy={busy} disabled={false} message={error} onMessage={say} submitLabel={w.unlock}
            onSubmit={(v) => run(() => unlockHere({ ...v, language: lang }))} />
          {onBio ? <Vb alone icon="fingerprint" label={w.fingerprint} disabled={busy} onPress={onBio} /> : null}
          {web}
        </>
      ) : (
        <View style={{ gap: space(2) }}>
          {method === 'PIN'
            ? <PinPad value={secret} onChange={(v) => { setSecret(v); setError(null); }} size={key} disabled={busy} onBio={onBio} labels={{ typed: w.typed(secret.length), del: w.del, bio: w.fingerprint }} />
            : <SecretField method="PASSWORD" value={secret} onChangeText={setSecret} editable={!busy} onSubmitEditing={() => { void unlock(); }} />}
          {error ? <Note tone="bad" text={error} /> : null}
          <Vb go alone icon="check" label={busy ? w.checking : w.unlock} disabled={busy || (method === 'PIN' ? secret.length < PIN_MIN : !secret)} onPress={() => { void unlock(); }} />
          {method === 'PASSWORD' ? web : null}
        </View>
      )}
    </SignInFrame>
  );
}
