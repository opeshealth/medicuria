/** Staff queue API on Medicuria clinical-core (consultation queue and points) through the mobile gateway. */
import { ApiError, setToken } from '../api/client';
import { mx, notYet, seg } from '../medicuria/gateway';
import { mockPresence, mockRooms } from './mocks';
import type {
  Acuity, DoctorPresenceBody, DoctorQueueResponse, QueueEntry, RoomCard,
  Seat, ServerRoom, TransferResponse, WaitingPatient,
} from './types';

import { USE_MOCKS } from '../medicuria/flags';
export { USE_MOCKS };
const delay = (ms = 300) => new Promise((r) => setTimeout(r, ms));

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
  if (!row) throw new ApiError(404, 'This patient is no longer in your consultation queue.');
  return row;
}
export async function mxQueueAction(row: MxQueueRow, action: 'CALL' | 'NO_ANSWER' | 'START' | 'COMPLETE' | 'REMOVE', reason?: string): Promise<{ entryId: string; state: string; revision: number }> {
  return mx.command('clinical', 'POST', `triage/consultation-queue/${seg(row.entryId)}`, { action, expectedRevision: row.revision, ...(reason ? { reason } : {}) });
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
  return [r.queueNumber != null ? `No. ${r.queueNumber}` : 'Patient', r.ageYears != null ? `${r.ageEstimated ? '~' : ''}${r.ageYears} y` : null,
    sex === 'FEMALE' ? 'F' : sex === 'MALE' ? 'M' : sex ? sex.charAt(0) : null].filter(Boolean).join(' · ');
};
export const pointRoom = (p: MxPoint): ServerRoom => ({ id: p.pointId, name: p.nameEn, door: p.code });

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
  return { presence: { state: 'offline', label: 'Presence not available' }, room: mine ? pointRoom(mine) : null, entries: rows.map(toEntry) };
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

export async function transfer(queueId: string, consultPointId: number | string): Promise<TransferResponse> {
  if (USE_MOCKS) {
    await delay();
    const to = mockRooms.find((r) => r.id === consultPointId);
    if (!to) throw new ApiError(409, 'Room not available');
    return { message: 'Moved', consult_point: to as ServerRoom };
  }
  const [points, rows] = await Promise.all([mxPoints(), mxConsultQueue()]);
  const to = points.find((p) => p.pointId === String(consultPointId) && p.active);
  if (!to) throw new ApiError(409, 'Room not available');
  let row = rows.find((r) => r.entryId === queueId);
  if (!row) for (const p of points) {
    const found = (await mxConsultQueue(p.pointId).catch(() => [] as MxQueueRow[])).find((r) => r.entryId === queueId);
    if (found) { row = found; break; }
  }
  if (!row) throw new ApiError(404, 'This patient is no longer in the queue.');
  await mxQueueAction(row, 'REMOVE', `Moved to ${to.nameEn}`);
  await mx.command('clinical', 'POST', 'triage/consultation-queue', {
    patientId: row.patientId, source: 'TRIAGE', pointId: to.pointId,
    ...(row.triageCaseId ? { triageCaseId: row.triageCaseId } : {}), ...(row.encounterId ? { encounterId: row.encounterId } : {}),
  });
  return { message: 'Moved', consult_point: pointRoom(to) };
}
