/**
 * Staff self-service calls to hr-payroll-core (services/hr-payroll-core .../hr/Api.java, TimeService.java, ProfileService.java).
 * mx('hr', 'hr/<rest>') -> /api/v1/hr/<rest>, as src/admin/api.ts. Shapes follow the web's apps/web/components/hr/MyLeave.tsx.
 * There is no self route to cancel a leave request, read an upcoming roster (only me/workday) or read payslips, so none is offered here.
 */
import { mx } from '../medicuria/gateway';
import { ApiError } from '../api/client';

export type LeaveType = { id: string; code: string; paid: boolean };
export type LeaveBalance = { leaveType: string; paid: boolean; /** null while the hire date is not known yet */ balance: string | null };
export type LeaveRequestRow = { id: string; leaveType: string; fromDate: string; toDate: string; days: string | number; status: string; decisionNote?: string | null };
export type MyLeave = { linked: boolean; leaveTypes?: LeaveType[]; balances?: LeaveBalance[]; requests?: LeaveRequestRow[] };

/** GET me/leave (staff:self_profile): balances, leave types and the last 50 requests of the caller's own staff record. */
export const myLeave = () => mx.get<MyLeave>('hr', 'hr/me/leave');

/** POST me/leave-requests {leaveTypeId, fromDate, toDate} (TimeService.SelfLeaveIn; staff:self_profile). Reuse commandId on retry. */
export const requestMyLeave = (body: { leaveTypeId: string; fromDate: string; toDate: string }, commandId: string) =>
  mx.command<unknown>('hr', 'POST', 'hr/me/leave-requests', body, commandId);

export type DirectoryRow = { id: string; userRef?: string | null; displayName?: string | null; role?: string | null; department?: string | null };

/** GET staff-directory (staff:read or staff:self_profile): id, account reference, name, position, department. No phone numbers. */
export const staffDirectory = async () => (await mx.get<{ items?: DirectoryRow[] }>('hr', 'hr/staff-directory')).items ?? [];

export function codeOf(e: unknown): string {
  if (e instanceof ApiError && e.data && typeof e.data === 'object') {
    const c = (e.data as { code?: unknown }).code;
    if (typeof c === 'string') return c;
  }
  return 'unavailable';
}
