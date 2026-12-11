/**
 * Amendment of a verified lab result and of a released report (M11-S09), with a reason. The amended value is a new result that a
 * second person verifies; the report amendment is a new report version. Permission lab:amend; every rule is the service's.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { ApiError } from '../api/client';
import { AppText, Button } from '../components';
import { space } from '../theme';
import { Field } from '../g5/ui';
import { useA11y } from '../a11y/A11yProvider';
import { idempotencyKey } from '../medicuria/gateway';
import { P, useCan } from '../medicuria/permissions';
import { labError, useLabT } from '../lab/i18n';
import { REASON, amendReport, amendResult, asCode, orderReports, type AmendableResult, type LabReport } from './api';

const en = {
  amend: 'Amend verified result', amendHint: 'The amended value goes to a second person for verification.', reason: 'Reason for the amendment',
  newValue: 'Amended value', unit: 'Unit', save: 'Save amendment', saved: 'Amendment saved. A second person must verify it.',
  pending: 'An amendment of this result is waiting for verification.', needValue: 'Enter the amended value.', needUnit: 'A number needs its unit.',
  needReason: 'Give a reason (at least 3 letters).', report: 'Amend released report', reportHint: 'Verify the amended result first; the report becomes a new version.',
  note: 'Note (optional)', reportSaved: 'Report amended: a new version was released.', resume: 'The last send was not confirmed. Send again (same command, no duplicate).',
  codes: {
    amendment_pending: 'An amendment of this result is already waiting.', no_verified_amendment: 'Verify an amended result before amending the report.',
    report_already_exists: 'This report version was already amended. Reload.', report_superseded: 'A newer report version exists. Reload.',
  } as Record<string, string>,
};
const fr: typeof en = {
  amend: 'Amender le résultat validé', amendHint: 'La valeur amendée est validée par une autre personne.', reason: 'Motif de l’amendement',
  newValue: 'Valeur amendée', unit: 'Unité', save: 'Enregistrer l’amendement', saved: 'Amendement enregistré. Une autre personne doit le valider.',
  pending: 'Un amendement de ce résultat attend sa validation.', needValue: 'Saisissez la valeur amendée.', needUnit: 'Un nombre exige son unité.',
  needReason: 'Donnez un motif (au moins 3 lettres).', report: 'Amender le compte rendu publié', reportHint: 'Validez d’abord le résultat amendé ; le compte rendu devient une nouvelle version.',
  note: 'Note (facultatif)', reportSaved: 'Compte rendu amendé : une nouvelle version a été publiée.', resume: 'Le dernier envoi n’a pas été confirmé. Renvoyer (même commande, sans doublon).',
  codes: {
    amendment_pending: 'Un amendement de ce résultat attend déjà.', no_verified_amendment: 'Validez un résultat amendé avant d’amender le compte rendu.',
    report_already_exists: 'Cette version du compte rendu a déjà été amendée. Rechargez.', report_superseded: 'Une version plus récente existe. Rechargez.',
  },
};
function useAmendT() { return useA11y().language === 'fr' ? fr : en; }

function useErr() {
  const lt = useLabT();
  const t = useAmendT();
  return useCallback((e: unknown) => {
    const code = e instanceof ApiError ? (e.data as { code?: unknown } | undefined)?.code : undefined;
    return typeof code === 'string' && t.codes[code] ? t.codes[code] : labError(lt, e);
  }, [t, lt]);
}

/** One command key per form until the server answers definitively, so a retry is replayed, not duplicated. */
function useKey() {
  const key = useRef<string | null>(null);
  const [pending, setPending] = useState(false);
  return {
    pending,
    async run<T>(fn: (k: string) => Promise<T>): Promise<T> {
      if (!key.current) key.current = idempotencyKey();
      setPending(true);
      try { const r = await fn(key.current); key.current = null; setPending(false); return r; } catch (e) {
        if (e instanceof ApiError && e.status >= 400 && e.status < 500 && e.status !== 408 && e.status !== 429) { key.current = null; setPending(false); }
        throw e;
      }
    },
  };
}

export function AmendResultForm({ result, all, onDone }: { result: AmendableResult; all: AmendableResult[]; onDone: (msg: string) => void }) {
  const t = useAmendT();
  const err = useErr();
  const can = useCan(P.labAmend);
  const [open, setOpen] = useState(false);
  const [why, setWhy] = useState('');
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState(result.unit ?? '');
  const [msg, setMsg] = useState<string | null>(null);
  const cmd = useKey();
  if (!can || result.status !== 'VERIFIED') return null;
  if (all.some((r) => r.amendsResultId === result.resultId && r.status === 'ENTERED')) return <AppText variant="caption">{t.pending}</AppText>;
  if (!open) return <Button label={t.amend} variant="secondary" onPress={() => setOpen(true)} />;
  const quantity = (result.valueKind ?? 'QUANTITY') === 'QUANTITY';
  const submit = () => {
    const code = asCode(why);
    if (!value.trim()) return setMsg(t.needValue);
    if (quantity && !unit.trim()) return setMsg(t.needUnit);
    if (!REASON.test(code)) return setMsg(t.needReason);
    setMsg(null);
    cmd.run((k) => amendResult(result, code, value, unit, k)).then(() => { setOpen(false); setValue(''); setWhy(''); onDone(t.saved); }, (e) => setMsg(err(e)));
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.amend}</AppText>
      <AppText variant="caption">{t.amendHint}</AppText>
      <Field label={t.newValue} value={value} onChange={setValue} numeric={quantity} />
      {quantity ? <Field label={t.unit} value={unit} onChange={setUnit} /> : null}
      <Field label={t.reason} value={why} onChange={setWhy} />
      {msg ? <AppText accessibilityRole="alert" weight="semibold">{msg}</AppText> : null}
      <Button label={cmd.pending ? t.resume : t.save} onPress={submit} />
    </View>
  );
}

export function AmendReportForm({ orderId, onDone }: { orderId: string; onDone: (msg: string) => void }) {
  const t = useAmendT();
  const err = useErr();
  const can = useCan(P.labAmend);
  const [latest, setLatest] = useState<LabReport | null>(null);
  const [why, setWhy] = useState('');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const cmd = useKey();
  const load = useCallback(async () => {
    try { const r = await orderReports(orderId); setLatest(r.length ? r[r.length - 1] : null); } catch (e) { setMsg(err(e)); }
  }, [orderId, err]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (can) load(); }, [can, load]);
  if (!can || !latest) return null;
  const submit = () => {
    const code = asCode(why);
    if (!REASON.test(code)) return setMsg(t.needReason);
    setMsg(null);
    cmd.run((k) => amendReport(latest.reportId, code, note, k)).then(() => { setWhy(''); setNote(''); onDone(t.reportSaved); load(); }, (e) => setMsg(err(e)));
  };
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{t.report}</AppText>
      <AppText variant="caption">{t.reportHint}</AppText>
      <Field label={t.reason} value={why} onChange={setWhy} />
      <Field label={t.note} value={note} onChange={setNote} multiline />
      {msg ? <AppText accessibilityRole="alert" weight="semibold">{msg}</AppText> : null}
      <Button label={cmd.pending ? t.resume : t.report} variant="secondary" onPress={submit} />
    </View>
  );
}
