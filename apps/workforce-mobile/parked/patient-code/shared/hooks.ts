import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, AppState } from 'react-native';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { setLang, t } from './i18n';

/** Re-renders when the EN/FR language changes. */
export function useT() {
  const { language } = useA11y();
  setLang(language);
  return t();
}

/**
 * Announce an important live change: screen reader announcement (always),
 * spoken text when read-aloud is on (speak() honours the preference), and a haptic.
 */
export function useAnnounce() {
  const a11y = useA11y();
  return useCallback(
    (text: string, kind: 'next' | 'called' | 'moved' | 'tap' = 'moved') => {
      AccessibilityInfo.announceForAccessibility(text);
      if (a11y.readAloud) a11y.speak(text);
      a11y.haptic(kind);
    },
    [a11y],
  );
}

/**
 * Polls an async loader while mounted AND the app is in the foreground:
 * the timer stops when the app goes to the background (saves battery and
 * server load) and refreshes immediately on return.
 * `ms` may be a number, or a function of the current data (e.g. poll slower
 * while you are far from your turn).
 */
export function usePoll<T>(load: () => Promise<T>, ms: number | ((data: T | undefined) => number)) {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const inFlight = useRef(false);
  const refresh = useCallback(async () => {
    if (inFlight.current) return; // never overlap: a slow response must not stack polls
    inFlight.current = true;
    try {
      setData(await load());
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }, [load]);
  useEffect(() => {
    let id: ReturnType<typeof setInterval> | undefined;
    const period = () => (typeof ms === 'function' ? ms(data) : ms);
    const start = () => { if (id === undefined) { id = setInterval(() => { void refresh(); }, period()); } };
    const stop = () => { if (id !== undefined) { clearInterval(id); id = undefined; } };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    start();
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') { void refresh(); start(); } else { stop(); }
    });
    return () => { stop(); sub.remove(); };
  }, [refresh, ms, data]);
  return { data, error, loading, refresh, setData };
}

const PRESENCE = ['in_consultation', 'on_seat', 'stepped_out', 'away', 'offline'] as const;
export type PillState = (typeof PRESENCE)[number];
/** Map server presence state onto PresencePill states (unknown -> offline). */
export function pillState(s: string | undefined | null): PillState {
  if (s && (PRESENCE as readonly string[]).includes(s)) return s as PillState;
  if (s === 'present' || s === 'seated') return 'on_seat';
  if (s === 'busy') return 'in_consultation';
  return 'offline';
}
