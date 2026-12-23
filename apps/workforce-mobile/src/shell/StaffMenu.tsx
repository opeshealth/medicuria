/**
 * Top bar and side menu of the staff phone drawing (header, .drawer): the menu and Back at the left; messages, with how many are unread,
 * and My profile at the right. The menu slides over from the left: hospital, job and today's shift, a search, then every section of the desk.
 */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Modal, Pressable, ScrollView, TextInput, useWindowDimensions, View } from 'react-native';
import { usePathname, useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppText, Icon } from '../components';
import type { IconName } from '../components/Icon';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { useT } from '../i18n/g1';
import { useDeskMenu } from '../drawn/menu';
import { OPEN } from '../drawn/links';
import { SPEC, deskFor, tr } from '../drawn/spec';
import { fold, showTime } from '../drawn/wire/util';
import { HospitalSeal } from '../hospital/HospitalSeal';
import { useHospitalIdentity } from '../hospital/identity';
import { mx } from '../medicuria/gateway';
import { usePermissions } from '../medicuria/permissions';
import { staffMenu } from './routes';
import { askSignOut, useSession } from './session';
import { setLocked, useCloseOnLock } from './locked';
import { useUnread } from './unread';

function HeaderButton({ icon, label, count, onPress }: { icon: IconName; label: string; count?: number; onPress: () => void }) {
  const { palette, highContrast, haptic } = useA11y();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={() => { haptic('tap'); onPress(); }} style={({ pressed }) => ({ minHeight: minTarget, minWidth: minTarget, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <Icon name={icon} size={22} color={palette.white} />
      {count ? (
        <View style={{ position: 'absolute', top: 5, right: 2, minWidth: 17, borderRadius: 999, paddingHorizontal: 4, backgroundColor: highContrast ? palette.white : palette.danger, alignItems: 'center' }}>
          <AppText weight="bold" maxFontSizeMultiplier={1.2} color={highContrast ? palette.ink : palette.white} style={{ fontSize: 11, lineHeight: 17 }}>{count > 99 ? '99+' : count}</AppText>
        </View>
      ) : null}
    </Pressable>
  );
}

export function HeaderLeft({ canGoBack, onBack }: { canGoBack: boolean; onBack: () => void }) {
  const { language } = useA11y();
  const t = useT();
  const [open, setOpen] = useState(false);
  useCloseOnLock(() => setOpen(false));
  return (
    <View style={{ flexDirection: 'row' }}>
      <HeaderButton icon="menu" label={t.menu} onPress={() => setOpen(true)} />
      {canGoBack ? <HeaderButton icon="back" label={language === 'fr' ? 'Retour' : 'Back'} onPress={onBack} /> : null}
      <Modal visible={open} animationType="fade" transparent onRequestClose={() => setOpen(false)}>{open ? <Drawer close={() => setOpen(false)} /> : null}</Modal>
    </View>
  );
}

export function HeaderRight() {
  const { language } = useA11y();
  const router = useRouter();
  const path = usePathname();
  const unread = useUnread(path);
  const fr = language === 'fr';
  return (
    <View style={{ flexDirection: 'row' }}>
      <HeaderButton icon="bell" count={unread} label={(fr ? 'Alertes' : 'Alerts') + (unread ? (fr ? `, ${unread} non lues` : `, ${unread} unread`) : '')} onPress={() => router.navigate('/(staff)/alerts' as never)} />
      <HeaderButton icon="user" label={fr ? 'Mon profil' : 'My profile'} onPress={() => router.navigate('/(staff)/profile' as never)} />
    </View>
  );
}

/** `shifts` is the published roster; `attendance` in the same answer is the clock, not the plan. */
type Workday = { shifts?: { startsAt: string | null; endsAt: string | null }[] };

function Drawer({ close }: { close: () => void }) {
  const { palette, language, haptic, speak, textScale } = useA11y();
  const fr = language === 'fr', lang = fr ? 'fr' : 'en';
  const { width } = useWindowDimensions();
  const router = useRouter();
  const path = usePathname();
  const t = useT();
  const session = useSession();
  const permissions = usePermissions();
  const hospital = useHospitalIdentity();
  const desk = deskFor(session);
  const [q, setQ] = useState('');
  const [day, setDay] = useState<Workday | null>(null);
  // No answer: the line is left out rather than guessed.
  useEffect(() => { let live = true; mx.get<Workday>('hr', 'hr/me/workday').then((d) => { if (live) setDay(d); }, () => undefined); return () => { live = false; }; }, []);
  const shift = (day?.shifts ?? []).map((s) => [showTime(s.startsAt, lang), showTime(s.endsAt, lang)].filter(Boolean).join(' – ')).filter(Boolean).join(' · ');
  const drawn = useDeskMenu(desk);

  // The app's other working screens the person may open, when the desk's own menu does not already lead there.
  const known = new Set(Object.values(OPEN));
  const others = staffMenu(session.role, permissions).filter((i) => i.key !== 'desk' && i.key !== 'alerts' && !known.has(i.href))
    .map((i) => ({ key: i.key, label: fr ? i.fr : i.en, icon: i.icon, onPress: () => router.navigate(i.href as never), on: path.endsWith(i.href.replace('/(staff)', '')) }));
  const sections = [...drawn, { heading: fr ? 'Autres écrans de travail' : 'Other working screens', rows: others }]
    .map((s) => ({ ...s, rows: s.rows.filter((r) => fold(`${r.label} ${s.heading}`).includes(fold(q.trim()))) })).filter((s) => s.rows.length);

  const leave = async () => {
    close();
    if (!(await askSignOut())) return;
    AccessibilityInfo.announceForAccessibility(t.signedOut);
    speak(t.signedOut);
    router.replace('/' as never);
  };
  const item = (r: { key: string; label: string; icon: IconName; onPress: () => void; on?: boolean }) => (
    <Pressable key={r.key} accessibilityRole="link" accessibilityLabel={r.on ? `${r.label}, ${t.current}` : r.label} accessibilityState={{ selected: !!r.on }} onPress={() => { haptic('tap'); close(); r.onPress(); }}
      style={({ pressed }) => ({ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingLeft: 13, paddingRight: 16, borderLeftWidth: 3, borderLeftColor: r.on ? palette.techBlue : 'transparent', backgroundColor: r.on || pressed ? palette.primaryBg : palette.white })}>
      <Icon name={r.icon} size={19} color={palette.clinicalNavy} />
      <AppText weight={r.on ? 'semibold' : 'regular'} color={palette.nightNavy} style={{ flex: 1, fontSize: 15, lineHeight: 21 }}>{r.label}</AppText>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: 'rgba(5,31,51,0.55)' }}>
      <SafeAreaView accessibilityViewIsModal style={{ width: Math.min(width >= 760 ? 360 : 312, width * 0.88), backgroundColor: palette.clinicalNavy }}>
        <View style={{ backgroundColor: palette.clinicalNavy, padding: 14, paddingBottom: space(3), gap: 2 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 8 }}>
            <HospitalSeal size={56} white />
            <Pressable accessibilityRole="button" accessibilityLabel={t.closeMenu} onPress={close} style={{ minWidth: minTarget, minHeight: minTarget, alignItems: 'center', justifyContent: 'center' }}><Icon name="close" size={20} color={palette.white} /></Pressable>
          </View>
          <AppText accessibilityRole="header" weight="bold" color={palette.white} style={{ fontSize: 18, lineHeight: 26 }}>{desk ? tr(SPEC.desks[desk].name, language) : session.name || t.menuTitle}</AppText>
          {hospital.name ? <AppText color={palette.softSteel} style={{ fontSize: 13, lineHeight: 19 }}>{[hospital.name, hospital.city].filter(Boolean).join(', ')}</AppText> : null}
          {day ? (
            <View style={{ marginTop: 8, paddingTop: 8, borderTopWidth: 1, borderTopColor: palette.imperial }}>
              <AppText color={palette.white} style={{ fontSize: 13, lineHeight: 19 }}>{shift ? `${fr ? 'Mon poste' : 'My shift'} · ${shift}` : fr ? 'Aucun poste prévu aujourd’hui' : 'No shift planned today'}</AppText>
            </View>
          ) : null}
        </View>
        <View style={{ backgroundColor: palette.white, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: palette.silverMist }}>
          <TextInput accessibilityLabel={fr ? 'Chercher dans le menu' : 'Search this menu'} placeholder={fr ? 'Chercher dans le menu' : 'Search this menu'} placeholderTextColor={palette.slate} value={q} onChangeText={setQ} autoCorrect={false}
            style={{ minHeight: minTarget, borderWidth: 1, borderColor: palette.silverMist, borderRadius: 8, paddingHorizontal: 12, fontSize: 16 * textScale, color: palette.nightNavy }} />
        </View>
        <ScrollView keyboardShouldPersistTaps="handled" style={{ flex: 1, backgroundColor: palette.white }}>
          {sections.map((s, n) => (
            <View key={`${n}${s.heading}`}>
              <AppText accessibilityRole="header" weight="bold" color={palette.slate} style={{ fontSize: 11, lineHeight: 16, letterSpacing: 0.9, textTransform: 'uppercase', paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 }}>{s.heading}</AppText>
              {s.rows.map(item)}
            </View>
          ))}
          {!sections.length ? <AppText color={palette.slate} style={{ padding: 16 }}>{fr ? 'Rien à ce nom dans le menu.' : 'Nothing by that name in the menu.'}</AppText> : null}
          <View style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, marginTop: 12, paddingVertical: 6 }}>
            {item({ key: 'profile', label: fr ? 'Mon profil et réglages' : 'My profile and settings', icon: 'user', onPress: () => router.navigate('/(staff)/profile' as never) })}
            {item({ key: 'lock', label: t.lockNow, icon: 'lock', onPress: () => { setLocked(true); router.push('/lock' as never); } })}
            {item({ key: 'out', label: t.signOut, icon: 'x', onPress: () => { void leave(); } })}
          </View>
        </ScrollView>
      </SafeAreaView>
      <Pressable accessibilityLabel={t.closeMenu} accessibilityRole="button" onPress={close} style={{ flex: 1 }} />
    </View>
  );
}
