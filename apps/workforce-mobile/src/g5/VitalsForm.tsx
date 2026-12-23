import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, TextInput, View, useWindowDimensions } from 'react-native';
import { AppText, Button } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { fonts, minTarget, space } from '../theme';
import { ApiError } from '../api/client';
import { useT } from '../i18n/g5';
import {
  getItem, localTews, newIdempotencyKey, previewTews, saveVitals, tewsBreakdown, tewsShown, USE_MOCKS,
  ackRedFlags, getRedFlags,
  type Avpu, type Mobility, type RedFlagBoard, type TewsPart, type TewsResult, type VitalsInput, type WorkItem,
} from './api';
import { Choices, num } from './ui';
import { canConfirm, insideLimits, VITAL_LIMITS as RANGE } from './vitalLimits';
import { idempotencyKey } from '../medicuria/gateway';
import { FEATURE_READY } from '../medicuria/features';
import { P, useCan } from '../medicuria/permissions';
import { AlertRefused, alertRecorded, AVPU_CODE, canStillRaise, caseRef, emergencySteps, needsFirstLook, OBS, openingSteps, PartialSave, refusal, runSteps, somethingToSave, type Observation, type Oxygen, type Step, type StepIds } from './triageFlow';

const TX = {
  en: {
    oxygen: 'SpO2 measured on', roomAir: 'Room air', onOxygen: 'Oxygen', needOxygen: 'Say whether SpO2 was on room air or oxygen.',
    recorded: 'Vital signs recorded on the triage case.', partial: 'Some signs were recorded before the service refused the rest:',
    sign: 'Sign triage', signFull: 'Sign the triage assessment', signed: 'Triage signed. Now choose the doctor’s room: “Send to doctor” in the list of vital signs.',
    priorityServer: 'Priority (server)', priorityPending: 'Priority: not set yet. It is set by a second clinician on the triage desk.',
    previewOnly: 'Preview only, not recorded: mobility and trauma help the device preview; the service does not score them.',
    handover: 'Hand over', handoverFull: 'Request handover to the doctor', handedOver: 'Handover requested.', nothing: 'Enter at least one vital sign.',
    atLeast: 'at least', notComplete: 'Not complete', stillMissing: 'Still missing', adult: 'Adult chart: not for children.',
    already: 'These signs are already recorded.', bpPair: 'Enter both blood pressure figures.', bpOrder: 'The first figure must be higher than the second.',
    unsaved: 'Save the signs you typed before signing.', confirm: 'Confirm this value',
    look: 'First look: I see no emergency signs', needLook: 'Say what you saw at first look: tick “no emergency signs”, or mark an emergency.',
    overrideFirstLook: 'When you save, the emergency is recorded with your reason. Call the doctor on duty yourself, now. The priority itself is set on the triage desk.',
    noAlert: 'NO alert went out from here. Call the doctor on duty now.', kept: 'The signs you typed are saved.', raised: 'Emergency recorded. Call the doctor on duty now.', saveEmergency: 'Save the emergency before signing.', raiseNow: 'Save the emergency',
    tooLate: 'NOT saved: this triage is over, so no alert can go out from here. Call the doctor on duty now, then register the patient again under New walk-in with the danger signs ticked.',
  },
  fr: {
    oxygen: 'SpO2 mesurée sous', roomAir: 'Air ambiant', onOxygen: 'Oxygène', needOxygen: 'Indiquez si la SpO2 est à l’air ambiant ou sous oxygène.',
    recorded: 'Constantes enregistrées sur le dossier de triage.', partial: 'Certaines constantes ont été enregistrées avant le refus du service :',
    sign: 'Signer le triage', signFull: 'Signer l’évaluation de triage', signed: 'Triage signé. Choisissez maintenant la salle du médecin : « Envoyer au médecin » dans la liste des constantes.',
    priorityServer: 'Priorité (serveur)', priorityPending: 'Priorité : pas encore fixée. Elle est fixée par un second soignant au poste de triage.',
    previewOnly: 'Aperçu uniquement, non enregistré : la mobilité et le traumatisme servent à l’aperçu ; le service ne les note pas.',
    handover: 'Transmettre', handoverFull: 'Demander la transmission au médecin', handedOver: 'Transmission demandée.', nothing: 'Saisissez au moins une constante.',
    atLeast: 'au moins', notComplete: 'Incomplet', stillMissing: 'Manque encore', adult: 'Échelle adulte : pas pour les enfants.',
    already: 'Ces constantes sont déjà enregistrées.', bpPair: 'Saisissez les deux chiffres de la tension.', bpOrder: 'Le premier chiffre doit être plus grand que le second.',
    unsaved: 'Enregistrez les constantes saisies avant de signer.', confirm: 'Confirmer cette valeur',
    look: 'Premier regard : je ne vois aucun signe d’urgence', needLook: 'Indiquez ce que vous avez vu au premier regard : cochez « aucun signe d’urgence » ou signalez une urgence.',
    overrideFirstLook: 'À l’enregistrement, l’urgence est notée avec votre motif. Appelez vous-même le médecin de garde, maintenant. La priorité est fixée au poste de triage.',
    noAlert: 'AUCUNE alerte n’est partie d’ici. Appelez maintenant le médecin de garde.', kept: 'Les constantes saisies sont enregistrées.', raised: 'Urgence enregistrée. Appelez maintenant le médecin de garde.', saveEmergency: 'Enregistrez l’urgence avant de signer.', raiseNow: 'Enregistrer l’urgence',
    tooLate: 'NON enregistré : ce triage est terminé, aucune alerte ne peut partir d’ici. Appelez le médecin de garde maintenant, puis enregistrez à nouveau le patient (nouvelle arrivée) en cochant les signes de danger.',
  },
} as const;
import { Icon, ICON } from './icons';
import { showTime } from '../drawn/wire/util';

type Key = 'temp' | 'pulse' | 'bp_sys' | 'bp_dia' | 'spo2' | 'rr' | 'weight' | 'height';
const KEYS: readonly Key[] = ['temp', 'pulse', 'bp_sys', 'bp_dia', 'spo2', 'rr', 'weight', 'height'];
/** Which TEWS part a field feeds (for the highlighted border). */
const PART: Partial<Record<Key, TewsPart>> = { temp: 'temp', pulse: 'hr', rr: 'rr', bp_sys: 'sbp' };

export function VitalsForm({ id, onSaved }: { id: string; onSaved?: (item: WorkItem) => void }) {
  const t = useT();
  const { palette, speak, readAloud, haptic, highContrast, textScale, language } = useA11y();
  const x = TX[language] ?? TX.en;
  const canSign = useCan(P.triageSign);
  const canHandover = useCan(P.triageHandover) && FEATURE_READY.triageHandover;
  const [oxygen, setOxygen] = useState<Oxygen[]>([]);
  const [phase, setPhase] = useState<'edit' | 'recorded' | 'signed' | 'handed'>('edit');
  const [notice, setNotice] = useState<string | null>(null);
  /** The commands without an answer and the signs already recorded, with stable observation ids/times: a retry replays, nothing is recorded twice. */
  const stepIds = useRef<StepIds>(new Map());
  const obsKept = useRef(new Map<string, Observation>());
  /** Set before the screen redraws, so a double tap sends once. */
  const sending = useRef(false);
  /** What was typed when the last save succeeded. */
  const [recordedAs, setRecordedAs] = useState('');
  const wide = useWindowDimensions().width >= 768;
  const [item, setItem] = useState<WorkItem | null>(null);
  const [red, setRed] = useState<RedFlagBoard | null>(null);
  const [acked, setAcked] = useState<RedFlagBoard['ack'] | null>(null);
  const [readback, setReadback] = useState('');
  const [ackBusy, setAckBusy] = useState(false);
  const [vals, setVals] = useState<Record<Key, string>>({ temp: '', pulse: '', bp_sys: '', bp_dia: '', spo2: '', rr: '', weight: '', height: '' });
  /** Unusual values the person confirmed, as typed: another value must be confirmed again. */
  const [confirmed, setConfirmed] = useState<Partial<Record<Key, string>>>({});
  const [mobility, setMobility] = useState<Mobility[]>([]);
  const [avpu, setAvpu] = useState<Avpu[]>([]);
  const [trauma, setTrauma] = useState<boolean | undefined>(undefined);
  const [override, setOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState('');
  const [looked, setLooked] = useState(false);
  const mustLook = !USE_MOCKS && !override && !looked && needsFirstLook(item?.stage ?? '');
  const [preview, setPreview] = useState<TewsResult | null>(null);
  const [saved, setSaved] = useState<WorkItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One key per attempt at saving this form: a retry after a network error is not saved twice.
  const keyRef = useRef(newIdempotencyKey());
  const lastColour = useRef<string | null>(null);

  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    setItem(null); setSaved(null); setError(null); keyRef.current = newIdempotencyKey(); setPhase('edit'); setNotice(null);
    stepIds.current.clear(); obsKept.current.clear(); setRecordedAs(''); setConfirmed({});
    getItem(id).then(setItem).catch(() => setError(t.loadError));
    getRedFlags(id).then((b) => {
      setRed(b);
      setAcked(b?.ack ?? null);
    }).catch(() => setRed(null));
  }, [id, t.loadError]);

  async function acknowledgeFlags() {
    if (!id || !red?.flags?.length || readback.trim().length < 8) return;
    setAckBusy(true);
    try {
      await ackRedFlags(id, red.flags.map((f) => f.id), readback.trim());
      haptic('tap');
      setAcked({ name: 'me', at: new Date().toISOString() });
      setReadback('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : t.loadError);
    } finally { setAckBusy(false); }
  }

  const errors = useMemo(() => {
    const e: Partial<Record<Key, string>> = {};
    KEYS.forEach((k) => {
      const n = num(vals[k]);
      const ok = n !== undefined && (insideLimits(k, n) || (confirmed[k] === vals[k] && canConfirm(k, n)));
      if (vals[k] !== '' && !ok) e[k] = `${t.outOfRange} ${RANGE[k][0]}–${RANGE[k][1]}`;
    });
    const [sys, dia] = [num(vals.bp_sys), num(vals.bp_dia)];
    if (!e.bp_sys && !e.bp_dia && sys !== undefined && dia !== undefined && dia >= sys && !(sys === 0 && dia === 0)) e.bp_dia = x.bpOrder;
    return e;
  }, [vals, confirmed, t.outOfRange, x.bpOrder]);
  const typed = JSON.stringify([vals, avpu, vals.spo2 ? oxygen : []]);
  const unsaved = typed !== recordedAs && (avpu.length > 0 || Object.values(vals).some((v) => v.trim() !== ''));

  const signedOff = phase === 'signed' || phase === 'handed';
  /** The service took no alert from this person; they were told to call, so the signature is not held back. */
  const mustCall = useRef(false);
  /** The emergency is ticked and the hospital does not have it yet. */
  const emergencyWaits = () => override && !item?.escalated && !alertRecorded(stepIds.current);

  const input: VitalsInput = useMemo(() => {
    const v: VitalsInput = {};
    KEYS.forEach((k) => { const n = num(vals[k]); if (n !== undefined && !errors[k]) v[k] = n; });
    if (mobility[0]) v.mobility = mobility[0];
    if (avpu[0]) v.avpu = avpu[0];
    if (trauma !== undefined) v.trauma = trauma;
    if (override) { v.priority = 'emergency'; v.discriminator = 'red'; }
    return v;
  }, [vals, mobility, avpu, trauma, override, errors]);

  const parts = useMemo(() => tewsBreakdown(input), [input]);

  // Live preview: instant device estimate, then the server's rules (debounced).
  useEffect(() => {
// eslint-disable-next-line react-hooks/set-state-in-effect
    setPreview(localTews(input));
    const h = setTimeout(() => { previewTews(id, input).then(setPreview).catch(() => undefined); }, 500);
    return () => clearTimeout(h);
  }, [id, input]);

  useEffect(() => {
    const seen = preview ? tewsShown(preview).colour : null;
    if (!preview || seen === lastColour.current) return;
    lastColour.current = seen;
    if (seen) AccessibilityInfo.announceForAccessibility(`${t.tews} ${preview.score}, ${t.acuity[seen]}`);
  }, [preview, t]);

  function observations(): Observation[] {
    const now = new Date();
    let takenAt = now.toISOString();
    if (item?.joined_at && Date.parse(item.joined_at) > now.getTime()) takenAt = item.joined_at;
    const out: { code: string; value: string; unit: string }[] = [];
    (Object.keys(OBS) as (keyof typeof OBS)[]).forEach((k) => { const v = input[k]; if (v !== undefined) out.push({ ...OBS[k], value: String(v) }); });
    if (input.spo2 !== undefined) out.push({ code: oxygen[0] === 'ROOM_AIR' ? 'SPO2_ROOM_AIR' : 'SPO2_ON_OXYGEN', value: String(input.spo2), unit: '%' });
    const av = input.avpu && input.avpu !== 'confused' ? AVPU_CODE[input.avpu] : undefined;
    if (av) out.push({ code: 'AVPU', value: av, unit: 'AVPU' });
    return out.map((o) => {
      // Kept per sign: the same value again is the same reading, another value is a new one.
      const sign = o.code.startsWith('SPO2') ? 'SPO2' : o.code;
      const last = obsKept.current.get(sign);
      const kept = last && last.code === o.code && last.value === o.value ? last : { id: idempotencyKey(), takenAt, ...o };
      obsKept.current.set(sign, kept);
      return kept;
    });
  }

  async function reload(): Promise<WorkItem | null> {
    try { const w = await getItem(id); setItem(w); return w; } catch (e) { setError(refusal(e, language)); return null; }
  }

  function failed(e: unknown) {
    if (e instanceof AlertRefused) {
      const said = `${x.noAlert} ${e.cause ? refusal(e.cause, language) : signedOff ? '' : x.kept}`.trim();
      if (!e.cause) { mustCall.current = true; if (!signedOff) { setRecordedAs(typed); setPhase('recorded'); } }
      setError(said); AccessibilityInfo.announceForAccessibility(said);
      return;
    }
    const why = refusal(e instanceof PartialSave ? e.cause : e, language);
    const base = override && alertRecorded(stepIds.current) ? `${x.raised} ${why}` : e instanceof PartialSave ? `${x.partial} ${why}` : why;
    setError(base); AccessibilityInfo.announceForAccessibility(base);
  }

  async function save() {
    if (override && overrideReason.trim().length < 3) return;
    if (USE_MOCKS) {
      setBusy(true); setError(null);
      try {
        const r = await saveVitals(id, input, keyRef.current);
        setSaved(r); keyRef.current = newIdempotencyKey(); haptic('next'); onSaved?.(r);
      } catch (e) { failed(e); } finally { setBusy(false); }
      return;
    }
    if (!item || item.revision === undefined || sending.current) return;
    if (emergencyWaits() && !canStillRaise(item.stage ?? '')) { setNotice(null); setError(x.tooLate); AccessibilityInfo.announceForAccessibility(x.tooLate); return; }
    if (recordedAs && !unsaved && !emergencyWaits()) { setError(null); setNotice(x.already); AccessibilityInfo.announceForAccessibility(x.already); return; }
    if ((input.bp_sys === undefined) !== (input.bp_dia === undefined)) { setError(x.bpPair); AccessibilityInfo.announceForAccessibility(x.bpPair); return; }
    if (mustLook) { setError(x.needLook); AccessibilityInfo.announceForAccessibility(x.needLook); return; }
    if (input.spo2 !== undefined && !oxygen[0]) { setError(x.needOxygen); AccessibilityInfo.announceForAccessibility(x.needOxygen); return; }
    // After the signature the service takes no more readings, only the alert.
    const obs = signedOff ? [] : observations();
    if (!somethingToSave(obs.length, emergencyWaits())) { setError(x.nothing); return; }
    sending.current = true; setBusy(true); setError(null); setNotice(null);
    try {
      const steps: Step[] = [
        ...(override ? emergencySteps(item.stage ?? '', !emergencyWaits(), overrideReason.trim().slice(0, 500)) : []),
        ...openingSteps(item.stage ?? '', override, overrideReason.trim().slice(0, 500)),
        ...obs.map((o) => ({ action: 'OBSERVATION_RECORD', observation: o })),
      ];
      await runSteps(caseRef(item.id, item.revision), steps, stepIds.current);
      const said = [override && alertRecorded(stepIds.current) ? x.raised : '', obs.length ? x.recorded : ''].filter(Boolean).join(' ') || x.already;
      if (!signedOff) { setRecordedAs(typed); setPhase('recorded'); }
      setNotice(said);
      haptic('next'); AccessibilityInfo.announceForAccessibility(said); if (readAloud) speak(said);
    } catch (e) {
      failed(e);
    } finally {
      // The case is read again before the next press, so it goes out with the new stage and revision.
      await reload();
      sending.current = false; setBusy(false);
    }
  }

  async function sign() {
    if (!item || item.revision === undefined || sending.current) return;
    if (emergencyWaits() && !mustCall.current) { setError(x.saveEmergency); AccessibilityInfo.announceForAccessibility(x.saveEmergency); return; }
    if (unsaved) { setError(x.unsaved); AccessibilityInfo.announceForAccessibility(x.unsaved); return; }
    sending.current = true; setBusy(true); setError(null);
    try {
      await runSteps(caseRef(item.id, item.revision), [{ action: 'ASSESSMENT_ATTEST' }], stepIds.current);
      setPhase('signed'); setNotice(x.signed);
      haptic('next'); AccessibilityInfo.announceForAccessibility(x.signed); if (readAloud) speak(x.signed);
      const w = await reload();
      if (w) { setSaved(w); onSaved?.(w); }
    } catch (e) { failed(e); await reload(); } finally { sending.current = false; setBusy(false); }
  }

  async function handover() {
    if (!item || item.revision === undefined || sending.current) return;
    sending.current = true; setBusy(true); setError(null);
    try {
      await runSteps(caseRef(item.id, item.revision), [{ action: 'HANDOVER_REQUEST' }], stepIds.current);
      setPhase('handed'); setNotice(x.handedOver); AccessibilityInfo.announceForAccessibility(x.handedOver);
    } catch (e) { failed(e); } finally { await reload(); sending.current = false; setBusy(false); }
  }

  const set = (k: Key) => (v: string) => setVals((s) => ({ ...s, [k]: v }));
  const pointsOf = (k: Key) => { const p = PART[k]; return p ? parts.find((x) => x.key === p)?.points ?? 0 : 0; };

  const valueInput = (k: Key, label: string, flex = true) => (
    <TextInput
      testID={`vital-${k}`}
      value={vals[k]}
      onChangeText={set(k)}
      accessibilityLabel={label}
      accessibilityHint={errors[k] ?? undefined}
      keyboardType="decimal-pad"
      placeholder="—"
      placeholderTextColor={palette.steelGrey}
      style={[styles.value, flex && { flex: 1 }, { fontSize: 30 * textScale, color: errors[k] ? palette.danger : palette.nightNavy, fontFamily: fonts.bold }]}
    />
  );

  const card = (k: Key | 'bp', label: string, icon: string, unit: string) => {
    const err = k === 'bp' ? errors.bp_sys ?? errors.bp_dia : errors[k];
    const hot = (k === 'bp' ? pointsOf('bp_sys') : pointsOf(k)) > 0;
    const border = err ? palette.danger : hot ? palette.signalBlue : highContrast ? '#000000' : palette.silverMist;
    return (
      <View key={k} style={[styles.vital, k === 'bp' && !wide ? styles.full : styles.half, { borderColor: border, borderWidth: hot || err ? 2 : 1.5, backgroundColor: palette.white }]}>
        <View style={styles.labelRow}>
          <Icon d={icon} size={18} color={palette.slate} />
          <AppText variant="caption" weight="semibold" color={palette.slate} style={{ flex: 1 }}>{label}</AppText>
        </View>
        <View style={styles.valueRow}>
          {k === 'bp' ? (
            <>
              {valueInput('bp_sys', t.bpSys)}
              <AppText weight="bold" style={{ fontSize: 30 * textScale, lineHeight: 36 * textScale }}>/</AppText>
              {valueInput('bp_dia', t.bpDia)}
            </>
          ) : valueInput(k, label)}
          <AppText variant="secondary" color={palette.slate}>{unit}</AppText>
        </View>
        {err ? <AppText variant="caption" color={palette.danger}>{err}</AppText> : null}
        {(k === 'bp' ? ['bp_sys', 'bp_dia'] as const : [k]).filter((f) => { const n = num(vals[f]); return errors[f] && n !== undefined && canConfirm(f, n); }).map((f) => (
          <Pressable key={f} testID={`confirm-${f}`} accessibilityRole="button" accessibilityLabel={`${x.confirm}: ${vals[f]} ${unit}`} onPress={() => setConfirmed((c) => ({ ...c, [f]: vals[f] }))}
            style={{ minHeight: minTarget, borderRadius: 10, borderWidth: 1, borderColor: palette.danger, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(2) }}>
            <AppText weight="semibold" color={palette.danger}>{`${x.confirm}: ${vals[f]}`}</AppText>
          </Pressable>
        ))}
      </View>
    );
  };

  const shown = preview ? tewsShown(preview) : { colour: null, complete: false };
  const colour = saved?.acuity ?? shown.colour;
  const atLeast = shown.complete ? '' : `${x.atLeast} `;
  const pill = colour ? ({
    red: [palette.dangerBg, palette.danger], orange: [palette.warningBg, palette.warning], yellow: [palette.warningBg, palette.warning],
    green: [palette.successBg, palette.success], blue: [palette.primaryBg, palette.techBlue],
  } as const)[colour] : null;
  const counted = parts.filter((p) => p.points > 0);
  const other = (preview?.score ?? 0) - counted.reduce((a, p) => a + p.points, 0);
  const missing = (preview?.missing ?? []).map((k) => t.part[k as TewsPart]).join(', ');
  const scoreLabel = `${t.tews} ${atLeast}${preview?.score ?? 0}, ${colour ? `${t.acuity[colour]}${t.target[colour] ? `, ${t.target[colour]}` : ''}` : x.notComplete}${missing ? `. ${x.stillMissing}: ${missing}` : ''}`;

  const redFlagCard = red?.flags?.length ? (
    <View accessible accessibilityRole="alert" accessibilityLabel={t.redFlagBanner}
      style={{ borderRadius: 14, borderWidth: highContrast ? 2 : 1.5, borderColor: palette.danger, backgroundColor: palette.dangerBg, padding: space(3), gap: space(1.5) }}>
      <AppText weight="bold" color={highContrast ? '#000000' : palette.danger}>{t.redFlagBanner}</AppText>
      {red.flags.map((f) => (
        <View key={f.id} style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
          <AppText variant="caption" weight="bold" color={highContrast ? '#000000' : palette.danger}>{'•'}</AppText>
          <AppText variant="caption" color={highContrast ? '#000000' : palette.danger} style={{ flexShrink: 1 }}>{f.cite}</AppText>
        </View>
      ))}
      {acked ? (
        <AppText variant="caption" color={highContrast ? '#000000' : palette.slate}>{t.redFlagAckedBy} {acked.name ?? ''}{acked.at ? ` · ${showTime(acked.at, language)}` : ''}</AppText>
      ) : (
        <>
          <TextInput
            value={readback}
            onChangeText={setReadback}
            multiline
            accessibilityLabel={t.redFlagReadback}
            placeholder={t.redFlagReadback}
            placeholderTextColor={palette.steelGrey}
            style={{ minHeight: 46, padding: 10, borderRadius: 10, borderWidth: 1.5, borderColor: palette.danger, color: palette.nightNavy, textAlignVertical: 'top', backgroundColor: palette.white }} />
          <Pressable accessibilityRole="button" accessibilityLabel={t.redFlagAck} disabled={ackBusy || readback.trim().length < 8} onPress={acknowledgeFlags}
            style={({ pressed }) => [{ minHeight: minTarget, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center', borderColor: palette.danger, backgroundColor: pressed || readback.trim().length < 8 ? 'transparent' : palette.danger, opacity: ackBusy || readback.trim().length < 8 ? 0.55 : 1 }]}>
            <AppText weight="bold" color={readback.trim().length >= 8 && !highContrast ? palette.white : palette.danger}>{t.redFlagAck}</AppText>
          </Pressable>
        </>
      )}
    </View>
  ) : null;

  const tewsCard = (
    <View style={[styles.tews, { backgroundColor: palette.nightNavy, borderWidth: highContrast ? 2 : 0, borderColor: '#FFFFFF' }]}
      accessible accessibilityLiveRegion="polite" accessibilityLabel={scoreLabel}>
      <AppText variant="caption" weight="semibold" color={highContrast ? '#FFFFFF' : palette.softSteel} style={{ letterSpacing: 1, textTransform: 'uppercase' }}>{t.tewsLive}</AppText>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space(2) }}>
        <AppText weight="bold" color={palette.white} style={{ fontSize: 64 * textScale, lineHeight: 68 * textScale }}>{preview?.score ?? 0}</AppText>
        <AppText color={palette.softSteel === '#000000' ? '#FFFFFF' : palette.softSteel}>{t.points}{shown.complete ? '' : ` (${x.atLeast})`}</AppText>
      </View>
      {colour && pill ? (
        <View style={[styles.pill, { backgroundColor: pill[0], borderColor: pill[1] }]}>
          <AppText variant="headline" weight="bold" color={pill[1]} center>
            {t.acuity[colour]}{t.target[colour] ? ` · ${t.target[colour]}` : ''}
          </AppText>
        </View>
      ) : <AppText variant="headline" weight="bold" color={palette.white}>{x.notComplete}</AppText>}
      {missing ? <AppText variant="caption" weight="regular" color={palette.white}>{x.stillMissing}: {missing}</AppText> : null}
      <View style={{ gap: space(1) }}>
        {counted.map((p) => (
          <View key={p.key} style={styles.between}>
            <AppText variant="caption" weight="regular" color={palette.white}>{t.part[p.key]}</AppText>
            <AppText variant="caption" weight="bold" color={palette.white}>+{p.points}</AppText>
          </View>
        ))}
        <View style={styles.between}>
          <AppText variant="caption" weight="regular" color={palette.white}>{t.otherSigns}</AppText>
          <AppText variant="caption" weight="bold" color={palette.white}>{other > 0 ? `+${other}` : '0'}</AppText>
        </View>
      </View>
      <AppText variant="caption" weight="regular" color={palette.white}>
        {saved && !USE_MOCKS ? (saved.acuity ? `${x.priorityServer}: ${t.acuity[saved.acuity]}` : x.priorityPending)
          : saved ? `${t.savedResult}: ${saved.acuity_label ?? (colour ? t.acuity[colour] : '')}` : preview?.source === 'server' ? t.previewServer : t.previewDevice}
      </AppText>
      {preview?.overrides.map((o) => <AppText key={o} variant="caption" color={palette.white}>{o}</AppText>)}
    </View>
  );

  const actions = (
    <>
      <Pressable
        onPress={() => { haptic('tap'); setOverride((o) => !o); }}
        accessibilityRole="switch"
        accessibilityState={{ checked: override }}
        accessibilityLabel={t.override}
        accessibilityHint={t.overrideHint}
        style={[styles.overrideBtn, { borderColor: override ? palette.danger : palette.silverMist, borderWidth: override ? 2 : 1, backgroundColor: override ? palette.dangerBg : palette.white }]}
      >
        <AppText weight="semibold" color={palette.danger} center style={{ fontSize: 15 * textScale }}>{override ? `✓ ${t.overrideOn}` : t.overrideBtn}</AppText>
      </Pressable>
      {override ? (
        <TextInput
          value={overrideReason}
          onChangeText={setOverrideReason}
          multiline
          accessibilityLabel={t.overrideReason}
          placeholder={t.overrideReason}
          placeholderTextColor={palette.steelGrey}
          style={{ minHeight: 48, padding: 10, borderRadius: 10, borderWidth: 1.5, borderColor: palette.danger, color: palette.nightNavy, textAlignVertical: 'top', backgroundColor: palette.white, fontSize: 15 * textScale }} />
      ) : null}
      {override && !USE_MOCKS ? <AppText variant="caption" color={palette.danger}>{signedOff && item?.escalated ? x.raised : signedOff && !canStillRaise(item?.stage ?? '') ? x.tooLate : x.overrideFirstLook}</AppText> : null}
      {!USE_MOCKS && !override && needsFirstLook(item?.stage ?? '') ? (
        <Pressable onPress={() => { haptic('tap'); setLooked((o) => !o); }} accessibilityRole="checkbox" accessibilityState={{ checked: looked }} accessibilityLabel={x.look}
          style={{ minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
          <View style={{ width: 24, height: 24, borderRadius: 4, borderWidth: looked ? 0 : 2, borderColor: palette.slate, backgroundColor: looked ? palette.techBlue : palette.white, alignItems: 'center', justifyContent: 'center' }}>
            {looked ? <AppText weight="bold" color={palette.white}>✓</AppText> : null}
          </View>
          <AppText style={{ flex: 1 }} color={palette.nightNavy}>{x.look}</AppText>
        </Pressable>
      ) : null}
      {notice ? <AppText accessibilityRole="alert" weight="semibold" color={palette.success}>{notice}</AppText> : null}
      <View style={[wide ? { marginTop: 'auto' } : undefined, { gap: space(2) }]}>
        {phase === 'edit' || phase === 'recorded' ? (
          <Button label={t.save} onPress={save} loading={busy && phase === 'edit'} disabled={busy || !item || Object.keys(errors).length > 0 || (override && overrideReason.trim().length < 3) || !!saved} variant={override ? 'danger' : phase === 'recorded' ? 'secondary' : 'primary'} />
        ) : null}
        {!USE_MOCKS && signedOff && override && !item?.escalated ? (
          <Button label={x.raiseNow} onPress={save} loading={busy} disabled={busy || !item || overrideReason.trim().length < 3} variant="danger" />
        ) : null}
        {!USE_MOCKS && FEATURE_READY.triageAssessment && canSign && (phase === 'recorded' || (phase === 'edit' && item?.stage?.toUpperCase() === 'ASSESSING')) ? (
          <Button label={x.sign} accessibilityLabel={x.signFull} onPress={sign} loading={busy && phase === 'recorded'} disabled={busy} />
        ) : null}
        {!USE_MOCKS && canHandover && item?.stage?.toUpperCase() === 'ASSIGNED' && phase !== 'handed' ? (
          <Button label={x.handover} accessibilityLabel={x.handoverFull} onPress={handover} loading={busy} disabled={busy} variant="secondary" />
        ) : null}
      </View>
    </>
  );

  const main = (
    <View style={{ gap: space(4), flex: wide ? 1 : undefined, minWidth: 0 }}>
      {item ? (
        <View>
          <AppText variant="title" accessibilityRole="header">{[item.patient_name, item.ticket].filter(Boolean).join(' · ')}</AppText>
          <AppText variant="secondary" color={palette.slate}>
            {[item.gender, item.age != null ? `${item.age} ${t.years}` : null, item.chief_complaint, item.department ?? item.visit_type].filter(Boolean).join(' · ')}
          </AppText>
        </View>
      ) : null}
      {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
      <View style={styles.grid}>
        {card('temp', t.v.temp, ICON.thermo, '°C')}
        {card('pulse', t.v.hr, ICON.heart, 'bpm')}
        {card('bp', t.v.bp, ICON.pulse, 'mmHg')}
        {card('spo2', t.v.spo2, ICON.drop, '%')}
        {card('rr', t.v.rr, ICON.wind, '/min')}
        {card('weight', t.v.weight, ICON.weight, 'kg')}
        {card('height', t.v.height, ICON.ruler, 'cm')}
      </View>
      <Choices label={x.oxygen} value={oxygen} onChange={(v) => setOxygen(v.length ? [v[v.length - 1] as Oxygen] : [])}
        options={[{ value: 'ROOM_AIR', label: x.roomAir }, { value: 'SUPPLEMENTAL_OXYGEN', label: x.onOxygen }]} />
      <Choices label={t.mobility} value={mobility} onChange={setMobility}
        options={(['walking', 'with_help', 'stretcher'] as Mobility[]).map((m) => ({ value: m, label: t.mob[m] }))} />
      <Choices label={t.avpu} value={avpu} onChange={setAvpu}
        options={(['alert', 'voice', 'pain', 'unresponsive'] as Avpu[]).map((a) => ({ value: a, label: t.av[a] }))} />
      <Choices label={t.trauma} value={trauma === undefined ? [] : [trauma ? 'yes' : 'no']} onChange={(v) => setTrauma(v[0] === undefined ? undefined : v[0] === 'yes')}
        options={[{ value: 'no', label: t.no }, { value: 'yes', label: t.yes }]} />
      <AppText variant="caption" color={palette.slate}>{x.previewOnly} {x.adult}</AppText>
    </View>
  );

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', gap: space(5) }}>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: space(6) }} keyboardShouldPersistTaps="handled">
          {redFlagCard}
          {main}
        </ScrollView>
        <ScrollView style={{ width: 290, maxWidth: '40%', flexGrow: 0 }} contentContainerStyle={{ gap: space(3), flexGrow: 1 }}>
          {tewsCard}
          {actions}
        </ScrollView>
      </View>
    );
  }
  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space(4), padding: space(4), paddingBottom: space(8) }}>
      {redFlagCard}
      {main}
      {tewsCard}
      {actions}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space(3) },
  half: { flexGrow: 1, flexBasis: '40%', minWidth: 132 },
  full: { flexBasis: '100%' },
  vital: { borderRadius: 16, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: space(2) },
  valueRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  value: { minHeight: minTarget, padding: 0, minWidth: 40 },
  tews: { borderRadius: 22, padding: space(5), gap: space(3) },
  pill: { minHeight: 54, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(2) },
  between: { flexDirection: 'row', justifyContent: 'space-between' },
  overrideBtn: { minHeight: minTarget, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space(3) },
});

