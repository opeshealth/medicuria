import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, TextInput, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Button, ReadAloudButton, Screen } from '../../src/components';
import { CheckBox, DCard, Eyebrow, Pill, PrimaryAction, RadioDot, StepBars, TopBar } from '../patient-code/visit/design';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { ApiError } from '../../src/api/client';
import { useAnnounce } from '../patient-code/shared/hooks';
import { useT } from '../patient-code/words/visit';
import {
  AnswerValue, Department, Question, Questionnaire, VisitType,
  dropIntakeDraft, getIntakeDraft, getQuestionnaire, joinQueue, listDepartments, listVisitTypes, saveIntakeDraft,
} from '../patient-code/visit/api';
import { PublicTicket, getTrackingToken, publicCheckIn, setTrackingToken } from '../patient-code/visit/public';
import { LiveTicket } from '../patient-code/visit/LiveTicket';
import { deptIconPath } from '../../src/icons/departments';
import { Icon as PathIcon } from '../../src/triage/icons';
import { useSession } from '../../src/shell/session';

type Step = 'type' | 'dept' | 'questions' | 'details';
const SYMPTOMS = ['fever', 'cough', 'headache', 'stomach', 'diarrhoea', 'vomiting', 'pregnancy', 'injury', 'rash', 'other'];
const DANGER_KEY = 'red_flags';

function visible(q: Question, answers: Record<string, AnswerValue>): boolean {
  if (!q.show_if) return true;
  const a = answers[q.show_if.key];
  const vals = Array.isArray(a) ? a : a === undefined ? [] : [String(a)];
  return vals.some((v) => q.show_if!.in.includes(v));
}
function answered(v: AnswerValue | undefined): boolean {
  if (v === undefined || v === '') return false;
  return Array.isArray(v) ? v.length > 0 : true;
}

export default function CheckIn() {
  const router = useRouter();
  const t = useT();
  const announce = useAnnounce();
  const { palette, highContrast } = useA11y();
  const { width } = useWindowDimensions();
  const wide = width >= 768;

  const [types, setTypes] = useState<VisitType[] | null>(null);
  const [depts, setDepts] = useState<Department[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [step, setStep] = useState<Step>('type');
  const [vt, setVt] = useState<VisitType | null>(null);
  const [dept, setDept] = useState<Department | null>(null);
  const [qn, setQn] = useState<Questionnaire | null>(null);
  const [symptoms, setSymptoms] = useState<string[]>([]);
  const [complaint, setComplaint] = useState('');
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  // No-login flow: anyone can check in and follow their turn; an account is only for private features.
  const session = useSession();
  const signedIn = session.kind === 'patient';
  const [tracked, setTracked] = useState<{ token: string; ticket: PublicTicket | null } | null>(null);
  const [draft, setDraft] = useState<Exclude<import('../patient-code/visit/api').IntakeDraft, null> | null>(null);
  const [firstName, setFirstName] = useState('');
  const [phone, setPhone] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | null>(null);
  const [age, setAge] = useState('');

  useEffect(() => {
    getTrackingToken().then((tok) => { if (tok) setTracked({ token: tok, ticket: null }); });
    // Resume any saved draft (signed-in patients only): one-tap or ignored.
    getIntakeDraft().then((d) => setDraft(d as Exclude<typeof d, null> | null)).catch(() => {});
  }, []);

  async function load() {
    setLoadError(false);
    try {
      const [a, b] = await Promise.all([listVisitTypes(), listDepartments()]);
      setTypes(a);
      setDepts(b);
    } catch {
      setLoadError(true);
    }
  }
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, []);

  const needsDept = !!vt && (vt.requires_department || (vt.requires_questionnaire && !vt.default_department_id));
  // Types that skip the questionnaire still ask the danger-sign questions (if the server returns any).
  const dangerOnly = !!vt && !vt.requires_questionnaire;
  const tail: Step[] = signedIn ? ['questions'] : ['questions', 'details'];
  const steps: Step[] = vt ? (['type', ...(needsDept ? ['dept'] : []), ...tail] as Step[]) : ['type', ...tail];
  const stepIndex = steps.indexOf(step) + 1;
  const isLast = stepIndex === steps.length;

  const questions = useMemo(() => (qn?.questions ?? []).filter((q) => visible(q, answers)), [qn, answers]);
  const danger = questions.find((q) => q.key === DANGER_KEY);
  const dangerOn = Array.isArray(answers[DANGER_KEY]) && (answers[DANGER_KEY] as string[]).some((v) => v !== 'none');

  useEffect(() => {
    if (dangerOn) announce(t.urgent, 'called');
  }, [dangerOn]); // eslint-disable-line react-hooks/exhaustive-deps

  function go(s: Step) {
    setMessage(null);
    setStep(s);
    announce(`${t.step(steps.indexOf(s) + 1, steps.length)}`, 'tap');
  }

  async function next() {
    if (!vt) return;
    const i = steps.indexOf(step);
    const target = steps[i + 1];
    if (target === 'questions') {
      const deptId = dept?.id ?? vt.default_department_id ?? (dangerOnly ? depts?.[0]?.id : null);
      if (!deptId) {
        if (dangerOnly) { if (signedIn) submit(); else go('details'); }
        return;
      }
      setBusy(true);
      try {
        const q = await getQuestionnaire(deptId, dangerOnly ? vt.code : undefined);
        if (dangerOnly && q.questions.length === 0) {
          setBusy(false);
          if (signedIn) submit(); else go('details');
          return;
        }
        setQn(q);
        const init: Record<string, AnswerValue> = {};
        q.questions.forEach((x) => {
          if (x.type === 'multi') init[x.key] = [];
        });
        setAnswers(init);
        go('questions');
      } catch {
        setMessage(t.error);
        announce(t.error, 'tap');
      } finally {
        setBusy(false);
      }
      return;
    }
    if (step === 'questions' && !validQuestions()) return;
    if (target) go(target);
    else submit();
  }

  function chiefText() {
    return [symptoms.map((s) => t.symptomList[s]).join(', '), complaint.trim()].filter(Boolean).join('. ');
  }
  function validQuestions(): boolean {
    if (!vt || !qn) return true;
    const missing = questions.some((q) => q.required && !answered(answers[q.key]));
    if (missing || (vt.requires_questionnaire && !chiefText())) {
      setMessage(t.required);
      announce(t.required, 'tap');
      return false;
    }
    return true;
  }
  function shownAnswers(): Record<string, AnswerValue> {
    return Object.fromEntries(Object.entries(answers).filter(([k]) => questions.some((q) => q.key === k)));
  }

  async function submitPublic() {
    if (!vt) return;
    setBusy(true);
    setMessage(null);
    try {
      const shown: Record<string, AnswerValue> = qn ? shownAnswers() : {};
      const chief = chiefText();
      if (chief) shown.chief_complaint = chief.slice(0, 2000);
      const ageN = parseInt(age, 10);
      const digits = phone.replace(/[^0-9+]/g, '');
      const res = await publicCheckIn({
        visit_type: vt.code,
        ...(dept ? { department_id: dept.id } : {}),
        ...(Object.keys(shown).length ? { answers: shown } : {}),
        ...(firstName.trim() ? { first_name: firstName.trim().slice(0, 60) } : {}),
        ...(digits ? { phone: digits } : {}),
        ...(sex ? { sex } : {}),
        ...(Number.isFinite(ageN) && ageN >= 0 && ageN < 130 ? { age_years: ageN } : {}),
      });
      await setTrackingToken(res.tracking_token);
      setTracked({ token: res.tracking_token, ticket: res.ticket });
      announce(t.joined(res.ticket.number), 'called');
    } catch (e) {
      const m = e instanceof ApiError && e.status === 422 ? `${t.required} ${e.message}` : t.error;
      setMessage(m);
      announce(m, 'tap');
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setTracked(null);
    setStep('type');
    setVt(null);
    setDept(null);
    setQn(null);
    setAnswers({});
    setSymptoms([]);
    setComplaint('');
  }

  function setAnswer(key: string, v: AnswerValue) {
    setAnswers((a) => ({ ...a, [key]: v }));
  }

  /** One tap: restore the server-side draft's answers as far as they fit the plan. */
  async function resumeDraft() {
    setDraft(null);
    setBusy(true); setMessage(null);
    try {
      const type = (types ?? []).find((x) => x.code === resumable?.visit_type) ?? null;
      if (type) setVt(type);
      const d = (type?.requires_department) ? (depts ?? []).find((x) => x.id === resumable?.department_id) ?? null : dept ?? null;
      if (type?.requires_department && d) setDept(d);
      const deptId = d?.id ?? type?.default_department_id ?? null;
      if (deptId) {
        const q = await getQuestionnaire(deptId, dangerOnly ? type?.code : undefined);
        setQn(q);
      }
      setComplaint(resumable?.chief_complaint ?? '');
      setAnswers({ ...(resumable?.answers ?? {}) } as Record<string, AnswerValue>);
      go('questions');
    } catch { setMessage(t.error); } finally { setBusy(false); }
  }
  function toggleMulti(q: Question, value: string) {
    const cur = (answers[q.key] as string[] | undefined) ?? [];
    let nextVals: string[];
    if (cur.includes(value)) nextVals = cur.filter((v) => v !== value);
    else if (value === 'none') nextVals = ['none'];
    else nextVals = [...cur.filter((v) => v !== 'none'), value];
    setAnswer(q.key, nextVals);
  }

  async function submit() {
    if (!vt) return;
    if (!signedIn) return submitPublic();
    const chief = chiefText();
    if ((vt.requires_questionnaire || (dangerOnly && step === 'questions')) && !validQuestions()) return;
    setBusy(true);
    setMessage(null);
    try {
      const shown = shownAnswers();
      const ticket = await joinQueue({
        visit_type: vt.code,
        ...(dept ? { department_id: dept.id } : {}),
        ...(vt.requires_questionnaire ? { chief_complaint: chief.slice(0, 2000), answers: shown } : {}),
        ...(dangerOnly && step === 'questions' && Object.keys(shown).length ? { answers: shown } : {}),
      });
      await dropIntakeDraft().catch(() => {}); // a successful submit supersedes the draft
      announce(t.joined(ticket.ticket), 'called');
      router.replace('/(patient)/home' as never);
    } catch (e) {
      const m = e instanceof ApiError && e.status === 409 ? t.already : e instanceof ApiError && e.status === 422 ? `${t.required} ${e.message}` : t.error;
      setMessage(m);
      announce(m, 'tap');
      if (e instanceof ApiError && e.status === 409) router.replace('/(patient)/home' as never);
    } finally {
      setBusy(false);
    }
  }

  const canNext = step === 'type' ? !!vt : step === 'dept' ? !!dept : true;
  const resumable = draft;
  const title = step === 'type' ? t.visitTypeQ : step === 'dept' ? t.departmentQ : step === 'details' ? t.detailsQ : dangerOnly ? t.dangerSigns : t.bringsQ;
  const inputStyle = {
    minHeight: minTarget,
    borderWidth: highContrast ? 2 : 1,
    borderColor: highContrast ? '#000000' : palette.silverMist,
    borderRadius: 12,
    paddingHorizontal: space(3),
    backgroundColor: palette.white,
    color: palette.nightNavy,
    fontSize: 16,
  } as const;

  function renderQuestion(q: Question) {
    const isDanger = q.key === DANGER_KEY;
    const v = answers[q.key];
    const hc = highContrast;

    if (isDanger && q.type === 'multi') {
      const cur = (v as string[] | undefined) ?? [];
      return (
        <DCard key={q.key} padded={false} radius={18} style={{ gap: 0, borderColor: hc ? '#000' : dangerOn ? palette.danger : palette.silverMist }}>
          <View style={{ paddingHorizontal: space(4), paddingTop: 14, paddingBottom: 6, gap: space(1) }}>
            <Eyebrow color={hc ? '#000' : palette.danger}>{t.dangerSigns}</Eyebrow>
            {q.label ? <AppText variant="secondary">{q.label}</AppText> : null}
          </View>
          {Object.entries(q.options ?? {}).map(([val, lab]) => {
            const on = cur.includes(val);
            return (
              <Pressable
                key={val}
                accessibilityRole="checkbox"
                accessibilityLabel={`${t.dangerSigns}: ${lab}`}
                accessibilityState={{ checked: on }}
                onPress={() => toggleMulti(q, val)}
                style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space(3), paddingVertical: space(3), paddingHorizontal: space(4), borderTopWidth: 1, borderTopColor: hc ? '#000' : palette.silverMist }}
              >
                <AppText style={{ flex: 1 }} weight={on ? 'semibold' : 'regular'}>{lab}</AppText>
                <CheckBox on={on} danger={val !== 'none'} />
              </Pressable>
            );
          })}
          {dangerOn && (
            <View accessibilityRole="alert" accessibilityLiveRegion="assertive" style={{ backgroundColor: hc ? palette.white : palette.dangerBg, borderTopWidth: 2, borderColor: hc ? '#000' : palette.danger, padding: space(4) }}>
              <AppText weight="bold" color={hc ? '#000' : palette.danger}>{t.urgent}</AppText>
            </View>
          )}
        </DCard>
      );
    }

    if (q.type === 'scale') {
      const min = q.min ?? 0;
      const max = q.max ?? 10;
      const isPain = q.key.includes('pain');
      const vals = Array.from({ length: max - min + 1 }, (_, i) => min + i);
      const cur = typeof v === 'number' ? v : null;
      return (
        <DCard key={q.key} radius={18}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space(2), flexWrap: 'wrap' }}>
            <View style={{ flexShrink: 1, flexDirection: 'row', gap: space(2), alignItems: 'center', flexWrap: 'wrap' }}>
              <AppText weight="semibold" accessibilityRole="header">{isPain ? t.painLevel : q.label}</AppText>
              {q.required && <Badge label={t.requiredMark} />}
            </View>
            <AppText accessibilityLiveRegion="polite" accessibilityLabel={cur === null ? undefined : isPain ? t.pain(cur) : `${cur}`} variant="headline" weight="bold" color={hc ? '#000' : palette.techBlue}>
              {cur === null ? '–' : `${cur}`}
              <AppText variant="secondary" color={palette.slate}>{isPain ? t.outOf10 : ` / ${max}`}</AppText>
            </AppText>
          </View>
          {isPain ? <AppText variant="secondary">{t.painScale}</AppText> : q.help ? <AppText variant="secondary">{q.help}</AppText> : null}
          <View style={{ flexDirection: 'row', flexWrap: vals.length > 11 ? 'wrap' : 'nowrap', gap: 4 }} accessibilityRole="radiogroup">
            {vals.map((n) => {
              const on = cur !== null && n <= cur;
              const sel = cur === n;
              const hot = n >= 7 ? palette.clinicalNavy : n >= 4 ? palette.imperial : palette.techBlue;
              return (
                <Pressable
                  key={n}
                  accessibilityRole="radio"
                  accessibilityLabel={isPain ? t.pain(n) : `${n}`}
                  accessibilityState={{ selected: sel }}
                  onPress={() => setAnswer(q.key, n)}
                  style={{ flex: 1, minWidth: 24, height: minTarget, borderRadius: 8, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? (hc ? '#000' : hot) : palette.silverMist, borderWidth: sel ? 2 : 0, borderColor: hc ? '#000' : palette.nightNavy }}
                >
                  <AppText variant="caption" weight="bold" color={on ? palette.glacier : palette.slate} style={sel ? { textDecorationLine: 'underline' } : undefined}>{`${n}`}</AppText>
                </Pressable>
              );
            })}
          </View>
        </DCard>
      );
    }

    let body: React.ReactNode = null;
    if (q.type === 'multi' || q.type === 'single') {
      body = (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }} accessibilityRole={q.type === 'single' ? 'radiogroup' : undefined}>
          {Object.entries(q.options ?? {}).map(([val, lab]) => (
            <Pill
              key={val}
              label={lab}
              role={q.type === 'single' ? 'radio' : 'checkbox'}
              selected={q.type === 'multi' ? ((v as string[] | undefined) ?? []).includes(val) : v === val}
              onPress={() => (q.type === 'multi' ? toggleMulti(q, val) : setAnswer(q.key, val))}
            />
          ))}
        </View>
      );
    } else if (q.type === 'yes_no') {
      body = (
        <View style={{ flexDirection: 'row', gap: space(2) }} accessibilityRole="radiogroup">
          {(['yes', 'no'] as const).map((val) => (
            <Pill key={val} label={val === 'yes' ? t.yes : t.no} role="radio" selected={v === val} onPress={() => setAnswer(q.key, val)} />
          ))}
        </View>
      );
    } else {
      body = (
        <TextInput
          accessibilityLabel={q.label}
          value={v === undefined ? '' : String(v)}
          onChangeText={(s) => setAnswer(q.key, q.type === 'number' ? (s === '' ? '' : Number(s.replace(/[^0-9.]/g, '')) || 0) : s)}
          keyboardType={q.type === 'number' ? 'numeric' : 'default'}
          multiline={q.type === 'textarea'}
          style={[inputStyle, q.type === 'textarea' ? { minHeight: 96, textAlignVertical: 'top', paddingTop: space(3) } : null]}
        />
      );
    }
    return (
      <DCard key={q.key} radius={18}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space(2), flexWrap: 'wrap' }}>
          <AppText weight="semibold" accessibilityRole="header" style={{ flexShrink: 1 }}>{isDanger ? `${t.dangerSigns}: ${q.label}` : q.label}</AppText>
          {q.required && <Badge label={t.requiredMark} />}
        </View>
        {q.help ? <AppText variant="secondary">{q.help}</AppText> : null}
        {body}
      </DCard>
    );
  }

  const subtitle = step === 'questions' && !dangerOnly ? t.answersReach : step === 'details' ? t.detailsHint : null;

  if (tracked) {
    return (
      <Screen accessibilityLabel={t.yourTicket}>
        <View style={{ gap: 14, width: '100%', maxWidth: wide ? 560 : undefined, alignSelf: 'center', flexGrow: 1 }}>
          <AppText variant="title" accessibilityRole="header" style={{ letterSpacing: -0.5 }}>{t.yourTicket}</AppText>
          <LiveTicket
            token={tracked.token}
            initial={tracked.ticket}
            onClosed={(why) => { restart(); setMessage(why === 'gone' ? t.ticketGone : t.cancelled); }}
          />
          {!signedIn && (
            <Button label={t.verifyResults} variant="ghost" onPress={() => router.push('/(patient)/sign-in' as never)} />
          )}
        </View>
      </Screen>
    );
  }

  return (
    <Screen accessibilityLabel={t.checkInTitle}>
      <View style={{ gap: 14, width: '100%', maxWidth: wide ? 760 : undefined, alignSelf: 'center', flexGrow: 1 }}>
        <TopBar
          title={t.step(stepIndex, steps.length)}
          backLabel={t.back}
          onBack={() => (stepIndex > 1 ? go(steps[stepIndex - 2]) : router.back())}
        />
        <StepBars index={stepIndex} count={steps.length} />
        <AppText variant="title" accessibilityRole="header" style={{ marginTop: space(1), letterSpacing: -0.5 }}>{title}</AppText>
        {subtitle ? <AppText color={palette.slate}>{subtitle}</AppText> : null}
        <View style={{ alignItems: 'flex-start' }}>
          <ReadAloudButton text={`${t.step(stepIndex, steps.length)}. ${title}${subtitle ? `. ${subtitle}` : ''}`} />
        </View>

        {loadError && (
          <DCard>
            <AppText>{t.error}</AppText>
            <Button label={t.retry} variant="secondary" onPress={load} />
          </DCard>
        )}
        {!loadError && !types && <AppText variant="secondary">{t.loading}</AppText>}

        <View style={{ gap: 18, marginTop: space(1) }}>
          {step === 'type' && types && (
            <View style={{ flexDirection: wide ? 'row' : 'column', flexWrap: 'wrap', gap: space(3) }} accessibilityRole="radiogroup">
              {types.map((x) => {
                const sel = vt?.code === x.code;
                return (
                  <Pressable
                    key={x.code}
                    accessibilityRole="radio"
                    accessibilityLabel={`${x.name}${x.description ? `. ${x.description}` : ''}`}
                    accessibilityState={{ selected: sel }}
                    onPress={() => { setVt(x); setDept(null); }}
                    style={{ minHeight: minTarget, width: wide ? '48%' : '100%' }}
                  >
                    <DCard radius={18} style={{ flexDirection: 'row', alignItems: 'center', borderWidth: sel || highContrast ? 2 : 1, borderColor: highContrast ? '#000' : sel ? palette.techBlue : palette.silverMist }}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <AppText weight="semibold">{x.name}</AppText>
                        {x.description ? <AppText variant="secondary">{x.description}</AppText> : null}
                      </View>
                      <RadioDot on={sel} />
                    </DCard>
                  </Pressable>
                );
              })}
            </View>
          )}

          {step === 'dept' && depts && (
            <View style={{ gap: space(2) }} accessibilityRole="radiogroup">
              {depts.map((d) => {
                const sel = dept?.id === d.id;
                return (
                  <Pressable
                    key={d.id}
                    accessibilityRole="radio"
                    accessibilityLabel={d.name}
                    accessibilityState={{ selected: sel }}
                    onPress={() => setDept(d)}
                    style={{ minHeight: minTarget }}
                  >
                    <DCard
                      radius={16}
                      style={{
                        flexDirection: 'row', alignItems: 'center', gap: space(3),
                        borderWidth: sel || highContrast ? 2 : 1,
                        borderColor: highContrast ? '#000' : sel ? palette.techBlue : palette.silverMist,
                        backgroundColor: sel && !highContrast ? palette.primaryBg : palette.white,
                      }}
                    >
                      <View style={{
                        width: 42, height: 42, borderRadius: 13, alignItems: 'center', justifyContent: 'center',
                        backgroundColor: highContrast ? '#000' : sel ? palette.white : palette.primaryBg,
                        borderWidth: highContrast ? 1 : 0, borderColor: '#FFF',
                      }}>
                        <PathIcon d={deptIconPath(d.name)} size={23} color={highContrast ? '#FFFFFF' : palette.techBlue} />
                      </View>
                      <AppText weight="semibold" style={{ flex: 1 }}>{d.name}</AppText>
                      <RadioDot on={sel} />
                    </DCard>
                  </Pressable>
                );
              })}
            </View>
          )}

          {step === 'details' && (
            <View style={{ gap: space(3) }}>
              <AppText variant="secondary">{t.firstName}</AppText>
              <TextInput accessibilityLabel={t.firstName} value={firstName} onChangeText={setFirstName} autoComplete="given-name" maxLength={60} style={inputStyle} />
              <AppText variant="secondary">{t.phoneOpt}</AppText>
              <TextInput accessibilityLabel={t.phoneOpt} value={phone} onChangeText={setPhone} keyboardType="phone-pad" autoComplete="tel" maxLength={16} style={inputStyle} />
              <AppText variant="secondary">{t.sex}</AppText>
              <View style={{ flexDirection: 'row', gap: space(2) }} accessibilityRole="radiogroup" accessibilityLabel={t.sex}>
                {(['female', 'male'] as const).map((x) => (
                  <Pill key={x} label={t[x]} role="radio" selected={sex === x} onPress={() => setSex(sex === x ? null : x)} />
                ))}
              </View>
              <AppText variant="secondary">{t.age}</AppText>
              <TextInput accessibilityLabel={t.age} value={age} onChangeText={(v) => setAge(v.replace(/[^0-9]/g, '').slice(0, 3))} keyboardType="number-pad" style={inputStyle} />
            </View>
          )}

          {step === 'questions' && (
            <>
              {!dangerOnly && (
                <View style={{ gap: space(3) }}>
                  <DCard radius={18} style={{ gap: 0, padding: 0 }}>
                    <View style={{ paddingHorizontal: space(4), paddingTop: 14, paddingBottom: 10 }}>
                      <Eyebrow>{t.symptoms}</Eyebrow>
                    </View>
                    <View accessibilityRole="list" style={{ gap: 0 }}>
                      {SYMPTOMS.map((s, i) => {
                        const on = symptoms.includes(s);
                        return (
                          <Pressable
                            key={s}
                            accessibilityRole="checkbox"
                            accessibilityLabel={t.symptomList[s]}
                            accessibilityState={{ checked: on }}
                            onPress={() => setSymptoms((c) => (c.includes(s) ? c.filter((x) => x !== s) : [...c, s]))}
                            style={{
                              minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3),
                              paddingHorizontal: space(4), paddingVertical: space(1.5),
                              borderTopWidth: i ? 1 : 0,
                              borderTopColor: highContrast ? '#000' : palette.silverMist,
                            }}
                          >
                            <CheckBox on={on} />
                            <AppText weight={on ? 'semibold' : 'regular'} style={{ flex: 1 }}>{t.symptomList[s]}</AppText>
                          </Pressable>
                        );
                      })}
                    </View>
                  </DCard>
                  <AppText variant="secondary">{t.describe}</AppText>
                  <TextInput accessibilityLabel={t.describe} value={complaint} onChangeText={setComplaint} multiline maxLength={1500} style={[inputStyle, { minHeight: 80, textAlignVertical: 'top', paddingTop: space(3), borderRadius: 18 }]} />
                </View>
              )}
              {questions.filter((q) => q.key !== DANGER_KEY).map(renderQuestion)}
              {danger && renderQuestion(danger)}
            </>
          )}
        </View>

        {resumable && step === 'type' ? (
          <View accessibilityRole="alert" style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), padding: space(3), borderRadius: 14, borderWidth: 1.5, borderColor: highContrast ? '#000000' : palette.silverMist, backgroundColor: palette.primaryBg }}>
            <AppText variant="secondary" style={{ flex: 1, flexShrink: 1 }}>{t.resumeDraft}</AppText>
            <Pressable accessibilityRole="button" accessibilityLabel={t.resumeBtn} onPress={resumeDraft} disabled={busy}
              style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 999, backgroundColor: highContrast ? '#000000' : palette.imperial }}>
              <AppText weight="bold" color={palette.white}>{t.resumeBtn}</AppText>
            </Pressable>
          </View>
        ) : null}
        {message && (
          <View accessibilityRole="alert" accessibilityLiveRegion="polite">
            <AppText weight="semibold" color={highContrast ? '#000000' : palette.danger}>{message}</AppText>
          </View>
        )}

        {/* Save & later: keeps every current answer on the server (signed-in only, on the questions step) */}
        {signedIn && step === 'questions' ? (
          <Pressable accessibilityRole="button" accessibilityLabel={t.saveDraftBtn} disabled={busy}
            onPress={() => (async () => {
              try {
                await saveIntakeDraft({
                  visit_type: vt?.code, department_id: dept?.id ?? null,
                  questionnaire_code: qn?.code ?? null,
                  chief_complaint: chiefText().slice(0, 2000), answers: answers as Record<string, unknown>,
                });
                announce(t.draftSaved, 'tap');
                router.replace('/(patient)/home' as never);
              } catch { setMessage(t.error); }
            })()}
            style={{ minHeight: minTarget, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: space(4), borderRadius: 12, borderWidth: 1.5, borderColor: highContrast ? '#000000' : palette.silverMist }}>
            <AppText weight="semibold">{t.saveDraftBtn}</AppText>
          </Pressable>
        ) : null}
        <View style={{ marginTop: 'auto', paddingTop: space(4), gap: 10 }}>
          <PrimaryAction
            label={isLast ? t.submit : t.continue}
            onPress={isLast ? submit : next}
            disabled={!canNext || busy}
            loading={busy}
            danger={dangerOn}
          />
          <AppText variant="secondary" center color={palette.slate}>{t.emergencyNote}</AppText>
        </View>
      </View>
    </Screen>
  );
}
