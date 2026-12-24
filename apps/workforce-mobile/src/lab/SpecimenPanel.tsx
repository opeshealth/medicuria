/**
 * Specimen steps of one lab order on the phone: accept, bedside collection (identity check + label read-back), receipt by a second
 * person, rejection with a governed reason (the service creates the recollection specimen), and result entry per analyte of the
 * test's panel, with correction (supersede) of a result not yet verified and amendment with a reason of a verified one (src/labAmend). All checks are the service's; refusals are shown in words.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { AppText, Badge, Button, Card } from '../components';
import { space } from '../theme';
import { Choices, Field } from '../triage/ui';
import { P, usePermissions } from '../medicuria/permissions';
import {
  ACCESSION, IDENTITY_CHECKS, acceptOrder, collectSpecimen, enterAnalyte, orderDetail, orderResults, receiveSpecimen, rejectSpecimen, rejectionReasons, supersedeAnalyte, testCatalogue,
  type LabResultRow, type OrderDetail, type ReasonConfig, type Specimen, type TestConfig, type ValueKind,
} from './api';
import { labError, sampleWord, useLabT, type LabStrings } from './i18n';
import { useCommand } from './useCommand';
import { analyte, digits, reasonCode, words } from '../drawn/wire/lab/common';
import { AmendReportForm, AmendResultForm } from '../labAmend/Amend';

type Msg = { ok: boolean; text: string } | null;
function Note({ msg }: { msg: Msg }) {
  if (!msg) return null;
  return <AppText accessibilityRole={msg.ok ? undefined : 'alert'} weight="semibold" color={msg.ok ? undefined : '#B42318'}>{msg.text}</AppText>;
}
const say = (text: string) => AccessibilityInfo.announceForAccessibility(text);

/** The specimens of one order, from collection to the entered result. */
export function SpecimenPanel({ orderId }: { orderId: string }) {
  const t = useLabT();
  const perms = usePermissions();
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [results, setResults] = useState<LabResultRow[]>([]);
  const [tests, setTests] = useState<TestConfig[]>([]);
  const [reasons, setReasons] = useState<ReasonConfig[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [msg, setMsg] = useState<Msg>(null);
  const accept = useCommand();

  const load = useCallback(async () => {
    try {
      const o = await orderDetail(orderId);
      setOrder(o);
      setResults(['REQUESTED', 'ACCEPTED', 'CANCELLED'].includes(o.status) ? [] : await orderResults(orderId));
      setError(null);
    } catch (e) { setError(labError(t, e)); }
    setTests(await testCatalogue().catch(() => [])); // without it the tests show by their code
    try { setReasons(await rejectionReasons()); } catch (e) { setReasons([]); setError(labError(t, e)); }
  }, [orderId, t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const done = async (text: string) => { setMsg({ ok: true, text }); say(text); await load(); };
  const fail = (e: unknown) => { const text = labError(t, e); setMsg({ ok: false, text }); say(text); };

  if (!order) return <View style={{ padding: space(4) }}>{error ? <><AppText accessibilityRole="alert">{error}</AppText><Button label={t.retry} variant="secondary" onPress={load} /></> : <AppText>{t.loading}</AppText>}</View>;

  const canSpecimen = perms.includes(P.labSpecimen);
  const canEnter = perms.includes(P.labResultEnter);

  return (
    <View style={{ padding: space(4), gap: space(3) }}>
      {error ? <AppText accessibilityRole="alert">{error}</AppText> : null}
      <Note msg={msg} />
      {order.status === 'REQUESTED' && canSpecimen ? (
        <Button note={accept.pending ? t.resume : null} label={accept.pending ? t.sendAgain : t.accept} loading={accept.busy}
          onPress={() => accept.run((k) => acceptOrder(order.orderId, order.version, k)).then(() => done(t.accepted), fail)} />
      ) : null}
      <AppText variant="title" accessibilityRole="header">{t.specimens}</AppText>
      {order.specimens.length === 0 ? <AppText>{t.none}</AppText> : null}
      {order.specimens.map((s) => (
        <Card key={s.specimenId} style={{ gap: space(2) }}>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), alignItems: 'center' }}>
            <AppText weight="bold" style={{ fontVariant: ['tabular-nums'] }}>{s.accessionNo}</AppText>
            <Badge label={t.st[s.status] ?? s.status} tone={s.status === 'REJECTED' ? 'danger' : s.status === 'RECEIVED' ? 'success' : 'warning'} />
          </View>
          <AppText variant="caption">{[s.specimenTypeCode ? sampleWord(t, s.specimenTypeCode) : null, s.containerCode ? `${t.container} ${s.containerCode}` : null, s.collectedByName].filter(Boolean).join(' · ')}</AppText>
          {s.replacesSpecimenId ? <AppText variant="caption">{t.replaces}</AppText> : null}
          {s.status === 'REJECTED' && s.rejectReasonCode ? <AppText variant="caption">{t.reason}: {reasons?.find((r) => r.reasonCode === s.rejectReasonCode)?.display || words(s.rejectReasonCode)}</AppText> : null}
          {canSpecimen && s.status === 'AWAITING_COLLECTION' ? <CollectForm t={t} s={s} onDone={() => done(t.collected)} onFail={fail} /> : null}
          {canSpecimen && s.status === 'COLLECTED' ? (
            <>
              {s.collectedByMe && order.mayReceiveOwn !== true ? <AppText weight="semibold">{t.youCollected}</AppText> : null}
              <ReceiveForm t={t} s={s} onDone={() => done(t.received)} onFail={fail} />
              <RejectForm t={t} s={s} reasons={reasons} onDone={() => done(t.rejected)} onFail={fail} />
            </>
          ) : null}
          {canEnter && s.status === 'RECEIVED' ? <ResultForm t={t} s={s} order={order} tests={tests} results={results} onDone={(x) => done(x)} onFail={fail} /> : null}
        </Card>
      ))}
      {order.status === 'VERIFIED' ? <AmendReportForm orderId={order.orderId} onDone={(x) => done(x)} /> : null}
    </View>
  );
}

type FormProps = { t: LabStrings; s: Specimen; onDone: () => void; onFail: (e: unknown) => void };

/** Take the specimen: check the patient, then read the label back. */
function CollectForm({ t, s, onDone, onFail }: FormProps) {
  const [ids, setIds] = useState<string[]>([]);
  const [readback, setReadback] = useState('');
  const [container, setContainer] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const cmd = useCommand();
  const submit = () => {
    const rb = readback.trim().toUpperCase();
    if (ids.length < 2) return setErr(t.needTwo);
    if (!ACCESSION.test(rb)) return setErr(t.readbackWrong);
    if (!container.trim()) return setErr(t.needContainer);
    setErr(null);
    cmd.run((k, at) => collectSpecimen(s, ids, rb, container.trim().toUpperCase(), at, k)).then(onDone, onFail);
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.collectTitle}</AppText>
      <Choices<string> multi label={t.idCheck} value={ids} onChange={setIds} options={IDENTITY_CHECKS.map((c) => ({ value: c, label: t.ids[c] }))} />
      <Field label={`${t.readback} — ${t.readbackHint}`} value={readback} onChange={setReadback} />
      <Field label={t.containerCode} value={container} onChange={setContainer} />
      {err ? <AppText accessibilityRole="alert" weight="semibold">{err}</AppText> : null}
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : t.collect} loading={cmd.busy} onPress={submit} />
    </View>
  );
}

/** Receive the specimen in the laboratory, or refuse it. */
function ReceiveForm({ t, s, onDone, onFail }: FormProps) {
  const [readback, setReadback] = useState('');
  const [ok, setOk] = useState<'yes' | 'no' | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const cmd = useCommand();
  const submit = () => {
    if (!ACCESSION.test(readback.trim().toUpperCase())) return setErr(t.readbackWrong);
    if (ok !== 'yes') return setErr(t.codes.condition_not_acceptable);
    setErr(null);
    cmd.run((k) => receiveSpecimen(s, readback, true, k)).then(onDone, onFail);
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.receive}</AppText>
      <Field label={`${t.readback} — ${t.readbackHint}`} value={readback} onChange={setReadback} />
      <Choices<'yes' | 'no'> label={t.status} value={ok ? [ok] : []} onChange={(v) => setOk(v[0] ?? null)} options={[{ value: 'yes', label: t.conditionOk }, { value: 'no', label: t.conditionNo }]} />
      {err ? <AppText accessibilityRole="alert" weight="semibold">{err}</AppText> : null}
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : t.receive} loading={cmd.busy} onPress={submit} />
    </View>
  );
}

function RejectForm({ t, s, reasons, onDone, onFail }: FormProps & { reasons: ReasonConfig[] | null }) {
  const [reason, setReason] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const cmd = useCommand();
  if (reasons && reasons.length === 0) return <AppText>{t.noReasons}</AppText>;
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.rejectTitle}</AppText>
      <Choices<string> label={t.reason} value={reason ? [reason] : []} onChange={(v) => setReason(v[0] ?? null)}
        options={(reasons ?? []).map((r) => ({ value: r.reasonCode, label: r.display || words(r.reasonCode) }))} />
      <Field label={t.note} value={note} onChange={setNote} multiline />
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : t.reject} variant="danger" disabled={!reason} loading={cmd.busy}
        onPress={() => reason && cmd.run((k) => rejectSpecimen(s, reason, note, k)).then(onDone, onFail)} />
    </View>
  );
}

const KINDS: ValueKind[] = ['QUANTITY', 'TEXT', 'NOT_PERFORMED'];
const NUM = /^-?\d+(\.\d+)?$/;

/** Enter the results of one specimen. */
function ResultForm({ t, s, order, tests, results, onDone, onFail }: Omit<FormProps, 'onDone'> & { order: OrderDetail; tests: TestConfig[]; results: LabResultRow[]; onDone: (msg: string) => void }) {
  const about = (code: string) => tests.find((x) => x.testCode === code);
  // Only the tests made on this kind of sample; a test that does not say its sample is kept.
  const fits = (code: string) => { const kind = about(code)?.specimenTypeCode; return !kind || !s.specimenTypeCode || kind === s.specimenTypeCode; };
  const lines = order.panels.filter((p) => fits(p.testCode)).flatMap((p) => (p.requiredAnalytes ?? []).map((a) => ({ test: p.testCode, analyte: a })));
  if (lines.length === 0) return <AppText>{t.noPanel}</AppText>;
  return (
    <View style={{ gap: space(3) }}>
      <AppText variant="headline" accessibilityRole="header">{t.enter}</AppText>
      {lines.map((l) => {
        const mine = results.filter((r) => r.specimenId === s.specimenId && r.testCode === l.test && r.analyteCode === l.analyte);
        const current = mine.find((r) => r.status === 'ENTERED' || r.status === 'VERIFIED');
        return (
          <View key={`${l.test}|${l.analyte}`} style={{ gap: space(1) }}>
            <AnalyteLine t={t} name={`${about(l.test)?.display || analyte(l.test)} · ${analyte(l.analyte)}`} specimenId={s.specimenId} test={l.test} analyte={l.analyte} current={current} onDone={onDone} onFail={onFail} />
            {current?.status === 'VERIFIED' ? <AmendResultForm result={current} all={results} onDone={onDone} /> : null}
          </View>
        );
      })}
    </View>
  );
}

/** One measured value, with its unit. */
function AnalyteLine({ t, name, specimenId, test, analyte, current, onDone, onFail }: {
  t: LabStrings; name: string; specimenId: string; test: string; analyte: string; current?: LabResultRow; onDone: (msg: string) => void; onFail: (e: unknown) => void;
}) {
  const [kind, setKind] = useState<ValueKind>('QUANTITY');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState(current?.unit ?? '');
  const [err, setErr] = useState<string | null>(null);
  const cmd = useCommand();
  const shown = current ? current.valueKind === 'NOT_PERFORMED' ? `${t.kinds.NOT_PERFORMED}: ${words(current.valueText)}` : [current.valueNumeric ?? current.valueText, current.unit].filter((x) => x != null && x !== '').join(' ') : null;
  if (current?.status === 'VERIFIED') return <AppText>{name}: {shown} ({t.verified})</AppText>;
  const submit = () => {
    const v = kind === 'QUANTITY' ? digits(value) : kind === 'TEXT' ? value.trim() : reasonCode(value);
    if (kind === 'NOT_PERFORMED' && !v) return setErr(t.needNotDone);
    if (v.length > 400) return setErr(t.tooLong);
    if (!v) return setErr(t.needValue);
    if (kind === 'QUANTITY' && !NUM.test(v)) return setErr(t.notNumber);
    if (kind === 'QUANTITY' && !unit.trim()) return setErr(t.needUnit);
    setErr(null);
    const e = { testCode: test, analyteCode: analyte, valueKind: kind, value: v, unit: unit.replace(/\s+/g, '') };
    if (current) cmd.run((k, at) => supersedeAnalyte(current.resultId, { ...e, observedAt: at }, k)).then(() => { setValue(''); onDone(t.superseded); }, onFail);
    else cmd.run((k, at) => enterAnalyte(specimenId, { ...e, observedAt: at }, k)).then(() => { setValue(''); onDone(t.saved); }, onFail);
  };
  return (
    <View style={{ gap: space(1) }}>
      <AppText weight="bold">{name}{shown ? `  —  ${t.current}: ${shown}` : ''}</AppText>
      <Choices<ValueKind> label={t.kind} value={[kind]} onChange={(v) => v[0] && setKind(v[0])} options={KINDS.map((k) => ({ value: k, label: t.kinds[k] }))} />
      <Field label={t.value} value={value} onChange={setValue} numeric={kind === 'QUANTITY'} />
      {kind === 'QUANTITY' ? <Field label={t.unit} value={unit} onChange={setUnit} /> : null}
      {err ? <AppText accessibilityRole="alert" weight="semibold">{err}</AppText> : null}
      <Button note={cmd.pending ? t.resume : null} label={cmd.pending ? t.sendAgain : current ? t.correct : t.save} variant={current ? 'secondary' : 'primary'} loading={cmd.busy} onPress={submit} />
    </View>
  );
}
