import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space, type as typeScale } from '../../src/theme';
import { useT } from '../../src/i18n/g9';

/**
 * Staff certifications. The old OPES exam service has no Medicuria backend yet, so this
 * screen makes no network call and sends no token anywhere: it says so plainly until a
 * Medicuria certifications service exists (see CONNECTION-CHECKLIST.md).
 */
export default function Certifications() {
  const t = useT();
  const router = useRouter();
  const { palette, language, textScale } = useA11y();
  const fr = language === 'fr';
  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <Watermark />
      <View style={{ padding: space(5), gap: space(2) }}>
        <AppText variant="caption" weight="semibold" color={palette.iceCyan} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>Medicuria</AppText>
        <AppText variant="title" accessibilityRole="header" color={palette.glacier} style={{ fontSize: typeScale.title * textScale }}>{t.certTitle}</AppText>
      </View>
      <View style={{ padding: space(4), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: 860, alignSelf: 'center' }}>
        <View style={{ borderWidth: 1, borderColor: palette.silverMist, borderRadius: 16, padding: space(4), gap: space(2), backgroundColor: palette.white }}>
          <AppText weight="bold" accessibilityRole="header" color={palette.clinicalNavy}>
            {fr ? 'Pas encore disponible dans Medicuria' : 'Not available in Medicuria yet'}
          </AppText>
          <AppText variant="secondary" color={palette.slate}>
            {fr
              ? "Les certifications du personnel ne sont pas encore reliées à Medicuria. Il n'y a rien à passer ni à voir ici pour le moment."
              : 'Staff certifications are not connected to Medicuria yet. There is nothing to take or view here for now.'}
          </AppText>
        </View>
        <Button variant="secondary" label={t.certBack} onPress={() => router.replace('/(staff)/profile' as never)} />
      </View>
    </Screen>
  );
}
