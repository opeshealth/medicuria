/** Nurse worklist in the doctor console layout (NursePhone / NurseTablet): eyebrow header, duty toggle,
 *  next-patient hero card, acuity rows, and the same bottom home buttons / tablet rail as the doctor. */
import React, { useCallback, useEffect, useState } from 'react';
import { router, Stack, useFocusEffect } from 'expo-router';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListRow, RowAction, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { getWorklist, type WorkItem } from '../../src/g5/api';
import { VitalsForm } from '../../src/g5/VitalsForm';
import { ArrivalsCard } from '../../src/g5/ArrivalsCard';
import { getMyShifts, setDuty, type Duty } from '../../src/g9/api';
import { FEATURE_READY } from '../../src/medicuria/features';
import { useT as useG9T } from '../../src/i18n/g9';
import { useT } from '../../src/i18n/g5';
import { useT as useT8 } from '../../src/i18n/g8';
import { useSession } from '../../src/shell';
import { triageVisit } from '../../src/staff/api';
import {
  AcuityChip, ICON, T, useConsole,
} from '../../src/g8/console';
import { PatientHeaderDark, PreConsultDark } from '../../src/g8/patientView';

/** A patient without a priority is seen before one known to be routine. */
const RANK = { emergency: 0, very_urgent: 1, urgent: 2, normal: 4 } as const;
const rankOf = (w: WorkItem) => (w.priority ? RANK[w.priority] : 3);
const NOT_SET = { en: 'Not set yet', fr: 'Pas encore fixée' };
const ACUITY_OF: Record<NonNullable<WorkItem['priority']>, 'red' | 'orange' | 'yellow' | 'green'> = {
  emergency: 'red', very_urgent: 'orange', urgent: 'yellow', normal: 'green',
};
const mins = (iso: string | null) => (iso ? Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000)) : 0);

export default function TriageWorklist() {
  const t = useT();
  const t8 = useT8();
  const t9 = useG9T();
  const rail = t.rail;
  const c = useConsole();
  const { highContrast, palette, language } = useA11y();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const session = useSession();
  const [items, setItems] = useState<WorkItem[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [duty, setDutyState] = useState<Duty | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await getWorklist();
      list.sort((a, b) => rankOf(a) - rankOf(b) || mins(b.joined_at) - mins(a.joined_at));
      setItems(list);
      setError(null);
    } catch {
      setError(t.loadError);
    }
  }, [t]);

  const loadDuty = useCallback(async () => {
    try { setDutyState((await getMyShifts()).duty ?? null); } catch { /* worklist keeps working without duty */ }
  }, []);

  useFocusEffect(useCallback(() => { load(); loadDuty(); }, [load, loadDuty]));
  useEffect(() => { const h = setInterval(load, 30_000); return () => clearInterval(h); }, [load]);

  // Tablet: the detail pane always shows someone (first waiting until the nurse picks).
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    if (tablet && !selected && items?.length) setSelected(items[0].id);
  }, [tablet, selected, items]);

  // Name, sex, age and reason of the selected patient, from their line in the list.
  const chosen = items?.find((w) => w.id === selected);
  const visit = chosen ? triageVisit(chosen) : null;

  async function toggleDuty() {
    if (!duty) return;
    setBusy(true);
    try {
      const newState = await setDuty(!duty.on_duty);
      setDutyState(newState);
      AccessibilityInfo.announceForAccessibility(`${newState.on_duty ? t9.onDuty : t9.offDuty}.`);
    } catch {
      setError(t.loadError);
    } finally {
      setBusy(false);
    }
  }

  function open(w: WorkItem) {
    if (tablet) setSelected(w.id);
    else router.push({ pathname: '/(staff)/vitals/[id]', params: { id: String(w.id) } });
  }

  const list = items ?? [];
  const priorityWord = (w: WorkItem) => (w.priority ? t.priority[w.priority] : NOT_SET[language === 'fr' ? 'fr' : 'en']);
  const rowLabel = (w: WorkItem) => `${t.openVitals}: ${[w.ticket, w.patient_name].filter(Boolean).join(', ')}, ${priorityWord(w)}, ${mins(w.joined_at)} ${t.min} ${t.waiting}`;

  // One strip per patient (shared ListRow): priority, name, ticket, department, complaint and wait as labelled values.
  const triageRow = (w: WorkItem, onOpen: () => void, action?: React.ReactNode) => (
    <ListRow key={w.id} onPress={onOpen} accessibilityLabel={rowLabel(w)} title={w.patient_name}
      leading={<AcuityChip acuity={w.priority ? ACUITY_OF[w.priority] : null} word={priorityWord(w)} size={12} minWidth={54} />}
      values={[
        ...(w.ticket ? [{ label: t8.ticket, value: w.ticket }] : []),
        ...(w.department ?? w.visit_type ? [{ label: t.department, value: String(w.department ?? w.visit_type) }] : []),
        ...(w.chief_complaint ? [{ label: t.complaint, value: w.chief_complaint }] : []),
        { label: t.waiting, value: `${mins(w.joined_at)} ${t.min}` },
      ]}
      actions={action} />
  );

  const errorLine = error ? (
    <T size={14} weight="semibold" accessibilityRole="alert" color={c.accent}>{t.loadError}</T>
  ) : null;

  const onDuty = duty?.on_duty ?? false;
  const statusRow = (
    <View style={styles.statusRow}>
      {duty ? <View accessible accessibilityLabel={onDuty ? t9.onDuty : t9.offDuty} style={[styles.dutyPill, { backgroundColor: c.panel, borderColor: c.border }]}>
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
          style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: onDuty ? c.accent : c.sub, opacity: onDuty ? 1 : 0.4 }} />
        <T size={14} weight="semibold" color={c.text}>{onDuty ? t9.onDuty : t9.offDuty}</T>
      </View> : null}
      {/* Hidden: setDuty ends in notYet() (attendance is recorded at the gate). */}
      {FEATURE_READY.dutyToggle ? (
      <Pressable onPress={toggleDuty} disabled={busy || !duty} accessibilityRole="button"
        accessibilityLabel={onDuty ? t9.clockOut : t9.clockIn}
        accessibilityState={{ disabled: busy || !duty, busy }}
        style={[styles.pillBtn, { borderColor: c.border, backgroundColor: onDuty ? 'transparent' : c.primary, opacity: busy ? 0.6 : 1 }]}>
        <T size={14} weight="semibold" color={onDuty ? c.text : c.onPrimary}>{onDuty ? t9.clockOut : t9.clockIn}</T>
      </Pressable>
      ) : null}
    </View>
  );

  const header = <Stack.Screen options={{ title: '' }} />;

  // ---------------- tablet: rail + worklist column + vitals detail ----------------
  if (tablet) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: highContrast ? palette.white : palette.glacier }}>
        {header}
        <View accessibilityLabel={t.nurseNav} style={[styles.queueCol, { width: Math.min(340, Math.round(width * 0.3)), backgroundColor: c.panel }]}>
          <View style={{ paddingHorizontal: 20, paddingTop: 28, paddingBottom: 14, gap: 4 }}>
            <T size={13} weight="semibold" color={c.accent}>{t.station}</T>
            <T size={26} weight="bold" color={c.text} accessibilityRole="header">
              {t.triageTitle} <T size={26} weight="medium" color={c.sub}>· {list.length}</T>
            </T>
            {statusRow}
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingBottom: space(6) }}
            accessibilityRole="list" accessibilityLabel={`${t.triageTitle}, ${list.length}`}>
            {errorLine}
            {FEATURE_READY.triageArrivals ? <ArrivalsCard /> : null}
            {!items && !error ? <StateView kind="loading" message={t8.loading} /> : null}
            {items && !list.length ? <StateView kind="empty" message={t.empty} /> : null}
            {list.map((w) => triageRow(w, () => setSelected(w.id)))}
          </ScrollView>
        </View>
        <View style={styles.detailPane}>
          <Watermark size={560} />
          <ScrollView contentContainerStyle={{ padding: 28, paddingBottom: 24, gap: 18 }}>
            {selected ? (
              <>
                {visit ? <PatientHeaderDark visit={visit} t={t8} onBack={() => setSelected(null)} backLabel={t8.dq.backList} /> : null}
                {/* One form per patient (key): figures typed for one never stay on screen for the next. */}
                <VitalsForm key={selected} id={selected} onSaved={() => { setTimeout(() => setSelected((now) => (now === selected ? null : now)), 1500); load(); }} />
              </>
            ) : <T size={16} color={c.sub}>{t.pickPatient}</T>}
          </ScrollView>
        </View>
      </View>
    );
  }

  // ---------------- phone: doctor console shell ----------------

  if (selected) {
    return (
      <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
        {header}
        <Watermark size={280} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 12, paddingBottom: space(4) }}>
          {errorLine}
          {visit ? (
            <>
              <PatientHeaderDark visit={visit} t={t8} onBack={() => setSelected(null)} backLabel={t8.dq.backListA11y} />
              <PreConsultDark visit={visit} t={t8} editable />
            </>
          ) : null}
          <VitalsForm key={selected} id={selected} onSaved={() => { setSelected(null); load(); }} />
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }}>
      {header}
      <Watermark size={280} />
      <ScrollView contentContainerStyle={{ paddingBottom: space(6) }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 4 }}>
          <T size={14} weight="semibold" color={c.accent}>{[t.station, session.name].filter(Boolean).join(' · ')}</T>
          <T size={32} weight="bold" color={c.text} accessibilityRole="header" style={{ letterSpacing: -0.6 }}>{t.triageTitle}</T>
          {statusRow}
        </View>
        <View style={{ paddingHorizontal: 16, gap: 8 }}>{errorLine}</View>
        {FEATURE_READY.triageArrivals ? <View style={{ paddingHorizontal: 16, paddingBottom: 12 }}><ArrivalsCard /></View> : null}
        <View style={{ paddingHorizontal: 16, gap: 8 }} accessibilityRole="list" accessibilityLabel={`${t.triageTitle}, ${list.length}`}>
          {!items && !error ? <StateView kind="loading" message={t8.loading} /> : null}
          {items && !list.length ? <StateView kind="empty" message={t.empty} /> : null}
          {list.map((w, i) => triageRow(w, () => open(w), i === 0
            ? <RowAction label={t.openVitals} icon="pulse" tone="primary" disabled={busy}
                accessibilityLabel={rowLabel(w)} onPress={() => open(w)} />
            : undefined))}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  queueCol: {},
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2), marginTop: space(2) },
  dutyPill: { borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, paddingVertical: 13, flexDirection: 'row', alignItems: 'center', gap: 8 },
  pillBtn: { minHeight: minTarget, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 8 },
  detailPane: { flex: 1, padding: 28, minWidth: 0 },
});
