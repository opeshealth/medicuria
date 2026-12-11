import React, { useState } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Button, Icon } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { useT } from '../i18n/g1';
import { roleItems, staffMenu } from './routes';
import { usePermissions } from '../medicuria/permissions';
import { signOut, useSession } from './session';
import { setLocked } from './IdleLock';

/**
 * Header actions on every staff screen: a hamburger that opens the role menu,
 * then Shift and notifications beside it (both one tap away from any console).
 */

export function StaffMenuButton() {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const path = usePathname();
  const { role, name } = useSession();
  const { palette, language, haptic, speak, highContrast, mood } = useA11y();
  const { width } = useWindowDimensions();
  const t = useT();
  const permissions = usePermissions();
  const items = staffMenu(role, permissions);
  // Role group = the role items the person may open; everything after them is the general group.
  const roleCount = roleItems(role, permissions).length;

  // White on the midnight-blue header, blue on the daylight-white header.
  const shiftLabel = language === 'fr' ? 'Garde' : 'Shift';
  const alertsLabel = language === 'fr' ? 'Alertes' : 'Alerts';
  const ink = highContrast ? palette.ink : mood === 'daylight' ? palette.techBlue : palette.glacier;

  const go = (href: string) => { setOpen(false); haptic('tap'); router.navigate(href as never); };
  const tap = (href: string) => { haptic('tap'); router.navigate(href as never); };

  async function doSignOut() {
    setOpen(false);
    await signOut();
    AccessibilityInfo.announceForAccessibility(t.signedOut);
    speak(t.signedOut);
    router.replace('/' as never);
  }

  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={shiftLabel}
          onPress={() => tap('/(staff)/shifts')}
          hitSlop={6}
          style={{ minHeight: minTarget, paddingHorizontal: 6, flexDirection: 'row', alignItems: 'center', gap: 4 }}
        >
          <Icon name="calendar" size={18} color={ink} />
          <AppText variant="caption" weight="semibold" color={ink}>{shiftLabel}</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={alertsLabel}
          onPress={() => tap('/(staff)/alerts')}
          hitSlop={6}
          style={{ minHeight: minTarget, minWidth: 40, justifyContent: 'center', alignItems: 'center' }}
        >
          <Icon name="bell" size={22} color={ink} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t.menu}
          onPress={() => setOpen(true)}
          hitSlop={6}
          style={{ minHeight: minTarget, minWidth: 40, justifyContent: 'center', alignItems: 'center' }}
        >
          <Icon name="menu" size={24} color={ink} strokeWidth={2} />
        </Pressable>
      </View>
      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>
        <View style={{ flex: 1, backgroundColor: palette.scrim, alignItems: width >= 768 ? 'flex-end' : 'stretch' }}>
          <SafeAreaView style={{ flex: 1, width: width >= 768 ? 380 : '100%', backgroundColor: palette.white }}>
            <ScrollView contentContainerStyle={{ padding: space(4), gap: space(2) }}>
              <AppText variant="title">{t.menuTitle}</AppText>
              {/* Profile and About moved out of the menu list (owner, 11 Dec 2026): the name opens Profile, which links About. */}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={language === 'fr' ? 'Profil' : 'Profile'}
                onPress={() => go('/(staff)/profile')}
                style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), borderRadius: 12, backgroundColor: palette.primaryBg }}
              >
                <Icon name="profile" size={20} color={palette.techBlue} />
                <View style={{ flex: 1 }}>
                  <AppText weight="bold">{name || (language === 'fr' ? 'Profil' : 'Profile')}</AppText>
                  {name ? <AppText variant="secondary">{language === 'fr' ? 'Profil' : 'Profile'}</AppText> : null}
                </View>
                <Icon name="chevronRight" size={18} color={palette.slate} />
              </Pressable>
              {[{ title: t.menuRole, list: items.slice(0, roleCount) }, { title: t.menuGeneral, list: items.slice(roleCount) }].map((group) => group.list.length ? (
                <View key={group.title} style={{ gap: space(1.5) }}>
                  <AppText variant="caption" weight="bold" style={{ letterSpacing: 1, textTransform: 'uppercase', marginTop: space(1) }}>{group.title}</AppText>
                  {group.list.map((it) => {
                    const current = path.endsWith(it.href.replace('/(staff)', ''));
                    const label = language === 'fr' ? it.fr : it.en;
                    return (
                      <Pressable
                        key={it.key}
                        accessibilityRole="link"
                        accessibilityLabel={current ? `${label}, ${t.current}` : label}
                        accessibilityState={{ selected: current }}
                        onPress={() => go(it.href)}
                        style={{
                          minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: space(3), borderRadius: 12,
                          borderWidth: current ? 2 : 0, borderColor: palette.techBlue,
                          backgroundColor: current ? palette.primaryBg : 'transparent',
                        }}
                      >
                        <Icon name={it.icon} size={20} color={current ? palette.techBlue : palette.slate} />
                        <AppText weight={current ? 'bold' : 'medium'}>{label}</AppText>
                      </Pressable>
                    );
                  })}
                </View>
              ) : null)}
              <Button label={t.lockNow} variant="secondary" onPress={() => { setOpen(false); setLocked(true); router.push('/lock' as never); }} />
              <Button label={t.signOut} variant="danger" onPress={doSignOut} />
              <Button label={t.closeMenu} variant="secondary" onPress={() => setOpen(false)} />
            </ScrollView>
          </SafeAreaView>
        </View>
      </Modal>
    </>
  );
}
