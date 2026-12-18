/**
 * Desk home of the staff phone drawing (22-staff-phone-app.html). The home hero (.uxhero.lux) is PARKED by the owner
 * (17/12/2026): a plain header is shown instead, with no artwork, chart or glance figures. Then the paused form card,
 * the desk's main jobs (bottom bar of the drawing), and every menu section of the desk.
 */
import React, { useEffect } from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { AppText, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useSession } from '../../../src/shell';
import { space } from '../../../src/theme';
import { SPEC, deskFor, screenOf, sid, tr } from '../../../src/drawn/spec';
import { iconFor } from '../../../src/drawn/icons';
import { ButtonGrid, Card, MenuGroup, NotConnected } from '../../../src/drawn/ui';
import { discardPausedForm, hydratePausedForm, usePausedForm } from '../../../src/drawn/paused';
import { useOpenDrawn } from '../../../src/drawn/useOpenDrawn';

export default function DeskHome() {
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const session = useSession();
  const router = useRouter();
  const desk = deskFor(session.role);
  const paused = usePausedForm();
  const open = useOpenDrawn(desk);
  useEffect(() => { void hydratePausedForm(session.id); }, [session.id]);

  if (!desk) {
    return (
      <Screen>
        <Stack.Screen options={{ title: 'Medicuria' }} />
        <NotConnected reason={fr ? 'aucun poste n’est défini pour ce compte' : 'no desk is set for this account'} />
      </Screen>
    );
  }
  const d = SPEC.desks[desk];
  const label = (n: string) => tr(screenOf(desk, sid(n))?.title ?? n, language);
  const today = new Intl.DateTimeFormat(fr ? 'fr-FR' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
  const rows = (list: string[]) => list.filter((n) => screenOf(desk, sid(n)) || sid(n).startsWith('w-')).map((n) => ({ key: n, label: label(n), icon: iconFor(screenOf(desk, sid(n))?.title ?? n), onPress: () => open(sid(n)) }));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Medicuria' }} />
      {/* Plain home header: the drawn hero is parked. */}
      <View style={{ gap: 2 }}>
        <AppText variant="caption" color={palette.slate}>{today}</AppText>
        <AppText accessibilityRole="header" variant="title" color={palette.nightNavy}>{tr(d.name, language)}</AppText>
        {session.name ? <AppText variant="secondary" color={palette.slate}>{session.name}</AppText> : null}
      </View>

      {paused ? (
        <Card>
          <AppText weight="bold" color={palette.nightNavy}>{`${fr ? 'En pause' : 'Paused'} · ${tr(paused.title, language)}`}</AppText>
          <AppText variant="secondary" color={palette.slate}>{fr ? 'Rien n’a encore été envoyé' : 'Nothing was sent yet'}</AppText>
          <ButtonGrid items={[
            { label: fr ? 'Reprendre' : 'Resume', icon: 'tick', go: true, onPress: () => router.push(paused.href as never) },
            { label: fr ? 'Abandonner' : 'Discard', icon: 'close', onPress: () => { void discardPausedForm(); } },
          ]} />
        </Card>
      ) : null}

      <View style={{ gap: space(2) }}>
        <AppText accessibilityRole="header" weight="bold" color={palette.slate} style={{ fontSize: 12, letterSpacing: 1.2, textTransform: 'uppercase' }}>{fr ? 'À traiter maintenant' : 'Needs attention now'}</AppText>
        <NotConnected reason={fr ? 'la liste des urgences du poste vient de ses services' : 'the desk’s urgent list comes from its services'} />
      </View>

      <ButtonGrid items={d.bar.map((n) => ({ label: label(n), icon: iconFor(screenOf(desk, sid(n))?.title ?? n), go: true, onPress: () => open(sid(n)) }))} />

      {d.more.map(([h, list]) => <MenuGroup key={h} heading={tr(h, language)} rows={rows(list)} />)}
      {d.settings.length ? <MenuGroup heading={fr ? 'Réglages du poste' : 'Workspace settings'} rows={rows(d.settings)} /> : null}
      {d.every.map(([h, list]) => <MenuGroup key={h} heading={tr(h, language)} rows={rows(list)} />)}
      <MenuGroup heading={fr ? 'Moi' : 'Me'} rows={rows(d.mine)} />
    </Screen>
  );
}
