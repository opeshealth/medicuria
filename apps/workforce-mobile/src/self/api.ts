/**
 * Staff self-service calls to hr-payroll-core (services/hr-payroll-core .../hr/Api.java, TimeService.java, ProfileService.java).
 * mx('hr', 'hr/<rest>') -> /api/v1/hr/<rest>, as src/admin/api.ts. Shapes follow the web's apps/web/components/hr/MyLeave.tsx.
 * Withdrawing a request is on the drawn My leave page (src/drawn/wire/shared/work.ts). There is no self route to read an upcoming roster (only me/workday) or read payslips, so none is offered here.
 */
import { mx } from '../medicuria/gateway';

export type LeaveType = { id: string; code: string; paid: boolean };
export type LeaveBalance = { leaveType: string; paid: boolean; /** null while the hire date is not known yet */ balance: string | null };
export type LeaveRequestRow = { id: string; leaveType: string; fromDate: string; toDate: string; days: string | number; status: string; decisionNote?: string | null };
export type MyLeave = { linked: boolean; /** Days of notice the hospital asks for (setting leave_notice_days). */ noticeDays?: number; leaveTypes?: LeaveType[]; balances?: LeaveBalance[]; requests?: LeaveRequestRow[] };

/** GET me/leave (staff:self_profile): balances, leave types and the last 50 requests of the caller's own staff record. */
export const myLeave = () => mx.get<MyLeave>('hr', 'hr/me/leave');

/** POST me/leave-requests {leaveTypeId, fromDate, toDate} (TimeService.SelfLeaveIn; staff:self_profile). Reuse commandId on retry. */
export const requestMyLeave = (body: { leaveTypeId: string; fromDate: string; toDate: string }, commandId: string) =>
  mx.command<unknown>('hr', 'POST', 'hr/me/leave-requests', body, commandId);

export type DirectoryRow = { id: string; userRef?: string | null; displayName?: string | null; role?: string | null; department?: string | null };

/** GET staff-directory (staff:read or staff:self_profile): id, account reference, name, position, department. No phone numbers. */
export const staffDirectory = async () => (await mx.get<{ items?: DirectoryRow[] }>('hr', 'hr/staff-directory')).items ?? [];

export { serviceCode as codeOf } from '../drawn/wire/util';
