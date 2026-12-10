import React, { useRef, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Image, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, type } from '../../src/theme';
import { signIn, TwoFactorRequired } from '../../src/staff/api';
import { ApiError } from '../../src/api/client';
import { setStaffSession, staffHome, asStaffRole, signOut } from '../../src/shell';
import { useT as useG9 } from '../../src/i18n/g9';
import { useDemo } from '../../src/demo/useDemo';
import { demoPatientSignIn, demoStaffSignIn } from '../../src/demo/api';
import { DemoRoleButtons } from '../../src/demo/DemoRoleButtons';

/** StaffSignIn design: navy console, hero line on the left (tablet), Glacier card with seal, 6-box two-step code. */
export default function StaffSignIn() {
  const router = useRouter();
  const { palette, textScale, highContrast } = useA11y();
  const g = useG9();
  const tablet = useWindowDimensions().width >= 768;
  const codeRef = useRef<React.ElementRef<typeof TextInput>>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [step, setStep] = useState<'password' | 'code'>('password');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const demo = useDemo();
  const [demoBusy, setDemoBusy] = useState<string | null>(null);
  const [demoError, setDemoError] = useState<string | null>(null);

  // Demo mode: one tap per role, then the same PIN set-up and home as a normal sign-in.
  async function tryDemo(role: string) {
    if (demoBusy) return;
    setDemoBusy(role);
    setDemoError(null);
    try {
      if (role === 'patient') {
        await demoPatientSignIn();
        router.replace('/' as never);
        return;
      }
      const staffRole = await demoStaffSignIn(role);
      router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(staffRole) } } as never);
    } catch {
      setDemoError(g.demoFailed);
      AccessibilityInfo.announceForAccessibility(g.demoFailed);
    } finally {
      setDemoBusy(null);
    }
  }

  /** Server roles (every staff console) plus the patient account, so one tap can sign in as each app user. */
  const demoChoices = demo.enabled
    ? [...demo.roles.filter((r) => r.role !== 'patient'), { role: 'patient', label: g.demoRoles.patient ?? 'Patient' }]
    : [];

  const input = [styles.input, { paddingHorizontal: space(4), fontSize: type.body * textScale, borderColor: highContrast ? palette.slate : palette.silverMist, color: palette.nightNavy, backgroundColor: palette.white }];
  const ready = !busy && !!email && !!password && (step !== 'code' || code.length === 6);

  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const res = await signIn(email.trim(), password, step === 'code' ? code.trim() : undefined);
      const role = asStaffRole(res.role);
      if (!role) {
        await signOut();
        throw new ApiError(403, g.roleWeb);
      }
      setStaffSession(role, res.name, res.id);
      // Choose the app-lock PIN straight away (entered twice), then go to the role's home.
      router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(role) } } as never);
    } catch (e) {
      if (e instanceof TwoFactorRequired) {
        setStep('code');
        AccessibilityInfo.announceForAccessibility(g.codePrompt);
      } else {
        // Server messages are already user-facing (wrong code, expired step, role must use the web, set up 2-step first).
        const server = e instanceof ApiError ? ((e.data as { error?: { code?: string; message?: string } } | undefined)?.error ?? (e.status === 403 && !e.data ? { message: e.message } : undefined)) : undefined;
        if (server?.code === 'challenge_expired') { setStep('password'); setCode(''); }
        const msg = server?.message ?? (step === 'code' ? g.codeInvalid : g.signInFailed);
        setError(msg);
        AccessibilityInfo.announceForAccessibility(msg);
      }
    } finally {
      setBusy(false);
    }
  }

  const digits = Array.from({ length: 6 }, (_, i) => code[i] ?? '');
  const field = (label: string, id: string, el: React.ReactNode) => (
    <View style={{ gap: space(1.5) }}>
      <AppText variant="secondary" weight="semibold" color={palette.slate} nativeID={id}>{label}</AppText>
      {el}
    </View>
  );

  const card = (
    <View style={[styles.card, { backgroundColor: highContrast ? palette.white : palette.glacier, width: tablet ? 440 : '100%' }]}>
      <Image source={require('../../assets/medicuria-seal.png')} style={{ width: 84, height: 84, alignSelf: 'center' }} resizeMode="contain" accessible accessibilityLabel="Medicuria" />
      <AppText variant="title" accessibilityRole="header">{step === 'code' ? g.twoStepTitle : g.staffSignIn}</AppText>

      {step === 'password' ? (
        <>
          {field(g.email, 'lbl-email', (
            <TextInput style={input} value={email} onChangeText={setEmail} autoCapitalize="none" autoComplete="username"
              textContentType="username" accessibilityLabel={g.email} accessibilityLabelledBy="lbl-email" />
          ))}
          {field(g.password, 'lbl-password', (
            <TextInput style={input} value={password} onChangeText={setPassword} secureTextEntry autoComplete="password" textContentType="password"
              accessibilityLabel={g.password} accessibilityLabelledBy="lbl-password" onSubmitEditing={submit} />
          ))}
        </>
      ) : (
        <>
          <AppText color={palette.slate} style={{ fontSize: 15 * textScale }}>
            {g.signedInAs} <AppText weight="bold" color={palette.clinicalNavy} style={{ fontSize: 15 * textScale }}>{email.trim()}</AppText>. {g.codeTail}
          </AppText>
          <Pressable accessible={false} onPress={() => codeRef.current?.focus()} style={styles.digits}>
            {digits.map((d, i) => (
              <View key={i} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
                style={[styles.digit, { borderColor: i === Math.min(code.length, 5) ? palette.techBlue : palette.silverMist, backgroundColor: palette.white }]}>
                <AppText variant="title" color={palette.clinicalNavy}>{d}</AppText>
              </View>
            ))}
            <TextInput
              ref={codeRef}
              autoFocus
              value={code}
              onChangeText={(v) => setCode(v.replace(/\D/g, '').slice(0, 6))}
              keyboardType="number-pad"
              autoComplete="one-time-code"
              textContentType="oneTimeCode"
              maxLength={6}
              caretHidden
              accessibilityLabel={`${g.codeGroup}. ${code.split('').join(' ')}`}
              style={styles.hiddenInput}
            />
          </Pressable>
        </>
      )}

      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={step === 'code' ? g.verifyOpen : g.signIn}
        accessibilityState={{ disabled: !ready, busy }}
        disabled={!ready}
        onPress={submit}
        style={({ pressed }) => [styles.cta, { backgroundColor: pressed ? palette.imperial : highContrast ? '#000000' : palette.clinicalNavy, opacity: ready || busy ? 1 : 0.5 }]}
      >
        {busy ? <ActivityIndicator color={palette.white} /> : (
          <AppText weight="semibold" color={palette.white} style={{ fontSize: 17 * textScale }}>{step === 'code' ? g.verifyOpen : g.signIn}</AppText>
        )}
      </Pressable>
      {step === 'password' && demoChoices.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(4) }}>
          <DemoRoleButtons title={g.demoTitle} body={g.demoBody} roles={demoChoices} names={g.demoRoles} a11yLabel={g.demoAs}
            busy={demoBusy} error={demoError} onPick={tryDemo} />
        </View>
      ) : null}
      {step === 'code' ? (
        <Button label={g.back} variant="secondary" accessibilityLabel={g.backA11y} onPress={() => { setStep('password'); setCode(''); setError(null); }} />
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: highContrast ? '#000000' : palette.clinicalNavy }}>
      <Screen dark style={{ justifyContent: "center" }}>
        <Watermark opacity={0.05} size={tablet ? 520 : 280} offset={0} />
        <View style={tablet ? styles.split : { gap: space(6) }}>
          <View style={{ flex: tablet ? 1 : undefined, gap: 14 }}>
            <AppText variant="caption" color={highContrast ? '#FFFFFF' : palette.cyan} style={{ letterSpacing: 2.6, textTransform: 'uppercase' }}>{g.brand}</AppText>
            <AppText inverse weight="bold" style={{ fontSize: (tablet ? 38 : 28) * textScale, lineHeight: (tablet ? 42 : 32) * textScale }}>
              {g.heroLine1}{'\n'}{g.heroLine2}
            </AppText>
          </View>
          {card}
        </View>
      </Screen>
    </View>
  );
}

const styles = StyleSheet.create({
  input: { minHeight: 56, borderWidth: 2, borderRadius: 14 },
  card: { borderRadius: 28, padding: 32, gap: 16 },
  split: { flexDirection: 'row', alignItems: 'center', gap: 40, paddingHorizontal: 36 },
  digits: { flexDirection: 'row', gap: 8 },
  digit: { flex: 1, height: 58, borderRadius: 14, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  hiddenInput: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: 0.02, color: 'transparent', minHeight: minTarget },
  cta: { height: 56, minHeight: minTarget, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
