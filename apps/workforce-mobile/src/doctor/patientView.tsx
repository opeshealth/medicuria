/** Patient blocks shared by the doctor queue detail and the consult screen (DoctorTablet / DoctorPhoneConsult designs). */
import React from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { useA11y } from '../a11y/A11yProvider';
import { minTarget, space } from '../theme';
import type { DoctorStrings } from '../i18n/doctor';
import type { ConsultVisit } from './api';
import { ApiError } from '../api/client';
import { flagWord } from './vitals';
import { acuityWord as acuityInWords } from '../staff/AcuityBadge';
import { reviewIntake } from './api';
import {
  AcuityChip, AnatomyFigure, Avatar, ICON, Icon, IconButton, T, figureFor, figureWord, sexAge, tewsOf, useConsole, vitalNum, vitalTiles,
} from './console';

export function answersOf(raw: unknown): { q: string; a: string }[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map((x, i) => (x && typeof x === 'object'
    ? { q: String((x as Record<string, unknown>).label ?? (x as Record<string, unknown>).question ?? `#${i + 1}`), a: String((x as Record<string, unknown>).answer ?? (x as Record<string, unknown>).value ?? '') }
    : { q: `#${i + 1}`, a: String(x) }));
  if (typeof raw === 'object') return Object.entries(raw as Record<string, unknown>).map(([k, v]) => ({ q: k.replace(/_/g, ' '), a: Array.isArray(v) ? v.join(', ') : String(v) }));
  return [];
}

/** What the first-look panels show of a visit: reasons, answers, urgency and signs. */
export function visitFacts(visit: ConsultVisit, t: DoctorStrings) {
  const p = visit.patient;
  const pc = visit.pre_consult;
  const summaryRows = Array.isArray(pc?.summary) ? answersOf(pc.summary) : [];
  const answers = summaryRows.length ? summaryRows : answersOf(pc?.answers);
  const reasons = (pc?.assessment?.reasons ?? []).filter((r): r is string => typeof r === 'string' && r !== '');
  const level = pc?.assessment?.priority ?? 'normal';
  const levelWord = t.priorityWord[level as keyof DoctorStrings['priorityWord']] ?? level;
  const bpm = Number(vitalNum(visit.vitals, 'pulse', 'heart_rate', 'hr')) || 0;
  const tews = tewsOf(visit.vitals);
  const acuity = visit.acuity?.colour ?? null;
  const acuityWord = acuity ? acuityInWords(acuity) : t.notTriaged;
  const kind = figureFor(p);
  return {
    p, answers, reasons, levelWord, bpm, tews, acuity, acuityWord, kind,
    summaryText: typeof pc?.summary === 'string' ? pc.summary : '',
    meta: [sexAge(p, t), `${t.ticket} ${visit.ticket}`, p?.medical_id ?? null].filter(Boolean).join(' · '),
    tiles: vitalTiles(visit.vitals, t, p?.age),
  };
}

// ---------- tablet (light main area) ----------

export function PatientHeaderLight({ visit, t, right }: { visit: ConsultVisit; t: DoctorStrings; right?: React.ReactNode }) {
  const { palette } = useA11y();
  const f = visitFacts(visit, t);
  return (
    <View style={styles.headRow}>
      <Avatar name={f.p?.full_name} bg={palette.imperial} />
      <View style={{ flex: 1, gap: 3, minWidth: 180 }}>
        <T size={24} weight="bold" accessibilityRole="header">{f.p?.full_name ?? t.consultation}</T>
        <T size={14} color={palette.slate}>{f.meta}</T>
      </View>
      <AcuityChip acuity={f.acuity} word={f.acuityWord} suffix={f.tews ? `· ${t.dr.tews} ${f.tews}` : undefined} />
      {right}
    </View>
  );
}

/** The patient's figure with the first signs, on a light page. */
export function FigureVitalsLight({ visit, t }: { visit: ConsultVisit; t: DoctorStrings }) {
  const { palette, highContrast } = useA11y();
  const c = useConsole();
  const f = visitFacts(visit, t);
  const word = figureWord(f.kind, t);
  return (
    <View style={styles.figRow}>
      <View accessible accessibilityRole="image" accessibilityLabel={`${word} ${t.dr.anatomy} ${f.bpm || '–'} ${t.dr.bpm}`}
        style={[styles.figBox, { backgroundColor: c.bg }]}>
        <View style={{ position: 'absolute', left: 34, right: 34, top: 8, bottom: 30 }}>
          <AnatomyFigure patient={f.p} width="100%" height="100%" />
        </View>
        <View style={[styles.figTag, { left: 10, backgroundColor: c.highContrast ? '#000' : 'rgba(4,45,104,0.8)' }]}>
          <T size={12} weight="semibold" color={c.muted} style={{ letterSpacing: 0.7, textTransform: 'uppercase' }}>{word}</T>
        </View>
        {f.bpm ? (
          <View style={[styles.figTag, { right: 10, backgroundColor: c.highContrast ? '#000' : 'rgba(4,45,104,0.8)' }]}>
            <T size={13} weight="bold" color={c.text}>{f.bpm} {t.dr.bpm}</T>
          </View>
        ) : null}
      </View>
      <View style={styles.grid}>
        {f.tiles.length ? f.tiles.map((v) => (
          <View key={v.key} accessible accessibilityLabel={`${v.long}: ${v.value} ${v.unit}${v.flag ? `, ${flagWord(v.flag)}` : ''}`}
            style={[styles.vTile, { backgroundColor: palette.white, borderColor: highContrast ? '#000' : palette.silverMist }]}>
            <View style={styles.inline}>
              <Icon d={v.icon} size={16} color={highContrast ? '#000' : palette.slate} />
              <T size={13} color={palette.slate}>{v.short}</T>
            </View>
            <T size={22} weight="bold" color={v.flag ? palette.techBlue : palette.clinicalNavy}>{v.value}</T>
            <T size={12} color={palette.slate}>{v.unit}{v.flag ? ` · ${flagWord(v.flag)}` : ''}</T>
          </View>
        )) : <T size={14} color={palette.slate}>{t.noVitals}</T>}
      </View>
    </View>
  );
}

/** The answers the patient gave before the visit, on a light page. */
export function PreConsultLight({ visit, t }: { visit: ConsultVisit; t: DoctorStrings }) {
  const { palette, highContrast } = useA11y();
  const f = visitFacts(visit, t);
  const rule = highContrast ? '#000' : palette.silverMist;
  return (
    <View style={[styles.card, { backgroundColor: palette.white, borderColor: highContrast ? '#000' : palette.silverMist }]}>
      <T size={13} weight="bold" color={palette.slate} accessibilityRole="header" style={styles.caps}>{t.dr.preConsultAnswers}</T>
      {f.answers.length ? (
        <View>
          {f.answers.map((a, i) => (
            <View key={i} accessible accessibilityLabel={`${a.q}: ${a.a || '-'}`} style={[styles.qaRow, { borderTopWidth: i ? 1 : 0, borderTopColor: rule }]}>
              <T size={13} color={palette.slate} style={styles.qaQ}>{a.q}</T>
              <T size={14} weight="semibold" color={palette.techBlue} style={styles.qaA}>{a.a || '—'}</T>
            </View>
          ))}
        </View>
      ) : null}
      {visit.chief_complaint ? (
        <View style={{ gap: 2 }}>
          <T size={12} weight="semibold" color={palette.slate} style={styles.caps}>{t.presenting_complaint}</T>
          <T size={14} color={palette.clinicalNavy}>“{visit.chief_complaint}”</T>
        </View>
      ) : null}
      {f.summaryText ? <T size={14} color={palette.clinicalNavy}>{f.summaryText}</T> : null}
      {f.reasons.length ? (
        <View accessible accessibilityLabel={`${t.whyPriority} ${f.levelWord}. ${f.reasons.join('. ')}`}>
          <T size={13} weight="semibold" color={palette.slate}>{t.whyPriority} {f.levelWord}</T>
          {f.reasons.map((r, i) => <T key={i} size={13} color={palette.slate}>{`• ${r}`}</T>)}
        </View>
      ) : null}
      {!f.answers.length && !visit.chief_complaint && !f.summaryText ? <T size={14} color={palette.slate}>{t.dr.noAnswersShort}</T> : null}
    </View>
  );
}

// ---------- phone (dark console) ----------

export function PatientHeaderDark({ visit, t, onBack, backLabel }: { visit: ConsultVisit; t: DoctorStrings; onBack: () => void; backLabel: string }) {
  const c = useConsole();
  const f = visitFacts(visit, t);
  return (
    <View style={styles.headRow}>
      <IconButton d={ICON.chevronLeft} label={backLabel} onPress={onBack} bg={c.panel} fg={c.text} border={c.highContrast ? '#FFF' : undefined} />
      <View style={{ flex: 1 }}>
        <T size={18} weight="bold" color={c.text} accessibilityRole="header">{f.p?.full_name ?? t.consultation}</T>
        <T size={14} color={c.sub}>{f.meta}</T>
      </View>
      <AcuityChip acuity={f.acuity} word={f.acuityWord} />
    </View>
  );
}

/** The patient's figure with the first signs, on a dark page. */
export function FigurePanelDark({ visit, t }: { visit: ConsultVisit; t: DoctorStrings }) {
  const c = useConsole();
  const f = visitFacts(visit, t);
  const word = figureWord(f.kind, t);
  const half = Math.ceil(f.tiles.length / 2);
  const col = (list: typeof f.tiles, right: boolean) => (
    <View style={[styles.overlayCol, right ? { right: 12, alignItems: 'flex-end' } : { left: 12 }]}>
      {list.map((v) => (
        <View key={v.key} accessible accessibilityLabel={`${v.long}: ${v.value} ${v.unit}${v.flag ? `, ${flagWord(v.flag)}` : ''}`}
          style={[styles.overlay, { backgroundColor: c.highContrast ? '#000' : 'rgba(4,45,104,0.85)', alignItems: right ? 'flex-end' : 'flex-start', borderWidth: c.highContrast ? 1 : 0, borderColor: '#FFF' }]}>
          <T size={12} color={c.sub}>{v.short}</T>
          <T size={16} weight="bold" color={c.text}>{v.value}{v.unit === '%' || v.unit === '/min' ? v.unit : ` ${v.unit}`}</T>
        </View>
      ))}
    </View>
  );
  return (
    <View style={[styles.phoneFig, { backgroundColor: c.panel, borderColor: c.border, borderWidth: c.highContrast ? 1 : 0 }]}
      accessibilityLabel={`${word} ${t.dr.anatomy} ${f.bpm || '–'} ${t.dr.bpm}`}>
      <View style={{ position: 'absolute', left: '50%', top: 12, marginLeft: -75 }}>
        <AnatomyFigure patient={f.p} bpm={f.bpm || 72} width={150} height={306} />
      </View>
      {col(f.tiles.slice(0, half), false)}
      {col(f.tiles.slice(half), true)}
      <T size={13} weight="semibold" color={c.muted} style={[styles.caps, { position: 'absolute', left: 12, bottom: 10 }]}>
        {word}{f.tews ? ` · ${t.dr.tews} ${f.tews}` : ''}
      </T>
      {!f.tiles.length ? <T size={13} color={c.sub} style={{ position: 'absolute', right: 12, bottom: 10 }}>{t.noVitals}</T> : null}
    </View>
  );
}

/** The answers the patient gave before the visit, on a dark page. */
export function PreConsultDark({ visit, t, editable }: { visit: ConsultVisit; t: DoctorStrings; editable?: boolean }) {
  const c = useConsole();
  const f = visitFacts(visit, t);
  const [reviewing, setReviewing] = React.useState(false);
  const [draft, setDraft] = React.useState<Record<string, string>>({});
  const [justification, setJustification] = React.useState('');
  const [busy, setBusy] = React.useState(false);
  const [flash, setFlash] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  async function saveReview() {
    if (!visit.id) return;
    setBusy(true); setError(null);
    try {
      await reviewIntake(visit.id, draft, justification.trim() || undefined);
      setReviewing(false); setDraft({}); setJustification('');
      setFlash(t.dr.intakeSaved ?? 'Corrections saved.');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : (t.dr.intakeError ?? 'Could not save corrections.'));
    } finally { setBusy(false); }
  }

  // Text answers only (textarea/text) — the clinical staff corrects free-text input on the phone;
  // structured-option corrections are re-recorded by the nurse through triage.
  const textRows = Array.isArray(visit.pre_consult?.answers)
    ? []
    : Object.entries((visit.pre_consult?.answers ?? {}) as Record<string, unknown>)
        .filter(([key, value]) => typeof value === 'string' && key !== 'chief_complaint');
  return (
    <View style={[styles.darkCard, { backgroundColor: c.panel, borderWidth: c.highContrast ? 1 : 0, borderColor: '#FFF' }]}>
      <T size={13} weight="bold" color={c.accent} style={styles.caps} accessibilityRole="header">{t.dr.preConsult}</T>
      {f.answers.length ? (
        <View>
          {f.answers.map((a, i) => (
            <View
              key={i}
              accessible
              accessibilityLabel={`${a.q}: ${a.a || '-'}`}
              style={[styles.qaRow, { borderTopWidth: i ? 1 : 0, borderTopColor: c.highContrast ? '#FFF' : c.border }]}
            >
              <T size={13} color={c.sub} style={styles.qaQ}>{a.q}</T>
              <T size={14} weight="semibold" color={c.text} style={styles.qaA}>{a.a || '—'}</T>
            </View>
          ))}
        </View>
      ) : null}
      {visit.chief_complaint ? (
        <View style={{ gap: 2 }}>
          <T size={12} weight="semibold" color={c.sub} style={styles.caps}>{t.presenting_complaint}</T>
          <T size={14} color={c.text}>“{visit.chief_complaint}”</T>
        </View>
      ) : null}
      {f.summaryText ? <T size={14} color={c.muted}>{f.summaryText}</T> : null}
      {f.reasons.length ? (
        <View accessible accessibilityLabel={`${t.whyPriority} ${f.levelWord}. ${f.reasons.join('. ')}`} style={{ gap: 2, paddingTop: 2 }}>
          <T size={13} weight="semibold" color={c.accent}>{t.whyPriority} {f.levelWord}</T>
          {f.reasons.map((r, i) => <T key={i} size={13} color={c.sub}>{`• ${r}`}</T>)}
        </View>
      ) : null}
      {!f.answers.length && !visit.chief_complaint && !f.summaryText ? <T size={14} color={c.sub}>{t.dr.noAnswersShort}</T> : null}

      {/* Nurse correction (nurse/ward_nurse/admin on the triage screen) */}
      {editable && (visit.pre_consult?.answers ?? visit.chief_complaint) ? (
        <View style={{ gap: space(2), paddingTop: space(2), borderTopWidth: c.highContrast ? 1 : 0, borderTopColor: c.border }}>
          {!reviewing ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={t.dr.intakeReview ?? 'Review intake answers'} disabled={busy}
                onPress={() => { setReviewing(true); setDraft({}); }}
                style={{ minHeight: minTarget, alignSelf: 'flex-start', justifyContent: 'center', paddingHorizontal: space(3), borderRadius: 999, borderWidth: 1.5, borderColor: c.highContrast ? '#FFF' : c.border }}>
                <T size={13} weight="semibold" color={c.text}>{t.dr.intakeReview ?? 'Review intake answers'}</T>
              </Pressable>
              {flash ? <T size={13} color={c.sub}>{flash}</T> : null}
              {error ? <T size={13} color={c.highContrast ? '#FFF' : '#E1506A'}>{error}</T> : null}
            </>
          ) : (
            <>
              {visit.chief_complaint ? (
                <TextInput
                  value={draft.chief_complaint ?? ''}
                  onChangeText={(v) => setDraft((d) => ({ ...d, chief_complaint: v }))}
                  multiline accessibilityLabel={t.presenting_complaint}
                  placeholder={visit.chief_complaint.slice(0, 60)} placeholderTextColor={c.sub}
                  style={{ minHeight: 64, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: c.highContrast ? '#FFF' : c.border, color: c.text, textAlignVertical: 'top' }} />
              ) : null}
              {textRows.map(([key, value]) => (
                <TextInput
                  key={key}
                  value={draft[key] ?? String(value)}
                  onChangeText={(v) => setDraft((d) => ({ ...d, [key]: v }))}
                  multiline accessibilityLabel={key}
                  style={{ minHeight: 48, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: c.highContrast ? '#FFF' : c.border, color: c.text, textAlignVertical: 'top' }} />
              ))}
              <TextInput
                value={justification}
                onChangeText={setJustification}
                multiline accessibilityLabel={(t.dr.intakeJustification ?? 'Justification')}
                placeholder={t.dr.intakeJustification ?? 'Justification (required to lower priority)'} placeholderTextColor={c.sub}
                style={{ minHeight: 48, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: c.highContrast ? '#FFF' : c.border, color: c.text, textAlignVertical: 'top' }} />
              <View style={{ flexDirection: 'row', gap: space(2) }}>
                <Pressable accessibilityRole="button" accessibilityLabel={t.dr.intakeSave ?? 'Save corrections'} disabled={busy || Object.keys(draft).length === 0}
                  onPress={saveReview}
                  style={{ minHeight: minTarget, flex: 1, justifyContent: 'center', alignItems: 'center', borderRadius: 12, borderWidth: 1.5, borderColor: c.highContrast ? '#FFF' : c.border, opacity: busy || Object.keys(draft).length === 0 ? 0.5 : 1 }}>
                  <T size={14} weight="bold" color={c.text}>{t.dr.intakeSave ?? 'Save corrections'}</T>
                </Pressable>
                <Pressable accessibilityRole="button" accessibilityLabel={t.dr.intakeCancel ?? 'Cancel'} disabled={busy}
                  onPress={() => { setReviewing(false); setDraft({}); }}
                  style={{ minHeight: minTarget, justifyContent: 'center', paddingHorizontal: space(4), borderRadius: 12, borderWidth: 1.5, borderColor: c.highContrast ? '#FFF' : c.border }}>
                  <T size={14} color={c.sub}>{t.dr.intakeCancel ?? 'Cancel'}</T>
                </Pressable>
              </View>
              {error ? <T size={13} color={c.highContrast ? '#FFF' : '#E1506A'}>{error}</T> : null}
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headRow: { flexDirection: 'row', alignItems: 'center', gap: space(3), flexWrap: 'wrap' },
  figRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, alignItems: 'flex-start' },
  figBox: { width: 220, maxWidth: '100%', height: 300, borderRadius: 20, overflow: 'hidden' },
  figTag: { position: 'absolute', top: 10, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8 },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 10, minWidth: 260 },
  vTile: { flexBasis: '30%', minWidth: 96, flexGrow: 1, borderWidth: 1, borderRadius: 16, padding: 12, gap: 4 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  card: { flex: 1, borderWidth: 1, borderRadius: 18, padding: 16, gap: 10, minWidth: 260 },
  caps: { letterSpacing: 0.8, textTransform: 'uppercase' },
  qaRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingVertical: 8 },
  qaQ: { flex: 1 },
  qaA: { flex: 1.1, textAlign: 'right' },
  phoneFig: { height: 330, borderRadius: 22, overflow: 'hidden' },
  overlayCol: { position: 'absolute', top: 12, gap: 6 },
  overlay: { borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 },
  darkCard: { borderRadius: 18, padding: 14, gap: 6 },
});
