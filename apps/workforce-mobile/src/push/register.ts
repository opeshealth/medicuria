import { Alert, Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { readKey, writeKey } from '../shell/storage';
import type { SessionKind } from '../shell/session';
import { pushStrings } from '../i18n/push';
import { USE_MOCKS } from '../medicuria/flags';

/**
 * Push registration. Every step is best-effort: on web, simulators, Expo Go, or
 * a build without Firebase (no google-services.json / FCM credentials yet) it
 * silently does nothing, and the app keeps working on the polled alert feed.
 */

export const ALERTS_CHANNEL = 'alerts';
const ASKED_KEY = 'opes.push.asked';
const TOKEN_KEY = 'opes.push.token';

let handlerSet = false;
const NO_SERVER_REGISTRATION: boolean = true;

/** Foreground behaviour: show the banner and play the sound. Safe to call many times. */
export function configureForegroundHandler(): void {
  if (handlerSet || Platform.OS === 'web') return;
  handlerSet = true;
  try {
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });
  } catch {
    // Module unavailable in this runtime: nothing to configure.
  }
}

async function ensureChannel(language: string): Promise<void> {
  if (Platform.OS !== 'android') return;
  const t = pushStrings(language);
  await Notifications.setNotificationChannelAsync(ALERTS_CHANNEL, {
    name: t.channelName,
    description: t.channelDescription,
    importance: 6, // AndroidImportance.HIGH (expo-notifications does not re-export the enum)
    vibrationPattern: [0, 300, 200, 300],
    enableVibrate: true,
    sound: 'default',
  });
}

/** Short explanation before the OS prompt (Android 13+ POST_NOTIFICATIONS, iOS). */
function explain(kind: SessionKind, language: string): Promise<boolean> {
  const t = pushStrings(language);
  return new Promise((resolve) => {
    Alert.alert(
      t.askTitle,
      kind === 'staff' ? t.askBodyStaff : t.askBodyPatient,
      [
        { text: t.notNow, style: 'cancel', onPress: () => resolve(false) },
        { text: t.allow, onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}

async function permissionGranted(kind: SessionKind, language: string): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (current.status !== 'undetermined' || current.canAskAgain === false) return false;
  // Ask (with our explanation) once per install; the user can enable later in system settings.
  if ((await readKey(ASKED_KEY)) === '1') return false;
  await writeKey(ASKED_KEY, '1');
  if (!(await explain(kind, language))) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

function projectId(): string | undefined {
  const extra = Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined;
  return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? undefined;
}

/**
 * Called by the patient and staff layouts once a session exists. Never throws.
 * Returns the registered Expo push token, or null when push is unavailable.
 */
export async function registerForPush(kind: SessionKind, language: string): Promise<string | null> {
  // Medicuria has no push-token registration endpoint yet: do nothing at startup (no permission
  // prompt for a token that could not be delivered). Remove this line once the endpoint exists.
  if (NO_SERVER_REGISTRATION) return null;
  try {
    if (Platform.OS === 'web' || !Device.isDevice) return null;
    if (USE_MOCKS) return null;
    configureForegroundHandler();
    await ensureChannel(language);
    if (!(await permissionGranted(kind, language))) return null;

    const id = projectId();
    if (!id) return null;
    let token: string;
    try {
      token = (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
    } catch {
      // No FCM / APNs credentials in this build yet (see docs/mobile-push.md): skip silently.
      return null;
    }

    // Medicuria has no push-token registration endpoint yet, so the token is not sent anywhere and
    // this resolves to null (push unavailable); the app keeps working on the polled alert feed.
    void token;
    return null;
  } catch {
    return null;
  }
}

/** Forget this device's push token (no server registration exists in Medicuria yet). */
export async function unregisterPush(): Promise<void> {
  try {
    // Nothing is registered on the Medicuria side yet; only clear any token an older build stored.
    if (await readKey(TOKEN_KEY)) await writeKey(TOKEN_KEY, null);
  } catch {
    // ignore
  }
}
