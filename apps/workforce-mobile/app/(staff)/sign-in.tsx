import React, { useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Image, Pressable, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, type, colors } from '../../src/theme';
import { setToken } from '../../src/api/client';
import { medicuriaSignIn, SignInError } from '../../src/medicuria/signIn';
import { nativeSignInDeps } from '../../src/medicuria/native';
import { setOfflineToken } from '../../src/offline/runtime';
import { DEMO_LABELS, DEMO_LABELS_FR } from '../../src/medicuria/demoAccounts';
import { setStaffSession, staffHome, type StaffRole } from '../../src/shell';
import { useT as useG9 } from '../../src/i18n/g9';
import { useDemo } from '../../src/demo/useDemo';
import { demoStaffSignIn } from '../../src/demo/api';
import { DemoRoleButtons } from '../../src/demo/DemoRoleButtons';

/** StaffSignIn design: navy console, hero line on the left (tablet), Glacier card with seal, Medicuria sign-in page in the system browser, then the desk choice. */
export default function StaffSignIn() {
  const router = useRouter();
  const { palette, textScale, highContrast, language } = useA11y();
  const g = useG9();
  const tablet = useWindowDimensions().width >= 768;
  const fr = language === 'fr';
  const [staffId, setStaffId] = useState('');
  const [step, setStep] = useState<'signin' | 'role'>('signin');
  const [pending, setPending] = useState<{ token: string; sub: string; offlineToken: string | null } | null>(null);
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
  const demoChoices = demo.enabled ? demo.roles : [];

  const input = [styles.input, { paddingHorizontal: space(4), fontSize: type.body * textScale, borderColor: highContrast ? palette.slate : palette.silverMist, color: palette.nightNavy, backgroundColor: palette.white }];
  const ready = !busy;

  /** Opens Medicuria's own sign-in page (staff ID with password or PIN, and any second step) in the system browser. */
  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      const s = await medicuriaSignIn(nativeSignInDeps, staffId.trim() || undefined);
      setPending({ token: s.token, sub: s.sub, offlineToken: s.offlineToken });
      setStep('role');
      AccessibilityInfo.announceForAccessibility(fr ? 'Choisissez votre poste' : 'Choose your desk');
    } catch (e) {
      const code = e instanceof SignInError ? e.code : 'failed';
      const msg = code === 'cancelled' ? null
        : code === 'no_mobile_access' ? (fr ? "Ce compte n'a pas accès à l'application mobile." : 'This account has no access to the mobile app.')
        : code === 'not_configured' ? (fr ? "L'application n'est pas configurée pour Medicuria." : 'This app is not set up for Medicuria.')
        : g.signInFailed;
      setError(msg);
      if (msg) AccessibilityInfo.announceForAccessibility(msg);
    } finally {
      setBusy(false);
    }
  }

  /** The desk only chooses the menu and home screen; every service still checks the person's own permissions. */
  async function chooseDesk(role: StaffRole) {
    if (!pending) return;
    await setToken(pending.token);
    await setOfflineToken(pending.offlineToken);
    setStaffSession(role, staffId.trim() || pending.sub, pending.sub);
    router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(role) } } as never);
  }

  const field = (label: string, id: string, el: React.ReactNode) => (
    <View style={{ gap: space(1.5) }}>
      <AppText variant="secondary" weight="semibold" color={palette.slate} nativeID={id}>{label}</AppText>
      {el}
    </View>
  );

  const card = (
    <View style={[styles.card, { backgroundColor: highContrast ? palette.white : palette.glacier, width: tablet ? 440 : '100%' }]}>
      <Image source={require('../../assets/medicuria-seal.png')} style={{ width: 84, height: 84, alignSelf: 'center' }} resizeMode="contain" accessible accessibilityLabel="Medicuria" />
      <AppText variant="title" accessibilityRole="header">{step === 'role' ? (fr ? 'Votre poste' : 'Your desk') : g.staffSignIn}</AppText>

      {step === 'signin' ? (
        <>
          {field(fr ? 'ID du personnel (facultatif)' : 'Staff ID (optional)', 'lbl-staffid', (
            <TextInput style={input} value={staffId} onChangeText={setStaffId} autoCapitalize="characters" autoComplete="username"
              textContentType="username" accessibilityLabel={fr ? 'ID du personnel' : 'Staff ID'} accessibilityLabelledBy="lbl-staffid" onSubmitEditing={submit} />
          ))}
          <AppText color={palette.slate} style={{ fontSize: type.body * textScale }}>
            {fr ? 'Votre mot de passe ou code PIN se saisit sur la page de connexion sécurisée de Medicuria.' : "You enter your password or PIN on Medicuria's secure sign-in page."}
          </AppText>
        </>
      ) : (
        <View style={{ gap: space(2) }}>
          {(Object.keys(DEMO_LABELS) as StaffRole[]).map((r) => (
            <Button key={r} label={fr ? DEMO_LABELS_FR[r] : DEMO_LABELS[r]} variant="secondary" onPress={() => void chooseDesk(r)} />
          ))}
        </View>
      )}

      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}

      {step === 'signin' ? <Pressable
        accessibilityRole="button"
        accessibilityLabel={g.signIn}
        accessibilityState={{ disabled: !ready, busy }}
        disabled={!ready}
        onPress={submit}
        style={({ pressed }) => [styles.cta, { backgroundColor: pressed ? palette.imperial : highContrast ? colors.ink : palette.clinicalNavy, opacity: ready || busy ? 1 : 0.5 }]}
      >
        {busy ? <ActivityIndicator color={palette.white} /> : (
          <AppText weight="semibold" color={palette.white} style={{ fontSize: type.body * textScale }}>{g.signIn}</AppText>
        )}
      </Pressable> : null}
      {step === 'signin' && demoChoices.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(4) }}>
          <DemoRoleButtons title={g.demoTitle} body={g.demoBody} roles={demoChoices} names={g.demoRoles} a11yLabel={g.demoAs}
            busy={demoBusy} error={demoError} onPick={tryDemo} />
        </View>
      ) : null}
      {step === 'role' ? (
        <Button label={g.back} variant="secondary" accessibilityLabel={g.backA11y} onPress={() => { setStep('signin'); setPending(null); setError(null); }} />
      ) : null}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: highContrast ? colors.ink : palette.clinicalNavy }}>
      <Screen dark style={{ justifyContent: "center" }}>
        <Watermark opacity={0.05} size={tablet ? 520 : 280} offset={0} />
        <View style={tablet ? styles.split : { gap: space(6) }}>
          <View style={{ flex: tablet ? 1 : undefined, gap: 14 }}>
            <AppText variant="caption" color={highContrast ? colors.white : palette.cyan} style={{ letterSpacing: 2.6, textTransform: 'uppercase' }}>{g.brand}</AppText>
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
  cta: { height: 56, minHeight: minTarget, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
