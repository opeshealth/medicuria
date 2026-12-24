/** Consultation rooms and their queues, for the nurse who balances them. */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Button, PresencePill, StateView, Watermark } from '../../src/components';
import { errorText } from '../../src/consult/text';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, colors, type as typeScale } from '../../src/theme';
import { errorMessage, getRooms, transfer } from '../../src/staff/api';
import { ApiError } from '../../src/api/client';
import type { RoomCard, TransferRecord, WaitingPatient } from '../../src/staff/types';
import { AcuityBadge, acuityWord } from '../../src/staff/AcuityBadge';
import { useSession } from '../../src/shell';
import { useT } from '../../src/i18n/triage';
import { getDepartments, type Department } from '../../src/triage/api';

import { Icon as PathIcon } from '../../src/triage/icons';
import { deptIconPath } from '../../src/icons/departments';
import { Choices } from '../../src/triage/ui';
import { showTime } from '../../src/drawn/wire/util';

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k: string) => v[k] ?? '');
/** The hospital does not tell the phone whether the doctor is at the desk: say so, never that the doctor is absent. */
const UNKNOWN_DESK = { en: 'It is not known here whether a doctor is at this desk.', fr: 'On ne sait pas ici si un médecin est à ce poste.' };
const initials = (n: string) => n.replace(/^(dr\.?|doctor)\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

export default function NurseRooms() {
  const t = useT();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const { palette, speak, haptic, readAloud, highContrast, textScale, language } = useA11y();
  const session = useSession();
  const params = useLocalSearchParams<{ department_id?: string }>();
  const [depts, setDepts] = useState<Department[]>([]);
  const [chosen, setChosen] = useState<string[]>([]);
  // department_id (uuid) is required by GET /triage/rooms; from the route param, else chosen here.
  const departmentId = params.department_id ?? chosen[0];
  const [rooms, setRooms] = useState<RoomCard[] | null>(null);
  // Recent transfers are kept client-side for this session (no server list).
  const [moves, setMoves] = useState<TransferRecord[]>([]);
  const [picked, setPicked] = useState<WaitingPatient | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [deptError, setDeptError] = useState<string | null>(null);
  const loadDepts = useCallback(() => getDepartments().then((d) => { setDepts(d); setDeptError(null); }, (e) => setDeptError(errorText(e, language))), [language]);
  useEffect(() => { void loadDepts(); }, [loadDepts]);

  const load = useCallback(async () => {
    if (!departmentId) return;
    try {
      setRooms(await getRooms(departmentId));
      setError(null);
    } catch {
      setError(t.roomsError);
    }
  }, [departmentId, t.roomsError]);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const h = setInterval(load, 30_000);
    return () => clearInterval(h);
  }, [load]);

  const maxWaiting = Math.max(6, ...(rooms?.map((r) => r.waitingCount) ?? [0]));
  const deptName = depts.find((d) => d.id === departmentId)?.name;
  const busiestRoom = rooms && rooms.length ? rooms.reduce((a, b) => (a.waitingCount >= b.waitingCount ? a : b)) : null;
  const line = highContrast ? colors.ink : palette.silverMist;

  async function move(room: RoomCard) {
    if (!picked) return;
    setBusy(true);
    try {
      await transfer(picked.id, room.id);
      const fromRoom = rooms?.find((r) => r.waiting.some((w) => w.id === picked.id));
      setMoves((m) => [{ id: Date.now(), ticket: picked.ticket, from_room: fromRoom?.name ?? fromRoom?.door ?? '?', to_room: room.name ?? room.door ?? '?', at: new Date().toISOString() }, ...m].slice(0, 20));
      const msg = `${fill(t.moved, { t: picked.ticket, r: room.door ?? room.name })}${room.doctor ? `, ${room.doctor.name}` : ''}.`;
      AccessibilityInfo.announceForAccessibility(msg);
      haptic('moved');
      if (readAloud) speak(msg);
      setPicked(null);
      await load();
    } catch (e) {
      const msg = e instanceof ApiError && e.status === 409 ? errorMessage(e.data) ?? t.roomConflict : t.moveError;
      setError(msg);
      AccessibilityInfo.announceForAccessibility(msg);
    } finally {
      setBusy(false);
    }
  }

  function roomCard(room: RoomCard) {
    const doctorOnSeat = room.presence?.state === 'on_seat' || room.presence?.state === 'in_consultation';
    const fromHere = picked ? room.waiting.some((w) => w.id === picked.id) : false;
    // The service moves the patient whoever is at the desk; only a doctor known to be away stops it here.
    const canReceive = !!picked && !fromHere && (!room.presence || doctorOnSeat);
    const pct = Math.min(100, (room.waitingCount / maxWaiting) * 100);
    const place = [room.block ? `${t.block} ${room.block}` : null, room.floor != null && room.floor !== '' ? String(room.floor) : null].filter(Boolean).join(' · ');
    return (
      <View key={room.id} style={[styles.room, tablet ? styles.roomTablet : null, { borderColor: canReceive ? palette.techBlue : line, backgroundColor: palette.white }]}>
        <View style={styles.wrapRow}>
          <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: palette.primaryBg, alignItems: 'center', justifyContent: 'center' }}>
            <PathIcon d={deptIconPath(deptName)} size={18} color={highContrast ? colors.ink : palette.techBlue} />
          </View>
          {room.door ? (
            <View style={[styles.door, { backgroundColor: palette.clinicalNavy }]}>
              <AppText weight="bold" color={palette.glacier} style={{ fontVariant: ['tabular-nums'], fontSize: typeScale.body * textScale, lineHeight: 20 * textScale }}>{room.door}</AppText>
            </View>
          ) : null}
          <AppText accessibilityRole="header" weight="bold" style={{ flex: 1, fontSize: typeScale.headline * textScale, lineHeight: 24 * textScale }}>{room.name}</AppText>
        </View>
        {place ? <AppText variant="secondary" color={palette.slate}>{place}</AppText> : null}
        <View style={styles.wrapRow}>
          {room.doctor ? (
            <View style={[styles.avatar, { backgroundColor: palette.techBlue }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
              <AppText weight="bold" color={palette.white} style={{ fontSize: typeScale.body * textScale }}>{initials(room.doctor.name)}</AppText>
            </View>
          ) : null}
          <View style={{ flex: 1, gap: 3 }}>
            <AppText weight="semibold">{room.doctor ? room.doctor.name : t.noDoctor}</AppText>
            {room.presence ? <View style={{ alignSelf: 'flex-start' }}><PresencePill state={room.presence.state} label={room.presence.label} /></View> : null}
          </View>
        </View>

        <View>
          <View style={styles.between}>
            <AppText variant="secondary" weight="semibold">{t.roomWaiting}</AppText>
            <AppText variant="secondary" weight="semibold">{room.waitingCount}</AppText>
          </View>
          <View
            accessible
            accessibilityRole="progressbar"
            accessibilityLabel={fill(t.roomLoad, { r: room.door ?? room.name })}
            accessibilityValue={{ min: 0, max: maxWaiting, now: room.waitingCount, text: `${room.waitingCount} ${t.waiting}` }}
            style={[styles.barTrack, { backgroundColor: palette.silverMist, borderWidth: highContrast ? 1 : 0 }]}
          >
            <View style={[styles.barFill, { width: `${pct}%`, backgroundColor: room.waitingCount >= 4 ? palette.warning : palette.techBlue }]} />
          </View>
            <AppText variant="caption" color={palette.slate} accessibilityLabel={`${Math.round(pct)}% ${t.occupancy}`}
              style={{ alignSelf: 'flex-end', marginTop: 2 }}>{Math.round(pct)}%</AppText>
        </View>

        <View accessibilityRole="list" style={{ gap: 6 }}>
          {room.waiting.map((p) => {
            const isSel = picked?.id === p.id;
            return (
              <Pressable
                key={p.id}
                onPress={() => setPicked(isSel ? null : p)}
                accessibilityRole="button"
                accessibilityState={{ selected: isSel }}
                accessibilityLabel={`${t.ticketWord} ${p.ticket}, ${p.patient_name}, ${acuityWord(p.acuity)}${isSel ? `, ${t.selected}` : ''}`}
                accessibilityHint={isSel ? t.tapDeselect : t.tapSelect}
                style={[styles.patient, { borderColor: isSel ? palette.techBlue : line, backgroundColor: isSel ? palette.primaryBg : palette.white }]}
              >
                <AppText color={palette.techBlue} style={{ fontVariant: ['tabular-nums'], fontSize: typeScale.secondary * textScale }}>{p.ticket}</AppText>
                <AppText weight="semibold" style={{ flex: 1, fontSize: typeScale.body * textScale }}>{isSel ? `✓ ${p.patient_name}` : p.patient_name}</AppText>
                <AcuityBadge acuity={p.acuity} />
              </Pressable>
            );
          })}
        </View>

        {canReceive ? (
          <View style={{ marginTop: 'auto' }}>
            <Button
              label={fill(t.moveHere, { t: picked!.ticket })}
              accessibilityLabel={fill(t.moveHere, { t: picked!.ticket })}
              loading={busy}
              disabled={busy}
              onPress={() => move(room)}
            />
          </View>
        ) : null}
        {picked && !fromHere && !doctorOnSeat ? <AppText variant="secondary" color={palette.slate}>{room.presence ? t.cannotMove : UNKNOWN_DESK[language === 'fr' ? 'fr' : 'en']}</AppText> : null}
      </View>
    );
  }

  const eyebrow = [deptName, session.name].filter(Boolean).join(' · ');

  return (
    <View style={{ flex: 1, backgroundColor: highContrast ? palette.white : palette.glacier }}>
      <Watermark size={tablet ? 560 : 280} />
      <ScrollView contentContainerStyle={{ paddingHorizontal: tablet ? 28 : 20, paddingVertical: tablet ? 26 : 20, gap: space(4) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View accessible={false} accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
            style={{ width: 44, height: 44, borderRadius: 13, backgroundColor: palette.primaryBg, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? colors.ink : palette.silverMist, alignItems: 'center', justifyContent: 'center' }}>
            <PathIcon d={deptIconPath(deptName)} size={22} color={highContrast ? colors.ink : palette.techBlue} />
          </View>
          <View style={{ flex: 1 }}>
            {eyebrow ? <AppText variant="secondary" weight="semibold" color={palette.techBlue}>{eyebrow}</AppText> : null}
            <AppText accessibilityRole="header" weight="bold" style={{ fontSize: typeScale.title * textScale, lineHeight: 34 * textScale, marginTop: 2 }}>{t.roomsTitle}</AppText>
          </View>
        </View>
        <AppText accessibilityLiveRegion="polite" color={palette.slate} style={{ fontSize: typeScale.body * textScale }}>
          {picked ? `${t.ticketWord} ${picked.ticket}: ${t.roomsHintPick}` : t.roomsHint}
        </AppText>
        {!params.department_id && deptError ? (
          <StateView kind="error" message={language === 'fr' ? `Impossible de charger les services : ${deptError}` : `Could not load departments: ${deptError}`} onRetry={() => { setDeptError(null); void loadDepts(); }} />
        ) : null}
        {!params.department_id && depts.length ? (
          <Choices label={t.department} value={chosen} onChange={(v) => { setChosen(v); setPicked(null); setRooms(null); }}
            options={depts.map((d) => ({ value: d.id, label: d.name }))} />
        ) : null}
        {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
        {!departmentId ? <AppText>{t.noDept}</AppText> : null}

        {/* Summary header card (facility overview figures: hidden until wired) */}

        {/* Busiest room highlight card */}
        {busiestRoom ? (
          <View accessible accessibilityLabel={`${t.busiestRoom}: ${busiestRoom.door ?? busiestRoom.name}. ${busiestRoom.doctor ? busiestRoom.doctor.name : t.noDoctor}. ${busiestRoom.waitingCount} ${t.waiting}.`}
            style={[styles.summaryCard, { borderColor: line, backgroundColor: palette.white }]}>
            <AppText accessibilityRole="header" weight="bold" style={{ fontSize: typeScale.body * textScale }}>{t.busiestRoom}</AppText>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              {busiestRoom.door ? (
                <View style={[styles.door, { backgroundColor: palette.clinicalNavy }]}>
                  <AppText weight="bold" color={palette.glacier} style={{ fontVariant: ['tabular-nums'], fontSize: typeScale.body * textScale }}>{busiestRoom.door}</AppText>
                </View>
              ) : null}
              <View style={{ flex: 1, gap: 2 }}>
                <AppText weight="semibold" style={{ fontSize: typeScale.body * textScale }}>{busiestRoom.name}</AppText>
                <AppText variant="secondary" color={palette.slate}>{busiestRoom.doctor ? busiestRoom.doctor.name : t.noDoctor}</AppText>
              </View>
              <AppText weight="bold" style={{ fontSize: typeScale.title * textScale }}>{busiestRoom.waitingCount}</AppText>
            </View>
          </View>
        ) : null}

        {/* Empty state when no rooms loaded */}
        {departmentId && !rooms && !error ? <StateView kind="loading" /> : null}
        {departmentId && rooms && rooms.length === 0 && !error ? (
          <AppText accessibilityRole="text" color={palette.slate} style={{ fontSize: typeScale.body * textScale }}>{t.noRooms}</AppText>
        ) : null}

        <View style={tablet ? styles.grid : { gap: space(3) }}>{rooms?.map(roomCard)}</View>

        <View style={[styles.log, { borderColor: line, backgroundColor: palette.white }]}>
          <AppText variant="caption" weight="bold" color={palette.slate} accessibilityRole="header" style={{ letterSpacing: 0.8, textTransform: 'uppercase' }}>{t.recent}</AppText>
          <View accessibilityRole="list" style={{ gap: 4 }}>
            {moves.length ? moves.map((m) => (
              <AppText key={m.id} style={{ fontSize: typeScale.body * textScale }}>
                <AppText weight="bold" style={{ fontSize: typeScale.body * textScale }}>{m.ticket}</AppText> {m.from_room} → {m.to_room} ·{' '}
                <AppText color={palette.slate} style={{ fontSize: typeScale.body * textScale }}>{showTime(m.at, language)}</AppText>
              </AppText>
            )) : <AppText color={palette.slate}>{t.noTransfers}</AppText>}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  room: { borderWidth: 2, borderRadius: 20, padding: space(4), gap: space(3) },
  roomTablet: { width: '31.8%' },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  door: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 9 },
  avatar: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  barTrack: { height: 10, borderRadius: 5, overflow: 'hidden', marginTop: 6 },
  barFill: { height: 10, borderRadius: 5 },
  patient: { minHeight: minTarget, borderWidth: 2, borderRadius: 12, paddingVertical: 6, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', gap: 10 },
  log: { borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, gap: 6 },
  summaryCard: { borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, gap: 8 },
  chartCard: { borderWidth: 1, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 16, gap: 8 },
});
