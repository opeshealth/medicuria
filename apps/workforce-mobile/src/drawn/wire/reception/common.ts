/** What the reception, kiosk, records and gate pages share: patient look-up, names, and safe re-sending. Plain TypeScript, tested in node. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, Lang, MissingWire, Option, Tone, Values, WireField, WireRow } from '../types';
import { hospitalInstant, isoDate, join, showDate, showSex, typedDate } from '../util';

export const pick = (ctx: Ctx | Lang, en: string, fr: string) => ((typeof ctx === 'string' ? ctx : ctx.lang) === 'fr' ? fr : en);
export const missing = (why: Bi): MissingWire => ({ kind: 'missing', why });
/** A refusal found by the phone before anything is sent; the entry may be corrected and sent again. */
export const refuse = (ctx: Ctx, en: string, fr: string) => new ApiError(422, pick(ctx, en, fr));
export const statusOf = (e: unknown) => (e instanceof ApiError ? e.status : null);
/** Reads something extra; a refusal by permission (or a service not switched on) leaves it out, any other failure is thrown. */
export async function optional<T>(read: Promise<T>, without: T): Promise<T> {
  try { return await read; } catch (e) {
    if ([403, 404, 503].includes(statusOf(e) ?? 0)) return without;
    throw e;
  }
}

/** What was read for one send is kept with its key, so sending again after a lost answer carries exactly the same body. */
const pinned = new Map<string, unknown>();
export async function once<T>(key: string, read: () => Promise<T> | T): Promise<T> {
  if (pinned.has(key)) return pinned.get(key) as T;
  const v = await read();
  pinned.set(key, v);
  if (pinned.size > 100) pinned.delete(pinned.keys().next().value!);
  return v;
}

/** Record number read aloud at the desk: the first block of the patient reference, as on the web. */
export const recordNo = (patientId: string) => patientId.slice(0, 8).toUpperCase();
export type Person = { patientId: string; legalName: string | null; dateOfBirth: string | null; estimatedAgeYears: number | null; administrativeSex: string | null };

/** Names of the patients on a list, fifty per call. A job that may not read names sees the record number instead.
 * The registry splits the list at plain commas and refuses an encoded one (%2C), so the ids are written into the path as they are. */
export async function people(ids: (string | null | undefined)[]): Promise<Map<string, Person>> {
  const all = [...new Set(ids.filter((x): x is string => !!x))].slice(0, 200);
  const parts = Array.from({ length: Math.ceil(all.length / 50) }, (_, i) => all.slice(i * 50, i * 50 + 50));
  const got = await Promise.all(parts.map((p) => optional(mx.get<{ items?: Person[] }>('clinical', `clinical/patients/names?ids=${p.join(',')}`), { items: [] })));
  return new Map(got.flatMap((g) => g.items ?? []).map((p) => [p.patientId, p]));
}
export const nameOf = (names: Map<string, Person>, id: string | null | undefined, ctx: Ctx) => (id ? names.get(id)?.legalName || `${pick(ctx, 'Record', 'Dossier')} ${recordNo(id)}` : '');
export const personLine = (p: Person, lang: Lang) => join(p.legalName, p.dateOfBirth ? showDate(p.dateOfBirth, lang) : p.estimatedAgeYears != null ? (lang === 'fr' ? `environ ${p.estimatedAgeYears} ans` : `about ${p.estimatedAgeYears} years`) : null,
  showSex(p.administrativeSex, lang), recordNo(p.patientId));

type Search = { legalName?: string; dateOfBirth?: string; phone?: string; recordPrefix?: string };
export const search = async (by: Search) => (await mx.command<{ items?: { patientId: string }[] }>('clinical', 'POST', 'clinical/patients/search', by)).items?.map((x) => x.patientId) ?? [];

const NO_MATCH = ['No record matches this number and date of birth. Check both, or ask the person again.', 'Aucun dossier ne correspond à ce numéro et à cette date de naissance. Vérifiez les deux, ou demandez à nouveau.'] as const;
/** One record from two things the person says: its number (or telephone) and the date of birth. Never a guess: anything but one match is refused. */
export async function recordBy(ctx: Ctx, typed: string, birth: string): Promise<Person> {
  const t = typed.trim(), dob = isoDate(birth), flat = t.replace(/[\s-]/g, '').toLowerCase();
  const by: Search | null = /^[0-9a-f]{8}$/.test(flat) ? { recordPrefix: flat } : /^\+?[\d\s().-]{6,20}$/.test(t) ? { phone: t } : null;
  if (!by) throw refuse(ctx, 'Type the 8 characters of the record number, or the telephone number.', 'Saisissez les 8 caractères du numéro de dossier, ou le numéro de téléphone.');
  const ids = await search(by);
  const hits = [...(await people(ids)).values()].filter((p) => p.dateOfBirth && p.dateOfBirth === dob);
  if (hits.length !== 1) throw refuse(ctx, ...NO_MATCH);
  return hits[0];
}
/** One record from its number alone, for the records office; the name is shown back in the answer. */
export async function recordByNumber(ctx: Ctx, typed: string): Promise<string> {
  const flat = typed.replace(/[\s-]/g, '').toLowerCase();
  if (!/^[0-9a-f]{8}$/.test(flat)) throw refuse(ctx, `"${typed}" is not a record number. It has 8 characters.`, `« ${typed} » n’est pas un numéro de dossier. Il compte 8 caractères.`);
  const ids = await search({ recordPrefix: flat });
  if (ids.length !== 1) throw refuse(ctx, `No single record has the number ${typed}.`, `Aucun dossier unique ne porte le numéro ${typed}.`);
  return ids[0];
}

/* ---- choosing the patient's record for someone at the desk ---- */
export const OTHER = 'other';
/** The three fields that name the record: found ones to choose from, or another one by its number and date of birth. */
export const recordFields = (options: (ctx: Ctx, row: WireRow | null) => Promise<Option[]>, at = 0): WireField[] => [
  { l: 'Patient record|Dossier du patient', ty: 'select', req: true, options, hint: 'Compare the name and the date of birth with the person.|Comparez le nom et la date de naissance avec la personne.' },
  { l: 'Record number or telephone|Numéro de dossier ou téléphone', ty: 'text', req: true, when: (v) => v[at] === OTHER },
  { l: 'Date of birth|Date de naissance', ty: 'date', req: true, when: (v) => v[at] === OTHER },
];
export const otherRecord = (ctx: Ctx): Option => ({ value: OTHER, label: pick(ctx, 'Another record', 'Un autre dossier') });
export const chosenRecord = async (ctx: Ctx, v: Values, at = 0) => (v[at] === OTHER ? (await recordBy(ctx, v[at + 1] ?? '', v[at + 2] ?? '')).patientId : v[at]);

export const CHECKED_WITH: WireField = {
  l: 'Identity checked with|Identité vérifiée avec', ty: 'select', req: true, o: ['Identity card|Carte d’identité', 'Patient card|Carte patient', 'Known relative|Proche connu'],
  hint: 'Check before you answer. The hospital’s system does not keep which one it was.|Vérifiez avant de répondre. Le système de l’hôpital ne garde pas laquelle.',
};

/** One hospital day as two instants. */
export function dayBounds(iso: string): { from: string; to: string } {
  const next = new Date(Date.parse(`${iso}T12:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
  return { from: hospitalInstant(typedDate(iso), '00:00')!, to: hospitalInstant(typedDate(next), '00:00')! };
}
export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Service codes in plain letters when a service gives no name: GENERAL_MEDICINE → General medicine. */
export const words = (code: string | null | undefined) => { const s = (code ?? '').replace(/_/g, ' ').toLowerCase(); return s ? s[0].toUpperCase() + s.slice(1) : ''; };
export const patientPath = (id: string, rest = '') => `clinical/patients/${seg(id)}${rest}`;

/** Patient card: what the registry holds, nothing more. */
export async function patientCard(ctx: Ctx, patientId: string | null | undefined) {
  if (!patientId) throw refuse(ctx, 'Confirm who this person is first; the card is printed from the record.', 'Confirmez d’abord l’identité ; la carte s’imprime à partir du dossier.');
  const p = await mx.get<Person>('clinical', patientPath(patientId));
  return {
    number: recordNo(patientId),
    facts: [['Name|Nom', p.legalName], ['Date of birth|Date de naissance', showDate(p.dateOfBirth, ctx.lang)], ['Age (estimated)|Âge (estimé)', p.dateOfBirth ? null : p.estimatedAgeYears],
      ['Sex|Sexe', showSex(p.administrativeSex, ctx.lang)], ['Record number|Numéro de dossier', recordNo(patientId)]] as [Bi, string | number | null][],
  };
}
/** Several home counts at once: a refused one is left out; when none can be read, the last failure is thrown. */
export type HomeLine = { label: Bi; count: number; screen: string; tone?: Tone };
export async function homeLines(reads: Promise<HomeLine[]>[]): Promise<HomeLine[]> {
  const got = await Promise.allSettled(reads);
  const ok = got.filter((g): g is PromiseFulfilledResult<HomeLine[]> => g.status === 'fulfilled');
  if (!ok.length && got.length) throw (got[got.length - 1] as PromiseRejectedResult).reason;
  const broken = got.find((g): g is PromiseRejectedResult => g.status === 'rejected' && statusOf(g.reason) !== 403);
  if (broken && !ok.some((g) => g.value.length)) throw broken.reason;
  return ok.flatMap((g) => g.value);
}
