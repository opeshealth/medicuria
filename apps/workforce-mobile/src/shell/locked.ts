/** Whether the app is locked. Windows drawn over the app (menu, choice list, question) close when it locks, so nothing stays readable above the lock page. */
import { useEffect, useRef } from 'react';

let locked = false;
const heard = new Set<() => void>();
export const isLocked = () => locked;
export function setLocked(v: boolean) { const now = v && !locked; locked = v; if (now) heard.forEach((f) => f()); }

/** The lock page was the last page seen while locked. Until then the lock page is still on its way, and the page behind it must not move. */
let held = false;
/** A saved sign-in opens locked: the PIN is asked before any page, whichever link or alert opened the app. */
export function lockAtStart() { setLocked(true); held = true; }
export function sawPage(at: readonly string[]) { if (at[0] === 'lock') held = true; else if (!locked) held = false; }

type Who = { kind: string | null; signInFirst?: boolean };
/** Where the person must go instead of the page now open; null when that page may be shown. The kiosk signs everybody out by itself. */
export function wayBack(who: Who, at: readonly string[]): 'lock' | 'sign-in' | null {
  if (who.kind !== 'staff' || at[0] === 'lock' || at[0] === 'kiosk') return null;
  if (who.signInFirst) return at[0] === '(staff)' && at[at.length - 1] !== 'sign-in' ? 'sign-in' : null;
  return locked && held ? 'lock' : null;
}
/** Choosing a new PIN needs an open, signed-in app: a link can carry the same words as the app's own buttons. */
export const mayChoosePin = (setup: string | undefined, who: Who): boolean => setup === '1' && !locked && who.kind === 'staff';

export function onLock(f: () => void) { heard.add(f); return () => { heard.delete(f); }; }

export function useCloseOnLock(close: () => void) {
  const latest = useRef(close);
  // eslint-disable-next-line react-hooks/refs
  latest.current = close;
  useEffect(() => onLock(() => latest.current()), []);
}
