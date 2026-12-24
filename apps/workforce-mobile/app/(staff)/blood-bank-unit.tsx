/**
 * One blood unit on the laboratory side (M15), as the web blood bank workbench:
 * AVAILABLE -> RESERVE for a patient (server requires a verified grouping, an approved compatibility rule and, where the rule says so, a verified crossmatch);
 * RESERVED -> RELEASE_RESERVATION or ISSUE to a different staff member on shift (server re-checks the live evidence);
 * ISSUED -> RETURN with a condition code; RETURNED -> RETURN_REVIEW by a different person (back to approved storage, or discard).
 * POST operations/M15/units/{id}/actions with the unit's version and a commandId (Idempotency-Key).
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, Button, CriticalAlert, ListRow, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { actOnUnit, getReceivers, getUnit, readWristband, REF, shortRecord, UUID, type Receiver, type Unit, type UnitAction } from '../../src/bloodBank/api';
import { bbError, useBbT } from '../../src/bloodBank/i18n';
import { usePatientNumberMap } from '../../src/reception/numbers';
import { recordNo } from '../../src/drawn/wire/reception/common';
import { productName, READ_BACK, readBackProblem } from '../../src/drawn/wire/lab/blood';
import { say, staffNames } from '../../src/drawn/wire/lab/common';
import { showDateTime, showTime } from '../../src/drawn/wire/util';
import { Chips, confirmBox, Field, NoticeView, useSender } from '../../src/bloodBank/ui';

export default function BloodBankUnit() {
  const t = useBbT();
  const { language } = useA11y();
  const { id } = useLocalSearchParams<{ id?: string }>();
  const canReserve = useCan(P.bloodReserve);
  const canIssue = useCan(P.bloodIssue);
  const canReturn = useCan(P.bloodReturn);
  const canReturnReview = useCan(P.bloodReturnReview);
  const [unit, setUnit] = useState<Unit | null>(null);
  const [receivers, setReceivers] = useState<Receiver[] | null>(null);
  const [receiversProblem, setReceiversProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [nameOf, setNameOf] = useState<(id: unknown) => string>(() => () => '');
  /** The name of the person who collects the blood; the short reference only when the staff list cannot be read. */
  const person = (staffId: string) => nameOf(staffId) || shortRecord(staffId);

  const load = useCallback(async () => {
    if (!id) return;
    try { setUnit(await getUnit(id)); setError(null); } catch (e) { setError(bbError(t, e)); }
  }, [id, t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  useEffect(() => {
    if (unit?.state === 'RESERVED' && canIssue && receivers === null && !receiversProblem) Promise.all([getReceivers(), staffNames()]).then(([xs, names]) => { setNameOf(() => names); setReceivers(xs); }, (e) => setReceiversProblem(bbError(t, e)));
  }, [unit?.state, canIssue, receivers, receiversProblem, t]);
  const { send, busy, notice, setNotice } = useSender(t, load);

  const [scan, setScan] = useState('');
  const [requestRef, setRequestRef] = useState('');
  const [readBack, setReadBack] = useState('');
  const [receiverId, setReceiverId] = useState('');
  const [transportRef, setTransportRef] = useState('');
  const [condition, setCondition] = useState('');
  const [disposition, setDisposition] = useState<'AVAILABLE' | 'DISCARD' | ''>('');
  const [storage, setStorage] = useState('');
  const [reason, setReason] = useState('');

  const numbers = usePatientNumberMap([unit?.reservation?.patientRef]);
  const no = (p: string) => recordNo(p, numbers.get(p.toLowerCase()));

  if (!id) return <Screen><StateView kind="error" message={t.codes.not_found} /></Screen>;
  if (error) return <Screen><StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /></Screen>;
  if (!unit) return <Screen><StateView kind="loading" message={t.loading} /></Screen>;

  const u = unit;
  const go = (body: UnitAction, ok: string, after?: () => void) =>
    send(JSON.stringify([u.unitId, u.version, body]), () => body, (b, k) => actOnUnit(u, b, k), ok, () => after?.());
  const bad = () => setNotice({ kind: 'problem', text: t.invalid });

  const wrist = readWristband(scan, numbers);
  const patientRef = wrist.kind === 'patient' ? wrist.patientId : '';
  const reserve = async () => {
    const r = requestRef.trim();
    if (!patientRef || !REF.test(r)) return bad();
    if (!(await confirmBox(t, t.reserve, `${t.unit} ${u.unitRef} · ${u.groupCode} → ${t.patient} ${no(patientRef)}`))) return;
    void go({ action: 'RESERVE', patientRef, requestRef: r }, t.reserved, () => { setScan(''); setRequestRef(''); });
  };
  const release = async () => {
    if (!(await confirmBox(t, t.release, `${t.unit} ${u.unitRef}`))) return;
    void go({ action: 'RELEASE_RESERVATION' }, t.releasedOk);
  };
  const issue = async () => {
    const tr = transportRef.trim();
    // The number is read from the bag and typed by the person who issues; the screen never fills it in.
    const wrongBag = readBackProblem(readBack, u.unitRef);
    if (wrongBag) return setNotice({ kind: 'problem', text: say(wrongBag, language) });
    if (!receiverId || !REF.test(tr)) return bad();
    if (!(await confirmBox(t, t.issue, `${t.unit} ${u.unitRef} → ${person(receiverId)}`))) return;
    void go({ action: 'ISSUE', receiverId, transportRef: tr }, t.issuedOk, () => { setTransportRef(''); setReadBack(''); });
  };
  const ret = async () => {
    const c = condition.trim();
    if (!/^[A-Za-z0-9_.:/-]{1,80}$/.test(c)) return bad();
    if (!(await confirmBox(t, t.ret, `${t.unit} ${u.unitRef} · ${c}`))) return;
    void go({ action: 'RETURN', conditionCode: c }, t.returnedOk, () => setCondition(''));
  };
  const review = async () => {
    const rc = reason.trim(); const s = storage.trim();
    if (!REF.test(rc) || !disposition || (disposition === 'AVAILABLE' && !REF.test(s))) return bad();
    if (!(await confirmBox(t, t.review, `${t.unit} ${u.unitRef} · ${disposition === 'AVAILABLE' ? t.backToStock : t.discard}`, disposition === 'DISCARD'))) return;
    const body: UnitAction = disposition === 'AVAILABLE'
      ? { action: 'RETURN_REVIEW', disposition, storageCode: s, reasonCode: rc }
      : { action: 'RETURN_REVIEW', disposition, reasonCode: rc };
    void go(body, t.reviewedOk, () => { setReason(''); setStorage(''); setDisposition(''); });
  };

  const res = u.reservation;
  return (
    <Screen scroll={false} avoidKeyboard>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }} keyboardShouldPersistTaps="handled">
        <AppText variant="title" accessibilityRole="header">{`${t.unit} ${u.unitRef} · ${productName(u.productCode, language)} · ${u.groupCode}`}</AppText>
        <ListRow title={res ? `${t.reservedFor}: ${t.patient} ${no(res.patientRef)}` : (t.states[u.state] ?? u.state)}
          subtitle={res ? `${t.requestRef}: ${UUID.test(res.requestRef) ? shortRecord(res.requestRef) : res.requestRef}` : null}
          values={[
            { label: t.state, value: t.states[u.state] ?? u.state },
            { label: t.expires, value: showDateTime(u.expiresAt, language), tone: u.expired ? 'danger' : 'normal' },
            ...(u.state === 'ISSUED' && res ? [{ label: t.checks, value: `${res.bedsideChecksPassed}/2` }] : []),
          ]} />
        {u.expired ? <CriticalAlert headline={t.expired} /> : null}
        <NoticeView notice={notice} />

        {u.state === 'AVAILABLE' && canReserve && !u.expired ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" accessibilityRole="header">{t.reserveTitle}</AppText>
            <AppText variant="caption">{t.serverChecks}</AppText>
            <Field label={t.patientRef} value={scan} onChangeText={setScan} autoCapitalize="none" maxLength={512}
              hint={patientRef ? `${t.patientRead}: ${no(patientRef)}` : wrist.kind === 'empty' ? undefined : t.scanRefused} />
            <Field label={t.requestRef} value={requestRef} onChangeText={setRequestRef} autoCapitalize="none" maxLength={160} />
            <Button label={t.reserve} onPress={() => void reserve()} loading={busy} disabled={busy || !patientRef || !requestRef.trim()} />
          </View>
        ) : null}

        {u.state === 'RESERVED' && canIssue ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" accessibilityRole="header">{t.issueTitle}</AppText>
            <AppText variant="caption">{t.serverChecks}</AppText>
            <Field label={say(READ_BACK, language)} value={readBack} onChangeText={setReadBack} autoCapitalize="characters" autoComplete="off" maxLength={160} />
            <AppText variant="secondary" weight="medium">{t.receiver}</AppText>
            {receiversProblem ? <StateView kind="error" message={receiversProblem} onRetry={() => setReceiversProblem(null)} retryLabel={t.retry} /> : receivers === null ? <StateView kind="loading" message={t.loading} />
              : receivers.length === 0 ? <StateView kind="empty" message={t.noReceivers} />
              : <Chips words={Object.fromEntries(receivers.map((r) => [r.receiverId, `${person(r.receiverId)} · ${t.onShiftUntil} ${showTime(r.shiftUntil, language)}`]))}
                  value={receiverId} onChange={setReceiverId} />}
            <Field label={t.transportRef} value={transportRef} onChangeText={setTransportRef} autoCapitalize="none" maxLength={160} />
            <Button label={t.issue} onPress={() => void issue()} loading={busy} disabled={busy || !readBack.trim() || !receiverId || !transportRef.trim()} />
          </View>
        ) : null}
        {u.state === 'RESERVED' && canReserve ? (
          <Button label={t.release} variant="secondary" onPress={() => void release()} disabled={busy} />
        ) : null}

        {u.state === 'ISSUED' && canReturn ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" accessibilityRole="header">{t.ret}</AppText>
            <Field label={t.condition} value={condition} onChangeText={setCondition} autoCapitalize="characters" maxLength={80} />
            <Button label={t.ret} variant="secondary" onPress={() => void ret()} loading={busy} disabled={busy || !condition.trim()} />
          </View>
        ) : null}

        {u.state === 'RETURNED' && canReturnReview ? (
          <View style={{ gap: space(2) }}>
            <AppText variant="headline" accessibilityRole="header">{t.reviewTitle}</AppText>
            <Chips words={{ AVAILABLE: t.backToStock, DISCARD: t.discard }} value={disposition} onChange={(v) => setDisposition(v as 'AVAILABLE' | 'DISCARD')} />
            {disposition === 'AVAILABLE' ? <Field label={t.storage} value={storage} onChangeText={setStorage} autoCapitalize="characters" maxLength={160} /> : null}
            <Field label={t.reason} value={reason} onChangeText={setReason} autoCapitalize="characters" maxLength={160} />
            <Button label={t.review} variant={disposition === 'DISCARD' ? 'danger' : 'primary'} onPress={() => void review()} loading={busy} disabled={busy || !disposition || !reason.trim()} />
          </View>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
