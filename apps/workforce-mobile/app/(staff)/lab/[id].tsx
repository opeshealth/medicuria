import React from 'react';
import { useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Screen, Watermark } from '../../../src/components';
import { LabOrderPanel } from '../../../src/g6/LabOrderPanel';
import { SpecimenPanel } from '../../../src/lab/SpecimenPanel';

export default function LabOrderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  return (
    <Screen padded={false} style={{ gap: 0, maxWidth: '100%' }}>
      <Watermark size={width >= 768 ? 560 : 320} />
      {id ? <><SpecimenPanel orderId={String(id)} /><LabOrderPanel number={String(id)} /></> : <AppText>—</AppText>}
    </Screen>
  );
}
