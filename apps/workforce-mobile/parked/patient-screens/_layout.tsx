import React from 'react';
import { View } from 'react-native';
import { Stack } from 'expo-router';
import { Watermark } from '../../src/components';
import { PatientBackBar, PatientTabBar, useSession } from '../../src/shell';
import { useA11y } from '../../src/a11y/A11yProvider';
import { usePushRegistration } from '../../src/push';

export default function PatientLayout() {
  const session = useSession();
  const { language } = useA11y();
  // Push alerts once a patient is signed in (asks permission with a short explanation first).
  usePushRegistration('patient', session.hydrated && session.kind === 'patient', language);
  return (
    <View style={{ flex: 1 }}>
      <Watermark />
      <PatientBackBar />
      <View style={{ flex: 1 }}>
        <Stack screenOptions={{ headerShown: false, animation: 'fade', contentStyle: { backgroundColor: 'transparent' } }} />
      </View>
      <PatientTabBar />
    </View>
  );
}
