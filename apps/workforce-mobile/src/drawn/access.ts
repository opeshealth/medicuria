/**
 * Which pages and buttons the signed-in person is offered, in one place: the menu, the bottom bar, the home page, the pages and the forms all ask
 * here. It only decides what is shown; every service checks the person's own rights on every call.
 */
import { useCallback, useMemo } from 'react';
import { usePermissions } from '../medicuria/permissions';
import { moduleIsOff, needsOff } from '../medicuria/modulesOff';
import { useSession, type StaffRole } from '../shell/session';
import { staffMenu } from '../shell/routes';
import { buttonsOf, leadTo, type Button } from './buttons';
import { OPEN, WORK, routesFor } from './links';
import { screenOf, type DrawnScreen } from './spec';
import { wireOf } from './wire';
import type { Needs, WireRow } from './wire/types';

/** Any one of `needs` is enough; "a+b" asks for both. Without `needs` everybody is allowed. */
export const mayUse = (needs: Needs | undefined, held: readonly string[]): boolean =>
  !needs?.length || needs.some((n) => n.split('+').every((x) => held.includes(x.trim())));

/** Rights of the staff pages of drawing 20 (register20.tsx), as their services check them. */
const REG20_NEEDS: Record<string, Needs> = {
  'r20-tasks': ['nursing_task:read'], 'r20-rounds': ['encounter.worklist'], 'r20-myresults': ['lab:order', 'lab:critical_ack', 'imaging:read'],
};

export type Who = { desk: string | null; role: StaffRole | null; job?: string | null; held: readonly string[]; /** A reviewer: offered "Switch role". */ switches?: boolean };

/** Pages that only show or make gate records, without a right of their own on the list: nothing is left of them without human resources. */
const GATE_PAGES = new Set(['r20-gate', 'w-gate-code']);
/** The hospital switched off what this page or button works with; said instead of "not your job". */
export const switchedOff = (desk: string, id: string, needs?: Needs): boolean =>
  (GATE_PAGES.has(id) && moduleIsOff('M24')) || needsOff(REG20_NEEDS[id] ?? wireOf(desk, id)?.needs) || needsOff(needs);

/** The person's job may open this page. */
export const pageAllowed = (desk: string, id: string, held: readonly string[]): boolean => !(GATE_PAGES.has(id) && moduleIsOff('M24')) && mayUse(REG20_NEEDS[id] ?? wireOf(desk, id)?.needs, held);

const ROLES: StaffRole[] = ['doctor', 'nurse', 'ward_nurse', 'lab', 'radiologist', 'sonographer', 'pediatrician', 'obstetrician', 'pharmacist', 'cashier', 'security', 'admin'];
let known: Set<string> | null = null;
/** The app's older full pages that have a rule of their own. */
const hasRule = (route: string) => (known ??= new Set(ROLES.flatMap((r) => staffMenu(r)).map((i) => i.href.split('?')[0]))).has(route);

/** Where a button leads, without its query; null when it is no link, or has no address until a record is chosen. */
export function addressOf(b: Button, row: WireRow | null, desk: string): string | null {
  if (b.target.kind === 'page') return `/(staff)/desk/${b.target.screen}`;
  if (b.target.kind !== 'open') return null;
  try { return b.target.wire.href(row, { desk, lang: 'en', userId: '' }).split('?')[0]; } catch { return null; }
}

function targetAllowed(desk: string, b: Button, row: WireRow | null, w: Who, allowed: (href: string) => boolean): boolean {
  const t = b.target;
  if (t.kind === 'page') return pageAllowed(desk, t.screen, w.held);
  if (t.kind === 'form' || t.kind === 'doc') return mayUse(t.wire?.needs, w.held);
  if (t.kind !== 'open') return true;
  if (!mayUse(t.wire.needs, w.held)) return false;
  const to = addressOf(b, row, desk);
  if (!to) return true;
  const page = /^\/\(staff\)\/desk\/([^/]+)$/.exec(to)?.[1];
  if (page && screenOf(desk, page)) return pageAllowed(desk, page, w.held);
  return !hasRule(to) || allowed(to);
}

/** The buttons a person sees: those that work on the phone and that their job may use. */
export function shownButtons(desk: string, screen: string, s: DrawnScreen, of: 'page' | 'record', w: Who, row: WireRow | null = null): Button[] {
  const allowed = routesFor(w.role, w.held);
  // A paper made on several pages leads to the first one this person may open and use.
  const led = (b: Button): Button => { const p = b.places?.find((x) => mayUse(x.needs, w.held) && pageAllowed(desk, x.screen, w.held)); return p ? { ...b, target: leadTo(p) } : b; };
  return buttonsOf(desk, screen, s, of, row).map(led).filter((b) => b.target.kind !== 'missing' && b.target.kind !== 'filter' && targetAllowed(desk, b, row, w, allowed));
}

/** Something can be read or done on this page: a list, figures, a layout of its own, a form, a document, or a working page behind it. */
export function pageUseful(desk: string, id: string, w: Who): boolean {
  const allowed = routesFor(w.role, w.held);
  if (OPEN[id] && allowed(OPEN[id])) return true;
  const s = screenOf(desk, id), wire = wireOf(desk, id);
  if (!s) return false;
  if (wire?.page || wire?.list || wire?.figures || (WORK[id] && allowed(WORK[id]))) return true;
  // The print of the list on the screen prints nothing when there is no list.
  return shownButtons(desk, id, s, 'page', w).some((b) => b.target.kind !== 'doc' || !!b.target.wire);
}
export const pageShown = (desk: string, id: string, w: Who): boolean => pageAllowed(desk, id, w.held) && pageUseful(desk, id, w);

export function useWho(): Who {
  const { desk, role, job, owner } = useSession();
  const held = usePermissions(), switches = !!owner;
  return useMemo(() => ({ desk, role, job, held, switches }), [desk, role, job, held, switches]);
}
/** For the home page and the bar: does this person see that page of the desk? */
export function useMaySee(desk: string | null): (id: string) => boolean {
  const who = useWho();
  return useCallback((id: string) => !!desk && pageShown(desk, id, who), [desk, who]);
}
