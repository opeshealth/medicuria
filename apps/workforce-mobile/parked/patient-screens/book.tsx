import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { VerifyGate } from '../patient-code/visit/VerifyGate';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { useT } from '../patient-code/words/booking';
import { Appointment, book, Clinic, getAppointments, getClinics, getSlots, Slot } from '../patient-code/booking/api';
import { ErrorCard, errMsg, fmtDay, fmtTime, isoDate, useAnnounce } from '../patient-code/booking/ui';
import { DCard, Eyebrow, Icon, ICON, PrimaryAction, TopBar, mono } from '../patient-code/visit/design';

const DAYS = 7;

type Period = 'morning' | 'afternoon' | 'evening';
const periodOf = (iso: string): Period => {
  const h = new Date(iso).getHours();
  return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening';
};

function BookScreenInner() {
  const tr = useT();
  const router = useRouter();
  const { language, palette, highContrast: hc } = useA11y();
  const announce = useAnnounce();
  const wide = useWindowDimensions().width >= 768;
  const loc = language === 'fr' ? 'fr-FR' : 'en-GB';

  const days = useMemo(() => Array.from({ length: DAYS }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() + i); return d; }), []);
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [clinic, setClinic] = useState<string | null>(null);
  const [clinicOpen, setClinicOpen] = useState(false);
  const [day, setDay] = useState(0);
  const [slots, setSlots] = useState<Slot[] | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [mine, setMine] = useState<Appointment[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<string | null>(null);

  const loadBase = useCallback(async () => {
    setError(null);
    try {
      const [c, a] = await Promise.all([getClinics(), getAppointments()]);
      setClinics(c); setMine(a);
      if (c.length && !clinic) setClinic(c[0].id);
    } catch (e) { setError(errMsg(e, tr.error)); }
  }, [clinic, tr.error]);
 
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadBase(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
 
    if (!clinic) return;
// eslint-disable-next-line react-hooks/set-state-in-effect
    setSlots(null); setSlot(null);
    getSlots(clinic, isoDate(days[0]), isoDate(days[DAYS - 1])).then(setSlots).catch((e) => setError(errMsg(e, tr.error)));
  }, [clinic]); // eslint-disable-line react-hooks/exhaustive-deps

  const daySlots = (slots ?? []).filter((s) => isoDate(new Date(s.starts_at)) === isoDate(days[day]));
  const groups = (['morning', 'afternoon', 'evening'] as Period[])
    .map((p) => ({ p, items: daySlots.filter((s) => periodOf(s.starts_at) === p) }))
    .filter((g) => g.items.length);
  const clinicName = clinics.find((c) => c.id === clinic)?.name ?? tr.chooseClinic;

  async function confirm() {
    if (!slot) return;
    setBusy(true); setError(null);
    try {
      const a = await book(slot);
      const when = `${fmtDay(new Date(a.starts_at), language)} ${fmtTime(a.starts_at, language)}`;
      const msg = tr.booked(a.reference, when);
      setDone(msg); announce(msg);
      setSlot(null);
      setMine(await getAppointments().catch(() => [...mine, a]));
      if (clinic) getSlots(clinic, isoDate(days[0]), isoDate(days[DAYS - 1])).then(setSlots).catch(() => undefined);
    } catch (e) {
      const m = errMsg(e, tr.error); setError(m); announce(m);
    } finally { setBusy(false); }
  }

  const border = (on: boolean) => (hc ? '#000' : on ? palette.techBlue : palette.silverMist);

  const picker = (
    <View style={{ gap: space(4), flex: wide ? 3 : undefined }}>
      {/* Clinic select */}
      <View style={{ gap: 6 }}>
        <AppText variant="secondary" weight="semibold" color={palette.nightNavy}>{tr.clinic}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${tr.clinic}: ${clinicName}`}
          accessibilityState={{ expanded: clinicOpen }}
          onPress={() => setClinicOpen((o) => !o)}
          style={{ minHeight: 52, borderRadius: 14, borderWidth: hc ? 2 : 1, borderColor: hc ? '#000' : palette.silverMist, backgroundColor: palette.white, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: space(2) }}
        >
          <AppText style={{ flex: 1 }}>{clinicName}</AppText>
          <View style={{ transform: [{ rotate: clinicOpen ? '180deg' : '0deg' }] }}>
            <Icon d={ICON.chevronDown} size={20} width={2} color={hc ? '#000' : palette.slate} />
          </View>
        </Pressable>
        {clinicOpen && (
          <View accessibilityRole="radiogroup" style={{ borderRadius: 14, borderWidth: hc ? 2 : 1, borderColor: hc ? '#000' : palette.silverMist, backgroundColor: palette.white, overflow: 'hidden' }}>
            {clinics.map((c, i) => {
              const on = c.id === clinic;
              return (
                <Pressable
                  key={c.id}
                  accessibilityRole="radio"
                  accessibilityLabel={c.name}
                  accessibilityState={{ selected: on }}
                  onPress={() => { setClinic(c.id); setClinicOpen(false); }}
                  style={{ minHeight: minTarget, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: space(2), borderTopWidth: i ? 1 : 0, borderTopColor: palette.silverMist, backgroundColor: on && !hc ? palette.primaryBg : palette.white }}
                >
                  <AppText style={{ flex: 1 }} weight={on ? 'semibold' : 'regular'}>{c.name}</AppText>
                  {on ? <Icon d={ICON.check} size={18} width={2.4} color={hc ? '#000' : palette.techBlue} /> : null}
                </Pressable>
              );
            })}
          </View>
        )}
      </View>

      {/* Days */}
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
              style={{ width: wide ? 72 : 60, minHeight: 72, borderRadius: 16, borderWidth: 1.5, borderColor: hc ? '#000' : on ? palette.clinicalNavy : palette.silverMist, backgroundColor: on ? (hc ? '#000' : palette.clinicalNavy) : palette.white, alignItems: 'center', justifyContent: 'center', gap: 2 }}
            >
              <AppText variant="caption" weight="semibold" color={on ? palette.glacier : palette.clinicalNavy}>{d.toLocaleDateString(loc, { weekday: 'short' })}</AppText>
              <AppText variant="headline" weight="bold" color={on ? palette.glacier : palette.clinicalNavy} style={on && hc ? { textDecorationLine: 'underline' } : undefined}>{`${d.getDate()}`}</AppText>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Slots */}
      {slots === null && clinic && <AppText>{tr.loading}</AppText>}
      {slots !== null && daySlots.length === 0 && <AppText>{tr.noSlots}</AppText>}
      {groups.map((g) => (
        <View key={g.p} style={{ gap: space(2) }}>
          <Eyebrow>{tr[g.p]}</Eyebrow>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {g.items.map((s) => {
              const full = s.available <= 0;
              const on = slot?.starts_at === s.starts_at && slot.clinic_session_id === s.clinic_session_id;
              const label = fmtTime(s.starts_at, language);
              return (
                <Pressable
                  key={s.starts_at + s.clinic_session_id}
                  accessibilityRole="button"
                  accessibilityLabel={`${label}, ${full ? tr.full : tr.free(s.available)}`}
                  accessibilityState={{ selected: on, disabled: full }}
                  disabled={full}
                  onPress={() => setSlot(s)}
                  style={{ width: wide ? '23%' : '31.5%', minHeight: minTarget, borderRadius: 14, borderWidth: 1.5, borderColor: full ? palette.silverMist : border(on), backgroundColor: full ? palette.silverMist : on ? (hc ? '#000' : palette.techBlue) : palette.white, alignItems: 'center', justifyContent: 'center' }}
                >
                  <AppText weight="semibold" color={full ? palette.slate : on ? '#FFF' : palette.clinicalNavy} style={full ? { textDecorationLine: 'line-through' } : undefined}>{label}</AppText>
                  {full ? <AppText variant="caption" color={palette.slate}>{tr.full}</AppText> : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      <DCard radius={16} style={{ flexDirection: 'row', alignItems: 'center', padding: 14 }}>
        <Icon d={ICON.bell} size={22} color={hc ? '#000' : palette.techBlue} />
        <AppText variant="secondary" color={palette.slate} style={{ flex: 1 }}>{tr.reminder}</AppText>
      </DCard>

      {!!error && <DCard><ErrorCard text={error} retry={tr.retry} onRetry={loadBase} /></DCard>}
      {!!done && <DCard><AppText weight="semibold" accessibilityLiveRegion="polite">{done}</AppText></DCard>}
      <View style={{ marginTop: space(2) }}>
        <PrimaryAction
          label={slot ? tr.confirmBook(`${days[day].toLocaleDateString(loc, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(slot.starts_at, language)}`) : tr.chooseTime}
          disabled={!slot}
          loading={busy}
          onPress={confirm}
        />
      </View>
    </View>
  );

  const list = (
    <DCard style={wide ? { flex: 2 } : undefined}>
      <AppText variant="headline" accessibilityRole="header">{tr.myAppointments}</AppText>
      {mine.length === 0 && <AppText variant="secondary">{tr.none}</AppText>}
      {mine.map((a) => (
        <Pressable
          key={String(a.id)}
          accessibilityRole="button"
          accessibilityLabel={`${tr.apptDetail} ${a.reference}. ${tr.openRow}`}
          onPress={() => router.push(`/(patient)/appointment/${a.id}` as never)}
          style={({ pressed }) => ({ gap: space(1), paddingVertical: space(2), borderTopWidth: 1, borderTopColor: palette.silverMist, opacity: pressed ? 0.7 : 1 })}
        >
          <AppText weight="semibold">{`${fmtDay(new Date(a.starts_at), language)} ${fmtTime(a.starts_at, language)}`}</AppText>
          <AppText variant="secondary">
            {a.department?.name ? `${a.department.name} · ` : ''}<AppText variant="secondary" style={{ fontFamily: mono }}>{a.reference}</AppText>
          </AppText>
          <Badge tone="primary" label={tr.apptStatuses[a.status] ?? a.status} />
        </Pressable>
      ))}
    </DCard>
  );

  return (
    <Screen accessibilityLabel={tr.bookTitle}>
      <TopBar title={tr.bookVisit} backLabel={tr.back} onBack={() => (router.canGoBack() ? router.back() : router.replace('/(patient)/home' as never))} />
      {wide ? <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>{picker}{list}</View> : <>{picker}{list}</>}
    </Screen>
  );
}

export default function BookScreen() {
  return <VerifyGate><BookScreenInner /></VerifyGate>;
}
