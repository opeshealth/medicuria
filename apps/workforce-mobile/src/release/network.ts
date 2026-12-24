/** Knows from the last calls whether the hospital can be reached. */
import { useSyncExternalStore } from 'react';

/** Online state inferred from API requests (no NetInfo installed). */
let online = true;
const listeners = new Set<() => void>();

export function reportNetwork(ok: boolean): void {
  if (ok === online) return;
  online = ok;
  listeners.forEach((l) => l());
}

export function isOnline(): boolean { return online; }

function subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l); }; }

export function useOnline(): boolean {
  return useSyncExternalStore(subscribe, isOnline, isOnline);
}
