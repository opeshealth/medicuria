/** AdminPatients: request a merge of two records of the same person.
 *  Medicuria records the request only; a different person (the identity verifier) approves or rejects it. */
import React, { useState } from 'react';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { type as typeScale } from '../../src/theme';
import { KButton, KField, KMessage, KScreen, useKit } from '../../src/g7/kit';
import { oneSend } from '../../src/admin/api';
import { failText } from '../../src/admin/ui';
import { requestPatientMerge } from '../../src/g8/adminApi';
import { P, useCan } from '../../src/medicuria/permissions';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EVIDENCE = /^[A-Za-z0-9:._/-]{8,200}$/;

const S = {
  en: {
    eyebrow: 'Records', title: 'Request a merge',
    hint: 'One person registered twice? Enter both record numbers. The request goes to the identity verifier, a different person, who approves or rejects it. Nothing is merged until then.',
    source: 'Record number to merge away', target: 'Record number to keep', evidence: 'Evidence reference (8 or more letters, digits or : . _ / -)',
    submit: 'Request a merge', same: 'The two record numbers must be different.', bad: 'Check the record numbers and the evidence reference.',
    sent: 'Merge requested. It waits for the identity verifier.',
    noRight: 'You can see this page but you do not have permission to request a merge.',
  },
  fr: {
    eyebrow: 'Dossiers', title: 'Demander une fusion',
    hint: 'Une personne enregistrée deux fois ? Saisissez les deux numéros de dossier. La demande va au vérificateur d’identité, une autre personne, qui l’accepte ou la refuse. Rien n’est fusionné avant.',
    source: 'Numéro du dossier à fusionner', target: 'Numéro du dossier à conserver', evidence: 'Référence de preuve (8 caractères ou plus : lettres, chiffres, : . _ / -)',
    submit: 'Demander une fusion', same: 'Les deux numéros de dossier doivent être différents.', bad: 'Vérifiez les numéros de dossier et la référence de preuve.',
    sent: 'Fusion demandée. Elle attend le vérificateur d’identité.',
    noRight: 'Vous voyez cette page mais vous n’avez pas l’autorisation de demander une fusion.',
  },
};

export default function AdminPatients() {
  const { language } = useA11y();
  const s = S[language === 'fr' ? 'fr' : 'en'];
  const k = useKit(true);
  const canRequest = useCan(P.patientMergeRequest);
  const [source, setSource] = useState('');
  const [target, setTarget] = useState('');
  const [evidence, setEvidence] = useState('');
  const [busy, setBusy] = useState(false);
  const [flash, setFlash] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [send] = useState(oneSend);

  const src = source.trim(), tgt = target.trim(), ev = evidence.trim();
  const valid = UUID.test(src) && UUID.test(tgt) && EVIDENCE.test(ev);

  async function submit() {
    if (busy) return;
    setFlash(null); setError(null);
    if (src.toLowerCase() === tgt.toLowerCase()) { setError(s.same); return; }
    if (!valid) { setError(s.bad); return; }
    setBusy(true);
    try {
      if (!(await send(`${src}|${tgt}|${ev}`, (key) => requestPatientMerge(src, tgt, ev, key)))) return;
      setSource(''); setTarget(''); setEvidence(''); setFlash(s.sent);
    } catch (e) { setError(failText(e, language === 'fr' ? 'fr' : 'en')); } finally { setBusy(false); }
  }

  return (
    <KScreen dark label={s.title}>
      <AppText variant="caption" weight="semibold" color={k.accent} style={{ fontSize: typeScale.caption }}>{s.eyebrow}</AppText>
      <AppText variant="title" accessibilityRole="header" color={k.text} style={{ fontSize: typeScale.title }}>{s.title}</AppText>
      <KMessage k={k} text={s.hint} />
      {!canRequest ? <KMessage k={k} text={s.noRight} /> : (
        <>
          <KField k={k} label={s.source} value={source} onChangeText={setSource} />
          <KField k={k} label={s.target} value={target} onChangeText={setTarget} />
          <KField k={k} label={s.evidence} value={evidence} onChangeText={setEvidence} />
          <KButton k={k} label={s.submit} loading={busy} disabled={busy || !src || !tgt || !ev} onPress={submit} />
        </>
      )}
      {flash ? <KMessage k={k} text={flash} /> : null}
      {error ? <KMessage k={k} text={error} error /> : null}
    </KScreen>
  );
}
