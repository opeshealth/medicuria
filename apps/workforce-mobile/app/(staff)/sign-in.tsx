import React, { useState } from 'react';
import { AccessibilityInfo, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Screen } from '../../src/components';
import { DarkTopBar } from '../../src/components/Screen';
import { Card, Credit, Vb } from '../../src/drawn/ui';
import { Note } from '../../src/drawn/parts';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { openStaffSession, signInWords } from '../../src/medicuria/staffSession';
import { staffHome } from '../../src/shell';
import { HospitalSeal } from '../../src/hospital/HospitalSeal';
import { useHospitalIdentity } from '../../src/hospital/identity';
import { useT as useG9 } from '../../src/i18n/g9';
import { useDemo } from '../../src/demo/useDemo';
import { demoStaffSignIn } from '../../src/demo/api';
import { DemoRoleButtons } from '../../src/demo/DemoRoleButtons';

/** Sign-in page of the staff phone drawing; it opens the Medicuria sign-in page in the system browser, then the drawn desk choice (desk/workspace.tsx). */
export default function StaffSignIn() {
  const router = useRouter();
  const { palette, language } = useA11y();
  const g = useG9();
  const tablet = useWindowDimensions().width >= 768;
  const fr = language === 'fr';
  const hospital = useHospitalIdentity();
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

  const ready = !busy;

  /** Opens Medicuria's own sign-in page (staff ID with password or PIN, and any second step) in the system browser. */
  async function submit() {
    if (!ready) return;
    setBusy(true);
    setError(null);
    try {
      await openStaffSession(fr ? 'fr' : 'en');
      router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(null) } } as never);
    } catch (e) {
      const msg = signInWords(e, fr);
      setError(msg);
      if (msg) AccessibilityInfo.announceForAccessibility(msg);
    } finally {
      setBusy(false);
    }
  }

  // The drawing's sign-in: a dark-blue head with the seal and the hospital, then the page on the light ground.
  const card = (
    <>
      <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy} style={{ fontSize: 20, lineHeight: 26 }}>{g.staffSignIn}</AppText>
      <AppText color={palette.slate} style={{ fontSize: 14, lineHeight: 21 }}>
        {fr ? 'La page de connexion sécurisée de votre établissement s’ouvre. Entrez votre ID du personnel ou votre e-mail, puis votre mot de passe ou code PIN.'
          : 'Your hospital’s secure sign-in page opens. Enter your staff ID or e-mail, then your password or PIN.'}
      </AppText>

      {error ? <Note tone="bad" text={error} /> : null}

      <Vb go icon="check" label={busy ? (fr ? 'Ouverture…' : 'Opening…') : g.signIn} disabled={!ready} onPress={() => { void submit(); }} />
      {demoChoices.length > 0 ? (
        <View style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(4) }}>
          <DemoRoleButtons title={g.demoTitle} body={g.demoBody} roles={demoChoices} names={g.demoRoles} a11yLabel={g.demoAs}
            busy={demoBusy} error={demoError} onPick={tryDemo} />
        </View>
      ) : null}
    </>
  );

  return (
    <DarkTopBar.Provider value>
      <Screen padded={false}>
        <View style={{ backgroundColor: palette.clinicalNavy, paddingHorizontal: 16, paddingTop: tablet ? 40 : 20, paddingBottom: tablet ? 32 : 16, alignItems: 'center', gap: 4 }}>
          <HospitalSeal size={tablet ? 120 : 88} white />
          <AppText center weight="bold" color={palette.white} style={{ fontSize: 24, lineHeight: 32, letterSpacing: 1.4 }}>MEDICURIA</AppText>
          {hospital.name ? <AppText center color={palette.white} style={{ fontSize: 14, lineHeight: 20 }}>{[hospital.name, hospital.city].filter(Boolean).join(', ')}</AppText> : null}
          <AppText center color={palette.white} style={{ fontSize: 14, lineHeight: 20 }}>{fr ? 'L’intelligence médicale africaine synchronisée' : 'Africa medical intelligence synchronized'}</AppText>
        </View>
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', flexGrow: 1, paddingHorizontal: 14, paddingVertical: 12 }}>
          <Card>{card}</Card>
          <Credit />
        </View>
      </Screen>
    </DarkTopBar.Provider>
  );
}
