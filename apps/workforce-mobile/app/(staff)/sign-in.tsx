import React, { useRef, useState } from 'react';
import { AccessibilityInfo, Keyboard, Pressable, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Icon, Screen } from '../../src/components';
import { DarkTopBar } from '../../src/components/Screen';
import { Card, Credit } from '../../src/drawn/ui';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { continueSetUp, openStaffSession, signInHere, signInWords, type HereResult, type SetUp } from '../../src/medicuria/staffSession';
import { SignInError } from '../../src/medicuria/signIn';
import { staffHome } from '../../src/shell';
import { HospitalSeal } from '../../src/hospital/HospitalSeal';
import { useHospitalIdentity } from '../../src/hospital/identity';
import { useT as useG9 } from '../../src/i18n/g9';
import { useDemo } from '../../src/demo/useDemo';
import { demoStaffSignIn } from '../../src/demo/api';
import { DemoLoginSelect } from '../../src/demo/DemoLoginSelect';
import { SignInForm } from '../../src/signin/SignInForm';
import { SetUpForm } from '../../src/signin/SetUpForm';
import { SIGN_IN_TEXT } from '../../src/signin/words';

/** The hospital was not reached or asks to wait: what was typed can be sent again as it is. */
const canResend = (e: unknown) => e instanceof SignInError && (e.code === 'issuer_unavailable' || e.code === 'too_many');

/** Sign-in page of the staff phone drawing, with its own form; the hospital's web page stays as the second way in. Then the drawn desk choice (desk/workspace.tsx). */
export default function StaffSignIn() {
  const router = useRouter();
  const { palette, language, haptic } = useA11y();
  const g = useG9();
  const { width, height } = useWindowDimensions();
  const tablet = width >= 768 && height >= 600;
  const fr = language === 'fr';
  const w = SIGN_IN_TEXT[fr ? 'fr' : 'en'];
  const hospital = useHospitalIdentity();
  const [busy, setBusy] = useState<'form' | 'web' | null>(null);
  /** One sign-in at a time, also for two taps before the page is drawn again. */
  const running = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [staffId, setStaffId] = useState('');
  const [setUp, setSetUp] = useState<SetUp | null>(null);
  const demo = useDemo();
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  // Demo mode: one choice per role, then the same PIN set-up and home as a normal sign-in.
  async function tryDemo(role: string) {
    if (running.current) return;
    running.current = true;
    setDemoBusy(role);
    setDemoError(null);
    try {
      const staffRole = await demoStaffSignIn(role);
      router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(staffRole) } } as never);
    } catch {
      setDemoError(g.demoFailed);
      AccessibilityInfo.announceForAccessibility(g.demoFailed);
    } finally {
      running.current = false;
      setDemoBusy(null);
    }
  }

  function say(text: string | null) {
    setError(text);
    if (text) AccessibilityInfo.announceForAccessibility(text);
  }
  const enter = () => router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(null) } } as never);

  /** Goes on after an answer of the hospital: in, or to the new password and PIN. */
  function go(r: HereResult) {
    if (r.step === 'done') { enter(); return; }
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
  const openWebPage = () => run('web', async () => { await openStaffSession(fr ? 'fr' : 'en'); enter(); });

  const form = setUp ? (
    <SetUpForm key={setUp.step} step={setUp.step} pinLength={setUp.pinLength} errors={setUp.errors} busy={busy === 'form'} message={error}
      onStartAgain={() => { setSetUp(null); setError(null); }}
      onSubmit={(v) => run('form', async () => go(await continueSetUp({
        newPin: v.new_pin, newPin2: v.new_pin2, ...(setUp.step === 'first' ? { newPassword: v.new_password, newPassword2: v.new_password2 } : null),
      })))} />
  ) : (
    <>
      <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy} style={{ fontSize: 20, lineHeight: 26 }}>{g.staffSignIn}</AppText>
      <AppText variant="secondary" color={palette.slate}>{w.intro}</AppText>
      <SignInForm staffId={staffId} onStaffId={setStaffId} busy={busy === 'form'} disabled={busy === 'web' || demoBusy !== null} message={error} onMessage={say}
        onSubmit={(v) => run('form', async () => go(await signInHere({ ...v, language: fr ? 'fr' : 'en' })))} />
      <Pressable accessibilityRole="button" accessibilityLabel={w.webPage} accessibilityState={{ disabled: busy !== null || demoBusy !== null, busy: busy === 'web' }} disabled={busy !== null || demoBusy !== null}
        onPress={() => { haptic('tap'); void openWebPage(); }}
        style={({ pressed }) => ({ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space(2), opacity: pressed ? 0.7 : 1 })}>
        <Icon name="globe" size={18} color={palette.clinicalNavy} />
        <AppText variant="secondary" weight="semibold" color={palette.clinicalNavy} style={{ flexShrink: 1, textDecorationLine: 'underline' }}>{busy === 'web' ? w.opening : w.webPage}</AppText>
      </Pressable>
      {demo.enabled && demo.roles.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(4) }}>
          <DemoLoginSelect roles={demo.roles.map((r) => ({ role: r.role, label: (g.demoRoles as Record<string, string>)[r.role] ?? r.label }))} busy={demoBusy} error={demoError} onPick={(role) => { void tryDemo(role); }} />
        </View>
      ) : null}
    </>
  );

  // The drawing's sign-in: a dark-blue head with the seal and the hospital, then the page on the light ground.
  return (
    <DarkTopBar.Provider value>
      <Screen padded={false} avoidKeyboard>
        <View style={{ backgroundColor: palette.clinicalNavy, paddingHorizontal: 16, paddingTop: tablet ? 40 : 20, paddingBottom: tablet ? 32 : 16, alignItems: 'center', gap: 4 }}>
          <HospitalSeal size={tablet ? 120 : 88} white />
          <AppText center weight="bold" color={palette.white} style={{ fontSize: 24, lineHeight: 32, letterSpacing: 1.4 }}>MEDICURIA</AppText>
          {hospital.name ? <AppText center color={palette.white} style={{ fontSize: 14, lineHeight: 20 }}>{[hospital.name, hospital.city].filter(Boolean).join(', ')}</AppText> : null}
          <AppText center color={palette.white} style={{ fontSize: 14, lineHeight: 20 }}>{fr ? 'L’intelligence médicale africaine synchronisée' : 'Africa medical intelligence synchronized'}</AppText>
        </View>
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1, paddingHorizontal: 14, paddingVertical: 12 }}>
          <Card>{form}</Card>
          <Credit />
        </View>
      </Screen>
    </DarkTopBar.Provider>
  );
}
