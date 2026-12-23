import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, CriticalAlert, ListRow, RowAction, Screen, StateView, type IconName } from '../../src/components';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { showDateTime } from '../../src/drawn/wire/util';
import { REF, UUID_RE } from '../../src/stores/ops';
import { Chips, errorText, Field, NoticeView, useSender, useWords } from '../../src/stores/kit';
import {
  act, candidates, custody, evidenceOptions, FIELDS, FROM, intakeEvidence, listCases, PROOF, receive, receivers,
  type Action, type Candidate, type CaseView, type Change, type CustodyView, type EvidenceOption, type Receiver,
} from '../../src/mortuary/api';

/**
 * Mortuary custody (M27). Body intake needs independently issued identity, death, intake-authority and sealed-belongings proofs and an
 * on-shift receiving officer other than you; then identity check, storage location, location moves, and release in three steps by
 * different people (review, authorise, handover with an independent witness). The server re-checks every proof, shift and separation.
 */
const W = {
  title: { en: 'Mortuary', fr: 'Morgue' },
  noAccess: { en: 'Your job does not include mortuary custody.', fr: 'Votre poste ne comprend pas la garde mortuaire.' },
  rule: { en: 'No names are typed. Every step uses proofs issued by the responsible authority and is checked again by the server.', fr: 'Aucun nom n’est saisi. Chaque étape utilise des preuves délivrées par l’autorité responsable et revérifiées par le serveur.' },
  intake: { en: 'Receive a body', fr: 'Admettre un corps' },
  decedent: { en: 'Deceased (record with current proofs)', fr: 'Défunt (dossier avec preuves en cours)' },
  noCandidates: { en: 'No deceased record has all intake proofs yet.', fr: 'Aucun dossier de défunt n’a encore toutes les preuves d’admission.' },
  proofs: { en: 'proofs', fr: 'preuves' },
  receiver: { en: 'Receiving officer on shift', fr: 'Agent réceptionnaire en service' },
  noReceivers: { en: 'No other custody officer is on shift. Intake needs a second person.', fr: 'Aucun autre agent de garde n’est en service. L’admission exige une seconde personne.' },
  until: { en: 'until', fr: 'jusqu’à' },
  unit: { en: 'Originating ward or unit code', fr: 'Code du service d’origine' },
  intakeRef: { en: 'Identity attestation', fr: 'Attestation d’identité' },
  deathRef: { en: 'Death confirmation', fr: 'Confirmation du décès' },
  authorizationRef: { en: 'Intake authorisation', fr: 'Autorisation d’admission' },
  belongingsSealRef: { en: 'Sealed belongings', fr: 'Effets personnels scellés' },
  evidenceRef: { en: 'Proof', fr: 'Preuve' },
  storageCode: { en: 'Storage location (bay)', fr: 'Emplacement (casier)' },
  receivingStaffId: { en: 'Receiving officer', fr: 'Agent réceptionnaire' },
  sealRef: { en: 'Custody seal number', fr: 'Numéro du scellé' },
  conditionCode: { en: 'Condition code', fr: 'Code d’état' },
  recipientRef: { en: 'Verified recipient', fr: 'Destinataire vérifié' },
  authorityRef: { en: 'Release authority', fr: 'Autorité de remise' },
  witnessStaffId: { en: 'Independent witness', fr: 'Témoin indépendant' },
  belongingsReleaseRef: { en: 'Belongings return receipt', fr: 'Récépissé de remise des effets' },
  noProof: { en: 'No current proof of this kind. It must be issued first.', fr: 'Aucune preuve en cours de ce type. Elle doit d’abord être délivrée.' },
  validUntil: { en: 'valid until', fr: 'valable jusqu’au' },
  receive: { en: 'Record intake', fr: 'Enregistrer l’admission' },
  received: { en: 'Intake recorded.', fr: 'Admission enregistrée.' },
  stepDone: { en: 'Step recorded. Check the new state and custody history.', fr: 'Étape enregistrée. Vérifiez le nouvel état et la chaîne de garde.' },
  IDENTIFY: { en: 'Confirm identity', fr: 'Confirmer l’identité' }, STORE: { en: 'Record storage location', fr: 'Enregistrer l’emplacement' },
  TRANSFER: { en: 'Move to another location', fr: 'Déplacer vers un autre emplacement' }, REVIEW_RELEASE: { en: 'Review release', fr: 'Examiner la remise' },
  AUTHORIZE_RELEASE: { en: 'Authorise release', fr: 'Autoriser la remise' }, HANDOVER: { en: 'Release (handover)', fr: 'Remettre le corps' },
  RECEIVED: { en: 'Received', fr: 'Admis' }, IDENTIFIED: { en: 'Identity confirmed', fr: 'Identité confirmée' }, STORED: { en: 'In storage', fr: 'En conservation' },
  RELEASE_REVIEWED: { en: 'Release reviewed', fr: 'Remise examinée' }, RELEASE_AUTHORIZED: { en: 'Release authorised', fr: 'Remise autorisée' }, RELEASED: { en: 'Released', fr: 'Remis' },
  noCases: { en: 'No mortuary cases.', fr: 'Aucun dossier.' },
  location: { en: 'Location', fr: 'Emplacement' }, receivedAt: { en: 'Received', fr: 'Admis le' }, fromUnit: { en: 'From', fr: 'Provenance' },
  history: { en: 'Custody history', fr: 'Chaîne de garde' }, hide: { en: 'Hide history', fr: 'Masquer l’historique' }, noHistory: { en: 'No custody events.', fr: 'Aucun événement de garde.' },
};
/** Custody events, in the words of the steps that make them. */
const EVENTS: Record<string, { en: string; fr: string }> = { INTAKE: W.RECEIVED, STORE: W.STORED, TRANSFER: { en: 'Moved', fr: 'Déplacé' }, HANDOVER: W.RELEASED };
const ICON: Record<Action, IconName> = { IDENTIFY: 'fingerprint', STORE: 'archive', TRANSFER: 'swap', REVIEW_RELEASE: 'shieldCheck', AUTHORIZE_RELEASE: 'tick', HANDOVER: 'users' };
const INTAKE_REFS = ['intakeRef', 'deathRef', 'authorizationRef', 'belongingsSealRef'] as const;
/** Fields typed by the officer (not a proof pick): storage bay, seal, condition code. Staff ids come from the on-shift list or the proof. */
const TYPED = new Set(['storageCode', 'sealRef', 'conditionCode']);
const STAFF = new Set(['receivingStaffId', 'witnessStaffId']);

export default function Mortuary() {
  const t = useWords(W);
  const word = (k: string) => (W as Record<string, { en: string; fr: string }>)[k]?.[t.lang] ?? k;
  const canRead = useCan(P.mortuaryRead);
  const canIntake = useCan(P.mortuaryIntake);
  const allowed: Record<Action, boolean> = {
    IDENTIFY: useCan(P.mortuaryIdentify), STORE: useCan(P.mortuaryStore), TRANSFER: useCan(P.mortuaryTransfer),
    REVIEW_RELEASE: useCan(P.mortuaryReview), AUTHORIZE_RELEASE: useCan(P.mortuaryAuthorize), HANDOVER: useCan(P.mortuaryHandover),
  };
  const [cases, setCases] = useState<CaseView[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<{ caseId: string; action: Action } | 'intake' | null>(null);
  const [historyFor, setHistoryFor] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setCases(await listCases()); setError(null); } catch (e) { setError(errorText(t.lang, e)); }
  }, [t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canRead) load();
  }, [load, canRead]);
  const sender = useSender(t.lang, load);

  if (!canRead) return <Screen><StateView kind="empty" message={t.title} detail={t.noAccess} /></Screen>;
  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        <AppText variant="secondary">{t.rule}</AppText>
        {canIntake ? <RowAction label={t.intake} icon="plus" tone={mode === 'intake' ? 'primary' : 'secondary'} onPress={() => { setMode(mode === 'intake' ? null : 'intake'); sender.setNotice(null); }} /> : null}
        {mode === 'intake' ? <IntakePanel t={t} sender={sender} done={() => setMode(null)} /> : <NoticeView notice={typeof mode === 'object' && mode ? null : sender.notice} />}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !cases ? <StateView kind="loading" message={t.loading} /> : null}
        {cases && cases.length === 0 ? <StateView kind="empty" message={t.noCases} /> : null}
        {(cases ?? []).map((c) => {
          const actions = (Object.keys(FROM) as Action[]).filter((a) => FROM[a] === c.state && allowed[a]);
          const openAction = mode && mode !== 'intake' && mode.caseId === c.caseId ? mode.action : null;
          return (
            <ListRow key={c.caseId} title={`${word(c.state)} · ${c.decedentRef.slice(0, 8)}`} subtitle={`${t.fromUnit} ${c.originatingUnitRef}`}
              leading={<Badge tone={c.state === 'RELEASED' ? 'success' : 'primary'} label={word(c.state)} />}
              values={[{ label: t.location, value: c.currentStorage ?? t.none }, { label: t.receivedAt, value: showDateTime(c.receivedAt, t.lang) }]}>
              <View style={{ gap: space(2) }}>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  {actions.map((a) => <RowAction key={a} label={word(a)} icon={ICON[a]} tone={openAction === a ? 'primary' : 'secondary'}
                    onPress={() => { setMode(openAction === a ? null : { caseId: c.caseId, action: a }); sender.setNotice(null); }} />)}
                  <RowAction label={historyFor === c.caseId ? t.hide : t.history} icon="clock" onPress={() => setHistoryFor(historyFor === c.caseId ? null : c.caseId)} />
                </View>
                {openAction ? <ActionPanel key={`${c.caseId}|${c.version}|${openAction}`} c={c} action={openAction} t={t} sender={sender} done={() => setMode(null)} /> : null}
                {historyFor === c.caseId ? <History c={c} t={t} /> : null}
              </View>
            </ListRow>
          );
        })}
      </View>
    </Screen>
  );
}

type T = ReturnType<typeof useWords<typeof W>>;
type Sender = ReturnType<typeof useSender>;

/** Chips of the current proofs of one kind; picking one fills its reference and the people/bay bound to it. */
function ProofPick({ label, options, value, onPick, t }: { label: string; options: EvidenceOption[]; value: string; onPick: (o: EvidenceOption) => void; t: T }) {
  return (
    <View style={{ gap: space(1) }}>
      <AppText variant="secondary" weight="medium">{label}</AppText>
      {options.length ? (
        <Chips words={Object.fromEntries(options.map((o) => [o.externalRef, `${o.externalRef} · ${o.authorityIssuer} · ${t.validUntil} ${showDateTime(o.validUntil, t.lang)}`]))}
          value={value} onChange={(v) => { const o = options.find((x) => x.externalRef === v); if (o) onPick(o); }} />
      ) : <AppText variant="caption">{t.noProof}</AppText>}
    </View>
  );
}

function IntakePanel({ t, sender, done }: { t: T; sender: Sender; done: () => void }) {
  const [cands, setCands] = useState<Candidate[] | null>(null);
  const [recv, setRecv] = useState<Receiver[] | null>(null);
  const [proofs, setProofs] = useState<EvidenceOption[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try { const [a, b] = await Promise.all([candidates(), receivers()]); setCands(a); setRecv(b); setErr(null); } catch (e) { setErr(errorText(t.lang, e)); }
  }, [t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  const pickDecedent = (d: string) => {
    setF({ decedentRef: d, receivingStaffId: f.receivingStaffId ?? '', originatingUnitRef: f.originatingUnitRef ?? '' });
    setProofs([]);
    intakeEvidence(d).then(setProofs, (e) => setErr(errorText(t.lang, e)));
  };
  const submit = () => {
    const need = ['decedentRef', 'receivingStaffId', 'originatingUnitRef', ...INTAKE_REFS];
    if (need.some((k) => !f[k]?.trim())) { sender.setNotice({ kind: 'problem', text: t.required }); return; }
    if (!REF.test(f.originatingUnitRef.trim())) { sender.setNotice({ kind: 'problem', text: t.badRef }); return; }
    const body = {
      decedentRef: f.decedentRef, receivingStaffId: f.receivingStaffId, originatingUnitRef: f.originatingUnitRef.trim(),
      intakeRef: f.intakeRef, deathRef: f.deathRef, authorizationRef: f.authorizationRef, belongingsSealRef: f.belongingsSealRef,
    };
    sender.send(`intake|${JSON.stringify(body)}`, (k) => receive(body, k), t.received, done);
  };
  if (err) return <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} />;
  if (!cands || !recv) return <StateView kind="loading" message={t.loading} />;
  return (
    <View style={{ gap: space(2) }}>
      <AppText variant="secondary" weight="medium">{t.decedent}</AppText>
      {cands.length ? <Chips words={Object.fromEntries(cands.map((c) => [c.decedentRef, `${c.decedentRef.slice(0, 8)} · ${c.currentProofs} ${t.proofs}`]))} value={f.decedentRef ?? ''} onChange={pickDecedent} />
        : <StateView kind="empty" message={t.noCandidates} />}
      <AppText variant="secondary" weight="medium">{t.receiver}</AppText>
      {recv.length ? <Chips words={Object.fromEntries(recv.map((r) => [r.staffId, `${r.staffId.slice(0, 8)} · ${t.until} ${showDateTime(r.shiftUntil, t.lang)}`]))} value={f.receivingStaffId ?? ''} onChange={(v) => setF((s) => ({ ...s, receivingStaffId: v }))} />
        : <CriticalAlert headline={t.receiver} detail={t.noReceivers} />}
      <Field label={t.unit} value={f.originatingUnitRef ?? ''} onChangeText={(v) => setF((s) => ({ ...s, originatingUnitRef: v }))} autoCapitalize="characters" />
      {f.decedentRef ? INTAKE_REFS.map((k) => (
        <ProofPick key={k} label={t[k]} t={t} value={f[k] ?? ''} options={proofs.filter((o) => o.proofKind === PROOF[`RECEIVE|${k}`].kind)}
          onPick={(o) => setF((s) => ({ ...s, [k]: o.externalRef }))} />
      )) : null}
      <NoticeView notice={sender.notice} />
      <Button label={t.receive} onPress={submit} loading={sender.busy} disabled={sender.busy || !cands.length || !recv.length} />
    </View>
  );
}

function ActionPanel({ c, action, t, sender, done }: { c: CaseView; action: Action; t: T; sender: Sender; done: () => void }) {
  const [opts, setOpts] = useState<EvidenceOption[] | null>(null);
  const [recv, setRecv] = useState<Receiver[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [f, setF] = useState<Change>({});
  const fields = FIELDS[action];
  const load = useCallback(async () => {
    try {
      const [o, r] = await Promise.all([evidenceOptions(c), fields.includes('receivingStaffId') || fields.includes('witnessStaffId') ? receivers() : Promise.resolve([] as Receiver[])]);
      setOpts(o); setRecv(r); setErr(null);
    } catch (e) { setErr(errorText(t.lang, e)); }
  }, [c, fields, t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  /** A picked proof brings the bay, receiver, witness and recipient it is bound to, as the step must name exactly those. */
  const pick = (k: keyof Change, o: EvidenceOption) => setF((s) => {
    const n: Change = { ...s, [k]: o.externalRef };
    if (o.storageCode && fields.includes('storageCode')) n.storageCode = o.storageCode;
    if (o.receivingStaffId && fields.includes('receivingStaffId')) n.receivingStaffId = o.receivingStaffId;
    if (o.witnessStaffId && fields.includes('witnessStaffId')) n.witnessStaffId = o.witnessStaffId;
    if (o.recipientRef && fields.includes('recipientRef') && k !== 'recipientRef') n.recipientRef = s.recipientRef || o.recipientRef;
    return n;
  });
  const submit = () => {
    for (const k of fields) {
      const v = f[k]?.trim() ?? '';
      if (!v) { sender.setNotice({ kind: 'problem', text: t.required }); return; }
      if (STAFF.has(k) ? !UUID_RE.test(v) : !REF.test(v)) { sender.setNotice({ kind: 'problem', text: t.badRef }); return; }
    }
    sender.send(`${c.caseId}|${c.version}|${action}|${JSON.stringify(f)}`, (k) => act(c, action, f, k), t.stepDone, done);
  };
  if (err) return <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} />;
  if (!opts) return <StateView kind="loading" message={t.loading} />;
  return (
    <View style={{ gap: space(2) }}>
      {fields.map((k) => {
        const proof = PROOF[`${action}|${k}`];
        if (proof) {
          const forAction = proof.forAction ?? action;
          return <ProofPick key={k} label={t[k]} t={t} value={f[k] ?? ''} options={opts.filter((o) => o.proofKind === proof.kind && o.forAction === forAction)} onPick={(o) => pick(k, o)} />;
        }
        if (STAFF.has(k)) {
          return (
            <View key={k} style={{ gap: space(1) }}>
              <AppText variant="secondary" weight="medium">{t[k]}</AppText>
              {recv.length ? <Chips words={Object.fromEntries(recv.map((r) => [r.staffId, `${r.staffId.slice(0, 8)} · ${t.until} ${showDateTime(r.shiftUntil, t.lang)}`]))} value={f[k] ?? ''} onChange={(v) => setF((s) => ({ ...s, [k]: v }))} />
                : <CriticalAlert headline={t[k]} detail={t.noReceivers} />}
            </View>
          );
        }
        return TYPED.has(k) ? <Field key={k} label={t[k]} value={f[k] ?? ''} onChangeText={(v) => setF((s) => ({ ...s, [k]: v }))} autoCapitalize="characters" /> : null;
      })}
      <NoticeView notice={sender.notice} />
      <Button label={t[action]} onPress={submit} loading={sender.busy} disabled={sender.busy} />
    </View>
  );
}

function History({ c, t }: { c: CaseView; t: T }) {
  const [rows, setRows] = useState<CustodyView[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    custody(c).then((r) => { if (live) setRows(r); }, (e) => { if (live) setErr(errorText(t.lang, e)); });
    return () => { live = false; };
  }, [c, t.lang]);
  if (err) return <StateView kind="error" message={err} />;
  if (!rows) return <StateView kind="loading" message={t.loading} />;
  if (!rows.length) return <StateView kind="empty" message={t.noHistory} />;
  return (
    <View style={{ gap: space(1) }}>
      {rows.map((r) => (
        <AppText key={r.version} variant="caption">
          {`v${r.version} · ${showDateTime(r.occurredAt, t.lang)} · ${EVENTS[r.eventType]?.[t.lang] ?? r.eventType}${r.toStorage ? ` → ${r.toStorage}` : ''}${r.sealRef ? ` · ${t.sealRef} ${r.sealRef}` : ''}`}
        </AppText>
      ))}
    </View>
  );
}
