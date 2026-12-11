/**
 * Ward manager approvals (M24, hr-payroll-core Api /api/v1/hr): submitted leave requests and submitted rosters, the same routes the web
 * HR screens use (apps/web/components/hr/Attendance.tsx). The service checks the grant, the version and that the decider is not the
 * requester (decider_must_be_independent) or the roster's creator (reviewer_must_be_independent); a refusal needs a note (reason_required).
 * Gateway path `hr/<rest>` -> /api/v1/<rest>, so `hr/hr/leave-requests` -> /api/v1/hr/leave-requests.
 */
import { idempotencyKey, mx, seg } from '../medicuria/gateway';

export interface Page<T> { items: T[]; page: number; size: number; total: number }
/** TimeService.listLeave row. */
export interface LeaveRow {
  id: string; staffId: string; staffNumber: string; familyName: string; leaveType: string; paid: boolean;
  fromDate: string; toDate: string; days: number | string; status: string; requestedBy: string; version: number;
}
/** TimeService.listRosters row. */
export interface RosterRow {
  id: string; departmentCode: string; periodStart: string; periodEnd: string; revision: number; status: string; createdBy: string; version: number;
}

const page = <T,>(r: Partial<Page<T>>): Page<T> => ({ items: r.items ?? [], page: r.page ?? 0, size: r.size ?? 25, total: r.total ?? 0 });

export async function submittedLeave(p = 0): Promise<Page<LeaveRow>> {
  return page(await mx.get<Partial<Page<LeaveRow>>>('hr', 'hr/leave-requests', { status: 'SUBMITTED', page: p, size: 25 }));
}
export async function submittedRosters(p = 0): Promise<Page<RosterRow>> {
  return page(await mx.get<Partial<Page<RosterRow>>>('hr', 'hr/rosters', { status: 'SUBMITTED', page: p, size: 25 }));
}

/** TimeService.Decision {expectedVersion, approve, note}; note is required when refusing. */
export interface Decision { expectedVersion: number; approve: boolean; note?: string }
const body = (d: Decision) => ({ expectedVersion: d.expectedVersion, approve: d.approve, ...(d.note?.trim() ? { note: d.note.trim() } : {}) });

export function decideLeave(id: string, d: Decision, key: string = idempotencyKey()) {
  return mx.command<LeaveRow>('hr', 'POST', `hr/leave-requests/${seg(id)}/decision`, body(d), key);
}
export function reviewRoster(id: string, d: Decision, key: string = idempotencyKey()) {
  return mx.command<RosterRow>('hr', 'POST', `hr/rosters/${seg(id)}/review`, body(d), key);
}
