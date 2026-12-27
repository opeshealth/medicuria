/** Dispensing one prescription, step by step, to the right person. */
import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { AppText, Button } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import { P, useCan } from '../medicuria/permissions';
import { allergies, allergyName, type AllergySummary } from '../consult/orders';
import * as rx from './api';
import { codeWord, pharmacyError, usePharmacyText } from './text';
import { dangerWord, unitWord } from './words';
import { mmYYYY } from '../orders/ui';

const n = (v: number | string | null | undefined) => Number(v ?? 0) || 0;
const LIVE: rx.DispenseStatus[] = ['RESERVED', 'RELEASE_REQUESTED', 'PREPARED', 'CONSUME_PENDING', 'AUTHORIZED'];

function Check({ on, label, onPress }: { on: boolean; label: string; onPress: () => void }) {
  const { palette } = useA11y();
  return (
    <Pressable onPress={onPress} accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
      style={[styles.check, { borderColor: on ? palette.techBlue : palette.silverMist, backgroundColor: on ? palette.primaryBg : palette.white }]}>
      <AppText weight="bold" color={on ? palette.techBlue : palette.steelGrey}>{on ? '☑' : '☐'}</AppText>
      <AppText variant="secondary" style={{ flex: 1 }}>{label}</AppText>
    </Pressable>
  );
}

/** Read-only allergy record (clinical-core GET clinical/patients/{id}/allergies, allergy:read). Without the grant it says so instead of reading. */
export function AllergyPanel({ patientRef }: { patientRef: string }) {
  const t = usePharmacyText();
  const { palette, language } = useA11y();
  const can = useCan(P.allergyRead);
  const [s, setS] = useState<AllergySummary | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    if (!can) return;
    let live = true;
    allergies(patientRef.toLowerCase()).then((r) => { if (live) setS(r); }, (e) => { if (live) setErr(pharmacyError(e, language === 'fr' ? 'fr' : 'en')); });
    return () => { live = false; };
  }, [can, patientRef, language]);
  const body = !can ? t.allergyNoGrant : err ? err : !s ? t.allergyLoading
    : s.entries.length ? s.entries.map((e) => `${allergyName(e)}${e.criticality ? ` (${dangerWord(e.criticality, language === 'fr' ? 'fr' : 'en')})` : ''}`).join(' · ')
      : (t as Record<string, string>)[s.assessmentState] ?? s.assessmentState;
  const danger = !!s && (s.entries.length > 0 || s.assessmentState === 'NOT_ASSESSED');
  return (
    <View style={[styles.box, { borderColor: danger ? '#FECDCA' : palette.silverMist, backgroundColor: danger ? palette.dangerBg : palette.white }]}
      accessible accessibilityRole={err ? 'alert' : 'text'} accessibilityLabel={`${t.allergies}: ${body}`}>
      <AppText variant="caption" weight="bold" color={danger ? palette.danger : palette.clinicalNavy}>{t.allergies}</AppText>
      <AppText variant="secondary" color={danger ? palette.danger : undefined}>{body}</AppText>
    </View>
  );
}

/** Dispensing one order on the phone; each step is offered only in the state the service accepts it and only with its grant. */
export function DispenseFlow({ orderRef, onChanged }: { orderRef: string; onChanged?: () => void }) {
  const t = usePharmacyText();
  const { palette, language, haptic } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en';
  const canReserve = useCan(P.pharmacyReserve);
  const canDispense = useCan(P.pharmacyDispense);
  const canRequest = useCan(P.releaseRequest);
  const canConsume = useCan(P.releaseConsume);
  const canLookup = useCan(P.releaseRead);
  const canConfirm = useCan(P.releaseConfirm);
  const [row, setRow] = useState<rx.QueueRow | null>(null);
  const [list, setList] = useState<rx.DispenseRow[]>([]);
  const [places, setPlaces] = useState<string[]>([]);
  const [prep, setPrep] = useState<string[] | null>(null);
  const [recip, setRecip] = useState<string[] | null>(null);
  const [qty, setQty] = useState('');
  const [place, setPlace] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [recipient, setRecipient] = useState('');
  const [less, setLess] = useState<{ required: boolean; reasons: string[] } | null>(null);
  const [lessWhy, setLessWhy] = useState('');
  const [taker, setTaker] = useState<rx.Collector | ''>('');
  const [takerName, setTakerName] = useState('');
  const [check, setCheck] = useState('');
  const [ack, setAck] = useState(false);
  // Asked only after the service said that an allergy is on record.
  const [askWhy, setAskWhy] = useState(false);
  const [why, setWhy] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const o = await rx.order(orderRef);
      setRow(o.row);
      setList(o.dispenses);
      setRecipient((r) => r || o.row.patientLabel || '');
      setError(null);
    } catch (e) { setError(pharmacyError(e, lang)); }
  }, [orderRef, lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);

  // Governed lists and stock places: a failure is shown, never treated as "none".
  useEffect(() => {
    if (!row) return;
    let live = true;
    rx.activeCodes('PREPARATION_CHECKS').then((c) => live && setPrep(c), (e) => live && setError(pharmacyError(e, lang)));
    rx.activeCodes('RECIPIENT_CHECKS').then((c) => live && setRecip(c), (e) => live && setError(pharmacyError(e, lang)));
    rx.lessRules().then((r) => live && setLess(r), (e) => live && setError(pharmacyError(e, lang)));
    rx.stock().then((s) => {
      if (!live) return;
      const p = [...new Set(s.filter((b) => rx.sameMedicine(b, row.productCode) && b.status === 'ACTIVE' && n(b.available) > 0 && b.locationCode).map((b) => b.locationCode as string))];
      setPlaces(p);
      setPlace((cur) => cur || (p.length === 1 ? p[0] : ''));
    }, (e) => live && setError(pharmacyError(e, lang)));
    return () => { live = false; };
  }, [row, lang]);

  const current = list.find((d) => LIVE.includes(d.status)) ?? list[0] ?? null;
  // Given to the wrong person: it does not count as supplied to this patient.
  const handed = list.filter((d) => (d.status === 'HANDED_OVER' || d.status === 'RECONCILED') && !d.givenInErrorAt).reduce((s, d) => s + n(d.quantity), 0);
  const held = list.filter((d) => LIVE.includes(d.status)).reduce((s, d) => s + n(d.quantity), 0);
  const remaining = row ? Math.max(0, n(row.quantity) - handed - held) : 0;

  async function run(step: () => Promise<unknown>, done?: string) {
    setBusy(true); setError(null); setNote(null);
    try {
      await step();
      haptic('tap');
      setNote(done ?? t.step);
      onChanged?.();
      await load();
    } catch (e) {
      if (rx.refusalCode(e) === 'allergy_reason_required') setAskWhy(true);
      await load();
      setError(pharmacyError(e, lang));
    } finally { setBusy(false); }
  }

  if (!row) return error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : <AppText>…</AppText>;
  const st = current?.status;
  const id = current?.dispenseId ?? '';
  const cancelable = !!current && ['RESERVED', 'RELEASE_REQUESTED', 'PREPARED', 'DENIED'].includes(current.status) && canReserve;
  const qtyN = Number(qty.replace(',', '.'));
  const asksWhy = qtyN > 0 && qtyN < remaining && less?.required === true;
  const notSet = [prep && !prep.length ? t.prepNotSet : null, recip && !recip.length ? t.recipNotSet : null].filter(Boolean);

  return (
    <View style={{ gap: space(3) }}>
      <AllergyPanel patientRef={row.patientRef} />
      <AppText variant="title" accessibilityRole="header">{t.dispenses}</AppText>
      {notSet.length ? <AppText accessibilityRole="alert" color={palette.danger}>{t.notSetUp} {notSet.join(', ')}</AppText> : null}
      {list.map((d) => (
        <AppText key={d.dispenseId} variant="secondary">
          {(t as Record<string, string>)[d.status] ?? d.status} · {n(d.quantity)} {unitWord(d.unit, lang)} · {t.batch} <AppText variant="secondary" style={{ fontVariant: ['tabular-nums'] }}>{d.batchNo}</AppText> ({t.expires} {mmYYYY(d.expiryDate)}) · {codeWord(d.locationCode ?? '', lang)}
        </AppText>
      ))}
      {!list.length ? <AppText variant="secondary">{t.noDispense}</AppText> : null}
      {current?.stopRequested ? <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.stop}</AppText> : null}

      {(!current || !LIVE.includes(current.status)) && remaining > 0 ? (
        canReserve ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="caption">{t.remaining}: {remaining} {unitWord(row.unit, lang)}</AppText>
            <TextInput value={qty} onChangeText={setQty} placeholder={`${t.quantity} (≤ ${remaining})`} keyboardType="decimal-pad" accessibilityLabel={t.quantity}
              style={[styles.input, { borderColor: palette.silverMist, color: palette.nightNavy }]} />
            {places.length ? (
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.location}>
                {places.map((p) => <Check key={p} on={place === p} label={codeWord(p, lang)} onPress={() => setPlace(p)} />)}
              </View>
            ) : <AppText variant="secondary" color={palette.danger}>{t.noLocation}</AppText>}
            {asksWhy ? (
              <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.lessWhy}>
                <AppText variant="caption" weight="bold">{t.lessWhy}</AppText>
                {less.reasons.map((c) => <Check key={c} on={lessWhy === c} label={codeWord(c, lang)} onPress={() => setLessWhy(c)} />)}
              </View>
            ) : null}
            <AppText variant="caption">{t.reserveNote}</AppText>
            <Button label={t.reserve} loading={busy} disabled={busy || !place || !(qtyN > 0) || qtyN > remaining || (asksWhy && !lessWhy)}
              onPress={() => void run(() => rx.reserve(row, String(qtyN), place, asksWhy ? lessWhy : ''))} />
          </View>
        ) : <AppText variant="secondary">{t.reserveNoGrant}</AppText>
      ) : null}

      {st === 'RESERVED' ? (canRequest ? (
        <View style={{ gap: space(2) }}>
          {askWhy ? <TextInput value={why} onChangeText={setWhy} placeholder={t.allergyWhy} accessibilityLabel={t.allergyWhy} multiline maxLength={600}
            style={[styles.input, { borderColor: palette.silverMist, color: palette.nightNavy }]} /> : null}
          <Button label={t.requestRelease} loading={busy} disabled={busy || (askWhy && why.trim().length < 3)} onPress={() => void run(() => rx.requestRelease(id, why))} />
        </View>
      ) : <AppText variant="secondary">{t.noGrant}</AppText>) : null}

      {st === 'RELEASE_REQUESTED' ? (
        canDispense ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="caption" weight="bold">{t.prepChecks}</AppText>
            {(prep ?? []).map((c) => <Check key={c} on={picked.includes(c)} label={codeWord(c, lang)} onPress={() => setPicked((x) => (x.includes(c) ? x.filter((y) => y !== c) : [...x, c]))} />)}
            <Button label={t.prepare} loading={busy} disabled={busy || !prep?.length || prep.some((c) => !picked.includes(c))}
              onPress={() => void run(() => rx.prepare(id, picked))} />
          </View>
        ) : <AppText variant="secondary">{t.noGrant}</AppText>
      ) : null}

      {st === 'PREPARED' ? (canConsume ? <Button label={t.consume} loading={busy} disabled={busy} onPress={() => void run(() => rx.consume(id))} /> : <AppText variant="secondary">{t.noGrant}</AppText>) : null}
      {st === 'CONSUME_PENDING' ? (canLookup ? <Button label={t.lookup} loading={busy} disabled={busy} onPress={() => void run(() => rx.statusLookup(id))} /> : <AppText variant="secondary">{t.noGrant}</AppText>) : null}
      {st === 'DENIED' ? <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.denied}</AppText> : null}

      {st === 'AUTHORIZED' && current && !current.stopRequested ? (
        canDispense ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="caption">{t.quantity}: {n(current.quantity)} {unitWord(current.unit, lang)}</AppText>
            <AppText variant="caption" weight="bold">{t.takenBy}</AppText>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.takenBy}>
              {(['PATIENT', 'RELATIVE', 'WARD_STAFF'] as const).map((c) => <Check key={c} on={taker === c} label={t[c]} onPress={() => setTaker(c)} />)}
            </View>
            {/* The name of another person is needed when the hospital's rule says so; the service decides and answers in words. */}
            {taker && taker !== 'PATIENT' ? <TextInput value={takerName} onChangeText={setTakerName} placeholder={t.takerName} accessibilityLabel={t.takerName} maxLength={120}
              style={[styles.input, { borderColor: palette.silverMist, color: palette.nightNavy }]} />
              : <TextInput value={recipient} onChangeText={setRecipient} placeholder={t.recipient} accessibilityLabel={t.recipient}
                style={[styles.input, { borderColor: palette.silverMist, color: palette.nightNavy }]} />}
            <AppText variant="caption" weight="bold">{t.recipientCheck}</AppText>
            <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t.recipientCheck}>
              {(recip ?? []).map((c) => <Check key={c} on={check === c} label={codeWord(c, lang)} onPress={() => setCheck(c)} />)}
            </View>
            <Check on={ack} label={t.instructions} onPress={() => setAck((a) => !a)} />
            {current.witnessRequired ? (
              // The witness confirms with staff ID and PIN, which this app cannot send yet: the pharmacy computer does it.
              <AppText variant="caption" color={palette.danger}>{t.witnessNeeded}</AppText>
            ) : null}
            <Button label={t.handover} loading={busy}
              disabled={busy || !taker || (taker === 'PATIENT' && !recipient.trim()) || !check || !ack || current.witnessRequired}
              onPress={() => taker && void run(() => rx.handover(id, { recipientRef: taker === 'PATIENT' ? recipient : takerName.trim() || t[taker], recipientCheckCode: check, quantity: String(n(current.quantity)), instructionsAcknowledged: ack, collectedBy: taker, recipientName: takerName }), t.done)} />
          </View>
        ) : <AppText variant="secondary">{t.noGrant}</AppText>
      ) : null}

      {current?.status === 'HANDED_OVER' && canConfirm ? (
        <Button variant="secondary" label={t.retryConfirm} loading={busy} disabled={busy} onPress={() => void run(() => rx.retryConfirmation(id))} />
      ) : null}
      {cancelable ? <Button variant="secondary" label={t.cancel} loading={busy} disabled={busy} onPress={() => void run(() => rx.releaseReservation(id), t.cancelled)} /> : null}

      {note ? <AppText accessibilityRole="text" accessibilityLiveRegion="polite" color={palette.techBlue}>{note}</AppText> : null}
      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 16, padding: 14, gap: 4 },
  check: { minHeight: minTarget, borderWidth: 1.5, borderRadius: 12, paddingHorizontal: space(3), flexDirection: 'row', alignItems: 'center', gap: space(2) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  input: { minHeight: minTarget, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, fontSize: 16 },
});
