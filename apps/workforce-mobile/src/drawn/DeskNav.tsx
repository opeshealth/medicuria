/**
 * The bar at the bottom of the staff phone drawing (.nav): Home and the desk's main pages, always one tap away. Not shown while a form
 * or a document is open, on the choice of workplace, on the kiosk, or over the keyboard.
 */
import React, { useEffect, useState } from 'react';
import { Keyboard, Pressable, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Icon } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { useSession } from '../shell/session';
import { useMaySee } from './access';
import { iconFor } from './icons';
import { IOS } from './look';
import { OPEN } from './links';
import { SPEC, deskFor, screenOf, sid, tr } from './spec';
import { useOpenDrawn } from './useOpenDrawn';
import { menuLabel } from './words';

const HIDDEN = new Set(['/desk/form', '/desk/doc', '/desk/workspace', '/desk/switch-role']);
const pathOf = (route: string) => route.replace('/(staff)', '').split('?')[0];

export function DeskNav() {
  const { language, palette, highContrast } = useA11y();
  const session = useSession();
  const desk = session.kind === 'staff' ? deskFor(session) : null;
  const path = usePathname();
  const router = useRouter();
  const open = useOpenDrawn(desk);
  const maySee = useMaySee(desk);
  const { bottom } = useSafeAreaInsets();
  const [typing, setTyping] = useState(false);
  useEffect(() => {
    const on = Keyboard.addListener('keyboardDidShow', () => setTyping(true)), off = Keyboard.addListener('keyboardDidHide', () => setTyping(false));
    return () => { on.remove(); off.remove(); };
  }, []);
  if (!desk || desk === 'kiosk' || typing || HIDDEN.has(path)) return null;
  const pages = SPEC.desks[desk].bar.filter((n) => maySee(sid(n))).map((n) => {
    const id = sid(n), title = screenOf(desk, id)?.title ?? n, existing = OPEN[id];
    return { id, label: tr(menuLabel(title), language), say: tr(title, language), icon: iconFor(title), on: path === `/desk/${id}` || (!!existing && path === pathOf(existing)) };
  });
  // Only on the desk's own pages: a consultation or a ward patient keeps the whole screen.
  if (path !== '/desk' && !path.startsWith('/desk/') && !pages.some((p) => p.on)) return null;
  const go = (id: string | null) => { router.dismissTo('/(staff)/desk' as never); if (id) open(id); };
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', justifyContent: 'center', backgroundColor: palette.white, borderTopWidth: 1, borderTopColor: highContrast ? palette.ink : palette.silverMist, paddingBottom: bottom }}>
      {[{ id: null, label: language === 'fr' ? 'Accueil' : 'Home', say: language === 'fr' ? 'Accueil' : 'Home', icon: 'home' as const, on: path === '/desk' }, ...pages].map((p) => (
        <Pressable key={p.id ?? 'home'} accessibilityRole="tab" accessibilityState={{ selected: p.on }} aria-selected={p.on} accessibilityLabel={p.say} onPress={() => { if (!p.on) go(p.id); }}
          style={{ flex: 1, maxWidth: 200, minWidth: 0, minHeight: IOS ? 54 : 72, alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 2, paddingVertical: 6 }}>
          <Icon name={p.icon} size={22} color={palette.clinicalNavy} />
          <View style={IOS ? null : { paddingBottom: 2, borderBottomWidth: 3, borderBottomColor: p.on ? palette.clinicalNavy : 'transparent' }}>
            <AppText center weight={p.on ? 'bold' : 'semibold'} numberOfLines={2} maxFontSizeMultiplier={1.3} style={{ fontSize: IOS ? 11 : 12, lineHeight: IOS ? 14 : 15 }} color={p.on ? palette.clinicalNavy : palette.slate}>{p.label}</AppText>
          </View>
        </Pressable>
      ))}
    </View>
  );
}
