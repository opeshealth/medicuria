import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Badge, Button, Card, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { Choices, Field } from '../../../src/g5/ui';
import { newIdempotencyKey } from '../../../src/g5/api';
import { chartDose, getInpatient, recordObservation, tewsTone, type Dose, type InpatientRecord, type ObservationInput } from '../../../src/ward/api';
import { useWardT } from '../../../src/ward/i18n';

type Avpu = NonNullable<ObservationInput['avpu']>;
type Mobility = NonNullable<ObservationInput['mobility']>;
const num = (v: string) => (v.trim() === '' ? undefined : Number(v.replace(',', '.')));

/** Ward patient screen for nurses: record observations (TEWS) and chart doses on the MAR. */
export default function WardPatient() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useWardT();
  const { palette, speak, haptic } = useA11y();
  const [rec, setRec] = useState<InpatientRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ rr: '', hr: '', sbp: '', dbp: '', temp: '', spo2: '', pain: '', notes: '' });
  const [avpu, setAvpu] = useState<Avpu[]>([]);
  const [mobility, setMobility] = useState<Mobility[]>([]);
  const [reasons, setReasons] = useState<Record<number, string>>({});
  // One key per pending submission so a retry after a network error is not recorded twice.
  const obsKey = useRef(newIdempotencyKey());

  const load = useCallback(async () => {
    try { setRec(await getInpatient(id)); setError(null); } catch { setError(t.loadError); }
  }, [id, t.loadError]);
// eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const announce = (text: string) => { setMsg(text); AccessibilityInfo.announceForAccessibility(text); speak(text); };

  async function saveObs() {
    setBusy(true);
    try {
      const o = await recordObservation(id, {
        respiratory_rate: num(f.rr), heart_rate: num(f.hr), systolic_bp: num(f.sbp), diastolic_bp: num(f.dbp),
        temperature: num(f.temp), spo2: num(f.spo2), pain_score: num(f.pain), avpu: avpu[0], mobility: mobility[0], notes: f.notes || undefined,
      }, obsKey.current);
      obsKey.current = newIdempotencyKey();
      haptic('tap');
      announce(`${t.saved} ${o.tews_score ?? ''}`);
      setF({ rr: '', hr: '', sbp: '', dbp: '', temp: '', spo2: '', pain: '', notes: '' });
      setAvpu([]); setMobility([]);
      load();
    } catch (e) {
      announce(e instanceof Error ? e.message : t.loadError);
    } finally { setBusy(false); }
  }

  async function chart(dose: Dose, outcome: Dose['status']) {
    const reason = reasons[dose.id]?.trim();
    if (outcome !== 'given' && !reason) { announce(t.reasonNeeded); return; }
    setBusy(true);
    try {
      await chartDose(id, { administration_id: dose.id, outcome, reason });
      haptic('tap');
      announce(t.charted);
      load();
    } catch (e) {
      announce(e instanceof Error ? e.message : t.loadError);
    } finally { setBusy(false); }
  }

  async function givePrn(itemId: number) {
    setBusy(true);
    try { await chartDose(id, { prescription_item_id: itemId, outcome: 'given' }); announce(t.charted); load(); }
    catch (e) { announce(e instanceof Error ? e.message : t.loadError); }
    finally { setBusy(false); }
  }

  if (error) return <Screen><AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText><Button label={t.retry} onPress={load} /></Screen>;
  if (!rec) return <Screen><AppText>{t.loading}</AppText></Screen>;

  const due = rec.mar.filter((d) => d.status === 'due');
  const done = rec.mar.filter((d) => d.status !== 'due').slice(-10);

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{rec.patient.full_name}</AppText>
        <AppText color={palette.slate}>{rec.ward?.name} · {t.bed} {rec.bed?.label ?? '—'} · {rec.reason}</AppText>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
          {rec.patient.allergies ? <Badge tone="danger" label={`${t.allergies}: ${rec.patient.allergies}`} /> : null}
          {rec.pregnancy ? <Badge tone="primary" label={`${t.pregnant} ${rec.pregnancy.gestation_label}`} /> : null}
        </View>
        {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold">{msg}</AppText> : null}

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.observations}</AppText>
          <Field label={t.rr} value={f.rr} onChange={(v) => setF({ ...f, rr: v })} numeric />
          <Field label={t.hr} value={f.hr} onChange={(v) => setF({ ...f, hr: v })} numeric />
          <Field label={t.spo2} value={f.spo2} onChange={(v) => setF({ ...f, spo2: v })} numeric />
          <Field label={t.sbp} value={f.sbp} onChange={(v) => setF({ ...f, sbp: v })} numeric />
          <Field label={t.dbp} value={f.dbp} onChange={(v) => setF({ ...f, dbp: v })} numeric />
          <Field label={t.temp} value={f.temp} onChange={(v) => setF({ ...f, temp: v })} numeric />
          <Choices<Avpu> label={t.avpu} value={avpu} onChange={setAvpu}
            options={(Object.keys(t.avpuWords) as Avpu[]).map((k) => ({ value: k, label: t.avpuWords[k] }))} />
          <Choices<Mobility> label={t.mobility} value={mobility} onChange={setMobility}
            options={(Object.keys(t.mobilityWords) as Mobility[]).map((k) => ({ value: k, label: t.mobilityWords[k] }))} />
          <Field label={t.pain} value={f.pain} onChange={(v) => setF({ ...f, pain: v })} numeric />
          <Field label={t.comment} value={f.notes} onChange={(v) => setF({ ...f, notes: v })} />
          <Button label={t.save} onPress={saveObs} loading={busy} disabled={busy} />
        </Card>

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.mar}</AppText>
          {due.length === 0 ? <AppText>{t.noDoses}</AppText> : null}
          {due.map((d) => (
            <View key={d.id} style={{ gap: space(1), paddingVertical: space(2), borderTopWidth: 1, borderColor: palette.silverMist }}>
              <AppText weight="bold">{d.medicine}</AppText>
              <AppText variant="secondary">{d.directions}</AppText>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                <Badge tone={d.overdue ? 'danger' : 'neutral'} label={`${d.scheduled_at ? new Date(d.scheduled_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''} · ${d.overdue ? t.overdue : t.status.due}`} />
              </View>
              <Button label={t.give} onPress={() => chart(d, 'given')} disabled={busy} accessibilityLabel={`${t.give}: ${d.medicine}`} />
              <Field label={t.reason} value={reasons[d.id] ?? ''} onChange={(v) => setReasons({ ...reasons, [d.id]: v })} />
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                <Button label={t.hold} variant="secondary" onPress={() => chart(d, 'held')} disabled={busy} accessibilityLabel={`${t.hold}: ${d.medicine}`} />
                <Button label={t.refuse} variant="secondary" onPress={() => chart(d, 'refused')} disabled={busy} accessibilityLabel={`${t.refuse}: ${d.medicine}`} />
                <Button label={t.omit} variant="secondary" onPress={() => chart(d, 'omitted')} disabled={busy} accessibilityLabel={`${t.omit}: ${d.medicine}`} />
              </View>
            </View>
          ))}
          {rec.prn_items.map((p) => (
            <Button key={p.id} label={`${t.givePrn}: ${p.medicine ?? ''}`} variant="secondary" onPress={() => givePrn(p.id)} disabled={busy} />
          ))}
          {done.map((d) => (
            <AppText key={d.id} variant="secondary">{d.medicine} · {t.status[d.status]} {d.administered_at ? new Date(d.administered_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''} {d.nurse ?? ''}</AppText>
          ))}
        </Card>

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.history}</AppText>
          {rec.observations.length === 0 ? <AppText>{t.noObs}</AppText> : null}
          {rec.observations.slice(0, 8).map((o) => (
            <View key={o.id} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), alignItems: 'center' }}>
              <AppText variant="secondary">{o.recorded_at ? new Date(o.recorded_at).toLocaleString() : ''}</AppText>
              <Badge tone={tewsTone(o.tews_colour)} label={`${t.tews} ${o.tews_score ?? '—'}`} />
            </View>
          ))}
        </Card>
      </ScrollView>
    </Screen>
  );
}
