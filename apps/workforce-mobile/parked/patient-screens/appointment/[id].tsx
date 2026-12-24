import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { VerifyGate } from '../../patient-code/visit/VerifyGate';
import { AppText, Badge, Button, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { minTarget, space } from '../../../src/theme';
import { useT } from '../../patient-code/words/booking';
import { AppointmentDetail, cancelAppointment, getAppointment, getSlots, rescheduleAppointment, Slot } from '../../patient-code/booking/api';
import { ErrorCard, errMsg, fmtDay, fmtTime, isoDate, useAnnounce } from '../../patient-code/booking/ui';
import { DCard, Eyebrow, Icon, ICON, TopBar, mono } from '../../patient-code/visit/design';

const DAYS = 7;
type Period = 'morning' | 'afternoon' | 'evening';
const periodOf = (iso: string): Period => {
  const h = new Date(iso).getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
};

function Row({ label, value, monoValue }: { label: string; value: string; monoValue?: boolean }) {
  const { palette } = useA11y();
  return (
    <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'center', paddingVertical: space(2), borderTopWidth: 1, borderTopColor: palette.silverMist }}>
      <AppText variant="secondary" color={palette.slate} style={{ width: 110 }}>{label}</AppText>
      <AppText weight="semibold" style={monoValue ? { fontFamily: mono } : undefined}>{value}</AppText>
    </View>
  );
}

function AppointmentDetailInner() {
  const tr = useT();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { language, palette, highContrast: hc } = useA11y();
  const announce = useAnnounce();
  const loc = language === 'fr' ? 'fr-FR' : 'en-GB';

  const [appt, setAppt] = useState<AppointmentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [moving, setMoving] = useState(false);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [day, setDay] = useState(0);
  const [slot, setSlot] = useState<Slot | null>(null);

  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), []);

  const load = useCallback(async () => {
    setError(null);
    try { setAppt(await getAppointment(id)); } catch (e) { setError(errMsg(e, tr.apptNotFound)); }
  }, [id, tr.apptNotFound]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  // Reschedule: load that clinic's free slots for the next days.
  useEffect(() => {
 
    if (!moving || !appt?.department?.id) return;
// eslint-disable-next-line react-hooks/set-state-in-effect
    setSlots(null);
    getSlots(appt.department.id, isoDate(days[0]), isoDate(days[DAYS - 1])).then(setSlots).catch(() => setSlots([]));
  }, [moving, appt?.department?.id, days]);

  const actionable = !!appt && appt.status === 'booked' && appt.can_change_online !== false && !appt.cancelled_at;

  async function cancel() {
    if (!appt) return;
    setBusy(true);
    try {
      await cancelAppointment(appt.id);
      announce(tr.cancelled);
      setConfirming(false);
      await load();
    } catch (e) { const m = errMsg(e, tr.error); setError(m); announce(m); } finally { setBusy(false); }
  }

  async function move() {
    if (!appt || !slot) return;
    setBusy(true);
    try {
      const a = await rescheduleAppointment(appt.id, slot);
      const when = `${fmtDay(new Date(a.starts_at), language)} ${fmtTime(a.starts_at, language)}`;
      announce(`${tr.apptRescheduled} ${when}`);
      setMoving(false); setSlot(null);
      await load();
    } catch (e) { const m = errMsg(e, tr.error); setError(m); announce(m); } finally { setBusy(false); }
  }

  const daySlots = (slots ?? []).filter((s) => s.available > 0 && isoDate(new Date(s.starts_at)) === isoDate(days[day]));
  const groups = (['morning', 'afternoon', 'evening'] as Period[])
    .map((p) => ({ p, items: daySlots.filter((s) => periodOf(s.starts_at) === p) }))
    .filter((g) => g.items.length);
  const border = (on: boolean) => (hc ? '#000' : on ? palette.techBlue : palette.silverMist);
  const statusLabel = appt ? (tr.apptStatuses[appt.status] ?? appt.status) : '';
  const tone = appt?.status === 'booked' ? 'primary' : appt?.status === 'checked_in' ? 'success' : appt?.status === 'cancelled' || appt?.status === 'no_show' ? 'danger' : 'neutral';

  return (
    <Screen accessibilityLabel={tr.apptDetail}>
      <TopBar title={tr.apptDetail} backLabel={tr.back} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(patient)/book' as never))} />
      {!appt && !error && <AppText>{tr.loading}</AppText>}
      {!!error && <DCard><ErrorCard text={error} retry={tr.retry} onRetry={load} /></DCard>}
      {appt && (
        <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
          <DCard style={{ gap: space(1) }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(2) }}>
              <AppText variant="headline" weight="bold" style={{ flex: 1 }}>{`${fmtDay(new Date(appt.starts_at), language)}`}</AppText>
              <Badge tone={tone as never} label={statusLabel} />
            </View>
            <AppText variant="title" weight="bold" color={palette.techBlue}>{fmtTime(appt.starts_at, language)}</AppText>
            <Row label={tr.apptReference} value={appt.reference} monoValue />
            {appt.department?.name ? <Row label={tr.apptClinic} value={appt.department.name} /> : null}
            {appt.visit_type?.name ? <Row label={tr.apptType} value={appt.visit_type.name} /> : null}
            <Row label={tr.apptDoctor} value={appt.doctor?.name ?? tr.apptNoDoctor} />
            {appt.checked_in_at ? <Row label={tr.apptCheckedIn} value={`${fmtDay(new Date(appt.checked_in_at), language)} ${fmtTime(appt.checked_in_at, language)}`} /> : null}
          </DCard>

          {appt.status === 'booked' && (
            <DCard style={{ flexDirection: 'row', alignItems: 'center', padding: 14, gap: space(2) }}>
              <Icon d={ICON.bell} size={20} color={hc ? '#000' : palette.techBlue} />
              <AppText variant="secondary" color={palette.slate} style={{ flex: 1 }}>{tr.apptHint}</AppText>
            </DCard>
          )}

          {actionable && !moving && (
            <View style={{ gap: space(2) }}>
              <Button variant="secondary" label={tr.apptReschedule} onPress={() => setMoving(true)} />
              {!confirming ? (
                <Button variant="secondary" label={tr.apptCancelThis} onPress={() => setConfirming(true)} />
              ) : (
                <DCard style={{ gap: space(2) }}>
                  <AppText weight="semibold" accessibilityRole="alert">{tr.apptCancelConfirm}</AppText>
                  <Button label={tr.apptYes} onPress={cancel} loading={busy} />
                  <Button variant="secondary" label={tr.apptKeep} onPress={() => setConfirming(false)} />
                </DCard>
              )}
            </View>
          )}

          {actionable && moving && (
            <DCard style={{ gap: space(3) }}>
              <AppText variant="headline" accessibilityRole="header">{tr.apptReschedule}</AppText>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space(2) }} accessibilityLabel={tr.day}>
                {days.map((d, i) => {
                  const on = day === i;
                  return (
                    <Pressable
                      key={i}
                      accessibilityRole="button"
                      accessibilityLabel={d.toLocaleDateString(loc, { weekday: 'long', day: 'numeric', month: 'long' })}
                      accessibilityState={{ selected: on }}
                      onPress={() => { setDay(i); setSlot(null); }}
                      style={{ width: 60, minHeight: 68, borderRadius: 14, borderWidth: 1.5, borderColor: hc ? '#000' : on ? palette.clinicalNavy : palette.silverMist, backgroundColor: on ? (hc ? '#000' : palette.clinicalNavy) : palette.white, alignItems: 'center', justifyContent: 'center', gap: 2 }}
                    >
                      <AppText variant="caption" weight="semibold" color={on ? palette.glacier : palette.clinicalNavy}>{d.toLocaleDateString(loc, { weekday: 'short' })}</AppText>
                      <AppText variant="headline" weight="bold" color={on ? palette.glacier : palette.clinicalNavy}>{`${d.getDate()}`}</AppText>
                    </Pressable>
                  );
                })}
              </ScrollView>
              {slots === null && <AppText>{tr.loading}</AppText>}
              {slots !== null && groups.length === 0 && <AppText>{tr.noSlots}</AppText>}
              {groups.map((g) => (
                <View key={g.p} style={{ gap: space(2) }}>
                  <Eyebrow>{tr[g.p]}</Eyebrow>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                    {g.items.map((s) => {
                      const on = slot?.starts_at === s.starts_at && slot.clinic_session_id === s.clinic_session_id;
                      const label = fmtTime(s.starts_at, language);
                      return (
                        <Pressable
                          key={s.starts_at + s.clinic_session_id}
                          accessibilityRole="button"
                          accessibilityLabel={`${label}, ${tr.free(s.available)}`}
                          accessibilityState={{ selected: on }}
                          onPress={() => setSlot(s)}
                          style={{ minWidth: 86, minHeight: minTarget, borderRadius: 14, borderWidth: 1.5, borderColor: border(on), backgroundColor: on ? (hc ? '#000' : palette.techBlue) : palette.white, alignItems: 'center', justifyContent: 'center' }}
                        >
                          <AppText weight="semibold" color={on ? '#FFF' : palette.clinicalNavy}>{label}</AppText>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
              <Button label={tr.confirm} onPress={move} loading={busy} disabled={!slot} />
              <Button variant="secondary" label={tr.apptKeep} onPress={() => { setMoving(false); setSlot(null); }} />
            </DCard>
          )}
        </ScrollView>
      )}
    </Screen>
  );
}

export default function AppointmentDetailScreen() {
  return <VerifyGate><AppointmentDetailInner /></VerifyGate>;
}
