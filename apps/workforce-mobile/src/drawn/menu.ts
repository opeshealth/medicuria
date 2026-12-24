/**
 * The side menu of a desk. Opened, it shows at most twelve entries: Home, the desk's main pages, the person's own work, "More", and at the foot the
 * settings and the sign-out. Everything else of the drawing's menu (NAV) stands under "More", grouped under its own headings, with a search.
 * A page the job may not use, or with nothing to do on the phone, is left out; a page reached in two ways is listed once.
 */
import { useMemo } from 'react';
import { useRouter } from 'expo-router';
import { useA11y } from '../a11y/A11yProvider';
import type { IconName } from '../components/Icon';
import { desksOf, jobOf } from '../medicuria/jobs';
import { roleItems, staffMenu } from '../shell/routes';
import { pageAllowed, pageShown, useWho, type Who } from './access';
import { iconFor } from './icons';
import { OPEN, WORK, routesFor } from './links';
import { REG20, REG20_ADMIN, REG20_STAFF, reg20Icon } from './register20';
import { SPEC, screenOf, sid, tr, type Bi } from './spec';
import { useOpenDrawn } from './useOpenDrawn';
import { wireOf } from './wire';
import { menuLabel } from './words';

export const MENU_MAX = 12;
/** `page`: a drawn page or action, opened by useOpenDrawn. `href`: a route of the app. `say`: the full name, when the label is shortened. */
export type Entry = { key: string; label: Bi; say: Bi; icon: IconName; page?: string; href?: string };
export type SideMenu = { home: Entry; main: Entry[]; mine: Entry[]; more: { heading: Bi; entries: Entry[] }[]; foot: Entry[] };

/** Beside the three pages of the bar: the pages each desk opens most. One the job may not use gives its place to the next page of the desk. */
const PICKS: Record<string, string[]> = {
  reception: ['w-today-s-queue', 'w-patients'], nurse: ['search', 'w-room-balance'], doctor: ['w-appointments', 'w-inpatients'],
  lab: ['w-worklist', 'w-critical-results'], pharmacist: ['w-patient-medications', 'w-stock-expiry'], stock: ['w-receiving-queue', 'w-stock-counts'],
  cashier: ['w-cash-queue', 'w-refunds'], admin: ['w-it-incidents', 'w-audit-search'], ward_nurse: ['w-doctor-s-orders', 'w-vitals-due'],
  radiologist: ['w-critical-findings', 'w-scanning'], sonographer: ['w-schedule', 'w-so-report'], pediatrician: ['w-ped-growth', 'w-ped-sick'],
  obstetrician: ['w-labour-ward', 'w-results-inbox'], security: ['w-sec-gate', 'w-sec-rounds'], buyer: ['w-receiving-queue', 'suppliers'],
  emergency: ['w-triage-queue', 'w-er-patients'], theatre: ['w-th-booking', 'w-anaesthesia-records'], maternity: ['w-mat-admissions', 'w-mat-newborns'],
  bloodbank: ['w-bb-requests', 'w-bb-units'], records: ['w-rec-documents', 'w-rec-release'], insurance: ['w-ins-auth', 'w-ins-money'],
  billing: ['w-invoices', 'w-charges'], finance: ['w-approvals', 'w-expenses'], hr: ['w-hr-inbox', 'w-hr-contracts'],
  payroll: ['w-pay-approvals', 'w-pay-changes'], director: ['w-dir-activity', 'w-dir-money'], biomedical: ['w-bio-plan', 'w-bio-safety'],
  kitchen: ['w-kit-production', 'w-tasks'], programmes: ['w-prg-surveillance', 'w-prg-malaria'],
};
/** Pages every desk has: never among the main pages unless picked above. */
const GENERAL = new Set(['w-attendance', 'w-print-documents', 'w-report-a-fault', 'w-reports', 'w-help', 'w-stock-requests', 'w-my-workday', 'w-tasks', 'w-handover',
  'w-incidents', 'w-team-roster', 'w-messages', 'px-consent', 'px-slips', 'w-gate-code', 'w-colours']);
/** The same among the app's older pages (routes.ts, COMMON). */
const EVERYBODY = new Set(['shifts', 'my-leave', 'emergency', 'emergency-access', 'casualties', 'directory', 'attendance', 'offline']);
/** Actions of the drawing that are always offered; the sign-out stands at the foot of the menu. */
const ALWAYS: Record<string, Bi> = { 'w-change-pin': 'Change PIN|Changer le code', 'w-lock-now': 'Lock now|Verrouiller' };
const PROFILE = '/(staff)/profile', ALERTS = '/(staff)/alerts';

/** The menu of one person: the pages of their desk that their rights open. */
export function sideMenu(who: Who): SideMenu {
  const { desk, role, job, held, switches } = who;
  const allowed = routesFor(role, held);
  const d = desk ? SPEC.desks[desk] : null;
  const homeRoute = d ? '/(staff)/desk' : jobOf(job)?.home ?? '/(staff)/desk';
  const link = (key: string, label: Bi, icon: IconName, href: string): Entry => ({ key, label: menuLabel(label), say: label, icon, href });
  const page = (id: string): Entry => {
    const say = ALWAYS[id] ?? (desk ? screenOf(desk, id)?.title : null) ?? id;
    // The laboratory's own settings are not the person's, which stand under "Settings" at the foot of the menu.
    return { key: id, label: id === 'w-settings' ? 'Desk settings|Réglages du poste' : menuLabel(say), say, icon: ALWAYS[id] ? 'lock' : iconFor(say), page: id };
  };
  const seen = (id: string) => (ALWAYS[id] ? true : id !== 'w-sign-out' && !!desk && !!screenOf(desk, id) && pageShown(desk, id, who) && !(OPEN[id] === PROFILE && allowed(PROFILE)));

  // Every page of the drawing's menu this person sees, once, in the drawing's order.
  const drawn: { heading: Bi; ids: string[] }[] = [];
  const listed = new Set<string>();
  const add = (heading: Bi, names: string[]) => {
    const ids = [...new Set(names.map(sid))].filter((id) => !listed.has(id) && seen(id));
    ids.forEach((id) => listed.add(id));
    if (ids.length) drawn.push({ heading, ids });
  };
  if (d) {
    add(d.name, d.bar);
    d.more.forEach(([h, names]) => add(h, names));
    add('Workspace settings|Réglages du poste', d.settings);
    d.every.forEach(([h, names]) => add(h, names));
    add('Me|Moi', d.mine);
  }

  // The app's other working pages, unless a page above opens them or carries "Open the working screen" for them.
  const covered = new Set([ALERTS, PROFILE, homeRoute]);
  for (const id of listed) for (const to of [OPEN[id], desk && !wireOf(desk, id)?.page ? WORK[id] : undefined]) if (to && allowed(to)) covered.add(to);
  const others = desk === 'kiosk' ? [] : staffMenu(role, held).filter((i) => i.key !== 'desk' && !covered.has(i.href));
  const other = new Map(others.map((i) => [i.key, link(i.key, `${i.en}|${i.fr}`, i.icon, i.href)]));
  // The pages of drawing 20 read the same services as the working page they name (`route`): listed only when that page is not.
  const reachable = new Set([...covered, ...others.map((i) => i.href), ...[...listed].map((id) => `/(staff)/desk/${id}`)]);
  const own = !d || desk === 'kiosk' ? [] : [...REG20_STAFF, ...(role === 'admin' ? REG20_ADMIN : [])].filter((id) => pageAllowed(desk!, id, held) && !(REG20[id].route && reachable.has(REG20[id].route)));

  const mine: Entry[] = [];
  const take = (id: string, key: string) => { if (listed.has(id)) mine.push(page(id)); else if (other.has(key)) mine.push(other.get(key)!); };
  if (desk !== 'kiosk') { take('w-my-shifts', 'shifts'); take('w-my-leave', 'my-leave'); mine.push(link('alerts', 'Alerts|Alertes', 'bell', ALERTS)); }
  const foot = [
    ...(switches ? [link('switch-role', 'Switch role|Changer de rôle', 'users', '/(staff)/desk/switch-role')] : []),
    ...(desksOf(job).length > 1 ? [link('change-desk', 'Change desk|Changer de poste', 'swap', '/(staff)/desk/workspace')] : []),
    link('settings', 'Settings|Réglages', 'settings', PROFILE),
    { ...page('w-sign-out'), label: 'Sign out|Se déconnecter', say: 'Sign out|Se déconnecter', icon: 'logout' as const },
  ];
  const home = link('home', 'Home|Accueil', 'home', homeRoute);

  const room = MENU_MAX - 2 - mine.length - foot.length;
  // Jobs without a drawn desk (transport, mortuary, privacy, statistics) work on the support pages: those come before the pages of other desks.
  const support = new Set<string | undefined>(d ? [] : roleItems('admin').map((i) => i.href));
  const inMine = new Set(mine.map((e) => e.key));
  const candidates: Entry[] = d
    ? [...d.bar.map(sid), ...(PICKS[desk!] ?? []), ...d.more.flatMap(([, names]) => names.map(sid)).filter((id) => !GENERAL.has(id))].filter((id, i, a) => listed.has(id) && a.indexOf(id) === i).map(page)
    : [...other.values()].filter((e) => !EVERYBODY.has(e.key)).sort((x, y) => Number(!support.has(x.href)) - Number(!support.has(y.href)));
  const main = candidates.filter((e) => !inMine.has(e.key)).slice(0, room);

  const shown = new Set([...mine, ...main].map((e) => e.key));
  const more = [
    ...drawn.map((s) => ({ heading: s.heading, entries: s.ids.map(page) })),
    { heading: 'Other working screens|Autres écrans de travail', entries: [...other.values()] },
    { heading: 'My work|Mon travail', entries: own.map((id): Entry => ({ key: id, label: menuLabel(REG20[id].title), say: REG20[id].title, icon: reg20Icon(id), page: id })) },
    ...(d ? [] : [{ heading: 'Me|Moi', entries: Object.keys(ALWAYS).map(page) }]),
  ].map((s) => ({ ...s, entries: s.entries.filter((e) => !shown.has(e.key)) })).filter((s) => s.entries.length);
  return { home, main, mine, more, foot };
}

export type MenuRow = { key: string; label: string; say: string; icon: IconName; onPress: () => void; /** Its address, to mark the page the person is on. */ path: string };
export type MenuSection = { heading: string; rows: MenuRow[] };

/** The side menu in the person's language, ready to press. */
export function useSideMenu() {
  const who = useWho();
  const { language } = useA11y();
  const router = useRouter();
  const open = useOpenDrawn(who.desk);
  const menu = useMemo(() => sideMenu(who), [who]);
  const allowed = routesFor(who.role, who.held);
  const row = (e: Entry): MenuRow => {
    const to = e.href ?? (OPEN[e.page!] && allowed(OPEN[e.page!]) ? OPEN[e.page!] : `/(staff)/desk/${e.page}`);
    return {
      key: e.key, label: tr(e.label, language), say: tr(e.say, language), icon: e.icon, path: to.replace('/(staff)', '').split('?')[0],
      onPress: () => { if (e.key === 'home') router.dismissTo(e.href as never); else if (e.href) router.navigate(e.href as never); else open(e.page!); },
    };
  };
  return {
    home: row(menu.home), main: menu.main.map(row), mine: menu.mine.map(row), foot: menu.foot.map(row),
    more: menu.more.map((s): MenuSection => ({ heading: tr(s.heading, language), rows: s.entries.map(row) })),
  };
}

/** The home page on a tablet or iPad: the desk's main pages and the person's own work. The rest is under "More" in the side menu. */
export function useDeskMenu(desk: string | null): MenuSection[] {
  const { language } = useA11y();
  const m = useSideMenu();
  if (!desk) return [];
  return [
    { heading: tr(SPEC.desks[desk].name, language), rows: m.main },
    { heading: language === 'fr' ? 'Mon travail' : 'My work', rows: m.mine },
  ].filter((s) => s.rows.length);
}
