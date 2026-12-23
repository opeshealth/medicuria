/** The hospital's patient registry, searched by what the person knows. Used by the Patients page and by every form that asks for a patient. */
import { mx } from '../../../medicuria/gateway';
import type { Ctx } from '../types';
import { isoDate } from '../util';
import { patientNames, refuse, type PatientName } from './common';

/** The registry takes one way of looking at a time: record number, name (with a date of birth), date of birth, or phone. */
export function searchBody(raw: string): Record<string, string> | null {
  const q = raw.trim().replace(/\s+/g, ' ');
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
  const body = searchBody(text) ?? refuse('Type a name, the 8 characters of the record number, a phone number, or a date of birth as 24/12/1990.|Tapez un nom, les 8 caractères du n° de dossier, un téléphone, ou une date de naissance comme 24/12/1990.', ctx.lang);
  const found = (await mx.command<{ items?: { patientId: string; identityStatus: string }[] }>('clinical', 'POST', 'clinical/patients/search', body)).items ?? [];
  const names = await patientNames(found.map((x) => x.patientId));
  return found.slice(0, 100).map((x) => ({ legalName: null, dateOfBirth: null, estimatedAgeYears: null, administrativeSex: null, ...names.get(x.patientId), ...x }));
}
