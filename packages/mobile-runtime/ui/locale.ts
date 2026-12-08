import { useCallback, useEffect, useState } from 'react';
import type { Locale } from '../src/i18n.ts';

/** Where the chosen language is kept on the phone (AsyncStorage in the apps). Not health data. */
export type LocaleStore = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };

/** The phone's own language when it is French, else English (audit I18N-06). */
export function deviceLocale(): Locale {
 try { return Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().startsWith('fr') ? 'fr' : 'en'; } catch { return 'en'; }
}

/** The language the person chose last time, else the phone's language. A choice is saved at once; a storage failure only
 * means the choice is not remembered next time. */
export function useSavedLocale(store: LocaleStore, app: 'staff' | 'patient'): [Locale, (next: Locale) => void] {
 const key = 'medicuria.' + app + '.locale';
 const [locale, setLocale] = useState<Locale>(deviceLocale);
 const [chosen, setChosen] = useState(false);
 useEffect(() => {
  let live = true;
  store.getItem(key).then(v => { if (live && !chosen && (v === 'en' || v === 'fr')) setLocale(v); }).catch(() => undefined);
  return () => { live = false; };
 }, [store, key]); // eslint-disable-line react-hooks/exhaustive-deps
 const choose = useCallback((next: Locale) => {
  setChosen(true); setLocale(next);
  store.setItem(key, next).catch(() => undefined);
 }, [store, key]);
 return [locale, choose];
}
