/**
 * M02 clinic day for the phone (scheduling-core SchedulingApi / SchedulingStore). The service decides permissions, the state machine
 * (CONFIRMED -> ARRIVED / NO_SHOW, ARRIVED -> FULFILLED), the patient identity proof and the version check; this file shapes requests.
 * Gateway path `scheduling/<rest>` -> /api/v1/<rest>, so `scheduling/scheduling/appointments/day` -> /api/v1/scheduling/appointments/day.
 */
import { addDays, dayBounds } from '../drawn/wire/reception/common';
import { hospitalToday } from '../drawn/wire/util';
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

export type ApptStatus = 'REQUESTED' | 'CONFIRMED' | 'ARRIVED' | 'FULFILLED' | 'CANCELLED' | 'NO_SHOW';
/** One row of GET /scheduling/appointments/day. patientRef is present only with m02:read_patient. */
export interface DayAppointment {
  appointmentId: string; status: ApptStatus; version: number; patientRef?: string;
  startsAt: string; endsAt: string; resourceCode: string; resourceType: string; resourceNameEn?: string | null; resourceNameFr?: string | null;
}
export interface DayList { from: string; to: string; items: DayAppointment[]; hasMore: boolean; total: number; statusCounts: Record<string, number> }

/** One day on the hospital's clock, whatever zone the phone is set to (the service allows windows up to 36 hours, at most 100 rows). */
export function dayWindow(offsetDays = 0): { from: string; to: string } {
  return dayBounds(addDays(hospitalToday(), offsetDays));
}
export async function appointmentsDay(offsetDays = 0): Promise<DayList> {
  const r = await mx.get<Partial<DayList>>('scheduling', 'scheduling/appointments/day', { ...dayWindow(offsetDays), limit: 100 });
  return { from: r.from ?? '', to: r.to ?? '', items: r.items ?? [], hasMore: !!r.hasMore, total: r.total ?? 0, statusCounts: r.statusCounts ?? {} };
}

export type ApptAction = 'arrive' | 'fulfil' | 'no-show';
/** POST /scheduling/appointments/{id}/{action} {expectedVersion, reasonCode?}; reasonCode is accepted only for no-show (and cancel). */
export function appointmentAction(id: string, action: ApptAction, expectedVersion: number, reasonCode?: string | null, key: string = idempotencyKey()) {
  return mx.command<{ id: string; status: ApptStatus; version: number }>('scheduling', 'POST', `scheduling/appointments/${seg(id)}/${action}`,
    { expectedVersion, ...(action === 'no-show' && reasonCode ? { reasonCode } : {}) }, key);
}
export function allowedAppt(status: ApptStatus): ApptAction[] {
  if (status === 'CONFIRMED') return ['arrive', 'no-show'];
  if (status === 'ARRIVED') return ['fulfil'];
  return [];
}

/** GET /scheduling/appointments/{id}: one appointment, including resourceId and slotId (needed to offer other slots of the same resource). */
export interface ApptDetail { appointmentId: string; status: ApptStatus; version: number; slotId: string; resourceId: string; resourceCode: string; startsAt: string; endsAt: string }
export function appointmentDetail(id: string): Promise<ApptDetail> {
  return mx.get<ApptDetail>('scheduling', `scheduling/appointments/${seg(id)}`);
}
export interface FreeSlot { slotId: string; startsAt: string; endsAt: string }
/**
 * GET /scheduling/resources/{id}/availability?from&to&limit: open, future, unbooked slots of one ACTIVE resource, earliest first.
 * The service caps the window at 31 days and 100 rows; this asks for the next `days` days from now.
 */
export async function freeSlots(resourceId: string, nowMs: number, days = 7): Promise<FreeSlot[]> {
  const from = new Date(nowMs).toISOString(), to = new Date(nowMs + days * 86_400_000).toISOString();
  const r = await mx.get<{ slots?: FreeSlot[] }>('scheduling', `scheduling/resources/${seg(resourceId)}/availability`, { from, to, limit: 100 });
  return r.slots ?? [];
}
/** POST /scheduling/appointments/{id}/reschedule {expectedVersion, slotId}; only REQUESTED/CONFIRMED move, the service needs m02:book. */
export function rescheduleAppointment(id: string, expectedVersion: number, slotId: string, key: string = idempotencyKey()) {
  return mx.command<{ id: string; status: ApptStatus; version: number }>('scheduling', 'POST', `scheduling/appointments/${seg(id)}/reschedule`, { expectedVersion, slotId }, key);
}
export const canReschedule = (status: ApptStatus) => status === 'REQUESTED' || status === 'CONFIRMED';
