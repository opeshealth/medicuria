/** Whether the app is locked. Windows drawn over the app (menu, choice list, question) close when it locks, so nothing stays readable above the lock page. */
import { useEffect, useRef } from 'react';

let locked = false;
const heard = new Set<() => void>();
export const isLocked = () => locked;
export function setLocked(v: boolean) { const now = v && !locked; locked = v; if (now) heard.forEach((f) => f()); }
export function onLock(f: () => void) { heard.add(f); return () => { heard.delete(f); }; }

export function useCloseOnLock(close: () => void) {
  const latest = useRef(close);
  // eslint-disable-next-line react-hooks/refs
  latest.current = close;
  useEffect(() => onLock(() => latest.current()), []);
}
