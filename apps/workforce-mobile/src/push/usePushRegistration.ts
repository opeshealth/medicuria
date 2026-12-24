/** Keeps the phone registered while somebody is signed in, and opens the page a notification points to. */
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { router, type Href } from 'expo-router';
import * as Notifications from 'expo-notifications';
import type { SessionKind } from '../shell/session';
import { registerForPush } from './register';

/** Where a tapped notification opens. Data comes from the server's PushChannel payload. */
export function targetFor(kind: SessionKind, data: Record<string, unknown> | undefined): Href {
  const audience = data?.audience === 'patient' || data?.audience === 'staff' ? data.audience : kind;
  if (audience === 'staff') return '/(staff)/alerts';
  return data?.kind ? '/(patient)/notifications' : '/(patient)/home';
}

/**
 * Registers this device for pushes when a session of `kind` exists and opens the
 * matching screen when the user taps a notification. No-op on web and when the
 * native module is unavailable.
 */
export function usePushRegistration(kind: SessionKind | null, signedIn: boolean, language: string): void {
  const registeredFor = useRef<string | null>(null);

  useEffect(() => {
    if (!kind || !signedIn) {
      registeredFor.current = null;
      return;
    }
    if (registeredFor.current === kind) return;
    registeredFor.current = kind;
    void registerForPush(kind, language);
  }, [kind, signedIn, language]);

  useEffect(() => {
    if (!kind || !signedIn || Platform.OS === 'web') return;
    const open = (response: Notifications.NotificationResponse | null) => {
      if (!response) return;
      const data = response.notification.request.content.data as Record<string, unknown> | undefined;
      try {
        router.push(targetFor(kind, data));
      } catch {
        // navigator not ready
      }
    };

    let sub: { remove: () => void } | null = null;
    try {
      // App opened from a notification while it was closed.
      open(Notifications.getLastNotificationResponse());
      Notifications.clearLastNotificationResponse();
      sub = Notifications.addNotificationResponseReceivedListener(open);
    } catch {
      sub = null;
    }
    return () => sub?.remove();
  }, [kind, signedIn]);
}
