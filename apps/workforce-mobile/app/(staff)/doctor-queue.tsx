import React, { useCallback, useEffect, useState } from 'react';
import { router, Stack } from 'expo-router';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PresencePill, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { getDoctorQueue, setSeat, startConsultation } from '../../src/staff/api';
import { usePresenceHeartbeat } from '../../src/staff/usePresenceHeartbeat';
import { acuityWord } from '../../src/staff/AcuityBadge';
import { useT } from '../../src/i18n/g8';
import { useSession } from '../../src/shell';
import { getVisit, type ConsultVisit } from '../../src/g8/api';
import { useConsultText } from '../../src/consult/text';
import { AcuityChip, ActionButton, ConsoleRail, ICON, Icon, StaffTabBar, T, useConsole } from '../../src/g8/console';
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
  const meta = (e: QueueEntry) => [e.chief_complaint, `${e.wait_minutes} ${d.min}`].filter(Boolean).join(' · ');
  const rowLabel = (e: QueueEntry) => `${t.ticket} ${e.ticket}, ${e.patient_name}, ${t.acuity} ${acuityWord(e.acuity)}, ${t.waitingMin} ${e.wait_minutes} ${t.minutes}`;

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
      { key: 'wards', label: d.wards, icon: ICON.bed, on: false, go: () => router.push('/(staff)/wards' as never) },
      { key: 'alerts', label: d.alerts, icon: ICON.bell, on: false, go: () => router.push('/(staff)/alerts' as never) },
      { key: 'me', label: d.me, icon: ICON.patients, on: false, go: () => router.push('/(staff)/profile' as never) },
    ];
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: highContrast ? '#FFF' : palette.glacier }} onTouchStart={onTouchStart}>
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
            {!data && !error ? <T size={14} color={c.sub}>{t8.loading}</T> : null}
            {data && entries.length === 0 ? <T size={15} color={c.sub}>{t.none}</T> : null}
            {entries.map((e) => {
              const on = e.id === selected;
              return (
                <Pressable key={e.id} onPress={() => setSelected(e.id)} accessibilityRole="button" accessibilityState={{ selected: on }}
                  accessibilityLabel={rowLabel(e)}
                  style={[styles.qRow, { borderColor: on ? c.selBorder : c.border, backgroundColor: on ? c.raised : 'transparent', borderWidth: on ? 2 : 1.5 }]}>
                  <AcuityChip acuity={e.acuity} word={acuityWord(e.acuity)} size={12} minWidth={54} />
                  <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                    <T size={15} weight="semibold" color={c.text}>{e.patient_name}</T>
                    <T size={13} color={c.sub}><T size={13} mono color={c.sub}>{e.ticket}</T>{e.chief_complaint ? ` · ${e.chief_complaint}` : ''}</T>
                  </View>
                  <T size={13} weight="semibold" color={c.muted}>{e.wait_minutes} {d.min}</T>
                </Pressable>
              );
            })}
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
    { key: 'wards', label: d.wards, icon: ICON.bed, on: false, go: () => router.push('/(staff)/wards' as never) },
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

  const [next, ...rest] = entries;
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
        {!data && !error ? <T size={15} color={c.sub} style={{ paddingHorizontal: 20 }}>{t8.loading}</T> : null}
        {data && entries.length === 0 ? <T size={16} color={c.sub} style={{ paddingHorizontal: 20 }}>{t.none}</T> : null}

        {next ? (
          <View style={[styles.ready, { backgroundColor: c.raised, borderColor: highContrast ? '#FFF' : palette.signalBlue }]}>
            <Pressable onPress={() => setSelected(next.id)} accessibilityRole="button" accessibilityLabel={rowLabel(next)} style={styles.readyMain}>
              <Icon d={ICON.pulse} size={24} color={c.text} />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={16} weight="bold" color={c.text}>{next.patient_name} {d.isReady}</T>
                <T size={14} color={c.muted}>{acuityWord(next.acuity)} · {d.waiting} {next.wait_minutes} {d.min}</T>
              </View>
            </Pressable>
            <Pressable onPress={() => start(next)} disabled={busy} accessibilityRole="button" accessibilityLabel={`${d.callInFor} ${next.patient_name}, ${t.ticket} ${next.ticket}`}
              style={[styles.callIn, { backgroundColor: highContrast ? '#FFF' : palette.glacier, opacity: busy ? 0.6 : 1 }]}>
              <T size={16} weight="bold" color={palette.nightNavy}>{d.callIn}</T>
            </Pressable>
          </View>
        ) : null}

        <View style={{ paddingHorizontal: 16, gap: 8 }} accessibilityRole="list" accessibilityLabel={`${t.waitingPatients}, ${entries.length}`}>
          {rest.map((e) => (
            <Pressable key={e.id} onPress={() => setSelected(e.id)} accessibilityRole="button" accessibilityLabel={rowLabel(e)}
              style={[styles.pRow, { backgroundColor: c.panel, borderWidth: highContrast ? 1 : 0, borderColor: '#FFF' }]}>
              <AcuityChip acuity={e.acuity} word={acuityWord(e.acuity)} minWidth={58} />
              <View style={{ flex: 1, gap: 2 }}>
                <T size={16} weight="semibold" color={c.text}>{e.patient_name}</T>
                <T size={14} color={c.sub}><T size={14} mono color={c.sub}>{e.ticket}</T> · {meta(e)}</T>
              </View>
              <Icon d={ICON.chevronRight} size={20} color={highContrast ? '#FFF' : palette.steelGrey} strokeWidth={2} />
            </Pressable>
          ))}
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
  qRow: { minHeight: minTarget, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', gap: 12, alignItems: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, alignItems: 'center' },
  ready: { marginHorizontal: 16, marginTop: 6, marginBottom: 14, borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', gap: 12, alignItems: 'center' },
  readyMain: { flex: 1, flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: minTarget },
  readyIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  callIn: { minHeight: minTarget, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center' },
  pRow: { minHeight: minTarget, borderRadius: 18, padding: 14, flexDirection: 'row', gap: 12, alignItems: 'center' },
  phoneActions: { flexDirection: 'row', gap: 8, paddingHorizontal: 16, paddingTop: 8, paddingBottom: 16 },
  third: { flex: 1, paddingHorizontal: 6, minHeight: 54, borderRadius: 16 },
});
