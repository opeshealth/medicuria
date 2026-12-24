/** Registers a patient who arrives without an appointment. The search needs the exact registered name and shows references, not names. */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { AppText, Button, Card, Watermark } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space, type, colors } from '../../src/theme';
import { ApiError } from '../../src/api/client';
import { identify, placed, type Placed } from '../../src/drawn/wire/reception/queue';
import { keyAfter } from '../../src/drawn/wire/util';
import { useSession } from '../../src/shell';
import { useT } from '../../src/i18n/g5';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { FEATURE_READY } from '../../src/medicuria/features';
import { P, useCan } from '../../src/medicuria/permissions';
import { RED_FLAGS } from '../../src/g5/api';
import {
  emergencyIntake, getArrivals, knownEmergency, recordDangerSigns, refusal, registerArrival, searchPatient,
  type ArrivalPoint, type PatientMatch,
} from '../../src/g5/triageFlow';
import { Choices, Field, num } from '../../src/g5/ui';
import { Icon, ICON } from '../../src/g5/icons';
import { usePatientNumbers } from '../../src/reception/numbers';

const TX = {
  en: {
    findTitle: 'Find the patient record', legalName: 'Legal name (exactly as registered)', dob: 'Date of birth (YYYY-MM-DD, optional)',
    findHint: 'The search matches the exact registered name and birth date. It shows record references only, not names.',
    record: 'Patient record', identity: { VERIFIED: 'identity verified', PROVISIONAL: 'provisional identity' } as Record<string, string>,
    newPerson: 'Not found: register the person as declared', declaredName: 'Name as given', phone: 'Phone (optional)',
    point: 'Consultation point', needPoint: 'Choose a consultation point.', needName: 'Choose a patient record or type the name as given.',
    register: 'Register arrival', registerEmergency: 'Register emergency', number: 'Queue number', queued: 'Added to the consultation queue.',
    notQueued: 'Registered. Not yet in the consultation queue', identifyLater: 'Link the patient record from the arrivals list on the triage screen.',
    emergencyPath: 'Danger signs ticked: this registers an emergency arrival straight to triage (provisional identity).',
    emergencyKnown: 'Danger signs ticked: this opens an emergency in the patient’s own record, straight to triage.', emergencyKnownDone: 'Emergency opened in the patient’s own record. Start triage now.',
    signsLost: 'The danger signs you ticked could not be saved. Say them at triage and write them there.',
    estAge: 'Estimated age in years (optional)', emergencyTitle: 'Emergency arrival registered', emergencyDone: 'Provisional record created. Start triage now.',
    identifyTitle: 'Link arrival to the patient record', link: 'Link this record', linked: 'Arrival linked to the patient record.',
    noRegister: 'You may not register arrivals.', loadPoints: 'Could not load consultation points',
  },
  fr: {
    findTitle: 'Trouver le dossier du patient', legalName: 'Nom légal (exactement comme enregistré)', dob: 'Date de naissance (AAAA-MM-JJ, facultatif)',
    findHint: 'La recherche correspond au nom et à la date de naissance exacts. Elle n’affiche que des références de dossier, pas de noms.',
    record: 'Dossier patient', identity: { VERIFIED: 'identité vérifiée', PROVISIONAL: 'identité provisoire' } as Record<string, string>,
    newPerson: 'Introuvable : enregistrer la personne telle que déclarée', declaredName: 'Nom déclaré', phone: 'Téléphone (facultatif)',
    point: 'Point de consultation', needPoint: 'Choisissez un point de consultation.', needName: 'Choisissez un dossier ou saisissez le nom déclaré.',
    register: 'Enregistrer l’arrivée', registerEmergency: 'Enregistrer l’urgence', number: 'Numéro de file', queued: 'Ajouté à la file de consultation.',
    notQueued: 'Enregistré. Pas encore dans la file de consultation', identifyLater: 'Liez le dossier depuis la liste des arrivées de l’écran de triage.',
    emergencyPath: 'Signes de danger cochés : enregistre une arrivée d’urgence directement au triage (identité provisoire).',
    emergencyKnown: 'Signes de danger cochés : ouvre une urgence dans le dossier du patient, directement au triage.', emergencyKnownDone: 'Urgence ouverte dans le dossier du patient. Commencez le triage.',
    signsLost: 'Les signes de danger cochés n’ont pas pu être enregistrés. Dites-les au triage et notez-les là-bas.',
    estAge: 'Âge estimé en années (facultatif)', emergencyTitle: 'Arrivée d’urgence enregistrée', emergencyDone: 'Dossier provisoire créé. Commencez le triage.',
    identifyTitle: 'Lier l’arrivée au dossier du patient', link: 'Lier ce dossier', linked: 'Arrivée liée au dossier du patient.',
    noRegister: 'Vous ne pouvez pas enregistrer d’arrivées.', loadPoints: 'Impossible de charger les points de consultation',
  },
} as const;

type Done =
  | { kind: 'ticket'; number: number; queued: boolean; next: Placed | null }
  | { kind: 'emergency'; workId: string; known: boolean; signsKept: boolean }
  | { kind: 'linked'; number: number; queued: boolean; next: Placed | null };

export default function WalkIn() {
  const t = useT();
  const { palette, speak, readAloud, haptic, highContrast, textScale, language } = useA11y();
  const x = TX[language] ?? TX.en;
  const session = useSession();
  const wide = useWindowDimensions().width >= 768;
  const params = useLocalSearchParams<{ arrivalId?: string; revision?: string; number?: string }>();
  const identifyId = typeof params.arrivalId === 'string' && params.arrivalId ? params.arrivalId : null;
  const canEmergency = useCan(P.emergencyIntake) && FEATURE_READY.emergencyIntake;

  const [legalName, setLegalName] = useState('');
  const [dob, setDob] = useState('');
  const [hits, setHits] = useState<PatientMatch[] | null>(null);
  const [patient, setPatient] = useState<PatientMatch | null>(null);
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [phone, setPhone] = useState('');
  const [points, setPoints] = useState<ArrivalPoint[]>([]);
  const [canRegister, setCanRegister] = useState(true);
  const [point, setPoint] = useState<string[]>([]);
  const [flags, setFlags] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);
  // One commandId per entry: a retry after a network error replays instead of registering twice; other contents get their own.
  const attempt = useRef<{ sig: string; key: string; unknown: boolean } | null>(null);
  const keyFor = (...what: unknown[]) => {
    const sig = JSON.stringify(what);
    if (attempt.current?.sig !== sig) attempt.current = { sig, key: idempotencyKey(), unknown: false };
    return attempt.current.key;
  };

  useEffect(() => {
    if (identifyId) return;
    getArrivals()
      .then((d) => { setPoints(d.points); setCanRegister(d.canRegister); if (d.points.length === 1) setPoint([d.points[0].pointId]); })
      .catch((e) => setError(`${x.loadPoints}: ${refusal(e, language)}`));
  }, [identifyId, x.loadPoints, language]);

  const no = usePatientNumbers((hits ?? []).map((p) => p.patientId));
  const announce = (msg: string) => { AccessibilityInfo.announceForAccessibility(msg); if (readAloud) speak(msg); };

  async function find() {
    if (legalName.trim().length < 2) return;
    setError(null);
    try {
      const r = await searchPatient(legalName, dob);
      setHits(r); setPatient(r.length === 1 ? r[0] : null);
      AccessibilityInfo.announceForAccessibility(r.length ? `${r.length}` : t.noMatch);
    } catch (e) {
      setError(refusal(e, language));
    }
  }

  const fail = (e: unknown) => {
    const { keep, unknown } = keyAfter(e instanceof ApiError ? e.status : null, !!attempt.current?.unknown);
    attempt.current = keep && attempt.current ? { ...attempt.current, unknown } : null;
    const msg = refusal(e, language);
    setError(msg); AccessibilityInfo.announceForAccessibility(msg);
  };

  async function submit() {
    setError(null);
    if (identifyId) {
      if (!patient) { setError(x.needName); return; }
      setBusy(true);
      try {
        // After a lost answer the arrival is read again: already linked to this same patient counts as done.
        const r = await identify(identifyId, Number(params.revision ?? 1), { patientId: patient.patientId }, keyFor('link', identifyId, params.revision, patient.patientId));
        setDone({ kind: 'linked', number: r.queueNumber, queued: false, next: r });
        haptic('next'); announce(x.linked);
      } catch (e) { fail(e); } finally { setBusy(false); }
      return;
    }
    if (flags.length && canEmergency) {
      setBusy(true);
      try {
        const a = num(age);
        const entry = { legalName: name || undefined, estimatedAgeYears: a, language };
        // A patient chosen above keeps their own record: a new one would not show their allergies.
        const r = patient ? await knownEmergency(patient.patientId, keyFor('emergency', patient.patientId)) : await emergencyIntake(entry, keyFor('emergency', entry));
        const signsKept = await recordDangerSigns(r, flags.map((f) => t.flags[f] ?? f), language, new Map());
        setDone({ kind: 'emergency', workId: `${r.patientId}|${r.caseId}`, known: !!patient, signsKept });
        haptic('called'); announce(x.emergencyTitle);
      } catch (e) { fail(e); } finally { setBusy(false); }
      return;
    }
    if (!point[0]) { setError(x.needPoint); AccessibilityInfo.announceForAccessibility(x.needPoint); return; }
    if (!patient && !name.trim()) { setError(x.needName); AccessibilityInfo.announceForAccessibility(x.needName); return; }
    setBusy(true);
    try {
      const entry = { pointId: point[0], patientId: patient?.patientId, name: patient ? undefined : name, phone, language };
      const r = await registerArrival(entry, keyFor('arrival', entry));
      setDone({ kind: 'ticket', number: r.queueNumber, queued: !!r.entryId, next: r.queueState || r.admissionError ? placed(r) : null });
      haptic('called'); announce(`${t.ticketIssued}: ${r.queueNumber}`);
    } catch (e) { fail(e); } finally { setBusy(false); }
  }

  function reset() {
    attempt.current = null;
    setDone(null); setPatient(null); setHits(null); setLegalName(''); setDob(''); setName(''); setAge(''); setPhone('');
    setFlags([]); setError(null);
    if (identifyId) router.replace('/(staff)/triage');
  }

  const bg = highContrast ? palette.white : palette.glacier;
  const line = highContrast ? colors.ink : palette.silverMist;
  const title = done ? (done.kind === 'emergency' ? x.emergencyTitle : done.kind === 'linked' ? x.linked : t.ticketIssued)
    : identifyId ? `${x.identifyTitle}${params.number ? ` · ${params.number}` : ''}` : t.newWalkIn;

  const header = (
    <View style={[styles.band, { backgroundColor: palette.clinicalNavy }]}>
      <AppText variant="secondary" weight="semibold" color={highContrast ? colors.white : palette.softSteel}>{session.name ? `${t.station} · ${session.name}` : t.station}</AppText>
      <AppText accessibilityRole="header" weight="bold" color={palette.glacier} style={{ fontSize: type.title * textScale, lineHeight: 34 * textScale }}>{title}</AppText>
    </View>
  );

  if (done) {
    return (
      <View style={{ flex: 1, backgroundColor: bg }}>
        <Watermark size={280} />
        <ScrollView contentContainerStyle={{ paddingBottom: space(8) }}>
          {header}
          <View style={{ padding: 20, gap: space(4) }}>
            <Card>
              {done.kind === 'emergency' ? (
                <>
                  <AppText weight="bold" color={palette.danger}>{done.known ? x.emergencyKnownDone : x.emergencyDone}</AppText>
                  {done.signsKept ? null : <AppText accessibilityRole="alert" color={palette.danger}>{x.signsLost}</AppText>}
                </>
              ) : (
                <>
                  <AppText variant="caption" color={palette.slate}>{x.number}</AppText>
                  <AppText accessibilityLabel={`${x.number} ${done.number}`} style={{ fontSize: type.display * 1.5 * textScale, lineHeight: type.display * 1.8 * textScale, color: palette.techBlue, marginVertical: space(3) }} weight="bold">
                    {done.number}
                  </AppText>
                  <AppText>{done.queued ? x.queued : done.next ? done.next[language === 'fr' ? 'fr' : 'en'] : `${x.notQueued}.`}</AppText>
                  {!done.queued && done.kind === 'ticket' ? <AppText variant="caption" color={palette.slate}>{x.identifyLater}</AppText> : null}
                </>
              )}
            </Card>
            <View style={styles.row}>
              {done.kind === 'emergency'
                ? <Button label={t.takeVitals} variant="danger" onPress={() => router.replace({ pathname: '/(staff)/vitals/[id]', params: { id: done.workId } })} />
                : null}
              <Button label={t.another} variant="secondary" onPress={reset} />
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  const flagRow = (f: string) => {
    const on = flags.includes(f);
    const label = t.flags[f] ?? f;
    return (
      <Pressable key={f} onPress={() => { haptic('tap'); setFlags(on ? flags.filter((y) => y !== f) : [...flags, f]); }}
        accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label}
        style={[styles.flag, { borderTopColor: line }]}>
        <AppText weight={on ? 'semibold' : 'regular'} color={on ? palette.danger : palette.nightNavy} style={{ flex: 1 }}>{label}</AppText>
        <View style={[styles.box, { borderColor: on ? palette.danger : highContrast ? colors.ink : palette.steelGrey, backgroundColor: on ? palette.danger : palette.white }]}>
          {on ? <Icon d={ICON.check} size={16} color={palette.white} strokeWidth={3} /> : null}
        </View>
      </Pressable>
    );
  };
  const emergency = !identifyId && flags.length > 0 && canEmergency;

  return (
    <View style={{ flex: 1, backgroundColor: bg }}>
      <Watermark size={wide ? 560 : 280} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: space(8) }}>
        {header}
        <View style={[{ padding: 20, paddingTop: 16 }, wide ? styles.split : null]}>
          <View style={[wide ? styles.col : null, { gap: space(3) }]}>
            <AppText variant="headline" accessibilityRole="header">{x.findTitle}</AppText>
            <AppText variant="caption" color={palette.slate}>{x.findHint}</AppText>
            <Field label={x.legalName} value={legalName} onChange={setLegalName} onSubmit={find} />
            <Field label={x.dob} value={dob} onChange={setDob} />
            <Button label={t.search} variant="secondary" onPress={find} disabled={legalName.trim().length < 2} />
            {hits && !hits.length ? <AppText>{t.noMatch}</AppText> : null}
            {hits?.length ? (
              <View accessibilityRole="radiogroup" style={{ gap: space(2) }}>
                {hits.map((p) => {
                  const on = patient?.patientId === p.patientId;
                  const label = `${x.record} ${no(p.patientId)} · ${x.identity[p.identityStatus] ?? p.identityStatus}`;
                  return (
                    <Pressable key={p.patientId} onPress={() => setPatient(on ? null : p)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                      accessibilityLabel={`${label}${on ? `, ${t.selected}` : ''}`}
                      style={[styles.hit, { borderColor: on ? palette.techBlue : line, borderWidth: on ? 2 : 1, backgroundColor: palette.white }]}>
                      <AppText weight="semibold" style={{ flex: 1 }}>{label}</AppText>
                      {on ? <Icon d={ICON.check} size={22} color={palette.nightNavy} strokeWidth={2.2} /> : null}
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
            {!patient && !identifyId ? (
              <Card>
                <AppText variant="headline" accessibilityRole="header" style={{ marginBottom: space(2) }}>{x.newPerson}</AppText>
                <Field label={x.declaredName} value={name} onChange={setName} />
                {emergency ? <Field label={x.estAge} value={age} onChange={setAge} numeric /> : <Field label={x.phone} value={phone} onChange={setPhone} />}
              </Card>
            ) : null}
          </View>
          <View style={[wide ? styles.col : null, { gap: space(3) }]}>
            {!identifyId && !emergency ? (
              <Choices label={x.point} value={point} onChange={(v) => setPoint(v.length ? [v[v.length - 1]] : [])}
                options={points.map((p) => ({ value: p.pointId, label: language === 'fr' ? p.nameFr : p.nameEn }))} />
            ) : null}
            {!identifyId && canEmergency ? (
              <View style={[styles.signs, { borderColor: line, backgroundColor: palette.white }]}>
                <AppText variant="caption" weight="bold" color={palette.danger} accessibilityRole="header"
                  style={{ paddingHorizontal: 14, paddingTop: 12, paddingBottom: 4, letterSpacing: 0.8, textTransform: 'uppercase' }}>{t.signs}</AppText>
                {RED_FLAGS.map(flagRow)}
              </View>
            ) : null}
            {emergency ? <AppText accessibilityRole="alert" weight="bold" color={palette.danger}>{patient ? x.emergencyKnown : x.emergencyPath}</AppText> : null}
            {!identifyId && !canRegister ? <AppText color={palette.danger}>{x.noRegister}</AppText> : null}
            {error ? <AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText> : null}
            <Button label={identifyId ? x.link : emergency ? x.registerEmergency : x.register} onPress={submit} loading={busy}
              disabled={busy || (!identifyId && !emergency && !canRegister) || (!!identifyId && !patient)} variant={emergency ? 'danger' : 'primary'} />
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space(2) },
  split: { flexDirection: 'row', gap: space(5) },
  col: { flex: 1 },
  band: { paddingHorizontal: 20, paddingTop: 24, paddingBottom: 18, gap: 4 },
  hit: { minHeight: minTarget, borderRadius: 16, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: space(2) },
  signs: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  flag: { minHeight: minTarget, flexDirection: 'row', alignItems: 'center', gap: space(3), paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 1 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
