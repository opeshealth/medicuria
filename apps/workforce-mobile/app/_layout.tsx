/** Root of the phone app. When a staff session ends, the page and what was typed stay under a cover until the same person signs in again. */
import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Stack, router } from 'expo-router';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { useFonts, Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold } from '@expo-google-fonts/inter';
import { A11yProvider, useA11y } from '../src/a11y/A11yProvider';
import { hydrateSession, getSession, setExpired, signOut, SessionCover, StartLock } from '../src/shell';
import { offline } from '../src/offline/runtime';
import { keepRole } from '../src/medicuria/switchRole';
import { isLocked } from '../src/shell/locked';
import { API_CONFIG_ERROR, onUnauthorized } from '../src/api/client';
import { initMonitoring, wrapRoot, ErrorBoundary, ConfigErrorScreen, OfflineBanner, UpdateBanners, UpdateRequiredScreen, useServerVersion, isBelowMinimum } from '../src/release';
import { colors } from '../src/theme';
import { deviceLanguage } from '../src/i18n/release';

initMonitoring();

// Expired/revoked token: drop the session and send the user back to the right sign-in screen.
onUnauthorized(async () => {
  const kind = getSession().kind;
  // Staff: the page and everything typed on it stay; a cover asks the same person to sign in again (SessionCover).
  // A reviewer's open job goes on by itself while their own sign-in runs; behind the lock page nothing is renewed.
  if (kind === 'staff' && getSession().owner && !isLocked() && await keepRole()) return;
  if (kind === 'staff') { await offline.expire().catch(() => undefined); setExpired(true); return; }
  await signOut({ expired: true }).catch(() => undefined);
  try {
    router.replace('/' as never);
  } catch { /* navigator not mounted yet */ }
});

function Banner() {
  const { language } = useA11y();
  return (
    <SafeAreaView edges={['top']} style={{ backgroundColor: 'transparent' }} pointerEvents="none">
      <OfflineBanner language={language} />
    </SafeAreaView>
  );
}

/** Server-driven minimum version gate plus OTA / new-version cards. */
function VersionGate({ children }: { children: React.ReactNode }) {
  const { language } = useA11y();
  const server = useServerVersion();
  if (server && isBelowMinimum(server)) return <UpdateRequiredScreen language={language} info={server} />;
  return (
    <>
      {children}
      <UpdateBanners language={language} server={server} />
    </>
  );
}

function RootLayout() {
  const [loaded, error] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  const [hydrated, setHydrated] = useState(false);
  /**
   * A stalled font download or secure-store read must never leave only the navy fallback on screen.
   * An OTA that cannot resolve its font assets once produced exactly that dark blank screen; after
   * this deadline the app renders with the system font and an empty session, then re-renders when
   * the real values arrive.
   */
  const [bootTimedOut, setBootTimedOut] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setBootTimedOut(true), 8_000);
    return () => clearTimeout(timer);
  }, []);
  useEffect(() => { hydrateSession().finally(() => setHydrated(true)); }, []);
  // Keep the OTA updater mounted even on the config-error screen, so a bad-config build can download its own fix.
  if (API_CONFIG_ERROR) return (<><ConfigErrorScreen detail={API_CONFIG_ERROR} /><UpdateBanners language={deviceLanguage()} server={null} /></>);
  if (!bootTimedOut && ((!loaded && !error) || !hydrated)) return <View style={{ flex: 1, backgroundColor: colors.clinicalNavy }} />;
  return (
    <ErrorBoundary>
      <A11yProvider>
        <SafeAreaProvider>
          <VersionGate>
          <Stack screenOptions={{ headerShown: false }}>
            <Stack.Screen name="lock" options={{ presentation: 'fullScreenModal', gestureEnabled: false, animation: 'fade' }} />
            <Stack.Screen name="kiosk" options={{ gestureEnabled: false }} />
          </Stack>
          </VersionGate>
          <StartLock />
          <SessionCover />
          <View style={{ position: 'absolute', top: 0, left: 0, right: 0 }} pointerEvents="box-none">
            <Banner />
          </View>
        </SafeAreaProvider>
      </A11yProvider>
    </ErrorBoundary>
  );
}

export default wrapRoot(RootLayout);
