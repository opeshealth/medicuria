/**
 * Lab board sections fed by the specimen-level service lists: orders waiting to be accepted (GET /orders/status/REQUESTED),
 * the bench worklist of received specimens (GET /worklist), and open critical results with contact attempts (GET /critical/open,
 * POST /critical/{id}/attempts). Acknowledging a critical result is the clinician's step, not offered here.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { router } from 'expo-router';
import { AppText, Badge, Button, CriticalAlert, ListRow, StateView } from '../components';
import { space } from '../theme';
import { Choices, Field } from '../g5/ui';
import { hhmm } from '../g6/ui';
import { featureReady } from '../medicuria/features';
import { staffDirectory, type DirectoryRow } from '../self/api';
import { useSession } from '../shell/session';
import { useA11y } from '../a11y/A11yProvider';
import { critState, critText, outsideDoctors, testNames } from '../drawn/wire/lab/bench';
import { analyte, patientNames, words, type R } from '../drawn/wire/lab/common';
import { P, usePermissions } from '../medicuria/permissions';
import { ATTEMPT_METHODS, ATTEMPT_OUTCOMES, benchWorklist, openCriticals, ordersToAccept, recordAttempt, type BenchSpecimen, type CriticalNotice, type LabOrderRow } from './api';
import { labError, sampleWord, useLabT, type LabStrings } from './i18n';
import { useCommand } from './useCommand';

const openOrder = (orderId: string) => router.push(`/(staff)/lab/${encodeURIComponent(orderId)}` as never);

function Row({ title, sub, onPress, urgent }: { title: string; sub: string; onPress: () => void; urgent?: string | null }) {
  return (
    <ListRow title={title} subtitle={sub} onPress={onPress} accessibilityLabel={`${title}, ${urgent ? `${urgent}, ` : ''}${sub}`}>
      {urgent ? <Badge tone="danger" label={urgent} /> : null}
    </ListRow>
  );
}

/** The hospital's own names of its tests; the code in plain words until they are read. */
function useTestNames(): (code: unknown) => string {
  const [name, setName] = useState<(code: unknown) => string>(() => analyte);
  useEffect(() => { let on = true; testNames().then((f) => { if (on) setName(() => f); }, () => undefined); return () => { on = false; }; }, []);
  return name;
}

/** Orders to accept + received specimens at the bench. Reloads every 30 s like the board. */
export function BenchSection() {
  const t = useLabT();
  const perms = usePermissions();
  const [toAccept, setToAccept] = useState<LabOrderRow[] | null>(null);
  const [bench, setBench] = useState<BenchSpecimen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const testName = useTestNames();
  const load = useCallback(async () => {
    const errs: string[] = [];
    if (perms.includes(P.labSpecimen)) { try { setToAccept(await ordersToAccept()); } catch (e) { errs.push(labError(t, e)); } }
    try { setBench(await benchWorklist()); } catch (e) { errs.push(labError(t, e)); }
    setError(errs.length ? errs.join(' ') : null);
  }, [t, perms]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);
  if (!featureReady('labBenchSpecimens')) return null;
  const prio = (p: string) => (p === 'ROUTINE' ? null : t.priorities[p] ?? words(p));
  return (
    <View style={{ gap: space(2) }}>
      {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
      {toAccept ? (
        <>
          <AppText variant="headline" accessibilityRole="header">{t.toAccept} · {toAccept.length}</AppText>
          {toAccept.length === 0 ? <StateView kind="empty" message={t.acceptEmpty} /> : null}
          {toAccept.map((o) => (
            <Row key={o.orderId} title={(o.testCodes ?? []).map(testName).join(', ') || t.tests} urgent={prio(o.priority)}
              sub={[hhmm(o.requestedAt), o.indication].filter(Boolean).join(' · ')} onPress={() => openOrder(o.orderId)} />
          ))}
        </>
      ) : null}
      <AppText variant="headline" accessibilityRole="header">{t.bench} · {bench?.length ?? '…'}</AppText>
      {!bench && !error ? <StateView kind="loading" /> : null}
      {bench && bench.length === 0 ? <StateView kind="empty" message={t.benchEmpty} /> : null}
      {(bench ?? []).map((s) => (
        <Row key={s.specimenId} title={`${s.accessionNo} · ${(s.testCodes ?? []).map(testName).join(', ')}`} urgent={prio(s.priority)}
          sub={[s.specimenTypeCode ? sampleWord(t, s.specimenTypeCode) : null, hhmm(s.receivedAt), `${t.results}: ${s.enteredResults} ${t.entered}, ${s.verifiedResults} ${t.verified}`].filter(Boolean).join(' · ')}
          onPress={() => openOrder(s.orderId)} />
      ))}
    </View>
  );
}

/** Open critical results and the lab's contact attempts. */
export function CriticalList() {
  const t = useLabT();
  const perms = usePermissions();
  const { language } = useA11y();
  const testName = useTestNames();
  const [patient, setPatient] = useState<(id: unknown) => string>(() => () => '');
  const [rows, setRows] = useState<CriticalNotice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      const xs = await openCriticals(), names = await patientNames(xs.map((x) => x.patientId), language);
      setRows(xs); setPatient(() => names); setError(null);
    } catch (e) { setError(labError(t, e)); }
  }, [t, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);
  const canAttempt = perms.includes(P.labCriticalCall) && featureReady('labCritical');
  return (
    <View style={{ gap: space(3) }}>
      <AppText variant="title" accessibilityRole="header">{t.critical} · {rows?.length ?? '…'}</AppText>
      <AppText variant="caption">{t.ackIsClinician}</AppText>
      {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
      {!rows && !error ? <StateView kind="loading" /> : null}
      {rows && rows.length === 0 ? <StateView kind="empty" message={t.criticalEmpty} /> : null}
      {(rows ?? []).map((n) => (
        <CriticalAlert key={n.notificationId}
          headline={`${patient(n.patientId)} · ${testName(n.testCode)} · ${analyte(n.analyteCode)}: ${critText(n as unknown as R, language)}${n.interpretation ? ` (${t.flags[n.interpretation] ?? words(n.interpretation)})` : ''}`}
          detail={[critState(n as unknown as R, language) && `${language === 'fr' ? 'Validé :' : 'Validated:'} ${critState(n as unknown as R, language)}`, `${t.due} ${hhmm(n.dueAt)}`, `${n.attempts ?? 0} ${t.attempts}`].filter(Boolean).join(' · ')}
          actionLabel={t.open} actionIcon="flask" onAction={() => openOrder(n.orderId)}>
          {n.escalatedAt ? <Badge tone="warning" label={t.escalated} /> : null}
          {canAttempt && n.canRecordCall !== false ? <AttemptForm t={t} n={n} onDone={load} /> : null}
        </CriticalAlert>
      ))}
    </View>
  );
}

function AttemptForm({ t, n, onDone }: { t: LabStrings; n: CriticalNotice; onDone: () => void }) {
  const [method, setMethod] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [reached, setReached] = useState('');
  const [term, setTerm] = useState('');
  const [staff, setStaff] = useState<DirectoryRow[]>([]);
  const { id: me } = useSession();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const cmd = useCommand();
  const asks = outcome === 'REACHED';
  useEffect(() => {
    let live = true;
    if (asks) staffDirectory().then((x) => { if (live) setStaff(x); }, (e) => { if (live) setMsg({ ok: false, text: labError(t, e) }); });
    return () => { live = false; };
  }, [asks, t]);
  // The clinician is chosen by name; nobody records a call to themselves.
  const found = term.trim().length < 2 ? [] : staff.filter((x) => x.userRef && x.userRef !== me && (x.displayName ?? '').toLowerCase().includes(term.trim().toLowerCase())).slice(0, 8);
  // The doctor of a paper request has no account: offered by name, on this alert only.
  const people = [...outsideDoctors([n as unknown as R]), ...found.filter((x) => x.userRef !== n.recipientId || !n.outsideDoctorName).map((x) => ({ value: x.userRef!, label: [x.displayName, x.role].filter(Boolean).join(' · ') }))];
  const submit = async () => {
    if (!method || !outcome) return setMsg({ ok: false, text: t.needAttempt });
    if (asks && !reached) return setMsg({ ok: false, text: t.needReceiver });
    try {
      await cmd.run((k) => recordAttempt(n.notificationId, method, outcome, reached, k));
      setMethod(null); setOutcome(null); setReached(''); setTerm('');
      setMsg({ ok: true, text: t.attemptSaved }); AccessibilityInfo.announceForAccessibility(t.attemptSaved);
      onDone();
    } catch (e) {
      const text = labError(t, e); setMsg({ ok: false, text }); AccessibilityInfo.announceForAccessibility(text);
    }
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.attempt}</AppText>
      <Choices<string> label={t.method} value={method ? [method] : []} onChange={(v) => setMethod(v[0] ?? null)} options={ATTEMPT_METHODS.map((m) => ({ value: m, label: t.methods[m] }))} />
      <Choices<string> label={t.outcome} value={outcome ? [outcome] : []} onChange={(v) => setOutcome(v[0] ?? null)} options={ATTEMPT_OUTCOMES.map((m) => ({ value: m, label: t.outcomes[m] }))} />
      {asks ? <Field label={t.reachedId} value={term} onChange={(v) => { setTerm(v); setReached(''); }} /> : null}
      {asks && people.length ? <Choices<string> label={t.reachedId} value={reached ? [reached] : []} onChange={(v) => setReached(v[0] ?? '')} options={people} /> : null}
      {msg ? <AppText accessibilityRole={msg.ok ? undefined : 'alert'} weight="semibold">{msg.text}</AppText> : null}
      <Button label={cmd.pending ? t.resume : t.attempt} loading={cmd.busy} onPress={submit} />
    </View>
  );
}
