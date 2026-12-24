/** How many messages of the inbox are unread, for the number on the bell. Read again after a minute, or when the person comes back from the messages. */
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { getAlerts } from '../profile/api';
import { getSession } from './session';

const EVERY = 60_000;
let count = 0, at = 0, owner: string | number | null = null, busy = false;
const heard = new Set<() => void>();
const say = (n: number) => { if (n !== count) { count = n; heard.forEach((f) => f()); } };

export async function readUnread(force = false): Promise<void> {
  const { id } = getSession();
  if (id !== owner) { owner = id; at = 0; say(0); }
  if (id == null || busy || (!force && Date.now() - at < EVERY)) return;
  busy = true; at = Date.now();
  // Without an answer the last number stays; it never blocks a page.
  try { const n = (await getAlerts()).filter((a) => !a.read_at).length; if (getSession().id === id) say(n); } catch { /* read again in a minute */ } finally { busy = false; }
}
export function useUnread(path: string): number {
  const before = useRef(path);
  // Coming back from the messages: some were just read, so the number is asked again at once.
  useEffect(() => { const read = before.current !== path && before.current.startsWith('/alerts'); before.current = path; void readUnread(read); const t = setInterval(() => void readUnread(), EVERY); return () => clearInterval(t); }, [path]);
  return useSyncExternalStore((f) => { heard.add(f); return () => heard.delete(f); }, () => count, () => count);
}
