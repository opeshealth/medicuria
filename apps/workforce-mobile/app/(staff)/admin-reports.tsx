/** AdminReports design: month KPIs, patients-per-day bars and top ICD-10 diagnoses (light console). */
import React, { useCallback, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { KBar, KMessage, KScreen, KStat, useKit, usePoll } from '../../src/g7/kit';
import { getReport, type Report, type ReportKpi } from '../../src/g8/adminApi';

const S = {
  en: { eyebrow: 'Reports', title: 'Activity & waiting times', perDay: 'Patients per day', dx: 'Top diagnoses (ICD-10)', loading: 'Loading…', none: 'No data for this month yet.', error: 'Could not load reports.', between: 'between' },
  fr: { eyebrow: 'Rapports', title: 'Activité et temps d’attente', perDay: 'Patients par jour', dx: 'Principaux diagnostics (CIM-10)', loading: 'Chargement…', none: 'Pas encore de données ce mois-ci.', error: 'Impossible de charger les rapports.', between: 'entre' },
};

const fmt = (x: ReportKpi) => (x.value === null || x.value === undefined ? '—' : `${typeof x.value === 'number' ? x.value.toLocaleString() : x.value}${x.unit && x.unit !== 'patients' ? ` ${x.unit}` : ''}`);

export default function AdminReports() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(false);
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [data, setData] = useState<{ census: Report | null; waits: Report | null; dx: Report | null } | null>(null);
  const [error, setError] = useState(false);
  const load = useCallback(async () => {
    try {
      const [census, waits, dx] = await Promise.all([getReport('census'), getReport('wait_times'), getReport('diagnoses')]);
      setData({ census, waits, dx });
      setError(!census && !waits && !dx);
    } catch { setError(true); }
  }, []);
  usePoll(load, 300_000);

  const month = new Date().toLocaleDateString(language === 'fr' ? 'fr-FR' : 'en-GB', { month: 'long', year: 'numeric' });
  const kpis = [...(data?.census?.kpis ?? []).slice(0, 2), ...(data?.waits?.kpis ?? []).slice(0, 2)].slice(0, 4);
  const days = Object.entries(data?.census?.charts.find((c) => c.type === 'bar' && /day/i.test(c.title))?.data ?? {});
  const maxDay = Math.max(1, ...days.map(([, n]) => n));
  const dx = Object.entries(data?.dx?.charts[0]?.data ?? {}).slice(0, 5);
  const maxDx = Math.max(1, ...dx.map(([, n]) => n));
  const accent = k.hc ? '#000000' : k.p.techBlue;
  const panel = { backgroundColor: k.hc ? '#FFFFFF' : k.p.white, borderWidth: k.hc ? 2 : 1, borderColor: k.hc ? '#000000' : k.p.silverMist, borderRadius: 20, padding: 18 } as const;

  return (
    <KScreen dark={false} label={s.title}>
      <View style={{ flexShrink: 1 }}>
        <AppText variant="caption" weight="semibold" color={accent} style={{ fontSize: 13 }}>{`${s.eyebrow} · ${month}`}</AppText>
        <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: 26 }}>{s.title}</AppText>
      </View>
      {error ? <KMessage k={k} text={s.error} error /> : null}
      {!data && !error ? <AppText color={k.muted}>{s.loading}</AppText> : null}
      {kpis.length > 0 ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
          {kpis.map((x) => (
            <KStat key={x.label} k={k} label={x.label} value={fmt(x)} note={x.hint} noteColor={accent} size={28} style={{ borderRadius: 18, flexBasis: tablet ? 200 : '45%', minWidth: 0, flexShrink: 1 }} />
          ))}
        </View>
      ) : null}
      {data ? (
        <View style={{ flexDirection: tablet ? 'row' : 'column', gap: 14, width: '100%' }}>
          <View style={[panel, { flex: tablet ? 1.5 : undefined, gap: 10 }]}>
            <AppText weight="bold" accessibilityRole="header" color={k.text} style={{ fontSize: 16 }}>{s.perDay}</AppText>
            {days.length === 0 ? <AppText color={k.muted}>{s.none}</AppText> : (
              <>
                <View accessible accessibilityRole="image" accessibilityLabel={`${s.perDay}: ${s.between} ${Math.min(...days.map(([, n]) => n))} – ${maxDay}`}
                  style={{ height: 220, flexDirection: 'row', alignItems: 'flex-end', gap: days.length > 20 ? 3 : 6, paddingTop: 10, borderBottomWidth: 1, borderBottomColor: k.hc ? '#000000' : k.p.silverMist }}>
                  {days.map(([d, n], i) => (
                    <View key={d} style={{ flex: 1, height: `${Math.round((n / maxDay) * 100)}%`, borderTopLeftRadius: 4, borderTopRightRadius: 4, backgroundColor: k.hc ? '#000000' : i === days.length - 1 ? k.p.signalBlue : k.p.techBlue }} />
                  ))}
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <AppText variant="caption" weight="regular" color={k.muted} style={{ fontSize: 13 }}>{days[0][0]}</AppText>
                  <AppText variant="caption" weight="regular" color={k.muted} style={{ fontSize: 13 }}>{days[days.length - 1][0]}</AppText>
                </View>
              </>
            )}
          </View>
          <View style={[panel, { flex: tablet ? 1 : undefined, gap: 12 }]}>
            <AppText weight="bold" accessibilityRole="header" color={k.text} style={{ fontSize: 16 }}>{s.dx}</AppText>
            {dx.length === 0 ? <AppText color={k.muted}>{s.none}</AppText> : null}
            {dx.map(([name, n]) => (
              <View key={name} style={{ gap: 5 }} accessible accessibilityLabel={`${name}: ${n}`}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
                  <AppText variant="secondary" color={k.text} style={{ fontSize: 14, flexShrink: 1 }}>{name}</AppText>
                  <AppText variant="secondary" weight="bold" color={k.text} style={{ fontSize: 14 }}>{n}</AppText>
                </View>
                <KBar k={k} pct={(100 * n) / maxDx} color={k.p.techBlue} height={8} />
              </View>
            ))}
          </View>
        </View>
      ) : null}
    </KScreen>
  );
}
