/**
 * Audit search (audit-core, M34), read only: newest evidence events of this facility (m34:search) and a hash-chain check of one event's
 * stream (m34:timeline). Nothing is changed here; holds, exports and retention stay with the auditor and audit reviewer.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { space } from '../../src/theme';
import { KButton, KMessage, KScreen, useKit } from '../../src/g7/kit';
import { P, useCan } from '../../src/medicuria/permissions';
import { auditEvents, auditVerify, codeWord, type AuditEvent } from '../../src/admin/api';
import { failText, Heading, LoadView, Row, shortId, useLang, useLoad, when } from '../../src/admin/ui';

const PAGE = 25;
const S = {
  en: {
    eyebrow: 'Audit', title: 'Audit search', loading: 'Loading…', empty: 'No audit events recorded.', newer: 'Newer', older: 'Older',
    stream: 'Stream', actor: 'Actor', subject: 'Subject', verify: 'Check this chain', checking: 'Checking…',
    ok: (n: number) => `Chain intact: ${n} events verified.`, broken: (r: string, n: number) => `Chain check failed (${r}) at event ${n}.`,
  },
  fr: {
    eyebrow: 'Audit', title: 'Recherche d’audit', loading: 'Chargement…', empty: 'Aucun événement d’audit.', newer: 'Plus récents', older: 'Plus anciens',
    stream: 'Flux', actor: 'Auteur', subject: 'Sujet', verify: 'Vérifier cette chaîne', checking: 'Vérification…',
    ok: (n: number) => `Chaîne intacte : ${n} événements vérifiés.`, broken: (r: string, n: number) => `Échec de la vérification (${r}) à l’événement ${n}.`,
  },
};

export default function AdminAudit() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const canVerify = useCan(P.auditTimeline);
  const [offset, setOffset] = useState(0);
  const load = useCallback(() => auditEvents(PAGE, offset), [offset]);
  const [state, reload] = useLoad<AuditEvent[]>(load, lang);
  const [checking, setChecking] = useState<string | null>(null);
  const [result, setResult] = useState<{ stream: string; ok: boolean; text: string } | null>(null);

  async function verify(stream: string) {
    setChecking(stream); setResult(null);
    try {
      const r = await auditVerify(stream);
      setResult({ stream, ok: r.verified, text: r.verified ? s.ok(r.count ?? 0) : s.broken(codeWord(r.reason, lang), r.count ?? 0) });
    } catch (e) {
      setResult({ stream, ok: false, text: failText(e, lang) });
    } finally { setChecking(null); }
  }

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      <LoadView k={k} state={state} onRetry={reload} loading={s.loading} empty={s.empty} isEmpty={(v) => v.length === 0 && offset === 0}>
        {(rows) => (
          <View style={{ gap: space(2) }}>
            {rows.map((e) => (
              <View key={e.id} style={{ gap: space(1) }}>
                <Row k={k} title={codeWord(e.action, lang)} badge={codeWord(e.outcome, lang)}
                  lines={[when(e.occurred_at), `${s.stream} ${shortId(e.stream_id)} #${e.sequence} · ${s.actor} ${shortId(e.source_actor)}${e.subject_ref ? ` · ${s.subject} ${shortId(e.subject_ref)}` : ''}`]} />
                {canVerify ? <KButton k={k} kind="ghost" height={44} label={checking === e.stream_id ? s.checking : s.verify} disabled={checking !== null} onPress={() => void verify(e.stream_id)} /> : null}
                {result?.stream === e.stream_id ? <KMessage k={k} text={result.text} error={!result.ok} /> : null}
              </View>
            ))}
            <View style={{ flexDirection: 'row', gap: space(2) }}>
              {offset > 0 ? <KButton k={k} kind="ghost" height={48} label={s.newer} onPress={() => setOffset(Math.max(0, offset - PAGE))} /> : null}
              {rows.length === PAGE ? <KButton k={k} kind="ghost" height={48} label={s.older} onPress={() => setOffset(offset + PAGE)} /> : null}
            </View>
          </View>
        )}
      </LoadView>
    </KScreen>
  );
}
