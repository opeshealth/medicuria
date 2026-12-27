/**
 * One referral (M16): its state, deadline, link and documents, the steps the state machine allows that the person holds the grant for,
 * and the transition history. Each step is an explicit, confirmed command carrying the referral's version and one Idempotency-Key per
 * attempt. Proof-bound steps (accept, decline, attendance) offer only issued proofs for this referral; the service re-checks every binding
 * and the independent-checker rule, and its refusals are shown in plain words.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, RefreshControl, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { AppText, Badge, Card, ListRow, RowAction, StateView, Watermark } from '../../../src/components';
import { currentRequestLanguage } from '../../../src/api/client';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { space } from '../../../src/theme';
import { Chip, Field, SectionTitle, useAnnounce } from '../../../src/doctor/ui';
import { idempotencyKey } from '../../../src/medicuria/gateway';
import { P, useCan } from '../../../src/medicuria/permissions';
import {
  allowedActions, CODE_RE, issuedProofs, mayAnswerReferrals, referralAction, referralDetail, referralHistory,
  type IssuedProof, type ProofKind, type ReferralAction, type ReferralDetail, type Transition,
} from '../../../src/referrals/api';
import { referralError, serviceCode, useReferralText } from '../../../src/referrals/text';
import { usePatientNumbers } from '../../../src/reception/numbers';
import { showAs } from '../../../src/drawn/wire/util';

const short = (id: string) => id.slice(0, 8).toUpperCase();
const when = (iso?: string | null) => (iso ? showAs(iso, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, currentRequestLanguage()) : '');
const PROOF: Partial<Record<ReferralAction, ProofKind>> = { accept: 'RECEIVING_DECISION', reject: 'RECEIVING_DECISION', attend: 'FOLLOWUP_VERIFICATION' };
const NEEDS_REASON: ReferralAction[] = ['reject', 'withdraw', 'reopen'];
const DANGER: ReferralAction[] = ['cancel', 'withdraw', 'reject'];
const ICON: Record<ReferralAction, 'shieldCheck' | 'send' | 'tick' | 'close' | 'checkIn' | 'noEntry' | 'back' | 'refresh'> = {
  authorize: 'shieldCheck', send: 'send', accept: 'tick', reject: 'close', attend: 'checkIn', cancel: 'noEntry', withdraw: 'back', reopen: 'refresh',
};

export default function ReferralScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useReferralText();
  const { palette } = useA11y();
  const announce = useAnnounce();
  const mayAuthorize = useCan(P.referralAuthorize), writes = useCan(P.referralCreate), sends = useCan(P.referralSend);
  // The hospital may leave the answer to the referral office; until the setting is read the steps show, and the service decides.
  const [answers, setAnswers] = useState(true);
  useEffect(() => { let live = true; void mayAnswerReferrals().then((yes) => { if (live) setAnswers(yes); }); return () => { live = false; }; }, [id]);
  const reviews = useCan(P.referralReview) && answers;
  const grants: Record<ReferralAction, boolean> = {
    // Whoever writes and sends referrals may also authorize their own, unless the hospital asks for a second person; the service decides.
    authorize: mayAuthorize || (writes && sends), send: sends, accept: reviews, reject: reviews,
    attend: useCan(P.referralAttend), cancel: useCan(P.referralCancel), withdraw: useCan(P.referralWithdraw), reopen: writes,
  };
  const [d, setD] = useState<ReferralDetail | null>(null);
  const numberOf = usePatientNumbers([d?.patient_ref]);
  const [hist, setHist] = useState<Transition[] | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [step, setStep] = useState<ReferralAction | null>(null);
  const [proofs, setProofs] = useState<IssuedProof[] | 'loading' | 'fail'>('loading');
  const [proofId, setProofId] = useState('');
  const [reason, setReason] = useState('');
  const [capacity, setCapacity] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const attempt = useRef<{ sig: string; key: string } | null>(null);

  const load = useCallback(async () => {
    if (!id) return;
    setLoadErr(null);
    try {
      const [detail, history] = await Promise.all([referralDetail(id), referralHistory(id).catch(() => null)]);
      setD(detail); setHist(history);
    } catch (e) { setLoadErr(referralError(e, t.lang)); }
  }, [id, t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { void load(); }, [load]);
  const [openedAt] = useState(() => Date.now());
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const choose = (a: ReferralAction) => {
    setStep(a); setErr(null); setProofId(''); setReason(''); setCapacity('');
    const kind = PROOF[a];
    if (kind && d) {
      setProofs('loading');
      issuedProofs(kind, d.id).then(setProofs).catch(() => setProofs('fail'));
    }
  };

  const ready = (a: ReferralAction) => (!PROOF[a] || !!proofId)
    && (!NEEDS_REASON.includes(a) || CODE_RE.test(reason))
    && (a !== 'accept' || CODE_RE.test(capacity))
    && (a !== 'reject' || !capacity || CODE_RE.test(capacity));

  const submit = (a: ReferralAction) => {
    if (!d || !ready(a)) return;
    const body = {
      expectedVersion: d.version,
      proofId: PROOF[a] ? proofId : null,
      reasonCode: NEEDS_REASON.includes(a) ? reason : null,
      ...(a === 'accept' || (a === 'reject' && capacity) ? { capacityCode: capacity } : {}),
    };
    // One key per intent: retrying the same step on the same version reuses it, so a lost answer is not applied twice.
    const sig = JSON.stringify([d.id, a, body]);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: idempotencyKey() };
    const key = attempt.current.key;
    Alert.alert(t[a], `${t.patient} ${numberOf(d.patient_ref)} · ${t.word(d.reason_code)}`, [
      { text: t.back, style: 'cancel' },
      {
        text: t.confirm, style: DANGER.includes(a) ? 'destructive' : 'default', onPress: () => {
          setBusy(true); setErr(null);
          referralAction(d.id, a, body, key)
            .then(() => { attempt.current = null; announce(t.done); setStep(null); return load(); })
            .catch((e) => {
              const m = referralError(e, t.lang); setErr(m); announce(m);
              if (serviceCode(e) === 'stale_version') { attempt.current = null; void load(); }
            })
            .finally(() => setBusy(false));
        },
      },
    ]);
  };

  if (!d) {
    return (
      <View style={{ flex: 1, backgroundColor: palette.glacier, padding: space(4) }}>
        <Stack.Screen options={{ title: t.detailTitle }} />
        {loadErr ? <StateView kind="error" message={loadErr} onRetry={() => void load()} retryLabel={t.retry} /> : <StateView kind="loading" message={t.loading} />}
      </View>
    );
  }

  const actions = allowedActions(d.status).filter((a) => grants[a]);
  const overdue = !!d.response_deadline && ['SENT', 'AUTHORIZED'].includes(d.status) && Date.parse(d.response_deadline) < openedAt;

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.detailTitle }} />
      <Watermark size={360} />
      <ScrollView contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {loadErr ? <AppText accessibilityRole="alert" color={palette.danger}>{loadErr}</AppText> : null}
        <Card>
          <ListRow title={t.word(d.reason_code)}
            values={[
              { label: t.patient, value: numberOf(d.patient_ref) },
              { label: t.status, value: t.word(d.status) },
              ...(d.urgency ? [{ label: t.urgency, value: t.word(d.urgency), tone: d.urgency === 'EMERGENCY' ? 'danger' as const : d.urgency === 'URGENT' ? 'warning' as const : 'normal' as const }] : []),
              ...(d.response_deadline ? [{ label: t.deadline, value: when(d.response_deadline), tone: overdue ? 'danger' as const : 'normal' as const }] : []),
              { label: t.created, value: when(d.created_at) },
              { label: t.link, value: d.link ? t.linked : t.notLinked },
              { label: t.attachments, value: String(d.attachments?.length ?? 0) },
              ...(d.lastTransitionReason ? [{ label: t.lastReason, value: t.word(d.lastTransitionReason) }] : []),
            ]}
            actions={<RowAction label={t.openChart} icon="records" onPress={() => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: d.patient_ref } } as never)} />}>
            {overdue ? <Badge tone="danger" label={t.overdue} /> : null}
            {d.openEscalations > 0 ? <Badge tone="warning" label={`${t.escalations}: ${d.openEscalations}`} /> : null}
          </ListRow>
        </Card>

        <Card>
          <SectionTitle>{t.actions}</SectionTitle>
          {actions.length === 0 ? <StateView kind="empty" message={t.noAction} /> : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {actions.map((a) => <RowAction key={a} label={t[a]} icon={ICON[a]} tone={step === a ? 'primary' : DANGER.includes(a) ? 'danger' : 'secondary'} disabled={busy} onPress={() => choose(a)} />)}
            </View>
          )}
          {['DRAFT', 'AUTHORIZED'].includes(d.status) ? <AppText variant="secondary" color={palette.slate}>{t.independent}</AppText> : null}
          {!answers && d.status === 'SENT' ? <AppText variant="secondary" color={palette.slate}>{t.answerOffice}</AppText> : null}
          {['ACCEPTED', 'ATTENDED'].includes(d.status) ? <AppText variant="secondary" color={palette.slate}>{t.closeWeb}</AppText> : null}
          {step ? (
            <View style={{ gap: space(3), marginTop: space(3) }}>
              {PROOF[step] ? (
                <View style={{ gap: space(2) }}>
                  <AppText weight="semibold">{t.proof}</AppText>
                  {proofs === 'loading' ? <StateView kind="loading" message={t.loading} /> : null}
                  {proofs === 'fail' ? <StateView kind="error" message={t.proofFail} onRetry={() => choose(step)} retryLabel={t.retry} /> : null}
                  {Array.isArray(proofs) && proofs.length === 0 ? <StateView kind="empty" message={t.proofNone} /> : null}
                  {Array.isArray(proofs) ? proofs.map((p) => (
                    <Chip key={p.proofId} label={`${short(p.proofId)} · ${t.validUntil} ${when(p.validUntil)}`} selected={proofId === p.proofId} onPress={() => setProofId(p.proofId)} />
                  )) : null}
                </View>
              ) : null}
              {step === 'accept' || step === 'reject' ? (
                <Field label={t.capacity} value={capacity} autoCapitalize="characters" autoCorrect={false} maxLength={64} onChangeText={(v) => setCapacity(v.toUpperCase().trim())} />
              ) : null}
              {NEEDS_REASON.includes(step) ? (
                <Field label={t.reasonCode} value={reason} autoCapitalize="characters" autoCorrect={false} maxLength={64} onChangeText={(v) => setReason(v.toUpperCase().trim())} />
              ) : null}
              {(reason && !CODE_RE.test(reason)) || (capacity && !CODE_RE.test(capacity)) ? <AppText color={palette.danger}>{t.badCode}</AppText> : null}
              {err ? <AppText accessibilityRole="alert" weight="semibold" color={palette.danger}>{err}</AppText> : null}
              <RowAction label={t[step]} icon={ICON[step]} tone={DANGER.includes(step) ? 'danger' : 'primary'} disabled={busy || !ready(step)} onPress={() => submit(step)} />
            </View>
          ) : null}
        </Card>

        <Card>
          <SectionTitle>{t.history}</SectionTitle>
          {hist === null ? <StateView kind="error" message={t.loadFail} onRetry={() => void load()} retryLabel={t.retry} /> : hist.length === 0 ? <StateView kind="empty" message={t.historyNone} /> : hist.map((h) => (
            <ListRow key={h.version} title={`${t.word(h.from_status)} → ${t.word(h.to_status)}`}
              values={[{ label: t.created, value: when(h.occurred_at) }, ...(h.reason_code ? [{ label: t.reason, value: t.word(h.reason_code) }] : [])]} />
          ))}
        </Card>
      </ScrollView>
    </View>
  );
}
