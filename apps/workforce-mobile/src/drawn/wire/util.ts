/** Small shared pieces for the wiring files. No React Native here, so node can test it. */
import { HR_OFF } from '../../medicuria/modulesOff';
import type { Lang, Values, WireField } from './types';

/** The hospital's zone; replaced by the hospital's own setting once read (hospitalTime.ts). */
let zone = 'Africa/Douala';
export const setWireZone = (z: string) => { zone = z; };
export const wireZone = () => zone;

/** The hospital's way of writing a day and the name of its currency, from its profile (hospital/display.ts). Shown days, typed days and the hint in the field always agree. */
export type DayOrder = 'DD/MM/YYYY' | 'MM/DD/YYYY' | 'YYYY-MM-DD';
let order: DayOrder = 'DD/MM/YYYY';
let currency = 'FCFA';
export const setDayOrder = (o: DayOrder) => { order = o; };
/** The CFA franc is FCFA as people write it here; any other currency is shown by its code. */
export const setCurrency = (code: string) => { currency = code === 'XAF' ? 'FCFA' : code; };
/** Text of a page that names the currency of the hospital ("Amount FCFA"). */
export const withCurrency = (text: string) => (currency === 'FCFA' ? text : text.replace(/\bFCFA\b/g, currency));
/** Turns the day of "24/12/2026" or "24/12/2026, 14:00" into the hospital's order. */
const inOrder = (text: string) => (order === 'DD/MM/YYYY' ? text : text.replace(/(\d{2})\/(\d{2})\/(\d{4})/, order === 'MM/DD/YYYY' ? '$2/$1/$3' : '$3-$2-$1'));
/** The hint of a field where a day is typed: DD/MM/YYYY, in French JJ/MM/AAAA. */
export const dayHint = (lang: Lang) => (lang === 'fr' ? order.replace('DD', 'JJ').replace('YYYY', 'AAAA') : order);

const pad = (n: number) => String(n).padStart(2, '0');
type Wall = { y: number; mo: number; d: number; h: number; mi: number };
/** What the hospital's clock shows at an instant. Phones differ in what they know of dates: one way after the other is tried, so no page stops on it. */
function wallClock(ms: number, tz: string): Wall {
  const o: Intl.DateTimeFormatOptions = { hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' };
  const good = (y: number, mo: number, d: number, h: number, mi: number): Wall | null => ([y, mo, d, h, mi].every(Number.isFinite) && y > 1900 && mo >= 1 && mo <= 12 && d >= 1 ? { y, mo, d, h: h % 24, mi } : null);
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { ...o, timeZone: tz }).formatToParts(new Date(ms)).map((x) => [x.type, Number(x.value)]));
    const w = good(p.year, p.month, p.day, p.hour, p.minute); if (w) return w;
  } catch { /* the next way */ }
  try {
    const [d, mo, y, h, mi] = (new Intl.DateTimeFormat('en-GB', { ...o, timeZone: tz }).format(new Date(ms)).match(/\d+/g) ?? []).map(Number);
    const w = good(y, mo, d, h, mi); if (w) return w;
  } catch { /* the next way */ }
  // Cameroon is one hour ahead all year. For another zone no time is better than a wrong one.
  const ahead = ({ UTC: 0, 'Africa/Douala': 60 } as Record<string, number | undefined>)[tz];
  if (ahead === undefined) throw new Error('This phone does not know the hospital’s time zone.');
  const t = new Date(ms + ahead * 60_000);
  return { y: t.getUTCFullYear(), mo: t.getUTCMonth() + 1, d: t.getUTCDate(), h: t.getUTCHours(), mi: t.getUTCMinutes() };
}
/** A number as it is written in the person's language, also on a phone that cannot do it by itself. */
export function showNumber(n: number, lang: Lang, digits: { min?: number; max?: number } = {}): string {
  const max = digits.max ?? Math.max(3, digits.min ?? 0);
  try { return new Intl.NumberFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { minimumFractionDigits: digits.min ?? 0, maximumFractionDigits: max }).format(n); }
  catch {
    const [w, f = ''] = Math.abs(n).toFixed(max).split('.'), cut = f.replace(/0+$/, '').padEnd(digits.min ?? 0, '0');
    return `${n < 0 ? '-' : ''}${w.replace(/\B(?=(\d{3})+$)/g, lang === 'fr' ? '\u202f' : ',')}${cut ? (lang === 'fr' ? ',' : '.') + cut : ''}`;
  }
}
/** "24/12/2026" → "2026-12-24", read in the order the hospital writes a day; null when it is not a real date. */
export function isoDate(v: string): string | null {
  const yearFirst = order === 'YYYY-MM-DD';
  const m = (yearFirst ? /^\s*(\d{4})[/.\- ](\d{1,2})[/.\- ](\d{1,2})\s*$/ : /^\s*(\d{1,2})[/.\- ](\d{1,2})[/.\- ](\d{4})\s*$/).exec(v ?? '');
  if (!m) return null;
  const [a, b, c] = [Number(m[1]), Number(m[2]), Number(m[3])], [d, mo, y] = yearFirst ? [c, b, a] : order === 'MM/DD/YYYY' ? [b, a, c] : [a, b, c];
  const t = new Date(Date.UTC(y, mo - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d ? `${y}-${pad(mo)}-${pad(d)}` : null;
}
/** "2026-12-24…" → "24/12/2026" in the hospital's order, for filling a date field. */
export const typedDate = (iso: string | null | undefined) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? inOrder(`${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`) : '');
export function isoTime(v: string): string | null {
  const m = /^\s*(\d{1,2})[:hH](\d{2})\s*$/.exec(v ?? '');
  return m && Number(m[1]) < 24 && Number(m[2]) < 60 ? `${pad(Number(m[1]))}:${m[2]}` : null;
}
/** "12/2026" → "2026-12". */
export function isoMonth(v: string): string | null {
  const m = /^\s*(\d{1,2})[/.\- ](\d{4})\s*$/.exec(v ?? '');
  return m && Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${m[2]}-${pad(Number(m[1]))}` : null;
}
/** A date and a time on the hospital's clock → an instant, whatever zone the phone is set to. */
export function hospitalInstant(date: string, time: string, tz = zone): string | null {
  const d = isoDate(date), t = isoTime(time);
  if (!d || !t) return null;
  const guess = Date.parse(`${d}T${t}:00Z`);
  const wall = (ms: number) => { const w = wallClock(ms, tz); return Date.UTC(w.y, w.mo - 1, w.d, w.h, w.mi); };
  const first = guess - (wall(guess) - guess);
  return new Date(first - (wall(first) - guess)).toISOString();
}
/** "24/12/2026 14:30" (or "24/12/2026") → an instant. */
export function hospitalDateTime(v: string, tz = zone): string | null {
  const [d, t] = (v ?? '').trim().split(/\s+/);
  return hospitalInstant(d ?? '', t ?? '00:00', tz);
}
/** "1,000" is a thousand in English and one in French: such a number is never guessed, it is refused and typed again. "0,125" is clear. */
export const unclearNumber = (v: string): boolean => /^-?[1-9]\d{0,2},\d{3}$/.test((v ?? '').replace(/[\s\u00a0\u202f]/g, ''));
/** Whole or decimal number typed with a comma, a point or spaces; null when it is not one. */
export function num(v: string): number | null {
  let s = (v ?? '').replace(/[\s\u00a0\u202f]/g, '');
  if (unclearNumber(s)) return null;
  // "1.000.000" or "1,000,000": two groups or more can only be thousands.
  if (/^-?\d{1,3}(\.\d{3}){2,}$/.test(s) || /^-?\d{1,3}(,\d{3}){2,}$/.test(s)) s = s.replace(/[.,]/g, '');
  s = s.replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

const fmt = (iso: string | null | undefined, o: Intl.DateTimeFormatOptions, lang: Lang) => {
  if (!iso) return '';
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso);
  const t = new Date(dateOnly ? iso + 'T12:00:00Z' : iso);
  if (Number.isNaN(t.getTime())) return '';
  try { return new Intl.DateTimeFormat(lang === 'fr' ? 'fr-FR' : 'en-GB', { ...o, timeZone: dateOnly ? 'UTC' : zone }).format(t); }
  catch {
    const w = wallClock(t.getTime(), dateOnly ? 'UTC' : zone);
    const date = [o.day && pad(w.d), o.month && pad(w.mo), o.year && w.y].filter(Boolean).join('/'), time = o.hour || o.minute ? `${pad(w.h)}:${pad(w.mi)}` : '';
    return [date, time].filter(Boolean).join(' ') || `${pad(w.d)}/${pad(w.mo)}/${w.y}`;
  }
};
/** Any other shape of a date or time on a page: always the hospital's clock, never the phone's (tests/hospital-clock.test.mjs). */
export const showAs = (at: string | Date | null | undefined, o: Intl.DateTimeFormatOptions, lang: Lang) => fmt(at instanceof Date ? at.toISOString() : at, o, lang);
/** The hour on the hospital's clock, 0 to 23. */
export const hospitalHour = (iso: string) => Number(showTime(iso, 'en').slice(0, 2));
/** "2026-12-24" and n days later. */
export const daysAfter = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const showDate = (iso: string | null | undefined, lang: Lang) => inOrder(fmt(iso, { day: '2-digit', month: '2-digit', year: 'numeric' }, lang));
export const showTime = (iso: string | null | undefined, lang: Lang) => fmt(iso, { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, lang);
export const showDateTime = (iso: string | null | undefined, lang: Lang) => inOrder(fmt(iso, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }, lang));
/** Today on the hospital's clock, "2026-12-24". */
export const hospitalToday = (now = new Date()) => { const w = wallClock(now.getTime(), zone); return `${w.y}-${pad(w.mo)}-${pad(w.d)}`; };
export const fcfa = (n: number | string | null | undefined, lang: Lang) => (n === null || n === undefined || n === '' ? '' : `${showNumber(Number(n), lang, { max: 0 })} ${currency}`);
/** Parts that exist, joined with " · ". */
export const join = (...x: (string | number | null | undefined | false)[]) => x.filter((v) => v !== null && v !== undefined && v !== false && String(v).trim() !== '').join(' · ');
/** Male and female are the only two; not yet recorded is said, never chosen. */
export const showSex = (v: string | null | undefined, lang: Lang) => (/^m/i.test(v ?? '') ? (lang === 'fr' ? 'Masculin' : 'Male') : /^f/i.test(v ?? '') ? (lang === 'fr' ? 'Féminin' : 'Female') : lang === 'fr' ? 'Non renseigné' : 'Not recorded');

/** A second command of the same send needs its own key; the same step of the same send always gets the same one. */
export function stepKey(key: string, step: number): string {
  if (step === 0) return key;
  const tail = (parseInt(key.slice(-6), 16) + step) % 0x1000000;
  return key.slice(0, -6) + tail.toString(16).padStart(6, '0');
}

export const shown = (f: WireField, v: Values) => !f.when || f.when(v);
/** Fields left empty that must be filled, and fields whose date, time or number cannot be read. */
export function checkFields(fields: WireField[], values: Values): { missing: number[]; wrong: number[] } {
  const missing: number[] = [], wrong: number[] = [];
  fields.forEach((f, i) => {
    if (!shown(f, values)) return;
    const v = (values[i] ?? '').trim();
    if (!v) { if (f.req) missing.push(i); return; }
    const ok = f.ty === 'date' ? isoDate(v) : f.ty === 'time' ? isoTime(v) : f.ty === 'month' ? isoMonth(v) : f.ty === 'datetime' ? hospitalDateTime(v) && isoTime(v.split(/\s+/)[1] ?? '')
      : f.ty === 'number' ? num(v) !== null : f.ty === 'email' ? /^\S+@\S+\.\S+$/.test(v) : f.ty === 'tel' ? /^\+?[\d\s().-]{6,20}$/.test(v) : true;
    if (!ok) wrong.push(i);
  });
  return { missing, wrong };
}

/**
 * What an answer means for something just sent. 'unknown': no answer, or the hospital broke off, so it may have been recorded:
 * only the same entry with the same key may be sent again. 'refused': it was not recorded and may be corrected.
 */
export const afterSend = (status: number): 'unknown' | 'signin' | 'refused' => (status === 0 || status === 408 || status >= 500 && status !== 501 && status !== 503 ? 'unknown' : status === 401 ? 'signin' : 'refused');

/**
 * What happens to the key of an entry that did not get a yes. `status` null: a mistake on the phone, nothing was sent. `wasUnknown`: an earlier try
 * of this same entry never got its answer. That try may have been recorded, so no later refusal frees the key: only a yes, or the person who looked
 * in the list and chooses to change the entry.
 */
export function keyAfter(status: number | null, wasUnknown: boolean): { keep: boolean; unknown: boolean } {
  const after = status === null ? 'refused' : afterSend(status);
  const unknown = wasUnknown || after === 'unknown';
  return { keep: unknown || after === 'signin', unknown };
}

/** The code of a refusal, 'unavailable' without one. Clinical services answer {code}, the others {error: code}. */
export function serviceCode(e: unknown): string {
  const d = ((e instanceof Error && (e as { data?: unknown }).data) || {}) as { code?: unknown; error?: unknown };
  return typeof d.code === 'string' ? d.code : typeof d.error === 'string' ? d.error : 'unavailable';
}

/** Plain words for an answer that is not yes. The service's own sentence is kept when it is a sentence, not a code. */
export function refusalWords(status: number, message: string | undefined, fr: boolean): string {
  const own = message && /^\s*[A-ZÀ-Ý«].*\s/.test(message) && !/^Request failed/.test(message) ? message.trim() : '';
  if (message === 'payment_required') return fr ? 'Le patient n’a pas encore payé. Envoyez-le à la caisse, puis réessayez.' : 'The patient has not paid yet. Send them to the cash desk, then try again.';
  if (message === 'payment_price_missing') return fr ? 'Il n’y a pas encore de prix. Demandez à la caisse de fixer le prix ; le patient paie ensuite.' : 'There is no price yet. Ask the cash desk to set the price; the patient then pays.';
  if (status === 0) return fr ? 'Pas de réponse de l’hôpital. Vérifiez le réseau, puis réessayez.' : 'No answer from the hospital. Check the network, then try again.';
  if (status === 401) return fr ? 'Votre session a pris fin. Reconnectez-vous ; votre saisie est gardée.' : 'Your session has ended. Sign in again; what you typed is kept.';
  if (status === 403 && (message === HR_OFF.en || message === HR_OFF.fr)) return HR_OFF[fr ? 'fr' : 'en'];
  if (status === 403) return fr ? 'Vous n’avez pas l’autorisation de faire ceci. Demandez à votre responsable.' : 'You do not have permission to do this. Ask your manager.';
  if (status === 404) return own || (fr ? 'Introuvable. Il a peut-être été retiré.' : 'Not found. It may have been removed.');
  if (status === 409 || status === 412) return (fr ? 'Quelqu’un a modifié ce dossier entre-temps, ou il est déjà enregistré. Vérifiez la liste. ' : 'Someone changed this record in the meantime, or it is already recorded. Check the list. ') + own;
  if (status === 413) return fr ? 'C’est trop volumineux pour être envoyé.' : 'This is too large to send.';
  if (status === 429) return fr ? 'Trop de demandes. Attendez une minute, puis réessayez.' : 'Too many requests. Wait a minute, then try again.';
  if (status === 503) return own || (fr ? 'Ce service n’est pas activé dans cet établissement.' : 'This service is not switched on at this hospital.');
  if (status >= 500) return fr ? 'L’hôpital n’a pas pu répondre. Réessayez dans un instant.' : 'The hospital could not answer. Try again in a moment.';
  return own || (fr ? 'L’hôpital a refusé cette saisie. Vérifiez les champs.' : 'The hospital refused this entry. Check the fields.');
}

/** Text as it is compared when somebody searches: no accents, no capitals. */
export const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
