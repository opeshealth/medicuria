import React, { useEffect, useState } from 'react';
import { AccessibilityInfo, Linking, Pressable, StyleSheet, useWindowDimensions, View , Image } from 'react-native';
import { useRouter } from 'expo-router';

import { AppText, Screen, Watermark } from '../../src/components';
import { getVersionLabel } from '../../src/release';
import { TextSize, useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { API_URL } from '../../src/api/client';
import { getMe, getSecurity, getStaffProfile, Me, Security } from '../../src/g9/api';
import { checkInWork, checkOutWork, getMyAttendance, type AttendanceToday } from '../../src/g8/adminApi';
import { setLockMinutes as shellSetLockMinutes, signOut as shellSignOut } from '../../src/shell';
import { getLockMinutes, LOCK_CHOICES, setLockMinutes } from '../../src/g9/prefs';
import { getLockPin } from '../../src/security/pin';
import { useT } from '../../src/i18n/g9';
import { initials } from '../../src/timetable/ui';
import { G9_ICONS, StrokeIcon, useConsole } from '../../src/g9/ui';

const HELP_URL = API_URL.replace(/\/api\/v1$/, '') + '/manual'; // routes/web.php: staff user manual (no /help route)

type Row = { key: string; label: string; value?: string; icon: string; onPress?: () => void; role?: 'button' | 'switch' | 'link'; checked?: boolean; hint?: string };

/** StaffProfile design: Night Navy, initials avatar, grouped rows (Security, Preferences, Help), outline sign out. */
export default function StaffProfile() {
  const t = useT();
  const c = useConsole();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const a = useA11y();
  const [me, setMe] = useState<Me | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [sec, setSec] = useState<Security | null>(null);
  const [lock, setLock] = useState<number>(2);
  const [hasPin, setHasPin] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [attendance, setAttendance] = useState<AttendanceToday | null>(null);

  useEffect(() => {
    getMe().then(setMe).catch(() => {});
    getStaffProfile().then((p) => setPhoto(p.photo)).catch(() => {});
    getSecurity().then(setSec).catch(() => {});
    getLockMinutes().then(setLock);
    getLockPin().then((p) => setHasPin(!!p)).catch(() => setHasPin(null));
    getMyAttendance().then(setAttendance).catch(() => setAttendance(null));
  }, []);

  async function toggleClock() {
    try {
      const next = attendance?.checked_in ? await checkOutWork() : await checkInWork();
      setAttendance(next);
      announce(next.checked_in && !next.checked_out_at ? t.clockInOut.on : t.clockInOut.off);
    } catch { /* offline clock: retried next tap */ }
  }

  function announce(msg: string) { AccessibilityInfo.announceForAccessibility(`${t.saved}: ${msg}`); }

  function nextLock() {
    const n = LOCK_CHOICES[(LOCK_CHOICES.indexOf(lock) + 1) % LOCK_CHOICES.length];
    setLock(n);
    setLockMinutes(n);
    shellSetLockMinutes(n);
    announce(`${t.lock} ${n} ${t.minutesLong}`);
  }

  async function signOut() {
    setBusy(true);
    await shellSignOut();
    setBusy(false);
    router.replace('/');
  }

  const tf = sec?.two_factor;
  const sizes: TextSize[] = ['standard', 'large', 'xlarge'];
  const onOff = (v: boolean) => (v ? t.on : t.off);

  const groups: { title: string; rows: Row[] }[] = [
    {
      title: t.clockInOut.title,
      rows: [{
        key: 'clock',
        label: attendance?.checked_in && !attendance?.checked_out_at ? t.clockInOut.out : t.clockInOut.in,
        icon: G9_ICONS.clock,
        value: attendance == null ? '—'
          : attendance.checked_in && !attendance.checked_out_at
            ? (attendance.checked_in_at ? `${t.clockInOut.since} ${new Date(attendance.checked_in_at).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}` : t.clockInOut.on)
            : t.clockInOut.off,
        hint: t.clockInOut.hint,
        onPress: toggleClock,
      }],
    },
    {
      title: t.security,
      rows: [
        ...(tf ? [{
          key: '2fa', label: t.twoStepRow, icon: G9_ICONS.shield,
          value: tf.enabled ? `${t.authenticator} · ${tf.recovery_codes_left} ${t.codesLeft}` : `${t.off}${tf.required ? ` (${t.required})` : ''}`,
          onPress: () => router.push('/(staff)/two-factor' as never),
        }] : [{ key: '2fa', label: t.twoStepRow, icon: G9_ICONS.shield, value: t.off, onPress: () => router.push('/(staff)/two-factor' as never) }]),
        ...(hasPin !== null ? [{ key: 'pin', label: t.quickPin, icon: G9_ICONS.lock, value: onOff(hasPin) }] : []),
      ],
    },
    {
      title: t.preferences,
      rows: [
        { key: 'voice', label: t.alertVoice, icon: G9_ICONS.speakerSmall, value: onOff(a.readAloud), role: 'switch', checked: a.readAloud, onPress: () => a.set({ readAloud: !a.readAloud }) },
        { key: 'vibrate', label: t.vibrate, icon: G9_ICONS.vibrate, value: onOff(a.vibrate), role: 'switch', checked: a.vibrate, onPress: () => a.set({ vibrate: !a.vibrate }) },
        { key: 'lang', label: t.language, icon: G9_ICONS.language, value: a.language === 'fr' ? 'Français' : 'English', hint: t.changeHint, onPress: () => a.set({ language: a.language === 'fr' ? 'en' : 'fr' }) },
        { key: 'mood', label: t.mood, icon: a.mood === 'daylight' ? G9_ICONS.moon : G9_ICONS.sun, value: a.mood === 'daylight' ? t.moodDaylight : t.moodMidnight, hint: t.moodHint, onPress: () => a.set({ mood: a.mood === 'daylight' ? 'midnight' : 'daylight' }) },
        { key: 'size', label: t.textSize, icon: G9_ICONS.text, value: t[a.textSize], hint: t.changeHint, onPress: () => a.set({ textSize: sizes[(sizes.indexOf(a.textSize) + 1) % sizes.length] }) },
        { key: 'hc', label: t.highContrast, icon: G9_ICONS.contrast, value: onOff(a.highContrast), role: 'switch', checked: a.highContrast, onPress: () => a.set({ highContrast: !a.highContrast }) },
        { key: 'lock', label: t.lock, icon: G9_ICONS.clock, value: `${lock} ${t.minutes}`, hint: t.changeHint, onPress: nextLock },
      ],
    },
    {
      title: t.help,
      rows: [{ key: 'manual', label: t.manual, icon: G9_ICONS.book, role: 'link', hint: t.helpOpen, onPress: () => router.push('/(staff)/manual' as never) }],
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
      <View style={[styles.group, { backgroundColor: c.card, borderWidth: c.highContrast ? 1 : 0, borderColor: '#FFFFFF' }]}>{g.rows.map(row)}</View>
    </View>
  ) : null;

  return (
    <Screen night style={{ paddingHorizontal: space(4), gap: 14 }}>
      <Watermark />
      <View style={styles.head}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.avatar, { backgroundColor: c.highContrast ? '#FFFFFF' : a.palette.techBlue, overflow: 'hidden' }]}>
          {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: '100%' }} accessibilityIgnoresInvertColors /> : <AppText weight="bold" color={c.highContrast ? '#000000' : a.palette.glacier} style={{ fontSize: 22 * a.textScale }}>{initials(me?.name) || '·'}</AppText>}
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText accessibilityRole="header" weight="bold" color={c.text} style={{ fontSize: 22 * a.textScale }}>{me?.name ?? t.profile}</AppText>
          {me ? <AppText color={c.muted} style={{ fontSize: 15 * a.textScale }}>{[me.role, me.email].filter(Boolean).join(' · ')}</AppText> : null}
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={t.certTitle} onPress={() => router.push('/(staff)/certifications' as never)} style={({ pressed }) => [styles.signOut, { borderColor: c.highContrast ? '#FFFFFF' : c.imperial, backgroundColor: pressed ? c.imperial : 'transparent' }]}><AppText weight="semibold" color={c.text}>{t.certTitle}</AppText></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t.manual} onPress={() => router.push('/(staff)/manual' as never)} style={({ pressed }) => [styles.signOut, { borderColor: c.highContrast ? '#FFFFFF' : c.imperial, backgroundColor: pressed ? c.imperial : 'transparent' }]}><AppText weight="semibold" color={c.text}>{t.manual}</AppText></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t.editProfile} onPress={() => router.push('/(staff)/edit-profile' as never)} style={({ pressed }) => [styles.signOut, { borderColor: c.highContrast ? '#FFFFFF' : c.imperial, backgroundColor: pressed ? c.imperial : 'transparent' }]}><AppText weight="semibold" color={c.text}>{t.editProfile}</AppText></Pressable>
      <View style={tablet ? styles.split : { gap: 14 }}>
        <View style={{ flex: tablet ? 1 : undefined, gap: 14 }}>{section(groups[0])}{section(groups[2])}</View>
        <View style={{ flex: tablet ? 1 : undefined, gap: 14 }}>{section(groups[1])}</View>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t.signOutDevice}
        accessibilityState={{ disabled: busy, busy }}
        disabled={busy}
        onPress={signOut}
        style={({ pressed }) => [styles.signOut, { borderColor: c.highContrast ? '#FFFFFF' : c.imperial, backgroundColor: pressed ? c.imperial : 'transparent', opacity: busy ? 0.6 : 1 }]}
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
