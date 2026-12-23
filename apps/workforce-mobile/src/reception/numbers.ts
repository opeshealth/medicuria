/** The hospital's patient numbers for the records a screen shows. Until they are read, or without the right, the short record reference. */
import { useEffect, useState } from 'react';
import { people, recordNo } from '../drawn/wire/reception/common';

/** Patient reference (small letters) → hospital number, one batched read for the screen; the first 200 patients given. */
export function usePatientNumberMap(ids: (string | null | undefined)[]): ReadonlyMap<string, string> {
  const key = [...new Set(ids.filter((x): x is string => !!x).map((x) => x.toLowerCase()))].join(',');
  const [numbers, setNumbers] = useState<ReadonlyMap<string, string>>(new Map());
  useEffect(() => {
    if (!key) return;
    let on = true;
    people(key.split(',')).then((n) => { if (on) setNumbers(new Map([...n.values()].flatMap((p) => (p.patientNumber ? [[p.patientId.toLowerCase(), p.patientNumber] as const] : [])))); }).catch(() => { /* the short reference stays */ });
    return () => { on = false; };
  }, [key]);
  return numbers;
}
export function usePatientNumbers(ids: (string | null | undefined)[]): (id: string) => string {
  const numbers = usePatientNumberMap(ids);
  return (id) => recordNo(id, numbers.get(id.toLowerCase()));
}
