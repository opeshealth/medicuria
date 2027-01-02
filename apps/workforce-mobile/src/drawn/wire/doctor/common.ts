/** Shared by the doctor, maternity and programme pages: names instead of ids, choices, notes in the visit, and refusals in plain words. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, MissingWire, OpenWire, Option, Outcome, Tone, WireField, WireRow } from '../types';
import { join, showDate, showSex, stepKey } from '../util';
import { keepNumbers, recordNo } from '../shared/common';
import { registrySearch } from '../shared/registry';
import { withUnread } from '../unread';

export type Raw = Record<string, unknown>;
export const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
export const int = (v: unknown): number => (typeof v === 'number' ? v : Number(v) || 0);
export const rawOf = (row: WireRow | null): Raw => (row?.raw ?? {}) as Raw;
export const rows = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);
export const say = (b: Bi, ctx: Ctx): string => { const [en, fr] = b.split('|'); return ctx.lang === 'fr' ? fr ?? en : en; };
export const by = (ctx: Ctx, en: unknown, fr: unknown): string => (ctx.lang === 'fr' && str(fr)) || str(en);
export const sent = (message: Bi, open?: string): Outcome => ({ kind: 'sent', message, ...(open ? { open } : {}) });

export const NOT_YET = 'The hospital’s system cannot take this from a phone yet.|Le système de l’hôpital ne peut pas encore recevoir ceci depuis un téléphone.';
export const NO_PAPER = 'The hospital’s system cannot make this paper on a phone yet. Print it from the computer.|Le système de l’hôpital ne peut pas encore produire ce document sur un téléphone. Imprimez-le depuis l’ordinateur.';
export const missing = (why: Bi = NOT_YET): MissingWire => ({ kind: 'missing', why });
export const paper = missing(NO_PAPER);
export const doc = (load: DocWire['load']): DocWire => ({ kind: 'doc', load });
export const opens = (href: OpenWire['href']): OpenWire => ({ kind: 'open', href });

/** What the services' refusal codes mean. Anything else keeps the app's general wording for its status. */
const REFUSED: Record<string, Bi> = {
  stale_revision: 'Someone changed this record a moment ago. Go back to the list, refresh and try again.|Quelqu’un vient de modifier ce dossier. Revenez à la liste, actualisez et réessayez.',
  stale_version: 'Someone changed this record a moment ago. Go back to the list, refresh and try again.|Quelqu’un vient de modifier ce dossier. Revenez à la liste, actualisez et réessayez.',
  version_conflict: 'Someone changed this record a moment ago. Go back to the list, refresh and try again.|Quelqu’un vient de modifier ce dossier. Revenez à la liste, actualisez et réessayez.',
  state_conflict: 'This patient has already moved to another step. Refresh the list.|Ce patient est déjà passé à une autre étape. Actualisez la liste.',
  in_consultation: 'You already have a patient in consultation. Finish or pause that one first.|Vous avez déjà un patient en consultation. Terminez ou mettez en pause d’abord.',
  started_by_colleague: 'A colleague is already seeing this patient.|Un collègue voit déjà ce patient.',
  order_state: 'This order has gone too far to be stopped here. Call the laboratory or imaging.|Cette demande est trop avancée pour être arrêtée ici. Appelez le laboratoire ou l’imagerie.',
  illegal_state: 'This order has gone too far to be stopped here. Call the service.|Cette demande est trop avancée pour être arrêtée ici. Appelez le service.',
  transfusion_consent_required: 'This hospital asks for the patient’s consent before blood is requested.|Cet hôpital demande le consentement du patient avant toute demande de sang.',
  blood_product_not_offered: 'The blood bank of this hospital does not offer this product. Choose another one.|La banque de sang de cet hôpital ne propose pas ce produit. Choisissez-en un autre.',
  blood_units_over_maximum: 'This is more units than this hospital allows in one request.|Ce nombre de poches dépasse celui que cet hôpital autorise par demande.',
  reaction_open: 'A reaction on this blood unit has not been reviewed yet.|Une réaction sur cette poche n’a pas encore été revue.',
  labour_closed: 'This labour is already closed.|Ce travail est déjà terminé.',
  labour_has_birth: 'A birth is already recorded for this labour.|Une naissance est déjà enregistrée pour ce travail.',
  already_notified: 'This birth has already been notified.|Cette naissance a déjà été déclarée.',
  already_recorded: 'This is already recorded.|Ceci est déjà enregistré.',
  tag_not_checked: 'Check the mother’s and the baby’s tags first.|Vérifiez d’abord les bracelets de la mère et du bébé.',
  patient_not_female: 'This record is not a woman’s record. Check that you chose the right patient.|Ce dossier n’est pas celui d’une femme. Vérifiez le patient choisi.',
  second_person_required: 'At this hospital another person must do this step.|Dans cet hôpital, une autre personne doit faire cette étape.',
  form_consent_missing: 'This hospital asks for the patient’s recorded consent before a referral leaves, and none is valid for this hospital. Ask the records office to issue it.|Cet hôpital demande le consentement enregistré du patient avant l’envoi d’une référence, et aucun n’est valable pour l’hôpital choisi. Demandez au bureau des dossiers de le délivrer.',
  independent_checker_required: 'At this hospital another person must do this step.|Dans cet hôpital, une autre personne doit faire cette étape.',
  maker_checker_required: 'At this hospital another person must do this step.|Dans cet hôpital, une autre personne doit faire cette étape.',
  reconciliation_open: 'A list of previous medicines is already waiting to be checked for this patient.|Une liste de traitements précédents attend déjà une vérification pour ce patient.',
  draft_exists: 'A report for this period is already waiting for approval.|Un rapport de cette période attend déjà l’approbation.',
  zero_attestation_required: 'The hospital has no case for this period. Tick that there is nothing to report.|L’hôpital n’a aucun cas pour cette période. Cochez qu’il n’y a rien à signaler.',
  zero_not_allowed: 'The hospital has cases for this period, so “nothing to report” cannot be sent.|L’hôpital a des cas pour cette période : « rien à signaler » ne peut pas être envoyé.',
  open_followups: 'A visit is still planned for this patient. Record it first.|Une visite est encore prévue pour ce patient. Enregistrez-la d’abord.',
  package_not_activated: 'This programme is not switched on at this hospital.|Ce programme n’est pas activé dans cet hôpital.',
  death_already_recorded: 'This patient’s death is already recorded.|Le décès de ce patient est déjà enregistré.',
  patient_deceased: 'This patient’s death is recorded, so this can no longer be done.|Le décès de ce patient est enregistré : ceci n’est plus possible.',
  already_consulted: 'A doctor has already seen this patient.|Un médecin a déjà vu ce patient.',
  point_inactive: 'This room is closed to new patients.|Cette salle ne prend plus de patients.',
  approver_must_be_independent: 'Another person must approve: you wrote this order.|Une autre personne doit approuver : vous avez écrit cette prescription.',
  pending_order_exists: 'A diet order already waits for approval for this patient. Approve or stop it first.|Un régime attend déjà une approbation pour ce patient. Approuvez-le ou arrêtez-le d’abord.',
  approved_order_exists: 'This patient already has a diet in force. Stop it first, then approve this one.|Ce patient a déjà un régime en cours. Arrêtez-le d’abord, puis approuvez celui-ci.',
  allergy_words_confirmation_required: 'The allergies of this patient changed. Read them again in the list, then approve.|Les allergies de ce patient ont changé. Relisez-les dans la liste, puis approuvez.',
  allergy_reconciliation_required: 'The allergies of this patient have not been checked recently. Ask the ward to check them first.|Les allergies de ce patient n’ont pas été vérifiées récemment. Demandez d’abord au service de les vérifier.',
  allergen_not_excluded: 'This diet does not leave out every recorded allergy. Stop it and write a new one.|Ce régime n’exclut pas toutes les allergies du dossier. Arrêtez-le et écrivez-en un nouveau.',
  not_placed: 'This patient has no bed yet. Give the patient a bed first.|Ce patient n’a pas encore de lit. Attribuez-lui d’abord un lit.',
  bed_occupied: 'Another patient has just taken this bed. Choose another one.|Un autre patient vient de prendre ce lit. Choisissez-en un autre.',
  bed_not_clean: 'This bed is not marked clean yet. Have it cleaned, or choose another one.|Ce lit n’est pas encore noté comme nettoyé. Faites-le nettoyer ou choisissez-en un autre.',
  bed_out_of_service: 'This bed is out of service. Choose another one.|Ce lit est hors service. Choisissez-en un autre.',
  ward_closed: 'This ward is closed. Choose another one.|Ce service est fermé. Choisissez-en un autre.',
  encounter_already_placed: 'This patient already has a bed. Use “Move to another bed”.|Ce patient a déjà un lit. Utilisez « Changer de lit ».',
  same_bed: 'The patient is already in this bed.|Le patient est déjà dans ce lit.',
  encounter_not_in_bed: 'This patient is no longer in a bed. Refresh the list.|Ce patient n’est plus dans un lit. Actualisez la liste.',
  patient_not_admitted: 'This patient is not in a bed.|Ce patient n’est pas hospitalisé.',
  encounter_closed: 'This visit is already closed.|Cette visite est déjà terminée.',
  invalid_transition: 'This was already answered or changed by somebody else. Refresh the list.|Quelqu’un y a déjà répondu ou l’a modifié. Actualisez la liste.',
  patient_identity_unverified: 'This patient’s identity has not been checked yet. Ask reception.|L’identité de ce patient n’est pas encore vérifiée. Demandez à l’accueil.',
};
export const codeOf = (e: unknown): string => {
  if (!(e instanceof ApiError) || !e.data || typeof e.data !== 'object') return '';
  const d = e.data as Raw;
  return str(d.code) || str(d.error);
};
/** Runs a call; a refusal is thrown again with its status, in words the person can act on. */
export async function told<T>(ctx: Ctx, run: () => Promise<T>): Promise<T> {
  try { return await run(); } catch (e) {
    const words = REFUSED[codeOf(e)];
    if (words && e instanceof ApiError) throw new ApiError(e.status, say(words, ctx), e.data);
    throw e;
  }
}
/** When to ask whether a message to the doctor has left, after it was kept. The service normally sends it within seconds. Tests shorten it. */
export const ASK_AFTER_MS = [1500, 3000, 4500];
/**
 * The words for the sender of a message to the doctor. A report that is kept has not reached anybody yet: the app asks the service whether it was
 * handed to the doctor on duty, and says so when it was not. From there on the service itself writes to the sender when nobody receives or answers it.
 */
export async function doctorTold(reportId: unknown): Promise<Outcome> {
  if (str(reportId)) for (const ms of ASK_AFTER_MS) {
    await new Promise<void>((done) => { setTimeout(done, ms); });
    try {
      if (str((await mx.get<Raw>('clinical', `clinical/nursing/doctor-reports/${seg(str(reportId))}`)).deliveredAt))
        return sent('Sent to the doctor on duty. If nobody receives it, you get a message. If it is urgent, call as well.|Envoyé au médecin de garde. Si personne ne le reçoit, vous recevez un message. En cas d’urgence, appelez aussi.');
    } catch (e) { if (e instanceof ApiError && [401, 403, 404].includes(e.status)) break; }
  }
  return sent('Saved, but NOT confirmed as sent to the doctor. Call the doctor now.|Enregistré, mais envoi au médecin NON confirmé. Appelez le médecin maintenant.');
}
/** For what only adds to a list: not being allowed to see it leaves the detail out. */
export const quiet = <T,>(p: Promise<T>, none: T) => p.catch((e: unknown) => { if (e instanceof ApiError && [403, 404, 503].includes(e.status)) return none; throw e; });
export const refuse = (ctx: Ctx, words: Bi): never => { throw new ApiError(422, say(words, ctx)); };

// ---------------------------------------------------------------- people

export type Person = { name: string; line: string; sex: string; age: string };
export function ageOf(p: Raw, ctx: Ctx): string {
  const born = str(p.dateOfBirth), about = p.estimatedAgeYears ?? p.ageYears;
  if (/^\d{4}-\d{2}-\d{2}/.test(born)) {
    const months = Math.floor((Date.now() - Date.parse(born)) / 2_629_800_000);
    return months < 24 ? `${Math.max(0, months)} ${ctx.lang === 'fr' ? 'mois' : 'months'}` : `${Math.floor(months / 12)} ${ctx.lang === 'fr' ? 'ans' : 'years'}`;
  }
  return typeof about === 'number' ? `${about} ${ctx.lang === 'fr' ? 'ans' : 'years'}` : '';
}
/** A patient without a name: the hospital patient number, or the first 8 characters of the reference when the registry gave no number. */
export const unnamed = (id: string, ctx: Ctx) => `${ctx.lang === 'fr' ? 'Patient, réf.' : 'Patient, ref.'} ${recordNo(id.toLowerCase())}`;
/** Keeps the patient numbers a list already carries (patientNumber, or recordNumber in the consultation line). */
export const numbersOf = (list: Raw[]) => keepNumbers(list.map((r) => ({ patientId: str(r.patientId).toLowerCase(), patientNumber: str(r.patientNumber) || str(r.recordNumber) || null })));
export type People = (id: unknown) => Person;
/** Nothing when names may not be read; an ended session is still an error. */
const noNames = (e: unknown): Raw[] => { if (e instanceof ApiError && e.status === 401) throw e; return []; };
const readNames = (part: string[]) => mx.get<{ items?: Raw[] }>('clinical', `clinical/patients/names?ids=${part.join(',')}`).then((r) => rows(r.items));
/** Up to fifty names in one read. A gateway that rewrites the commas makes the service refuse the whole list (400): then they are read one by one, ten at a time. */
async function namesOf(part: string[]): Promise<Raw[]> {
  try { return await readNames(part); } catch (e) {
    if (part.length < 2 || !(e instanceof ApiError) || e.status !== 400) return noNames(e);
  }
  const out: Raw[] = [];
  for (let i = 0; i < part.length; i += 10) out.push(...(await Promise.all(part.slice(i, i + 10).map((id) => readNames([id]).catch(noNames)))).flat());
  return out;
}
/** Names for the ids of one list, fifty at a time. When names may not be read the list still shows, with a short reference. */
export async function people(ids: unknown[], ctx: Ctx): Promise<People> {
  const all = [...new Set(ids.map((x) => str(x).toLowerCase()).filter(Boolean))].slice(0, 200);
  const found = new Map<string, Person>();
  const parts: string[][] = [];
  for (let i = 0; i < all.length; i += 50) parts.push(all.slice(i, i + 50));
  await Promise.all(parts.map(async (part) => {
    const r = { items: await namesOf(part) };
    numbersOf(rows(r.items));
    for (const p of rows(r.items)) {
      const sex = p.administrativeSex ? showSex(str(p.administrativeSex), ctx.lang) : '', age = ageOf(p, ctx);
      if (str(p.legalName)) found.set(str(p.patientId).toLowerCase(), { name: str(p.legalName), line: join(age, sex), sex: str(p.administrativeSex), age });
    }
  }));
  return (id) => found.get(str(id).toLowerCase()) ?? { get name() { return unnamed(str(id), ctx); }, line: '', sex: '', age: '' };
}

/** My open visits: outpatients I am seeing and patients on the wards. */
export const myVisits = (extra: Record<string, string | boolean> = {}) =>
  mx.get<{ items?: Raw[] }>('clinical', 'clinical/encounters/worklist', { assigned: 'me', stage: 'ACTIVE', limit: 200, ...extra }).then((r) => rows(r.items));

const nameOption = (p: Raw, ctx: Ctx): Option => ({ value: str(p.patientId).toLowerCase(), label: join(str(p.legalName) || unnamed(str(p.patientId), ctx), ageOf(p, ctx)) });
/** Patients to choose from: mine first, then the hundred last registered. */
export async function patientOptions(ctx: Ctx, keep: (p: Raw) => boolean = () => true): Promise<Option[]> {
  const [mine, recent] = await Promise.allSettled([
    myVisits().then(async (v) => { const who = await people(v.map((x) => x.patientId), ctx); return [...new Set(v.map((x) => str(x.patientId).toLowerCase()))].map((id) => ({ id, p: who(id) })); }),
    mx.get<{ items?: Raw[] }>('clinical', 'clinical/patients', { order: 'recent', limit: 100 }).then((r) => { numbersOf(rows(r.items)); return rows(r.items); }),
  ]);
  const out = new Map<string, Option>();
  // A midwife may not open the register: the choice is then among everybody with an open visit.
  if (recent.status === 'rejected') {
    if (!(recent.reason instanceof ApiError) || recent.reason.status !== 403) { if (mine.status === 'rejected') throw recent.reason; } else {
      const open = await mx.get<{ items?: Raw[] }>('clinical', 'clinical/encounters/worklist', { stage: 'ACTIVE', limit: 200 }).then((r) => rows(r.items), (e) => { if (mine.status === 'rejected') throw e; return []; });
      const who = await people(open.map((x) => x.patientId), ctx);
      for (const x of open) { const id = str(x.patientId).toLowerCase(), p = who(id); if (keep({ administrativeSex: p.sex })) out.set(id, { value: id, label: join(p.name, p.age) }); }
    }
  }
  if (mine.status === 'fulfilled') for (const { id, p } of mine.value) if (keep({ administrativeSex: p.sex })) out.set(id, { value: id, label: join(p.name, p.age) });
  if (recent.status === 'fulfilled') for (const p of recent.value) if (keep(p)) { const o = nameOption(p, ctx); if (!out.has(o.value)) out.set(o.value, o); }
  return [...out.values()];
}
const isMan = (sex: unknown) => /^m/i.test(str(sex));
export const women = (ctx: Ctx) => patientOptions(ctx, (p) => !isMan(p.administrativeSex));
/** Anyone in the registry, by name, record number, phone or date of birth. */
export const findPatients = async (ctx: Ctx, text: string): Promise<Option[]> => (await registrySearch(ctx, text)).map((p) => nameOption(p, ctx));
export const findWomen = async (ctx: Ctx, text: string): Promise<Option[]> => (await registrySearch(ctx, text)).filter((p) => !isMan(p.administrativeSex)).map((p) => nameOption(p, ctx));
/** Orders and notes belong to an open visit: value "patient~encounter". */
export async function visitOptions(ctx: Ctx): Promise<Option[]> {
  const v = await myVisits(), who = await people(v.map((x) => x.patientId), ctx);
  return v.map((x) => ({ value: `${str(x.patientId).toLowerCase()}~${str(x.encounterId).toLowerCase()}`, label: join(who(x.patientId).name, who(x.patientId).age, showDate(str(x.startedAt), ctx.lang)) }));
}
export const visitPicked = (v: string) => { const [patientId, encounterId] = v.split('~'); return { patientId, encounterId }; };
export const PATIENT: WireField = { l: 'Patient|Patient', ty: 'select', req: true, options: (ctx) => patientOptions(ctx), find: findPatients };
export const VISIT: WireField = { l: 'Patient|Patient', ty: 'select', req: true, options: visitOptions, hint: 'Your patients with an open visit.|Vos patients dont la visite est ouverte.' };
export const YES_NO: Bi[] = ['Yes|Oui', 'No|Non'];

/** The open visit of a patient, for a note written from a page that knows only the patient. */
export async function openVisit(patientId: string, ctx: Ctx): Promise<string> {
  const r = await mx.get<{ items?: Raw[] }>('clinical', 'clinical/encounters/worklist', { patient: patientId, limit: 20 });
  const v = rows(r.items).find((x) => str(x.stage) === 'ACTIVE');
  return v ? str(v.encounterId).toLowerCase() : refuse(ctx, 'This patient has no open visit, so there is nowhere to write this. Start the consultation or admit the patient first.|Ce patient n’a pas de visite ouverte : il n’y a pas où écrire ceci. Commencez la consultation ou hospitalisez-le d’abord.');
}

// ---------------------------------------------------------------- the visit's own commands

export const visitPath = (p: string, e: string) => `clinical/patients/${seg(p)}/encounters/${seg(e)}`;
/** The visit as it was when a send began: the same send repeated after a lost answer must start from the same revision. */
const began = new Map<string, Raw>();
type Steps = [string, Record<string, string>][];
/** What was read when a send began, kept under its key: a repeat after a lost answer must send exactly the same command. */
const firstRead = new Map<string, unknown>();
export async function readOnce<T>(key: string, read: () => T | Promise<T>): Promise<T> {
  if (!firstRead.has(key)) {
    firstRead.set(key, await read());
    if (firstRead.size > 50) firstRead.delete(firstRead.keys().next().value!);
  }
  return firstRead.get(key) as T;
}
/** Commands on a visit, one after the other. Repeating with the same key repeats exactly the same commands, so nothing is recorded twice. */
export async function onVisit(ctx: Ctx, p: string, e: string, steps: Steps | ((visit: Raw) => Steps), key: string): Promise<number> {
  let visit = began.get(key);
  if (!visit) {
    visit = await mx.get<Raw>('clinical', `${visitPath(p, e)}/summary`);
    began.set(key, visit);
    if (began.size > 50) began.delete(began.keys().next().value!);
  }
  let rev = int(visit.revision);
  for (const [i, [operation, inputs]] of (typeof steps === 'function' ? steps(visit) : steps).entries()) {
    const id = stepKey(key, i), body = { commandId: id, expectedRevision: rev, operation, inputs };
    rev = int((await told(ctx, () => mx.command<Raw>('clinical', 'POST', `${visitPath(p, e)}/commands`, body, id))).revision);
  }
  return rev;
}
/** Lines "Label: value" of a form, in the person's language, without the empty ones. */
export const lines = (ctx: Ctx, parts: [Bi, string | undefined][]) => parts.filter(([, v]) => v?.trim()).map(([l, v]) => `${say(l, ctx)}: ${v!.trim()}`).join('\n');
export const NOTE_SAVED = 'Written in the patient’s visit as a draft note. Sign it in the visit.|Écrit dans la visite du patient, en note brouillon. Signez-la dans la visite.';
/** The service keeps 8,000 characters of a note. A longer one is refused before anything is saved, never cut. */
export const NOTE_MAX = 8000;
export function wholeNote(ctx: Ctx, text: string): string {
  const over = text.length - NOTE_MAX;
  if (over > 0) refuse(ctx, `The note is ${over} characters too long. Shorten it or write a second note. Nothing was saved.|La note compte ${over} caractères de trop. Raccourcissez-la ou écrivez une seconde note. Rien n’a été enregistré.`);
  return text;
}
/** A draft note in the visit; returns its id. */
export async function writeNote(ctx: Ctx, p: string, e: string, text: string, key: string): Promise<string> {
  const noteId = stepKey(key, 50).toLowerCase(), body = wholeNote(ctx, text);
  await onVisit(ctx, p, e, [['note.create_draft', { noteId }], ['note.write_draft', { noteId, body }]], key);
  return noteId;
}

// ---------------------------------------------------------------- places

export const wards = () => mx.get<{ wards?: Raw[] }>('clinical', 'clinical/wards/occupancy').then((r) => rows(r.wards));
export const wardName = (w: Raw) => str(w.name) || str(w.ward);
export const bedsOf = (wardId: string) => mx.get<{ beds?: Raw[] }>('clinical', `clinical/wards/${seg(wardId)}/beds`).then((r) => rows(r.beds));
export const wardOptions = async (): Promise<Option[]> => (await wards()).map((w) => ({ value: str(w.wardId), label: `${wardName(w)} (${int(w.free)})` }));
const freeBed = (b: Raw) => str(b.status) === 'IN_SERVICE' && !b.patientId && !b.encounterId && !b.assignmentId && !b.reserved && !b.heldEncounter;
export const freeBedsOf = async (wardId: string): Promise<Option[]> => (await bedsOf(wardId)).filter(freeBed).map((b) => ({ value: str(b.bedId), label: str(b.bed) }));
/** Free beds of the wards that have one, "Ward, bed". */
export async function freeBeds(): Promise<Option[]> {
  const w = (await wards()).filter((x) => int(x.free) > 0).slice(0, 12);
  return (await Promise.all(w.map(async (x) => (await freeBedsOf(str(x.wardId))).map((o) => ({ value: o.value, label: `${wardName(x)}, ${o.label}` }))))).flat();
}

export const status = (map: Record<string, [Bi, Tone]>, code: unknown): { label: Bi; tone: Tone } => {
  const x = map[str(code)];
  return x ? { label: x[0], tone: x[1] } : { label: 'Being processed|En traitement', tone: 'plain' };
};
export const chart = opens((row) => `/(staff)/chart/${encodeURIComponent(str(rawOf(row).patientId ?? rawOf(row).patientRef ?? rawOf(row).patient_ref ?? rawOf(row).motherPatientId))}`);
export const when = { hasPatient: (row: WireRow) => { const r = rawOf(row); return !!(r.patientId ?? r.patientRef ?? r.patient_ref ?? r.motherPatientId); } };
export const profile = { ...chart, when: when.hasPatient };
/** Counts for a desk's home. A part this person may not see is left out; only when nothing at all could be read is the failure shown. */
export async function counted<T>(parts: (() => Promise<T>)[]): Promise<T[]> {
  const r = await Promise.allSettled(parts.map((p) => p()));
  const ok = r.filter((x): x is PromiseFulfilledResult<Awaited<T>> => x.status === 'fulfilled').map((x) => x.value as T);
  const bad = r.filter((x): x is PromiseRejectedResult => x.status === 'rejected');
  if (!ok.length && bad.length && !bad.every((x) => x.reason instanceof ApiError && x.reason.status === 403)) throw bad[bad.length - 1].reason;
  return withUnread(ok, bad.map((x) => x.reason as unknown), r.length);
}
/** A code such as "FULL_BLOOD_COUNT" as words, when the service gives no name. */
export const words = (code: unknown) => { const s = str(code).replace(/[_-]+/g, ' ').trim(); return s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : ''; };
/** A blood product in words. */
const PRODUCT: Record<string, Bi> = { PACKED_RED_CELLS: 'Red cells|Globules rouges', WHOLE_BLOOD: 'Whole blood|Sang total', PLATELETS: 'Platelets|Plaquettes', PLASMA: 'Plasma|Plasma' };
export const productName = (code: unknown, ctx: Ctx) => (PRODUCT[str(code)] ? say(PRODUCT[str(code)], ctx) : words(code));
