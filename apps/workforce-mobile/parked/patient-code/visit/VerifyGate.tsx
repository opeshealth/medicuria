import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { useSession } from '../../../src/shell/session';
import { useT } from '../words/visit';
import { DCard } from './design';

/**
 * Private patient features (results, payments, Health ID) ask for SMS verification here,
 * in context. Check-in and following a ticket never do.
 */
export function VerifyGate({ children }: { children: React.ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const t = useT();
  const { palette } = useA11y();
  if (!session.hydrated) return null;
  if (session.kind === 'patient') return <>{children}</>;
  return (
    <Screen accessibilityLabel={t.verifyResults}>
      <View style={{ gap: space(4), flexGrow: 1, justifyContent: 'center', width: '100%', maxWidth: 560, alignSelf: 'center' }}>
        <DCard radius={20} style={{ gap: space(3) }}>
          <AppText variant="title" accessibilityRole="header">{t.verifyResults}</AppText>
          <AppText color={palette.slate}>{t.verifyBody}</AppText>
          <Button label={t.verifyCta} onPress={() => router.push('/(patient)/sign-in' as never)} />
        </DCard>
        <Button label={t.checkInNoAccount} variant="ghost" onPress={() => router.replace('/(patient)/check-in' as never)} />
      </View>
    </Screen>
  );
}
