/** Office desks: administration, human resources, payroll and the director. Each part has its own file in ./office. */
import type { HomeMap, ScreenMap } from './types';
import { AttendanceAll } from '../pages/office/Attendance';
import { ADMIN_HOME, ADMIN_SCREENS } from './office/admin';
import { printAll, printPerson } from './office/attendance';
import { DIRECTOR_HOME, DIRECTOR_SCREENS } from './office/director';
import { guarded } from './office/needs';
import { HR_HOME, HR_SCREENS } from './office/hr';
import { PAPER_SCREENS } from './office/papers';
import { PAYROLL_HOME, PAYROLL_SCREENS } from './office/payroll';

/** The rights of every page and button are added from one table (office/needs.ts). */
export const SCREENS: ScreenMap = { ...PAPER_SCREENS, ...guarded({
  ...HR_SCREENS, ...PAYROLL_SCREENS, ...ADMIN_SCREENS, ...DIRECTOR_SCREENS,
  // The drawn filter buttons hold example people, so this page never shows them: it has its own layout.
  'w-attendance-all': { page: AttendanceAll, actions: { 'Preview and print report': { kind: 'doc', load: printAll } }, rowActions: { 'Month attendance|Présence du mois': { kind: 'doc', load: printAll }, 'Print this person|Imprimer cette personne': { kind: 'doc', load: printPerson } } },
}) };
export const HOME: HomeMap = { ...HR_HOME, ...PAYROLL_HOME, ...ADMIN_HOME, ...DIRECTOR_HOME };
