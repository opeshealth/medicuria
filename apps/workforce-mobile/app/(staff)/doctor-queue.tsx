import React, { useCallback, useEffect, useState } from 'react';
import { router, Stack } from 'expo-router';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ListRow, PresencePill, RowAction, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { getDoctorQueue, setSeat, startConsultation } from '../../src/staff/api';
import { usePresenceHeartbeat } from '../../src/staff/usePresenceHeartbeat';
import { acuityWord } from '../../src/staff/AcuityBadge';
import { useT } from '../../src/i18n/g8';
import { useSession } from '../../src/shell';
import { getVisit, type ConsultVisit } from '../../src/g8/api';
import { useConsultText } from '../../src/consult/text';
import { AcuityChip, ActionButton, ConsoleRail, ICON, StaffTabBar, T, useConsole } from '../../src/g8/console';
import {
  FigurePanelDark, FigureVitalsLight, PatientHeaderDark, PatientHeaderLight, PreConsultDark, PreConsultLight,
} from '../../src/g8/patientView';
import type { DoctorQueueResponse, QueueEntry } from '../../src/staff/types';

type Focus = 'lab' | 'img' | 'rx' | undefined;

export default function DoctorQueue() {
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, highContrast } = useA11y();
  const c = useConsole();
  const t8 = useT();
  const t = t8.dq;
  const d = t8.dr;
  const ct = useConsultText();
  const session = useSession();
  const { onTouchStart } = usePresenceHeartbeat(true);
  const [data, setData] = useState<DoctorQueueResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [visit, setVisit] = useState<ConsultVisit | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await getDoctorQueue());
      setError(null);
    } catch {
      setError(t.loadErr);
    }
  }, [t]);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  // Tablet: the detail pane always shows someone (first in the queue until the doctor picks).
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    if (tablet && !selected && data?.entries.length) setSelected(data.entries[0].id);
  }, [tablet, selected, data]);

  // Full visit (sex, age, vitals, pre-consult) for the selected patient: existing GET /queue/{id}.
  useEffect(() => {
    let live = true;
// eslint-disable-next-line react-hooks/set-state-in-effect
    setVisit(null);
    if (selected) getVisit(selected).then((v) => { if (live) setVisit(v); }).catch(() => undefined);
    return () => { live = false; };
  }, [selected]);

  const onSeat = data ? data.presence.seat === 'seated' || data.presence.state === 'on_seat' || data.presence.state === 'in_consultation' : false;

  async function toggleSeat() {
    setBusy(true);
    try {
      const r = await setSeat(onSeat ? 'stepped_out' : 'seated');
      setData((x) => (x ? { ...x, presence: r.presence, room: r.rooms[0] ?? x.room } : x));
      AccessibilityInfo.announceForAccessibility(`${t.status}: ${r.presence.label}.`);
    } catch {
      setError(t.seatErr);
    } finally {
      setBusy(false);
    }
  }

  async function start(entry: QueueEntry, focus?: Focus) {
    setBusy(true);
    try {
      await startConsultation(entry.id);
      router.push({ pathname: '/(staff)/consult/[id]', params: focus ? { id: String(entry.id), focus } : { id: String(entry.id) } } as never);
      AccessibilityInfo.announceForAccessibility(`${t.started} ${entry.ticket}.`);
      await load();
    } catch {
      setError(t.startErr);
    } finally {
      setBusy(false);
    }
  }

  const entries = data?.entries ?? [];
  const entry = entries.find((e) => e.id === selected) ?? null;
  const roomLine = [data?.room?.name, data?.room?.door ? `${t.room} ${data.room.door}` : null].filter(Boolean).join(' · ');
  const rowLabel = (e: QueueEntry) => `${t.ticket} ${e.ticket}, ${e.patient_name}, ${t.acuity} ${acuityWord(e.acuity)}, ${t.waitingMin} ${e.wait_minutes} ${t.minutes}`;

  // One strip per patient (shared ListRow): acuity, name, ticket, complaint and wait as labelled values.
  const queueRow = (e: QueueEntry, open: () => void, action?: React.ReactNode) => (
    <ListRow key={e.id} onPress={open} accessibilityLabel={rowLabel(e)} title={e.patient_name}
      leading={<AcuityChip acuity={e.acuity} word={acuityWord(e.acuity)} size={12} minWidth={54} />}
      values={[
        { label: t.ticket, value: e.ticket },
        ...(e.chief_complaint ? [{ label: t8.presenting_complaint, value: e.chief_complaint }] : []),
        { label: t.waitingMin, value: `${e.wait_minutes} ${d.min}` },
      ]}
      actions={action} />
  );

  const errorLine = error ? <T size={14} weight="semibold" accessibilityRole="alert" color={tablet ? palette.danger : c.accent}>{t8.error}: {error}</T> : null;

  const statusRow = data ? (
    <View style={styles.statusRow}>
      <PresencePill state={data.presence.state} label={data.presence.label} />
      <Pressable onPress={toggleSeat} disabled={busy} accessibilityRole="button" accessibilityLabel={onSeat ? t.stepOutA11y : t.atDeskA11y}
        accessibilityState={{ disabled: busy, busy }}
        style={[styles.seatBtn, { borderColor: c.border, backgroundColor: onSeat ? 'transparent' : c.primary, opacity: busy ? 0.6 : 1 }]}>
        <T size={14} weight="semibold" color={onSeat ? c.text : c.onPrimary}>{onSeat ? t.stepOut : t.atDesk}</T>
      </Pressable>
    </View>
  ) : null;

  const header = <Stack.Screen options={{
    headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false, headerTitle: '',
  }} />;

  // ---------------- tablet: rail + queue column + light detail ----------------
  if (tablet) {
    const rail = [
      { key: 'queue', label: d.queue, icon: ICON.queue, on: true, go: () => undefined },
      { key: 'alerts', label: d.alerts, icon: ICON.bell, on: false, go: () => router.push('/(staff)/alerts' as never) },
      { key: 'me', label: d.me, icon: ICON.patients, on: false, go: () => router.push('/(staff)/profile' as never) },
    ];
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: highContrast ? palette.white : palette.glacier }} onTouchStart={onTouchStart}>
        {header}
        <ConsoleRail items={rail} label={d.doctorNav} />

        <View accessibilityLabel={d.queueRegion} style={[styles.queueCol, { width: Math.min(340, Math.round(width * 0.3)), backgroundColor: c.panel }]}>
          <View style={{ paddingHorizontal: 20, paddingTop: 28, paddingBottom: 14, gap: 4 }}>
            {roomLine ? <T size={13} weight="semibold" color={c.accent}>{roomLine}</T> : null}
            <T size={26} weight="bold" color={c.text} accessibilityRole="header">
              {d.myQueue} <T size={26} weight="medium" color={c.sub}>· {entries.length}</T>
            </T>
            {statusRow}
          </View>
          <ScrollView contentContainerStyle={{ paddingHorizontal: 12, gap: 8, paddingBottom: space(6) }}
            accessibilityRole="list" accessibilityLabel={`${t.waitingPatients}, ${entries.length}`}>
            {!data && !error ? <StateView kind="loading" message={t8.loading} /> : null}
            {data && entries.length === 0 ? <StateView kind="empty" message={t.none} /> : null}
            {entries.map((e) => queueRow(e, () => setSelected(e.id)))}
          </ScrollView>
        </View>

        <View style={{ flex: 1 }}>
          <Watermark size={560} />
          <ScrollView contentContainerStyle={{ padding: 28, paddingBottom: 24, gap: 18 }}>
            {errorLine}
            {entry && visit ? (
              <>
                <PatientHeaderLight visit={visit} t={t8} />
                <FigureVitalsLight visit={visit} t={t8} />
                <PreConsultLight visit={visit} t={t8} />
                <View style={styles.actions}>
                  <ActionButton label={d.orderLab} d={ICON.lab} disabled={busy} a11yLabel={`${d.orderLab}, ${t.startFor} ${entry.ticket}`} onPress={() => start(entry, 'lab')} />
                  <ActionButton label={ct.orderImaging} d={ICON.lab} disabled={busy} a11yLabel={`${ct.orderImaging}, ${t.startFor} ${entry.ticket}`} onPress={() => start(entry, 'img')} />
                  <ActionButton label={d.prescribe} d={ICON.pill} disabled={busy} a11yLabel={`${d.prescribe}, ${t.startFor} ${entry.ticket}`} onPress={() => start(entry, 'rx')} />
                  {visit.patient?.id != null ? (
                    <ActionButton label={d.openChart} d={ICON.note} a11yLabel={`${d.openChart}, ${visit.patient.full_name ?? ''}`}
                      onPress={() => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: String(visit.patient!.id) } } as never)} />
                  ) : null}
                  <ActionButton label={t.start} kind="primary" disabled={busy} a11yLabel={`${t.startFor} ${entry.ticket}`} style={{ marginLeft: 'auto' }} onPress={() => start(entry)} />
                </View>
              </>
            ) : entry ? <T size={16} color={palette.slate}>{t8.loading}</T> : <T size={16} color={palette.slate}>{t.pick}</T>}
          </ScrollView>
        </View>
      </View>
    );
  }

  // ---------------- phone: dark console ----------------
  const tabs = [
    { key: 'queue', label: d.queue, icon: ICON.queue, on: true, go: () => setSelected(null) },
    { key: 'alerts', label: d.alerts, icon: ICON.bell, on: false, go: () => router.push('/(staff)/alerts' as never) },
    { key: 'me', label: d.me, icon: ICON.patients, on: false, go: () => router.push('/(staff)/profile' as never) },
  ];
  const tabBar = <StaffTabBar items={tabs} label={d.mainNav} />;

  if (entry) {
    return (
      <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }} onTouchStart={onTouchStart}>
        {header}
        <Watermark size={280} />
        <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 8, gap: 12, paddingBottom: space(4) }}>
          {errorLine}
          {visit ? (
            <>
              <PatientHeaderDark visit={visit} t={t8} onBack={() => setSelected(null)} backLabel={t.backListA11y} />
              <FigurePanelDark visit={visit} t={t8} />
              <PreConsultDark visit={visit} t={t8} />
            </>
          ) : <T size={16} color={c.sub}>{t8.loading}</T>}
        </ScrollView>
        <View style={styles.phoneActions}>
          <ActionButton kind="dark" label={d.orderLab} disabled={busy} style={styles.third} a11yLabel={`${d.orderLab}, ${t.startFor} ${entry.ticket}`} onPress={() => start(entry, 'lab')} />
          <ActionButton kind="dark" label={ct.orderImaging} disabled={busy} style={styles.third} a11yLabel={`${ct.orderImaging}, ${t.startFor} ${entry.ticket}`} onPress={() => start(entry, 'img')} />
          <ActionButton kind="dark" label={d.prescribe} disabled={busy} style={styles.third} a11yLabel={`${d.prescribe}, ${t.startFor} ${entry.ticket}`} onPress={() => start(entry, 'rx')} />
          <ActionButton kind="primary" label={d.startConsult} disabled={busy} style={styles.third} a11yLabel={`${t.startFor} ${entry.ticket}`} onPress={() => start(entry)} />
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.bg }} onTouchStart={onTouchStart}>
      {header}
      <Watermark size={280} />
      <ScrollView contentContainerStyle={{ paddingBottom: space(6) }}>
        <View style={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: 12, gap: 4 }}>
          <T size={14} weight="semibold" color={c.accent}>{[session.name ? `${d.dr} ${session.name}` : null, roomLine || null].filter(Boolean).join(' · ')}</T>
          <T size={32} weight="bold" color={c.text} accessibilityRole="header" style={{ letterSpacing: -0.6 }}>{d.myQueue}</T>
          {statusRow}
        </View>
        <View style={{ paddingHorizontal: 16, gap: 8 }}>{errorLine}</View>
        <View style={{ paddingHorizontal: 16, gap: 8 }} accessibilityRole="list" accessibilityLabel={`${t.waitingPatients}, ${entries.length}`}>
          {!data && !error ? <StateView kind="loading" message={t8.loading} /> : null}
          {data && entries.length === 0 ? <StateView kind="empty" message={t.none} /> : null}
          {entries.map((e, i) => queueRow(e, () => setSelected(e.id), i === 0
            ? <RowAction label={d.callIn} icon="arrowRight" tone="primary" disabled={busy}
                accessibilityLabel={`${d.callInFor} ${e.patient_name}, ${t.ticket} ${e.ticket}`} onPress={() => start(e)} />
            : undefined))}
        </View>
      </ScrollView>
      {tabBar}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  queueCol: {},
  statusRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space(2), marginTop: space(2) },
  seatBtn: { minHeight: minTarget, borderRadius: 12, borderWidth: 1, paddingHorizontal: 14, justifyContent: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  phoneActions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  third: { flex: 1, paddingHorizontal: 6, minHeight: 54, borderRadius: 16 },
});
