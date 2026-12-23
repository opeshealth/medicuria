/**
 * Shift detail: one roster shift in full (day, hours, place, role, attendance,
 * notes) with the duty clock, and the week around it filtered by
 * All / Shifts / Day off / Time off.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppText, Button, Screen, Watermark } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { Duty, getMyShifts, jobName, setDuty, Shift } from '../../../src/g9/api';
import { FEATURE_READY } from '../../../src/medicuria/features';
import { keepsDay, ShiftFilterBar, type ShiftFilter } from '../../../src/g9/shiftFilter';
import { useT } from '../../../src/i18n/g9';
import { useT as useTT } from '../../../src/i18n/timetable';
import { hm, isNight, StatusLine, statusText } from '../../../src/timetable/ui';

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={[styles.card, { backgroundColor: palette.white, borderColor: highContrast ? '#000' : palette.silverMist }]}>
      <AppText variant="caption" weight="bold" color={palette.slate} accessibilityRole="header" style={styles.caps}>{title}</AppText>
      {children}
    </View>
  );
}

export default function ShiftDetail() {
  const t = useT();
  const tt = useTT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, language, highContrast, textScale, haptic, readAloud, speak } = useA11y();

  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const [recent, setRecent] = useState<Shift[]>([]);
  const [weekKnown, setWeekKnown] = useState(false);
  const [duty, setDutyState] = useState<Duty | null>(null);
  const [filter, setFilter] = useState<ShiftFilter>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await getMyShifts();
      setShifts(r.shifts);
      setRecent(r.recent);
      setWeekKnown(r.weekKnown);
      setDutyState(r.duty);
      setError(null);
    } catch {
      setError(t.loadError);
    }
  }, [t.loadError]);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function toggle() {
    if (!duty) return;
    setBusy(true);
    try {
      const d = await setDuty(!duty.on_duty);
      setDutyState(d);
      const msg = d.on_duty ? t.clockedIn : t.clockedOut;
      AccessibilityInfo.announceForAccessibility(msg);
      if (readAloud) speak(msg);
      haptic('tap');
      load();
    } catch {
      setError(t.dutyError);
      AccessibilityInfo.announceForAccessibility(t.dutyError);
    } finally {
      setBusy(false);
    }
  }

  const all = [...(shifts ?? []), ...recent];
  const shift = all.find((s) => s.id === id) ?? null;

  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const dayLong = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const kindOf = (s: Shift): 'day' | 'evening' | 'night' =>
    isNight({ ...s, attendance: s.attendance ?? null }) ? 'night' : new Date(s.starts_at).getHours() >= 14 ? 'evening' : 'day';
  const kindWord = (k: 'day' | 'evening' | 'night') => (k === 'day' ? tt.day : k === 'night' ? tt.night : t.evening);

  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  const sameDay = (iso: string, d: Date) => new Date(iso).toDateString() === d.toDateString();
  const days = Array.from({ length: 7 }, (_, i) => new Date(today0.getTime() + i * 86400000));

  if (!shifts && !error) {
    return (
      <Screen padded={false} style={{ gap: 0 }}>
        <Watermark />
        <View style={{ padding: space(6), alignItems: 'center' }}>
          <ActivityIndicator color={palette.techBlue} />
          <AppText variant="secondary" color={palette.slate}>{t.loading}</AppText>
        </View>
      </Screen>
    );
  }

  if (!shift) {
    return (
      <Screen padded={false} style={{ gap: 0 }}>
        <Watermark />
        <View style={{ padding: space(5), gap: space(3), maxWidth: 640, alignSelf: 'center', width: '100%' }}>
          {error ? <AppText color={palette.danger} accessibilityRole="alert">{error}</AppText> : null}
          {error ? null : <AppText>{t.shiftMissing}</AppText>}
          <Button label={t.allShifts} onPress={() => router.replace('/(staff)/shifts' as never)} />
        </View>
      </Screen>
    );
  }

  const kind = kindOf(shift);
  const status = statusText(tt, shift.attendance ?? null, shift.starts_at);
  const dayEntries = days.map((d) => ({ d, list: all.filter((s) => sameDay(s.starts_at, d)) })).filter((x, i) => weekKnown || i === 0 || x.list.length > 0);

  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <Watermark />
      <View style={[styles.hero, { backgroundColor: highContrast ? '#000000' : palette.clinicalNavy }]}>
        <AppText variant="caption" weight="semibold" color={highContrast ? '#FFFFFF' : palette.iceCyan} style={styles.caps}>{t.shiftDetail}</AppText>
        <AppText color={highContrast ? '#FFFFFF' : palette.glacier} weight="bold" accessibilityRole="header"
          style={{ fontSize: 24 * textScale, lineHeight: 30 * textScale }}>{dayLong(new Date(shift.starts_at))}</AppText>
        <AppText color={highContrast ? '#FFFFFF' : palette.glacier} weight="bold" style={{ fontSize: 34 * textScale, lineHeight: 40 * textScale }}>
          {hm(shift.starts_at)} – {hm(shift.ends_at)}
        </AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          <View style={[styles.chip, { backgroundColor: highContrast ? '#000000' : palette.imperial, borderWidth: highContrast ? 1 : 0, borderColor: '#FFFFFF' }]}>
            <AppText variant="caption" weight="bold" color={highContrast ? '#FFFFFF' : palette.iceCyan}>{kindWord(kind)}</AppText>
          </View>
          {status ? (
            <View style={[styles.chip, { backgroundColor: highContrast ? '#000000' : palette.imperial, borderWidth: highContrast ? 1 : 0, borderColor: '#FFFFFF' }]}>
              <AppText variant="caption" weight="bold" color={highContrast ? '#FFFFFF' : palette.glacier}>{status}</AppText>
            </View>
          ) : null}
        </View>
      </View>

      <View style={{ padding: space(4), paddingBottom: space(8), gap: space(3), width: '100%', maxWidth: tablet ? 760 : undefined, alignSelf: 'center' }}>
        {error ? <AppText color={palette.danger} accessibilityRole="alert">{error}</AppText> : null}

        <Card title={t.when}>
          <AppText weight="semibold">{dayLong(new Date(shift.starts_at))}</AppText>
          <AppText variant="secondary" color={palette.slate}>{hm(shift.starts_at)} – {hm(shift.ends_at)} · {kindWord(kind)}</AppText>
        </Card>

        <Card title={t.where}>
          <AppText weight="semibold">{shift.department?.name ?? '—'}</AppText>
          {shift.consult_point?.name ? <AppText variant="secondary" color={palette.slate}>{shift.consult_point.name}</AppText> : null}
        </Card>

        <Card title={t.role}>
          <AppText weight="semibold" >{jobName(language) || '—'}</AppText>
        </Card>

        <Card title={t.attendance}>
          {shift.attendance ? (
            <>
              <StatusLine a={shift.attendance} startsAt={shift.starts_at} />
              {shift.attendance.clocked_in_at ? (
                <AppText variant="secondary" color={palette.slate}>{t.clockedAt(hm(shift.attendance.clocked_in_at))}</AppText>
              ) : <AppText variant="secondary" color={palette.slate}>{t.noClock}</AppText>}
            </>
          ) : <AppText variant="secondary" color={palette.slate}>{t.noClock}</AppText>}
        </Card>

        {shift.notes ? (
          <Card title={t.notes}>
            <AppText variant="secondary" color={palette.clinicalNavy}>{shift.notes}</AppText>
          </Card>
        ) : null}

        {duty ? (
          <Card title={t.duty}>
            <AppText weight="semibold">{duty.on_duty ? t.onDuty : tt.notOnDuty}</AppText>
            {duty.clocked_in_at && duty.on_duty ? <AppText variant="secondary" color={palette.slate}>{t.clockedAt(hm(duty.clocked_in_at))}</AppText> : null}
            {/* Clock in/out hidden: setDuty ends in notYet() (attendance is recorded at the gate). */}
            {FEATURE_READY.dutyToggle ? <Pressable
              accessibilityRole="button"
              accessibilityLabel={duty.on_duty ? t.clockOut : t.clockIn}
              accessibilityState={{ disabled: busy, busy }}
              disabled={busy}
              onPress={toggle}
              style={({ pressed }) => [styles.clock, { backgroundColor: highContrast ? '#000000' : pressed ? palette.imperial : palette.techBlue, borderWidth: highContrast ? 2 : 0, borderColor: '#FFFFFF', opacity: busy ? 0.7 : 1 }]}
            >
              {busy ? <ActivityIndicator color="#FFFFFF" /> : <AppText weight="bold" color="#FFFFFF">{duty.on_duty ? t.clockOut : t.clockIn}</AppText>}
            </Pressable> : null}
            <AppText variant="secondary" color={palette.slate}>{language === 'fr' ? 'Votre présence est enregistrée au portail du personnel.' : 'Your attendance is recorded at the staff gate.'}</AppText>
            <Button variant="secondary" label={language === 'fr' ? 'Ouvrir la présence au portail' : 'Open gate attendance'} onPress={() => router.push('/(staff)/gate-attendance' as never)} />
          </Card>
        ) : null}

        <Card title={t.weekAround}>
          <ShiftFilterBar value={filter} onChange={setFilter} />
          <View accessibilityRole="list" style={{ gap: space(2) }}>
            {dayEntries.map(({ d, list }) => {
              if (!keepsDay(filter, list)) return null;
              const isCurrent = list.some((s) => s.id === shift.id);
              if (!list.length) {
                return (
                  <View key={`off-${d.getTime()}`} accessible accessibilityLabel={`${dayLong(d)}. ${t.noShiftPublished}`}
                    style={[styles.weekRow, { borderColor: highContrast ? '#000' : palette.silverMist }]}>
                    <AppText variant="secondary" weight="semibold" color={palette.slate} style={{ width: 92 }}>{d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric' })}</AppText>
                    <AppText variant="secondary" color={palette.slate} style={{ flex: 1 }}>{t.noShiftPublished}</AppText>
                  </View>
                );
              }
              return list.map((s) => {
                const on = s.id === shift.id;
                return (
                  <Pressable
                    key={s.id}
                    accessibilityRole="button"
                    accessibilityLabel={`${dayLong(d)}. ${hm(s.starts_at)} – ${hm(s.ends_at)}. ${s.department?.name ?? ''}${on ? `. ${t.shiftDetail}` : ''}`}
                    accessibilityState={{ selected: on }}
                    onPress={() => { if (!on) router.replace(`/(staff)/shifts/${s.id}` as never); }}
                    style={[styles.weekRow, {
                      borderWidth: on ? 2 : 1,
                      borderColor: highContrast ? '#000' : on ? palette.techBlue : palette.silverMist,
                      backgroundColor: on && !highContrast ? palette.primaryBg : palette.white,
                    }]}
                  >
                    <AppText variant="secondary" weight={on ? 'bold' : 'semibold'} color={palette.clinicalNavy} style={{ width: 92 }}>{d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric' })}</AppText>
                    <AppText variant="secondary" color={palette.slate} style={{ flex: 1 }}>{hm(s.starts_at)} – {hm(s.ends_at)} · {s.department?.name ?? '—'}</AppText>
                  </Pressable>
                );
              });
            })}
          </View>
        </Card>

        <Button label={t.allShifts} variant="secondary" onPress={() => router.replace('/(staff)/shifts' as never)} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  hero: { paddingHorizontal: space(5), paddingTop: space(6), paddingBottom: space(5), gap: space(2) },
  caps: { letterSpacing: 1, textTransform: 'uppercase' },
  chip: { paddingVertical: 4, paddingHorizontal: 10, borderRadius: 8 },
  card: { borderWidth: 1, borderRadius: 18, padding: space(4), gap: space(2) },
  clock: { minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginTop: space(1) },
  weekRow: { minHeight: 48, borderRadius: 12, paddingHorizontal: space(3), flexDirection: 'row', alignItems: 'center', gap: space(2) },
});
