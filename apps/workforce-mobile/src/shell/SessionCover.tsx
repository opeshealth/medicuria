/**
 * The sign-in ran out. The page below keeps everything typed on it; this cover hides it and asks for the same person's PIN, then the page goes on.
 * Somebody else signs this person out first: their session and drafts are then cleared from this phone.
 */
import React, { useEffect } from 'react';
import { AccessibilityInfo, Alert, BackHandler, StyleSheet, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useA11y } from '../a11y/A11yProvider';
import { UnlockPage } from '../signin/UnlockPage';
import { setLocked } from './locked';
import { askSignOut, getSession, useSession } from './session';
import { staffHome } from './routes';

export function SessionCover() {
  const { expired } = useSession();
  return expired ? <Cover /> : null;
}

/** Covers the page when the session ended; the page stays as it was under it. */
function Cover() {
  const { language } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const onLockPage = (useSegments() as readonly string[])[0] === 'lock';
  const note = fr ? 'Session terminée. Votre page est gardée.' : 'Session ended. Your page is kept.';
  useEffect(() => {
    AccessibilityInfo.announceForAccessibility(note);
    const back = BackHandler.addEventListener('hardwareBackPress', () => true);
    return () => back.remove();
  }, [note]);
  /** The open page goes with the person, so that is said before they leave it. */
  const ask = async () => {
    const go = await new Promise<boolean>((answer) => Alert.alert(fr ? 'Se déconnecter ?' : 'Sign out?', fr ? 'Ce que vous avez saisi sur cette page sera effacé.' : 'What you typed on this page will be cleared.', [
      { text: fr ? 'Revenir' : 'Go back', style: 'cancel', onPress: () => answer(false) },
      { text: fr ? 'Se déconnecter' : 'Sign out', style: 'destructive', onPress: () => answer(true) },
    ], { cancelable: false }));
    return go && askSignOut();
  };
  return (
    <View style={StyleSheet.absoluteFill} accessibilityViewIsModal>
      <UnlockPage note={note} askSignOut={ask}
        onIn={() => {
          setLocked(false);
          // The app was locked as well: the PIN just given counts for both.
          if (!onLockPage) return;
          if (router.canGoBack()) router.back(); else router.replace(staffHome(getSession().role) as never);
        }}
        onOut={(message) => {
          setLocked(false);
          if (message) Alert.alert(fr ? 'Déconnecté' : 'Signed out', message);
          if (router.canDismiss()) router.dismissAll();
          router.replace('/' as never);
        }} />
    </View>
  );
}
