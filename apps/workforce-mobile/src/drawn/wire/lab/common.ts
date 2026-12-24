/** Pieces shared by the laboratory, imaging and blood bank pages. No React Native here, so node can test it. */
import { ApiError } from '../../../api/client';
import { mx } from '../../../medicuria/gateway';
import { staffDirectory } from '../../../self/api';
import type { Bi } from '../../spec';
import type { Ctx, HomeWire, Lang, MissingWire, Option, Outcome, Tone, WireField, WireRow } from '../types';
import { hospitalDateTime, hospitalToday, join, showDateTime, showTime, typedDate, unclearNumber } from '../util';
import { unreadOf } from '../unread';

/** A record as the service gave it. */
export type R = Record<string, unknown>;
export const s = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
export const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(s).filter(Boolean) : []);
export const n = (v: unknown): number => Number(v ?? 0) || 0;
export const rawOf = (row: WireRow | null): R => (row?.raw ?? {}) as R;
export const say = (bi: Bi, lang: Lang): string => { const [e, f] = bi.split('|'); return lang === 'fr' ? f ?? e : e; };
/** Refused before anything leaves the phone, in the reader's language. */
export const stop = (bi: Bi, lang: Lang): never => { throw new ApiError(422, say(bi, lang)); };
/** The service's own refusal said in words that fit this form better than the general sentence. Anything else passes through. */
export async function saying<T>(work: Promise<T>, code: string, bi: Bi, lang: Lang): Promise<T> {
  try { return await work; } catch (e) {
    const d = (e instanceof ApiError ? e.data ?? {} : {}) as { code?: unknown; error?: unknown };
    if (e instanceof ApiError && e.status >= 400 && e.status < 500 && s(d.code ?? d.error) === code) return stop(bi, lang);
    throw e;
  }
}
export const sent = (message: Bi): Outcome => ({ kind: 'sent', message });

export const NO_PHONE: MissingWire = { kind: 'missing', why: 'The hospital’s system cannot take this from a phone yet.|Le système de l’hôpital ne peut pas encore recevoir ceci depuis un téléphone.' };
export const missing = (why: Bi): MissingWire => ({ kind: 'missing', why });
/** Drawn on the lines of these desks, whose jobs do not hold the rights the patient's record asks for (list of visits, notes). */
export const NO_PROFILE = { 'Open full profile': missing('This job does not open the patient’s full record. The line shows what is needed for this work.|Ce poste n’ouvre pas le dossier complet du patient. La ligne montre ce qu’il faut pour ce travail.') };

/** "FULL_BLOOD_COUNT" → "Full blood count": only for codes the hospital gave no name for. */
export const words = (code: unknown): string => { const t = s(code).replace(/[_.:-]+/g, ' ').trim().toLowerCase(); return t ? t[0].toUpperCase() + t.slice(1) : ''; };
/** A short laboratory code (HB, ALT, CD4, HBA1C) keeps its capitals; a longer one is read as a word. */
export const analyte = (code: unknown): string => (/^(?=.{2,6}$)([A-Z]{2,4}|[A-Z0-9]*\d[A-Z0-9]*)$/.test(s(code)) ? s(code) : words(code));
/** A code as people read it, or its plain words when the table does not know it. */
export const label = (table: Record<string, Bi>, code: unknown): Bi => table[s(code)] ?? words(code);

export const PRIORITY: Record<string, Bi> = { ROUTINE: 'Routine|Courant', URGENT: 'Urgent|Urgent', ASAP: 'As soon as possible|Dès que possible', STAT: 'Emergency|Urgence vitale' };
/** What a sample is. */
export const TUBE: Record<string, Bi> = { BLOOD: 'Blood|Sang', URINE: 'Urine|Urines', STOOL: 'Stool|Selles', SERUM: 'Serum|Sérum', PLASMA: 'Plasma|Plasma', CSF: 'Spinal fluid|Liquide céphalorachidien', SPUTUM: 'Sputum|Crachat', SWAB: 'Swab|Écouvillon' };
/** An order that goes first: its line is red until it is finished. */
export const goesFirst = (p: unknown) => ['STAT', 'ASAP', 'URGENT', 'EMERGENCY'].includes(s(p));
export const priorityTone = (p: unknown): Tone => (s(p) === 'STAT' ? 'bad' : s(p) === 'ROUTINE' ? 'plain' : 'warn');

/** Free text → a reason code the services accept (capital letters, digits, underscores, 3 to 64). '' when too short. */
export function reasonCode(text: string): string {
  const c = text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^[^A-Z]+/, '').slice(0, 64).replace(/_+$/, '');
  return /^[A-Z][A-Z0-9_]{2,63}$/.test(c) ? c : '';
}
export const REASON_CHECK: Bi = 'Write the reason in a few words.|Écrivez le motif en quelques mots.';

// ---------------------------------------------------------------- people

/** Short reference of a person or a record that has no name and no number. */
export const shortRef = (id: unknown): string => s(id).slice(0, 8).toUpperCase();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export type People = (id: unknown) => string;
/**
 * Names of the patients of one list: GET clinical/patients/names?ids=a,b (at most 50 a read, commas as written). A desk that may not
 * read names, or a failed read, leaves the patient number or the short record reference: the list itself is never held back for a name.
 */
export async function patientNames(ids: unknown[], lang: Lang): Promise<People> {
  const known = new Map<string, string>(), numbers = new Map<string, string>();
  const want = [...new Set(ids.map((x) => s(x).toLowerCase()).filter((x) => UUID.test(x)))].slice(0, 200);
  const parts: string[][] = [];
  for (let i = 0; i < want.length; i += 50) parts.push(want.slice(i, i + 50));
  await Promise.all(parts.map((p) => mx.get<{ items?: R[] }>('clinical', `clinical/patients/names?ids=${p.join(',')}`)
    .then((r) => { for (const x of r.items ?? []) { const id = s(x.patientId).toLowerCase(); if (s(x.legalName).trim()) known.set(id, s(x.legalName).trim()); if (x.patientNumber) numbers.set(id, s(x.patientNumber)); } }, () => undefined)));
  return (id) => known.get(s(id).toLowerCase()) ?? (s(id) ? `Patient ${numbers.get(s(id).toLowerCase()) ?? shortRef(id)}` : lang === 'fr' ? 'Patient non indiqué' : 'Patient not given');
}
/** Staff who can be named on a form, by their account. The signed-in person is left out where a second person is meant. */
export const staffOptions = (others = true) => async (ctx: Ctx): Promise<Option[]> => (await staffDirectory())
  .filter((p) => !!p.userRef && (!others || p.userRef !== ctx.userId))
  .map((p) => ({ value: s(p.userRef), label: join(p.displayName, p.role) }))
  .sort((a, b) => a.label.localeCompare(b.label));
/** Staff names by account; empty when the directory may not be read. */
export async function staffNames(): Promise<People> {
  const m = new Map<string, string>();
  for (const p of await staffDirectory().catch(() => [])) if (p.userRef && p.displayName) m.set(p.userRef.toLowerCase(), p.displayName);
  return (id) => m.get(s(id).toLowerCase()) ?? '';
}

// ---------------------------------------------------------------- forms

/** "24/12/2026 14:30" on the hospital's clock, for a time field that starts at now. The time is typed data, so sending again repeats it. */
export const nowTyped = (now = new Date()) => `${typedDate(hospitalToday(now))} ${showTime(now.toISOString(), 'en')}`;
/** The instant of a typed date and time; the field check has already refused anything unreadable. */
export function instant(v: string, lang: Lang): string { return hospitalDateTime(v) ?? stop('The date and time cannot be read.|La date et l’heure sont illisibles.', lang); }
export const notFuture = (v: string): Bi[] => { const t = hospitalDateTime(v); return t && Date.parse(t) > Date.now() + 60_000 ? ['The time is in the future.|L’heure est dans le futur.'] : []; };
/** A typed number as the services take it: digits and a point. */
export const digits = (v: string): string => (unclearNumber(v) ? v : v.replace(/[\s\u00a0\u202f]/g, '').replace(',', '.'));
export const whole = (v: string): boolean => /^\d+$/.test(digits(v));
export const WHOLE: Bi = 'Write a whole number.|Écrivez un nombre entier.';
/** A drawn yes/no choice. */
export const YES_NO: Bi[] = ['Yes|Oui', 'No|Non'];
export const tick = (l: Bi, req = true): WireField => ({ l, ty: 'checkbox', req });
/** Several facts in one choice, so a choice sent again after a lost answer is exactly the same. */
export const pack = (...v: unknown[]): string => JSON.stringify(v.map(s));
export const unpack = (v: string): string[] => { try { const x: unknown = JSON.parse(v); return Array.isArray(x) ? x.map(s) : []; } catch { return []; } };
/** Options as rows, with the record itself first and only when the form was opened from one. */
export const only = <T,>(row: WireRow | null, own: () => T, all: () => Promise<T[]>): Promise<T[]> => (row ? Promise.resolve([own()]) : all());

export const when = (iso: unknown, lang: Lang) => showDateTime(s(iso) || null, lang);
export const status = (e: unknown): number => (e instanceof ApiError ? e.status : 0);

/** Lines for a desk's home. A line whose read is refused is left out; when every read fails the last failure is thrown. */
export const home = (parts: ((ctx: Ctx) => Promise<Awaited<ReturnType<HomeWire>>>)[]): HomeWire => async (ctx) => {
  const r = await Promise.allSettled(parts.map((p) => p(ctx)));
  const bad = r.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
  if (bad.length === r.length && bad.length) throw bad[bad.length - 1].reason;
  return [...r.flatMap((x) => (x.status === 'fulfilled' ? x.value : [])).filter((x) => x.count > 0), ...unreadOf(r)];
};

// ---------------------------------------------------------------- payment before the service
/** The service itself says whether it waits for payment: never for an admitted or emergency patient, nor for an urgent request. */
export const WAITS_PAYMENT: { label: Bi; tone: Tone } = { label: 'Waits for payment|Attend le paiement', tone: 'warn' };
const NOT_PAID: Bi = 'Not paid yet: send the patient to the cashier|Pas encore payé : envoyez le patient à la caisse';
const NO_PRICE: Bi = 'No price yet: the cashier must price it|Pas encore de prix : la caisse doit le fixer';
const HELD: Record<string, Bi> = { NOT_PAID, UNPAID: NOT_PAID, PART_PAID: 'Paid in part: send the patient to the cashier for the rest|Payé en partie : envoyez le patient à la caisse pour le reste', NO_PRICE, NOT_CHARGED: NO_PRICE };
/** Why the test waits, or that nothing holds it. Empty when the service sends no payment facts. */
export const payment = (x: R, lang: Lang): string => {
  if (x.paymentHolds === true) return say(HELD[s(x.paymentState)] ?? 'Ask the cashier|Demandez à la caisse', lang);
  return s(x.paymentState) === 'PAID' ? say('Paid|Payé', lang) : x.paysLater === true ? say('Pays later: do not wait for payment|Paie plus tard : n’attendez pas le paiement', lang) : '';
};
