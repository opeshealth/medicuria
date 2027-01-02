/** Shared by the nurse, ward, emergency and theatre pages: sending readings safely, telling the doctor, patient choices. */
import { ApiError } from '../../../api/client';
import { mx, seg } from '../../../medicuria/gateway';
import { getWardPatients, type WardAdmission } from '../../../ward/api';
import type { Bi } from '../../spec';
import { codeOf, doctorTold, int, people, rows, say, str, told, type People, type Raw } from '../doctor/common';
import type { Ctx, FormWire, Option, Values, WireField } from '../types';
import { afterSend, hospitalInstant, hospitalToday, join, num, showDate, showDateTime, showTime, stepKey, typedDate } from '../util';

export const T = 'triage';
export const YES_NO: Bi[] = ['Yes|Oui', 'No|Non'];

/** Refusals of the nursing, triage and theatre services, in words the person can act on. */
const REFUSED: Record<string, Bi> = {
  payment_not_cleared: 'The visit is not paid yet, so the patient cannot be called. Send them to the cashier.|La visite n’est pas encore payée : le patient ne peut pas être appelé. Envoyez-le à la caisse.',
  payment_clearance_unavailable: 'The cashier’s answer could not be read. Try again in a moment.|La réponse de la caisse n’a pas pu être lue. Réessayez dans un instant.',
  consultation_fee_not_configured: 'The visit fee is not set up at this hospital. Tell the administrator.|Le tarif de la visite n’est pas réglé dans cet hôpital. Prévenez l’administrateur.',
  first_look_required: 'Say first whether you see emergency signs.|Dites d’abord si vous voyez des signes d’urgence.',
  label_mismatch: 'The label number does not match this sample. Check the tube in your hand.|Le numéro de l’étiquette ne correspond pas à ce prélèvement. Vérifiez le tube.',
  invalid_collection_time: 'The time is before the request or in the future.|L’heure est avant la demande ou dans le futur.',
  order_state: 'This request has already moved on. Refresh the list.|Cette demande a déjà avancé. Actualisez la liste.',
  task_state: 'This order has already moved on. Refresh the list.|Cette prescription a déjà avancé. Actualisez la liste.',
  encounter_not_in_bed: 'This patient is no longer in a bed. Refresh the list.|Ce patient n’est plus dans un lit. Actualisez la liste.',
  specimen_state: 'This sample has already moved on. Refresh the list.|Ce prélèvement a déjà avancé. Actualisez la liste.',
  not_assignee: 'This order was given to someone else.|Cette prescription est confiée à une autre personne.',
  ward_privilege_required: 'You are not yet allowed to place patients in this ward. The person in charge of the wards gives this permission.|Vous n’êtes pas encore autorisé à placer des patients dans ce service. Le responsable des services donne cette autorisation.',
  not_on_shift: 'You are not on duty according to the timetable.|Vous n’êtes pas de garde selon le planning.',
  no_active_incident: 'No alert is declared now, so casualties cannot be tagged.|Aucune alerte n’est déclarée : les victimes ne peuvent pas être étiquetées.',
  already_running: 'A resuscitation is already open for this patient.|Une réanimation est déjà ouverte pour ce patient.',
  not_running: 'This resuscitation is already closed.|Cette réanimation est déjà terminée.',
  payment_required: 'Not paid yet: send the patient to the cashier. Nothing was recorded.|Pas encore payé : envoyez le patient à la caisse. Rien n’a été enregistré.',
  payment_price_missing: 'No price yet: the cashier must price it. Nothing was recorded.|Pas encore de prix : la caisse doit le fixer. Rien n’a été enregistré.',
  specimen_has_results: 'This sample already has results, so it cannot be taken again.|Ce prélèvement a déjà des résultats : il ne peut pas être repris.',
  handover_needs_shift: 'The timetable gives you no shift now, so you cannot hand over. Ask the person in charge of the timetable.|Le planning ne vous donne aucune garde maintenant : vous ne pouvez pas transmettre. Voyez le responsable du planning.',
  m14_cssd_second_person_required: 'Another person must accept this load: you started its cycle.|Une autre personne doit accepter cette charge : vous avez lancé son cycle.',
  m14_cssd_daily_test_missing: 'Record today’s daily test of this steriliser first.|Enregistrez d’abord le test quotidien de ce stérilisateur.',
  m14_cssd_biological_test_failed: 'The last biological test of this steriliser failed. Nothing starts and no load is accepted until a test passes.|Le dernier test biologique de ce stérilisateur a échoué. Rien ne démarre et aucune charge n’est acceptée avant un test réussi.',
  m14_cssd_set_to_check_again: 'This set must be checked again: the biological test of its steriliser failed. Take another set. In a true emergency the theatre lead can issue it on the web page, with a written reason.|Cette boîte est à revérifier : le test biologique de son stérilisateur a échoué. Prenez une autre boîte. En cas d’urgence réelle, le responsable du bloc peut la remettre sur la page web, avec un motif écrit.',
  m14_cssd_maintenance_overdue: 'The maintenance of this steriliser is overdue. Use another one.|L’entretien de ce stérilisateur est en retard. Utilisez-en un autre.',
  m14_cssd_steriliser_busy: 'This steriliser is already running a cycle.|Ce stérilisateur a déjà un cycle en cours.',
  m14_cssd_steriliser_out_of_service: 'This steriliser is out of service.|Ce stérilisateur est hors service.',
  m14_cssd_indicator_failed: 'The indicator failed, so this load cannot be accepted.|L’indicateur n’est pas conforme : cette charge ne peut pas être acceptée.',
  m14_cssd_set_not_packed: 'Only a packed set can be loaded. Refresh the list.|Seule une boîte emballée peut être chargée. Actualisez la liste.',
  m14_cssd_set_expired: 'This set is no longer sterile: its date has passed.|Cette boîte n’est plus stérile : sa date est dépassée.',
  m14_cssd_set_not_sterile: 'This set is not sterile.|Cette boîte n’est pas stérile.',
  m14_cssd_invalid_set_transition: 'This set has already moved on. Refresh the list.|Cette boîte a déjà changé d’étape. Actualisez la liste.',
  m14_cssd_invalid_cycle_transition: 'This cycle has already moved on. Refresh the list.|Ce cycle a déjà avancé. Actualisez la liste.',
  m14_cssd_steriliser_already_out_of_service: 'This steriliser is already out of service.|Ce stérilisateur est déjà hors service.',
  over_setting: 'This is more minutes than the hospital allows for a pre-alert. Write a shorter time.|Ce délai dépasse ce que l’hôpital autorise pour un préavis. Indiquez un délai plus court.',
  m14_receiver_not_on_shift: 'This colleague is not on duty according to the timetable. Choose another one.|Ce collègue n’est pas de garde selon le planning. Choisissez-en un autre.',
  m14_recovery_score_missing: 'Record the recovery score first.|Enregistrez d’abord le score de réveil.',
  m14_recovery_score_too_low: 'The recovery score is too low to leave recovery. Keep watching the patient, then record a new score.|Le score de réveil est trop bas pour quitter le réveil. Continuez la surveillance, puis enregistrez un nouveau score.',
  m14_recovery_criteria_not_met: 'Not every recovery check is met yet. Finish them on the hospital computer, in Recovery and handover.|Tous les contrôles de réveil ne sont pas encore remplis. Terminez-les sur l’ordinateur de l’hôpital, dans Réveil et transmission.',
  stale_handover_request: 'Someone else has just sent this patient. Refresh the list.|Quelqu’un vient de transmettre ce patient. Actualisez la liste.',
  m14_stale_handover_request: 'Someone else has just sent this patient. Refresh the list.|Quelqu’un vient de transmettre ce patient. Actualisez la liste.',
  withheld_by_hr: 'Your work is on hold in the staff file. See human resources.|Votre activité est suspendue dans le dossier du personnel. Voyez les ressources humaines.',
};
/** Runs a call; a refusal keeps its status and gets plain words. */
export async function asked<Out>(ctx: Ctx, run: () => Promise<Out>): Promise<Out> {
  try { return await told(ctx, run); } catch (e) {
    const w = REFUSED[codeOf(e)];
    if (w && e instanceof ApiError) throw new ApiError(e.status, say(w, ctx), e.data);
    throw e;
  }
}
export const post = (ctx: Ctx, path: string, body: Raw, key: string) => asked(ctx, () => mx.command<Raw>('clinical', 'POST', path, body, key));

/** One part of a page that this person may not read is left out; any other failure is shown. */
export const orNone = async <Out>(p: Promise<Out>, none: Out): Promise<Out> => {
  try { return await p; } catch (e) { if (e instanceof ApiError && [403, 404, 501, 503].includes(e.status)) return none; throw e; }
};

/** The service said no, so the step was not recorded and the form will get a new key (the same rule as util afterSend). */
export const refused = (status: number) => status !== 401 && afterSend(status) === 'refused';

export const plainNumber = (v: string): string => String(num(v));
/** "Between 40 and 300" for the typed numbers that are out of what can be real: catches a slip of the finger, judges nothing. */
export const ranges = (v: Values, list: [number, Bi, number, number][]): Bi[] => list.flatMap(([i, l, lo, hi]) => {
  const n = num(v[i] ?? '');
  if (n === null || (n >= lo && n <= hi)) return [];
  const [en, fr = en] = l.split('|');
  return [`${en}: check the number (${lo} to ${hi}).|${fr} : vérifiez le chiffre (${lo} à ${hi}).`];
});
/** "120/80" → ["120", "80"]. */
export const pressure = (v: string): [string, string] | null => { const m = /^\s*(\d{2,3})\s*[/\\ ]\s*(\d{2,3})\s*$/.exec(v ?? ''); return m ? [m[1], m[2]] : null; };
export const badPressure: Bi = 'Blood pressure: write it like 120/80.|Tension : écrivez-la comme 120/80.';
export const pressureProblem = (v: string): Bi[] => {
  if (!v?.trim()) return [];
  const p = pressure(v);
  return p && +p[0] >= 40 && +p[0] <= 300 && +p[1] >= 20 && +p[1] <= 200 && +p[1] < +p[0] ? [] : [badPressure];
};
/** Today at the typed hour, on the hospital's clock. */
export const todayAt = (time: string) => hospitalInstant(typedDate(hospitalToday()), time);

const isToday = (iso: string) => showDate(iso, 'en') === typedDate(hospitalToday());
/** The hour alone only for today: "22:20" of another day would read as this evening. */
export const hourOrDay = (iso: string, ctx: Ctx) => (isToday(iso) ? showTime(iso, ctx.lang) : showDateTime(iso, ctx.lang));
export const arrivedAt = (iso: string, ctx: Ctx) => iso && `${say(isToday(iso) ? 'arrived|arrivé à' : 'arrived|arrivé le', ctx)} ${hourOrDay(iso, ctx)}`;

// ---------------------------------------------------------------- readings

export type Reading = { code: string; value: string; unit: string };
const UNITS: [string, string][] = [
  ['BODY_TEMPERATURE', '°C'], ['BP_SYSTOLIC', 'mmHg'], ['BP_DIASTOLIC', 'mmHg'], ['HEART_RATE', '/min'], ['RESPIRATORY_RATE', '/min'],
  ['SPO2_ROOM_AIR', '%'], ['SPO2_ON_OXYGEN', '%'], ['PAIN_SCORE', '/10'], ['BODY_WEIGHT', 'kg'], ['AVPU', 'AVPU'], ['CONSCIOUSNESS_AVPU', '{AVPU}'],
];
const place = (code: string) => UNITS.findIndex(([c]) => c === code);
/** The filled readings, always in the same order, so the same send always has the same steps. */
export const readings = (typed: Record<string, string | undefined>): Reading[] =>
  UNITS.filter(([c]) => typed[c]?.trim()).map(([code, unit]) => ({ code, unit, value: /AVPU/.test(code) ? typed[code]! : plainNumber(typed[code]!) }));
const NAMES: Record<string, Bi> = {
  BODY_TEMPERATURE: 'Temperature|Température', BP_SYSTOLIC: 'BP top|TA systolique', BP_DIASTOLIC: 'BP bottom|TA diastolique', HEART_RATE: 'Pulse|Pouls',
  RESPIRATORY_RATE: 'Breathing|Respiration', SPO2_ROOM_AIR: 'SpO₂, room air|SpO₂, air ambiant', SPO2_ON_OXYGEN: 'SpO₂, on oxygen|SpO₂, sous oxygène',
  PAIN_SCORE: 'Pain|Douleur', BODY_WEIGHT: 'Weight|Poids', BODY_HEIGHT: 'Height|Taille', AVPU: 'Consciousness|Conscience', CONSCIOUSNESS_AVPU: 'Consciousness|Conscience',
};
export const readingName = (code: unknown): Bi => NAMES[str(code)] ?? 'Other reading|Autre mesure';
const AWAKE: Record<string, Bi> = { A: 'Alert|Alerte', C: 'New confusion|Confusion récente', V: 'Responds to voice|Réagit à la voix', P: 'Responds to pain|Réagit à la douleur', U: 'No response|Aucune réponse' };
export const readingValue = (o: Raw, ctx: Ctx) => (/AVPU/.test(str(o.code)) && AWAKE[str(o.value)] ? say(AWAKE[str(o.value)], ctx) : `${str(o.value)} ${str(o.unit)}`);

/**
 * Readings of a send that was refused half way, by case or visit: "code=value" → the id it was recorded under. The corrected entry
 * has a new key, so without this the readings already in the record would be written a second time.
 */
const half = new Map<string, Map<string, string>>();
const halfOf = (id: string) => { let m = half.get(id); if (!m) half.set(id, (m = new Map())); return m; };
async function partly<Out>(ctx: Ctx, id: string, run: (kept: Map<string, string>) => Promise<Out>): Promise<Out> {
  const kept = halfOf(id);
  try { const r = await run(kept); half.delete(id); return r; } catch (e) {
    if (kept.size && e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 401) {
      const own = /\s/.test(e.message.trim()) && !/^Request failed/.test(e.message) ? ` ${e.message}` : '';
      throw new ApiError(422, say(`${kept.size} reading(s) are saved, but not everything. Send again for the rest: they are not saved twice.|${kept.size} mesure(s) enregistrée(s), mais pas tout. Renvoyez pour le reste : rien n’est enregistré deux fois.`, ctx) + own, e.data);
    }
    throw e;
  }
}

export const queue = (view = 'FACILITY_QUEUE') => mx.get<Raw>('clinical', `${T}/facility-queue`, { view }).then((r) => rows(r.items));
/** The station used by the web when the hospital has not named its own. */
const FIRST_STATION = '7a3e0c10-0000-4e00-8a00-000000000000';
export const NO_ALERT: Bi = 'NO alert went out from here. Call the doctor on duty now.|AUCUNE alerte n’est partie d’ici. Appelez maintenant le médecin de garde.';
export const alertRefused = (e: unknown) => e instanceof ApiError && (e.status === 403 || e.status === 404);
export type Assess = {
  /** 'none' or what the person saw. Asked only when nobody has looked yet. */
  look?: { signs: false } | { signs: true; what: string };
  readings: Reading[]; comment?: string;
  /** Ticked by the person: signs the assessment. */
  sign?: boolean;
  priority?: { code: string; reason?: string };
};
/**
 * The nurse's assessment of one arrival, step by step as the triage service wants it. What is already recorded is read first, so a
 * repeat after a lost answer goes on where the first send stopped.
 */
export async function assess(ctx: Ctx, ref: { patientId: string; caseId: string }, key: string, w: Assess): Promise<{ noAlert: boolean }> {
  const base = `${T}/patients/${seg(ref.patientId)}/cases/${seg(ref.caseId)}`;
  let noAlert = false;
  await partly(ctx, ref.caseId, async (kept) => {
    const now = await mx.get<Raw>('clinical', `${base}/assessment`);
    let rev = int(now.revision), stage = str(now.stage);
    const send = async (n: number, action: string, extra: Raw = {}) => {
      const id = stepKey(key, n);
      rev = int((await post(ctx, `${base}/commands`, { commandId: id, expectedRevision: rev, action, ...extra }, id)).revision);
    };
    const there = new Set(rows(now.observations).map((o) => str(o.id).toLowerCase()));
    const idOf = (r: Reading) => kept.get(`${r.code}=${r.value}`) ?? stepKey(key, 1000 + place(r.code));
    const todo = w.readings.filter((r) => { const id = idOf(r); if (!there.has(id)) return true; kept.set(`${r.code}=${r.value}`, id); return false; });
    const written = str(now.narrative), note = w.comment?.trim() && !written.includes(w.comment.trim()) ? join(written, w.comment.trim()).slice(0, 4000) : '';

    const early = ['ARRIVED', 'WAITING', 'CALLED'].includes(stage);
    const all = early || w.look?.signs ? await queue() : [], q = all.find((x) => str(x.caseId) === ref.caseId);
    const raise = !!w.look?.signs && q?.manualEscalation !== true;
    if (raise && ['HANDED_OVER', 'CLOSED'].includes(stage))
      throw new ApiError(409, say('NOT saved: this triage is over, so no alert can go out from here. Call the doctor on duty now, then register the patient again as an emergency.|NON enregistré : ce triage est terminé, aucune alerte ne peut partir d’ici. Appelez le médecin de garde maintenant, puis enregistrez à nouveau le patient en urgence.', ctx));
    // Only a raised alert reaches the doctor; the first look marks the case and tells nobody. It goes first, at any stage, and once.
    if (raise) try { await send(5, 'ESCALATION_RAISED', { rationale: (w.look as { what: string }).what.trim().slice(0, 500) }); } catch (e) {
      // Some hospitals' service takes an alert only from a doctor (it answers 403 or 404). The readings must still be kept.
      if (!alertRefused(e)) throw e;
      // Still being assessed: the readings go in (or are already there after a lost answer), and the person is told to call.
      if (!early && stage !== 'ASSESSING') throw new ApiError(409, say(NO_ALERT, ctx));
      noAlert = true;
    }
    if (early) {
      if (w.look?.signs && str(q?.firstLook) !== 'EMERGENCY') await send(1, 'FIRST_LOOK', { text: 'EMERGENCY', rationale: w.look.what.trim().slice(0, 500) });
      else if (!q?.firstLook && !q?.emergency) {
        if (!w.look) throw new ApiError(422, say(REFUSED.first_look_required, ctx));
        await send(1, 'FIRST_LOOK', { text: 'NO_EMERGENCY_SIGNS' });
      }
      if (stage === 'ARRIVED') { await send(2, 'QUEUE_ENQUEUE', { reference: str(q?.station) || str(all.find((x) => x.station)?.station) || FIRST_STATION }); stage = 'WAITING'; }
      if (stage === 'WAITING') await send(3, 'QUEUE_CALL');
      await send(4, 'ASSESSMENT_BEGIN');
      stage = 'ASSESSING';
    }
    if (stage !== 'ASSESSING' && (todo.length || note))
      throw new ApiError(409, (raise ? say('The emergency is recorded. Call the doctor on duty now. |L’urgence est enregistrée. Appelez maintenant le médecin de garde. ', ctx) : '') + say('This assessment is already signed. Ask for the patient to be triaged again.|Cette évaluation est déjà signée. Demandez un nouveau triage du patient.', ctx));
    for (const r of todo) {
      const id = idOf(r);
      await send(10 + place(r.code), 'OBSERVATION_RECORD', { observation: { id, code: r.code, value: r.value, unit: r.unit, takenAt: new Date().toISOString() } });
      kept.set(`${r.code}=${r.value}`, id);
    }
    if (note) await send(30, 'ASSESSMENT_NARRATIVE', { text: note });
    if (w.sign && stage === 'ASSESSING') { await send(31, 'ASSESSMENT_ATTEST'); stage = 'ASSESSED'; }
    if (w.priority && str(now.priorityCode) !== w.priority.code) await send(32, 'CLINICIAN_PRIORITY_SET', { text: w.priority.code, ...(w.priority.reason?.trim() ? { rationale: w.priority.reason.trim().slice(0, 500) } : {}) });
  });
  return { noAlert };
}

/** Readings of a patient on a ward: recorded, sourced as typed by hand, and sent to be checked. No score is worked out here. */
export async function wardReadings(ctx: Ctx, patientId: string, encounterId: string, key: string, list: Reading[]): Promise<void> {
  const base = `clinical/patients/${seg(patientId)}/encounters/${seg(encounterId)}`;
  await partly(ctx, encounterId, async (kept) => {
    const [visit, ...before] = await Promise.all([
      mx.get<Raw>('clinical', `${base}/summary`),
      ...list.map((r) => mx.get<Raw>('clinical', `${base}/observations`, { code: r.code, limit: 100 }).then((x) => rows(x.observations))),
    ]);
    let rev = int(visit.revision);
    for (const [i, r] of list.entries()) {
      const id = kept.get(`${r.code}=${r.value}`) ?? stepKey(key, 1000 + place(r.code)), n = 100 + place(r.code) * 3;
      const o = (before[i] as Raw[]).find((x) => str(x.id).toLowerCase() === id);
      const send = async (k: number, operation: string, inputs: Record<string, string>) => {
        const c = stepKey(key, n + k);
        rev = int((await post(ctx, `${base}/commands`, { commandId: c, expectedRevision: rev, operation, inputs }, c)).revision);
      };
      if (!o) await send(0, /AVPU/.test(r.code) ? 'observation.capture_categorical' : 'observation.capture_numeric', { observationId: id, code: r.code, value: r.value, unit: r.unit, measuredAt: new Date().toISOString() });
      kept.set(`${r.code}=${r.value}`, id);
      if (o && str(o.status) !== 'CAPTURED') continue;
      if (!o?.sourceType) await send(1, 'observation.attach_source', { observationId: id, source: 'MANUAL_ENTRY' });
      await send(2, 'observation.request_verification', { observationId: id });
    }
  });
}

// ---------------------------------------------------------------- patients on the wards

export type Inpatients = { list: WardAdmission[]; who: People };
export async function inpatients(ctx: Ctx): Promise<Inpatients> {
  const list = await getWardPatients();
  return { list, who: await people(list.map((x) => x.patientId), ctx) };
}
export const bedName = (a: WardAdmission, ctx: Ctx) => join(a.ward?.name, a.bed && `${ctx.lang === 'fr' ? 'lit' : 'bed'} ${a.bed.label}`);
/** Value "patient~visit". */
export async function inpatientOptions(ctx: Ctx): Promise<Option[]> {
  const { list, who } = await inpatients(ctx);
  return list.map((a) => ({ value: `${a.patientId}~${a.id}`, label: join(who(a.patientId).name, bedName(a, ctx)) }));
}
export const pair = (v: string): [string, string] => { const [a, b = ''] = v.split('~'); return [a, b]; };
export const bedside = (patientId: string, encounterId: string) => `/(staff)/ward/${encodeURIComponent(encounterId)}?patient=${encodeURIComponent(patientId)}`;

/** "Tell the doctor": the service sends it to the doctor on duty and keeps what was said. */
export const tellDoctor = (options: WireField['options'], fixed?: (raw: Raw) => string): FormWire => ({
  note: 'The hospital’s system sends this to the doctor on duty. If it is urgent, call them as well.|Le système de l’hôpital envoie ceci au médecin de garde. En cas d’urgence, appelez-le aussi.',
  fields: [{ l: 'Patient', ty: 'select', req: true, options }, { l: 'What is wrong|Ce qui ne va pas', ty: 'textarea', req: true }],
  initial: (_c, row): Values => (row && fixed ? { 0: fixed(row.raw as Raw) } : {}),
  submit: async ({ values, key, ctx }) => {
    const [patientId, encounterId] = pair(values[0]);
    const kept = await post(ctx, 'clinical/nursing/doctor-reports', { commandId: key, patientId, kind: 'WARD_CONCERN', ...(encounterId ? { encounterId } : {}), note: values[1].slice(0, 1000) }, key);
    return doctorTold(kept?.reportId);
  },
});
