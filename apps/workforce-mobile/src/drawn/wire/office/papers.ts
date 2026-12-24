/**
 * The office desks' own versions of pages every desk has: "Print documents", "Reports", the staff directory and "My leave".
 * Each paper is the one its working page already makes; a paper about one person or one month opens the page where it is chosen.
 */
import type { ScreenMap, ScreenWire, Wire, WireRow } from '../types';
import { SPEC, type Bi } from '../../spec';
import { SCREENS as SHARED } from '../shared';
import { myStaff, page, SELF } from '../shared/common';
import { ADMIN_SCREENS } from './admin';
import { raw, t } from './base';
import { DIRECTOR_SCREENS } from './director';
import { HR_SCREENS } from './hr';
import { guarded } from './needs';
import { PAYROLL_SCREENS } from './payroll';

/** The working pages with their rights (needs.ts): a paper asks for the same right here as on its own page. */
const PAGES = guarded({ ...HR_SCREENS, ...PAYROLL_SCREENS, ...ADMIN_SCREENS, ...DIRECTOR_SCREENS });
const the = (id: string, label: string): Wire => {
  const w = PAGES[id]?.actions?.[label];
  if (!w) throw new Error(`No button "${label}" on ${id}.`);
  return w;
};
const report = the('overview', 'Print today’s summary');
type Buttons = NonNullable<ScreenWire['rowActions']>;
/** This desk's version of a shared page: the shared buttons this desk's drawing has (and the extra steps), then the desk's own. */
const at = (desk: string, id: string, actions: Buttons, rowActions: Buttons = {}): ScreenMap => {
  const drawn = SPEC.screens[`${desk}:${id}`], base = SHARED[id];
  const keep = (m: Buttons | undefined, of: { label: string }[]): Buttons => Object.fromEntries(Object.entries(m ?? {}).filter(([k]) => k.includes('|') || of.some((b) => b.label.split('|')[0] === k))
    .map(([k, w]) => [k, w.kind === 'missing' ? w : { ...w, needs: w.needs ?? base.needs ?? SELF }]));
  return { [`${desk}:${id}`]: { ...base, actions: { ...keep(base.actions, drawn.buttons), ...actions }, rowActions: { ...keep(base.rowActions, drawn.rowButtons), ...rowActions } } };
};
/** A paper made on another page opens that page, for those who may read it. */
const on = (id: string, needs = (PAGES[id] ?? PAGES[`hr:${id}`] ?? SHARED[id]).needs): Wire => ({ ...page(id), needs });
const staff = PAGES['hr:w-staff-records'].rowActions!;
const myLeave = SHARED['w-my-leave'];

const approvedLeave: Wire & { when: (row: WireRow) => boolean } = {
  needs: myLeave.needs, kind: 'doc', when: (row) => raw(row).status === 'APPROVED',
  async load(ctx, row) {
    const me = await myStaff(ctx.lang), facts = (row?.facts ?? []) as [Bi, string][];
    return { facts: [['Name|Nom', [me.givenName, me.familyName].filter(Boolean).join(' ')], ['Staff number|Matricule', t(me.staffNumber)], ['Leave|Congé', row?.title], ...facts, ['Decision|Décision', row?.status?.label]] };
  },
};

/** The right a joined button asks for; a button that is not possible has none. */
const needOf = (w: Wire) => (w.kind === 'missing' ? undefined : w.needs);
export const PAPER_SCREENS: ScreenMap = {
  ...at('hr', 'w-print-documents', {
    'Employment certificate · A4': on('w-staff-records'), 'Leave approval · A5': on('w-leave-requests'), 'Duty roster · A4': on('w-rosters'),
    'Staff register · A4': the('hr:w-staff-records', 'Print staff register'), 'Leave register · A4': the('w-hr-leave', 'Print leave register'), 'Licence register · A4': the('hr:w-staff-records', 'Print licence register'),
  }),
  ...at('payroll', 'w-print-documents', {
    'Payslip · A5': on('w-staff-records', needOf(PAGES['payroll:w-staff-records'].rowActions!.Payslip)), 'Salary transfer list · A4': on('w-bank-files'),
    'Payroll journal · A4': the('w-pay-declare', 'Print payroll journal'), 'CNPS declaration · A4': the('w-pay-declare', 'Print CNPS declaration'), 'Salary grid · A4': the('w-pay-structures', 'Print salary grid'),
  }),
  ...at('admin', 'w-print-documents', { 'Management report · A4': report, 'Service interruption log · A4': the('w-adm-system', 'Print interruption log') }),
  ...at('director', 'w-print-documents', {
    'Incident report · A4': on('w-incidents'),
    'Management report · A4': report, 'Daily report · A4': the('w-dir-activity', 'Print daily report'),
    'Finance summary · A4': the('w-dir-money', 'Print finance summary'), 'Staff summary · A4': the('w-dir-staff', 'Print staff summary'),
  }),
  ...at('admin', 'w-reports', {}, { 'Management report': report }),
  ...at('director', 'w-reports', {}, { 'Management report': report, 'Daily cash report': { kind: 'missing', why: 'The cashier and finance make this report on their own page. Ask them for it.|La caisse et la finance font ce rapport sur leur propre page. Demandez-le-leur.' } }),
  // The directory sends the staff record's own number, so its buttons are those of "Staff records". It does not say who has left: the service refuses then.
  ...at('hr', 'w-staff-directory', { 'New staff member': the('hr:w-staff-records', 'New staff member') }, {
    'Employment certificate': staff['Employment certificate'], 'Print work certificate': staff['Print work certificate'], 'Update contact details': { ...staff['Update contact details'], when: undefined },
    'Record a certificate': { ...staff['Record a certificate'], when: undefined }, 'End employment': { ...staff['End employment'], when: undefined },
  }),
  ...at('admin', 'w-staff-directory', {}, { 'Print work certificate': staff['Print work certificate'] }),
  ...at('payroll', 'w-staff-directory', {}, { 'Print work certificate': staff['Print work certificate'] }),
  ...at('director', 'w-staff-directory', {}, { 'Print work certificate': staff['Print work certificate'] }),
  ...at('hr', 'w-my-leave', {}, { 'Leave approval': approvedLeave }),
};
