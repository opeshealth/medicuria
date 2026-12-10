import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Image, Pressable, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen } from '../src/components';
import { useA11y } from '../src/a11y/A11yProvider';
import { space } from '../src/theme';
import { getToken } from '../src/api/client';
import { demoStaffSignIn, getDemo, type DemoInfo } from '../src/demo/api';
import { asStaffRole, staffHome, useSession } from '../src/shell';
import { setLocked } from '../src/shell/IdleLock';

/** One login screen: pick a staff role or kiosk, then sign in. Patient sign-in lives in the Medicuria patient app. */
export default function Login() {
  const router = useRouter();
  const { language } = useA11y();
  const fr = language === 'fr';
  const { kind, role } = useSession();
  const [demo, setDemo] = useState<DemoInfo | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!kind) return;
    getToken().then((tok) => {
      if (!tok) return;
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
      setError(fr ? 'Connexion de démonstration indisponible.' : 'Demo sign-in unavailable.');
      AccessibilityInfo.announceForAccessibility(fr ? 'Connexion de démonstration indisponible.' : 'Demo sign-in unavailable.');
    } finally {
      setBusy(null);
    }
  }

  const demoRoles = demo?.enabled ? demo.roles : [];

  return (
    <Screen dark style={{ justifyContent: 'center', alignItems: 'center' }}>
      <Image
        source={require('../assets/medicuria-seal-white.png')}
        style={{ width: 120, height: 120 }}
        resizeMode="contain"
        accessibilityIgnoresInvertColors
        accessible
        accessibilityLabel="Medicuria"
      />
      <AppText variant="title" inverse center>Medicuria</AppText>
      <AppText inverse center>{fr ? 'Qui êtes-vous ?' : 'Who are you?'}</AppText>
      <View style={{ width: '100%', maxWidth: 420, gap: space(3) }}>
        {demo?.enabled ? (
          <>
            {demoRoles.filter((r) => r.role !== 'patient').map((r) => (
              <Button key={r.role} label={r.label} onPress={() => tryDemo(r.role)} loading={busy === r.role} disabled={!!busy} />
            ))}
            <Button variant="secondary" label={fr ? 'Mode kiosque (accueil)' : 'Kiosk mode (front desk)'} onPress={() => tryDemo('kiosk')} loading={busy === 'kiosk'} disabled={!!busy} />
            {error ? <AppText color="#FCA5A5" center>{error}</AppText> : null}
          </>
        ) : (
          <>
            <Button label={fr ? 'Je suis membre du personnel' : "I'm staff"} onPress={() => router.push('/(staff)/sign-in' as never)} />
            <Button variant="secondary" label={fr ? 'Mode kiosque (accueil)' : 'Kiosk mode (front desk)'} onPress={() => router.push('/kiosk' as never)} />
          </>
        )}
      </View>
    </Screen>
  );
}
