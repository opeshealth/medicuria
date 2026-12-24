import React from 'react';
import { Pressable, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Icon } from '../../../src/components';
import type { IconName } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { minTarget, space } from '../../../src/theme';
import { useT } from '../words/shell';
import { useBT } from '../words/blockers';
import { useSession } from '../../../src/shell/session';

/** The four tabs of the patient area. */
const item = (key: string, icon: string, href: string, en: string, fr: string) => ({ key, icon, href, en, fr });
const PATIENT_TABS = [
  item('home', 'home', '/(patient)/home', 'Home', 'Accueil'),
  item('visits', 'calendar', '/(patient)/book', 'Visits', 'Visites'),
  item('records', 'records', '/(patient)/records', 'Records', 'Dossier'),
  item('profile', 'profile', '/(patient)/profile', 'Profile', 'Profil'),
];

const TAB_ICON: Record<string, IconName> = { home: 'home', visits: 'visits', records: 'records', profile: 'profile' };

const TAB_SCREENS = ['/home', '/book', '/records', '/profile'];
/** Screens with no back bar: tab screens and the sign-in entry point. */
const NO_BACK = [...TAB_SCREENS, '/sign-in', '/ticket', '/check-in', '/pay', '/book'];

export function isPatientTabScreen(path: string): boolean {
  return TAB_SCREENS.some((p) => path.endsWith(p));
}

/** Bottom tab bar for the patient area (Home, Visits, Records, Profile). Shown on the tab screens only. */
export function PatientTabBar() {
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const { palette, language, haptic, highContrast } = useA11y();
  const t = useT();
  if (!TAB_SCREENS.some((p) => path.endsWith(p))) return null;
  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={t.tabs}
      style={{ flexDirection: 'row', borderTopWidth: highContrast ? 2 : 1, borderTopColor: palette.silverMist, backgroundColor: palette.white, paddingBottom: insets.bottom }}
    >
      {PATIENT_TABS.map((tab) => {
        const selected = path.endsWith(tab.href.replace('/(patient)', ''));
        const label = language === 'fr' ? tab.fr : tab.en;
        return (
          <Pressable
            key={tab.key}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected }}
            onPress={() => { haptic('tap'); router.navigate(tab.href as never); }}
            style={{ flex: 1, minHeight: 64, minWidth: minTarget, alignItems: 'center', justifyContent: 'center', gap: space(1), paddingVertical: space(2) }}
          >
            <Icon name={TAB_ICON[tab.key] ?? 'home'} size={24} color={highContrast ? '#000' : selected ? palette.techBlue : palette.slate} strokeWidth={selected ? 2.2 : 1.8} />
            <AppText variant="caption" weight={selected ? 'bold' : 'semibold'} color={highContrast ? '#000' : selected ? palette.techBlue : palette.slate} numberOfLines={1} style={selected && highContrast ? { textDecorationLine: 'underline' } : undefined}>
              {label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Back bar for non-tab patient screens; falls back to home (no sign-in needed) when there is no history (deep link, push). */
export function PatientBackBar() {
  const router = useRouter();
  const path = usePathname();
  const insets = useSafeAreaInsets();
  const session = useSession();
  const { palette, haptic } = useA11y();
  const t = useBT();
  if (NO_BACK.some((p) => path.endsWith(p))) return null;
  const goBack = () => {
    haptic('tap');
    if (router.canGoBack()) router.back();
    else router.replace('/(patient)/home' as never);
  };
  return (
    <View style={{ paddingTop: insets.top, paddingHorizontal: space(2), backgroundColor: palette.white, borderBottomWidth: 1, borderBottomColor: palette.silverMist }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.back}
        accessibilityHint={t.backHint}
        onPress={goBack}
        style={{ minHeight: minTarget, minWidth: minTarget, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: space(2) }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1) }}>
          <Icon name="back" size={22} color={palette.techBlue} strokeWidth={2} />
          <AppText weight="semibold" color={palette.techBlue}>{t.back}</AppText>
        </View>
      </Pressable>
    </View>
  );
}
