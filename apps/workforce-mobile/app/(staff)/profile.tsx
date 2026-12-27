/** The person's own page: security, display, language and signing out. */
import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, StyleSheet, useWindowDimensions, View , Image } from 'react-native';
import { useRouter } from 'expo-router';

import { AppText, Screen, Watermark } from '../../src/components';
import { getVersionLabel } from '../../src/release';
import { TextSize, useA11y } from '../../src/a11y/A11yProvider';
import { useModulesOff } from '../../src/medicuria/modulesOff';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { getMe, getStaffProfile, jobName, Me } from '../../src/profile/api';
import { getMyAttendance, type AttendanceToday } from '../../src/doctor/adminApi';
import { setLockMinutes as shellSetLockMinutes, askSignOut } from '../../src/shell';
import { getLockChoices, getLockMinutes, setLockMinutes } from '../../src/profile/prefs';
import { useT } from '../../src/i18n/profile';
import { showTime } from '../../src/drawn/wire/util';
import { initials } from '../../src/timetable/ui';
import { PROFILE_ICONS, StrokeIcon, useConsole } from '../../src/profile/ui';

type Row = { key: string; label: string; value?: string; icon: string; onPress?: () => void; role?: 'button' | 'switch' | 'link'; checked?: boolean; hint?: string };

/** StaffProfile design: Night Navy, initials avatar, grouped rows (Security, Preferences, Profile), outline sign out. */
export default function StaffProfile() {
  const t = useT();
  const c = useConsole();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const a = useA11y();
  // Attendance comes from the gate records of human resources: no line about it while that is switched off.
  const gateOn = !useModulesOff().includes('M24');
  const [me, setMe] = useState<Me | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [lock, setLock] = useState<number>(2);
  const [busy, setBusy] = useState(false);
  const [attendance, setAttendance] = useState<AttendanceToday | null>(null);

  useEffect(() => {
    getMe().then(setMe).catch(() => {});
    getStaffProfile().then((p) => setPhoto(p.photo)).catch(() => {});
    getLockMinutes().then(setLock);
    getMyAttendance().then(setAttendance).catch(() => setAttendance(null));
  }, []);


  function announce(msg: string) { AccessibilityInfo.announceForAccessibility(`${t.saved}: ${msg}`); }

  async function nextLock() {
    const choices = await getLockChoices(), n = choices[(choices.indexOf(lock) + 1) % choices.length];
    setLock(n);
    setLockMinutes(n);
    shellSetLockMinutes(n);
    announce(`${t.lock} ${n} ${t.minutesLong}`);
  }

  async function signOut() {
    setBusy(true);
    try { if (await askSignOut()) router.replace('/'); } finally { setBusy(false); }
  }

  const sizes: TextSize[] = ['standard', 'large', 'xlarge'];
  const onOff = (v: boolean) => (v ? t.on : t.off);

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: t.clockInOut.title,
      rows: !gateOn ? [] : [{
        key: 'clock',
        label: attendance?.checked_in && !attendance?.checked_out_at ? t.clockInOut.out : t.clockInOut.in,
        icon: PROFILE_ICONS.clock,
        value: attendance == null ? '—'
          : attendance.checked_in && !attendance.checked_out_at
            ? (attendance.checked_in_at ? `${t.clockInOut.since} ${showTime(attendance.checked_in_at, a.language === 'fr' ? 'fr' : 'en')}` : t.clockInOut.on)
            : t.clockInOut.off,
      }],
    },
    {
      title: t.security,
      rows: [
        {
          key: '2fa', label: t.twoStepRow, icon: PROFILE_ICONS.shield, role: 'link',
          value: a.language === 'fr' ? 'Géré sur la page de connexion' : 'Managed on the sign-in page',
          onPress: () => router.push('/(staff)/two-factor' as never),
        },
        { key: 'pin', label: a.language === 'fr' ? 'Changer mon PIN' : 'Change my PIN', icon: PROFILE_ICONS.lock, role: 'link', onPress: () => router.push('/(staff)/change-pin' as never) },
      ],
    },
    {
      title: t.preferences,
      rows: [
        { key: 'voice', label: t.alertVoice, icon: PROFILE_ICONS.speakerSmall, value: onOff(a.readAloud), role: 'switch', checked: a.readAloud, onPress: () => a.set({ readAloud: !a.readAloud }) },
        { key: 'vibrate', label: t.vibrate, icon: PROFILE_ICONS.vibrate, value: onOff(a.vibrate), role: 'switch', checked: a.vibrate, onPress: () => a.set({ vibrate: !a.vibrate }) },
        { key: 'lang', label: t.language, icon: PROFILE_ICONS.language, value: a.language === 'fr' ? 'Français' : 'English', hint: t.changeHint, onPress: () => a.set({ language: a.language === 'fr' ? 'en' : 'fr' }) },
        { key: 'mood', label: t.mood, icon: a.mood === 'daylight' ? PROFILE_ICONS.moon : PROFILE_ICONS.sun, value: a.mood === 'daylight' ? t.moodDaylight : t.moodMidnight, hint: t.moodHint, onPress: () => a.set({ mood: a.mood === 'daylight' ? 'midnight' : 'daylight' }) },
        { key: 'size', label: t.textSize, icon: PROFILE_ICONS.text, value: t[a.textSize], hint: t.changeHint, onPress: () => a.set({ textSize: sizes[(sizes.indexOf(a.textSize) + 1) % sizes.length] }) },
        { key: 'hc', label: t.highContrast, icon: PROFILE_ICONS.contrast, value: onOff(a.highContrast), role: 'switch', checked: a.highContrast, onPress: () => a.set({ highContrast: !a.highContrast }) },
        { key: 'lock', label: t.lock, icon: PROFILE_ICONS.clock, value: `${lock} ${t.minutes}`, hint: t.changeHint, onPress: () => { void nextLock(); } },
      ],
    },
    {
      title: t.profile,
      rows: [
        { key: 'cert', label: t.certTitle, icon: PROFILE_ICONS.award, role: 'link', onPress: () => router.push('/(staff)/certifications' as never) },
        { key: 'manual', label: t.manual, icon: PROFILE_ICONS.book, role: 'link', onPress: () => router.push('/(staff)/manual' as never) },
        { key: 'about', label: a.language === 'fr' ? 'À propos de Medicuria' : 'About Medicuria', icon: PROFILE_ICONS.shield, role: 'link', onPress: () => router.push('/(staff)/about' as never) },
        { key: 'edit', label: t.editProfile, icon: PROFILE_ICONS.user, role: 'link', onPress: () => router.push('/(staff)/edit-profile' as never) },
      ],
    },
  ];

  const row = (r: Row, i: number) => {
    const content = (
      <>
        <StrokeIcon d={r.icon} size={20} color={c.body} />
        <AppText color={c.text} style={{ flex: 1 }}>{r.label}</AppText>
        {r.value ? <AppText variant="secondary" color={c.muted}>{r.value}</AppText> : null}
      </>
    );
    const style = [styles.row, { borderTopColor: i ? c.imperial : 'transparent' }];
    if (!r.onPress) {
      return <View key={r.key} accessible accessibilityLabel={`${r.label}: ${r.value ?? ''}`} style={style}>{content}</View>;
    }
    return (
      <Pressable
        key={r.key}
        onPress={r.onPress}
        accessibilityRole={r.role ?? 'button'}
        accessibilityLabel={r.value && r.role !== 'switch' ? `${r.label}: ${r.value}` : r.label}
        accessibilityHint={r.hint}
        accessibilityState={r.role === 'switch' ? { checked: r.checked } : undefined}
        style={({ pressed }) => [...style, pressed ? { backgroundColor: c.imperial } : null]}
      >
        {content}
      </Pressable>
    );
  };

  const section = (g: { title: string; rows: Row[] }) => g.rows.length ? (
    <View key={g.title} style={{ gap: 6 }}>
      <AppText variant="caption" weight="bold" accessibilityRole="header" color={c.muted} style={styles.label}>{g.title}</AppText>
      <View style={[styles.group, { backgroundColor: c.card, borderWidth: c.highContrast ? 1 : 0, borderColor: colors.white }]}>{g.rows.map(row)}</View>
    </View>
  ) : null;

  return (
    <Screen night style={{ paddingHorizontal: space(4), gap: 14 }}>
      <Watermark />
      <View style={styles.head}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: c.highContrast ? colors.white : a.palette.techBlue, overflow: 'hidden' }]}>
          {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors /> : <AppText weight="bold" color={c.highContrast ? colors.ink : a.palette.glacier} style={{ fontSize: typeScale.title * a.textScale }}>{initials(me?.name) || '·'}</AppText>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText accessibilityRole="header" weight="bold" color={c.text} style={{ fontSize: typeScale.title * a.textScale }}>{me?.name ?? t.profile}</AppText>
          {me ? <AppText color={c.muted} style={{ fontSize: typeScale.body * a.textScale }}>{[jobName(a.language), me.email].filter(Boolean).join(' · ')}</AppText> : null}
        </View>
      </View>
      <View style={tablet ? styles.split : { gap: 14 }}>
        <View style={{ flex: tablet ? 1 : undefined, gap: 14 }}>{section(groups[0])}{section(groups[2])}</View>
        <View style={{ flex: tablet ? 1 : undefined, gap: 14 }}>{section(groups[1])}</View>
      </View>
      <View style={{ gap: 14 }}>{section(groups[3])}</View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.signOutDevice}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={signOut}
        style={({ pressed }) => [styles.signOut, { borderColor: c.highContrast ? colors.white : c.imperial, backgroundColor: pressed ? c.imperial : 'transparent', opacity: busy ? 0.6 : 1 }]}
      >
        <AppText weight="semibold" color={c.text}>{t.signOutDevice}</AppText>
      </Pressable>
      <AppText variant="caption" weight="regular" center color={c.muted} accessibilityLabel={`Medicuria, ${getVersionLabel()}`}>Medicuria · {getVersionLabel()}</AppText>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: space(6), paddingBottom: space(1), paddingHorizontal: space(1) },
  avatar: { width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  label: { letterSpacing: 1, textTransform: 'uppercase', marginHorizontal: 4 },
  group: { borderRadius: 18, overflow: 'hidden' },
  row: { minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 14, borderTopWidth: 1 },
  split: { flexDirection: 'row', gap: space(4), alignItems: 'flex-start' },
  signOut: { height: 50, minHeight: minTarget, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
});
