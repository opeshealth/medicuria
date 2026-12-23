import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen } from '../src/components';
import { useA11y } from '../src/a11y/A11yProvider';
import { space } from '../src/theme';
import { getToken } from '../src/api/client';
import { demoStaffSignIn, getDemo, type DemoInfo } from '../src/demo/api';
import { DemoLoginSelect } from '../src/demo/DemoLoginSelect';
import { isLocked, staffHome, useSession } from '../src/shell';
import { HospitalSeal } from '../src/hospital/HospitalSeal';
import { useHospitalIdentity } from '../src/hospital/identity';

/** One login screen: pick a staff role or kiosk, then sign in. Patient sign-in lives in the Medicuria patient app. */
export default function Login() {
  const router = useRouter();
  const { language, mood, highContrast } = useA11y();
  // The page is navy only outside daylight and high contrast (Screen): the words follow it, or they are white on white.
  const onNavy = mood !== 'daylight' && !highContrast;
  const fr = language === 'fr';
  const { kind, role } = useSession();
  const hospital = useHospitalIdentity();
  const [demo, setDemo] = useState<DemoInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!kind) return;
    getToken().then((tok) => {
      // A locked app goes to its PIN first (StartLock).
      if (!tok || isLocked()) return;
      if (kind === 'staff') router.replace(staffHome(role) as never);
    });
  }, [kind, role, router]);

  useEffect(() => {
    getDemo().then(setDemo).catch(() => setDemo({ enabled: false, roles: [] }));
  }, []);

  async function tryDemo(r: string) {
    if (busy) return;
    setBusy(r);
    setError(null);
    try {
      if (r === 'kiosk') {
        router.replace('/kiosk' as never);
        return;
      }
      const staffRole = await demoStaffSignIn(r);
      router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(staffRole) } } as never);
    } catch {
      setError(fr ? 'Connexion par poste indisponible.' : 'Job sign-in unavailable.');
      AccessibilityInfo.announceForAccessibility(fr ? 'Connexion par poste indisponible.' : 'Job sign-in unavailable.');
    } finally {
      setBusy(null);
    }
  }

  const demoRoles = demo?.enabled ? demo.roles.filter((r) => r.role !== 'patient') : [];

  return (
    <Screen dark style={{ justifyContent: 'center', alignItems: 'center' }}>
      <HospitalSeal size={120} white />
      <AppText variant="title" inverse={onNavy} center>{hospital.name ?? 'Medicuria'}</AppText>
      <AppText inverse={onNavy} center>{fr ? 'Qui êtes-vous ?' : 'Who are you?'}</AppText>
      <View style={{ width: '100%', maxWidth: 420, gap: space(3), marginTop: space(4) }}>
        <Button label={fr ? 'Je suis membre du personnel' : "I'm staff"} onPress={() => router.push('/(staff)/sign-in' as never)} />
        <Button variant="secondary" label={fr ? 'Mode kiosque (accueil)' : 'Kiosk mode (front desk)'} onPress={() => router.push('/kiosk' as never)} />
        {demoRoles.length > 0 ? (
          <DemoLoginSelect dark roles={demoRoles} busy={busy} error={error} onPick={(r) => { void tryDemo(r); }} />
        ) : null}
      </View>
    </Screen>
  );
}
