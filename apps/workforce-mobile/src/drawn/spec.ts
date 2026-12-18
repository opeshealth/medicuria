/**
 * Staff phone drawing (D:\Medicuria-drawings\mobile\22-staff-phone-app.html) as data. spec.generated.json is written by
 * tools/extract-phone-drawing.cjs and holds only structure (menus, titles, buttons, form fields, choices, messages,
 * documents) in "English|French" strings. Sample rows and figures from the drawing are never shipped.
 */
import raw from './spec.generated.json';
import type { StaffRole } from '../shell/session';

export type Bi = string; // "English|French"
export type DrawnField = { l: Bi; ty: string; req?: boolean; o?: Bi[] };
export type DrawnForm = { title: Bi; submit: Bi; fields: DrawnField[] };
export type DrawnButton = { label: Bi; form?: DrawnForm; doc?: string; docTitle?: Bi; screen?: string; main?: boolean; danger?: boolean; act?: number };
export type DrawnScreen = { title: Bi; sub: Bi; was?: Bi; steps: Bi[]; tabs: Bi[]; listed: boolean; buttons: DrawnButton[]; rowButtons: DrawnButton[] };
export type DrawnDesk = { name: Bi; bar: string[]; more: [Bi, string[]][]; settings: string[]; every: [Bi, string[]][]; mine: string[]; screens: string[] };
export type DrawnDoc = { id: string; title: Bi; paper: string; desks: string[]; signs?: Bi[]; head?: Bi[] | null };
export type DrawnSpec = { source: string; desks: Record<string, DrawnDesk>; screens: Record<string, DrawnScreen>; docs: Record<string, DrawnDoc> };

export const SPEC = raw as unknown as DrawnSpec;

/** "English|French" → the reader's language. */
export const tr = (s: Bi | null | undefined, lang: 'en' | 'fr') => {
  if (!s) return '';
  const [en, fr] = String(s).split('|');
  return lang === 'fr' && fr ? fr : en;
};

/** Menu entries in the drawing are "=<screen id>". */
export const sid = (n: string) => (n.startsWith('=') ? n.slice(1) : n);

/** The drawing's desk for each staff role of the app (src/shell/session.ts). The drawing has more desks than the app has
 *  roles (reception, stock office, procurement, emergency, theatre, maternity, blood bank, records, insurance, billing,
 *  finance, HR, payroll, director, biomedical, kitchen, programmes): their specs ship here and open once those jobs can sign in. */
export const DESK_FOR_ROLE: Record<StaffRole, string> = {
  doctor: 'doctor', nurse: 'nurse', ward_nurse: 'ward_nurse', lab: 'lab', radiologist: 'radiologist', sonographer: 'sonographer',
  pediatrician: 'pediatrician', obstetrician: 'obstetrician', pharmacist: 'pharmacist', cashier: 'cashier', security: 'security', admin: 'admin',
};

export const deskFor = (role: StaffRole | null) => (role ? SPEC.desks[DESK_FOR_ROLE[role]] ? DESK_FOR_ROLE[role] : null : null);

export const screenOf = (desk: string, id: string): DrawnScreen | null => SPEC.screens[`${desk}:${id}`] ?? null;
