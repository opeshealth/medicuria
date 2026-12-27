/**
 * M07 on the phone: the patient's allergy list with record, correct (with reason), "no known allergies" / "unknown", and the
 * reconciliation (prepare, then confirm or reject; a second person only where the hospital asks for one, rule allergy.reconciliation_second_person). Actions are hidden without the grant; the service still decides.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, CriticalAlert, ListRow, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { idempotencyKey } from '../medicuria/gateway';
import { P, useCan } from '../medicuria/permissions';
import { Chip, Field } from '../doctor/ui';
import { errorText } from '../consult/text';
import {
  allergyName, allergySummary, assessAllergies, CATEGORIES, CLINICAL, CONTEXTS, CORRECT_VERIFICATION, CRITICALITY, correctAllergy, DECLARED,
  decideReconciliation, DISPOSITIONS, NEW_VERIFICATION, prepareReconciliation, REASONS, reconciliations, recordAllergy, SOURCES, TYPES,
  type AllergyEntry, type AllergySummary, type Reconciliation,
} from './api';
import { useAllergyText } from './text';
import { showDateTime } from '../drawn/wire/util';

type Mode = { kind: 'none' } | { kind: 'record' } | { kind: 'correct'; entry: AllergyEntry } | { kind: 'assess'; what: 'NO_KNOWN_ALLERGIES' | 'UNKNOWN' } | { kind: 'reconcile' };

export function Pick({ label, options, value, onChange, names }: { label: string; options: readonly string[]; value: string; onChange: (v: string) => void; names: Record<string, string> }) {
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="semibold">{label}</AppText>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {options.map((o) => <Chip key={o} label={names[o] ?? o} selected={value === o} onPress={() => onChange(value === o ? '' : o)} a11yLabel={`${label}: ${names[o] ?? o}`} />)}
      </View>
    </View>
  );
}

/** The allergies of one patient, with the forms to add, change or check them. */
export function AllergyPanel({ patientId }: { patientId: string }) {
  const t = useAllergyText();
  const { palette, language } = useA11y();
  const canRead = useCan(P.allergyRead);
  const canRecord = useCan(P.allergyRecord);
  const canCorrect = useCan(P.allergyCorrect);
  const canAssess = useCan(P.allergyAssess);
  const canReconcile = useCan(P.allergyReconcile);
  const canCheck = useCan(P.allergyReconcileCheck);
  const [sum, setSum] = useState<AllergySummary | null>(null);
  const [recons, setRecons] = useState<Reconciliation[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'none' });
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reconErr, setReconErr] = useState<string | null>(null);
  const working = useRef(false);

  const load = useCallback(() => {
    setErr(null); setReconErr(null);
    allergySummary(patientId).then(setSum, (e) => setErr(errorText(e, language)));
    reconciliations(patientId).then(setRecons, (e) => { setRecons([]); setReconErr(errorText(e, language)); });
  }, [patientId, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) load(); }, [load, canRead]);

  const run = async (fn: () => Promise<{ replay?: boolean } | unknown>) => {
    if (working.current) return;
    working.current = true; setBusy(true); setMsg(null);
    try { const r = await fn() as { replay?: boolean }; setMsg({ ok: true, text: r?.replay ? t.replay : t.saved }); setMode({ kind: 'none' }); load(); }
    catch (e) { setMsg({ ok: false, text: errorText(e, language) }); }
    finally { working.current = false; setBusy(false); }
  };

  if (!canRead) return null;
  const open = recons.find((r) => r.status === 'SUBMITTED');
  return (
    <Card style={{ gap: space(3) }}>
      <AppText variant="headline" accessibilityRole="header">{t.title}</AppText>
      {err ? <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} /> : !sum ? <StateView kind="loading" message={t.loading} /> : (
        <>
          {sum.assessmentState === 'NOT_ASSESSED' ? <CriticalAlert headline={t.NOT_ASSESSED} /> : <AppText weight="semibold">{(t as Record<string, unknown>)[sum.assessmentState] as string ?? sum.assessmentState}</AppText>}
          {sum.entries.length === 0 ? <AppText>{t.none}</AppText> : sum.entries.map((e) => (
            <ListRow key={e.allergyId} title={allergyName(e)}
              subtitle={[t.v[e.type] ?? e.type, e.category ? t.v[e.category] : null, e.criticality ? `${t.criticality}: ${t.v[e.criticality] ?? e.criticality}` : null, e.clinicalStatus && e.clinicalStatus !== 'active' ? t.v[e.clinicalStatus] ?? e.clinicalStatus : null].filter(Boolean).join(' · ')}
              values={[{ label: t.verification, value: t.v[e.verificationStatus] ?? e.verificationStatus, tone: e.criticality === 'high' ? 'danger' : 'normal' }]}
              actions={canCorrect ? <RowAction label={t.correct} icon="edit" onPress={() => setMode({ kind: 'correct', entry: e })} accessibilityLabel={`${t.correct}, ${allergyName(e)}`} /> : null} />
          ))}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {canRecord ? <RowAction label={t.record} icon="plus" tone="primary" onPress={() => setMode({ kind: 'record' })} /> : null}
            {canAssess && sum.entries.length === 0 ? <RowAction label={t.noKnown} icon="tick" onPress={() => setMode({ kind: 'assess', what: 'NO_KNOWN_ALLERGIES' })} /> : null}
            {canAssess && sum.entries.length === 0 ? <RowAction label={t.unknown} icon="alert" onPress={() => setMode({ kind: 'assess', what: 'UNKNOWN' })} /> : null}
            {canReconcile && !open && !reconErr ? <RowAction label={t.reconcile} icon="list" onPress={() => setMode({ kind: 'reconcile' })} /> : null}
          </View>
          {reconErr ? <AppText accessibilityRole="alert" color={palette.danger}>{t.reconFail} {reconErr}</AppText> : null}
          {open ? <OpenRecon key={open.reconciliationId} r={open} canCheck={canCheck} canCancel={canReconcile} busy={busy} onDecide={(d, reason, key) => run(() => decideReconciliation(open.reconciliationId, d, reason, key))} /> : null}
          {mode.kind === 'record' || mode.kind === 'correct' ? <EntryForm key={mode.kind === 'correct' ? mode.entry.allergyId : 'new'} entry={mode.kind === 'correct' ? mode.entry : undefined} busy={busy}
            onCancel={() => setMode({ kind: 'none' })}
            onSave={(input, key) => run(() => mode.kind === 'correct' ? correctAllergy(mode.entry, input, key) : recordAllergy(patientId, input, key))} /> : null}
          {mode.kind === 'assess' ? <AssessForm what={mode.what} busy={busy} onCancel={() => setMode({ kind: 'none' })} onSave={(source, reason, key) => run(() => assessAllergies(patientId, mode.what, source, reason, key))} /> : null}
          {mode.kind === 'reconcile' ? <ReconForm entries={sum.entries} busy={busy} onCancel={() => setMode({ kind: 'none' })}
            onSave={(ctx, declared, source, lines, key) => run(() => prepareReconciliation(patientId, ctx, declared, source, lines, key))} /> : null}
        </>
      )}
      {msg ? <AppText accessibilityRole="alert" weight="semibold" color={msg.ok ? palette.success : palette.danger}>{msg.text}</AppText> : null}
    </Card>
  );
}

function Actions({ busy, onCancel, onSave, saveLabel }: { busy: boolean; onCancel: () => void; onSave: () => void; saveLabel: string }) {
  const t = useAllergyText();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      <RowAction label={saveLabel} icon="tick" tone="primary" disabled={busy} onPress={onSave} />
      <RowAction label={t.cancel} icon="close" disabled={busy} onPress={onCancel} />
    </View>
  );
}

/** Write a new allergy, or change one already recorded. */
function EntryForm({ entry, busy, onCancel, onSave }: { entry?: AllergyEntry; busy: boolean; onCancel: () => void; onSave: (e: Parameters<typeof recordAllergy>[1], key: string) => void }) {
  const t = useAllergyText();
  const { palette } = useA11y();
  const key = useRef(idempotencyKey());
  const [substance, setSubstance] = useState(entry ? allergyName(entry) : '');
  const [type, setType] = useState(entry?.type ?? 'allergy');
  const [category, setCategory] = useState(entry?.category ?? '');
  const [criticality, setCriticality] = useState(entry?.criticality ?? '');
  const [verification, setVerification] = useState(entry?.verificationStatus ?? 'unconfirmed');
  const [clinical, setClinical] = useState(entry?.clinicalStatus ?? 'active');
  const [source, setSource] = useState(entry?.sourceType ?? 'CLINICIAN');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const coded = !!entry?.substance?.system;
  const save = () => {
    if (!coded && !substance.trim()) { setProblem(t.substanceNeeded); return; }
    if (entry && !reason) { setProblem(t.reasonNeeded); return; }
    setProblem(null);
    onSave({ type, category: category || undefined, criticality: criticality || undefined, verificationStatus: verification, clinicalStatus: clinical, substanceText: substance, sourceType: source, reasonCode: reason || undefined }, key.current);
  };
  return (
    <View style={{ gap: space(3) }}>
      <AppText weight="bold">{entry ? `${t.correcting} ${allergyName(entry)}` : t.record}</AppText>
      {coded ? <AppText variant="secondary">{t.coded}</AppText> : <Field label={t.substance} value={substance} onChangeText={setSubstance} maxLength={200} editable={!entry} />}
      <Pick label={t.type} options={TYPES} value={type} onChange={(v) => setType(v || 'allergy')} names={t.v} />
      <Pick label={t.category} options={CATEGORIES} value={category} onChange={setCategory} names={t.v} />
      <Pick label={t.criticality} options={CRITICALITY} value={criticality} onChange={setCriticality} names={t.v} />
      <Pick label={t.verification} options={entry ? CORRECT_VERIFICATION : NEW_VERIFICATION} value={verification} onChange={(v) => setVerification(v || 'unconfirmed')} names={t.v} />
      {entry && verification !== 'entered-in-error' ? <Pick label={t.clinical} options={CLINICAL} value={clinical} onChange={(v) => setClinical(v || 'active')} names={t.v} /> : null}
      <Pick label={t.source} options={SOURCES} value={source} onChange={(v) => setSource(v || 'CLINICIAN')} names={t.v} />
      {entry ? <Pick label={t.reason} options={REASONS} value={reason} onChange={setReason} names={t.v} /> : null}
      {problem ? <AppText accessibilityRole="alert" color={palette.danger}>{problem}</AppText> : null}
      <Actions busy={busy} onCancel={onCancel} onSave={save} saveLabel={entry ? t.correct : t.save} />
    </View>
  );
}

function AssessForm({ what, busy, onCancel, onSave }: { what: 'NO_KNOWN_ALLERGIES' | 'UNKNOWN'; busy: boolean; onCancel: () => void; onSave: (source: string, reason: string | undefined, key: string) => void }) {
  const t = useAllergyText();
  const { palette } = useA11y();
  const key = useRef(idempotencyKey());
  const [source, setSource] = useState('PATIENT');
  const [reason, setReason] = useState('');
  const [problem, setProblem] = useState(false);
  return (
    <View style={{ gap: space(3) }}>
      <AppText weight="bold">{what === 'UNKNOWN' ? t.unknown : t.noKnown}</AppText>
      <Pick label={t.source} options={SOURCES} value={source} onChange={(v) => setSource(v || 'PATIENT')} names={t.v} />
      <Pick label={t.reason} options={REASONS} value={reason} onChange={setReason} names={t.v} />
      {problem ? <AppText accessibilityRole="alert" color={palette.danger}>{t.reasonNeeded}</AppText> : null}
      <Actions busy={busy} onCancel={onCancel} saveLabel={t.save} onSave={() => { if (what === 'UNKNOWN' && !reason) { setProblem(true); return; } onSave(source, reason || undefined, key.current); }} />
    </View>
  );
}

/** Go through the known allergies with the patient. */
function ReconForm({ entries, busy, onCancel, onSave }: {
  entries: AllergyEntry[]; busy: boolean; onCancel: () => void;
  onSave: (ctx: string, declared: string, source: string, lines: { allergyId: string; observedVersion: number; disposition: string; reasonCode?: string }[], key: string) => void;
}) {
  const t = useAllergyText();
  const { palette } = useA11y();
  const key = useRef(idempotencyKey());
  const [ctx, setCtx] = useState('ADMISSION');
  const [declared, setDeclared] = useState(entries.length ? 'HAS_ALLERGIES' : 'NO_KNOWN_ALLERGIES');
  const [source, setSource] = useState('PATIENT');
  const [disp, setDisp] = useState<Record<string, { d: string; r: string }>>({});
  const [problem, setProblem] = useState(false);
  const save = () => {
    const lines = entries.map((e) => { const x = disp[e.allergyId] ?? { d: 'CONFIRM_CURRENT', r: '' }; return { allergyId: e.allergyId, observedVersion: e.version, disposition: x.d, reasonCode: x.r || undefined }; });
    if (lines.some((l) => l.disposition !== 'CONFIRM_CURRENT' && !l.reasonCode)) { setProblem(true); return; }
    onSave(ctx, declared, source, lines, key.current);
  };
  return (
    <View style={{ gap: space(3) }}>
      <AppText weight="bold">{t.reconcile}</AppText>
      <Pick label={t.context} options={CONTEXTS} value={ctx} onChange={(v) => setCtx(v || 'ADMISSION')} names={t.v} />
      {entries.length ? <AppText variant="secondary" weight="semibold">{t.disposition}</AppText> : null}
      {entries.map((e) => {
        const x = disp[e.allergyId] ?? { d: 'CONFIRM_CURRENT', r: '' };
        return (
          <View key={e.allergyId} style={{ gap: space(2) }}>
            <Pick label={allergyName(e)} options={DISPOSITIONS} value={x.d} onChange={(d) => setDisp({ ...disp, [e.allergyId]: { ...x, d: d || 'CONFIRM_CURRENT' } })} names={t.v} />
            {x.d !== 'CONFIRM_CURRENT' ? <Pick label={t.reason} options={REASONS} value={x.r} onChange={(r) => setDisp({ ...disp, [e.allergyId]: { ...x, r } })} names={t.v} /> : null}
          </View>
        );
      })}
      <Pick label={t.declared} options={DECLARED} value={declared} onChange={(v) => setDeclared(v || declared)} names={t.v} />
      <Pick label={t.source} options={SOURCES} value={source} onChange={(v) => setSource(v || 'PATIENT')} names={t.v} />
      <AppText variant="secondary">{t.checkerNote}</AppText>
      {problem ? <AppText accessibilityRole="alert" color={palette.danger}>{t.reasonNeeded}</AppText> : null}
      <Actions busy={busy} onCancel={onCancel} onSave={save} saveLabel={t.submitRecon} />
    </View>
  );
}

/** A check of the allergies that waits for a decision: confirm, refuse or cancel. */
function OpenRecon({ r, canCheck, canCancel, busy, onDecide }: { r: Reconciliation; canCheck: boolean; canCancel: boolean; busy: boolean; onDecide: (d: 'CONFIRM' | 'REJECT' | 'CANCEL', reason: string | undefined, key: string) => void }) {
  const t = useAllergyText();
  const { language } = useA11y();
  const [reason, setReason] = useState('');
  // One command id per decision and reason: pressing again after a lost answer repeats it, another choice is another command.
  const keys = useRef(new Map<string, string>());
  const decide = (d: 'CONFIRM' | 'REJECT' | 'CANCEL', why?: string) => {
    const what = `${d}|${why ?? ''}`;
    if (!keys.current.has(what)) keys.current.set(what, idempotencyKey());
    onDecide(d, why, keys.current.get(what)!);
  };
  return (
    <View style={{ gap: space(2) }}>
      <ListRow title={t.openRecon} subtitle={`${t.v[r.contextType] ?? r.contextType} · ${t.v[r.declaredState] ?? r.declaredState}`}
        values={[{ label: t.preparedAt, value: showDateTime(r.preparedAt, language) }, { label: t.status, value: t.v[r.status] ?? r.status, tone: 'warning' }]}
        actions={<>
          {canCheck ? <RowAction label={t.confirm} icon="tick" tone="primary" disabled={busy} onPress={() => decide('CONFIRM')} /> : null}
          {canCheck ? <RowAction label={t.reject} icon="close" tone="danger" disabled={busy || !reason} onPress={() => decide('REJECT', reason)} /> : null}
          {canCancel ? <RowAction label={t.withdraw} icon="back" disabled={busy} onPress={() => decide('CANCEL', reason || undefined)} /> : null}
        </>} />
      {canCheck ? <Pick label={t.reason} options={REASONS} value={reason} onChange={setReason} names={t.v} /> : null}
    </View>
  );
}
