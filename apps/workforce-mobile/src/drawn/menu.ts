/** The sections of a desk's menu (NAV in the drawing): used by the side menu, and by the home page on tablets and iPad. */
import { useA11y } from '../a11y/A11yProvider';
import { useSession } from '../shell/session';
import type { IconName } from '../components/Icon';
import { iconFor } from './icons';
import { REG20_ADMIN, REG20_STAFF, reg20Icon, reg20Title } from './register20';
import { SPEC, screenOf, sid, tr } from './spec';
import { useOpenDrawn } from './useOpenDrawn';
import { useRouter } from 'expo-router';

export type MenuSection = { heading: string; rows: { key: string; label: string; icon: IconName; onPress: () => void }[] };

export function useDeskMenu(desk: string | null): MenuSection[] {
  const { language } = useA11y();
  const fr = language === 'fr';
  const { role } = useSession();
  const router = useRouter();
  const open = useOpenDrawn(desk);
  if (!desk) return [];
  const d = SPEC.desks[desk];
  const inBar = new Set(d.bar.map(sid));
  const title = (n: string) => screenOf(desk, sid(n))?.title ?? n;
  const rows = (list: string[]) => list.filter((n) => !inBar.has(sid(n)) && (screenOf(desk, sid(n)) || sid(n).startsWith('w-')))
    .map((n) => ({ key: n, label: tr(title(n), language), icon: iconFor(title(n)), onPress: () => open(sid(n)) }));
  return [
    ...d.more.map(([h, list]) => ({ heading: tr(h, language), rows: rows(list) })),
    { heading: fr ? 'Réglages du poste' : 'Workspace settings', rows: rows(d.settings) },
    ...d.every.map(([h, list]) => ({ heading: tr(h, language), rows: rows(list) })),
    { heading: fr ? 'Moi' : 'Me', rows: [...rows(d.mine), { key: 'change-desk', label: fr ? 'Changer de fonction ou de poste' : 'Change job or shift', icon: 'swap' as const, onPress: () => router.push('/(staff)/desk/workspace?change=1' as never) }] },
    // Drawing 20 (staff phone pages of the patient portal drawing): the staff member's own pages; admin pages on the admin desk.
    { heading: fr ? 'Mon travail' : 'My work', rows: [...REG20_STAFF, ...(role === 'admin' ? REG20_ADMIN : [])].map((n) => ({ key: n, label: reg20Title(n, fr ? 'fr' : 'en'), icon: reg20Icon(n), onPress: () => open(n) })) },
  ].filter((s) => s.rows.length);
}
