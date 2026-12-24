/** Opens a menu entry: a drawn page, an older page of the app, or an action such as the lock. */
import { useRouter } from 'expo-router';
import { AccessibilityInfo } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { askSignOut } from '../shell/session';
import { setLocked } from '../shell/locked';
import { ACTIONS, OPEN, useAllowedRoutes } from './links';

/** Opens a drawn menu entry: an existing app screen, an action (lock, PIN, sign out) or the drawn page. */
export function useOpenDrawn(desk: string | null) {
  const router = useRouter();
  const allowed = useAllowedRoutes();
  const { language } = useA11y();
  return (id: string) => {
    if (ACTIONS.has(id)) {
      if (id === 'w-lock-now') { setLocked(true); router.push('/lock' as never); return; }
      if (id === 'w-change-pin') { router.push('/(staff)/change-pin' as never); return; }
      void askSignOut().then((out) => {
        if (!out) return;
        AccessibilityInfo.announceForAccessibility(language === 'fr' ? 'Déconnecté' : 'Signed out');
        router.replace('/' as never);
      });
      return;
    }
    const existing = OPEN[id];
    if (existing && allowed(existing)) { router.push(existing as never); return; }
    if (!desk) return;
    router.push({ pathname: '/(staff)/desk/[screen]', params: { screen: id } } as never);
  };
}
