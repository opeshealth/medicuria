/** Vital signs of one patient. After saving, the page returns to the list it came from. */
import React from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Watermark } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { VitalsForm } from '../../../src/triage/VitalsForm';

export default function VitalsScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { palette, highContrast } = useA11y();
  return (
    <View style={{ flex: 1, backgroundColor: highContrast ? palette.white : palette.glacier }}>
      <Watermark size={280} />
      <VitalsForm key={String(id)} id={String(id)} onSaved={() => setTimeout(() => (router.canGoBack() ? router.back() : router.replace('/(staff)/triage')), 1500)} />
    </View>
  );
}
