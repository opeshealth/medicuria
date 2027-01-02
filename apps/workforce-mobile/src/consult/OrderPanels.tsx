/**
 * Consultation order panels on the phone: laboratory, imaging and prescribing. Each panel resolves the visit's patient and encounter,
 * reads the hospital's governed catalogue and sends one command to the owning service. Every refusal from a service is shown in words.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Button, Card } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { idempotencyKey } from '../medicuria/gateway';
import { Chip, Field, SectionTitle, doctorStyles, useAnnounce } from '../doctor/ui';
import {
  allergies, allergiesReady, allergyCheck, allergyName, allergyTickAsked, codeOf, codeSystems, concepts, consultScope, decimal, dispenseUnitNeeded, entryName, labCatalogue, liveAllergies, missingWords, offeredImaging, orderImaging, orderLabTests,
  prescribeMedication, PRIORITIES, protocolQuestions, screeningProtocols, searchApprovedFormulary, SCREEN_OUTCOMES, tickedFor,
  type AllergyCheck, type AllergySummary, type CodeSystem, type Concept, type ConsultScope, type FormularyEntry, type LabCatalogTest, type OfferedExam,
  type Priority, type ScreeningProtocol, type ScreenOutcome,
} from './orders';
import { codeText, errorText, ruleReason, useConsultText, type ConsultText } from './text';

type Load<T> = { kind: 'loading' } | { kind: 'ok'; value: T } | { kind: 'fail'; message: string };

/** Loads once per `key` (and language); `fn` is read at call time. */
function useLoad<T>(fn: () => Promise<T>, lang: 'en' | 'fr', key = ''): [Load<T>, () => void] {
  const [state, setState] = useState<Load<T>>({ kind: 'loading' });
  const reload = useCallback(() => {
    setState({ kind: 'loading' });
    fn().then((value) => setState({ kind: 'ok', value }), (e) => setState({ kind: 'fail', message: errorText(e, lang) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lang, key]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { reload(); }, [reload]);
  return [state, reload];
}

function Feedback({ msg }: { msg: { ok: boolean; text: string } | null }) {
  const { palette } = useA11y();
  if (!msg) return null;
  return <AppText accessibilityRole="alert" weight="semibold" color={msg.ok ? palette.success : palette.danger}>{msg.text}</AppText>;
}

function LoadState({ s, t, onRetry }: { s: Load<unknown>; t: ConsultText; onRetry: () => void }) {
  const { palette } = useA11y();
  if (s.kind === 'loading') return <AppText>{t.loading}</AppText>;
  if (s.kind === 'fail') return <View style={{ gap: space(2) }}><AppText accessibilityRole="alert" color={palette.danger}>{s.message}</AppText><Button label={t.retry} variant="secondary" onPress={onRetry} /></View>;
  return null;
}

function PriorityChips({ value, onChange, t }: { value: Priority; onChange: (p: Priority) => void; t: ConsultText }) {
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="semibold">{t.priority}</AppText>
      <View style={doctorStyles.wrap}>{PRIORITIES.map((p) => <Chip key={p} label={t[p]} selected={value === p} onPress={() => onChange(p)} />)}</View>
    </View>
  );
}

/** One command id per intent: a retry of the same unchanged order reuses it, so the service answers it as a replay. Once it is sent, `null` ends it: the same order again is a new one. */
function useIntent() {
  const last = useRef<{ intent: string; id: string } | null>(null);
  return (intent: string | null) => {
    if (intent === null) { last.current = null; return ''; }
    if (last.current?.intent !== intent) last.current = { intent, id: idempotencyKey() };
    return last.current.id;
  };
}
/** Lets one send run at a time, whatever the fingers do before the button is drawn as busy. */
function useOneAtATime() {
  const working = useRef(false);
  return async (send: () => Promise<void>) => {
    if (working.current) return;
    working.current = true;
    try { await send(); } finally { working.current = false; }
  };
}

// ---------------------------------------------------------------- laboratory

export function LabOrderCard({ visitId, indication: initialIndication }: { visitId: string; indication?: string }) {
  const t = useConsultText();
  const announce = useAnnounce();
  const [catalogue, reload] = useLoad<LabCatalogTest[]>(labCatalogue, t.lang);
  const [picked, setPicked] = useState<string[]>([]);
  const [priority, setPriority] = useState<Priority>('ROUTINE');
  const [indication, setIndication] = useState(initialIndication ?? '');
  const [fasting, setFasting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const intent = useIntent();
  const once = useOneAtATime();

  async function send() {
    setBusy(true); setMsg(null);
    try {
      const scope = await consultScope(visitId);
      const key = intent(JSON.stringify([scope, picked, priority, indication, fasting]));
      await orderLabTests(scope, picked, priority, indication, fasting ? (t.lang === 'fr' ? 'À jeun' : 'Fasting') : undefined, key);
      intent(null); setPicked([]); setMsg({ ok: true, text: t.labSent }); announce(t.labSent);
    } catch (e) {
      const text = errorText(e, t.lang); setMsg({ ok: false, text }); announce(text);
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <SectionTitle>{t.lab}</SectionTitle>
      <LoadState s={catalogue} t={t} onRetry={reload} />
      {catalogue.kind === 'ok' && catalogue.value.length === 0 ? <AppText>{t.labEmpty}</AppText> : null}
      {catalogue.kind === 'ok' ? (
        <View style={doctorStyles.wrap}>
          {catalogue.value.map((x) => {
            const on = picked.includes(x.testCode);
            const name = x.display || x.testCode;
            return <Chip key={x.testCode} label={name} selected={on} onPress={() => setPicked(on ? picked.filter((c) => c !== x.testCode) : [...picked, x.testCode])} />;
          })}
        </View>
      ) : null}
      <PriorityChips value={priority} onChange={setPriority} t={t} />
      <Field label={t.indication} value={indication} onChangeText={setIndication} multiline maxLength={500} />
      <Chip label={t.fasting} selected={fasting} onPress={() => setFasting(!fasting)} />
      <Feedback msg={msg} />
      <Button label={t.sendLab} loading={busy} disabled={busy || picked.length === 0} onPress={() => once(send)} />
    </Card>
  );
}

// ---------------------------------------------------------------- imaging

export function ImagingOrderCard({ visitId }: { visitId: string }) {
  const t = useConsultText();
  const announce = useAnnounce();
  const [exams, reloadExams] = useLoad<OfferedExam[]>(offeredImaging, t.lang);
  const [protocols, reloadProtocols] = useLoad<ScreeningProtocol[]>(screeningProtocols, t.lang);
  const [exam, setExam] = useState<OfferedExam | null>(null);
  const [priority, setPriority] = useState<Priority>('ROUTINE');
  const [question, setQuestion] = useState('');
  const [contrast, setContrast] = useState(false);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [outcome, setOutcome] = useState<ScreenOutcome | ''>('');
  // The patient is or may be pregnant (said by the service): why the doctor clears the examination. Null until the service asks.
  const [clearedWhy, setClearedWhy] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const intent = useIntent();
  const once = useOneAtATime();

  const name = (e: OfferedExam) => (t.lang === 'fr' && e.examFr) || e.examEn;
  const protocol = exam && protocols.kind === 'ok' ? protocols.value.find((p) => p.configKey === exam.modalityCode) : undefined;
  const questions = protocol ? protocolQuestions(protocol.content, t.lang) : [];
  const ready = !!exam && !!protocol && question.trim().length > 0 && questions.every((q) => (answers[q.code] ?? '').trim()) && outcome !== ''
    && (clearedWhy === null || clearedWhy.trim().length > 2);

  async function send() {
    if (!exam || !ready || !outcome) { setMsg({ ok: false, text: t.incomplete }); return; }
    setBusy(true); setMsg(null);
    try {
      const scope = await consultScope(visitId);
      const screeningAnswers = Object.fromEntries(questions.map((q) => [q.code, (answers[q.code] ?? '').trim()]));
      const order = { exam, display: name(exam), priority, indication: question, contrastRequired: contrast, screeningOutcome: outcome, screeningAnswers, ...(clearedWhy ? { confirmReason: clearedWhy } : {}) };
      const r = await orderImaging(scope, order, intent(JSON.stringify([scope, order])));
      const text = `${outcome === 'CLEARED' ? t.imgSent : t.imgSentReview}${r.accessionNumber ? ` ${t.accession}: ${r.accessionNumber}` : ''}`;
      intent(null); setAnswers({}); setOutcome(''); setClearedWhy(null); setMsg({ ok: true, text }); announce(text);
    } catch (e) {
      if (codeOf(e) === 'screening_reason_required') setClearedWhy((w) => w ?? '');
      const text = errorText(e, t.lang); setMsg({ ok: false, text }); announce(text);
    } finally { setBusy(false); }
  }

  return (
    <Card>
      <SectionTitle>{t.imaging}</SectionTitle>
      <LoadState s={exams} t={t} onRetry={reloadExams} />
      <LoadState s={protocols} t={t} onRetry={reloadProtocols} />
      {exams.kind === 'ok' && exams.value.length === 0 ? <AppText>{t.examEmpty}</AppText> : null}
      {exams.kind === 'ok' ? (
        <View style={{ gap: space(1) }}>
          <AppText variant="secondary" weight="semibold">{t.exam}</AppText>
          <View style={doctorStyles.wrap}>
            {exams.value.map((e) => (
              <Chip key={e.refCode} label={`${e.modality} · ${name(e)}`} selected={exam?.refCode === e.refCode}
                onPress={() => { setExam(e); setAnswers({}); setOutcome(''); setClearedWhy(null); }} />
            ))}
          </View>
        </View>
      ) : null}
      {exam && protocols.kind === 'ok' && !protocol ? <AppText accessibilityRole="alert" weight="semibold">{t.noProtocol}</AppText> : null}
      <PriorityChips value={priority} onChange={setPriority} t={t} />
      <Field label={t.indication} value={question} onChangeText={setQuestion} multiline maxLength={500} />
      <Chip label={t.contrast} selected={contrast} onPress={() => setContrast(!contrast)} />
      {protocol ? (
        <View style={{ gap: space(2) }}>
          <AppText variant="secondary" weight="semibold">{t.screening}</AppText>
          {questions.map((q) => (
            <Field key={q.code} label={q.label} value={answers[q.code] ?? ''} onChangeText={(v) => { setAnswers({ ...answers, [q.code]: v }); setClearedWhy(null); }} maxLength={200} />
          ))}
          <AppText variant="secondary" weight="semibold">{t.outcome}</AppText>
          <View style={doctorStyles.wrap}>{SCREEN_OUTCOMES.map((o) => <Chip key={o} label={t[o]} selected={outcome === o} onPress={() => { setOutcome(o); setClearedWhy(null); }} />)}</View>
          {clearedWhy !== null ? <Field label={t.clearedWhy} value={clearedWhy} onChangeText={setClearedWhy} maxLength={500} /> : null}
        </View>
      ) : null}
      <Feedback msg={msg} />
      <Button label={t.sendImg} loading={busy} disabled={busy || !ready} onPress={() => once(send)} />
    </Card>
  );
}

// ---------------------------------------------------------------- prescribing

/** A coded value from a published M30 code system (unit, route, frequency): pick the list, then the value. Never preselected. */
function CodePicker({ label, systems, value, onChange, t }: {
  label: string; systems: CodeSystem[]; value: { system: string; code: string }; onChange: (v: { system: string; code: string }) => void; t: ConsultText;
}) {
  const [chosen, setChosen] = useState<CodeSystem | null>(systems.find((s) => s.systemUri === value.system) ?? null);
  const [items, setItems] = useState<Load<Concept[]> | null>(null);
  useEffect(() => {
    if (!chosen) return;
    let live = true;
    concepts(chosen.id).then((v) => { if (live) setItems({ kind: 'ok', value: v }); }, (e) => { if (live) setItems({ kind: 'fail', message: errorText(e, t.lang) }); });
    return () => { live = false; };
  }, [chosen, t.lang]);
  const { palette } = useA11y();
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="semibold">{label}</AppText>
      <View style={doctorStyles.wrap}>
        {systems.map((s) => <Chip key={s.id} label={s.name} selected={chosen?.id === s.id} a11yLabel={`${t.list}: ${s.name}`} onPress={() => { setChosen(s); setItems({ kind: 'loading' }); onChange({ system: s.systemUri, code: '' }); }} />)}
      </View>
      {items?.kind === 'loading' ? <AppText>{t.loading}</AppText> : null}
      {items?.kind === 'fail' ? <AppText accessibilityRole="alert" color={palette.danger}>{items.message}</AppText> : null}
      {items?.kind === 'ok' && chosen ? (
        <View style={doctorStyles.wrap}>
          {items.value.map((c) => {
            const word = (t.lang === 'fr' && c.displayFr) || c.displayEn || c.code;
            return <Chip key={c.code} label={word} selected={value.system === chosen.systemUri && value.code === c.code} a11yLabel={`${label}: ${word}`} onPress={() => onChange({ system: chosen.systemUri, code: c.code })} />;
          })}
        </View>
      ) : null}
    </View>
  );
}

const EMPTY = { system: '', code: '' };

/** Write a prescription, with the allergy and interaction check before it is sent. */
export function PrescribeCard({ visitId }: { visitId: string }) {
  const t = useConsultText();
  const announce = useAnnounce();
  const { palette } = useA11y();
  const [scope, reloadScope] = useLoad<ConsultScope>(() => consultScope(visitId), t.lang, visitId);
  const [allergy, setAllergy] = useState<Load<AllergySummary>>({ kind: 'loading' });
  // Ticks of the prescriber: the allergy list just read, the interactions checked by hand, the information that cannot be known. Asked again for each prescription.
  const [check, setCheck] = useState<AllergyCheck | null>(null);
  const [readTicked, setReadTicked] = useState(false);
  const [ixAsk, setIxAsk] = useState(false);
  const [ixFor, setIxFor] = useState('');
  const [unknown, setUnknown] = useState<string[]>([]);
  const [unknownTicked, setUnknownTicked] = useState(false);
  const waiting = useRef<{ key: string; orderId: string } | null>(null);
  const [systems, reloadSystems] = useLoad<CodeSystem[]>(codeSystems, t.lang);
  const [q, setQ] = useState('');
  const [found, setFound] = useState<FormularyEntry[] | null>(null);
  const [entry, setEntry] = useState<FormularyEntry | null>(null);
  const [rxPriority, setRxPriority] = useState<'routine' | 'urgent'>('routine');
  const [dose, setDose] = useState('');
  const [unit, setUnit] = useState(EMPTY);
  const [route, setRoute] = useState(EMPTY);
  const ixTicked = !!ixFor && ixFor === tickedFor(entry, route);
  const [freq, setFreq] = useState(EMPTY);
  const [asNeeded, setAsNeeded] = useState(false);
  const [duration, setDuration] = useState('');
  const [durUnit, setDurUnit] = useState(EMPTY);
  const [qty, setQty] = useState('');
  // A dose in mg or ml says nothing about what is handed over: the pharmacy's unit is then asked.
  const [qtyUnit, setQtyUnit] = useState(EMPTY);
  const [indication, setIndication] = useState('');
  // The medicine matches a recorded allergy (said by the service): why the prescriber goes on.
  const [matched, setMatched] = useState<string[]>([]);
  const [matchWhy, setMatchWhy] = useState('');
  // A dose or allergy rule asks why (said by the service): the hospital's reasons, and the one the prescriber chose.
  const [reasons, setReasons] = useState<string[]>([]);
  const [ruleWhy, setRuleWhy] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const intent = useIntent();
  const once = useOneAtATime();

  const loadAllergies = useCallback(() => {
    if (scope.kind !== 'ok') return;
    setAllergy({ kind: 'loading' });
    setCheck(null); setReadTicked(false);
    Promise.all([allergies(scope.value.patientId), allergyCheck(scope.value.patientId)]).then(([value, c]) => { setCheck(c); setAllergy({ kind: 'ok', value }); }, (e) => setAllergy({ kind: 'fail', message: errorText(e, t.lang) }));
  }, [scope, t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { loadAllergies(); }, [loadAllergies]);

  /** Another medicine: what was ticked or explained for the last one says nothing about it. */
  const forget = () => { setIxAsk(false); setIxFor(''); setUnknown([]); setUnknownTicked(false); setMatched([]); setMatchWhy(''); setReasons([]); setRuleWhy(''); setMsg(null); };
  const find = async () => {
    setBusy('find'); setMsg(null);
    try { setFound(await searchApprovedFormulary(q)); } catch (e) { setMsg({ ok: false, text: errorText(e, t.lang) }); } finally { setBusy(null); }
  };

  const reviewed = allergy.kind === 'ok' && allergiesReady(check, readTicked);
  const doseQ = decimal(dose) && unit.code ? { value: decimal(dose)!, unitSystem: unit.system, unitCode: unit.code } : null;
  const durQ = duration.trim() ? (decimal(duration) && durUnit.code ? { value: decimal(duration)!, unitSystem: durUnit.system, unitCode: durUnit.code } : null) : undefined;
  const askQtyUnit = !!unit.code && dispenseUnitNeeded(unit.code);
  const handed = askQtyUnit ? qtyUnit : unit;
  const qtyQ = decimal(qty) && handed.code && !dispenseUnitNeeded(handed.code) ? { value: decimal(qty)!, unitSystem: handed.system, unitCode: handed.code } : null;
  const complete = !!entry && !!doseQ && !!route.code && !!freq.code && !!qtyQ && durQ !== null && indication.trim().length > 0;

  async function send() {
    if (scope.kind !== 'ok' || !entry || !doseQ || !qtyQ || durQ === null || !reviewed) { setMsg({ ok: false, text: t.incomplete }); return; }
    setBusy('rx'); setMsg(null);
    try {
      const order = { entry, priority: rxPriority, dose: doseQ, route, frequency: freq, asNeeded, ...(durQ ? { duration: durQ } : {}), dispenseQuantity: qtyQ, indicationText: indication };
      const key = JSON.stringify([scope.value, order]);
      const r = await prescribeMedication(scope.value, order, intent(key), {
        ...(readTicked && check?.allergyListDigest ? { allergiesReadDigest: check.allergyListDigest } : {}), interactionsChecked: ixTicked,
        ...(matched.length && matchWhy.trim().length > 1 ? { allergyMatchReason: matchWhy } : {}),
        ...(reasons.length && ruleWhy ? { ruleReason: ruleWhy } : {}),
        ...(unknownTicked ? { acceptedUnknown: unknown } : {}), ...(waiting.current?.key === key ? { draftId: waiting.current.orderId } : {}),
      });
      const needsTick = !r.sent && (r.reason === 'interaction_not_acknowledged' || r.reason === 'inputs_unknown' || r.reason === 'allergy_match_reason_required' || r.reason === 'rule_reason_needed');
      waiting.current = needsTick ? { key, orderId: r.orderId } : null;
      if (!r.sent && r.reason === 'interaction_not_acknowledged') setIxAsk(true);
      if (!r.sent && r.matches?.length) setMatched(r.matches);
      else if (!needsTick) { setMatched([]); setMatchWhy(''); }
      if (!r.sent && r.reasons?.length) setReasons(r.reasons);
      else if (!needsTick) { setReasons([]); setRuleWhy(''); }
      setUnknown(r.sent ? [] : r.unknown ?? []); setUnknownTicked(false);
      if (r.sent) { intent(null); setIxFor(''); setIxAsk(false); loadAllergies(); } else if (r.reason === 'allergies_changed') loadAllergies();
      const text = r.sent ? t.rxSent : codeText(r.reason, t.lang);
      setMsg({ ok: r.sent, text }); announce(text);
      if (r.sent) { setEntry(null); setDose(''); setQty(''); setQtyUnit(EMPTY); setDuration(''); setIndication(''); }
    } catch (e) {
      const text = errorText(e, t.lang); setMsg({ ok: false, text }); announce(text);
    } finally { setBusy(null); }
  }

  const allergyBox = (() => {
    if (scope.kind !== 'ok') return <LoadState s={scope} t={t} onRetry={reloadScope} />;
    if (allergy.kind === 'loading') return <AppText>{t.allergyLoading}</AppText>;
    if (allergy.kind === 'fail') return <View style={{ gap: space(2) }}><AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.allergyFail} {allergy.message}</AppText><Button label={t.retry} variant="secondary" onPress={loadAllergies} /></View>;
    const s = allergy.value;
    const live = liveAllergies(s.entries);
    return (
      <View accessible accessibilityRole={s.assessmentState === 'NOT_ASSESSED' || live.length ? 'alert' : undefined}
        style={{ gap: space(1), borderWidth: 2, borderRadius: 12, padding: space(2), borderColor: live.length || s.assessmentState === 'NOT_ASSESSED' ? palette.danger : palette.silverMist }}>
        <AppText weight="bold">{t.allergies}</AppText>
        {s.assessmentState === 'NOT_ASSESSED' ? <AppText weight="bold" color={palette.danger}>{t.NOT_ASSESSED}</AppText> : null}
        {s.assessmentState === 'NO_KNOWN_ALLERGIES' ? <AppText>{t.NO_KNOWN_ALLERGIES}</AppText> : null}
        {s.assessmentState === 'UNKNOWN' ? <AppText weight="semibold">{t.UNKNOWN_ALLERGY}</AppText> : null}
        {live.map((e) => (
          <AppText key={e.allergyId} weight="semibold" color={palette.danger}>
            {allergyName(e)}{e.criticality ? ` · ${(t as Record<string, string>)[e.criticality] ?? e.criticality}` : ''}{e.reactions?.length ? ` · ${e.reactions.map((r) => r.display).filter(Boolean).join(', ')}` : ''}
            {!e.substance?.code && !matched.includes(allergyName(e)) ? `\n${t.allergyNotChecked}` : ''}
          </AppText>
        ))}
      </View>
    );
  })();

  return (
    <Card>
      <SectionTitle>{t.rx}</SectionTitle>
      {allergyBox}
      {allergy.kind === 'ok' && check && allergyTickAsked(check) ? (check.statusMustBeRecorded
        ? <AppText accessibilityRole="alert">{t.recordAllergies}</AppText>
        : <Chip label={check.allergies.length ? t.tickAllergies : t.tickAllergiesUnknown} selected={readTicked} onPress={() => setReadTicked(!readTicked)} />) : null}
      {entry ? (
        <View style={[doctorStyles.row, { borderColor: palette.silverMist }]}>
          <AppText weight="semibold">{entryName(entry, t.lang)}</AppText>
          <Chip label={t.change} selected={false} onPress={() => { setEntry(null); forget(); }} />
        </View>
      ) : (
        <>
          <Field label={t.searchMed} value={q} onChangeText={setQ} onSubmitEditing={find} returnKeyType="search" />
          <Button label={t.search} variant="secondary" loading={busy === 'find'} disabled={!!busy} onPress={find} />
          {found?.length === 0 ? <AppText>{t.noMatch}</AppText> : null}
          {found?.map((f) => (
            <Pressable key={`${f.id}-${f.versionNo}`} onPress={() => { setEntry(f); setFound(null); }} accessibilityRole="button" accessibilityLabel={`${t.medicine}: ${entryName(f, t.lang)}`}
              style={[doctorStyles.row, { borderColor: palette.silverMist }]}>
              <AppText>{entryName(f, t.lang)}</AppText>
              {f.route ? <AppText variant="caption">{f.route}</AppText> : null}
            </Pressable>
          ))}
        </>
      )}
      {entry ? (
        <>
          <View style={doctorStyles.wrap}>
            <Chip label={t.ROUTINE} selected={rxPriority === 'routine'} onPress={() => setRxPriority('routine')} />
            <Chip label={t.URGENT} selected={rxPriority === 'urgent'} onPress={() => setRxPriority('urgent')} />
          </View>
          <LoadState s={systems} t={t} onRetry={reloadSystems} />
          {systems.kind === 'ok' && systems.value.length === 0 ? <AppText accessibilityRole="alert">{t.termEmpty}</AppText> : null}
          <Field label={t.dose} keyboardType="decimal-pad" value={dose} onChangeText={setDose} />
          {systems.kind === 'ok' && systems.value.length ? (
            <>
              <CodePicker label={t.doseUnit} systems={systems.value} value={unit} onChange={setUnit} t={t} />
              <CodePicker label={t.route} systems={systems.value} value={route} onChange={setRoute} t={t} />
              <CodePicker label={t.frequency} systems={systems.value} value={freq} onChange={setFreq} t={t} />
            </>
          ) : null}
          <Chip label={t.asNeeded} selected={asNeeded} onPress={() => setAsNeeded(!asNeeded)} />
          <Field label={t.duration} keyboardType="decimal-pad" value={duration} onChangeText={setDuration} />
          {duration.trim() && systems.kind === 'ok' && systems.value.length ? <CodePicker label={t.durationUnit} systems={systems.value} value={durUnit} onChange={setDurUnit} t={t} /> : null}
          <Field label={t.qty} keyboardType="decimal-pad" value={qty} onChangeText={setQty} />
          {askQtyUnit && systems.kind === 'ok' && systems.value.length ? <CodePicker label={t.qtyUnit} systems={systems.value} value={qtyUnit} onChange={setQtyUnit} t={t} /> : null}
          <Field label={t.indicationRx} value={indication} onChangeText={setIndication} maxLength={390} />
          <AppText variant="caption">{t.rxNote}</AppText>
        </>
      ) : null}
      {ixAsk ? <Chip label={t.tickInteractions} selected={ixTicked} onPress={() => setIxFor(ixTicked ? '' : tickedFor(entry, route))} /> : null}
      {matched.length ? (
        <>
          <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.allergyMatch.replace('{what}', matched.join(', '))}</AppText>
          <Field label={t.allergyMatchWhy} value={matchWhy} onChangeText={setMatchWhy} maxLength={300} />
        </>
      ) : null}
      {reasons.length ? (
        <View style={{ gap: space(1) }}>
          <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{t.ruleWhy}</AppText>
          <View style={doctorStyles.wrap}>{reasons.map((r) => <Chip key={r} label={ruleReason(r, t.lang)} selected={ruleWhy === r} onPress={() => setRuleWhy(ruleWhy === r ? '' : r)} />)}</View>
        </View>
      ) : null}
      {unknown.length ? <Chip label={t.tickUnknown.replace('{what}', missingWords(unknown, t.lang === 'fr'))} selected={unknownTicked} onPress={() => setUnknownTicked(!unknownTicked)} /> : null}
      <Feedback msg={msg} />
      <Button label={t.sendRx} loading={busy === 'rx'} disabled={!!busy || !reviewed || !complete} onPress={() => once(send)} />
    </Card>
  );
}
