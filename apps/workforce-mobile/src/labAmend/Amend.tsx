/**
 * Amendment of a verified lab result and of a released report (M11-S09), with a reason. The amended value is a new result that a
 * second person verifies; the report amendment is a new report version. Permission lab:amend; every rule is the service's.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Button } from '../components';
import { space } from '../theme';
import { Field } from '../triage/ui';
import { useA11y } from '../a11y/A11yProvider';
import { P, useCan } from '../medicuria/permissions';
import { labError, useLabT } from '../lab/i18n';
import { useCommand } from '../lab/useCommand';
import { digits } from '../drawn/wire/lab/common';
import { REASON, amendReport, amendResult, asCode, orderReports, type AmendableResult, type LabReport } from './api';

const en = {
  amend: 'Amend result', amendHint: 'The amended value goes to a second person for verification.', reason: 'Reason for the amendment',
  newValue: 'Amended value', unit: 'Unit', save: 'Save amendment', saved: 'Amendment saved. A second person must verify it.',
  pending: 'An amendment of this result is waiting for verification.', needValue: 'Enter the amended value.', needUnit: 'A number needs its unit.',
  needReason: 'Give a reason (at least 3 letters).', report: 'Amend report', reportHint: 'Verify the amended result first; the report becomes a new version.',
  note: 'Note (optional)', reportSaved: 'Report amended: a new version was released.', again: 'Send again', resume: 'The last send was not confirmed. Send it again: it is recorded only once.',
};
const fr: typeof en = {
  amend: 'Amender le résultat', amendHint: 'La valeur amendée est validée par une autre personne.', reason: 'Motif de l’amendement',
  newValue: 'Valeur amendée', unit: 'Unité', save: 'Enregistrer', saved: 'Amendement enregistré. Une autre personne doit le valider.',
  pending: 'Un amendement de ce résultat attend sa validation.', needValue: 'Saisissez la valeur amendée.', needUnit: 'Un nombre exige son unité.',
  needReason: 'Donnez un motif (au moins 3 lettres).', report: 'Amender le rapport', reportHint: 'Validez d’abord le résultat amendé ; le compte rendu devient une nouvelle version.',
  note: 'Note (facultatif)', reportSaved: 'Compte rendu amendé : une nouvelle version a été publiée.', again: 'Renvoyer', resume: 'Le dernier envoi n’a pas été confirmé. Renvoyez : l’envoi n’est enregistré qu’une fois.',
};
function useAmendT() { return useA11y().language === 'fr' ? fr : en; }

/** Correct a laboratory result that was already given out. */
export function AmendResultForm({ result, all, onDone }: { result: AmendableResult; all: AmendableResult[]; onDone: (msg: string) => void }) {
  const t = useAmendT();
  const lt = useLabT();
  const can = useCan(P.labAmend);
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState(result.unit ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const cmd = useCommand();
  if (!can || result.status !== 'VERIFIED') return null;
  if (all.some((r) => r.amendsResultId === result.resultId && r.status === 'ENTERED')) return <AppText variant="caption">{t.pending}</AppText>;
  if (!open) return <Button label={t.amend} variant="secondary" onPress={() => setOpen(true)} />;
  const quantity = (result.valueKind ?? 'QUANTITY') === 'QUANTITY';
  const submit = () => {
    const code = asCode(why);
    const kind = result.valueKind ?? 'QUANTITY', v = quantity ? digits(value) : kind === 'NOT_PERFORMED' ? asCode(value) : value.trim();
    if (!v) return setMsg(value.trim() ? lt.needNotDone : t.needValue);
    if (quantity && !/^-?\d+(\.\d+)?$/.test(v)) return setMsg(lt.notNumber);
    if (v.length > 400) return setMsg(lt.tooLong);
    if (quantity && !unit.trim()) return setMsg(t.needUnit);
    if (!REASON.test(code)) return setMsg(t.needReason);
    setMsg(null);
    cmd.run((k) => amendResult(result, code, v, unit.replace(/\s+/g, ''), k)).then(() => { setOpen(false); setValue(''); setWhy(''); onDone(t.saved); }, (e) => setMsg(labError(lt, e)));
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.amend}</AppText>
      <AppText variant="caption">{t.amendHint}</AppText>
      <Field label={t.newValue} value={value} onChange={setValue} numeric={quantity} />
      {quantity ? <Field label={t.unit} value={unit} onChange={setUnit} /> : null}
      <Field label={t.reason} value={why} onChange={setWhy} />
      {msg ? <AppText accessibilityRole="alert" weight="semibold">{msg}</AppText> : null}
      {cmd.pending ? <AppText accessibilityRole="alert">{t.resume}</AppText> : null}
      <Button label={cmd.pending ? t.again : t.save} loading={cmd.busy} onPress={submit} />
    </View>
  );
}

/** Correct an imaging report that was already given out. */
export function AmendReportForm({ orderId, onDone }: { orderId: string; onDone: (msg: string) => void }) {
  const t = useAmendT();
  const lt = useLabT();
  const can = useCan(P.labAmend);
  const [latest, setLatest] = useState<LabReport | null>(null);
  const [why, setWhy] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const cmd = useCommand();
  const load = useCallback(async () => {
    try { const r = await orderReports(orderId); setLatest(r.length ? r[r.length - 1] : null); } catch (e) { setMsg(labError(lt, e)); }
  }, [orderId, lt]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (can) load(); }, [can, load]);
  if (!can || !latest) return null;
  const submit = () => {
    const code = asCode(why);
    if (!REASON.test(code)) return setMsg(t.needReason);
    setMsg(null);
    cmd.run((k) => amendReport(latest.reportId, code, note, k)).then(() => { setWhy(''); setNote(''); onDone(t.reportSaved); load(); }, (e) => setMsg(labError(lt, e)));
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.report}</AppText>
      <AppText variant="caption">{t.reportHint}</AppText>
      <Field label={t.reason} value={why} onChange={setWhy} />
      <Field label={t.note} value={note} onChange={setNote} multiline />
      {msg ? <AppText accessibilityRole="alert" weight="semibold">{msg}</AppText> : null}
      {cmd.pending ? <AppText accessibilityRole="alert">{t.resume}</AppText> : null}
      <Button label={cmd.pending ? t.again : t.report} variant="secondary" loading={cmd.busy} onPress={submit} />
    </View>
  );
}
