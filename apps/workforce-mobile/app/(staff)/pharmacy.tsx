/**
 * Pharmacy console in the doctor layout (PharmacyPhone / tablet side-by-side): eyebrow header,
 * to-dispense rows, stock shortcut.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { router, Stack } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Badge, ListRow, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors } from '../../src/theme';
import { useT } from '../../src/i18n/orders';
import { listPrescriptions, type Prescription } from '../../src/orders/api';
import { RxPanel } from '../../src/orders/RxPanel';
import { pharmacyError } from '../../src/pharmacy/text';
import { useSession } from '../../src/shell/session';
import { namer } from '../../src/drawn/wire/pharmacy/kit';
import { T, useConsole } from '../../src/doctor/console';


export default function Pharmacy() {
  const t = useT();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const c = useConsole();
  const { highContrast, palette, language } = useA11y();
  const [rx, setRx] = useState<Prescription[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  // An order carries the code of its medicine; the name comes from the hospital's list.
  const session = useSession();
  const [nameOf, setNameOf] = useState<((code: unknown) => string) | null>(null);
  useEffect(() => {
    let live = true;
    namer({ desk: session.role ?? '', lang: language === 'fr' ? 'fr' : 'en', userId: String(session.id ?? '') }).then((f) => { if (live) setNameOf(() => f); }, () => undefined);
    return () => { live = false; };
  }, [language, session.role, session.id]);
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
              ...(nameOf && r.items[0]?.medicine ? [{ label: t.medicine, value: nameOf(r.items[0].medicine) }] : []),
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

  const headerScreen = <Stack.Screen options={{ title: '' }} />;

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
        <View style={[styles.side, { backgroundColor: c.panel }]}>
          {eyebrowTitle(26, 28)}
          <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingBottom: space(6), gap: 12 }}>
            {err}
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              {(['all', 'pending', 'dispensed'] as const).map((f) => {
                const on = filter === f;
                return (
                  <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="button" accessibilityState={{ selected: on }}
                    style={{ minHeight: minTarget, paddingHorizontal: 14, borderRadius: 10, borderWidth: on ? 2 : 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white, justifyContent: 'center' }}>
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
                  style={{ minHeight: minTarget, paddingHorizontal: 14, borderRadius: 10, borderWidth: on ? 2 : 1, borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white, justifyContent: 'center' }}>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  side: { width: '34%', minWidth: 300, maxWidth: 380 },
  detailPane: { flex: 1, minWidth: 0 },
});
