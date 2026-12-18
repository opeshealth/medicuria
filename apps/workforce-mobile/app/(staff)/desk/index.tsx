/**
 * Desk home of the staff phone drawing (22-staff-phone-app.html): the drawn hero (.hero: desk icon, desk · today in the
 * hospital time zone, the signed-in name, a "My check-in code" button; no sample figures), then the paused form card,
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
import { ButtonGrid, Card, MenuGroup, NotConnected, R } from '../../../src/drawn/ui';
import { discardPausedForm, hydratePausedForm, usePausedForm } from '../../../src/drawn/paused';
import { useOpenDrawn } from '../../../src/drawn/useOpenDrawn';
import { formatHospitalDate, useHospitalTimeZone } from '../../../src/drawn/hospitalTime';
import { Icon } from '../../../src/components';
import { workspaceChosen } from './workspace';
import { REG20_ADMIN, REG20_STAFF, reg20Icon, reg20Title } from '../../../src/drawn/register20';

export default function DeskHome() {
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const session = useSession();
  const router = useRouter();
  const desk = deskFor(session.role);
  const paused = usePausedForm();
  const open = useOpenDrawn(desk);
  const zone = useHospitalTimeZone();
  useEffect(() => { void hydratePausedForm(session.id); }, [session.id]);
  useEffect(() => { if (desk && !workspaceChosen(session.id)) router.replace('/(staff)/desk/workspace' as never); }, [desk, session.id, router]);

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
  const today = formatHospitalDate(new Date(), zone, fr, { weekday: 'long', day: 'numeric', month: 'long' });
  const rows = (list: string[]) => list.filter((n) => screenOf(desk, sid(n)) || sid(n).startsWith('w-')).map((n) => ({ key: n, label: label(n), icon: iconFor(screenOf(desk, sid(n))?.title ?? n), onPress: () => open(sid(n)) }));

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Medicuria' }} />
      {/* Drawn hero (.hero): desk icon, desk · today, signed-in name; then My check-in code. */}
      <View style={{ backgroundColor: palette.clinicalNavy, borderRadius: R.bar, padding: space(4), gap: space(3) }}>
        <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center' }}>
          <View style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', alignItems: 'center', justifyContent: 'center' }}>
            <Icon name={iconFor(d.name)} size={24} color={palette.white} />
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <AppText variant="caption" color={palette.iceCyan}>{`${tr(d.name, language)} · ${today}`}</AppText>
            <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 20, lineHeight: 26 }} color={palette.white}>{session.name || tr(d.name, language)}</AppText>
          </View>
        </View>
      </View>
      {screenOf(desk, 'w-gate-code') ? <ButtonGrid items={[{ label: tr(screenOf(desk, 'w-gate-code')!.title, language), icon: 'qr', onPress: () => open('w-gate-code') }]} /> : null}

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
      {/* Drawing 20 (staff phone pages of the patient portal drawing): the staff member's own pages; admin pages on the admin desk. */}
      <MenuGroup heading={fr ? 'Mon travail' : 'My work'} rows={[...REG20_STAFF, ...(session.role === 'admin' ? REG20_ADMIN : [])].map((n) => ({ key: n, label: reg20Title(n, fr ? 'fr' : 'en'), icon: reg20Icon(n), onPress: () => open(n) }))} />
    </Screen>
  );
}
