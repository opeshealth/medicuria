/**
 * The page of the sign-in and of the lock: a dark-blue head with the seal and the hospital, then one card on the light ground and a foot.
 * It fits a small phone without scrolling at normal text size; with the keyboard open or larger text it scrolls.
 */
import React from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { Card } from '../drawn/ui';
import { HospitalSeal } from '../hospital/HospitalSeal';
import { useHospitalIdentity } from '../hospital/identity';
import { space } from '../theme';

/** Size of the seal, and whether the page is on a tablet or on a short screen. */
export function useFrame() {
  const { width, height } = useWindowDimensions();
  const tablet = width >= 768 && height >= 600, short = height < 700;
  return { width, height, tablet, short, seal: tablet ? 104 : height < 620 ? 40 : short ? 64 : 88 };
}

/** The dark-blue frame of the sign-in and lock pages. */
export function SignInFrame({ head, children, foot }: { /** Under the hospital's name, on the dark blue. */ head?: React.ReactNode; children: React.ReactNode; foot?: React.ReactNode }) {
  const { palette } = useA11y();
  const insets = useSafeAreaInsets();
  const hospital = useHospitalIdentity();
  const { tablet, short, seal } = useFrame();
  const side = { paddingLeft: insets.left + 12, paddingRight: insets.right + 12 };
  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <StatusBar style="light" />
      {/* Stays when the page scrolls, so the clock and the battery are always on dark blue. */}
      <View style={{ height: insets.top, backgroundColor: palette.clinicalNavy }} />
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView contentContainerStyle={{ flexGrow: 1 }} keyboardShouldPersistTaps="handled">
          <View style={{ backgroundColor: palette.clinicalNavy, ...side, paddingTop: tablet ? 32 : short ? 8 : 20, paddingBottom: tablet ? 24 : short ? 8 : 16, alignItems: 'center', gap: 4 }}>
            <HospitalSeal size={seal} white />
            <AppText center accessibilityRole="header" weight="bold" color={palette.white} variant={short ? 'body' : 'headline'}>{hospital.name ?? 'Medicuria'}</AppText>
            {head}
          </View>
          <View style={{ width: '100%', maxWidth: 440 + 24 + insets.left + insets.right, alignSelf: 'center', flexGrow: 1, ...side, paddingTop: 12, paddingBottom: insets.bottom + 8, gap: space(2) }}>
            <Card style={short ? { padding: space(3), gap: space(2) } : undefined}>{children}</Card>
            {foot ? <View style={{ marginTop: tablet ? 0 : 'auto' }}>{foot}</View> : null}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}
