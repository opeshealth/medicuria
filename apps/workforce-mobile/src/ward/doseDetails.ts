/** What the hospital asks to be written with a dose given: batch, expiry and the place on the body. The same rules as the web medication round. No React Native here, so node can test it. */
import type { Coded, MarDose, PickLists } from './api';

export type AdministrationSite = { system: string; code: string; en: string; fr: string; uses: ('VEIN' | 'INJECTION')[] };
export type TypedDetails = { batch: string; expiry: string; site: string };
export type DoseDetails = { batchNumber?: string; productExpiry?: string; site?: Coded; notKnownReason?: string };
export type DetailProblem = 'batch' | 'expired' | 'site' | 'reason';

/** Which fields a route needs, as on the web (NurseMedicationRound routeUse). UNKNOWN: the places are offered, not required. */
export function routeUse(route: string | null | undefined): 'VEIN' | 'INJECTION' | 'NONE' | 'UNKNOWN' {
  const c = (route ?? '').toUpperCase();
  if (/^(IV($|[^A-Z])|INTRAVEN|47625008$)/.test(c)) return 'VEIN';
  if (/^((IM|SC|ID|IO)($|[^A-Z])|INTRAMUSC|SUBCUT|INTRADERM|PARENTER|78421000$|34206005$|372464004$)/.test(c)) return 'INJECTION';
  if (/^((PO|PR|SL|NG|TD)($|[^A-Z])|ORALE?|BY_MOUTH|RECT|TOPIC|INHAL|NEBUL|SUBLING|BUCC|NASAL|OPHTH|OTIC|VAGIN|TRANSDERM|26643006$)/.test(c)) return 'NONE';
  return 'UNKNOWN';
}
/** The hospital's places that fit the route of this dose. */
export function sitesFor(pick: PickLists | null, dose: Pick<MarDose, 'route'>): AdministrationSite[] {
  const use = routeUse(dose.route?.code), all = pick?.administrationSites ?? [];
  return use === 'NONE' ? [] : use === 'UNKNOWN' ? all : all.filter((s) => s.uses.includes(use));
}
/** The hospital switches the batch and expiry off (rule medication.dose_batch_and_expiry). A service that does not say asks for them. */
export const batchAsked = (pick: PickLists | null) => pick?.batchAndExpiryRequired !== false;

/** What is sent with the dose, or what is still missing. `today` is the hospital's day, YYYY-MM-DD. `notKnown`: the nurse ticked "Not known" (label torn, brought by the family) and this is
 * the reason; the dose then goes without the missing details and the ward manager sees it. null: not ticked. */
export function doseDetails(pick: PickLists | null, dose: Pick<MarDose, 'route'>, typed: TypedDetails, today: string, notKnown: string | null = null): { details: DoseDetails } | { problem: DetailProblem } {
  const batch = typed.batch.trim(), written = typed.expiry.trim(), m = /^(0[1-9]|1[0-2])\/(20\d\d)$/.exec(written), expiry = m ? `${m[2]}-${m[1]}` : '';
  const why = notKnown?.trim().slice(0, 200) ?? '', open = notKnown !== null;
  if (open && why.length < 3) return { problem: 'reason' };
  if ((!open && batchAsked(pick) && !batch) || (!expiry && ((!open && batchAsked(pick)) || written))) return { problem: 'batch' };
  if (expiry && expiry < today.slice(0, 7)) return { problem: 'expired' };
  const sites = sitesFor(pick, dose), site = sites.find((s) => s.code === typed.site);
  if (!open && !site && sites.length && routeUse(dose.route?.code) !== 'UNKNOWN') return { problem: 'site' };
  return { details: { ...(batch ? { batchNumber: batch.slice(0, 64) } : {}), ...(expiry ? { productExpiry: expiry } : {}), ...(site ? { site: { system: site.system, code: site.code } } : {}), ...(open ? { notKnownReason: why } : {}) } };
}
