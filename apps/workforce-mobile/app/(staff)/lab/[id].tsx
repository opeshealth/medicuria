/** One laboratory order: its specimens and results. */
import React from 'react';
import { useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, StateView, Watermark } from '../../../src/components';
import { LabOrderPanel } from '../../../src/orders/LabOrderPanel';
import { SpecimenPanel } from '../../../src/lab/SpecimenPanel';
import { useA11y } from '../../../src/a11y/A11yProvider';

export default function LabOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const fr = useA11y().language === 'fr';
  return (
    <Screen padded={false} style={{ gap: 0, maxWidth: '100%' }}>
      <Watermark size={width >= 768 ? 560 : 320} />
      {id ? <><SpecimenPanel orderId={String(id)} /><LabOrderPanel number={String(id)} /></> : <StateView kind="error" message={fr ? 'Aucune demande de laboratoire indiquée.' : 'No lab order was given.'} retryLabel={fr ? 'Retour' : 'Back'} onRetry={() => router.back()} />}
    </Screen>
  );
}
