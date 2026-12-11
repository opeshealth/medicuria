/**
 * Triage nurse workflow on the phone, wired to the clinical-core triage handlers through the mobile gateway
 * (mx(service, rest) -> <service>/api/v1/<rest>). Same commands and body shapes as the web triage desk
 * (apps/web/components/triage/TriageAssessmentWorkspace.tsx, apps/web/lib/triage-vitals.mjs, EmergencyIntakeWorkbench.tsx).
 *
 * Nothing clinical is decided here: the services check every permission, care scope and state transition, and a refusal is shown,
 * never bypassed. Every command carries its commandId as the Idempotency-Key; a retry of the same step reuses the same commandId.
 */
import { ApiError, currentRequestLanguage } from '../api/client';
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
  rate_limited: { en: 'Too many requests. Wait a minute and try again.', fr: 'Trop de demandes. Attendez une minute et réessayez.' },
  service_unavailable: { en: 'The service is unavailable. Try again shortly.', fr: 'Le service est indisponible. Réessayez dans un instant.' },
  authentication_required: { en: 'Your session has ended. Sign in again.', fr: 'Votre session a expiré. Reconnectez-vous.' },
};

/** The server's refusal as one clear sentence (the gateway already rewrites 403/503). Unknown codes keep the code visible. */
export function refusal(e: unknown, lang: Lang = currentRequestLanguage()): string {
  if (e instanceof ApiError) {
    if (e.status === 403 || e.status === 503 || e.status === 0) return e.message;
    const code = (e.data as { code?: unknown } | null)?.code;
    if (typeof code === 'string' && CODES[code]) return CODES[code][lang];
    if (typeof code === 'string') return `${lang === 'fr' ? 'Refusé par le service' : 'Refused by the service'}: ${code}`;
    return e.message;
  }
  return e instanceof Error ? e.message : String(e);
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

// ---------------------------------------------------------------- triage case commands (TriageCommandHttpHandler)

export interface Observation { id: string; code: string; value: string; unit: string; takenAt: string }
export interface Step { action: string; text?: string; observation?: Observation; rationale?: string }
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
 * each uses the revision the previous one returned. `ids` keeps one commandId per step until it succeeds, so a retry replays.
 */
export async function runSteps(ref: CaseRef, steps: Step[], ids: Map<string, string>): Promise<number> {
  let rev = ref.revision;
  let sent = 0;
  for (const s of steps) {
    const key = JSON.stringify([ref.caseId, s.action, s.text ?? null, s.observation ?? null]);
    const commandId = ids.get(key) ?? idempotencyKey();
    ids.set(key, commandId);
    const body = {
      commandId, expectedRevision: rev, action: s.action,
      ...(s.text !== undefined ? { text: s.text } : {}),
      ...(s.observation ? { observation: s.observation } : {}),
      ...(s.rationale ? { rationale: s.rationale } : {}),
    };
    try {
      const r = await mx.command<{ revision: number; replay: boolean }>('clinical', 'POST',
        `triage/patients/${seg(ref.patientId)}/cases/${seg(ref.caseId)}/commands`, body, commandId);
      rev = r.revision;
      ids.delete(key);
      sent++;
    } catch (e) {
      if (sent) throw new PartialSave(e, sent, rev);
      throw e;
    }
  }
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

/** Stages the nurse may start from. FIRST_LOOK is accepted at ARRIVED, WAITING and CALLED; ASSESSMENT_BEGIN needs CALLED. */
export function openingSteps(stage: string, emergency: boolean, reason: string): Step[] {
  const s = stage.toUpperCase();
  if (s === 'ASSESSING') return [];
  const steps: Step[] = [];
  if (['ARRIVED', 'WAITING', 'CALLED'].includes(s)) {
    steps.push(emergency ? { action: 'FIRST_LOOK', text: 'EMERGENCY', rationale: reason } : { action: 'FIRST_LOOK', text: 'NO_EMERGENCY_SIGNS' });
  }
  if (s === 'WAITING') steps.push({ action: 'QUEUE_CALL' });
  steps.push({ action: 'ASSESSMENT_BEGIN' });
  return steps;
}
