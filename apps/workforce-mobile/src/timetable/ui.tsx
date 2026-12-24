/** How shifts and attendance are shown. */
import React from 'react';
import { View } from 'react-native';
import { AppText } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { Attendance, TimetableShift } from './api';
import { useT } from '../i18n/timetable';
import { hospitalToday, showTime } from '../drawn/wire/util';

/** Hours are the hospital's, whatever the phone is set to. */
export const hm = (iso: string) => showTime(iso, 'en');
export const hh = (iso: string) => hm(iso).slice(0, 2);

export function isNight(s: TimetableShift) {
  if (s.night !== undefined) return s.night;
  const h = Number(hh(s.starts_at));
  return h >= 18 || h < 5;
}

/** Attendance in words (the dot beside it is never the only signal). */
export function statusText(t: ReturnType<typeof useT>, a: Attendance | null, startsAt: string): string | null {
  if (!a) return null;
  switch (a.status) {
    case 'present':
      return a.clocked_in_at && hospitalToday(new Date(startsAt)) === hospitalToday() ? t.inAt(hm(a.clocked_in_at)) : t.present;
    case 'late':
      return t.lateMin(a.late_minutes);
    case 'not_in_yet':
      return t.notInYet;
    case 'absent':
      return t.absent;
    default:
      return null;
  }
}

export function StatusDot({ status }: { status: Attendance['status'] }) {
  // No coloured dots: status is always written out next to it (statusText / legend words).
  void status;
  return null;
}

export function StatusLine({ a, startsAt }: { a: Attendance | null; startsAt: string }) {
  const t = useT();
  const text = statusText(t, a, startsAt);
  if (!a || !text) return null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
      <StatusDot status={a.status} />
      <AppText variant="caption" weight="regular">{text}</AppText>
    </View>
  );
}

/** Day = light blue block, night = deep navy block with white text. */
export function ShiftBlock({ s }: { s: TimetableShift }) {
  const { palette, highContrast } = useA11y();
  const night = isNight(s);
  const bg = highContrast ? (night ? '#000000' : '#FFFFFF') : night ? palette.imperial : palette.primaryBg;
  const fg = highContrast ? (night ? '#FFFFFF' : '#000000') : night ? palette.white : palette.imperial;
  return (
    <View style={{ borderRadius: 10, paddingVertical: space(2), paddingHorizontal: space(2), backgroundColor: bg, borderWidth: highContrast ? 2 : 0, borderColor: '#000000' }}>
      <AppText variant="caption" weight="semibold" color={fg}>{hh(s.starts_at)} – {hh(s.ends_at)}</AppText>
    </View>
  );
}

export function OffBlock() {
  const { palette } = useA11y();
  const t = useT();
  return (
    <View style={{ borderRadius: 10, borderWidth: 1, borderStyle: 'dashed', borderColor: palette.silverMist, paddingVertical: space(2), alignItems: 'center' }}>
      <AppText variant="caption" weight="regular" color={palette.steelGrey}>{t.off}</AppText>
    </View>
  );
}

export function initials(name?: string | null) {
  return (name ?? '')
    .replace(/^(Dr|Mr|Mrs|Ms)\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase())
    .join('');
}

export function Avatar({ name, size = 36 }: { name?: string | null; size?: number }) {
  const { palette } = useA11y();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no" style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: palette.primaryBg, alignItems: 'center', justifyContent: 'center' }}>
      <AppText variant="caption" weight="semibold" color={palette.techBlue}>{initials(name)}</AppText>
    </View>
  );
}

export function Bar({ pct }: { pct: number }) {
  const { palette } = useA11y();
  return (
    <View style={{ height: 6, borderRadius: 3, backgroundColor: palette.glacier }}>
      <View style={{ height: 6, borderRadius: 3, width: `${Math.max(0, Math.min(100, pct))}%`, backgroundColor: palette.techBlue }} />
    </View>
  );
}
