/**
 * One IT incident (reliability-core, M40): timeline and the manage actions the service allows for m40:incident_manage —
 * acknowledge (OPEN), mitigation status (ACKNOWLEDGED -> MITIGATING/MITIGATED, MITIGATING -> MITIGATED), note, escalate (level < 3).
 * Each command carries expectedVersion; a stale version or wrong state comes back as a refusal and is shown.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { AppText, CriticalAlert } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KPanel, KScreen, useKit } from '../../src/console/kit';
import { P, useCan } from '../../src/medicuria/permissions';
import { codeWord, incidentAcknowledge, incidentEscalate, incidentGet, incidentNote, incidentStatus, oneSend, type ItIncident } from '../../src/admin/api';
import { failText, Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';

const S = {
  en: {
    eyebrow: 'IT incident', loading: 'Loading…', missing: 'No incident selected.', impact: 'Impact', declared: 'Declared', level: 'Escalation level',
    overdue: 'Acknowledgement overdue', ack: 'Acknowledge', text: 'Note or reason (at least 5 characters)', note: 'Add note',
    mitigating: 'Mark mitigating', mitigated: 'Mark mitigated', escalate: 'Escalate', done: 'Saved.', timeline: 'Timeline',
  },
  fr: {
    eyebrow: 'Incident informatique', loading: 'Chargement…', missing: 'Aucun incident choisi.', impact: 'Impact', declared: 'Déclaré', level: 'Niveau d’escalade',
    overdue: 'Acquittement en retard', ack: 'Acquitter', text: 'Note ou motif (5 caractères minimum)', note: 'Ajouter une note',
    mitigating: 'Atténuation en cours', mitigated: 'Atténué', escalate: 'Escalader', done: 'Enregistré.', timeline: 'Chronologie',
  },
};

type Cmd = 'ack' | 'note' | 'MITIGATING' | 'MITIGATED' | 'escalate';

export default function AdminIncident() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const canManage = useCan(P.incidentManage);
  const load = useCallback(async (): Promise<ItIncident | null> => (id ? incidentGet(String(id)) : null), [id]);
  const [state, reload] = useLoad(load, lang, 30_000);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<Cmd | null>(null);
  const [send] = useState(oneSend);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function run(cmd: Cmd, inc: ItIncident) {
    const t = text.trim();
    setBusy(cmd); setMsg(null);
    try {
      // The version is left out of the entry: after a lost answer the reload may show a newer one, and a new key would record the step twice.
      const went = await send(JSON.stringify([inc.id, cmd, cmd === 'ack' ? '' : t]), (key) => (cmd === 'ack' ? incidentAcknowledge(inc.id, inc.version, key)
        : cmd === 'note' ? incidentNote(inc.id, t, 'NOTE', key) : cmd === 'escalate' ? incidentEscalate(inc.id, inc.version, t, key) : incidentStatus(inc.id, inc.version, cmd, t, key)));
      if (!went) return;
      if (cmd !== 'ack') setText('');
      setMsg({ ok: true, text: s.done }); reload();
    } catch (e) {
      setMsg({ ok: false, text: failText(e, lang) });
    } finally { setBusy(null); }
  }

  return (
    <KScreen dark label={s.eyebrow}>
      <LoadView k={k} state={state} onRetry={reload} loading={s.loading} empty={s.missing} isEmpty={(v) => v === null}>
        {(inc) => inc && (
          <View style={{ gap: space(3) }}>
            <Heading k={k} eyebrow={`${s.eyebrow} ${inc.number ?? ''} · ${codeWord(inc.severity, lang)} · ${codeWord(inc.status, lang)}`} title={inc.title} />
            {inc.ackOverdue ? (
              <CriticalAlert headline={s.overdue} detail={`${inc.title} · ${s.declared}: ${when(inc.declaredAt)}`}
                actionLabel={canManage && inc.status === 'OPEN' ? s.ack : undefined} actionIcon="tick"
                onAction={canManage && inc.status === 'OPEN' ? () => void run('ack', inc) : undefined} actionDisabled={busy !== null} />
            ) : null}
            <Row k={k} title={s.impact} lines={[inc.impact, `${s.declared}: ${when(inc.declaredAt)}`, `${s.level}: ${inc.escalationLevel ?? 0}`]} />
            {canManage && inc.status !== 'RESOLVED' ? (
              <KPanel k={k}>
                {inc.status === 'OPEN' ? <KButton k={k} label={s.ack} loading={busy === 'ack'} disabled={busy !== null} onPress={() => void run('ack', inc)} height={48} /> : null}
                <KField k={k} label={s.text} value={text} onChangeText={setText} maxLength={500} multiline />
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                  <KButton k={k} kind="ghost" label={s.note} loading={busy === 'note'} disabled={busy !== null || text.trim().length < 5} onPress={() => void run('note', inc)} height={48} />
                  {inc.status === 'ACKNOWLEDGED' ? <KButton k={k} kind="ghost" label={s.mitigating} loading={busy === 'MITIGATING'} disabled={busy !== null || text.trim().length < 5} onPress={() => void run('MITIGATING', inc)} height={48} /> : null}
                  {inc.status === 'ACKNOWLEDGED' || inc.status === 'MITIGATING' ? <KButton k={k} kind="ghost" label={s.mitigated} loading={busy === 'MITIGATED'} disabled={busy !== null || text.trim().length < 5} onPress={() => void run('MITIGATED', inc)} height={48} /> : null}
                  {(inc.escalationLevel ?? 0) < 3 ? <KButton k={k} kind="ghost" label={s.escalate} loading={busy === 'escalate'} disabled={busy !== null || text.trim().length < 5} onPress={() => void run('escalate', inc)} height={48} /> : null}
                </View>
              </KPanel>
            ) : null}
            {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
            {inc.timeline?.length ? <AppText weight="semibold" color={k.soft}>{s.timeline}</AppText> : null}
            {(inc.timeline ?? []).map((t, i) => <Row key={i} k={k} title={codeWord(t.kind, lang)} lines={[t.text, when(t.at)]} />)}
          </View>
        )}
      </LoadView>
    </KScreen>
  );
}
