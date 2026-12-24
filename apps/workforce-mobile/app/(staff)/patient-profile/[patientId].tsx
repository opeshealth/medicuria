/** A patient's profile, opened from a line of a list ("Open full profile"). Each service checks the person's rights on every read. */
import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen } from '../../../src/components';
import { useWho } from '../../../src/drawn/access';
import { PatientProfile } from '../../../src/drawn/pages/shared/PatientProfile';
import { NotYourJob, PageBar } from '../../../src/drawn/ui';
import { useCtx } from '../../../src/drawn/useCtx';

export default function PatientProfilePage() {
  const { patientId } = useLocalSearchParams<{ patientId: string }>();
  const router = useRouter();
  const ctx = useCtx();
  const { held } = useWho();
  const home = () => router.dismissTo('/(staff)/desk' as never);
  return (
    <Screen>
      <Stack.Screen options={{ title: ctx?.lang === 'fr' ? 'Dossier patient' : 'Patient profile' }} />
      <PageBar onBack={() => (router.canGoBack() ? router.back() : home())} onHome={home} />
      {ctx ? <PatientProfile ctx={ctx} held={held} patientId={String(patientId)} /> : <NotYourJob />}
    </Screen>
  );
}
