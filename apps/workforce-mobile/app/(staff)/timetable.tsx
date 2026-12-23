import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, RefreshControl, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { AppText, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors } from '../../src/theme';
import { getTimetable, shiftWeek, Timetable, TimetableShift } from '../../src/timetable/api';
import { Avatar, Bar, hh, isNight, OffBlock, ShiftBlock, StatusDot, StatusLine, statusText } from '../../src/timetable/ui';
import { useT } from '../../src/i18n/timetable';
import { ApiError } from '../../src/api/client';
import { bi, own } from '../../src/drawn/wire/office/base';
import { SHIFT } from '../../src/drawn/wire/office/decisions';
import { hospitalToday } from '../../src/drawn/wire/util';

function Pill({ label, a11y, onPress, wide }: { label: string; a11y: string; onPress: () => void; wide?: boolean }) {
  const { palette, highContrast } = useA11y();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={a11y}
      onPress={onPress}
      style={({ pressed }) => [styles.pill, { minWidth: minTarget, paddingHorizontal: wide ? space(4) : space(3), borderColor: highContrast ? colors.ink : palette.silverMist, backgroundColor: pressed ? palette.glacier : palette.white }]}
    >
      <AppText variant="secondary" weight="medium">{label}</AppText>
    </Pressable>
  );
}

const todayIso = () => hospitalToday();

export default function TimetableScreen() {
  const t = useT();
  const { palette, language, highContrast } = useA11y();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const locale = language === 'fr' ? 'fr-FR' : 'en-GB';
  const [data, setData] = useState<Timetable | null>(null);
  const [week, setWeek] = useState<string | undefined>(undefined);
  const [day, setDay] = useState<string>(todayIso());
  const [error, setError] = useState<string | null>(null);
 
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async (w?: string) => {
    try {
      const r = await getTimetable(w);
      setData(r);
      setError(null);
      setDay((d) => (r.days.includes(d) ? d : r.days.includes(todayIso()) ? todayIso() : r.days[0]));
    } catch (e) {
      const m = e instanceof ApiError && e.status === 403 ? e.message : t.loadError;
      setError(m);
      AccessibilityInfo.announceForAccessibility(m);
    }
  }, [t]);

// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(week); }, [load, week]);

  const dayLabel = (iso: string, opts: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00`).toLocaleDateString(locale, opts);
  const range = data ? `${dayLabel(data.days[0], { day: 'numeric' })} – ${dayLabel(data.days[6], { day: 'numeric', month: 'long', year: 'numeric' })}` : '';
  const describe = (s: TimetableShift) => t.shiftLabel(isNight(s) ? t.night : t.day, hh(s.starts_at), hh(s.ends_at), statusText(t, s.attendance, s.starts_at) ?? '');

  // The rosters give the shift's name; an old answer gives the person's job.
  const roleName = (r: string) => t.roles[r] ?? (r ? bi(own(SHIFT, r), language === 'fr' ? 'fr' : 'en') : '');

  const go = (by: number) => {
    if (!data) return;
    const next = by === 0 ? undefined : shiftWeek(data.week_start, by);
    setWeek(next);
    AccessibilityInfo.announceForAccessibility(by === 0 ? t.thisWeek : by < 0 ? t.prevWeek : t.nextWeek);
  };

  // Pill defined at module scope so it keeps its identity across renders.

  const kpis = data ? (
    <View style={[styles.kpis, { flexDirection: tablet ? 'row' : 'row', flexWrap: 'wrap' }]}>
      <Kpi label={t.onDutyNow} value={data.totals.on_duty === null ? '—' : String(data.totals.on_duty)} hint={t.ofScheduled(data.totals.scheduled_today)} tablet={tablet} />
      <Kpi label={t.attendance} value={data.totals.attendance === null ? '—' : `${data.totals.attendance}%`} bar={data.totals.attendance ?? 0} tablet={tablet} />
      <Kpi label={t.late} value={data.totals.late === null ? '—' : String(data.totals.late)} hint={data.totals.late === null ? undefined : data.totals.late ? t.avgLate(data.totals.late_avg_minutes) : t.noneThisWeek} dot={data.totals.late ? 'late' : undefined} tablet={tablet} />
      <Kpi label={t.missed} value={data.totals.absent === null ? '—' : String(data.totals.absent)} hint={data.totals.not_in_yet === null ? undefined : data.totals.not_in_yet ? t.notInYetCount(data.totals.not_in_yet) : t.noMissed} dot={data.totals.not_in_yet ? 'not_in_yet' : undefined} tablet={tablet} />
    </View>
  ) : null;

  const grid = data ? (
    <Card style={{ padding: space(3), gap: 0 }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={{ minWidth: Math.max(width - space(16), 860) }}>
          <View style={styles.gridRow}>
            <View style={styles.nameCol}><AppText variant="caption" weight="medium" color={palette.steelGrey}>{t.title}</AppText></View>
            {data.days.map((d) => {
              const isToday = d === todayIso();
              return (
                <View key={d} style={styles.dayCol}>
                  <AppText variant="caption" weight={isToday ? 'semibold' : 'medium'} color={isToday ? palette.techBlue : palette.steelGrey}>
                    {dayLabel(d, { weekday: 'short', day: 'numeric' })}{isToday ? ` · ${t.today}` : ''}
                  </AppText>
                </View>
              );
            })}
          </View>
          {data.staff.map((r) => (
            <View key={r.user.id} style={[styles.gridRow, { borderTopWidth: 1, borderTopColor: palette.glacier }]}>
              <View style={[styles.nameCol, styles.person]}>
                <Avatar name={r.user.name} />
                <View style={{ flex: 1 }}>
                  <AppText variant="secondary" weight="medium" numberOfLines={1}>{r.user.name}</AppText>
                  <AppText variant="caption" weight="regular" color={palette.steelGrey} numberOfLines={1}>{[roleName(r.role), r.place].filter(Boolean).join(' · ')}</AppText>
                </View>
              </View>
              {data.days.map((d) => (
                <View key={d} style={[styles.dayCol, { gap: space(1.5) }]}>
                  {(r.days[d] ?? []).length === 0 ? <OffBlock /> : (r.days[d] ?? []).map((s) => (
                    <View key={String(s.id)} accessible accessibilityLabel={`${r.user.name}, ${dayLabel(d, { weekday: 'long' })}. ${describe(s)}`} style={{ gap: space(1.5) }}>
                      <ShiftBlock s={s} />
                      <StatusLine a={s.attendance} startsAt={s.starts_at} />
                    </View>
                  ))}
                </View>
              ))}
            </View>
          ))}
        </View>
      </ScrollView>
      <Legend />
    </Card>
  ) : null;

  const phoneDay = data ? (
    <>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }} accessibilityRole="tablist">
        {data.days.map((d) => {
          const on = d === day;
          const isToday = d === todayIso();
          return (
            <Pressable
              key={d}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`${dayLabel(d, { weekday: 'long', day: 'numeric', month: 'long' })}${isToday ? `, ${t.today}` : ''}`}
              onPress={() => setDay(d)}
              style={[styles.dayChip, {
                backgroundColor: on ? (highContrast ? colors.ink : palette.clinicalNavy) : palette.white,
                borderColor: on ? (highContrast ? colors.ink : palette.clinicalNavy) : palette.silverMist,
              }]}
            >
              <AppText variant="caption" weight="medium" color={on ? palette.iceCyan : palette.steelGrey}>{dayLabel(d, { weekday: 'short' })}</AppText>
              <AppText weight="semibold" color={on ? palette.white : isToday ? palette.techBlue : palette.nightNavy}>{dayLabel(d, { day: 'numeric' })}</AppText>
            </Pressable>
          );
        })}
      </ScrollView>
      <Card style={{ gap: 0, paddingVertical: space(1) }}>
        {data.staff.map((r, i) => {
          const items = r.days[day] ?? [];
          return (
            <View key={r.user.id} style={[styles.phoneRow, i > 0 && { borderTopWidth: 1, borderTopColor: palette.glacier }]}>
              <Avatar name={r.user.name} />
              <View style={{ flex: 1 }}>
                <AppText weight="medium" numberOfLines={1}>{r.user.name}</AppText>
                <AppText variant="caption" weight="regular" color={palette.steelGrey} numberOfLines={1}>{[roleName(r.role), r.place].filter(Boolean).join(' · ')}</AppText>
              </View>
              <View style={{ width: 112, gap: space(1.5) }}>
                {items.length === 0 ? <OffBlock /> : items.map((s) => (
                  <View key={String(s.id)} accessible accessibilityLabel={`${r.user.name}. ${describe(s)}`} style={{ gap: space(1.5) }}>
                    <ShiftBlock s={s} />
                    <StatusLine a={s.attendance} startsAt={s.starts_at} />
                  </View>
                ))}
              </View>
            </View>
          );
        })}
      </Card>
      <Legend />
    </>
  ) : null;

  // Rosters carry no worked shifts: without a month the card would say, wrongly, that nobody worked.
  const month = data?.month.label ? (
    <Card>
      <View>
        <AppText weight="semibold" accessibilityRole="header">{t.monthTitle(data.month.label)}</AppText>
        <AppText variant="caption" weight="regular" color={palette.steelGrey}>{t.monthHint}</AppText>
      </View>
      {data.month.people.length === 0 ? <AppText variant="secondary">{t.noMonth}</AppText> : data.month.people.map((p) => {
        const pct = p.planned ? Math.round((100 * p.worked) / p.planned) : 0;
        const extra = [t.workedOf(p.worked, p.planned), t.hours(p.hours), p.late ? t.lateN(p.late) : null, p.absent ? t.absentN(p.absent) : null].filter(Boolean).join(' · ');
        return (
          <View key={p.user.id} accessible accessibilityLabel={`${p.user.name}. ${extra}. ${pct}%`} style={{ gap: space(1.5) }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap', gap: space(2) }}>
              <AppText variant="secondary" weight="medium">{p.user.name}</AppText>
              <AppText variant="caption" weight="regular" color={palette.steelGrey}>{extra}</AppText>
            </View>
            <Bar pct={pct} />
          </View>
        );
      })}
    </Card>
  ) : null;

  return (
    <Screen scroll={false}>
      <ScrollView refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(week); setRefreshing(false); }} />} contentContainerStyle={{ gap: space(4), paddingBottom: space(6) }}>
        <View style={styles.header}>
          <View style={{ flex: 1, minWidth: 200 }}>
            <AppText variant="caption" color={palette.signalBlue}>{t.allDepartments}</AppText>
            <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
            {data ? <AppText variant="secondary" color={palette.steelGrey}>{range} · {data.timezone}</AppText> : null}
          </View>
          <View style={styles.weekNav}>
            <Pill label="‹" a11y={t.prevWeek} onPress={() => go(-1)} />
            <Pill label={t.thisWeek} a11y={t.thisWeek} onPress={() => go(0)} wide />
            <Pill label="›" a11y={t.nextWeek} onPress={() => go(1)} />
          </View>
        </View>
        {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
        {kpis}
        {data && data.staff.length === 0 ? <Card><AppText variant="secondary">{t.noShifts}</AppText></Card> : tablet ? grid : phoneDay}
        {month}
      </ScrollView>
    </Screen>
  );
}

function Kpi({ label, value, hint, bar, dot, tablet }: { label: string; value: string; hint?: string; bar?: number; dot?: 'late' | 'not_in_yet'; tablet: boolean }) {
  const { palette } = useA11y();
  return (
    <Card style={{ flexGrow: 1, flexBasis: tablet ? 0 : '45%', minWidth: 150, gap: space(1), padding: space(4) }} accessible accessibilityLabel={`${label}: ${value}${hint ? `, ${hint}` : ''}`}>
      <AppText variant="caption" weight="regular" color={palette.steelGrey}>{label}</AppText>
      <AppText variant="title" weight="semibold">{value}</AppText>
      {bar !== undefined ? <Bar pct={bar} /> : null}
      {hint ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(1.5) }}>
          {dot ? <StatusDot status={dot} /> : null}
          <AppText variant="caption" weight="regular" color={palette.slate}>{hint}</AppText>
        </View>
      ) : null}
    </Card>
  );
}

function Legend() {
  const t = useT();
  const { palette } = useA11y();
  const swatch = (bg: string) => <View style={{ width: 14, height: 10, borderRadius: 3, backgroundColor: bg }} />;
  return (
    <View style={[styles.legend, { borderTopColor: palette.glacier }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.legendItem}>{swatch(palette.primaryBg)}<AppText variant="caption" weight="regular">{t.day}</AppText></View>
      <View style={styles.legendItem}>{swatch(palette.imperial)}<AppText variant="caption" weight="regular">{t.night}</AppText></View>
      <View style={styles.legendItem}><StatusDot status="present" /><AppText variant="caption" weight="regular">{t.present}</AppText></View>
      <View style={styles.legendItem}><StatusDot status="late" /><AppText variant="caption" weight="regular">{t.lateWord}</AppText></View>
      <View style={styles.legendItem}><StatusDot status="absent" /><AppText variant="caption" weight="regular">{t.absent}</AppText></View>
    </View>
  );
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-end', justifyContent: 'space-between', gap: space(3) },
  weekNav: { flexDirection: 'row', gap: space(2) },
  pill: { minHeight: minTarget, borderRadius: 999, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  kpis: { gap: space(3) },
  gridRow: { flexDirection: 'row', gap: space(1.5), paddingVertical: space(2) },
  nameCol: { width: 210 },
  person: { flexDirection: 'row', alignItems: 'center', gap: space(2.5) },
  dayCol: { flex: 1, minWidth: 88 },
  dayChip: { minWidth: 56, minHeight: 64, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(2) },
  phoneRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), paddingVertical: space(3) },
  legend: { flexDirection: 'row', flexWrap: 'wrap', gap: space(4), borderTopWidth: 1, paddingTop: space(3), marginTop: space(1) },
  legendItem: { flexDirection: 'row', alignItems: 'center', gap: space(1.5) },
});
