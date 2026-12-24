/**
 * Clinic day (M02): today's (or tomorrow's) appointments for the facility, in time order, with the step the state machine allows and the
 * person holds the grant for: mark arrived or did-not-attend for a booked patient, mark seen for an arrived one. Each step is confirmed and
 * carries the appointment's version and one Idempotency-Key per attempt; the service re-checks the patient identity proof.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { AppText, Badge, Card, ListRow, RowAction, StateView, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { Chip, SectionTitle, useAnnounce } from '../../src/doctor/ui';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { allowedAppt, appointmentAction, appointmentDetail, appointmentsDay, canReschedule, freeSlots, rescheduleAppointment, type ApptAction, type DayAppointment, type DayList, type FreeSlot } from '../../src/clinic/api';
import { clinicError, dayTime, useClinicText } from '../../src/clinic/text';
import { words } from '../../src/drawn/wire/reception/common';
import { showTime } from '../../src/drawn/wire/util';
import { usePatientNumbers } from '../../src/reception/numbers';
import { serviceCode } from '../../src/referrals/text';

/** Why nobody came, as the service files it. No choice is sent as no reason. */
const ABSENT: [string, string, string][] = [['PATIENT_DID_NOT_ATTEND', 'Did not come', 'N’est pas venu'], ['NO_CONTACT', 'Could not be reached', 'Injoignable']];
const clinicName = (a: DayAppointment, lang: string) => (lang === 'fr' ? a.resourceNameFr || a.resourceNameEn : a.resourceNameEn) || words(a.resourceCode);
const clockNow = () => Date.now();
const ICON: Record<ApptAction, 'checkIn' | 'tick' | 'noEntry'> = { arrive: 'checkIn', fulfil: 'tick', 'no-show': 'noEntry' };

export default function ClinicDay() {
  const t = useClinicText();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const hm = (iso: string) => showTime(iso, t.lang);
  const canRead = useCan(P.apptRead);
  const grant: Record<ApptAction, boolean> = { arrive: useCan(P.apptArrive), fulfil: useCan(P.apptFulfil), 'no-show': useCan(P.apptNoShow) };
  const [offset, setOffset] = useState(0);
  const [day, setDay] = useState<DayList | null>(null);
  const short = usePatientNumbers((day?.items ?? []).map((a) => a.patientRef));
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [rowErr, setRowErr] = useState<{ id: string; message: string } | null>(null);
  const [noShowFor, setNoShowFor] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const attempt = useRef<{ sig: string; key: string } | null>(null);
  const canMove = useCan(P.apptReschedule);
  const [moveFor, setMoveFor] = useState<string | null>(null);
  const [slots, setSlots] = useState<FreeSlot[] | null>(null);
  const [slotErr, setSlotErr] = useState<string | null>(null);

  const openMove = async (a: DayAppointment) => {
    if (moveFor === a.appointmentId) { setMoveFor(null); return; }
    setMoveFor(a.appointmentId); setSlots(null); setSlotErr(null); setNoShowFor(null);
    try {
      const d = await appointmentDetail(a.appointmentId);
      const free = await freeSlots(d.resourceId, clockNow());
      setSlots(free.filter((f) => f.slotId !== d.slotId));
    } catch (e) { setSlotErr(clinicError(e, t.lang)); }
  };
  const move = (a: DayAppointment, s: FreeSlot) => {
    const sig = JSON.stringify([a.appointmentId, 'reschedule', a.version, s.slotId]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: idempotencyKey() };
    const key = attempt.current.key;
    Alert.alert(t.reschedule, `${dayTime(a.startsAt, t.lang)} → ${dayTime(s.startsAt, t.lang)}`, [
      { text: t.back, style: 'cancel' },
      {
        text: t.confirm, onPress: () => {
          setBusy(a.appointmentId); setRowErr(null);
          rescheduleAppointment(a.appointmentId, a.version, s.slotId, key)
            .then(() => { attempt.current = null; setMoveFor(null); announce(t.done); return load(); })
            .catch((e) => {
              const m = clinicError(e, t.lang); setRowErr({ id: a.appointmentId, message: m }); announce(m);
              const c = serviceCode(e);
              if (c === 'stale_version') { attempt.current = null; setMoveFor(null); void load(); }
              if (c === 'slot_not_open' || c === 'invalid_slot') { attempt.current = null; setSlots((l) => l?.filter((x) => x.slotId !== s.slotId) ?? null); }
            })
            .finally(() => setBusy(null));
        },
      },
    ]);
  };

  const load = useCallback(async () => {
    setLoadErr(null);
    try { setDay(await appointmentsDay(offset)); } catch (e) { setLoadErr(clinicError(e, t.lang)); }
  }, [offset, t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) { setDay(null); void load(); } }, [canRead, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const run = (a: DayAppointment, action: ApptAction) => {
    const code = action === 'no-show' && reason ? reason : null;
    const sig = JSON.stringify([a.appointmentId, action, a.version, code]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: idempotencyKey() };
    const key = attempt.current.key;
    Alert.alert(t[action], `${hm(a.startsAt)} · ${a.patientRef ? `${t.patient} ${short(a.patientRef)}` : clinicName(a, t.lang)}`, [
      { text: t.back, style: 'cancel' },
      {
        text: t.confirm, style: action === 'no-show' ? 'destructive' : 'default', onPress: () => {
          setBusy(a.appointmentId); setRowErr(null);
          appointmentAction(a.appointmentId, action, a.version, code, key, a.status)
            .then(() => { attempt.current = null; setNoShowFor(null); setReason(''); announce(t.done); return load(); })
            .catch((e) => {
              const m = clinicError(e, t.lang); setRowErr({ id: a.appointmentId, message: m }); announce(m);
              if (serviceCode(e) === 'stale_version') { attempt.current = null; void load(); }
            })
            .finally(() => setBusy(null));
        },
      },
    ]);
  };

  const tone = (s: string) => (s === 'ARRIVED' ? 'primary' : s === 'FULFILLED' ? 'success' : s === 'NO_SHOW' || s === 'CANCELLED' ? 'neutral' : 'warning') as 'primary' | 'success' | 'neutral' | 'warning';

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.title }} />
      <Watermark size={360} />
      <ScrollView contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {!canRead ? <StateView kind="error" message={t.noRead} /> : (
          <>
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              <Chip label={t.today} selected={offset === 0} onPress={() => setOffset(0)} />
              <Chip label={t.tomorrow} selected={offset === 1} onPress={() => setOffset(1)} />
            </View>
            {loadErr ? <StateView kind="error" message={loadErr} onRetry={() => void load()} retryLabel={t.retry} /> : null}
            {!day && !loadErr ? <StateView kind="loading" message={t.loading} /> : null}
            {day ? (
              <Card>
                <SectionTitle>{`${t.total}: ${day.total}`}</SectionTitle>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {Object.entries(day.statusCounts).map(([s, n]) => <Badge key={s} tone={tone(s)} label={`${(t as Record<string, string>)[s] ?? s}: ${n}`} />)}
                </View>
                {day.hasMore ? <AppText variant="secondary" color={palette.slate}>{t.more}</AppText> : null}
                {day.items.length === 0 ? <StateView kind="empty" message={t.none} /> : day.items.map((a) => {
                  const steps = allowedAppt(a.status, a.startsAt).filter((s) => grant[s]);
                  return (
                    <ListRow key={a.appointmentId} title={`${hm(a.startsAt)}–${hm(a.endsAt)}`}
                      accessibilityLabel={`${hm(a.startsAt)}, ${a.patientRef ? `${t.patient} ${short(a.patientRef)}` : t.patientHidden}, ${(t as Record<string, string>)[a.status] ?? a.status}`}
                      values={[
                        { label: t.patient, value: a.patientRef ? short(a.patientRef) : t.patientHidden },
                        { label: t.resource, value: clinicName(a, t.lang) },
                      ]}
                      actions={(
                        <>
                          {a.patientRef ? <RowAction label={t.openChart} icon="records" onPress={() => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: a.patientRef } } as never)} /> : null}
                          {steps.map((s) => (
                            <RowAction key={s} label={t[s]} icon={ICON[s]} tone={s === 'no-show' ? 'danger' : 'primary'} disabled={!!busy}
                              onPress={() => (s === 'no-show' && noShowFor !== a.appointmentId ? (setNoShowFor(a.appointmentId), setReason('')) : run(a, s))} />
                          ))}
                          {canMove && canReschedule(a.status) ? <RowAction label={t.reschedule} icon="calendar" disabled={!!busy} onPress={() => void openMove(a)} /> : null}
                        </>
                      )}>
                      <Badge tone={tone(a.status)} label={(t as Record<string, string>)[a.status] ?? a.status} />
                      {noShowFor === a.appointmentId ? (
                        <View style={{ gap: space(2) }}>
                          <AppText variant="secondary" weight="semibold">{t.lang === 'fr' ? 'Motif (facultatif)' : 'Reason (optional)'}</AppText>
                          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                            {ABSENT.map(([c, en, fr]) => <Chip key={c} label={t.lang === 'fr' ? fr : en} selected={reason === c} onPress={() => setReason(reason === c ? '' : c)} />)}
                          </View>
                        </View>
                      ) : null}
                      {moveFor === a.appointmentId ? (
                        <View style={{ gap: space(2) }}>
                          <SectionTitle>{t.pickSlot}</SectionTitle>
                          {slotErr ? <StateView kind="error" message={slotErr} onRetry={() => { setMoveFor(null); void openMove(a); }} retryLabel={t.retry} />
                            : !slots ? <StateView kind="loading" message={t.loadingSlots} />
                            : slots.length === 0 ? <StateView kind="empty" message={t.noSlots} />
                            : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                              {slots.map((f) => <Chip key={f.slotId} label={dayTime(f.startsAt, t.lang)} selected={false} onPress={() => move(a, f)} />)}
                            </View>}
                          <RowAction label={t.cancelMove} icon="close" onPress={() => setMoveFor(null)} />
                        </View>
                      ) : null}
                      {rowErr?.id === a.appointmentId ? <AppText accessibilityRole="alert" weight="semibold" color={palette.danger}>{rowErr.message}</AppText> : null}
                    </ListRow>
                  );
                })}
              </Card>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}
