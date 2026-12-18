/**
 * "Choose where you are working" after sign-in, and the "Workspace opened" confirmation (staff phone drawing, G-S03;
 * 22-account-recovery-and-role.html). No service lists the facilities, jobs and shifts a person may use yet, so the
 * lists hold only what this session knows (the signed-in job) and shifts say "Not connected". The choice is kept for
 * this session only; nothing is sent.
 */
import React, { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { AppText, Icon, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { signOut, useSession } from '../../../src/shell';
import { space } from '../../../src/theme';
import { SPEC, deskFor, tr } from '../../../src/drawn/spec';
import { ButtonGrid, Card, NotConnected, R } from '../../../src/drawn/ui';

let chosenFor: string | number | null | undefined;
export const workspaceChosen = (id: string | number | null) => chosenFor !== undefined && chosenFor === id;

export default function WorkspaceChoice() {
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const session = useSession();
  const desk = deskFor(session.role);
  const job = desk ? tr(SPEC.desks[desk].name, language) : null;
  const [picked, setPicked] = useState(!!job);
  const [opened, setOpened] = useState(false);
  const [err, setErr] = useState(false);

  const enter = () => { if (!picked) { setErr(true); return; } chosenFor = session.id; setOpened(true); };
  const label = (s: string) => <AppText weight="bold" style={{ fontSize: 13 }} color={palette.nightNavy}>{s}</AppText>;

  if (opened) {
    return (
      <Screen>
        <Stack.Screen options={{ title: fr ? 'Espace ouvert' : 'Workspace opened' }} />
        <Card>
          <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center' }}>
            <Icon name="tick" size={24} color={palette.success} />
            <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22 }} color={palette.success}>{fr ? 'Espace ouvert' : 'Workspace opened'}</AppText>
          </View>
          <AppText color={palette.slate}>{fr ? 'Votre choix est enregistré. Vous pouvez le changer depuis votre profil.' : 'Your choice is recorded. You can change it from your profile.'}</AppText>
          <ButtonGrid items={[
            { label: fr ? 'Ouvrir mon espace' : 'Open my workspace', icon: 'arrowRight', go: true, onPress: () => router.replace('/(staff)/desk' as never) },
            { label: fr ? 'Changer de fonction ou de poste' : 'Change job or shift', icon: 'swap', onPress: () => { chosenFor = undefined; setOpened(false); } },
          ]} />
        </Card>
      </Screen>
    );
  }

  return (
    <Screen>
      <Stack.Screen options={{ title: fr ? 'Poste de travail' : 'Workspace' }} />
      <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22, lineHeight: 28 }} color={palette.nightNavy}>{fr ? 'Choisissez votre poste de travail' : 'Choose where you are working'}</AppText>
      <AppText color={palette.slate}>{fr ? 'Seuls les lieux et fonctions autorisés apparaissent ici.' : 'Only places and jobs you are allowed appear here.'}</AppText>
      <Card>
        {label(fr ? 'Établissement' : 'Facility')}
        <NotConnected reason={fr ? 'liste des établissements — celui de votre connexion est utilisé' : 'facility list — the one you signed in to is used'} />
        {label(fr ? 'Fonction' : 'Job')}
        {job ? (
          <Pressable accessibilityRole="radio" accessibilityState={{ checked: picked }} accessibilityLabel={job} onPress={() => { setPicked(!picked); setErr(false); }}
            style={{ minHeight: 48, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: R.button, borderWidth: 1, borderColor: picked ? palette.techBlue : palette.silverMist, backgroundColor: picked ? palette.primaryBg : palette.white }}>
            <AppText weight={picked ? 'semibold' : 'regular'} color={picked ? palette.techBlue : palette.nightNavy}>{job}</AppText>
          </Pressable>
        ) : <NotConnected reason={fr ? 'aucune fonction pour ce compte' : 'no job for this account'} />}
        {label(fr ? 'Poste' : 'Shift')}
        <NotConnected reason={fr ? 'liste des postes' : 'shift list'} />
        {err ? <AppText accessibilityRole="alert" weight="semibold" color={palette.danger}>{fr ? 'Remplissez tous les champs.' : 'Fill in every field.'}</AppText> : null}
        <ButtonGrid items={[
          { label: fr ? 'Choisir' : 'Choose', icon: 'tick', go: true, onPress: enter },
          { label: fr ? 'Se déconnecter' : 'Sign out', icon: 'logout', onPress: () => { void signOut(); } },
        ]} />
      </Card>
    </Screen>
  );
}
