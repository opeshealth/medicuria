/**
 * M02 clinic day for the phone (scheduling-core SchedulingApi / SchedulingStore). The service decides permissions, the state machine
 * (CONFIRMED -> ARRIVED / NO_SHOW, ARRIVED -> FULFILLED), the patient identity proof and the version check; this file shapes requests.
 * Gateway path `scheduling/<rest>` -> /api/v1/<rest>, so `scheduling/scheduling/appointments/day` -> /api/v1/scheduling/appointments/day.
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

export type ApptStatus = 'REQUESTED' | 'CONFIRMED' | 'ARRIVED' | 'FULFILLED' | 'CANCELLED' | 'NO_SHOW';
/** One row of GET /scheduling/appointments/day. patientRef is present only with m02:read_patient. */
export interface DayAppointment {
  appointmentId: string; status: ApptStatus; version: number; patientRef?: string;
  startsAt: string; endsAt: string; resourceCode: string; resourceType: string;
}
export interface DayList { from: string; to: string; items: DayAppointment[]; hasMore: boolean; total: number; statusCounts: Record<string, number> }

/** Local midnight to the next local midnight (the service allows windows up to 36 hours, at most 100 rows). */
export function dayWindow(offsetDays = 0): { from: string; to: string } {
  const start = new Date(); start.setHours(0, 0, 0, 0); start.setDate(start.getDate() + offsetDays);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  return { from: start.toISOString(), to: end.toISOString() };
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
