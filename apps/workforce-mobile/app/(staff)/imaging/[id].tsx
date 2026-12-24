/** One imaging request, with the steps this person may take. */
import React from 'react';
import { useWindowDimensions } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Screen, Watermark } from '../../../src/components';
import { ImagingPanel } from '../../../src/imaging/ImagingPanel';

/** One imaging request (clinical-core GET imaging/requests/{id}) with the actions the person's grants allow. */
export default function ImagingRequestScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  return (
    <Screen padded={false} style={{ gap: 0, maxWidth: '100%' }}>
      <Watermark size={width >= 768 ? 560 : 320} />
      {id ? <ImagingPanel requestId={String(id)} /> : <AppText>—</AppText>}
    </Screen>
  );
}
