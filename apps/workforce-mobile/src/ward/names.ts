/** Name, age and sex of the patients on an older ward screen: a bed or a medicine number alone does not say who the patient is. */
import { useEffect, useState } from 'react';
import { useA11y } from '../a11y/A11yProvider';
import { people, type People } from '../drawn/wire/doctor/common';
import type { Ctx } from '../drawn/wire/types';
import { patientLine } from './i18n';

/** Empty while the names are being read; "Name not read" when one could not be, never a reference in its place. */
export function usePatientLines(ids: (string | null | undefined)[]): (id: string | null | undefined) => string {
  const lang = useA11y().language === 'fr' ? 'fr' : 'en';
  const key = [...new Set(ids.filter((x): x is string => !!x).map((x) => x.toLowerCase()))].sort().join(',');
  /** Kept with the list and language it was read for. */
  const [read, setRead] = useState<{ key: string; lang: string; who: People | null } | null>(null);
  useEffect(() => {
    if (!key) return;
    let on = true;
    const done = (who: People | null) => { if (on) setRead({ key, lang, who }); };
    people(key.split(','), { desk: 'ward_nurse', lang, userId: '' }).then(done, () => done(null));
    return () => { on = false; };
  }, [key, lang]);
  const ctx: Ctx = { desk: 'ward_nurse', lang, userId: '' };
  return (id) => (id && read?.key === key && read.lang === lang ? patientLine(read.who, id, ctx) : '');
}
