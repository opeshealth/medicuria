/** Locks the app after some minutes without a touch. */
import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useSession } from './session';
import { isLocked, setLocked } from './locked';
import { getLockMinutes } from '../profile/prefs';
import { followHospitalLock } from '../profile/hospitalLock';


/**
 * Staff screen saver: after `lockMinutes` without a touch (or on returning from the
 * background after that long) the app opens /lock. Wrap signed-in staff screens.
 */
export function IdleLock({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const { kind, desk } = useSession();
// eslint-disable-next-line react-hooks/purity
  const last = useRef(Date.now());
  const onSignIn = segments[segments.length - 1] === 'sign-in';
  // A kiosk stays open for the public; leaving it asks for the kiosk PIN instead (KioskGuard).
  const active = kind === 'staff' && desk !== 'kiosk' && !onSignIn;

  const lock = useCallback(() => {
    if (isLocked()) return;
    setLocked(true);
    router.push('/lock' as never);
  }, [router]);

  const touch = useCallback(() => { last.current = Date.now(); return false; }, []);

  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    // The time is the choice on the profile page, never longer than the hospital's setting (src/profile/prefs.ts).
    const check = async () => {
      if (!isLocked()) void followHospitalLock();
      const minutes = await getLockMinutes().catch(() => 2);
      if (minutes > 0 && Date.now() - last.current >= minutes * 60_000) lock();
    };
    const timer = setInterval(() => { void check(); }, 15_000);
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void check(); });
    return () => { clearInterval(timer); sub.remove(); };
  }, [active, lock]);

  return (
    <View style={{ flex: 1 }} onStartShouldSetResponderCapture={touch} onMoveShouldSetResponderCapture={touch}>
      {children}
    </View>
  );
}
