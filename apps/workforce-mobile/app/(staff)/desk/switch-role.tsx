/** "Switch role", from the menu, for the hospital's reviewer accounts only: opens the pages of another job without typing the PIN again. */
import React, { useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { Redirect, Stack, useRouter } from 'expo-router';
import { AppText, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { DemoLoginSelect } from '../../../src/demo/DemoLoginSelect';
import { Card, Vb } from '../../../src/drawn/ui';
import { jobTitle } from '../../../src/medicuria/jobs';
import { signInWords } from '../../../src/medicuria/staffSession';
import { SWITCH_JOBS, switchRole } from '../../../src/medicuria/switchRole';
import { SignInError } from '../../../src/medicuria/signIn';
import { SPEC, tr } from '../../../src/drawn/spec';
import { getSession, staffHome, useSession } from '../../../src/shell';
import { space } from '../../../src/theme';

export default function SwitchRole() {
  const { language, palette } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en', fr = lang === 'fr';
  const router = useRouter();
  const { owner, job, desk } = useSession();
  const running = useRef(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!owner && !busy) return <Redirect href={'/(staff)/desk' as never} />;

  /** What the hospital answered, in words: here nobody typed a PIN, so a refusal is never about one. */
  const words = (e: unknown) => {
    const code = e instanceof SignInError ? e.code : '';
    if (code === 'expired' || code === 'no_access') return fr ? 'Votre connexion ne permet plus de changer de rôle. Déconnectez-vous, puis reconnectez-vous avec votre code PIN.' : 'Your sign-in no longer allows a change of role. Sign out, then sign in again with your PIN.';
    return signInWords(e, fr);
  };
  async function open(role: string | null) {
    if (running.current) return;
    running.current = true;
    setBusy(role ?? 'own');
    setError(null);
    try {
      if (!(await switchRole(role))) return;
      if (router.canDismiss()) router.dismissAll();
      router.replace(staffHome(getSession().role) as never);
    } catch (e) {
      const text = words(e);
      setError(text);
      if (text) AccessibilityInfo.announceForAccessibility(text);
    } finally {
      running.current = false;
      setBusy(null);
    }
  }
  const now = jobTitle(job, desk) ?? (desk && SPEC.desks[desk] ? SPEC.desks[desk].name : null);
  return (
    <Screen>
      <Stack.Screen options={{ title: fr ? 'Changer de rôle' : 'Switch role' }} />
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: space(4) }}>
        <View style={{ gap: space(1) }}>
          <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22, lineHeight: 28 }} color={palette.nightNavy}>{fr ? 'Changer de rôle' : 'Switch role'}</AppText>
          {now ? <AppText variant="secondary" color={palette.slate}>{`${fr ? 'Rôle ouvert' : 'Open now'} : ${tr(now, language)}`.replace(' :', fr ? ' :' : ':')}</AppText> : null}
        </View>
        <Card>
          <DemoLoginSelect roles={SWITCH_JOBS.map((j) => ({ role: j.role, label: j[lang] }))} busy={busy === 'own' ? null : busy} error={error} go={fr ? 'Ouvrir' : 'Open'} onPick={(role) => { void open(role); }} />
        </Card>
        {owner && job !== owner.job ? <Vb alone icon="user" label={fr ? 'Mon propre compte' : 'My own account'} disabled={busy !== null} onPress={() => { void open(null); }} /> : null}
        <Vb alone icon="back" label={fr ? 'Retour' : 'Back'} disabled={busy !== null} onPress={() => { if (router.canGoBack()) router.back(); else router.replace('/(staff)/desk' as never); }} />
      </View>
    </Screen>
  );
}
