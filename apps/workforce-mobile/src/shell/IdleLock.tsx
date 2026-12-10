import React, { useCallback, useEffect, useRef } from 'react';
import { AppState, View } from 'react-native';
import { useRouter, useSegments } from 'expo-router';
import { useSession } from './session';
import { getLockMinutes } from '../g9/prefs';

let locked = false;
/** The lock screen calls this when it is shown / dismissed. */
export function setLocked(v: boolean) { locked = v; }

/**
 * Staff screen saver: after `lockMinutes` without a touch (or on returning from the
 * background after that long) the app opens /lock. Wrap signed-in staff screens.
 */
export function IdleLock({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const { kind } = useSession();
// eslint-disable-next-line react-hooks/purity
  const last = useRef(Date.now());
  const onSignIn = segments[segments.length - 1] === 'sign-in';
  const active = kind === 'staff' && !onSignIn;

  const lock = useCallback(() => {
    if (locked) return;
    locked = true;
    router.push('/lock' as never);
  }, [router]);

  const touch = useCallback(() => { last.current = Date.now(); return false; }, []);

  useEffect(() => {
    if (!active) return;
    last.current = Date.now();
    // Timeout is the G9 profile preference (mobile/src/g9/prefs.ts); 0 disables the screen saver.
    const check = async () => {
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
