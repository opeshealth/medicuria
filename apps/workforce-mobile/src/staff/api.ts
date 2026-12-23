/** Staff queue API on Medicuria clinical-core (consultation queue and points) through the mobile gateway. */
import { ApiError, currentRequestLanguage, setToken } from '../api/client';
import { afterSend } from '../drawn/wire/util';
import type { WorkItem } from '../g5/api';
import type { ConsultVisit } from '../g8/api';
import { idempotencyKey, mx, notYet, seg } from '../medicuria/gateway';
import { mockPresence, mockRooms } from './mocks';
import type {
  Acuity, DoctorPresenceBody, DoctorQueueResponse, QueueEntry, RoomCard,
  Seat, ServerRoom, TransferResponse, WaitingPatient,
} from './types';

import { USE_MOCKS } from '../medicuria/flags';
export { USE_MOCKS };
const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));
const say = (en: string, fr: string) => (currentRequestLanguage() === 'fr' ? fr : en);

export class TwoFactorRequired extends Error {}

export type StaffRole = 'doctor' | 'nurse' | 'ward_nurse' | 'lab' | 'pharmacist' | 'cashier' | 'security' | 'admin';

export async function signIn(_email: string, _password: string, _code?: string): Promise<{ role: string; name: string | null; id: string | number | null }> {
  if (USE_MOCKS) {
    await delay();
    await setToken('mock-token');
    return { role: process.env.EXPO_PUBLIC_MOCK_ROLE || 'doctor', name: null, id: null };
  }
  return notYet('password sign-in in the app');
}

/** Sign-out is handled by the platform sign-in; nothing to call here. */
export async function signOut(): Promise<void> {
  if (USE_MOCKS) await setToken(null);
}

export function errorMessage(data: unknown): string | undefined {
  const e = (data as { error?: { message?: string }; message?: string; detail?: string; title?: string } | null);
  return e?.error?.message ?? e?.message ?? e?.detail ?? e?.title;
}

/** One row of GET triage/consultation-queue (ConsultationHttpHandler.list). */
export interface MxQueueRow {
  entryId: string; patientId: string; pointId: string; pointCode: string | null; pointNameEn: string | null; pointNameFr: string | null;
  source: string; state: string; revision: number; triageCaseId: string | null; encounterId: string | null;
  priorityCode: string | null; priorityRank: number | null; priorityLabelEn: string | null; priorityLabelFr: string | null;
  emergency: boolean; paymentState: string | null; queuedAt: string | null; calledAt: string | null; startedAt: string | null;
  queueNumber: string | number | null; waitedMinutes?: number; ageYears?: number | null; ageEstimated?: boolean; administrativeSex?: string | null;
}
export interface MxPoint {
  pointId: string; code: string; nameEn: string; nameFr: string; department: string; active: boolean; revision: number; mine: boolean;
  staff: { staffId: string; role: string; displayName: string }[];
}

export async function mxConsultQueue(pointId?: string): Promise<MxQueueRow[]> {
  const r = await mx.get<{ entries?: MxQueueRow[] }>('clinical', 'triage/consultation-queue', pointId ? { pointId } : undefined);
  return r.entries ?? [];
}
export async function mxPoints(): Promise<MxPoint[]> {
  return (await mx.get<{ points?: MxPoint[] }>('clinical', 'triage/consultation-points')).points ?? [];
}
export async function mxFindEntry(entryId: string): Promise<MxQueueRow> {
  const row = (await mxConsultQueue()).find((e) => e.entryId === entryId);
  if (!row) throw new ApiError(404, say('This patient is no longer in your consultation queue.', 'Ce patient n’est plus dans votre file de consultation.'));
  return row;
}
export async function mxQueueAction(row: MxQueueRow, action: 'CALL' | 'NO_ANSWER' | 'START' | 'COMPLETE' | 'REMOVE', reason?: string): Promise<{ entryId: string; state: string; revision: number }> {
  return mx.command<{ entryId: string; state: string; revision: number }>('clinical', 'POST', `triage/consultation-queue/${seg(row.entryId)}`, { action, expectedRevision: row.revision, ...(reason ? { reason } : {}) }).catch((e: unknown) => {
    // Only who started a consultation may finish it; the general words for a 409 would not say so.
    if (e instanceof ApiError && (e.data as { code?: string } | null)?.code === 'started_by_colleague') {
      throw new ApiError(e.status, say('A colleague started this consultation: they finish it, or you take it over on the hospital computer.', 'Un collègue a commencé cette consultation : il la termine, ou vous la reprenez sur l’ordinateur de l’hôpital.'), e.data);
    }
    throw e;
  });
}

const COLOURS: Acuity[] = ['red', 'orange', 'yellow', 'green', 'blue'];
export const acuityOf = (code: string | null | undefined): Acuity | null => {
  const c = (code ?? '').toLowerCase();
  return (COLOURS as string[]).includes(c) ? (c as Acuity) : null;
};
export const ticketOf = (r: MxQueueRow) => String(r.queueNumber ?? r.pointCode ?? '');
/**
 * Medicuria queue rows carry no name: the name comes only from the audited read triage/consultation-patients/{entryId}.
 * Rows show queue number, age and sex; whether to make the audited read per row is the owner's decision.
 */
export const rowLabel = (r: MxQueueRow) => {
  const sex = (r.administrativeSex ?? '').toUpperCase();
  return [r.queueNumber != null ? `${say('No.', 'N°')} ${r.queueNumber}` : 'Patient', r.ageYears != null ? `${r.ageEstimated ? '~' : ''}${r.ageYears} ${say('y', 'ans')}` : null,
    sex === 'FEMALE' ? 'F' : sex === 'MALE' ? 'M' : null].filter(Boolean).join(' · ');
};
export const pointRoom = (p: MxPoint): ServerRoom => ({ id: p.pointId, name: say(p.nameEn, p.nameFr || p.nameEn), door: p.code });

/** The header of a patient in triage, from their line in the triage list: they have no consultation ticket yet, so there is none to read. */
export const triageVisit = (w: WorkItem): ConsultVisit => ({
  id: w.id, ticket: w.ticket || '—', status: w.status, chief_complaint: w.chief_complaint,
  patient: { id: w.id.split('|')[0], full_name: w.patient_name, age: w.age ?? null, gender: w.gender ?? null },
  acuity: w.acuity ? { colour: w.acuity, label: w.acuity_label ?? w.acuity } : null, vitals: null, pre_consult: null,
});

function toEntry(r: MxQueueRow): QueueEntry {
  return {
    id: r.entryId, ticket: ticketOf(r), patient_name: rowLabel(r), acuity: acuityOf(r.priorityCode),
    wait_minutes: r.waitedMinutes ?? 0, status: r.state.toLowerCase(), vitals: null, chief_complaint: null,
    patient_id: r.patientId, visit_type: null, answers: [],
  };
}

export async function getDoctorPresence(): Promise<DoctorPresenceBody['data']> {
  if (USE_MOCKS) { await delay(); return mockPresence.data; }
  return notYet('doctor presence and seat status');
}

export async function getDoctorQueue(): Promise<DoctorQueueResponse> {
  if (USE_MOCKS) {
    const presence = await getDoctorPresence();
    return { presence: presence.presence, room: presence.rooms[0] ?? null, entries: [] };
  }
  const [points, rows] = await Promise.all([mxPoints(), mxConsultQueue()]);
  const mine = points.find((p) => p.mine);
  return { presence: { state: 'offline', label: say('Presence not available', 'Présence non disponible') }, room: mine ? pointRoom(mine) : null, entries: rows.map(toEntry) };
}

export async function sendPresence(): Promise<void> {
  if (USE_MOCKS) return;
  notYet('doctor presence and seat status');
}

export async function setSeat(_seat: Seat): Promise<DoctorPresenceBody['data']> {
  if (USE_MOCKS) { await delay(); return mockPresence.data; }
  return notYet('doctor presence and seat status');
}

export async function startConsultation(queueId: string, _handoffAck = true): Promise<void> {
  if (USE_MOCKS) { await delay(); return; }
  await mxQueueAction(await mxFindEntry(queueId), 'START');
}

export async function getRooms(departmentId: string): Promise<RoomCard[]> {
  if (USE_MOCKS) { await delay(); return mockRooms.map((r) => ({ ...r, waitingCount: r.waiting, waiting: [] as WaitingPatient[] })); }
  const points = (await mxPoints()).filter((p) => p.active && (p.department === departmentId || p.pointId === departmentId));
  return Promise.all(points.map(async (p) => {
    let rows: MxQueueRow[] = [];
    try { rows = await mxConsultQueue(p.pointId); } catch (e) { if (!(e instanceof ApiError && (e.status === 403 || e.status === 404))) throw e; }
    const waiting = rows.filter((r) => r.state === 'WAITING' || r.state === 'CALLED')
      .map((r) => ({ id: r.entryId, ticket: ticketOf(r), patient_name: rowLabel(r), acuity: acuityOf(r.priorityCode) }));
    const doctor = p.staff.find((s) => s.role === 'DOCTOR');
    return { ...pointRoom(p), waitingCount: waiting.length, doctor: doctor ? { name: doctor.displayName } : null, presence: null, waiting };
  }));
}

/** Moves whose answer was lost: the hospital may have moved the patient, whose old ticket is then gone from every list. */
const unanswered = new Map<string, { row: MxQueueRow; to: string; key: string }>();
const WAITS_FOR: Record<string, [string, string]> = {
  AWAITING_PAYMENT: ['the payment', 'le paiement'], AWAITING_VITALS: ['the vital signs', 'les constantes'], AWAITING_TRIAGE: ['the signed triage', 'le triage signé'],
};
/** 409 with the words in `data.message`, where the rooms screen reads them. */
const cannotMove = (en: string, fr: string) => { const message = say(en, fr); return new ApiError(409, message, { message }); };

/** One command: the service closes the ticket at the old point and opens it at the new one together, so the patient is never in no queue. */
export async function transfer(queueId: string, consultPointId: number | string): Promise<TransferResponse> {
  if (USE_MOCKS) {
    await delay();
    const to = mockRooms.find((r) => r.id === consultPointId);
    if (!to) throw new ApiError(409, 'Room not available');
    return { message: 'Moved', consult_point: to as ServerRoom };
  }
  const [points, rows] = await Promise.all([mxPoints(), mxConsultQueue()]);
  const to = points.find((p) => p.pointId === String(consultPointId) && p.active);
  if (!to) throw cannotMove('This room is closed to new patients.', 'Cette salle ne prend plus de patients.');
  const lost = unanswered.get(queueId);
  let row = rows.find((r) => r.entryId === queueId) ?? lost?.row;
  if (!row) for (const p of points) {
    const found = (await mxConsultQueue(p.pointId).catch(() => [] as MxQueueRow[])).find((r) => r.entryId === queueId);
    if (found) { row = found; break; }
  }
  if (!row) throw cannotMove('This patient is no longer in the queue.', 'Ce patient n’est plus dans la file.');
  const key = lost?.to === to.pointId ? lost.key : idempotencyKey();
  let done: { entryId: string | null; state: string; pointId: string };
  try {
    done = await mx.command('clinical', 'POST', 'triage/consultation-queue', {
      patientId: row.patientId, source: 'TRIAGE', pointId: to.pointId,
      ...(row.triageCaseId ? { triageCaseId: row.triageCaseId } : {}), ...(row.encounterId ? { encounterId: row.encounterId } : {}),
    }, key);
  } catch (e) {
    if (!(e instanceof ApiError)) throw e;
    if (afterSend(e.status) !== 'refused') { unanswered.set(queueId, { row, to: to.pointId, key }); throw e; }
    unanswered.delete(queueId);
    if (e.status !== 409) throw e;
    const code = (e.data as { code?: string } | null)?.code;
    if (code === 'in_consultation') throw cannotMove('This patient is in consultation and cannot be moved.', 'Ce patient est en consultation et ne peut pas être déplacé.');
    if (code === 'already_consulted') throw cannotMove('A doctor has already seen this patient.', 'Un médecin a déjà vu ce patient.');
    if (code === 'point_inactive') throw cannotMove('This room is closed to new patients.', 'Cette salle ne prend plus de patients.');
    throw cannotMove('The queue changed in the meantime. Look at the list, then try again.', 'La file a changé entre-temps. Regardez la liste, puis réessayez.');
  }
  unanswered.delete(queueId);
  // Accepted but held: the ticket stays where it is until the reason clears.
  if (!done.entryId) {
    const why = WAITS_FOR[done.state] ?? ['a check', 'une vérification'];
    throw cannotMove(`Not moved yet: the hospital is waiting for ${why[0]}. The patient keeps their place and moves to ${to.nameEn} after that.`,
      `Pas encore déplacé : l’hôpital attend ${why[1]}. Le patient garde sa place et passera ensuite à ${to.nameFr || to.nameEn}.`);
  }
  return { message: 'Moved', consult_point: pointRoom(to) };
}
