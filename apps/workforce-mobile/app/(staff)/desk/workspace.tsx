/**
 * "Choose where you are working" after sign-in, and the "Workspace opened" confirmation (staff phone drawing, G-S03;
 * 22-account-recovery-and-role.html). The hospital comes from its settings, the shift from the person's own work day, and
 * the desk they used last (or the one that fits their job title) is offered first. The desk only sets the menu: every
 * service still checks the person's own rights.
 */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { AppText, Icon, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { askSignOut, useSession } from '../../../src/shell';
import { space } from '../../../src/theme';
import { SPEC, deskFor, tr } from '../../../src/drawn/spec';
import { DESKS } from '../../../src/drawn/desks';
import { ButtonGrid, Card } from '../../../src/drawn/ui';
import { Choice, Note } from '../../../src/drawn/parts';
import { useLoad } from '../../../src/drawn/useLoad';
import { useHospitalIdentity } from '../../../src/hospital/identity';
import { chooseDesk, readMyRecord } from '../../../src/medicuria/staffSession';
import { mx } from '../../../src/medicuria/gateway';
import { join, showTime } from '../../../src/drawn/wire/util';

let chosenFor: string | number | null | undefined;
export const workspaceChosen = (id: string | number | null) => chosenFor !== undefined && chosenFor === id;

/** `shifts` is the published roster; `attendance` in the same answer is the clock, not the plan. */
type Workday = { shifts?: { startsAt: string | null; endsAt: string | null }[] };

export default function WorkspaceChoice() {
  const { language, palette } = useA11y();
  const fr = language === 'fr', lang = fr ? 'fr' : 'en';
  const router = useRouter();
  const session = useSession();
  const hospital = useHospitalIdentity();
  const current = deskFor(session);
  const change = useLocalSearchParams<{ change?: string }>().change === '1';
  const [picked, setPicked] = useState(current ?? '');
  const [all, setAll] = useState(false);
  const [offered, setOffered] = useState<string | null>(current);
  const [opened, setOpened] = useState(false);
  const [err, setErr] = useState(false);
  const day = useLoad<Workday>('workday', () => mx.get<Workday>('hr', 'hr/me/workday'), fr);

  useEffect(() => {
    let live = true;
    void readMyRecord().then(({ desk }) => { if (live && desk) { setOffered((o) => o ?? desk); setPicked((p) => p || desk); } });
    return () => { live = false; };
  }, [session.id]);

  const enter = () => { if (!picked) { setErr(true); return; } chooseDesk(picked); chosenFor = session.id; if (change) router.replace('/(staff)/desk' as never); else setOpened(true); };
  const label = (s: string) => <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{s}</AppText>;
  const name = (d: string) => ({ value: d, label: tr(SPEC.desks[d].name, language) });

  if (opened) {
    return (
      <Screen>
        <Stack.Screen options={{ title: fr ? 'Espace ouvert' : 'Workspace opened' }} />
        <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center' }}>
          <Card>
            <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
              <Icon name="tick" size={24} color={palette.success} />
              <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22 }} color={palette.success}>{fr ? 'Espace ouvert' : 'Workspace opened'}</AppText>
            </View>
            <AppText color={palette.nightNavy} weight="semibold">{join(name(picked).label, hospital.name)}</AppText>
            <AppText color={palette.slate}>{fr ? 'Vous pouvez changer de fonction depuis le menu, sous « Moi ».' : 'You can change job from the menu, under "Me".'}</AppText>
            <ButtonGrid items={[
              { label: fr ? 'Ouvrir mon espace' : 'Open my workspace', icon: 'arrowRight', go: true, onPress: () => router.replace('/(staff)/desk' as never) },
              { label: fr ? 'Changer de fonction ou de poste' : 'Change job or shift', icon: 'swap', onPress: () => setOpened(false) },
            ]} />
          </Card>
        </View>
      </Screen>
    );
  }

  const shifts = day.data?.shifts ?? [];
  const list = all || !offered ? DESKS : [offered];
  return (
    <Screen>
      <Stack.Screen options={{ title: fr ? 'Poste de travail' : 'Workspace' }} />
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: space(4) }}>
        <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22, lineHeight: 28 }} color={palette.nightNavy}>{fr ? 'Choisissez votre poste de travail' : 'Choose where you are working'}</AppText>
        <Card>
          {label(fr ? 'Établissement' : 'Facility')}
          <AppText color={palette.nightNavy}>{hospital.name ? join(hospital.name, hospital.city) : fr ? 'L’établissement de votre connexion' : 'The hospital you signed in to'}</AppText>
          {label(fr ? 'Fonction' : 'Job')}
          <Choice options={list.map(name)} value={picked} label={fr ? 'Fonction' : 'Job'} onChange={(v) => { setPicked(v); setErr(false); }} />
          {!all && offered ? <ButtonGrid items={[{ label: fr ? 'Choisir une autre fonction' : 'Choose another job', icon: 'list', onPress: () => setAll(true) }]} /> : null}
          {label(fr ? 'Poste' : 'Shift')}
          <AppText color={palette.slate}>
            {shifts.length ? shifts.map((s) => [showTime(s.startsAt, lang), showTime(s.endsAt, lang)].filter(Boolean).join(' – ')).filter(Boolean).join(' · ') || (fr ? 'Aujourd’hui' : 'Today')
              : day.loading ? (fr ? 'Lecture…' : 'Reading…') : day.error ? (fr ? 'Le planning n’a pas pu être lu.' : 'The roster could not be read.') : fr ? 'Aucun poste prévu aujourd’hui.' : 'No shift planned today.'}
          </AppText>
          {err ? <Note tone="bad" text={fr ? 'Choisissez votre fonction.' : 'Choose your job.'} /> : null}
          <ButtonGrid items={[
            { label: fr ? 'Choisir' : 'Choose', icon: 'tick', go: true, onPress: enter },
            change ? { label: fr ? 'Retour' : 'Back', icon: 'back', onPress: () => router.back() }
              : { label: fr ? 'Se déconnecter' : 'Sign out', icon: 'logout', onPress: () => { void askSignOut().then((out) => { if (out) router.replace('/' as never); }); } },
          ]} />
        </Card>
      </View>
    </Screen>
  );
}
