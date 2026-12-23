/** The hospital's patient registry, searched by what the person knows. Used by the Patients page and by every form that asks for a patient. */
import { mx } from '../../../medicuria/gateway';
import type { Ctx } from '../types';
import { isoDate } from '../util';
import { keepNumbers, patientNames, refuse, type PatientName } from './common';

/** What was typed or scanned is the number on the patient's card: SPH-0000123, sph 123, 0000123 or 123. Longer digits are a telephone; two digits alone are too few, so 12 is typed 0000012 or SPH 12. */
const isPatientNumber = (q: string) => (/^\d+$/.test(q) ? /[1-9]/.test(q) && /^(\d{3,5}|0\d{5,6}|00\d{4,8})$/.test(q)
  : !/^[0-9a-f]{8}$/i.test(q) && (/^(?=[a-z0-9]*[a-z])[a-z0-9]{1,6} ?[-\u2010-\u2015\u2212] ?\d{1,18}$/i.test(q) || /^[a-z]{1,6} ?\d{1,18}$/i.test(q)));
/** The registry takes one way of looking at a time: patient number, older record number, name (with a date of birth), date of birth, or phone. */
export function searchBody(raw: string): Record<string, string> | null {
  const q = raw.trim().replace(/\s+/g, ' ');
  if (isPatientNumber(q)) return { patientNumber: q };
  if (/^(?=.*\d)[0-9a-f]{8}$/i.test(q)) return { recordPrefix: q.toLowerCase() };
  const born = /^(.*?)\s*(\d{1,2}\/\d{1,2}\/\d{4})$/.exec(q);
  if (born) {
    const dateOfBirth = isoDate(born[2]);
    return !dateOfBirth || /\d/.test(born[1]) ? null : born[1] ? { legalName: born[1], dateOfBirth } : { dateOfBirth };
  }
  if (/^\+?[\d\s().-]+$/.test(q)) return q.replace(/\D/g, '').length >= 6 ? { phone: q.replace(/[^\d+]/g, '') } : null;
  return q.length >= 2 && !/\d/.test(q) ? { legalName: q } : null;
}
export type Found = PatientName & { identityStatus?: string | null };
export async function registrySearch(ctx: Ctx, text: string): Promise<Found[]> {
  const body = searchBody(text) ?? refuse('Type a name, the patient number, a phone number, or a date of birth as 24/12/1990.|Tapez un nom, le n° de patient, un téléphone, ou une date de naissance comme 24/12/1990.', ctx.lang);
  const found = (await mx.command<{ items?: { patientId: string; identityStatus: string; patientNumber?: string | null }[] }>('clinical', 'POST', 'clinical/patients/search', body)).items ?? [];
  keepNumbers(found);
  const names = await patientNames(found.map((x) => x.patientId));
  return found.slice(0, 100).map((x) => ({ legalName: null, dateOfBirth: null, estimatedAgeYears: null, administrativeSex: null, ...names.get(x.patientId), ...x }));
}
