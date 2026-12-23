/**
 * M06 on the phone: recorded vital signs for the visit, with correct (new value + reason, verified by a second person) and entered in error
 * (with reason). Actions are hidden without the grant; the service still decides states, values and who may verify.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, CriticalAlert, ListRow, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { P, useCan } from '../medicuria/permissions';
import { Field } from '../g8/ui';
import { errorText } from '../consult/text';
import { num } from '../g5/ui';
import { correctReading, markInError, readings, verifyCorrection, type Reading } from './api';
import { showDateTime } from '../drawn/wire/util';

const TEXT = {
  en: {
    title: 'Recorded vital signs', loading: 'Loading readings…', none: 'No vital signs recorded for this visit.', retry: 'Retry',
    correct: 'Correct', error: 'Entered in error', verify: 'Verify correction', value: 'Corrected value', reason: 'Reason', cancel: 'Cancel',
    saveCorrection: 'Save correction', confirmError: 'Mark this reading as entered in error? It stays in the record, struck out.',
    saved: 'Saved. A second person must verify a correction.', verified: 'Correction verified.', corrected: 'correction',
    codes: { BODY_TEMPERATURE: 'Temperature', HEART_RATE: 'Pulse', BP_SYSTOLIC: 'Systolic BP', BP_DIASTOLIC: 'Diastolic BP', RESPIRATORY_RATE: 'Breathing rate', BODY_WEIGHT: 'Weight', BODY_HEIGHT: 'Height', SPO2_ROOM_AIR: 'Oxygen (room air)', SPO2_ON_OXYGEN: 'Oxygen (on oxygen)' } as Record<string, string>,
    status: { CAPTURED: 'Recorded', PENDING: 'Awaiting verification', VERIFIED: 'Verified', REJECTED: 'Rejected', INVALIDATED: 'Entered in error', CORRECTED: 'Replaced by a correction' } as Record<string, string>,
  },
  fr: {
    title: 'Constantes enregistrées', loading: 'Chargement des mesures…', none: 'Aucune constante enregistrée pour cette visite.', retry: 'Réessayer',
    correct: 'Corriger', error: 'Saisie erronée', verify: 'Vérifier la correction', value: 'Valeur corrigée', reason: 'Motif', cancel: 'Annuler',
    saveCorrection: 'Enregistrer la correction', confirmError: 'Marquer cette mesure comme saisie erronée ? Elle reste au dossier, barrée.',
    saved: 'Enregistré. Une deuxième personne doit vérifier la correction.', verified: 'Correction vérifiée.', corrected: 'correction',
    codes: { BODY_TEMPERATURE: 'Température', HEART_RATE: 'Pouls', BP_SYSTOLIC: 'PA systolique', BP_DIASTOLIC: 'PA diastolique', RESPIRATORY_RATE: 'Fréquence respiratoire', BODY_WEIGHT: 'Poids', BODY_HEIGHT: 'Taille', SPO2_ROOM_AIR: 'Oxygène (air ambiant)', SPO2_ON_OXYGEN: 'Oxygène (sous oxygène)' } as Record<string, string>,
    status: { CAPTURED: 'Enregistrée', PENDING: 'En attente de vérification', VERIFIED: 'Vérifiée', REJECTED: 'Rejetée', INVALIDATED: 'Saisie erronée', CORRECTED: 'Remplacée par une correction' } as Record<string, string>,
  },
} as const;

type Mode = { kind: 'none' } | { kind: 'correct' | 'error'; r: Reading };

export function VitalsCorrectionPanel({ patientId, encounterId }: { patientId: string; encounterId: string }) {
  const { language, palette } = useA11y();
  const t = TEXT[language];
  const canRead = useCan(P.observationRead);
  const canWrite = useCan(P.observationWrite);
  const canVerify = useCan(P.observationVerify);
  const canInvalidate = useCan(P.observationInvalidate);
  const [rows, setRows] = useState<Reading[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>({ kind: 'none' });
  const [value, setValue] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const load = useCallback(() => {
    setErr(null);
    readings(patientId, encounterId).then(setRows, (e) => setErr(errorText(e, language)));
  }, [patientId, encounterId, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) load(); }, [load, canRead]);

  const start = (m: Mode) => { setMode(m); setValue(''); setReason(''); setMsg(null); };
  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: ok }); setMode({ kind: 'none' }); load(); }
    catch (e) { setMsg({ ok: false, text: errorText(e, language) }); }
    finally { setBusy(false); }
  };

  if (!canRead) return null;
  const label = (r: Reading) => t.codes[r.code] ?? r.code;
  // The service corrects a verified or rejected reading; one only recorded can be marked entered in error.
  const correctable = (r: Reading) => r.status === 'VERIFIED' || r.status === 'REJECTED';
  const figure = num(value);
  const fixable = (r: Reading) => r.status === 'CAPTURED' || r.status === 'VERIFIED' || r.status === 'REJECTED';

  return (
    <Card style={{ gap: space(3) }}>
      <AppText variant="headline" accessibilityRole="header">{t.title}</AppText>
      {err ? <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} /> : !rows ? <StateView kind="loading" message={t.loading} /> :
        rows.length === 0 ? <StateView kind="empty" message={t.none} /> : rows.map((r) => (
          <ListRow key={r.id} title={`${label(r)}: ${r.value} ${r.unit}`}
            subtitle={[showDateTime(r.measuredAt, language), r.replaces ? t.corrected : null].filter(Boolean).join(' · ')}
            values={[{ label: '', value: t.status[r.status] ?? r.status, tone: r.status === 'INVALIDATED' ? 'danger' : r.status === 'PENDING' ? 'warning' : 'normal' }]}
            actions={<View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
              {canWrite && correctable(r) && r.sourceType !== 'DEVICE' ? <RowAction label={t.correct} icon="edit" onPress={() => start({ kind: 'correct', r })} accessibilityLabel={`${t.correct}, ${label(r)}`} /> : null}
              {canInvalidate && fixable(r) ? <RowAction label={t.error} icon="noEntry" tone="danger" onPress={() => start({ kind: 'error', r })} accessibilityLabel={`${t.error}, ${label(r)}`} /> : null}
              {canVerify && r.status === 'PENDING' && r.replaces ? <RowAction label={t.verify} icon="shieldCheck" disabled={busy} onPress={() => act(() => verifyCorrection(patientId, encounterId, r.id), t.verified)} accessibilityLabel={`${t.verify}, ${label(r)}`} /> : null}
            </View>} />
        ))}

      {mode.kind === 'correct' ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="semibold">{label(mode.r)}: {mode.r.value} {mode.r.unit}</AppText>
          <Field label={`${t.value} (${mode.r.unit})`} value={value} onChangeText={setValue} keyboardType="decimal-pad" maxLength={32} />
          <Field label={t.reason} value={reason} onChangeText={setReason} maxLength={512} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <RowAction label={t.saveCorrection} icon="tick" tone="primary" disabled={busy || figure === undefined || !reason.trim()}
              onPress={() => act(() => correctReading(patientId, encounterId, mode.r, String(figure), reason.trim(), mode.r.measuredAt), t.saved)} />
            <RowAction label={t.cancel} icon="close" onPress={() => setMode({ kind: 'none' })} />
          </View>
        </View>
      ) : null}
      {mode.kind === 'error' ? (
        <View style={{ gap: space(2) }}>
          <Field label={t.reason} value={reason} onChangeText={setReason} maxLength={512} />
          <CriticalAlert headline={t.confirmError} detail={`${label(mode.r)}: ${mode.r.value} ${mode.r.unit}`} actionLabel={t.error} actionIcon="noEntry"
            actionDisabled={busy || !reason.trim()} onAction={() => act(() => markInError(patientId, encounterId, mode.r.id, reason.trim()), t.status.INVALIDATED)} />
          <View style={{ flexDirection: 'row' }}><RowAction label={t.cancel} icon="close" onPress={() => setMode({ kind: 'none' })} /></View>
        </View>
      ) : null}
      {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold" color={msg.ok ? undefined : palette.danger}>{msg.text}</AppText> : null}
    </Card>
  );
}
