/** Keeps small values on the phone: in the secure store on a device, in local storage in a browser. A failure reads as "nothing kept". */
import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';

const webStore = (): Storage | undefined => (globalThis as { localStorage?: Storage }).localStorage;

export async function readKey(key: string): Promise<string | null> {
  try {
    if (Platform.OS === 'web') return webStore()?.getItem(key) ?? null;
    return await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

export async function writeKey(key: string, value: string | null): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (value === null) webStore()?.removeItem(key);
      else webStore()?.setItem(key, value);
      return;
    }
    if (value === null) await SecureStore.deleteItemAsync(key);
    else await SecureStore.setItemAsync(key, value);
  } catch {
    /* storage unavailable: keep in memory only */
  }
}
