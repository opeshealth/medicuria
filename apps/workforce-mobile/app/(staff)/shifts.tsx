import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, ActivityIndicator, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Button, Icon, Screen, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space, colors, type as typeScale } from '../../src/theme';
import { Duty, getMyShifts, NotLinkedToHr, setDuty, Shift } from '../../src/g9/api';
import { errorText } from '../../src/consult/text';
import { errMsg } from '../../src/g4/ui';
import { FEATURE_READY } from '../../src/medicuria/features';
import { keepsDay, keepsShift, ShiftFilterBar, type ShiftFilter } from '../../src/g9/shiftFilter';
import { useT } from '../../src/i18n/g9';
import { useT as useTT } from '../../src/i18n/timetable';
import { hm, isNight, StatusLine, statusText } from '../../src/timetable/ui';

export default function Shifts() {
  const t = useT();
  const tt = useTT();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, speak, readAloud, haptic, language, highContrast, textScale } = useA11y();
  const [duty, setDutyState] = useState<Duty | null>(null);
  const [shifts, setShifts] = useState<Shift[] | null>(null);
  const [recent, setRecent] = useState<Shift[]>([]);
  const [weekKnown, setWeekKnown] = useState(false);
  const [filter, setFilter] = useState<ShiftFilter>('all');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await getMyShifts();
      setDutyState(r.duty);
      setShifts(r.shifts);
      setRecent(r.recent);
      setWeekKnown(r.weekKnown);
      setError(null);
    } catch (e) {
      const fr = t.loadError.startsWith('Chargement');
      setError(e instanceof NotLinkedToHr
        ? t.notLinked
        : errMsg({ message: errorText(e, fr ? 'fr' : 'en') }, t.loadError));
    }
  }, [t]);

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

  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const today0 = new Date(); today0.setHours(0, 0, 0, 0);
  // Seven days from today: each day shows its shifts, or that none is published.
  const days = Array.from({ length: 7 }, (_, i) => new Date(today0.getTime() + i * 86400000));
  const sameDay = (iso: string, d: Date) => new Date(iso).toDateString() === d.toDateString();
  const dayLong = (d: Date) => d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' });
  const shiftKind = (s: Shift): 'day' | 'evening' | 'night' => {
    if (isNight({ ...s, attendance: s.attendance ?? null })) return 'night';
    return new Date(s.starts_at).getHours() >= 14 ? 'evening' : 'day';
  };
  const kindWord = (k: 'day' | 'evening' | 'night' | 'off') => (k === 'day' ? tt.day : k === 'night' ? tt.night : k === 'evening' ? t.evening : tt.off);
  // A night shift that began yesterday and still runs belongs to today; a shift of today that has ended stays on today.
  const onDay = (s: Shift, d: Date) => sameDay(s.starts_at, d) || (d.getTime() === today0.getTime() && Date.parse(s.starts_at) < d.getTime());
  const todayShift = shifts?.find((s) => onDay(s, today0));
  const hc = highContrast;

  const tagColors = (k: 'day' | 'evening' | 'night' | 'off') =>
    hc ? { bg: k === 'night' ? colors.ink : colors.white, fg: k === 'night' ? colors.white : colors.ink }
      : k === 'off' ? { bg: palette.silverMist, fg: palette.slate }
        : k === 'night' ? { bg: palette.clinicalNavy, fg: palette.glacier }
          : { bg: palette.primaryBg, fg: palette.techBlue };

  const dayRow = (d: Date, s: Shift | null, key: string) => {
    const now = d.getTime() === today0.getTime();
    const k = s ? shiftKind(s) : 'off';
    const tc = tagColors(k);
    const time = s ? `${hm(s.starts_at)} – ${hm(s.ends_at)}` : '—';
    const whereParts = s ? [s.department?.name, s.consult_point?.name] : [t.noShiftPublished];
    if (now) whereParts.push(tt.today);
    const where = whereParts.filter(Boolean).join(' · ');
    const status = s ? statusText(tt, s.attendance ?? null, s.starts_at) : null;
    const label = [dayLong(d), s ? kindWord(k) : '', s ? time : '', where, s?.notes ?? '', status ?? ''].filter(Boolean).join('. ');
    const box = { backgroundColor: palette.white, borderColor: now ? palette.techBlue : hc ? colors.ink : palette.silverMist, borderWidth: now ? 2 : 1 };
    const body = (
      <>
        <View style={{ width: 46, alignItems: 'center' }}>
          <AppText variant="caption" color={palette.slate}>{d.toLocaleDateString(locale, { weekday: 'short' })}</AppText>
          <AppText variant="headline" weight="bold" color={palette.clinicalNavy}>{d.getDate()}</AppText>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <AppText weight="semibold">{time}</AppText>
          <AppText variant="secondary" color={palette.slate}>{where}</AppText>
          {s?.notes ? <AppText variant="caption" weight="regular" color={palette.slate}>{s.notes}</AppText> : null}
          {s ? <StatusLine a={s.attendance ?? null} startsAt={s.starts_at} /> : null}
        </View>
        {s ? <View style={[styles.tag, { backgroundColor: tc.bg, borderWidth: hc ? 1 : 0, borderColor: colors.ink }]}>
          <AppText variant="caption" weight="bold" color={tc.fg}>{kindWord(k)}</AppText>
        </View> : null}
        {s ? <Icon name="chevronRight" size={18} color={palette.slate} /> : null}
      </>
    );
    return s ? (
      <Pressable
        key={key}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityHint={t.shiftDetail}
        onPress={() => router.push(`/(staff)/shifts/${s.id}` as never)}
        style={[styles.day, box]}
      >
        {body}
      </Pressable>
    ) : (
      <View key={key} accessible accessibilityLabel={label} style={[styles.day, box]}>{body}</View>
    );
  };

  const pillText = duty?.on_duty
    ? todayShift ? `${t.onDuty} · ${hm(todayShift.starts_at)}–${hm(todayShift.ends_at)}` : duty.clocked_in_at ? tt.since(hm(duty.clocked_in_at)) : t.onDuty
    : tt.notOnDuty;

  const header = (
    <View style={[styles.head, { backgroundColor: hc ? colors.ink : palette.clinicalNavy }]}>
      <View style={styles.headRow}>
        <AppText accessibilityRole="header" color={palette.glacier} weight="bold" style={{ fontSize: typeScale.title * textScale, lineHeight: 32 * textScale }}>{t.myShifts}</AppText>
        <View style={[styles.pill, { backgroundColor: hc ? colors.ink : palette.imperial, borderWidth: hc ? 1 : 0, borderColor: colors.white }]}>
          <AppText variant="secondary" weight="semibold" color={hc ? colors.white : palette.iceCyan} accessibilityLiveRegion="polite">{pillText}</AppText>
        </View>
      </View>
      {/* Clock in/out hidden: setDuty ends in notYet() (attendance is recorded at the gate). */}
      {duty && FEATURE_READY.dutyToggle ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={duty.on_duty ? t.clockOut : t.clockIn}
          accessibilityState={{ disabled: busy, busy }}
          disabled={busy}
          onPress={toggle}
          style={({ pressed }) => [styles.clock, { backgroundColor: hc ? colors.white : pressed ? palette.iceCyan : palette.cyan, opacity: busy ? 0.7 : 1 }]}
        >
          {busy ? <ActivityIndicator color={palette.nightNavy} /> : <AppText weight="bold" color={hc ? colors.ink : palette.nightNavy}>{duty.on_duty ? t.clockOut : t.clockIn}</AppText>}
        </Pressable>
      ) : null}
      {/* Medicuria records attendance at the gate, so the phone links Gate attendance instead of a clock-in toggle. */}
      <AppText variant="secondary" color={palette.glacier}>{weekKnown || !shifts
        ? (language === 'fr' ? 'Votre présence est enregistrée au portail du personnel. Les gardes sont celles du planning publié.' : 'Your attendance is recorded at the staff gate. The shifts are those of the published roster.')
        : language === 'fr' ? 'Votre présence est enregistrée au portail du personnel. Seules les gardes d’aujourd’hui ont pu être lues ; les autres jours ne sont pas affichés.'
        : 'Your attendance is recorded at the staff gate. Only today’s shifts could be read; the other days are not shown.'}</AppText>
      <Button variant="secondary" label={language === 'fr' ? 'Ouvrir la présence au portail' : 'Open gate attendance'} onPress={() => router.push('/(staff)/gate-attendance' as never)} />
    </View>
  );

  // Days of the coming week, each with its shifts (none published = said so; days that could not be read are left out); the filter chips decide what shows.
  const dayEntries = days.map((d) => ({ d, list: [...recent.filter((s) => sameDay(s.starts_at, d)), ...(shifts ?? []).filter((s) => onDay(s, d))] })).filter((x, i) => weekKnown || i === 0 || x.list.length > 0);
  const weekRows = dayEntries.flatMap(({ d, list }) => {
    if (!keepsDay(filter, list)) return [];
    return list.length ? list.map((s) => dayRow(d, s, s.id)) : [dayRow(d, null, `off-${d.getTime()}`)];
  });
  const recentRows = recent.filter((s) => !sameDay(s.starts_at, today0) && keepsShift(filter, s));

  const weekList = (
    <View style={{ gap: 8 }}>
      <AppText variant="caption" weight="bold" color={palette.slate} accessibilityRole="header" style={styles.label}>{t.week}</AppText>
      <ShiftFilterBar value={filter} onChange={setFilter} />
      <View accessibilityRole="list" style={{ gap: 8 }}>
        {shifts ? weekRows : null}
      </View>
      {shifts && !weekRows.length ? <AppText variant="secondary" color={palette.slate} style={{ paddingHorizontal: 4 }}>{t.noFilterMatches}</AppText> : null}
      {recentRows.length ? (
        <>
          <AppText variant="caption" weight="bold" color={palette.slate} accessibilityRole="header" style={[styles.label, { marginTop: space(3) }]}>{tt.recent}</AppText>
          <View accessibilityRole="list" style={{ gap: 8 }}>
            {recentRows.map((s) => dayRow(new Date(new Date(s.starts_at).setHours(0, 0, 0, 0)), s, `r-${s.id}`))}
          </View>
        </>
      ) : null}
    </View>
  );

  return (
    <Screen padded={false} style={{ gap: 0 }}>
      <Watermark />
      {header}
      {error ? <AppText accessibilityRole="alert" color={palette.danger} style={{ padding: space(4) }}>{error}</AppText> : null}
      <View style={{ padding: space(4), paddingBottom: space(8), ...(tablet ? { maxWidth: 720, width: '100%', alignSelf: 'center' } : null) }}>
        {weekList}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  head: { paddingHorizontal: space(5), paddingTop: space(6), paddingBottom: space(5), gap: 12 },
  headRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: space(2), flexWrap: 'wrap' },
  pill: { paddingVertical: 6, paddingHorizontal: 10, borderRadius: 10 },
  clock: { height: 52, minHeight: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  day: { borderRadius: 16, borderWidth: 1, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 14 },
  tag: { paddingVertical: 4, paddingHorizontal: 8, borderRadius: 8 },
  label: { letterSpacing: 1, textTransform: 'uppercase', paddingHorizontal: 4 },
});
