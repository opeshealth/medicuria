/**
 * The rights behind every page and button of the office desks, in one table, as the services check them:
 * services/hr-payroll-core (m24), operations-core DirectorGovernance (gov), reliability-core (m40), privacy-core (m32), audit-core (m34),
 * clinical and operations statistics. Any one line of a list opens the button; "a+b" means both (wire/types.ts Needs).
 */
import type { Needs, ScreenMap, ScreenWire } from '../types';
import { PRIVACY_OFFICE } from '../../../medicuria/permissions';

const STAFF = 'm24:staff_read', KEEP = 'm24:staff_manage', AGREE = 'm24:staff_approve', PLAN = 'm24:roster_manage', ROTA = 'm24:roster_read';
const PAY = 'm24:payroll_read', PREPARE = 'm24:payroll_prepare', PASS = 'm24:payroll_approve', LEAVES = 'm24:leave_read', HOURS = 'm24:attendance_review', SECRET = 'm24:confidential_read';
/** Who approves a roster is the hospital's own setting (department_roster_approver): the director, the reviewer of human resources, or either. */
const ROTA_YES = ['m24:department_head_manage', 'm24:roster_review'];
const FIGURES = ['statistics:read', 'ops:statistics_read'], GOV = ['gov:read'], ACT = 'gov:actions_manage', BUDGET = 'gov:budget_manage';
/** Reading, together with any one right of the privacy office's work. */
const PRIVACY = PRIVACY_OFFICE.map((right) => `m32:read+${right}`);
const WATCH = ['m40:health_read'], REPAIR = ['m40:incident_manage'];

/** `page` for the page, `rest` for every button not named, then the buttons by their English label. */
type Rights = { page: Needs; rest?: Needs } & Record<string, Needs>;
const TABLE: Record<string, Rights> = {
  'admin:w-staff-records': { page: [STAFF] },
  'payroll:w-staff-records': { page: [STAFF], Payslip: [`${PAY}+${STAFF}`] },
  'hr:w-staff-records': { page: [STAFF], 'New staff member': [`${KEEP}+${STAFF}`], 'Update contact details': [KEEP], 'Record a certificate': [`${KEEP}+${STAFF}`], 'End employment': [KEEP], 'Start work': [KEEP] },
  'w-leave-requests': { page: [LEAVES], Approve: ['m24:leave_decide'], Refuse: ['m24:leave_decide'] },
  'w-rosters': { page: [ROTA], 'New timetable': [`${PLAN}+${STAFF}`], 'New shift': [PLAN], 'Fill a shift': [`${PLAN}+${STAFF}`], 'Remove a shift': [PLAN], 'Send for review': [PLAN], 'Correct roster': [PLAN], 'Publish roster': ROTA_YES, 'Send back': ROTA_YES },
  'w-expiring-certificates': { page: [STAFF] },
  'w-hr-inbox': { page: [STAFF, LEAVES], 'Record the filing': [PASS], 'Approve or refuse': ['m24:leave_decide', AGREE, 'm24:contract_approve', PASS, ...ROTA_YES], 'Mark as checked': [PASS], 'Duty roster': [ROTA] },
  'w-hr-recruit': { page: [STAFF], rest: [AGREE], 'New vacancy': [`${KEEP}+${STAFF}`], 'Record an application': [KEEP] },
  'w-hr-contracts': { page: [STAFF], 'New contract': [`m24:contract_manage+${PAY}+${STAFF}`], 'Probation review': [`${AGREE}+${STAFF}`], 'Approve or refuse': ['m24:contract_approve'], 'Renew the contract': ['m24:contract_manage'] },
  'w-hr-time': { page: [STAFF, HOURS], rest: [AGREE], 'Plan on-call': [`${KEEP}+${STAFF}`], 'Record attendance': [`m24:attendance_capture+${STAFF}`], 'Accept or correct': [HOURS] },
  'w-hr-leave': { page: [`${LEAVES}+${STAFF}`], 'New leave type': ['m24:leave_decide'], 'Print leave register': [LEAVES] },
  'w-hr-training': { page: [STAFF], rest: [AGREE], 'Record training': [`${KEEP}+${STAFF}`] },
  'w-hr-conduct': { page: [STAFF], rest: [AGREE], 'Disciplinary step': [`${KEEP}+${STAFF}`], 'Record a grievance': [`${KEEP}+${STAFF}`] },
  // Occupational health is written only by those who may read what is confidential.
  'w-hr-safety': { page: [STAFF], rest: [AGREE], 'Record a work accident': [`${KEEP}+${STAFF}`], 'Fitness or vaccination': [`${KEEP}+${STAFF}+${SECRET}`], 'Record the result': [`${AGREE}+${SECRET}`] },
  'w-hr-exit': { page: [STAFF], 'Start an exit': [`${KEEP}+${STAFF}`], 'Approve or refuse': [AGREE], 'Clearance step': [KEEP, AGREE], 'Finish the exit': [KEEP, AGREE], 'The person stays': [AGREE] },
  'w-hr-access': { page: [STAFF], rest: [AGREE] },
  'w-hr-pay': { page: [PAY], rest: [`${PREPARE}+${STAFF}`], 'Mark as checked': [AGREE], Approve: [AGREE], Refuse: [AGREE] },
  'w-attendance-all': { page: ['m24:attendance_read', HOURS] },

  'w-monthly-run': { page: [PAY], 'Preview payslip': [`${PAY}+${STAFF}`], Payslip: [`${PAY}+${STAFF}`], 'Add an adjustment': [PREPARE], 'Send for approval': [PREPARE], 'Mark as checked': [PASS], 'Approve or refuse': [PASS] },
  'w-payroll-exceptions': { page: ['m24:attendance_read', HOURS], Payslip: [`${PAY}+${STAFF}`], 'Accept or correct': [HOURS] },
  'w-bank-files': { page: [PAY], 'Prepare file': ['m24:payment_instruct'] },
  'w-pay-approvals': { page: [PAY], 'Approve or refuse': [PASS, AGREE, 'm24:contract_approve', 'm24:overtime_authorize'] },
  'w-pay-changes': { page: [PAY], rest: [`${PREPARE}+${STAFF}`], 'Calculate a month': [PREPARE], 'Open a month': [PREPARE], 'Approve or refuse': [PASS], 'Check the part month': [PASS] },
  'w-pay-structures': { page: [PAY], 'Propose a grade': [PREPARE], 'Approve or refuse': [PASS] },
  'w-pay-declare': { page: [PAY], 'New declaration': [PREPARE], 'Record the filing': [PASS] },
  'w-pay-final': { page: [PAY], 'New final settlement': [`${PREPARE}+${STAFF}`], 'Answer a pay question': [PREPARE], Answer: [PREPARE], Check: [PREPARE, PASS], Approve: [PASS] },

  overview: { page: FIGURES },
  'w-hospital-today': { page: FIGURES },
  'w-dir-money': { page: [...GOV, 'm19:read', 'ops:statistics_read'] },
  'w-dir-activity': { page: FIGURES },
  'w-dir-staff': { page: ['m24:on_duty_read', PASS, 'm24:department_head_manage'], 'Print staff summary': ['m24:on_duty_read'], 'Approve or refuse': [PASS, 'm24:department_head_manage'], 'Mark as checked': [PASS], 'Record the filing': [PASS], 'Duty roster': [ROTA] },
  // The person an action is given to may also mark it done, but only those who read the register see the page.
  'w-dir-actions': { page: GOV, 'New action': [ACT], 'Confirm repair': ['m40:incident_verify'] },
  'w-dir-announce': { page: GOV, rest: [ACT] },
  'w-dir-account': { page: GOV, rest: [BUDGET] },

  badge: { page: [STAFF] },
  privacy: { page: PRIVACY, Decide: ['m32:case_review'] },
  'w-adm-privacy': { page: PRIVACY },
  'w-facility-setup': { page: WATCH, 'Change setting': ['m40:policy_manage'] },
  'w-insurance-claims': { page: ['m20:read'] },
  'w-it-incidents': { page: WATCH, rest: REPAIR, Resolve: ['m40:incident_verify'] },
  'w-backups': { page: ['m40:backup_read'], 'Ask for a restore test': ['m40:restore_request'] },
  'w-audit-search': { page: ['m34:search'] },
  'w-adm-access': { page: [STAFF], rest: [AGREE], 'Clinical privilege': [`${KEEP}+${STAFF}`], 'Review an emergency access': ['m33:read'] },
  'w-adm-system': { page: WATCH, rest: REPAIR, 'Print interruption log': WATCH },
};

const withRights = <T extends NonNullable<ScreenWire['actions']>>(map: T | undefined, r: Rights): T | undefined => map && (Object.fromEntries(Object.entries(map).map(([label, w]) => [
  label, w.kind === 'missing' ? w : { ...w, needs: r[label.split('|')[0]] ?? r.rest ?? r.page },
])) as T);
/** Adds the rights to the pages and their buttons. A button without a line of its own reads what its page reads (print, open). */
export const guarded = (screens: ScreenMap): ScreenMap => Object.fromEntries(Object.entries(screens).map(([id, s]) => {
  const r = TABLE[id];
  return [id, r ? { ...s, needs: r.page, ...(s.actions ? { actions: withRights(s.actions, r) } : {}), ...(s.rowActions ? { rowActions: withRights(s.rowActions, r) } : {}) } : s];
}));
