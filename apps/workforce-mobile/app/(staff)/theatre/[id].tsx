/** One operation: is the patient ready, the safety checklist step by step, and the exceptions of an emergency. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Switch, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Badge, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { minTarget, radius, space, type } from '../../../src/theme';
import { ApiError } from '../../../src/api/client';
import { people, words, type People } from '../../../src/drawn/wire/doctor/common';
import { patientLine } from '../../../src/ward/i18n';
import { showDateTime } from '../../../src/drawn/wire/util';
import { idempotencyKey } from '../../../src/medicuria/gateway';
import { P, useCan } from '../../../src/medicuria/permissions';
import {
  activeOf, approveException, confirmReadiness, getCase, getConfig, getOperativeSummary, itemsForPhase, LATERALITY, liveProofs, markReady, needsNewTime, phaseDone, PHASES, recordChecklist, recordException, usableConsentExceptions,
  type ConfigRow, type Details, type OperativeSummary, type Phase,
} from '../../../src/theatre/api';
import { theatreError, useTheatreT } from '../../../src/theatre/i18n';

type Answer = { result: '' | 'CONFIRMED' | 'NOT_APPLICABLE'; note: string };

/**
 * One theatre case on a phone: pre-op readiness (M14-S03), the surgical safety checklist phases exactly as the facility configured them,
 * emergency exceptions (record, and approve as a second person) and the operative summary sign-off status. The server decides every gate.
 */
export default function TheatreCase() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheatreT();
  const { palette, highContrast, textScale, language } = useA11y();
  const canRead = useCan(P.theatreRead);
  const canChecklist = useCan(P.theatreChecklist);
  const canReadiness = useCan(P.theatreReadiness);
  // Without the check the surgeon may mark the case ready too (M14Service.readyWithoutCheck).
  const canMarkReady = useCan(P.theatreReadiness, 'm14:perform');
  // The surgeon and the anaesthetist of an emergency record the exception themselves (M14Service.recordException).
  const canException = useCan(P.theatreEmergencyRecord, 'm14:perform', P.theatreAnaesthesia);
  const canApprove = useCan(P.theatreEmergencyApprove);

  const [d, setD] = useState<Details | null>(null);
  const [config, setConfig] = useState<ConfigRow[]>([]);
  const [summary, setSummary] = useState<OperativeSummary | null>(null);
  const [summaryProblem, setSummaryProblem] = useState<string | null>(null);
  const [now, setNow] = useState(0);
  const [who, setWho] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [answers, setAnswers] = useState<Record<string, Answer>>({});
  const [identity, setIdentity] = useState(false);
  const [site, setSite] = useState('');
  const [basis, setBasis] = useState('');
  const [inv, setInv] = useState('');
  const [equip, setEquip] = useState('');
  const [scope, setScope] = useState<'' | 'CONSENT' | 'CHECKLIST'>('');
  const [excPhase, setExcPhase] = useState<'' | Phase>('');
  const [reason, setReason] = useState('');
  const [rationale, setRationale] = useState('');
  /** The second person's words, per exception. */
  const [approvalNotes, setApprovalNotes] = useState<Record<string, string>>({});
  /** One commandId per distinct command content, so a retry after a lost answer is not recorded twice. */
  const keys = useRef(new Map<string, string>());
  const keyFor = (sig: string) => { let k = keys.current.get(sig); if (!k) { k = idempotencyKey(); keys.current.set(sig, k); } return k; };

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const [c, cfg] = await Promise.all([getCase(id), getConfig()]);
      const names = await people([c.case.patientRef], { desk: 'theatre', lang: language, userId: '' }).catch(() => null);
      setWho(() => names); setD(c); setConfig(cfg); setNow(Date.now()); setError(null);
    } catch (e) { setError(theatreError(t, e)); }
    getOperativeSummary(id).then((s) => { setSummary(s); setSummaryProblem(null); }, (e) => { setSummary(null); setSummaryProblem(e instanceof ApiError && e.status === 404 ? null : theatreError(t, e)); });
  }, [id, t, language]);
  useEffect(() => {
    if (!canRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load, canRead]);

  const label = (kind: string, code: string | null) => {
    const c = config.find((x) => x.kind === kind && x.code === code);
    return c ? (language === 'fr' ? c.labelFr : c.labelEn) : words(code) || '—';
  };
  const when = (iso: string | null | undefined) => showDateTime(iso, language) || '—';
  const ask = (title: string, message: string) => new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: t.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: t.confirm, style: 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });
  const run = async (fn: () => Promise<unknown>, after?: () => void) => {
    setBusy(true); setNotice(null);
    try { await fn(); setNotice({ ok: true, text: t.done }); after?.(); }
    catch (e) { setNotice({ ok: false, text: theatreError(t, e) }); }
    finally { await load(); setBusy(false); }
  };

  if (!canRead) return <Screen><StateView kind="error" message={t.codes.capability_denied} /></Screen>;
  if (error) return <Screen><StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /></Screen>;
  if (!d) return <Screen><StateView kind="loading" message={t.loading} /></Screen>;

  const c = d.case;
  const waits = needsNewTime(c); // an emergency took the room: the old time and room no longer stand
  const patient = patientLine(who, c.patientRef, { desk: 'theatre', lang: language, userId: '' });
  const subject = `${patient} · ${label('PROCEDURE', c.procedureCode)}`;
  const open = !['COMPLETED', 'CANCELLED'].includes(c.state);
  const input = {
    minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: radius.sm,
    paddingHorizontal: space(3), color: palette.nightNavy, backgroundColor: palette.white, fontSize: type.body * textScale,
  } as const;
  const chips = (words: Record<string, string>, value: string, set: (v: string) => void) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {Object.entries(words).map(([code, w]) => (
        <RowAction key={code} label={w} icon={value === code ? 'tick' : 'plus'} tone={value === code ? 'primary' : 'secondary'} disabled={busy}
          accessibilityLabel={`${w}${value === code ? ' ✓' : ''}`} onPress={() => set(code)} />
      ))}
    </View>
  );
  const field = (name: string, node: React.ReactNode, hint?: string) => (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="medium">{name}</AppText>
      {node}
      {hint ? <AppText variant="caption" color={palette.slate}>{hint}</AppText> : null}
    </View>
  );
  const section = (title: string, children: React.ReactNode) => (
    <View style={{ gap: space(3), padding: space(4), borderRadius: radius.md, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, backgroundColor: palette.white }}>
      <AppText variant="headline" accessibilityRole="header">{title}</AppText>
      {children}
    </View>
  );

  // ---- checklist: items come only from approved configuration; answers are sent in configured order and stop at the first refusal ----
  const recordPhase = async (phase: Phase) => {
    const done = new Set(d.checklist.filter((r) => r.phase === phase).map((r) => r.itemCode));
    const todo = itemsForPhase(config, phase).filter((i) => !done.has(i.code));
    const bodies = todo.map((i) => ({ i, a: answers[`${phase}:${i.code}`] })).filter((x) => x.a && x.a.result);
    if (bodies.length === 0) { setNotice({ ok: false, text: t.pickOne }); return; }
    if (bodies.some((x) => x.a.result === 'NOT_APPLICABLE' && !x.a.note.trim())) { setNotice({ ok: false, text: t.naNote }); return; }
    setBusy(true); setNotice(null);
    let recorded = 0;
    try {
      for (const { i, a } of bodies) {
        const body = { phase, itemCode: i.code, result: a.result as 'CONFIRMED' | 'NOT_APPLICABLE', note: a.note.trim() || undefined };
        const sig = `checklist|${JSON.stringify(body)}`;
        await recordChecklist(c.caseId, body, keyFor(sig));
        keys.current.delete(sig); recorded++;
      }
      setNotice({ ok: true, text: t.done });
      setAnswers((prev) => Object.fromEntries(Object.entries(prev).filter(([k]) => !k.startsWith(`${phase}:`))));
    } catch (e) {
      setNotice({ ok: false, text: `${theatreError(t, e)}${recorded > 0 ? ` ${t.partial(recorded, bodies.length)}` : ''}` });
    } finally { await load(); setBusy(false); }
  };
  const phaseBlock = (phase: Phase) => {
    const all = itemsForPhase(config, phase);
    const status = d.phaseStatus[phase];
    const answered = d.checklist.filter((r) => r.phase === phase);
    const done = new Set(answered.map((r) => r.itemCode));
    const todo = all.filter((i) => !done.has(i.code));
    return (
      <View key={phase} style={{ gap: space(2) }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
          <AppText variant="body" weight="medium" accessibilityRole="header">{t.phases[phase]}</AppText>
          <Badge tone={phaseDone(status) ? 'success' : status === 'NOT_CONFIGURED' ? 'danger' : 'neutral'} label={t.phaseStatuses[status] ?? status} />
        </View>
        {all.length === 0 ? <StateView kind="empty" message={t.notConfigured} /> : null}
        {answered.map((r, n) => (
          <ListRow key={`${r.itemCode}-${n}`} title={label('CHECKLIST_ITEM', r.itemCode)} subtitle={r.note}
            values={[{ label: t.answered, value: r.result === 'CONFIRMED' ? t.confirmed : t.notApplicable, tone: r.result === 'CONFIRMED' ? 'success' : 'warning' }, { label: t.time, value: when(r.recordedAt) }]} />
        ))}
        {canChecklist && open && todo.length > 0 ? (<>
          {todo.map((i) => {
            const k = `${phase}:${i.code}`; const a = answers[k] ?? { result: '', note: '' };
            const set = (patch: Partial<Answer>) => setAnswers((prev) => ({ ...prev, [k]: { ...a, ...patch } }));
            return (
              <View key={k} style={{ gap: space(2) }}>
                {field(label('CHECKLIST_ITEM', i.code), chips({ CONFIRMED: t.confirmed, NOT_APPLICABLE: t.notApplicable }, a.result, (v) => set({ result: v as Answer['result'] })))}
                {a.result === 'NOT_APPLICABLE' ? field(t.note, <TextInput value={a.note} onChangeText={(v) => set({ note: v })} maxLength={500} accessibilityLabel={`${t.note} ${label('CHECKLIST_ITEM', i.code)}`} style={input} />) : null}
              </View>
            );
          })}
          <RowAction label={t.recordPhase} icon="clipboard" tone="primary" disabled={busy} onPress={() => recordPhase(phase)} />
        </>) : null}
      </View>
    );
  };

  // ---- readiness ----
  const proofs = liveProofs(d.consentProofs, now);
  const consentExceptions = usableConsentExceptions(d);
  const basisWords: Record<string, string> = {
    ...Object.fromEntries(proofs.map((p) => [`proof:${p.proofId}`, `${t.proof} ${p.externalRef}`])),
    ...Object.fromEntries(consentExceptions.map((e) => [`exc:${e.exceptionId}`, `${e.approvedBy ? t.useException : t.useWaitingException} · ${label('EMERGENCY_REASON', e.reasonCode)}`])),
  };
  const submitReadiness = async () => {
    if (!identity || !site || !basis) { setNotice({ ok: false, text: t.fillAll }); return; }
    if (!(await ask(t.readinessTitle, `${subject}. ${t.readinessBody}`))) return;
    const body = {
      expectedVersion: c.version, confirmedLaterality: site,
      consentProofId: basis.startsWith('proof:') ? basis.slice(6) : undefined, consentExceptionId: basis.startsWith('exc:') ? basis.slice(4) : undefined,
      investigationsNote: inv.trim() || undefined, equipmentNote: equip.trim() || undefined,
    };
    const sig = `readiness|${c.caseId}|${JSON.stringify(body)}`;
    await run(async () => { await confirmReadiness(c.caseId, body, keyFor(sig)); keys.current.delete(sig); },
      () => { setIdentity(false); setSite(''); setBasis(''); setInv(''); setEquip(''); });
  };

  const submitReady = async () => {
    if (!(await ask(t.markReadyTitle, `${subject}. ${t.markReadyBody}`))) return;
    const sig = `ready|${c.caseId}|${c.version}`;
    await run(async () => { await markReady(c.caseId, c.version, keyFor(sig)); keys.current.delete(sig); });
  };

  // ---- emergency exceptions ----
  const reasons = activeOf(config, 'EMERGENCY_REASON');
  const submitException = async () => {
    if (!scope || !reason || !rationale.trim() || (scope === 'CHECKLIST' && !excPhase)) { setNotice({ ok: false, text: t.fillAll }); return; }
    if (!(await ask(t.exceptionTitle, `${subject}. ${scope === 'CONSENT' && d.exceptionBeforeConfirmation ? t.exceptionBodyAfter : t.exceptionBody}`))) return;
    const body = { scope, phase: scope === 'CHECKLIST' ? (excPhase as Phase) : undefined, reasonCode: reason, rationale: rationale.trim() };
    const sig = `exception|${c.caseId}|${JSON.stringify(body)}`;
    await run(async () => { await recordException(c.caseId, body, keyFor(sig)); keys.current.delete(sig); },
      () => { setScope(''); setExcPhase(''); setReason(''); setRationale(''); });
  };
  const approve = async (exceptionId: string, needsNote: boolean) => {
    const words2 = (approvalNotes[exceptionId] ?? '').trim();
    if (needsNote && words2.length < 3) { setNotice({ ok: false, text: t.codes.m14_consent_confirmation_note_required }); return; }
    if (!(await ask(t.approveTitle, `${subject}. ${t.approveBody}`))) return;
    const sig = `approve|${c.caseId}|${exceptionId}|${words2}`;
    await run(async () => { await approveException(c.caseId, exceptionId, keyFor(sig), words2 || undefined); keys.current.delete(sig); });
  };

  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{label('PROCEDURE', c.procedureCode)}</AppText>
        <ListRow title={patient}
          leading={c.priority === 'EMERGENCY' ? <Badge tone="danger" label={t.priorities.EMERGENCY} /> : null}
          values={[
            { label: t.state, value: t.states[c.state] ?? c.state },
            { label: t.laterality, value: t.lateralities[c.laterality] ?? c.laterality },
            { label: t.room, value: waits ? '—' : c.roomCode ? label('ROOM', c.roomCode) : '—' },
            { label: t.time, value: waits ? t.needsNewTime : when(c.scheduledStart) },
            { label: t.priority, value: t.priorities[c.priority] ?? c.priority },
          ]}
          actions={<RowAction label={t.retry} icon="refresh" disabled={busy} onPress={load} />} />
        {c.priority === 'EMERGENCY' && open ? <CriticalAlert headline={t.emergencyCase} detail={subject} /> : null}
        {notice ? (notice.ok ? <AppText variant="secondary" accessibilityLiveRegion="polite">{notice.text}</AppText>
          : <StateView kind="error" message={notice.text} />) : null}

        {section(t.readiness, <>
          {d.readiness.map((r) => (
            <ListRow key={r.reviewId} title={t.readinessDone} values={[{ label: t.confirmedSite, value: t.lateralities[r.confirmedLaterality] ?? r.confirmedLaterality, tone: 'success' }, { label: t.time, value: when(r.reviewedAt) }]} />
          ))}
          {d.readinessCheckRequired === false && canMarkReady && c.state === 'BOOKED' ? (<>
            <AppText variant="secondary">{t.noCheck}</AppText>
            <RowAction label={t.markReady} icon="tick" tone="primary" disabled={busy} onPress={submitReady} />
          </>) : null}
          {canReadiness && c.state === 'BOOKED' ? (<>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: minTarget }}>
              <Switch value={identity} onValueChange={setIdentity} disabled={busy} accessibilityLabel={t.identity} />
              <AppText variant="body" style={{ flex: 1 }}>{t.identity}</AppText>
            </View>
            {field(t.confirmedSite, chips(Object.fromEntries(LATERALITY.map((l) => [l, t.lateralities[l]])), site, setSite))}
            {field(t.consent, Object.keys(basisWords).length ? chips(basisWords, basis, setBasis) : <StateView kind="empty" message={t.noProof} />)}
            {field(t.investigations, <TextInput value={inv} onChangeText={setInv} multiline maxLength={1000} accessibilityLabel={t.investigations} style={input} />)}
            {field(t.equipment, <TextInput value={equip} onChangeText={setEquip} multiline maxLength={1000} accessibilityLabel={t.equipment} style={input} />)}
            <RowAction label={t.confirmReadiness} icon="shieldCheck" tone="primary" disabled={busy || !identity || !site || !basis} onPress={submitReadiness} />
          </>) : d.readiness.length === 0 ? <AppText variant="secondary">{t.readinessOnlyBooked}</AppText> : null}
        </>)}

        {section(t.checklist, PHASES.map(phaseBlock))}

        {section(t.exceptions, <>
          {d.exceptions.length === 0 ? <AppText variant="secondary">—</AppText> : null}
          {d.exceptions.map((e) => (
            <View key={e.exceptionId} style={{ gap: space(2) }}>
            <ListRow title={`${t.scopes[e.scope]}${e.phase ? ` · ${t.phases[e.phase] ?? e.phase}` : ''}`} subtitle={e.rationale}
              values={[{ label: t.reason, value: label('EMERGENCY_REASON', e.reasonCode) }, { label: t.state, value: e.approvedBy ? t.approved : t.pending, tone: e.approvedBy ? 'success' : 'warning' }]}
              actions={canApprove && !e.approvedBy ? <RowAction label={t.approve} icon="users" tone="primary" disabled={busy} onPress={() => approve(e.exceptionId, e.scope === 'CONSENT')} /> : null} />
            {canApprove && !e.approvedBy && e.scope === 'CONSENT' ? field(t.approvalNote, <TextInput value={approvalNotes[e.exceptionId] ?? ''} onChangeText={(v) => setApprovalNotes((prev) => ({ ...prev, [e.exceptionId]: v }))} multiline maxLength={500} accessibilityLabel={t.approvalNote} style={input} />) : null}
            </View>
          ))}
          {canException && open ? (c.priority !== 'EMERGENCY' ? <AppText variant="secondary">{t.exceptionOnlyEmergency}</AppText> : (<>
            <AppText variant="body" weight="medium">{t.recordException}</AppText>
            {field(t.scope, chips(t.scopes, scope, (v) => setScope(v as 'CONSENT' | 'CHECKLIST')))}
            {scope === 'CHECKLIST' ? field(t.checklist, chips(t.phases, excPhase, (v) => setExcPhase(v as Phase))) : null}
            {field(t.reason, reasons.length ? chips(Object.fromEntries(reasons.map((r) => [r.code, language === 'fr' ? r.labelFr : r.labelEn])), reason, setReason) : <StateView kind="empty" message={t.noReasons} />)}
            {field(t.rationale, <TextInput value={rationale} onChangeText={setRationale} multiline maxLength={1000} accessibilityLabel={t.rationale} style={input} />)}
            <RowAction label={t.recordException} icon="siren" tone="danger" disabled={busy || !scope || !reason || !rationale.trim() || (scope === 'CHECKLIST' && !excPhase)} onPress={submitException} />
          </>)) : null}
        </>)}

        {section(t.signOff, <>
          {d.outcome ? <ListRow title={t.outcome} subtitle={d.outcome.summary} values={[{ label: t.time, value: when(d.outcome.completedAt) }]} /> : null}
          {summary?.current ? (
            <ListRow title={`${t.summaryVersion} ${summary.current.version}`} subtitle={when(summary.current.preparedAt)}
              values={[{ label: t.signed, value: String(summary.signatures?.length ?? 0), tone: (summary.signatures?.length ?? 0) > 0 ? 'success' : 'warning' }]} />
          ) : summaryProblem ? <StateView kind="error" message={summaryProblem} onRetry={load} retryLabel={t.retry} /> : <AppText variant="secondary">{t.notPrepared}</AppText>}
          <AppText variant="caption" color={palette.slate}>{t.signOnWeb}</AppText>
        </>)}
      </View>
    </Screen>
  );
}
