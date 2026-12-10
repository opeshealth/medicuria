/**
 * AsyncStorage-shaped key-value store on the app's document directory (one file per key), for the M38 offline runtime.
 * The workforce app has no AsyncStorage; the runtime only stores sealed (AES-GCM) rows here, and keys stay in its own namespace.
 * File names are the hex of the key, so any key is a safe, reversible name.
 */
import { Directory, File, Paths } from 'expo-file-system';
import type { AsyncStorageLike } from '../../../../packages/offline-device-sdk/src/index.ts';

const hex = (s: string) => Array.from(new TextEncoder().encode(s), (b) => b.toString(16).padStart(2, '0')).join('');
const unhex = (h: string) => new TextDecoder().decode(new Uint8Array((h.match(/../g) ?? []).map((x) => parseInt(x, 16))));

export function createFileKv(folder = 'medicuria-offline-kv'): AsyncStorageLike {
  const dir = new Directory(Paths.document, folder);
  const ensure = () => { if (!dir.exists) dir.create({ idempotent: true, intermediates: true }); };
  const file = (key: string) => new File(dir, hex(key) + '.kv');
  return {
    async getItem(key) { const f = file(key); return f.exists ? await f.text() : null; },
    async setItem(key, value) { ensure(); const f = file(key); if (!f.exists) f.create(); await f.write(value); },
    async removeItem(key) { const f = file(key); if (f.exists) f.delete(); },
    async getAllKeys() {
      if (!dir.exists) return [];
      return dir.list().filter((e): e is File => e instanceof File && /^[0-9a-f]*\.kv$/.test(e.name)).map((e) => unhex(e.name.slice(0, -3)));
    },
  };
}
