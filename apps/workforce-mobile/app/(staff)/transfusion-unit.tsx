import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, ScrollView, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Badge, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, radius, space, type } from '../../src/theme';
import { maybeRecorded } from '../../src/ward/answers';
import { showDateTime, showTime } from '../../src/drawn/wire/util';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { P, useCan } from '../../src/medicuria/permissions';
import { getWardPatients, type WardAdmission } from '../../src/ward/api';
import {
  act, compareIdentity, getEvents, getUnit, readWristband, REF, UUID, type Action, type TxEvent, type Unit,
} from '../../src/transfusion/api';
import { txError, txErrorCode, useTxT } from '../../src/transfusion/i18n';
import { productName, READ_BACK, readBackProblem } from '../../src/drawn/wire/lab/blood';
import { say } from '../../src/drawn/wire/lab/common';
import { recordNo } from '../../src/drawn/wire/reception/common';
import { usePatientNumberMap } from '../../src/reception/numbers';
import { usePatientLines } from '../../src/ward/names';
import { ScanField } from '../../src/transfusion/ScanField';

/**
 * One blood unit at the bedside (M15-S05 then M15-S06), as the web BloodBankWorkbench does it:
 * ISSUED: each of two different staff scans the bag and identifies the patient (wristband scan, or choosing the patient when it cannot be read;
 * never a typed reference) -> BEDSIDE_CHECK. A mismatch is a hard stop recorded by the server. ADMINISTER only after two independent passes.
 * ADMINISTERED: observations, reaction report (alerts a doctor), doctor review (not the reporter), completion with volume (blocked while a reaction is open).
 */
const clockMs = (): number => Date.now();

export default function TransfusionUnit() {
  const t = useTxT();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { palette, haptic, highContrast, textScale, language } = useA11y();
  const canCheck = useCan(P.bloodBedsideVerify);
  const canStart = useCan(P.bloodAdminister);
  const canMonitor = useCan(P.bloodMonitor);
  const canReview = useCan(P.bloodReactionReview);

  const [unit, setUnit] = useState<Unit | null>(null);
  const [events, setEvents] = useState<TxEvent[]>([]);
  const [beds, setBeds] = useState<WardAdmission[]>([]);
  const [bedsProblem, setBedsProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'problem'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [stop, setStop] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // bedside
  const [scanUnit, setScanUnit] = useState('');
  const [wristband, setWristband] = useState('');
  const [pick, setPick] = useState(false);
  const [picked, setPicked] = useState('');
  /** The bag's number, read again by the person who starts the transfusion. */
  const [startRef, setStartRef] = useState('');
  // monitoring
  const [obsCode, setObsCode] = useState('');
  const [obsRef, setObsRef] = useState('');
  const [volume, setVolume] = useState('');
  // reaction
  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [signs, setSigns] = useState<string[]>([]);
  const [onsetMin, setOnsetMin] = useState('0');
  const [stopped, setStopped] = useState<'' | 'yes' | 'no'>('');
  const [rxNote, setRxNote] = useState('');
  // review
  const [imput, setImput] = useState('');
  const [rvCategory, setRvCategory] = useState('');
  const [rvSeverity, setRvSeverity] = useState('');
  const [rvNote, setRvNote] = useState('');

  const load = useCallback(async () => {
    if (!id || !UUID.test(id)) { setError(t.codes.not_found); return; }
    try {
      const [u, ev] = await Promise.all([getUnit(id), getEvents(id)]);
      setUnit(u); setEvents(ev); setError(null);
    } catch (e) { setError(txError(t, e)); }
  }, [id, t]);
  const loadBeds = useCallback(() => { getWardPatients().then((b) => { setBeds(b); setBedsProblem(null); }, (e) => setBedsProblem(txError(t, e))); }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    loadBeds();
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, [load, loadBeds]);

  /** The same command keeps its key and first body (the onset is worked out from the clock) until the service answers, so a resend after a lost reply cannot duplicate it. */
  const pending = useRef<{ sig: string; key: string; body: Action } | null>(null);
  const send = async (body: Action, ok: string, after?: () => void) => {
    if (!unit) return;
    const sig = JSON.stringify([unit.unitId, unit.version, body], (k, v) => (k === 'onsetAt' ? onsetMin : v));
    if (pending.current?.sig !== sig) pending.current = { sig, key: idempotencyKey(), body };
    setBusy(true); setNotice(null);
    try {
      const next = await act(unit, pending.current.body, pending.current.key);
      pending.current = null;
      haptic('next');
      setUnit(next); setNotice({ kind: 'ok', text: ok }); after?.();
      getEvents(next.unitId).then(setEvents, () => undefined);
    } catch (e) {
      if (!maybeRecorded(e)) {
        pending.current = null;
        haptic('called');
        if (txErrorCode(e) === 'bedside_identity_mismatch') setStop(true);
        setNotice({ kind: 'problem', text: txError(t, e) });
        await load();
      } else {
        setNotice({ kind: 'problem', text: `${txError(t, e)} ${t.resend}` });
      }
    } finally { setBusy(false); }
  };
  const confirm = (title: string, message: string, danger = false) => new Promise<boolean>((resolve) => {
    Alert.alert(title, message, [
      { text: t.cancel, style: 'cancel', onPress: () => resolve(false) },
      { text: t.confirm, style: danger ? 'destructive' : 'default', onPress: () => resolve(true) },
    ], { cancelable: true, onDismiss: () => resolve(false) });
  });

  // The reserved patient first, then the ward beds: the numbers shown, and the ones a wristband number may be compared with.
  const near = [unit?.reservation?.patientRef, ...beds.map((b) => b.patientId)];
  const numbers = usePatientNumberMap(near), named = usePatientLines(near);
  const no = (p: string) => recordNo(p, numbers.get(p.toLowerCase()));

  if (error) return <Screen><StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /></Screen>;
  if (!unit) return <Screen><StateView kind="loading" message={t.loading} /></Screen>;

  const res = unit.reservation;
  const patient = res?.patientRef ?? null;
  const bedOf = (p: string) => beds.find((b) => b.patientId === p.toLowerCase());
  const who = (p: string) => { const b = bedOf(p); return `${named(p) || t.patient} · ${no(p)}${b ? ` · ${b.ward?.name ?? ''} · ${t.bed} ${b.bed?.label ?? '—'}` : ''}`; };
  const unitWords = `${t.unit} ${unit.unitRef} · ${productName(unit.productCode, language)} · ${unit.groupCode}`;

  const wrist = readWristband(wristband, numbers);
  const bedsidePatient = pick ? (UUID.test(picked) ? picked.toLowerCase() : '') : (wrist.kind === 'patient' ? wrist.patientId : '');
  const identity = compareIdentity(patient, bedsidePatient);
  const unitMatch = scanUnit.trim() ? (scanUnit.trim() === unit.unitRef ? 'match' : 'mismatch') : 'unknown';
  const passed = res?.bedsideChecksPassed ?? 0;

  const start = events.find((e) => e.kind === 'START');
  const startedAt = start ? Date.parse(start.recordedAt) : NaN;
  const minutes = Number.isFinite(startedAt) ? Math.max(0, Math.floor((now - startedAt) / 60_000)) : null;
  const obs = events.filter((e) => e.kind === 'OBSERVATION');
  const lastObs = obs.length ? obs[obs.length - 1] : null;
  const due15 = minutes != null && minutes >= 15 && !obs.some((o) => Number.isFinite(startedAt) && Date.parse(o.recordedAt) > startedAt);
  const time = (iso: string) => showTime(iso, language);

  const input = {
    minHeight: minTarget, borderWidth: highContrast ? 2 : 1, borderColor: highContrast ? palette.ink : palette.silverMist, borderRadius: radius.sm,
    paddingHorizontal: space(3), color: palette.nightNavy, backgroundColor: palette.white, fontSize: type.body * textScale,
  } as const;
  const chips = (words: Record<string, string>, value: string, set: (v: string) => void, allowClear = false) => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {Object.entries(words).map(([code, w]) => (
        <RowAction key={code} label={w} icon={value === code ? 'tick' : 'plus'} tone={value === code ? 'primary' : 'secondary'}
          accessibilityLabel={`${w}${value === code ? ' ✓' : ''}`} onPress={() => set(allowClear && value === code ? '' : code)} />
      ))}
    </View>
  );
  const field = (label: string, node: React.ReactNode, hint?: string) => (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="medium">{label}</AppText>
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

  const recordCheck = () => {
    const ref = scanUnit.trim();
    if (!REF.test(ref) || !UUID.test(bedsidePatient)) {
      setNotice({ kind: 'problem', text: wrist.kind === 'numberNotKnown' && !pick ? t.numberNotKnown : wrist.kind === 'recordNumberOnly' && !pick ? t.recordOnly : wrist.kind === 'unreadable' && !pick ? t.unreadable : t.invalid });
      return;
    }
    void send({ action: 'BEDSIDE_CHECK', scannedUnitRef: ref, scannedPatientRef: bedsidePatient }, t.checkSaved, () => { setScanUnit(''); setWristband(''); setPicked(''); });
  };
  const startTx = async () => {
    // The two checks may be some minutes old: the bag in the hand is compared once more, and nothing is sent when it is another one.
    const wrongBag = readBackProblem(startRef, unit.unitRef);
    if (wrongBag) { haptic('called'); setNotice({ kind: 'problem', text: say(wrongBag, language) }); return; }
    if (!(await confirm(t.start, [t.confirmStart, unitWords, patient ? who(patient) : ''].filter(Boolean).join('\n')))) return;
    void send({ action: 'ADMINISTER' }, t.started, () => setStartRef(''));
  };
  const observe = () => {
    if (!REF.test(obsCode.trim()) || (obsRef.trim() && !REF.test(obsRef.trim()))) { setNotice({ kind: 'problem', text: t.invalid }); return; }
    void send({ action: 'RECORD_OBSERVATION', observationCode: obsCode.trim(), observationRef: obsRef.trim() || null }, t.obsSaved, () => { setObsCode(''); setObsRef(''); });
  };
  const complete = async () => {
    const v = Number(volume);
    if (!/^[0-9]{1,4}$/.test(volume) || v < 1 || v > 2000) { setNotice({ kind: 'problem', text: t.invalid }); return; }
    if (!(await confirm(t.complete, [t.confirmComplete, unitWords, `${v} mL`].join('\n')))) return;
    void send({ action: 'COMPLETE_TRANSFUSION', volumeMl: v }, t.completed, () => setVolume(''));
  };
  const report = async () => {
    const m = Number(onsetMin);
    if (!t.categories[category] || !t.severities[severity] || !(stopped === 'yes' || stopped === 'no') || !/^[0-9]{1,4}$/.test(onsetMin) || rxNote.length > 500) {
      setNotice({ kind: 'problem', text: t.invalid }); return;
    }
    if (!(await confirm(t.reaction, [t.confirmReaction, unitWords, `${t.categories[category]} · ${t.severities[severity]}`].join('\n'), true))) return;
    void send({ action: 'REPORT_REACTION', reaction: {
      category, severity, signs: [...signs].sort(), onsetAt: new Date(clockMs() - m * 60_000).toISOString(), transfusionStopped: stopped === 'yes', note: rxNote.trim() || null,
    } }, t.reactionSaved, () => { setCategory(''); setSeverity(''); setSigns([]); setOnsetMin('0'); setStopped(''); setRxNote(''); });
  };
  const review = () => {
    if (!t.imputabilities[imput] || rvNote.length > 500) { setNotice({ kind: 'problem', text: t.invalid }); return; }
    void send({ action: 'REVIEW_REACTION', review: { imputability: imput, category: rvCategory || null, severity: rvSeverity || null, note: rvNote.trim() || null } },
      t.reviewSaved, () => { setImput(''); setRvCategory(''); setRvSeverity(''); setRvNote(''); });
  };

  const lastReaction = [...events].reverse().find((e) => e.kind === 'REACTION');

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{unitWords}</AppText>
        <ListRow title={patient ? `${t.reservedFor}: ${who(patient)}` : t.patientUnknown}
          values={[
            { label: t.expires, value: showDateTime(unit.expiresAt, language), tone: unit.expired ? 'danger' : 'normal' },
            ...(unit.state === 'ISSUED' ? [{ label: t.checks, value: `${passed}/2`, tone: passed >= 2 ? 'success' as const : 'normal' as const }] : []),
            ...(minutes != null && unit.state === 'ADMINISTERED' ? [{ label: t.sinceStart, value: String(minutes) }] : []),
          ]} />

        {unit.expired ? <CriticalAlert headline={t.expired} /> : null}
        {stop ? <CriticalAlert headline={t.stop} detail={t.stopDetail} /> : null}
        {res?.reactionOpen ? (
          <CriticalAlert headline={t.reactionOpen}
            detail={lastReaction ? [lastReaction.reactionCategory && (t.categories[lastReaction.reactionCategory] ?? lastReaction.reactionCategory),
              lastReaction.reactionSeverity && (t.severities[lastReaction.reactionSeverity] ?? lastReaction.reactionSeverity)].filter(Boolean).join(' · ') : null} />
        ) : null}
        {notice ? (notice.kind === 'problem'
          ? <StateView kind="error" message={notice.text} />
          : <View accessibilityLiveRegion="polite"><Badge tone="success" label={notice.text} /></View>) : null}

        {/* M15-S05 bedside verification */}
        {unit.state === 'ISSUED' && !stop ? section(t.bedside, <>
          <AppText variant="secondary">{t.bedsideWhy}</AppText>
          {passed >= 2 ? <Badge tone="success" label={t.checksDone} /> : null}
          {canCheck && passed < 2 ? <>
            <ScanField label={t.scanUnit} value={scanUnit} onChange={setScanUnit} />
            {unitMatch !== 'unknown' ? <Badge tone={unitMatch === 'match' ? 'success' : 'danger'} label={unitMatch === 'match' ? t.unitSame : t.unitDifferent} /> : null}
            {pick ? field(t.choosePatient, (
              <View style={{ gap: space(2) }}>
                {bedsProblem ? <StateView kind="error" message={bedsProblem} onRetry={loadBeds} retryLabel={t.retry} /> : null}
                {beds.map((b) => (
                  <RowAction key={b.id} label={`${[named(b.patientId), no(b.patientId)].filter(Boolean).join(' · ')} · ${b.ward?.name ?? ''} · ${t.bed} ${b.bed?.label ?? '—'}`}
                    icon={picked === b.patientId ? 'tick' : 'profile'} tone={picked === b.patientId ? 'primary' : 'secondary'} onPress={() => setPicked(b.patientId)} />
                ))}
              </View>
            )) : <ScanField label={t.scanWristband} value={wristband} onChange={setWristband} />}
            {!pick && wrist.kind === 'recordNumberOnly' ? <AppText variant="secondary" color={palette.warning}>{t.recordOnly}</AppText> : null}
            {!pick && wrist.kind === 'numberNotKnown' ? <AppText variant="secondary" color={palette.warning}>{t.numberNotKnown}</AppText> : null}
            {!pick && wrist.kind === 'unreadable' ? <AppText variant="secondary" color={palette.warning}>{t.unreadable}</AppText> : null}
            <RowAction label={pick ? t.useScan : t.cannotScan} icon={pick ? 'scan' : 'search'} onPress={() => { setPick(!pick); setWristband(''); setPicked(''); }} />
            {bedsidePatient ? <ListRow title={`${t.identifiedAs}: ${who(bedsidePatient)}`}
              leading={<Badge tone={identity === 'match' ? 'success' : identity === 'mismatch' ? 'danger' : 'neutral'}
                label={identity === 'match' ? t.same : identity === 'mismatch' ? t.different : '—'} />} /> : null}
            <RowAction label={t.recordCheck} icon="shieldCheck" tone="primary" disabled={busy} onPress={recordCheck} />
          </> : null}
          {canStart ? <>
            {passed < 2 ? <AppText variant="secondary">{t.needTwo}</AppText> : null}
            {passed >= 2 && !unit.expired ? <ScanField label={say(READ_BACK, language)} value={startRef} onChange={setStartRef} /> : null}
            <RowAction label={t.start} icon="drop" tone={passed >= 2 ? 'primary' : 'secondary'} disabled={busy || passed < 2 || unit.expired || !startRef.trim()} onPress={startTx} />
          </> : null}
        </>) : null}

        {/* M15-S06 monitoring, completion and reaction */}
        {unit.state === 'ADMINISTERED' ? <>
          {canMonitor ? section(t.observe, <>
            <ListRow title={t.lastObs} subtitle={lastObs ? `${time(lastObs.recordedAt)} · ${t.checkpoints[lastObs.observationCode ?? ''] ?? lastObs.observationCode ?? ''}` : t.none} />
            {due15 ? <Badge tone="warning" label={t.due15} /> : null}
            <AppText variant="caption" color={palette.slate}>{t.intervalNote}</AppText>
            {field(t.checkpoint, chips(t.checkpoints, obsCode, setObsCode))}
            {field(t.obsCode, <TextInput value={t.checkpoints[obsCode] ? '' : obsCode} onChangeText={setObsCode} autoCapitalize="characters" autoCorrect={false} accessibilityLabel={t.obsCode} style={input} />)}
            {field(t.obsRef, <TextInput value={obsRef} onChangeText={setObsRef} autoCapitalize="none" autoCorrect={false} accessibilityLabel={t.obsRef} style={input} />)}
            <RowAction label={t.observe} icon="pulse" tone="primary" disabled={busy} onPress={observe} />
          </>) : null}

          {canMonitor && !res?.reactionOpen ? section(t.complete, <>
            {field(t.volume, <TextInput value={volume} onChangeText={setVolume} keyboardType="number-pad" maxLength={4} accessibilityLabel={t.volume} style={input} />, t.volumeHint)}
            <RowAction label={t.complete} icon="tick" tone="primary" disabled={busy} onPress={complete} />
          </>) : null}

          {canMonitor && !res?.reactionOpen ? section(t.reaction, <>
            <AppText variant="secondary">{t.reactionHint}</AppText>
            {field(t.category, chips(t.categories, category, setCategory))}
            {field(t.severity, chips(t.severities, severity, setSeverity))}
            {field(t.signs, (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                {Object.entries(t.signWords).map(([code, w]) => {
                  const on = signs.includes(code);
                  return <RowAction key={code} label={w} icon={on ? 'tick' : 'plus'} tone={on ? 'primary' : 'secondary'} accessibilityLabel={`${w}${on ? ' ✓' : ''}`}
                    onPress={() => setSigns(on ? signs.filter((x) => x !== code) : [...signs, code])} />;
                })}
              </View>
            ))}
            {field(t.onset, <TextInput value={onsetMin} onChangeText={setOnsetMin} keyboardType="number-pad" maxLength={4} accessibilityLabel={t.onset} style={input} />, t.onsetHint)}
            {field(t.stopped, chips({ yes: t.yes, no: t.no }, stopped, (v) => setStopped(v as '' | 'yes' | 'no')))}
            {field(t.note, <TextInput value={rxNote} onChangeText={setRxNote} multiline maxLength={500} accessibilityLabel={t.note} style={input} />)}
            <RowAction label={t.reaction} icon="alert" tone="danger" disabled={busy} onPress={report} />
          </>) : null}

          {canReview && res?.reactionOpen ? section(t.review, <>
            <AppText variant="secondary">{t.notOwnReview}</AppText>
            {field(t.imputability, chips(t.imputabilities, imput, setImput))}
            {field(t.finalCategory, chips(t.categories, rvCategory, setRvCategory, true))}
            {field(t.finalSeverity, chips(t.severities, rvSeverity, setRvSeverity, true))}
            {field(t.note, <TextInput value={rvNote} onChangeText={setRvNote} multiline maxLength={500} accessibilityLabel={t.note} style={input} />)}
            <RowAction label={t.review} icon="stethoscope" tone="primary" disabled={busy} onPress={review} />
          </>) : null}
        </> : null}

        {events.length ? <>
          <AppText variant="headline" accessibilityRole="header">{t.timeline}</AppText>
          {events.map((e, i) => (
            <ListRow key={`${e.kind}-${e.recordedAt}-${i}`} title={`${time(e.recordedAt)} · ${t.kinds[e.kind] ?? e.kind}`}
              subtitle={e.kind === 'REACTION'
                ? [e.reactionCategory && (t.categories[e.reactionCategory] ?? e.reactionCategory), e.reactionSeverity && (t.severities[e.reactionSeverity] ?? e.reactionSeverity),
                  e.reactionSigns?.map((s) => t.signWords[s] ?? s).join(', ')].filter(Boolean).join(' · ')
                : e.kind === 'REACTION_REVIEW' ? (e.imputability ? (t.imputabilities[e.imputability] ?? e.imputability) : null)
                : e.kind === 'COMPLETE' && e.volumeMl != null ? `${t.volume}: ${e.volumeMl}`
                : e.observationCode ? `${t.checkpoints[e.observationCode] ?? e.observationCode}${e.observationRef ? ` · ${e.observationRef}` : ''}` : null}
              leading={e.kind === 'REACTION' ? <Badge tone="danger" label={t.kinds.REACTION} /> : null} />
          ))}
        </> : null}
      </ScrollView>
    </Screen>
  );
}
