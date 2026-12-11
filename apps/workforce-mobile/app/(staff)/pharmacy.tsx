/**
 * Pharmacy console in the doctor layout (PharmacyPhone / tablet side-by-side): eyebrow header,
 * to-dispense rows, stock shortcut, and the same bottom home buttons / tablet rail with its own items.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, ListRow, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors } from '../../src/theme';
import { useT } from '../../src/i18n/g6';
import { listPrescriptions, type Prescription } from '../../src/g6/api';
import { RxPanel } from '../../src/g6/RxPanel';
import { pharmacyError } from '../../src/pharmacy/text';
import { ConsoleRail, ICON, StaffTabBar, T, useConsole, type Tab } from '../../src/g8/console';


export default function Pharmacy() {
  const t = useT();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const c = useConsole();
  const { highContrast, palette, language } = useA11y();
  const [rx, setRx] = useState<Prescription[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'all' | 'pending' | 'dispensed'>('all');

  const load = useCallback(async () => {
    try { setRx(await listPrescriptions()); setError(null); } catch (e) { setError(`${t.loadError} ${pharmacyError(e, language === 'fr' ? 'fr' : 'en')}`); }
  }, [t.loadError, language]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);

  const filtered = (rx ?? []).filter((r) => {
    if (filter === 'all') return true;
    const dispensed = r.status === 'dispensed';
    return filter === 'dispensed' ? dispensed : !dispensed;
  });

  // Tablet keeps a prescription open so the detail pane is never empty.
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (tablet && !selected && rx?.length) setSelected(rx[0].number); }, [tablet, selected, rx]);

  const open = (n: string) => (tablet ? setSelected(n) : router.push(`/(staff)/pharmacy/${encodeURIComponent(n)}` as never));

  const rowLabel = (r: Prescription) => {
    const n = r.items.length;
    return `${r.patient.name ?? ''}, ${r.ticket ? `${t.ticket} ${r.ticket}, ` : ''}${n} ${n === 1 ? t.item : t.items}, ${r.prescriber ?? ''}${r.payment_cleared == null ? '' : `, ${r.payment_cleared ? t.paid : t.notPaid}`}`;
  };

  // To-dispense rows (dark card, doctor pRow pattern).
  const list = (
    <View style={{ gap: 8 }} accessibilityRole="list" accessibilityLabel={`${t.toDispense}, ${rx?.length ?? 0}`}>
      {!rx && !error ? <StateView kind="loading" /> : null}
      {rx && !filtered.length ? <StateView kind="empty" message={t.none} /> : null}
      {filtered.map((r) => {
        const n = r.items.length;
        const pay = r.payment_cleared;
        return (
          <ListRow key={r.number} onPress={() => open(r.number)} accessibilityLabel={rowLabel(r)} title={r.patient.name ?? r.number}
            values={[
              ...(r.ticket ? [{ label: t.ticket, value: r.ticket }] : []),
              { label: t.items, value: String(n) },
              ...(r.prescriber ? [{ label: t.prescriber, value: r.prescriber }] : []),
            ]}>
            {pay == null ? null : <Badge tone={pay ? 'success' : 'warning'} label={pay ? t.paid : t.notPaid} />}
          </ListRow>
        );
      })}
    </View>
  );

  const err = error ? <T size={14} weight="semibold" accessibilityRole="alert" color={c.accent}>{error}</T> : null;

  const tabs: Tab[] = [
    { label: t.pharmacyTitle, icon: ICON.pill, on: true, go: () => undefined },
    { label: t.rail.alerts, icon: ICON.bell, on: false, go: () => router.push('/(staff)/alerts' as never) },
    { label: t.rail.me, icon: ICON.patients, on: false, go: () => router.push('/(staff)/profile' as never) },
  ];
  const headerScreen = <Stack.Screen options={{
    headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerTitle: '',
  }} />;

  const eyebrowTitle = (size: number, pad: number) => (
    <View style={{ paddingHorizontal: 20, paddingTop: pad, paddingBottom: 12, gap: 4 }}>
      <T size={size === 32 ? 14 : 13} weight="semibold" color={c.accent}>{t.pharmacyTitle}</T>
      <T size={size} weight="bold" color={c.text} accessibilityRole="header" style={{ letterSpacing: -0.6 }}>
        {t.toDispense} <T size={size} weight="medium" color={c.sub}>· {filtered.length}</T>
      </T>
    </View>
  );

  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: highContrast ? colors.white : colors.glacier }}>
        {headerScreen}
        <ConsoleRail items={tabs} label={t.pharmacyTitle} />
        <View style={[styles.side, { backgroundColor: c.panel }]}>
          {eyebrowTitle(26, 28)}
          <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: space(6), gap: 12 }}>
            {err}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {(['all', 'pending', 'dispensed'] as const).map((f) => {
                const on = filter === f;
                return (
                  <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="button" accessibilityState={{ selected: on }}
                    style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: on ? 2 : 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white, justifyContent: 'center' }}>
                    <T size={13} variant="caption" weight={on ? 'bold' : 'regular'} color={on ? palette.techBlue : palette.clinicalNavy}>
                      {f === 'all' ? t.filterAll : f === 'pending' ? t.filterPending : t.filterDispensed}
                    </T>
                  </Pressable>
                );
              })}
            </View>
            {list}
          </ScrollView>
        </View>
        <View style={styles.detailPane}>
          <Watermark size={560} />
          <ScrollView contentContainerStyle={{ padding: 28 }}>
            {selected ? <RxPanel key={selected} number={selected} onChanged={load} /> : <T size={16} color={c.sub}>{t.selectRx}</T>}
          </ScrollView>
        </View>
      </View>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {headerScreen}
      <Watermark size={280} />
      <ScrollView contentContainerStyle={{ paddingBottom: space(6) }}>
        {eyebrowTitle(32, 8)}
        <View style={{ paddingHorizontal: 16, gap: 10 }}>
          {err}
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            {(['all', 'pending', 'dispensed'] as const).map((f) => {
              const on = filter === f;
              return (
                <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  style={{ minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: on ? 2 : 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white, justifyContent: 'center' }}>
                  <T size={13} variant="caption" weight={on ? 'bold' : 'regular'} color={on ? palette.techBlue : palette.clinicalNavy}>
                    {f === 'all' ? t.filterAll : f === 'pending' ? t.filterPending : t.filterDispensed}
                  </T>
                </Pressable>
              );
            })}
          </View>
          {list}
        </View>
      </ScrollView>
      <StaffTabBar items={tabs} label={t.pharmacyTitle} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  side: { width: '34%', minWidth: 300, maxWidth: 380 },
  rx: { minHeight: minTarget, borderRadius: 18, padding: 14, flexDirection: 'row', alignItems: 'center', gap: 10 },
  payDot: { width: 8, height: 8, borderRadius: 4 },
  link: { minHeight: minTarget, borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, alignSelf: 'flex-start' },
  detailPane: { flex: 1, minWidth: 0 },
});
