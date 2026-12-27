/** One patient on the ward: allergies, observations, medicine doses, care plans and handover. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NotesPanel } from '../../../src/notes/NotesPanel';
import { VitalsCorrectionPanel } from '../../../src/vitalsFix/VitalsCorrectionPanel';
import { AccessibilityInfo, ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Badge, Button, Card, Screen } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { Choices, Field } from '../../../src/triage/ui';
import { idempotencyKey } from '../../../src/medicuria/gateway';
import {
  administerDose, allergyName, bandTone, checkDose, checkWitness, getInpatient, getPickLists, getStaffDirectory, news2Preview, pickLabel,
  escalationRef, prepareObservations, previewFromObs, recordNotGiven, resumeObservations, reviewTime, SCAN_UNAVAILABLE, sendObservations, submitHandover,
  type Avpu, type DoseCheck, type InpatientRecord, type MarDose, type NotGiven, type ObsDraft, type PickLists, type ScanUnavailable, type StaffEntry,
} from '../../../src/ward/api';
import { doseText, routeWords } from '../../../src/ward/routes';
import { answerCode, maybeRecorded } from '../../../src/ward/answers';
import { patientLine, useWardT, wardError } from '../../../src/ward/i18n';
import { people, type People } from '../../../src/drawn/wire/doctor/common';
import type { Ctx } from '../../../src/drawn/wire/types';
import { hospitalToday, showDateTime } from '../../../src/drawn/wire/util';
import { batchAsked, doseDetails, sitesFor } from '../../../src/ward/doseDetails';
import { readingName, readingValue } from '../../../src/drawn/wire/ward/common';
import { WardPatientPanels } from '../../../src/medOrders/PatientSafetyPanels';

const num = (v: string) => { const n = Number(v.replace(',', '.')); return v.trim() === '' || !Number.isFinite(n) ? undefined : n; };

/** Ward patient for nurses: allergies, latest observations with a NEWS2 preview, observation entry, MAR with bedside check / witness / give / not given, care plans and handover. */
export default function WardPatient() {
  const { id, patient } = useLocalSearchParams<{ id: string; patient: string }>();
  const t = useWardT();
  const { palette, speak, haptic, language } = useA11y();
  const lang = language === 'fr' ? 'fr' : 'en';
  const time = (iso: string | null | undefined) => showDateTime(iso, lang);
  const ctx: Ctx = { desk: 'ward_nurse', lang, userId: '' };
  /** Kept with the id it was read for, so another patient's name can never stand over this record. */
  const [named, setNamed] = useState<{ id: string; who: People | null } | null>(null);
  const [rec, setRec] = useState<InpatientRecord | null>(null);
  const [pick, setPick] = useState<{ data: PickLists | null; error: unknown }>({ data: null, error: null });
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [f, setF] = useState({ rr: '', hr: '', sbp: '', temp: '', spo2: '' });
  const [o2, setO2] = useState(false);
  const [avpu, setAvpu] = useState<Avpu[]>([]);
  const draft = useRef<ObsDraft | null>(null);
  const sending = useRef(false);
  const [obsProblem, setObsProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!id || !patient) { setError(t.loadError); return; }
    try { setRec(await getInpatient(String(id).toLowerCase(), String(patient).toLowerCase())); setError(null); } catch (e) { setError(wardError(t, e)); }
    const pid = String(patient).toLowerCase();
    people([pid], { desk: 'ward_nurse', lang, userId: '' }).then((who) => setNamed({ id: pid, who }), () => setNamed({ id: pid, who: null }));
    getPickLists().then((data) => setPick({ data, error: null }), (e) => setPick({ data: null, error: e }));
  }, [id, patient, t, lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const announce = (text: string) => { setMsg(text); AccessibilityInfo.announceForAccessibility(text); speak(text); };

  const vitals = { rr: num(f.rr), spo2: num(f.spo2), onOxygen: o2, sbp: num(f.sbp), hr: num(f.hr), temp: num(f.temp), avpu: avpu[0] };
  const preview = news2Preview(vitals);
  const anyVital = [vitals.rr, vitals.spo2, vitals.sbp, vitals.hr, vitals.temp, vitals.avpu].some((x) => x != null);

  async function saveObs() {
    if (!rec || sending.current) return;
    sending.current = true; setBusy(true); setObsProblem(null);
    try {
      draft.current = draft.current ? resumeObservations(draft.current, vitals) : prepareObservations(rec.patientId, rec.encounterId, vitals);
      await sendObservations(draft.current);
      draft.current = null;
      haptic('tap');
      announce(t.saved);
      setF({ rr: '', hr: '', sbp: '', temp: '', spo2: '' }); setO2(false); setAvpu([]);
      load();
    } catch (e) {
      setObsProblem(maybeRecorded(e) ? `${wardError(t, e)} ${t.resume}` : wardError(t, e));
      announce(wardError(t, e));
    } finally { sending.current = false; setBusy(false); }
  }

  if (error) return <Screen><AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText><Button label={t.retry} onPress={load} /></Screen>;
  if (!rec) return <Screen><AppText>{t.loading}</AppText></Screen>;

  const failed = (e: unknown) => <AppText accessibilityRole="alert" color={palette.danger}>{wardError(t, e)}</AppText>;
  const allergies = rec.allergies.ok ? rec.allergies.data.entries.filter((e) => e.status !== 'ENTERED_IN_ERROR' && e.status !== 'INACTIVE') : [];
  const latest = rec.vitals.ok ? previewFromObs(rec.vitals.data) : null;
  const doses = rec.mar.ok ? rec.mar.data.doses : [];
  const pending = doses.filter((d) => d.status === 'DUE' || d.status === 'CHECKED');
  const done = doses.filter((d) => d.status !== 'DUE' && d.status !== 'CHECKED').slice(-10);

  const mine = named?.id === rec.patientId.toLowerCase() ? named : null;
  const name = mine ? patientLine(mine.who, rec.patientId, ctx) : t.loading;

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{name}</AppText>
        {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold">{msg}</AppText> : null}

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.allergies}</AppText>
          {!rec.allergies.ok ? failed(rec.allergies.error) : rec.allergies.data.assessmentState === 'NOT_ASSESSED'
            ? <Badge tone="warning" label={t.allergiesNotAssessed} />
            : rec.allergies.data.assessmentState === 'UNKNOWN' ? <Badge tone="warning" label={t.allergiesUnknown} />
              : rec.allergies.data.entries.length === 0 ? <AppText>{t.allergiesNone}</AppText>
                : allergies.length === 0 ? <AppText>{t.allergiesNoActive}</AppText> : <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {allergies.map((e, i) => <Badge key={i} tone="danger" label={allergyName(e)} />)}
                </View>}
        </Card>

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.latestVitals}</AppText>
          {!rec.vitals.ok ? failed(rec.vitals.error) : rec.vitals.data.length === 0 ? <AppText>{t.noObs}</AppText> : (
            <>
              {rec.vitals.data.map((o) => <AppText key={o.id} variant="secondary">{readingName(o.code).split('|')[lang === 'fr' ? 1 : 0]}: {readingValue({ ...o }, ctx)} · {time(o.measuredAt)} · {t.states[o.status] ?? o.status}</AppText>)}
              {latest ? <Badge tone={bandTone(latest.band)} label={`${t.ewsPreview} ${latest.total} · ${t.bands[latest.band]}${latest.complete ? '' : ` (${t.ewsIncomplete})`}`} /> : null}
              <AppText variant="secondary">{t.ewsPreviewNote}</AppText>
            </>
          )}
        </Card>

        {(
          <Card>
            <AppText variant="headline" accessibilityRole="header">{t.observations}</AppText>
            <Field label={t.rr} value={f.rr} onChange={(v) => setF({ ...f, rr: v })} numeric />
            <Field label={t.spo2} value={f.spo2} onChange={(v) => setF({ ...f, spo2: v })} numeric />
            <Choices<'o2' | 'air'> label={t.spo2} value={[o2 ? 'o2' : 'air']} onChange={(v) => setO2(v[0] === 'o2')}
              options={[{ value: 'air', label: t.onAir }, { value: 'o2', label: t.onOxygen }]} />
            <Field label={t.sbp} value={f.sbp} onChange={(v) => setF({ ...f, sbp: v })} numeric />
            <Field label={t.hr} value={f.hr} onChange={(v) => setF({ ...f, hr: v })} numeric />
            <Field label={t.temp} value={f.temp} onChange={(v) => setF({ ...f, temp: v })} numeric />
            <Choices<Avpu> label={t.avpu} value={avpu} onChange={setAvpu}
              options={(Object.keys(t.avpuWords) as Avpu[]).map((k) => ({ value: k, label: t.avpuWords[k] }))} />
            {anyVital ? <Badge tone={bandTone(preview.band)} label={`${t.ewsPreview} ${preview.total} · ${t.bands[preview.band]}${preview.complete ? '' : ` (${t.ewsIncomplete})`}`} /> : null}
            {obsProblem ? <AppText accessibilityRole="alert" color={palette.danger}>{obsProblem}</AppText> : null}
            <Button label={t.save} onPress={saveObs} loading={busy} disabled={busy || !anyVital} />
          </Card>
        )}

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.mar}</AppText>
          {!rec.mar.ok ? failed(rec.mar.error) : (
            <>
              {!rec.mar.data.safety.complete ? <Badge tone="warning" label={t.safetyIncomplete} /> : null}
              {pick.error ? failed(pick.error) : null}
              {pending.length === 0 ? <AppText>{t.noDoses}</AppText> : null}
              {pending.map((d) => (
                <View key={d.doseId} style={{ gap: space(1), paddingVertical: space(2), borderTopWidth: 1, borderColor: palette.silverMist }}>
                  <AppText weight="bold">{d.medicationDisplay ?? d.medication.code}</AppText>
                  <AppText variant="secondary">{[doseText(d), routeWords(d.route, lang)].filter(Boolean).join(' · ')}</AppText>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                    <Badge tone={d.late ? 'danger' : 'neutral'} label={`${time(d.scheduledAt)} · ${d.late ? t.late : t.status[d.status] ?? d.status}`} />
                  </View>
                  {open !== d.doseId ? <Button label={`${t.give} / ${t.notGiven}`} onPress={() => setOpen(d.doseId)} accessibilityLabel={`${t.give}: ${d.medicationDisplay ?? ''}`} /> : null}
                  {open === d.doseId
                    ? <DoseAction dose={d} name={name} patientId={rec.patientId} pick={pick.data} lang={lang} onClose={() => setOpen(null)} onDone={(text) => { setOpen(null); haptic('tap'); announce(text); load(); }} onError={(e) => announce(wardError(t, e))} />
                    : null}
                </View>
              ))}
              {done.map((d) => (
                <AppText key={d.doseId} variant="secondary">{d.medicationDisplay ?? d.medication.code} · {d.record?.givenLate ? t.givenLate : t.status[d.status] ?? d.status} {time(d.record?.occurredAt)}{d.record?.reasonCode ? ` · ${pickLabel(pick.data, d.record.reasonCode, lang)}` : ''}</AppText>
              ))}
            </>
          )}
        </Card>

        <Card>
          <AppText variant="headline" accessibilityRole="header">{t.carePlans}</AppText>
          {!rec.carePlans.ok ? failed(rec.carePlans.error) : rec.carePlans.data.length === 0 ? <AppText>{t.noCarePlans}</AppText>
            : rec.carePlans.data.map((p) => <AppText key={p.planId}>{t.states[p.status] ?? p.status} · {t.revision} {p.approvedRevision ?? p.latestRevision} · {time(p.createdAt)}</AppText>)}
        </Card>

        {<HandoverForm encounterId={rec.encounterId} patientId={rec.patientId} dueDoseIds={pending.map((d) => d.doseId)} onDone={(text) => { haptic('tap'); announce(text); }} onError={(e) => announce(wardError(t, e))} />}
        <WardPatientPanels patientId={rec.patientId} encounterId={rec.encounterId} />
        <NotesPanel patientId={rec.patientId} encounterId={rec.encounterId} /><VitalsCorrectionPanel patientId={rec.patientId} encounterId={rec.encounterId} />
      </ScrollView>
    </Screen>
  );
}

/** One dose: bedside check -> (witness by a second nurse on their phone) -> record given; or record not given with a policy reason. */
function DoseAction({ dose, name, patientId, pick, lang, onClose, onDone, onError }: {
  dose: MarDose; name: string; patientId: string; pick: PickLists | null; lang: 'en' | 'fr'; onClose: () => void; onDone: (text: string) => void; onError: (e: unknown) => void;
}) {
  const t = useWardT();
  const [busy, setBusy] = useState(false);
  const [method, setMethod] = useState<string[]>([]);
  const [scanRef, setScanRef] = useState('');
  const [why, setWhy] = useState<ScanUnavailable[]>([]);
  const [check, setCheck] = useState<DoseCheck | null>(null);
  const [attestation, setAttestation] = useState<string | null>(null);
  const [lateReason, setLateReason] = useState<string[]>([]);
  const [pack, setPack] = useState({ batch: '', expiry: '', site: '' });
  /** "Not known", with its reason: a dose given is never impossible to record. */
  const [unknown, setUnknown] = useState<{ on: boolean; why: string }>({ on: false, why: '' });
  const [outcome, setOutcome] = useState<NotGiven[]>([]);
  const [reason, setReason] = useState<string[]>([]);
  const [told, setTold] = useState('');
  const [lookAgain, setLookAgain] = useState('');
  const [note, setNote] = useState<string | null>(null);
  // One command id per pending command so a retry after a lost reply is replayed, not recorded twice.
  const keys = useRef({ check: idempotencyKey(), give: idempotencyKey(), outcome: idempotencyKey() });
  const sending = useRef(false);

  if (!pick) return <AppText>{t.noPolicy}</AppText>;
  const sites = sitesFor(pick, dose);
  const manual = pick.identityMethods.find((m) => m.code === method[0])?.manual === true;
  const run = async (fn: () => Promise<void>, which?: 'check' | 'give' | 'outcome') => {
    if (sending.current) return;
    sending.current = true; setBusy(true);
    try { await fn(); } catch (e) {
      // Refused: nothing was recorded, so the corrected entry is a new one. No answer: the same key goes again.
      if (which && !maybeRecorded(e)) keys.current[which] = idempotencyKey();
      if (['check_expired', 'check_required', 'stale_revision'].includes(answerCode(e) ?? '')) { setCheck(null); setAttestation(null); }
      setNote(wardError(t, e)); onError(e);
    } finally { sending.current = false; setBusy(false); }
  };

  const needEscalation = !!outcome[0] && pick.escalationRequiredOutcomes.includes(outcome[0]);
  const reviewAt = reviewTime(lookAgain);

  const doCheck = () => run(async () => {
    const c = await checkDose(patientId, dose, method[0], manual ? { scanUnavailableReason: why[0] } : { scanRef: scanRef.trim() }, keys.current.check);
    keys.current.check = idempotencyKey();
    setCheck(c); setNote(`${t.checkDone} ${t.checkValid} ${showDateTime(c.validUntil, lang)}${c.witnessRequired ? ` — ${t.witnessNeeded}` : ''}`);
  }, 'check');
  const doWitnessCheck = () => run(async () => {
    if (!check) return;
    const w = await checkWitness(check.checkId);
    if (w.attestation) { setAttestation(w.attestation.attestationId); setNote(t.witnessed); } else setNote(w.expired ? t.codes.check_expired : t.notWitnessedYet);
  });
  const doGive = () => run(async () => {
    if (!check) return;
    // The hospital decides whether batch and expiry are written, and which places on the body are offered.
    const typed = doseDetails(pick, dose, pack, hospitalToday(), unknown.on ? unknown.why : null);
    if ('problem' in typed) { setNote(t.detailProblem[typed.problem]); return; }
    await administerDose(patientId, dose, check, { witnessAttestationId: attestation ?? undefined, lateReasonCode: dose.late ? lateReason[0] : undefined, details: typed.details }, keys.current.give);
    keys.current.give = idempotencyKey();
    onDone(t.charted);
  }, 'give');
  const doNotGiven = () => run(async () => {
    await recordNotGiven(patientId, dose, outcome[0], reason[0], needEscalation && reviewAt ? { told, reviewAt } : undefined, keys.current.outcome);
    keys.current.outcome = idempotencyKey();
    onDone(t.charted);
  }, 'outcome');

  return (
    <View style={{ gap: space(2) }}>
      <AppText weight="bold">{name}</AppText>
      {note ? <AppText accessibilityLiveRegion="polite">{note}</AppText> : null}
      {!check ? (
        <>
          <Choices<string> label={t.identity} value={method} onChange={setMethod} options={pick.identityMethods.map((m) => ({ value: m.code, label: pickLabel(pick, m.code, lang) }))} />
          {method[0] && !manual ? <Field label={t.scanRef} value={scanRef} onChange={setScanRef} /> : null}
          {method[0] && manual ? <Choices<ScanUnavailable> label={t.scanWhy} value={why} onChange={setWhy} options={SCAN_UNAVAILABLE.map((v) => ({ value: v, label: t.scanWords[v] }))} /> : null}
          <Button label={t.confirmCheck} onPress={doCheck} loading={busy} disabled={busy || !method[0] || (manual ? !why[0] : !scanRef.trim())} />
        </>
      ) : (
        <>
          {check.witnessRequired && !attestation ? <Button label={t.checkWitness} variant="secondary" onPress={doWitnessCheck} disabled={busy} /> : null}
          {dose.late ? <Choices<string> label={t.lateReason} value={lateReason} onChange={setLateReason} options={(pick.reasonCodes.LATE ?? []).map((c) => ({ value: c, label: pickLabel(pick, c, lang) }))} /> : null}
          <Field label={batchAsked(pick) ? t.batch : `${t.batch} ${t.optional}`} value={pack.batch} onChange={(v) => setPack({ ...pack, batch: v })} />
          <Field label={batchAsked(pick) ? t.expiry : `${t.expiry} ${t.optional}`} value={pack.expiry} onChange={(v) => setPack({ ...pack, expiry: v })} />
          {sites.length ? <Choices<string> label={t.site} value={pack.site ? [pack.site] : []} onChange={(v) => setPack({ ...pack, site: v[0] ?? '' })} options={sites.map((s) => ({ value: s.code, label: s[lang] }))} /> : null}
          {batchAsked(pick) || sites.length ? <Choices<string> label={t.unknownAsk} value={unknown.on ? ['yes'] : []} onChange={(v) => setUnknown({ ...unknown, on: v[0] === 'yes' })} options={[{ value: 'yes', label: t.unknown }]} /> : null}
          {unknown.on ? <Field label={t.unknownWhy} value={unknown.why} onChange={(v) => setUnknown({ ...unknown, why: v })} /> : null}
          <Button label={t.recordGiven} onPress={doGive} loading={busy} disabled={busy || (check.witnessRequired && !attestation) || (dose.late && !lateReason[0])} />
        </>
      )}
      <AppText weight="semibold">{t.notGiven}</AppText>
      <Choices<NotGiven> label={t.notGiven} value={outcome} onChange={(v) => { setOutcome(v); setReason([]); }}
        options={[{ value: 'HELD', label: t.hold }, { value: 'REFUSED', label: t.refuse }, { value: 'OMITTED', label: t.omit }]} />
      {outcome[0] ? <Choices<string> label={t.reason} value={reason} onChange={setReason} options={(pick.reasonCodes[outcome[0]] ?? []).map((c) => ({ value: c, label: pickLabel(pick, c, lang) }))} /> : null}
      {needEscalation ? <><Field label={t.escalationRef} value={told} onChange={setTold} /><Field label={t.reviewAt} value={lookAgain} onChange={setLookAgain} /></> : null}
      {outcome[0] ? <Button label={t.recordNotGiven} variant="secondary" onPress={doNotGiven} disabled={busy || !reason[0] || (needEscalation && (escalationRef(told).length < 6 || !reviewAt))} /> : null}
      <Button label={t.cancel} variant="ghost" onPress={onClose} disabled={busy} />
    </View>
  );
}

/** SBAR handover of this patient to a named receiving nurse (picked from the HR staff directory, as on the web). */
function HandoverForm({ encounterId, patientId, dueDoseIds, onDone, onError }: { encounterId: string; patientId: string; dueDoseIds: string[]; onDone: (t: string) => void; onError: (e: unknown) => void }) {
  const t = useWardT();
  const { palette } = useA11y();
  const [show, setShow] = useState(false);
  const [staff, setStaff] = useState<{ list: StaffEntry[] | null; error: unknown }>({ list: null, error: null });
  const [receiver, setReceiver] = useState<string[]>([]);
  const [s, setS] = useState({ situation: '', background: '', assessment: '', recommendation: '' });
  const [carry, setCarry] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const key = useRef(idempotencyKey());

  const openForm = () => { setShow(true); getStaffDirectory().then((list) => setStaff({ list, error: null }), (error) => setStaff({ list: null, error })); };
  const ready = !!receiver[0] && Object.values(s).every((v) => v.trim());
  async function send() {
    if (!ready) { onError(new Error(t.sbarNeeded)); return; }
    setBusy(true); setProblem(null);
    try {
      await submitHandover(encounterId, patientId, receiver[0], s, { doseIds: carry[0] === 'yes' ? dueDoseIds : [] }, key.current);
      key.current = idempotencyKey();
      setS({ situation: '', background: '', assessment: '', recommendation: '' }); setReceiver([]); setShow(false);
      onDone(t.sent);
    } catch (e) { if (!maybeRecorded(e)) key.current = idempotencyKey(); setProblem(wardError(t, e)); onError(e); } finally { setBusy(false); }
  }
  if (!show) return <Button label={t.handoverPatient} variant="secondary" onPress={openForm} />;
  return (
    <Card>
      <AppText variant="headline" accessibilityRole="header">{t.handoverPatientTitle}</AppText>
      {staff.error ? <AppText accessibilityRole="alert" color={palette.danger}>{t.staffUnavailable} {wardError(t, staff.error)}</AppText> : null}
      {!staff.list && !staff.error ? <AppText>{t.loading}</AppText> : null}
      {staff.list ? <Choices<string> label={t.receiver} value={receiver} onChange={setReceiver}
        options={staff.list.map((e) => ({ value: e.userRef!, label: `${e.displayName} · ${e.role}${e.department ? ` · ${e.department}` : ''}` }))} /> : null}
      <Field label={t.situation} value={s.situation} onChange={(v) => setS({ ...s, situation: v })} multiline />
      <Field label={t.background} value={s.background} onChange={(v) => setS({ ...s, background: v })} multiline />
      <Field label={t.assessment} value={s.assessment} onChange={(v) => setS({ ...s, assessment: v })} multiline />
      <Field label={t.recommendation} value={s.recommendation} onChange={(v) => setS({ ...s, recommendation: v })} multiline />
      {dueDoseIds.length ? <Choices<string> label={`${t.carryDoses} (${dueDoseIds.length})`} value={carry} onChange={setCarry} options={[{ value: 'yes', label: t.carryDoses }]} multi /> : null}
      {problem ? <AppText accessibilityRole="alert" color={palette.danger}>{problem}</AppText> : null}
      <Button label={t.send} onPress={send} loading={busy} disabled={busy || !ready} />
      <Button label={t.cancel} variant="ghost" onPress={() => setShow(false)} disabled={busy} />
    </Card>
  );
}
