/** Looks for updates over the air and prepares them. */
import { AppState, type AppStateStatus } from 'react-native';
import * as Updates from 'expo-updates';

/**
 * OTA update manager. Checks on cold start and whenever the app returns to the
 * foreground (at most every 30 minutes), downloads in the background, then
 * notifies listeners so the UI can offer "Restart now / Later". It never
 * restarts on its own, so nobody loses a half-filled form.
 */
const MIN_INTERVAL_MS = 30 * 60 * 1000;
let lastCheck = 0;
let checking = false;
let ready = false;
let started = false;
const listeners = new Set<(ready: boolean) => void>();

export function otaEnabled(): boolean {
  try { return !__DEV__ && Updates.isEnabled; } catch { return false; }
}

export function isUpdateReady(): boolean { return ready; }

export function onUpdateReady(fn: (ready: boolean) => void): () => void {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}

function setReady(v: boolean) {
  ready = v;
  listeners.forEach((fn) => { try { fn(v); } catch { /* ignore */ } });
}

/** Check + download if due. Silent on failure. */
export async function checkForOtaUpdate(force = false): Promise<void> {
  if (!otaEnabled() || checking || ready) return;
  const now = Date.now();
  if (!force && now - lastCheck < MIN_INTERVAL_MS) return;
  lastCheck = now;
  checking = true;
  try {
    const res = await Updates.checkForUpdateAsync();
    if (res.isAvailable) {
      const fetched = await Updates.fetchUpdateAsync();
      if (fetched.isNew) setReady(true);
    }
  } catch {
    // offline or update server unreachable: try again later
  } finally {
    checking = false;
  }
}

/** Start once: cold-start check plus foreground checks. */
export function startUpdateManager(): () => void {
  if (!otaEnabled() || started) return () => undefined;
  started = true;
  void checkForOtaUpdate(true);
  const sub = AppState.addEventListener('change', (s: AppStateStatus) => { if (s === 'active') void checkForOtaUpdate(); });
  return () => { sub.remove(); started = false; };
}

/** Only called after the user taps "Restart now". */
export async function applyUpdateNow(): Promise<void> {
  try { await Updates.reloadAsync(); } catch { /* ignore */ }
}

export type UpdateInfo = { updateId: string | null; channel: string | null; runtimeVersion: string | null; embedded: boolean };

export function currentUpdateInfo(): UpdateInfo {
  try {
    if (!otaEnabled()) return { updateId: null, channel: null, runtimeVersion: null, embedded: true };
    return {
      updateId: Updates.updateId ?? null,
      channel: Updates.channel ?? null,
      runtimeVersion: Updates.runtimeVersion ?? null,
      embedded: Updates.isEmbeddedLaunch,
    };
  } catch {
    return { updateId: null, channel: null, runtimeVersion: null, embedded: true };
  }
}
