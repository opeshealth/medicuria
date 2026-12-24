/** Reads the data of a drawn page, and says in plain words why it could not be read. */
import { useCallback, useRef, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { ApiError } from '../api/client';
import { refusalWords } from './wire/util';

export type Load<T> = { data: T | null; loading: boolean; error: string | null; at: number | null; reload: () => void };

/** The last causes of a page that could not be read, by the code the page shows: "About" tells them, for the person who repairs the app. */
const problems = new Map<string, string>();
export const lastProblems = (): string[] => [...problems].map(([code, why]) => `${code}: ${why}`).reverse();
function keepProblem(name: string, why: string): string {
  let h = 7;
  for (const c of name + why) h = (h * 31 + c.charCodeAt(0)) % 46_656;
  const code = `${name.charAt(0).toUpperCase()}${h.toString(36).toUpperCase().padStart(3, '0')}`;
  problems.delete(code); problems.set(code, `${name}: ${why.slice(0, 160)}`);
  if (problems.size > 5) problems.delete([...problems.keys()][0]);
  return code;
}

/** A refusal in plain words; a page's own sentence as it is; anything else with a short code whose cause is kept in "About". */
export const errorWords = (e: unknown, fr: boolean): string => {
  const x = e as { name?: string; message?: string; status?: number } | null, m = String(x?.message ?? e ?? '').trim();
  if (e instanceof ApiError || (x?.name === 'ApiError' && typeof x.status === 'number')) return refusalWords(x!.status!, m, fr);
  if (x?.name === 'Error' && /^[A-ZÀ-Ý].*\s.*[.!?]$/.test(m)) return m;
  const code = keepProblem(x?.name ?? 'Error', m);
  return fr ? `Cette page n’a pas pu lire la réponse de l’hôpital. Réessayez. Code ${code}.` : `This page could not read the hospital’s answer. Try again. Code ${code}.`;
};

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
