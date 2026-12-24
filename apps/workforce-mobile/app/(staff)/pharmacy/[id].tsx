/** One prescription in the pharmacy. */
import React from 'react';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Screen, Watermark } from '../../../src/components';
import { RxPanel } from '../../../src/orders/RxPanel';

export default function PrescriptionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return (
    <Screen>
      <Watermark size={320} />
      {id ? <RxPanel number={String(id)} /> : <AppText>—</AppText>}
    </Screen>
  );
}
