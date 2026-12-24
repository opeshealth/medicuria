/**
 * Patient chart — DoctorChart design (light Glacier, seal watermark).
 * Header (back, avatar, name + facts) · Visit history timeline (2/3) · Results trend + Active medicines (1/3).
 * Phones stack the same sections.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Polyline, Text as SvgText } from 'react-native-svg';
import { Button, Watermark } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { useT } from '../../../src/i18n/doctor';
import { Avatar, ICON, IconButton, T, sexAge } from '../../../src/doctor/console';
import { getChart, getResults, type Chart, type LabResult } from '../../../src/doctor/api';
import { currentRequestLanguage } from '../../../src/api/client';
import { flagText, useConsultText } from '../../../src/consult/text';
import { patientOrders, type MedOrder } from '../../../src/medOrders/api';
import { useMedOrdersText } from '../../../src/medOrders/text';
import { showAs } from '../../../src/drawn/wire/util';

const date = (iso?: string | null) => (iso ? showAs(iso, { day: '2-digit', month: 'short', year: 'numeric' }, currentRequestLanguage()) : '');

type Point = { at: string; value: number; flag: string };

/** One series per analyte (numeric values only), oldest first; longest series first. */
function series(results: LabResult[], lang: 'en' | 'fr') {
  const map = new Map<string, Point[]>();
  for (const r of results) {
    const at = r.released_at ?? r.resulted_at ?? '';
    for (const [k, v] of Object.entries(r.result ?? {})) {
      const n = typeof v === 'number' ? v : Number((v as { value?: unknown })?.value ?? v);
      if (!Number.isFinite(n)) continue;
      const name = Object.keys(r.result ?? {}).length > 1 ? `${r.test?.name ?? ''} · ${k}` : (r.test?.name ?? k);
      map.set(name, [...(map.get(name) ?? []), { at, value: n, flag: flagText(r.flags?.[k], lang) }]);
    }
  }
  return [...map.entries()]
    .map(([name, pts]) => ({ name, pts: pts.sort((a, b) => a.at.localeCompare(b.at)).slice(-8) }))
    .sort((a, b) => b.pts.length - a.pts.length);
}

function Section({ title, children, style }: { title: string; children: React.ReactNode; style?: object }) {
  const { palette, highContrast } = useA11y();
  return (
    <View style={[styles.card, { backgroundColor: palette.white, borderColor: highContrast ? '#000000' : palette.silverMist }, style]}>
      <T size={16} weight="bold" accessibilityRole="header" color={palette.nightNavy}>{title}</T>
      {children}
    </View>
  );
}

/** Line chart like the design (polyline + last-point dot + value label). */
function TrendChart({ name, pts }: { name: string; pts: Point[] }) {
  const t = useT();
  const { palette, highContrast } = useA11y();
  const [w, setW] = useState(300);
  const H = 110;
  const vals = pts.map((p) => p.value);
  const min = Math.min(...vals);
  const max = Math.max(...vals);
  const span = max - min || 1;
  const x = (i: number) => (pts.length === 1 ? w - 20 : 20 + (i * (w - 40)) / (pts.length - 1));
  const y = (v: number) => 20 + (1 - (v - min) / span) * 60;
  const last = pts[pts.length - 1];
  const first = pts[0];
  const line = highContrast ? '#000000' : palette.techBlue;
  const label = pts.length > 1
    ? `${name} ${t.dr.trend}: ${t.dr.fellFrom} ${first.value} ${t.dr.to} ${last.value}, ${last.flag}, ${t.dr.over} ${pts.length} ${t.dr.points}`
    : `${name}: ${last.value}, ${last.flag}`;
  return (
    <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ gap: 4 }} onLayout={(e) => setW(Math.max(120, e.nativeEvent.layout.width))}>
      <T size={14} weight="semibold" color={palette.nightNavy}>{name}</T>
      <Svg width={w} height={H}>
        <Polyline points={pts.map((p, i) => `${x(i)},${y(p.value)}`).join(' ')} fill="none" stroke={line} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={x(pts.length - 1)} cy={y(last.value)} r={5} fill={line} />
        <SvgText x={x(pts.length - 1)} y={100} fontSize={12} fontWeight="700" textAnchor="end" fill={palette.clinicalNavy}>{String(last.value)}</SvgText>
      </Svg>
      <T size={13} color={palette.slate}>{t.dr.latest}: {last.value} · {last.flag}{last.at ? ` · ${date(last.at)}` : ''}</T>
    </View>
  );
}

export default function PatientChart() {
  const { patientId } = useLocalSearchParams<{ patientId: string }>();
  const t = useT();
  const { palette, highContrast } = useA11y();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [chart, setChart] = useState<Chart | null>(null);
  const ct = useConsultText();
  const mt = useMedOrdersText();
  // null = could not be read: said as such, never shown as "none".
  const [results, setResults] = useState<LabResult[] | null>([]);
  const [orders, setOrders] = useState<MedOrder[] | null>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [c, r, o] = await Promise.all([getChart(patientId), getResults(patientId).catch(() => null), patientOrders(patientId).catch(() => null)]);
      setChart(c);
      setResults(r);
      setOrders(o && o.filter((x) => x.status !== 'DRAFT'));
      setError(null);
    } catch {
      setError(t.loadError);
    }
  }, [patientId, t.loadError]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const trends = useMemo(() => series(results ?? [], ct.lang), [results, ct.lang]);
  const back = () => (router.canGoBack() ? router.back() : router.replace('/(staff)/doctor-queue' as never));
  const bg = highContrast ? '#FFFFFF' : palette.glacier;

  if (!chart) {
    return (
      <SafeAreaView style={{ flex: 1, backgroundColor: bg, padding: 28, gap: 12 }}>
        <Stack.Screen options={{ title: t.patientChart }} />
        <T size={16} accessibilityRole={error ? 'alert' : undefined} color={error ? palette.danger : palette.slate}>{error ?? t.loading}</T>
        {error ? <Button label={t.retry} onPress={load} /> : null}
      </SafeAreaView>
    );
  }

  const p = chart.patient;
  const facts = [sexAge(p, t), p.medical_id ?? '', chart.visits.length ? `${chart.visits.length} ${t.dr.visits}` : ''].filter(Boolean).join(' · ');

  const visits = (
    <Section title={t.visits} style={tablet ? { flex: 2 } : undefined}>
      <View style={{ marginTop: 8 }} accessibilityRole="list">
        {chart.visits.length ? chart.visits.map((v, i) => {
          const dx = v.diagnoses.find((d) => d.primary) ?? v.diagnoses[0];
          const others = v.diagnoses.filter((d) => d !== dx);
          const lost = v.notRead.map((k) => `${k === 'notes' ? t.notes : t.dr.diagnosis}: ${ct.notLoaded}`);
          const dot = highContrast ? '#000000' : i === 0 ? palette.techBlue : palette.softSteel;
          return (
            <View key={String(v.id)} style={{ flexDirection: 'row', gap: 14 }} accessible
              accessibilityLabel={[date(v.date), v.department, dx ? `${dx.code} ${dx.title}` : v.chief_complaint, `${t.ticket} ${v.ticket}`, ...lost].filter(Boolean).join(', ')}>
              <View style={{ alignItems: 'center' }}>
                <View style={{ width: 12, height: 12, borderRadius: 6, backgroundColor: dot, marginTop: 4 }} />
                <View style={{ width: 2, flex: 1, backgroundColor: palette.silverMist }} />
              </View>
              <View style={{ flex: 1, paddingBottom: 14, gap: 3 }}>
                <T size={13} color={palette.slate}>{[date(v.date), v.department].filter(Boolean).join(' · ')} · <T size={13} style={{ fontVariant: ['tabular-nums'] }} color={palette.slate}>{v.ticket}</T></T>
                <T size={15} weight="semibold" color={palette.nightNavy}>
                  {dx ? <><T size={15} weight="semibold" style={{ fontVariant: ['tabular-nums'] }} color={palette.nightNavy}>{dx.code}</T> {dx.title}</> : (v.chief_complaint ?? v.status.replace(/_/g, ' '))}
                </T>
                {dx && v.chief_complaint ? <T size={13} color={palette.slate}>{v.chief_complaint}</T> : null}
                {others.length ? <T size={13} color={palette.slate}>{others.map((d) => `${d.code} ${d.title}`).join(' · ')}</T> : null}
                {lost.map((x) => <T key={x} size={13} color={palette.danger}>{x}</T>)}
              </View>
            </View>
          );
        }) : <T size={14} color={palette.slate}>{t.noVisits}</T>}
      </View>
      {chart.visits.some((v) => v.notRead.length) ? <Button label={t.retry} variant="secondary" onPress={load} /> : null}
    </Section>
  );

  const trendCard = (
    <Section title={t.trends}>
      {trends.length ? trends.slice(0, 3).map((s) => <TrendChart key={s.name} name={s.name} pts={s.pts} />)
        : <T size={14} color={results ? palette.slate : palette.danger}>{results ? t.noResults : ct.notLoaded}</T>}
      {results ? null : <Button label={t.retry} variant="secondary" onPress={load} />}
    </Section>
  );

  const meds = (
    <Section title={t.medicines}>
      {orders?.length ? orders.map((m) => (
        <T key={m.orderId} size={14} color={palette.nightNavy}>
          <T size={14} weight="semibold" color={palette.nightNavy}>{m.medication ?? '—'}</T> · {mt.v[m.status] ?? m.status}
        </T>
      )) : <T size={14} color={orders ? palette.slate : palette.danger}>{orders ? t.noMedicines : ct.notLoaded}</T>}
      {orders ? null : <Button label={t.retry} variant="secondary" onPress={load} />}
    </Section>
  );

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: bg }}>
      <Stack.Screen options={{ title: t.patientChart }} />
      <Watermark size={tablet ? 560 : 280} />
      <ScrollView contentContainerStyle={{ padding: tablet ? 28 : 16, gap: 18, paddingBottom: 32 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: tablet ? 16 : 12 }}>
          <IconButton d={ICON.chevronLeft} label={t.dr.backToConsult} onPress={back} bg={palette.white} fg={palette.clinicalNavy} border={highContrast ? '#000000' : palette.silverMist} />
          <Avatar name={p.full_name} bg={palette.clinicalNavy} />
          <View style={{ flex: 1 }}>
            <T size={24} weight="bold" accessibilityRole="header" color={palette.nightNavy}>{p.full_name ?? t.patientChart}</T>
            {facts ? <T size={14} color={palette.slate}>{facts}</T> : null}
          </View>
        </View>
        {error ? <T size={14} accessibilityRole="alert" color={palette.danger}>{error}</T> : null}
        {tablet ? (
          <View style={{ flexDirection: 'row', gap: 14, alignItems: 'flex-start' }}>
            {visits}
            <View style={{ flex: 1, gap: 14 }}>{trendCard}{meds}</View>
          </View>
        ) : <>{visits}{trendCard}{meds}</>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, padding: 18, gap: 10 },
});
