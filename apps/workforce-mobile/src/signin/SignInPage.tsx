/** The one sign-in page of the app (app/index.tsx and app/(staff)/sign-in.tsx). The job comes with the sign-in, so nothing is asked after it. */
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { canResend, continueSetUp, openStaffSession, signInHere, signInWords, type HereResult, type SetUp } from '../medicuria/staffSession';
import { getSession, staffHome } from '../shell';
import { useT as useProfileT } from '../i18n/profile';
import { useDemo } from '../demo/useDemo';
import { demoStaffSignIn } from '../demo/api';
import { DemoLoginSelect } from '../demo/DemoLoginSelect';
import { SetUpForm } from './SetUpForm';
import { SignInForm } from './SignInForm';
import { SignInFrame, useFrame } from './SignInFrame';
import { TextLink } from './TextLink';
import { SIGN_IN_TEXT } from './words';

/** `keepPage`: opened from another page; the same person signing in again goes back to it. */
export function SignInPage({ keepPage }: { keepPage?: boolean }) {
  const router = useRouter();
  const { palette, language, set } = useA11y();
  const g = useProfileT();
  const lang = language === 'fr' ? 'fr' : 'en', fr = lang === 'fr';
  const w = SIGN_IN_TEXT[lang];
  const { short } = useFrame();
  const [busy, setBusy] = useState<'form' | 'web' | null>(null);
  /** One sign-in at a time, also for two taps before the page is drawn again. */
  const running = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [staffId, setStaffId] = useState('');
  const [setUp, setSetUp] = useState<SetUp | null>(null);
  const demo = useDemo();
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);
  const off = busy !== null || demoBusy !== null;

  function say(text: string | null) {
    setError(text);
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }
  const enter = (who: 'same' | 'new') => {
    if (keepPage && who === 'same' && router.canGoBack()) router.back();
    else router.replace(staffHome(getSession().role) as never);
  };

  // Training server only: one choice per job.
  async function tryDemo(role: string) {
    if (running.current) return;
    running.current = true;
    setDemoBusy(role);
    setDemoError(null);
    try {
      await demoStaffSignIn(role);
      enter('new');
    } catch {
      setDemoError(g.demoFailed);
      AccessibilityInfo.announceForAccessibility(g.demoFailed);
    } finally {
      running.current = false;
      setDemoBusy(null);
    }
  }

  /** Goes on after an answer of the hospital: in, or to the new password and PIN. */
  function go(r: HereResult) {
    if (r.step === 'done') { enter(r.who); return; }
    // The one-time password itself was refused: only the first form can take it again.
    if (r.errors.current) { setSetUp(null); say(r.errors.current); return; }
    setSetUp(r);
    const told = Object.values(r.errors).join(' ');
    if (told) AccessibilityInfo.announceForAccessibility(told);
  }

  /** Runs one way of signing in; true when the hospital was not reached and the same entry can be sent again. */
  async function run(kind: 'form' | 'web', work: () => Promise<void>): Promise<boolean> {
    if (running.current) return true;
    running.current = true;
    Keyboard.dismiss();
    setBusy(kind);
    setError(null);
    try {
      await work();
      return false;
    } catch (e) {
      say(signInWords(e, fr));
      if (canResend(e)) return true;
      setSetUp(null);
      return false;
    } finally {
      running.current = false;
      setBusy(null);
    }
  }

  const foot = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between' }}>
      <TextLink icon="language" label={fr ? 'English' : 'Français'} hint={fr ? 'Switch to English' : 'Passer en français'} disabled={off} onPress={() => set({ language: fr ? 'en' : 'fr' })} />
    </View>
  );
  return (
    <SignInFrame foot={foot}>
      {setUp ? (
        <SetUpForm key={setUp.step} step={setUp.step} pinLength={setUp.pinLength} errors={setUp.errors} busy={busy === 'form'} message={error}
          onStartAgain={() => { setSetUp(null); setError(null); }}
          onSubmit={(v) => run('form', async () => go(await continueSetUp({
            newPin: v.new_pin, newPin2: v.new_pin2, ...(setUp.step === 'first' ? { newPassword: v.new_password, newPassword2: v.new_password2 } : null),
          })))} />
      ) : (
        <>
          {short ? null : <AppText variant="secondary" color={palette.slate}>{w.intro}</AppText>}
          <SignInForm staffId={staffId} onStaffId={setStaffId} busy={busy === 'form'} disabled={off && busy !== 'form'} message={error} onMessage={say}
            onSubmit={(v) => run('form', async () => go(await signInHere({ ...v, language: lang })))} />
          <View style={{ alignItems: 'center' }}>
            <TextLink icon="globe" label={busy === 'web' ? w.opening : w.webPage} hint={w.webPageHint} disabled={off} onPress={() => { void run('web', async () => enter(await openStaffSession(lang))); }} />
          </View>
          {demo.enabled && demo.roles.length > 0 ? (
            <View style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(3) }}>
              <DemoLoginSelect roles={demo.roles} busy={demoBusy} error={demoError} onPick={(role) => { void tryDemo(role); }} />
            </View>
          ) : null}
        </>
      )}
    </SignInFrame>
  );
}
