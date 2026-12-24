/**
 * Triage nurse workflow on the phone, wired to the clinical-core triage handlers through the mobile gateway
 * (mx(service, rest) -> <service>/api/v1/<rest>). Same commands and body shapes as the web triage desk
 * (apps/web/components/triage/TriageAssessmentWorkspace.tsx, apps/web/lib/triage-vitals.mjs, EmergencyIntakeWorkbench.tsx).
 *
 * Nothing clinical is decided here: the services check every permission, care scope and state transition, and a refusal is shown,
 * never bypassed. Every command carries its commandId as the Idempotency-Key; a retry of the same step reuses the same commandId.
 */
import { ApiError, currentRequestLanguage } from '../api/client';
import { unanswered } from '../api/intents';
import { refusalWords, serviceCode } from '../drawn/wire/util';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

type Lang = 'en' | 'fr';

// ---------------------------------------------------------------- server refusals, in plain EN/FR

const CODES: Record<string, { en: string; fr: string }> = {
  invalid_request: { en: 'The service refused the values sent. Check the form and try again.', fr: 'Le service a refusé les valeurs envoyées. Vérifiez le formulaire et réessayez.' },
  not_found: { en: 'Not found, or this patient is outside your care scope.', fr: 'Introuvable, ou ce patient est hors de votre périmètre de soins.' },
  state_conflict: { en: 'The patient is not at the right step for this action. The list has been refreshed.', fr: 'Le patient n’est pas à la bonne étape pour cette action. La liste a été actualisée.' },
  stale_revision: { en: 'Someone else changed this record. It has been reloaded; check it and try again.', fr: 'Quelqu’un d’autre a modifié ce dossier. Il a été rechargé ; vérifiez puis réessayez.' },
  command_id_reused: { en: 'This request was already used for different values. Start again.', fr: 'Cette demande a déjà servi pour d’autres valeurs. Recommencez.' },
  permission_denied: { en: 'You do not have permission to do this.', fr: 'Vous n’avez pas l’autorisation de faire ceci.' },
  search_not_configured: { en: 'Patient search is not set up at this hospital yet.', fr: 'La recherche de patients n’est pas encore configurée dans cet établissement.' },
  point_inactive: { en: 'This consultation point is closed.', fr: 'Ce point de consultation est fermé.' },
  point_required: { en: 'Choose a consultation point first.', fr: 'Choisissez d’abord un point de consultation.' },
  already_arrived: { en: 'This person is already in today’s arrivals.', fr: 'Cette personne est déjà dans les arrivées du jour.' },
  patient_deceased: { en: 'A death is recorded in this patient’s file. Check that you chose the right record.', fr: 'Un décès est noté dans le dossier de ce patient. Vérifiez que vous avez choisi le bon dossier.' },
  case_closed: { en: 'This triage is already closed.', fr: 'Ce triage est déjà clôturé.' },
  rate_limited: { en: 'Too many requests. Wait a minute and try again.', fr: 'Trop de demandes. Attendez une minute et réessayez.' },
  service_unavailable: { en: 'The service is unavailable. Try again shortly.', fr: 'Le service est indisponible. Réessayez dans un instant.' },
  first_look_required: { en: 'Record the first look before anything else: emergency signs, or none.', fr: 'Notez d’abord le premier regard : signes d’urgence ou aucun.' },
  payment_not_cleared: { en: 'The visit is not paid yet. Send the patient to the cashier. An emergency is treated first: mark it as an emergency.', fr: 'La visite n’est pas encore payée. Envoyez le patient à la caisse. Une urgence est soignée d’abord : signalez l’urgence.' },
  payment_clearance_unavailable: { en: 'The payment could not be checked. Try again in a moment.', fr: 'Le paiement n’a pas pu être vérifié. Réessayez dans un instant.' },
  payment_policy_not_configured: { en: 'The hospital has not set its payment rule yet. Tell the administrator.', fr: 'L’hôpital n’a pas encore réglé sa règle de paiement. Prévenez l’administrateur.' },
  consultation_fee_not_configured: { en: 'The hospital has not set the consultation fee yet. Tell the administrator.', fr: 'L’hôpital n’a pas encore fixé le tarif de consultation. Prévenez l’administrateur.' },
  authentication_required: { en: 'Your session has ended. Sign in again.', fr: 'Votre session a expiré. Reconnectez-vous.' },
};

/** The server's refusal as one clear sentence: the words of its code, else the general words for its status. Never a raw code. */
export function refusal(e: unknown, lang: Lang = currentRequestLanguage()): string {
  if (e instanceof ApiError) {
    if (e.status === 403 || e.status === 0) return e.message;
    const own = CODES[serviceCode(e)];
    if (own) return own[lang];
    return refusalWords(e.status, e.message, lang === 'fr');
  }
  return lang === 'fr' ? 'Une erreur est survenue sur l’appareil. Réessayez.' : 'Something went wrong on this device. Try again.';
}

// ---------------------------------------------------------------- patient search (M01 keyed exact search)

/** PatientAttributeHttpHandler POST /clinical/patients/search -> {items:[{patientId,identityStatus,revision,basis}]}. No names are returned. */
export interface PatientMatch { patientId: string; identityStatus: string; revision: number }

export async function searchPatient(legalName: string, dateOfBirth?: string): Promise<PatientMatch[]> {
  const body = { legalName: legalName.trim(), ...(dateOfBirth?.trim() ? { dateOfBirth: dateOfBirth.trim() } : {}) };
  const r = await mx.command<{ items?: PatientMatch[] }>('clinical', 'POST', 'clinical/patients/search', body);
  return r.items ?? [];
}

// ---------------------------------------------------------------- consultation arrivals (ConsultationArrivalHttpHandler)

export interface ArrivalPoint { pointId: string; nameEn: string; nameFr: string; department: string | null }
export interface Arrival {
  arrivalId: string; pointId: string; pointNameEn: string; pointNameFr: string; queueNumber: number; channel: string;
  identified: boolean; patientId: string | null; declaredName: string | null; declaredPhone: string | null; language: string;
  state: string; admission: string | null; queueState: string | null; revision: number; recordedAt: string;
}
export interface ArrivalDay { serviceDay: string; arrivals: Arrival[]; truncated: boolean; points: ArrivalPoint[]; canRegister: boolean; canIdentify: boolean }

export async function getArrivals(): Promise<ArrivalDay> {
  return mx.get<ArrivalDay>('clinical', 'triage/consultation-arrivals');
}

export interface ArrivalTicket {
  arrivalId: string; queueNumber: number; created: boolean; state: string;
  entryId?: string | null; queueState?: string | null; admissionError?: string;
}

/** POST triage/consultation-arrivals {commandId, pointId, patientId? | name, phone?, language}. */
export async function registerArrival(
  input: { pointId: string; patientId?: string; name?: string; phone?: string; language: Lang },
  commandId: string = idempotencyKey(),
): Promise<ArrivalTicket> {
  const body = {
    commandId, pointId: input.pointId, language: input.language,
    ...(input.patientId ? { patientId: input.patientId } : {}),
    ...(input.name?.trim() ? { name: input.name.trim() } : {}),
    ...(input.phone?.trim() ? { phone: input.phone.trim() } : {}),
  };
  return mx.command<ArrivalTicket>('clinical', 'POST', 'triage/consultation-arrivals', body, commandId);
}

/** POST triage/consultation-arrivals/{id}/identify {expectedRevision, patientId}. */
export async function identifyArrival(arrivalId: string, expectedRevision: number, patientId: string, key: string = idempotencyKey()): Promise<ArrivalTicket & { revision: number }> {
  return mx.command('clinical', 'POST', `triage/consultation-arrivals/${seg(arrivalId)}/identify`, { expectedRevision, patientId }, key);
}

// ---------------------------------------------------------------- emergency intake (EmergencyIntakeHttpHandler)

export type BirthInformation = 'KNOWN' | 'ESTIMATED_AGE' | 'UNKNOWN';
export interface EmergencyIntakeResult { patientId: string; caseId: string; identityStatus: 'PROVISIONAL'; stage: string; revision: number; replay: boolean }

/** POST triage/emergency-intake: a PROVISIONAL patient and an ARRIVED triage case. Needs triage:emergency-intake. No priority is set. */
export async function emergencyIntake(
  input: { legalName?: string; estimatedAgeYears?: number; language: Lang },
  commandId: string = idempotencyKey(),
): Promise<EmergencyIntakeResult> {
  const age = input.estimatedAgeYears;
  const body = {
    commandId, arrivalMode: 'WALK_IN', language: input.language,
    birthInformation: (age !== undefined ? 'ESTIMATED_AGE' : 'UNKNOWN') as BirthInformation,
    ...(input.legalName?.trim() ? { legalName: input.legalName.trim() } : {}),
    ...(age !== undefined ? { estimatedAgeYears: Math.round(age) } : {}),
  };
  return mx.command<EmergencyIntakeResult>('clinical', 'POST', 'triage/emergency-intake', body, commandId);
}

/**
 * The same address for a patient already on file {commandId, arrivalMode, patientId, caseId}: the emergency opens in the patient's own record, with
 * the allergies it holds. The case takes the id of the command, so a retry names the same case and the service replays it.
 */
export async function knownEmergency(patientId: string, commandId: string = idempotencyKey()): Promise<{ patientId: string; caseId: string; revision: number; replay: boolean }> {
  return mx.command('clinical', 'POST', 'triage/emergency-intake', { commandId, arrivalMode: 'WALK_IN', patientId, caseId: commandId }, commandId);
}

/**
 * The danger signs ticked at the door. The intake has no field for them, so they go on the new case as its reason for coming (ARRIVAL_REASON,
 * triage:intake, 500 characters): the triage list and the doctor's page show it. True when recorded; the arrival stands either way.
 */
export async function recordDangerSigns(ref: CaseRef, signs: string[], lang: Lang, ids: StepIds): Promise<boolean> {
  const text = `${lang === 'fr' ? 'Signes de danger vus à l’arrivée' : 'Danger signs seen on arrival'}: ${signs.join(', ')}`.slice(0, 500);
  try { await runSteps(ref, [{ action: 'ARRIVAL_REASON', text }], ids); return true; } catch { return false; }
}

// ---------------------------------------------------------------- triage case commands (TriageCommandHttpHandler)

export interface Observation { id: string; code: string; value: string; unit: string; takenAt: string }
export interface Step { action: string; text?: string; observation?: Observation; rationale?: string; reference?: string }
export interface CaseRef { patientId: string; caseId: string; revision: number }

/** Work item id `<patientId>|<caseId>` (see api.ts caseToWork). */
export function caseRef(id: string, revision: number): CaseRef {
  const [patientId, caseId] = id.split('|');
  return { patientId, caseId, revision };
}

/** Thrown when a step after the first fails: what was already recorded stays recorded. */
export class PartialSave extends Error {
  constructor(public cause: unknown, public sent: number, public revision: number) { super('partial'); this.name = 'PartialSave'; }
}

/**
 * Sends steps in order to POST triage/patients/{p}/cases/{c}/commands {commandId, expectedRevision, action, text?, observation?, rationale?};
 * each uses the revision the previous one returned. `ids` keeps the commandId and revision of a step whose answer was lost, so a retry sends the
 * same command and the service replays it; a refusal ends that command. A sign or first look already recorded is not sent again.
 */
/** `cause` is the later failure, if any; without it everything else is saved. The service took no alert from this person: they must call the doctor themselves. */
export class AlertRefused extends Error { constructor(public cause?: unknown) { super('no alert'); this.name = 'AlertRefused'; } }
export type StepIds = Map<string, { id: string; rev: number } | 'done'>;
const ONCE = ['OBSERVATION_RECORD', 'FIRST_LOOK', 'ESCALATION_RAISED'];
/** The service has answered that the emergency is raised. */
export const alertRecorded = (ids: StepIds) => [...ids].some(([key, v]) => v === 'done' && JSON.parse(key)[1] === 'ESCALATION_RAISED');
export async function runSteps(ref: CaseRef, steps: Step[], ids: StepIds): Promise<number> {
  let rev = ref.revision;
  let sent = 0, noAlert = false;
  for (const s of steps) {
    const key = JSON.stringify([ref.caseId, s.action, s.text ?? null, s.observation ?? null, s.rationale ?? null]);
    const kept = ids.get(key);
    if (kept === 'done') continue;
    const { id: commandId, rev: expectedRevision } = kept ?? { id: idempotencyKey(), rev };
    ids.set(key, { id: commandId, rev: expectedRevision });
    const body = {
      commandId, expectedRevision, action: s.action,
      ...(s.text !== undefined ? { text: s.text } : {}),
      ...(s.observation ? { observation: s.observation } : {}),
      ...(s.rationale ? { rationale: s.rationale } : {}),
      ...(s.reference ? { reference: s.reference } : {}),
    };
    try {
      const r = await mx.command<{ revision: number; replay: boolean }>('clinical', 'POST',
        `triage/patients/${seg(ref.patientId)}/cases/${seg(ref.caseId)}/commands`, body, commandId);
      rev = Math.max(rev, r.revision);
      if (ONCE.includes(s.action)) ids.set(key, 'done'); else ids.delete(key);
      sent++;
    } catch (e) {
      if (!unanswered(e)) ids.delete(key);
      if (s.action === 'ESCALATION_RAISED' && e instanceof ApiError && (e.status === 403 || e.status === 404)) { noAlert = true; continue; }
      if (noAlert) throw new AlertRefused(e);
      if (sent) throw new PartialSave(e, sent, rev);
      throw e;
    }
  }
  if (noAlert) throw new AlertRefused();
  return rev;
}

/** Vital-sign codes and units as apps/web/lib/triage-vitals.mjs VITAL_FIELDS (server re-validates every observation). */
export const OBS = {
  temp: { code: 'BODY_TEMPERATURE', unit: '°C' },
  pulse: { code: 'HEART_RATE', unit: '/min' },
  bp_sys: { code: 'BP_SYSTOLIC', unit: 'mmHg' },
  bp_dia: { code: 'BP_DIASTOLIC', unit: 'mmHg' },
  rr: { code: 'RESPIRATORY_RATE', unit: '/min' },
  weight: { code: 'BODY_WEIGHT', unit: 'kg' },
  height: { code: 'BODY_HEIGHT', unit: 'cm' },
} as const;
export type Oxygen = 'ROOM_AIR' | 'SUPPLEMENTAL_OXYGEN';
export const AVPU_CODE = { alert: 'A', voice: 'V', pain: 'P', unresponsive: 'U' } as const;

/** The station the web uses when the hospital has not named its own. */
export const FIRST_STATION = '7a3e0c10-0000-4e00-8a00-000000000000';
/** Before the assessment begins the nurse must say what they saw at first look. */
export const needsFirstLook = (stage: string) => ['ARRIVED', 'WAITING', 'CALLED'].includes(stage.toUpperCase());

/**
 * Stages the nurse may start from. FIRST_LOOK is accepted at ARRIVED, WAITING and CALLED; ASSESSMENT_BEGIN needs CALLED, so an arrival is
 * queued and called first. The first look is what the nurse said on the form, never assumed.
 */
export function openingSteps(stage: string, emergency: boolean, reason: string, station: string = FIRST_STATION): Step[] {
  const s = stage.toUpperCase();
  if (!needsFirstLook(s)) return [];
  const steps: Step[] = [emergency ? { action: 'FIRST_LOOK', text: 'EMERGENCY', rationale: reason } : { action: 'FIRST_LOOK', text: 'NO_EMERGENCY_SIGNS' }];
  if (s === 'ARRIVED') steps.push({ action: 'QUEUE_ENQUEUE', reference: station });
  if (s === 'ARRIVED' || s === 'WAITING') steps.push({ action: 'QUEUE_CALL' });
  steps.push({ action: 'ASSESSMENT_BEGIN' });
  return steps;
}

/**
 * The emergency the nurse ticked, as the command that alerts the doctor on duty: a first look alone tells nobody, and it is refused once the
 * assessment has begun. It goes out before the other steps, so a refusal of those never holds the alert back. Raised already: nothing is sent.
 */
export function emergencySteps(stage: string, raised: boolean, reason: string): Step[] {
  return raised || !canStillRaise(stage) ? [] : [{ action: 'ESCALATION_RAISED', rationale: reason }];
}
/** The service takes an alert at every stage until the patient is handed over or the triage is closed, also after the signature. */
export const canStillRaise = (stage: string) => !['CLOSED', 'HANDED_OVER'].includes(stage.toUpperCase());
/** An emergency is saved without waiting for a reading. */
export const somethingToSave = (readings: number, emergency: boolean) => readings > 0 || emergency;
