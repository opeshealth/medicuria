/**
 * "Change desk", from the menu only, for a job that works at more than one desk (a radiologist also at echography). It is never asked at
 * sign-in: the job comes with the sign-in itself (medicuria/jobs.ts). The desk sets the menu; every service checks the person's own rights.
 */
import React from 'react';
import { View } from 'react-native';
import { Stack, useRouter } from 'expo-router';
import { AppText, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useSession } from '../../../src/shell';
import { setDesk } from '../../../src/shell/session';
import { space } from '../../../src/theme';
import { SPEC, deskFor, tr } from '../../../src/drawn/spec';
import { deskIcon } from '../../../src/drawn/icons';
import { ButtonGrid, Card } from '../../../src/drawn/ui';
import { desksOf } from '../../../src/medicuria/jobs';

export default function ChangeDesk() {
  const { language, palette } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const session = useSession();
  const now = deskFor(session);
  return (
    <Screen>
      <Stack.Screen options={{ title: fr ? 'Changer de poste' : 'Change desk' }} />
      <View style={{ width: '100%', maxWidth: 560, alignSelf: 'center', gap: space(4) }}>
        <AppText accessibilityRole="header" weight="bold" style={{ fontSize: 22, lineHeight: 28 }} color={palette.nightNavy}>{fr ? 'Où travaillez-vous ?' : 'Where are you working?'}</AppText>
        <Card>
          <ButtonGrid items={[
            ...desksOf(session.job).map((d) => ({ label: tr(SPEC.desks[d].name, language), icon: deskIcon(d), go: d === now, onPress: () => { setDesk(d); router.dismissTo('/(staff)/desk' as never); } })),
            { label: fr ? 'Retour' : 'Back', icon: 'back' as const, onPress: () => router.back() },
          ]} />
        </Card>
      </View>
    </Screen>
  );
}
