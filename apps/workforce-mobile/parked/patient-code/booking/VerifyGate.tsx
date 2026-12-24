import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { useSession } from '../../../src/shell';
import { Icon } from './icons';

/**
 * Private patient features (Health ID, profile, messages, feedback) ask for the SMS phone check
 * only here, in place, never as the app's first screen. Checking in and following a ticket need no account.
 */
export function VerifyGate({ title, body, verify, checkIn, children }: { title: string; body: string; verify: string; checkIn: string; children: React.ReactNode }) {
  const session = useSession();
  const router = useRouter();
  const { palette, highContrast } = useA11y();
  if (!session.hydrated) return null;
  if (session.kind === 'patient') return <>{children}</>;
  return (
    <Screen accessibilityLabel={title} style={{ paddingHorizontal: space(5) }}>
      <View style={{ backgroundColor: palette.white, borderRadius: 20, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? '#000' : palette.silverMist, padding: space(5), gap: space(4), marginTop: space(6) }}>
        <View style={{ width: 52, height: 52, alignItems: 'flex-start', justifyContent: 'center' }}>
          <Icon name="shield" size={28} color={highContrast ? '#000' : palette.slate} />
        </View>
        <AppText variant="title" accessibilityRole="header">{title}</AppText>
        <AppText variant="secondary">{body}</AppText>
        <Button label={verify} onPress={() => router.push('/(patient)/sign-in' as never)} />
        <Button variant="secondary" label={checkIn} onPress={() => router.replace('/(patient)/check-in' as never)} />
      </View>
    </Screen>
  );
}
