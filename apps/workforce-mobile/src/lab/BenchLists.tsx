/**
 * Lab board sections fed by the specimen-level service lists: orders waiting to be accepted (GET /orders/status/REQUESTED),
 * the bench worklist of received specimens (GET /worklist), and open critical results with contact attempts (GET /critical/open,
 * POST /critical/{id}/attempts). Acknowledging a critical result is the clinician's step, not offered here.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { ApiError } from '../api/client';
import { AppText, Badge, Button, Card } from '../components';
import { minTarget, space } from '../theme';
import { Choices, Field } from '../g5/ui';
import { hhmm } from '../g6/ui';
import { featureReady } from '../medicuria/features';
import { idempotencyKey } from '../medicuria/gateway';
import { P, usePermissions } from '../medicuria/permissions';
import { ATTEMPT_METHODS, ATTEMPT_OUTCOMES, benchWorklist, openCriticals, ordersToAccept, recordAttempt, type BenchSpecimen, type CriticalNotice, type LabOrderRow } from './api';
import { labError, useLabT, type LabStrings } from './i18n';

const openOrder = (orderId: string) => router.push(`/(staff)/lab/${encodeURIComponent(orderId)}` as never);

function Row({ title, sub, onPress, urgent }: { title: string; sub: string; onPress: () => void; urgent?: string | null }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}, ${urgent ? `${urgent}, ` : ''}${sub}`} style={{ minHeight: minTarget }}>
      <Card style={{ gap: space(1) }}>
        <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center', flexWrap: 'wrap' }}>
          <AppText weight="bold" style={{ flexShrink: 1 }}>{title}</AppText>
          {urgent ? <Badge tone="danger" label={urgent} /> : null}
        </View>
        <AppText variant="caption">{sub}</AppText>
      </Card>
    </Pressable>
  );
}

/** Orders to accept + received specimens at the bench. Reloads every 30 s like the board. */
export function BenchSection() {
  const t = useLabT();
  const perms = usePermissions();
  const [toAccept, setToAccept] = useState<LabOrderRow[] | null>(null);
  const [bench, setBench] = useState<BenchSpecimen[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const errs: string[] = [];
    if (perms.includes(P.labSpecimen)) { try { setToAccept(await ordersToAccept()); } catch (e) { errs.push(labError(t, e)); } }
    try { setBench(await benchWorklist()); } catch (e) { errs.push(labError(t, e)); }
    setError(errs.length ? errs.join(' ') : null);
  }, [t, perms]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);
  if (!featureReady('labBenchSpecimens')) return null;
  const prio = (p: string) => (p === 'ROUTINE' ? null : p);
  return (
    <View style={{ gap: space(2) }}>
      {error ? <AppText accessibilityRole="alert" weight="semibold">{error}</AppText> : null}
      {toAccept ? (
        <>
          <AppText variant="headline" accessibilityRole="header">{t.toAccept} · {toAccept.length}</AppText>
          {toAccept.length === 0 ? <AppText variant="caption">{t.acceptEmpty}</AppText> : null}
          {toAccept.map((o) => (
            <Row key={o.orderId} title={(o.testCodes ?? []).join(', ') || o.orderId} urgent={prio(o.priority)}
              sub={[hhmm(o.requestedAt), o.indication].filter(Boolean).join(' · ')} onPress={() => openOrder(o.orderId)} />
          ))}
        </>
      ) : null}
      <AppText variant="headline" accessibilityRole="header">{t.bench} · {bench?.length ?? '…'}</AppText>
      {bench && bench.length === 0 ? <AppText variant="caption">{t.benchEmpty}</AppText> : null}
      {(bench ?? []).map((s) => (
        <Row key={s.specimenId} title={`${s.accessionNo} · ${(s.testCodes ?? []).join(', ')}`} urgent={prio(s.priority)}
          sub={[s.specimenTypeCode, hhmm(s.receivedAt), `${t.results}: ${s.enteredResults} ${t.entered}, ${s.verifiedResults} ${t.verified}`].filter(Boolean).join(' · ')}
          onPress={() => openOrder(s.orderId)} />
      ))}
    </View>
  );
}

/** Open critical results and the lab's contact attempts. */
export function CriticalList() {
  const t = useLabT();
  const perms = usePermissions();
  const [rows, setRows] = useState<CriticalNotice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { setRows(await openCriticals()); setError(null); } catch (e) { setError(labError(t, e)); }
  }, [t]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); const i = setInterval(load, 30_000); return () => clearInterval(i); }, [load]);
  const canAttempt = perms.includes(P.labCriticalAck) && featureReady('labCritical');
  return (
    <View style={{ gap: space(3) }}>
      <AppText variant="title" accessibilityRole="header">{t.critical} · {rows?.length ?? '…'}</AppText>
      <AppText variant="caption">{t.ackIsClinician}</AppText>
      {error ? <><AppText accessibilityRole="alert" weight="semibold">{error}</AppText><Button label={t.retry} variant="secondary" onPress={load} /></> : null}
      {rows && rows.length === 0 ? <AppText>{t.criticalEmpty}</AppText> : null}
      {(rows ?? []).map((n) => (
        <Card key={n.notificationId} style={{ gap: space(2) }}>
          <View style={{ flexDirection: 'row', gap: space(2), alignItems: 'center', flexWrap: 'wrap' }}>
            <AppText weight="bold">{n.testCode} · {n.analyteCode}: {[n.value, n.unit].filter(Boolean).join(' ')}</AppText>
            {n.interpretation ? <Badge tone="danger" label={n.interpretation} /> : null}
            {n.escalatedAt ? <Badge tone="warning" label={t.escalated} /> : null}
          </View>
          <AppText variant="caption">{t.due} {hhmm(n.dueAt)} · {n.attempts ?? 0} {t.attempts}</AppText>
          <Button label={t.open} variant="secondary" onPress={() => openOrder(n.orderId)} />
          {canAttempt ? <AttemptForm t={t} n={n} onDone={load} /> : null}
        </Card>
      ))}
    </View>
  );
}

function AttemptForm({ t, n, onDone }: { t: LabStrings; n: CriticalNotice; onDone: () => void }) {
  const [method, setMethod] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<string | null>(null);
  const [reached, setReached] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [key, setKey] = useState<string | null>(null);
  const submit = async () => {
    if (!method || !outcome) return setMsg({ ok: false, text: t.needAttempt });
    if (outcome === 'REACHED' && !reached.trim()) return setMsg({ ok: false, text: t.needReceiver });
    const attemptKey = key ?? idempotencyKey();
    if (!key) setKey(attemptKey);
    try {
      await recordAttempt(n.notificationId, method, outcome, reached, attemptKey);
      setKey(null); setMethod(null); setOutcome(null); setReached('');
      setMsg({ ok: true, text: t.attemptSaved }); AccessibilityInfo.announceForAccessibility(t.attemptSaved);
      onDone();
    } catch (e) {
      if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) setKey(null);
      const text = labError(t, e); setMsg({ ok: false, text }); AccessibilityInfo.announceForAccessibility(text);
    }
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.attempt}</AppText>
      <Choices<string> label={t.method} value={method ? [method] : []} onChange={(v) => setMethod(v[0] ?? null)} options={ATTEMPT_METHODS.map((m) => ({ value: m, label: t.methods[m] }))} />
      <Choices<string> label={t.outcome} value={outcome ? [outcome] : []} onChange={(v) => setOutcome(v[0] ?? null)} options={ATTEMPT_OUTCOMES.map((m) => ({ value: m, label: t.outcomes[m] }))} />
      {outcome === 'REACHED' ? <Field label={t.reachedId} value={reached} onChange={setReached} /> : null}
      {msg ? <AppText accessibilityRole={msg.ok ? undefined : 'alert'} weight="semibold">{msg.text}</AppText> : null}
      <Button label={key ? t.resume : t.attempt} onPress={submit} />
    </View>
  );
}
