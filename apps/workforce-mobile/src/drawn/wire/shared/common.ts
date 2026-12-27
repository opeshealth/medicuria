/** Pieces every shared page uses: reads that a job may not make, names for ids, one-line text, my own staff record. */
import { ApiError } from '../../../api/client';
import { mx } from '../../../medicuria/gateway';
import { jobOf } from '../../../medicuria/jobs';
import { rightIsOff } from '../../../medicuria/modulesOff';
import { staffDirectory, type DirectoryRow } from '../../../self/api';
import { getSession } from '../../../shell/session';
import type { Bi } from '../../spec';
import type { Ctx, Lang, Needs, Option, OpenWire, WireRow } from '../types';
import { hospitalToday, serviceCode, typedDate } from '../util';

export type Json = Record<string, unknown>;
export const say = (b: Bi, lang: Lang) => { const [en, fr] = b.split('|'); return lang === 'fr' && fr ? fr : en; };
export const refuse = (b: Bi, lang: Lang): never => { throw new ApiError(422, say(b, lang)); };
/** A refusal whose reason the service names is said in plain words; every other failure passes as it is. */
export const told = <T,>(p: Promise<T>, why: Record<string, Bi>, lang: Lang): Promise<T> =>
  p.catch((e: unknown) => { const b = e instanceof ApiError ? why[serviceCode(e)] : undefined; if (!b) throw e; throw new ApiError(422, say(b, lang), (e as ApiError).data); });
/** The hospital runs an older build of the service, without this route: Spring's own 404, not the service's not_found. */
export const noRoute = (e: unknown) => e instanceof ApiError && e.status === 404 && serviceCode(e) === 'Not Found';
/** Does the person's job hold one of these rights ("a+b": both)? Used to leave out a read that would only be refused. A job the app does not know is always asked for. */
export const can = (...needs: Needs): boolean => {
  const j = jobOf(getSession().job);
  return needs.some((n) => n.split('+').every((r) => !rightIsOff(r) && (!j || j.rights.includes(r))));
};
/** The services take one line of text: line breaks typed on the phone become spaces. */
export const oneLine = (v: string) => v.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
export const tooLong = (v: string, max: number, name: Bi): Bi[] => {
  const n = oneLine(v).length, [en, fr] = name.split('|');
  return n > max ? [`${en}: at most ${max} characters (${n} now).|${fr} : ${max} caractères au plus (${n} actuellement).`] : [];
};
export const tooShort = (v: string, min: number, name: Bi): Bi[] => {
  const [en, fr] = name.split('|');
  return oneLine(v).length < min ? [`${en}: write at least ${min} characters.|${fr} : écrivez au moins ${min} caractères.`] : [];
};
/** "SENT_AWAY" → "Sent away": only for a value the hospital added that the app has no words for yet. */
export const words = (v: string | null | undefined) => (v ? v.charAt(0).toUpperCase() + v.slice(1).toLowerCase().replace(/_/g, ' ') : '');
/** The hospital patient numbers (SPH-0000123) the registry sent with the names, in this phone's memory only. */
const numbers = new Map<string, string>();
/** Sign-out: the next person on this phone finds no patient number of the last one. */
export const forgetNumbers = () => numbers.clear();
export const keepNumbers = (rows: { patientId: string; patientNumber?: string | null }[]) => { for (const r of rows) if (r.patientNumber) numbers.set(r.patientId, r.patientNumber); };
/** The number on the patient's card; the short reference only when the registry gave no number. */
export const recordNo = (id: string | null | undefined) => (id && numbers.get(id)) || ref(id);
/** Short reference for an id that has no name. */
export const ref = (id: string | null | undefined) => (id ? id.slice(0, 8).toUpperCase() : '');
export const rawOf = <T,>(row: WireRow | null): T => {
  if (!row?.raw) throw new ApiError(422, 'Open the record from the list again.');
  return row.raw as T;
};
export const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
export const todayTyped = () => typedDate(hospitalToday());
export const page = (screen: string): OpenWire => ({ kind: 'open', href: () => `/(staff)/desk/${screen}` });
export const route = (href: string, needs?: Needs): OpenWire => ({ kind: 'open', href: () => href, needs });

/** A read this job may not make is left out; every other failure is shown. */
export const ifAllowed = <T,>(p: Promise<T>): Promise<T | null> => p.catch((e: unknown) => { if (e instanceof ApiError && e.status === 403) return null; throw e; });
/** Several reads for one list. When the person may make none of them, that is said. */
export async function readAll<T>(reads: Promise<T>[]): Promise<T[]> {
  const got = await Promise.all(reads.map(ifAllowed));
  const ok = got.filter((x): x is Awaited<T> & T => x !== null);
  if (!ok.length && reads.length) await reads[0];
  return ok;
}
/** A name is a help, never a reason to hide the list. */
const orEmpty = <T,>(p: Promise<T[]>): Promise<T[]> => p.catch(() => []);

/** Names of colleagues by their sign-in reference and by their staff record. */
export async function staffNames(): Promise<(id: string | null | undefined) => string> {
  const map = new Map<string, string>();
  for (const r of await orEmpty(staffDirectory())) { if (!r.displayName) continue; map.set(r.id, r.displayName); if (r.userRef) map.set(r.userRef, r.displayName); }
  return (id) => (id ? map.get(id) ?? '' : '');
}
const optionLabel = (r: DirectoryRow) => [r.displayName, r.role && words(r.role), r.department].filter(Boolean).join(' · ');
const sorted = (o: Option[]) => o.sort((a, b) => a.label.localeCompare(b.label));
/** Colleagues who can sign in, chosen by their sign-in reference. */
export const signedColleagues = async (ctx: Ctx): Promise<Option[]> =>
  sorted((await staffDirectory()).filter((r) => r.userRef && r.displayName && r.userRef !== ctx.userId).map((r) => ({ value: r.userRef!, label: optionLabel(r) })));
/** Colleagues chosen by their staff record (rosters). */
export const staffColleagues = async (ctx: Ctx): Promise<Option[]> =>
  sorted((await staffDirectory()).filter((r) => r.displayName && r.userRef !== ctx.userId).map((r) => ({ value: r.id, label: optionLabel(r) })));

export type PatientName = { patientId: string; legalName: string | null; dateOfBirth: string | null; estimatedAgeYears: number | null; administrativeSex: string | null; patientNumber?: string | null };
/** Names for at most 100 patients, 50 a read; the registry splits the ids at plain commas and refuses %2C, so they go in the path as written. Without the right to read them the map stays empty. */
export async function patientNames(ids: (string | null | undefined)[]): Promise<Map<string, PatientName>> {
  const all = [...new Set(ids.filter((x): x is string => !!x))].slice(0, 100);
  const parts: string[][] = [];
  for (let i = 0; i < all.length; i += 50) parts.push(all.slice(i, i + 50));
  const got = await Promise.all(parts.map((p) => orEmpty(mx.get<{ items?: PatientName[] }>('clinical', `clinical/patients/names?ids=${p.join(',')}`).then((r) => r.items ?? []))));
  keepNumbers(got.flat());
  return new Map(got.flat().map((p) => [p.patientId, p]));
}
export const patientLabel = (names: Map<string, PatientName>, id: string | null | undefined, lang: Lang) =>
  (id ? names.get(id)?.legalName || `${lang === 'fr' ? 'Dossier' : 'Record'} ${recordNo(id)}` : '');

export type HrProfile = {
  linked: boolean;
  employment?: { id: string; staffNumber?: string | null; givenName?: string | null; familyName?: string | null; departmentName?: string | null; positionTitle?: string | null };
  credentials?: { id: string; kind: string; title: string | null; number: string | null; issuer: string | null; expiresOn: string | null; status: string; decisionNote?: string | null; version: number }[];
};
export const NOT_LINKED: Bi = 'Your sign-in is not linked to a staff record yet. Ask human resources to link it.|Votre connexion n’est pas encore liée à une fiche du personnel. Demandez aux ressources humaines de la lier.';
/** Own working time, leave, pay and certificates: every member of staff. */
export const SELF: Needs = ['staff:self_profile'];
const HR_REFUSED: Record<string, Bi> = {
  staff_record_not_linked: NOT_LINKED,
  facility_zone_not_configured: 'The hospital’s time zone is not set yet, so days and hours cannot be shown. The administrator sets it in the hospital settings.|Le fuseau horaire de l’hôpital n’est pas encore réglé : les jours et les heures ne peuvent pas être affichés. L’administrateur le règle dans les paramètres de l’hôpital.',
};
/** A read of the human resources service, with its known refusals in plain words. */
export const hrRead = <T,>(p: Promise<T>, lang: Lang, more: Record<string, Bi> = {}) => told(p, { ...HR_REFUSED, ...more }, lang);
export const myProfile = () => mx.get<HrProfile>('hr', 'hr/me/profile');
export async function myStaff(lang: Lang) {
  const p = await myProfile();
  return p.linked && p.employment ? p.employment : refuse(NOT_LINKED, lang);
}
