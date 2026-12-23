import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ApiError } from '../api/client';
import { refusalWords } from './wire/util';

export type Load<T> = { data: T | null; loading: boolean; error: string | null; at: number | null; reload: () => void };

export const errorWords = (e: unknown, fr: boolean): string => (e instanceof ApiError ? refusalWords(e.status, e.message, fr) : fr ? 'Une erreur est survenue sur l’appareil. Réessayez.' : 'Something went wrong on this device. Try again.');

/** Reads when the page opens and each time the person comes back to it. A late answer never replaces a newer one; a failed refresh keeps what was shown. */
export function useLoad<T>(key: string, read: (() => Promise<T>) | null, fr: boolean): Load<T> {
  const [s, setS] = useState<{ key: string; data: T | null; loading: boolean; error: string | null; at: number | null }>({ key, data: null, loading: !!read, error: null, at: null });
  const turn = useRef(0);
  const latest = useRef(read);
  // eslint-disable-next-line react-hooks/refs
  latest.current = read;
  const reload = useCallback(() => {
    const go = latest.current, n = ++turn.current;
    if (!go) { setS({ key, data: null, loading: false, error: null, at: null }); return; }
    setS((o) => (o.key === key ? { ...o, loading: true } : { key, data: null, loading: true, error: null, at: null }));
    go().then((data) => { if (n === turn.current) setS({ key, data, loading: false, error: null, at: Date.now() }); },
      (e) => { if (n === turn.current) setS((o) => ({ key, data: o.key === key ? o.data : null, loading: false, error: errorWords(e, fr), at: o.at })); });
  }, [key, fr]);
  useFocusEffect(useCallback(() => { reload(); return () => { turn.current++; }; }, [reload]));
  return { ...(s.key === key ? s : { data: null, loading: true, error: null, at: null }), reload };
}
