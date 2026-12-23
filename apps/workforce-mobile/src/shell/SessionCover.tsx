/**
 * The sign-in ran out. The page below keeps everything typed on it; this cover hides it until the same person signs in again.
 * Someone else can sign in too: the earlier person's session and drafts are then cleared from this phone first.
 */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, BackHandler, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { HospitalSeal } from '../hospital/HospitalSeal';
import { openStaffSession, signInWords } from '../medicuria/staffSession';
import { isLocked, setLocked } from './locked';
import { signOut, useSession } from './session';
import { staffHome } from './routes';

export function SessionCover() {
  const { expired, name } = useSession();
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const title = fr ? 'Reconnectez-vous' : 'Sign in again';
  useEffect(() => {
    if (!expired) return;
    AccessibilityInfo.announceForAccessibility(title);
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, [expired, title]);
  if (!expired) return null;

  const again = async () => {
    if (busy) return;
    setBusy(true); setError(null);
    try {
      if (await openStaffSession(fr ? 'fr' : 'en') === 'new') {
        setLocked(false);
        router.dismissAll();
        router.replace({ pathname: '/lock', params: { setup: '1', next: staffHome(null) } } as never);
      } else if (isLocked()) {
        // They have just signed in: the PIN is not asked on top of it.
        setLocked(false);
        if (router.canGoBack()) router.back(); else router.replace(staffHome(null) as never);
      }
    } catch (e) { setError(signInWords(e, fr)); } finally { setBusy(false); }
  };
  const leave = async () => { await signOut({ told: true }); setLocked(false); router.dismissAll(); router.replace('/' as never); };

  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <Screen style={{ justifyContent: 'center' }}>
        <View style={{ width: '100%', maxWidth: 440, alignSelf: 'center', gap: space(4) }}>
          <HospitalSeal size={84} />
          <AppText variant="title" center accessibilityRole="header">{title}</AppText>
          <AppText center color={palette.slate}>
            {(name ? `${name}. ` : '') + (fr ? 'Votre session a pris fin. Votre page et ce que vous avez saisi sont gardés.' : 'Your session has ended. Your page and what you typed are kept.')}
          </AppText>
          {error ? <AppText center accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
          <Button label={title} loading={busy} onPress={() => { void again(); }} />
          <Button variant="secondary" disabled={busy} label={fr ? 'Se déconnecter et effacer ma saisie' : 'Sign out and clear what I typed'} onPress={() => { void leave(); }} />
        </View>
      </Screen>
    </View>
  );
}
