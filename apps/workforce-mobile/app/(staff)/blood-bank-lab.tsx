/**
 * Grouping and crossmatch (M15), as the web laboratory form: one person records a result exactly as reported (m15:intake);
 * a different person verifies, rejects (with a note) or later withdraws it (m15:screen_review). Only a verified result counts for a reservation.
 * GET/POST operations/M15/lab-results, POST lab-results/{id}/decision. The server refuses the recorder as checker (second_person_required).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { AppText, Badge, Button, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import {
  CODE, decideLab, getPolicies, GROUP, listLabResults, listUnits, readWristband, recordLab, REF,
  type LabRecord, type LabResult, type Unit,
} from '../../src/bloodBank/api';
import { bbError, useBbT } from '../../src/bloodBank/i18n';
import { usePatientNumberMap } from '../../src/reception/numbers';
import { recordNo } from '../../src/drawn/wire/reception/common';
import { checkedReadBack, productName } from '../../src/drawn/wire/lab/blood';
import { say, words } from '../../src/drawn/wire/lab/common';
import { showDateTime } from '../../src/drawn/wire/util';
import { Chips, confirmBox, Field, NoticeView, useSender } from '../../src/bloodBank/ui';

const HOUR = 3_600_000;
const untilIso = (hours: number): string => new Date(Date.now() + hours * HOUR).toISOString();

export default function BloodBankLab() {
  const t = useBbT();
  const { language } = useA11y();
  const canRecord = useCan(P.bloodIntake);
  const canDecide = useCan(P.bloodScreenReview);
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [unitsProblem, setUnitsProblem] = useState<string | null>(null);
  const [accepted, setAccepted] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setResults(await listLabResults()); setError(null); } catch (e) { setError(bbError(t, e)); }
  }, [t]);
  const loadUnits = useCallback(() => {
    Promise.all([listUnits('AVAILABLE'), listUnits('RESERVED')]).then(([a, r]) => { setUnits([...a, ...r]); setUnitsProblem(null); }, (e) => setUnitsProblem(bbError(t, e)));
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    loadUnits();
    getPolicies().then((p) => setAccepted([...new Set(p.map((x) => x.crossmatchAcceptedResult).filter((x): x is string => !!x))]), () => setAccepted([]));
  }, [load, loadUnits]);
  const { send, busy, notice, setNotice } = useSender(t, load);

  // record form
  const [kind, setKind] = useState<'GROUPING' | 'CROSSMATCH'>('GROUPING');
  const [scan, setScan] = useState('');
  const [groupCode, setGroupCode] = useState('');
  const [unitId, setUnitId] = useState('');
  const [resultCode, setResultCode] = useState('');
  const [sampleRef, setSampleRef] = useState('');
  const [hours, setHours] = useState('72');
  const numbers = usePatientNumberMap((results ?? []).map((r) => r.patientRef));
  const no = (p: string) => recordNo(p, numbers.get(p.toLowerCase()));
  const wrist = readWristband(scan, numbers);
  const patientRef = wrist.kind === 'patient' ? wrist.patientId : '';
  const h = Number(hours);
  const formOk = !!patientRef && REF.test(sampleRef.trim()) && Number.isInteger(h) && h >= 1 && h <= 24 * 30
    && (kind === 'GROUPING' ? GROUP.test(groupCode.trim()) : !!unitId && CODE.test(resultCode.trim()));
  const save = () => {
    if (!formOk) { setNotice({ kind: 'problem', text: t.invalid }); return; }
    const sig = JSON.stringify(['record', kind, patientRef, groupCode.trim(), unitId, resultCode.trim(), sampleRef.trim(), h]);
    const body = (): LabRecord => kind === 'GROUPING'
      ? { kind, patientRef, groupCode: groupCode.trim(), sampleRef: sampleRef.trim(), validUntil: untilIso(h) }
      : { kind, patientRef, unitId, resultCode: resultCode.trim(), sampleRef: sampleRef.trim(), validUntil: untilIso(h) };
    void send(sig, body, recordLab, t.saved, () => { setScan(''); setGroupCode(''); setUnitId(''); setResultCode(''); setSampleRef(''); });
  };

  // decisions
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [reads, setReads] = useState<Record<string, string>>({});
  const verify = async (r: LabResult) => {
    // The second person types what they read themselves; the screen never fills it in.
    const differs = checkedReadBack(r.kind, reads[r.resultId], r.kind === 'GROUPING' ? r.groupCode : r.unitRef);
    if (differs) return setNotice({ kind: 'problem', text: say(differs, language) });
    if (!(await confirmBox(t, t.verify, describe(r)))) return;
    void send(JSON.stringify(['verify', r.resultId, r.version]), () => ({ decision: 'VERIFY' as const }), (b, k) => decideLab(r, b, k), t.verified);
  };
  const reject = (r: LabResult) => {
    const note = (notes[r.resultId] ?? '').trim();
    if (note.length < 3) { setNotice({ kind: 'problem', text: t.rejectNote }); return; }
    void send(JSON.stringify(['reject', r.resultId, r.version, note]), () => ({ decision: 'REJECT' as const, note }), (b, k) => decideLab(r, b, k), t.rejected);
  };
  const revoke = async (r: LabResult) => {
    const reasonCode = (reasons[r.resultId] ?? '').trim(); const note = (notes[r.resultId] ?? '').trim() || null;
    if (!REF.test(reasonCode)) { setNotice({ kind: 'problem', text: t.invalid }); return; }
    if (!(await confirmBox(t, t.revoke, describe(r), true))) return;
    void send(JSON.stringify(['revoke', r.resultId, r.version, reasonCode, note]), () => ({ decision: 'REVOKE' as const, reasonCode, note }), (b, k) => decideLab(r, b, k), t.revoked);
  };
  const describe = (r: LabResult) => `${r.kind === 'GROUPING' ? t.grouping : t.crossmatch} · ${t.patient} ${no(r.patientRef)} · `
    + (r.kind === 'GROUPING' ? (r.groupCode ?? '') : `${t.unit} ${r.unitRef ?? ''} · ${words(r.resultCode)}`);

  return (
    <Screen scroll={false} avoidKeyboard>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{t.labTitle}</AppText>
        <NoticeView notice={notice} />

        {canRecord ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" accessibilityRole="header">{t.record}</AppText>
            <Chips words={{ GROUPING: t.grouping, CROSSMATCH: t.crossmatch }} value={kind} onChange={(v) => setKind(v as 'GROUPING' | 'CROSSMATCH')} />
            <Field label={t.patientRef} value={scan} onChangeText={setScan} autoCapitalize="none" maxLength={512}
              hint={patientRef ? `${t.patientRead}: ${no(patientRef)}` : wrist.kind === 'empty' ? undefined : t.scanRefused} />
            {kind === 'GROUPING'
              ? <Field label={t.groupCode} value={groupCode} onChangeText={setGroupCode} autoCapitalize="characters" maxLength={40} />
              : (
                <>
                  <AppText variant="secondary" weight="medium">{t.unitPick}</AppText>
                  {unitsProblem ? <StateView kind="error" message={unitsProblem} onRetry={loadUnits} retryLabel={t.retry} /> : null}
                  <Chips words={Object.fromEntries(units.map((u) => [u.unitId, `${u.unitRef} · ${productName(u.productCode, language)} · ${u.groupCode}`]))} value={unitId} onChange={setUnitId} />
                  <Field label={t.resultCode} value={resultCode} onChangeText={setResultCode} autoCapitalize="characters" maxLength={80} />
                  {accepted.length ? <AppText variant="caption">{`${t.acceptedCodes}: ${accepted.join(', ')}`}</AppText> : null}
                </>
              )}
            <Field label={t.sampleRef} value={sampleRef} onChangeText={setSampleRef} autoCapitalize="none" maxLength={160} />
            <Field label={t.validHours} value={hours} onChangeText={setHours} keyboardType="number-pad" maxLength={3} />
            <Button label={t.save} onPress={save} loading={busy} disabled={busy || !formOk} />
          </View>
        ) : null}

        <AppText variant="headline" accessibilityRole="header">{t.labWork}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !results ? <StateView kind="loading" message={t.loading} /> : null}
        {results?.length === 0 ? <StateView kind="empty" message={t.noLabWork} /> : null}
        {results?.map((r) => (
          <ListRow key={r.resultId} title={describe(r)}
            leading={<Badge tone={r.status === 'RECORDED' ? 'warning' : r.status === 'VERIFIED' ? 'success' : 'neutral'} label={t.statuses[r.status] ?? r.status} />}
            values={[
              { label: t.sampleRef, value: r.sampleRef },
              { label: t.recordedBy, value: showDateTime(r.recordedAt, language) },
              { label: t.expires, value: showDateTime(r.validUntil, language) },
            ]}
            actions={canDecide && (r.status === 'RECORDED' || r.status === 'VERIFIED') ? (
              <>
                {r.status === 'RECORDED' ? <RowAction label={t.verify} icon="shieldCheck" tone="primary" disabled={busy || !(reads[r.resultId] ?? '').trim()} onPress={() => void verify(r)} /> : null}
                {r.status === 'RECORDED' ? <RowAction label={t.reject} icon="close" tone="danger" disabled={busy} onPress={() => reject(r)} /> : null}
                {r.status === 'VERIFIED' ? <RowAction label={t.revoke} icon="noEntry" tone="danger" disabled={busy} onPress={() => void revoke(r)} /> : null}
              </>
            ) : null}>
            {r.note ? <AppText variant="caption">{`${t.note}: ${r.note}`}</AppText> : null}
            {r.revokeReason ? <AppText variant="caption">{`${t.reason}: ${r.revokeReason}`}</AppText> : null}
            {canDecide && (r.status === 'RECORDED' || r.status === 'VERIFIED') ? (
              <View style={{ gap: space(2) }}>
                {r.status === 'RECORDED' ? (
                  <Field label={say(r.kind === 'GROUPING' ? 'Group you read|Groupe relu' : 'Unit number read back|Numéro relu', language)} value={reads[r.resultId] ?? ''}
                    onChangeText={(v) => setReads((n) => ({ ...n, [r.resultId]: v }))} autoCapitalize="characters" autoComplete="off" maxLength={160} />
                ) : null}
                <Field label={t.note} value={notes[r.resultId] ?? ''} onChangeText={(v) => setNotes((n) => ({ ...n, [r.resultId]: v }))} maxLength={300} />
                {r.status === 'VERIFIED' ? (
                  <Field label={t.reason} value={reasons[r.resultId] ?? ''} onChangeText={(v) => setReasons((n) => ({ ...n, [r.resultId]: v }))} autoCapitalize="characters" maxLength={160} />
                ) : null}
              </View>
            ) : null}
          </ListRow>
        ))}
      </ScrollView>
    </Screen>
  );
}
