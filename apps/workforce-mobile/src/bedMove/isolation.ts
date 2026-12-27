/**
 * Isolation of a patient and of a bed, as on the web bed board: the ward notes it on the bed (clinical/beds/{id}/meta). A patient who needs it and gets an ordinary bed is
 * asked about first, unless the hospital switched that off (m04.wards.isolationWarning). Nothing here refuses a bed: the second press goes on.
 */
import { ApiError } from '../api/client';
import { mx, seg } from '../medicuria/gateway';
import { beds, wards } from './api';

export type Isolation = 'NONE' | 'CONTACT' | 'DROPLET' | 'AIRBORNE';
export const ISOLATION: Record<Isolation, string> = { NONE: 'None|Aucun', CONTACT: 'Contact|Contact', DROPLET: 'Droplet|Gouttelettes', AIRBORNE: 'Airborne|Air' };
type Meta = { evs: string; iso: string; cohort: string; acuity: string; expectedDischarge: string };
type Marked = { bedId: string; encounterId: string | null; meta?: Meta | null; metaRevision?: number };
const PLAIN: Meta = { evs: 'CLEAN', iso: 'NONE', cohort: 'ANY', acuity: 'STANDARD', expectedDischarge: '' };
const isoOf = (b: Marked | undefined) => (b?.meta?.iso ?? 'NONE') as Isolation;
/** Not allowed to see, or not there: the answer is "nothing noted". Any other failure is passed on, so a lost connection is not read as an ordinary bed. */
const none = <T,>(p: Promise<T>, empty: T) => p.catch((e: unknown) => { if (e instanceof ApiError && [403, 404, 503].includes(e.status)) return empty; throw e; });

/** Every bed of the hospital with what the ward noted on it. */
async function marked(): Promise<Marked[]> {
  const all = await none(wards(), []);
  return (await Promise.all(all.map((w) => none(beds(w.wardId) as Promise<Marked[]>, [])))).flat();
}
const same = (a: string | null | undefined, b: string) => (a ?? '').toLowerCase() === b.toLowerCase();
async function warned(): Promise<boolean> {
  const r = await mx.get<{ values?: { isolationWarning?: boolean } }>('clinical', 'clinical/adt/ward-observation-settings').catch(() => null);
  return r?.values?.isolationWarning !== false;
}
/** The words to show before the bed is given, English|French, or null. `need`: what the nurse says of the patient; without it, what is noted on the bed the patient leaves. */
export async function isolationNote(toBedId: string, who: { need: string } | { encounterId: string }): Promise<string | null> {
  if ('need' in who && (!who.need || who.need === 'NONE')) return null;
  const all = await marked(), iso = 'need' in who ? who.need as Isolation : isoOf(all.find((b) => same(b.encounterId, who.encounterId)));
  if (iso === 'NONE' || isoOf(all.find((b) => same(b.bedId, toBedId))) !== 'NONE' || !(await warned())) return null;
  const [en, fr] = (ISOLATION[iso] ?? `${iso}|${iso}`).split('|');
  return 'need' in who ? `This patient needs isolation (${en.toLowerCase()}) and this bed is an ordinary one.|Ce patient a besoin d’un isolement (${fr.toLowerCase()}) et ce lit est ordinaire.`
    : `This patient leaves an isolation bed (${en.toLowerCase()}) and the new bed is an ordinary one.|Ce patient quitte un lit d’isolement (${fr.toLowerCase()}) et le nouveau lit est ordinaire.`;
}
/** Notes the isolation on the bed just given, so that the ward sees it and a later move asks again. False: it could not be noted. */
export async function noteIsolation(bedId: string, need: string, key: string): Promise<boolean> {
  if (!need || need === 'NONE') return true;
  try {
    const bed = (await marked()).find((b) => same(b.bedId, bedId));
    if (isoOf(bed) !== 'NONE') return true;
    const m = bed?.meta;
    await mx.command('clinical', 'POST', `clinical/beds/${seg(bedId)}/meta`, { expectedRevision: bed?.metaRevision ?? 0, evs: m?.evs ?? PLAIN.evs, iso: need, cohort: m?.cohort ?? PLAIN.cohort, acuity: m?.acuity ?? PLAIN.acuity, expectedDischarge: m?.expectedDischarge ?? '' }, key);
    return true;
  } catch { return false; }
}
