/**
 * Emergency status (operations-core M29): every staff member sees whether the hospital is on normal status, a major-incident alert or a
 * declared mass-casualty event. The hospital director and the medical director (m29:emergency_declare, decided by the server: canDeclare)
 * declare, change and stand down with a reason; every change is kept with who and why. Declaring sets off the full-screen alarm on every
 * other staff phone (EmergencyMonitor).
 */
import React, { useCallback, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, CriticalAlert, ListRow } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KPanel, KScreen, useKit } from '../../src/g7/kit';
import { idempotencyKey } from '../../src/medicuria/gateway';
import { unanswered } from '../../src/api/intents';
import { useKept } from '../../src/emergency/useKept';
import { Heading, LoadView, useLang, useLoad, when } from '../../src/admin/ui';
import { emergencyRefusal, KIND_TEXT, KINDS, LEVEL_TEXT, LEVELS, statusChange, statusGet, statusHistory, type EmergencyKind, type EmergencyLevel, type EmergencyState } from '../../src/emergency/api';

const S = {
  en: {
    eyebrow: 'Hospital', title: 'Emergency status', loading: 'Loading…', normal: 'The hospital is on normal status.',
    expected: (n: number) => `${n} casualties expected`, since: 'Since', change: 'Change the status', level: 'Status', kind: 'Type of incident',
    incident: 'Incident (what and where it happened)', location: 'Where casualties come from', casualties: 'Casualties expected', reason: 'Reason (at least 5 characters)',
    declare: 'Declare', standDown: 'Stand down to normal', done: 'Status changed. It shows on phones where Medicuria is open. Call the teams you need.', history: 'Recent changes', noHistory: 'No change recorded yet.',
    readOnly: 'Only the hospital director or the medical director can change the status.',
  },
  fr: {
    eyebrow: 'Hôpital', title: 'État d’urgence', loading: 'Chargement…', normal: 'L’hôpital est en fonctionnement normal.',
    expected: (n: number) => `${n} victimes attendues`, since: 'Depuis', change: 'Modifier l’état', level: 'État', kind: 'Type d’incident',
    incident: 'Incident (quoi et où)', location: 'Provenance des victimes', casualties: 'Victimes attendues', reason: 'Motif (au moins 5 caractères)',
    declare: 'Déclarer', standDown: 'Retour à la normale', done: 'État modifié. Il s’affiche sur les téléphones où Medicuria est ouvert. Appelez les équipes nécessaires.', history: 'Changements récents', noHistory: 'Aucun changement enregistré.',
    readOnly: 'Seuls le directeur de l’hôpital ou le directeur médical peuvent modifier l’état.',
  },
};

export default function Emergency() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const loadStatus = useCallback(() => statusGet(), []);
  const [state, reload] = useLoad(loadStatus, lang, 15_000);
  const [shown, stale] = useKept(state);
  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      {stale ? <KMessage k={k} text={stale} error /> : null}
      <LoadView k={k} state={shown} onRetry={reload} loading={s.loading}>
        {(st) => <Body st={st} onChanged={reload} />}
      </LoadView>
    </KScreen>
  );
}

function Body({ st, onChanged }: { st: EmergencyState; onChanged: () => void }) {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const [level, setLevel] = useState<EmergencyLevel>(st.level === 'NORMAL' ? 'MASS_CASUALTY' : st.level);
  const [kind, setKind] = useState<EmergencyKind>(st.kind ?? 'ROAD_TRAFFIC');
  const [incident, setIncident] = useState(st.incident ?? '');
  const [location, setLocation] = useState(st.location ?? '');
  const [casualties, setCasualties] = useState(st.expectedCasualties != null ? String(st.expectedCasualties) : '');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  // A command without an answer keeps its id and the version it was made against, so a retry is the same command even after a refresh.
  const [cmd, setCmd] = useState<{ id: string; version: number; target: EmergencyLevel } | null>(null);
  const sending = useRef(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const edit = <T,>(set: (v: T) => void) => (v: T) => { set(v); setCmd(null); };
  const n = casualties.trim() === '' ? null : Number(casualties);
  const numOk = n === null || (Number.isInteger(n) && n >= 0 && n <= 5000);

  async function send(target: EmergencyLevel) {
    if (sending.current) return;
    sending.current = true;
    const command = cmd?.target === target ? cmd : { id: idempotencyKey(), version: st.version, target };
    setCmd(command); setBusy(true); setMsg(null);
    try {
      await statusChange(target === 'NORMAL'
        ? { level: 'NORMAL', expectedVersion: command.version, reason: reason.trim() }
        : { level: target, kind, incident: incident.trim(), location: location.trim(), expectedCasualties: n, expectedVersion: command.version, reason: reason.trim() }, command.id);
      setCmd(null); setReason(''); setMsg({ ok: true, text: s.done }); onChanged();
    } catch (e) {
      if (!unanswered(e)) setCmd(null);
      setMsg({ ok: false, text: emergencyRefusal(e, lang) });
    } finally { sending.current = false; setBusy(false); }
  }

  const histLoad = useCallback(() => statusHistory(), []);
  const [hist] = useLoad(histLoad, lang);

  return (
    <View style={{ gap: space(3) }}>
      {st.level === 'NORMAL' ? (
        <KPanel k={k} label={s.normal}><AppText weight="bold" color={k.text}>{s.normal}</AppText></KPanel>
      ) : (
        <CriticalAlert
          headline={`${LEVEL_TEXT[lang][st.level]}${st.incident ? `: ${st.incident}` : ''}`}
          detail={[st.kind ? KIND_TEXT[lang][st.kind] : null, st.location || null, st.expectedCasualties ? s.expected(st.expectedCasualties) : null, `${s.since} ${when(st.changedAt)}`].filter(Boolean).join(' · ')}
        />
      )}

      {st.canDeclare ? (
        <KPanel k={k} label={s.change}>
          <AppText weight="bold" color={k.text}>{s.change}</AppText>
          <AppText variant="secondary" color={k.soft}>{s.level}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {LEVELS.filter((l) => l !== 'NORMAL' && (st.canStandDown !== false || LEVELS.indexOf(l) >= LEVELS.indexOf(st.level))).map((l) => (
              <KButton key={l} k={k} height={44} kind={level === l ? 'primary' : 'ghost'} label={LEVEL_TEXT[lang][l]} onPress={() => edit(setLevel)(l)} />
            ))}
          </View>
          <AppText variant="secondary" color={k.soft}>{s.kind}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {KINDS.map((x) => (
              <KButton key={x} k={k} height={44} kind={kind === x ? 'primary' : 'ghost'} label={KIND_TEXT[lang][x]} onPress={() => edit(setKind)(x)} />
            ))}
          </View>
          <KField k={k} label={s.incident} value={incident} onChangeText={edit(setIncident)} maxLength={120} />
          <KField k={k} label={s.location} value={location} onChangeText={edit(setLocation)} maxLength={120} />
          <KField k={k} label={s.casualties} value={casualties} onChangeText={edit(setCasualties)} keyboardType="number-pad" maxLength={4} />
          <KField k={k} label={s.reason} value={reason} onChangeText={edit(setReason)} maxLength={300} />
          <KButton k={k} label={`${s.declare}: ${LEVEL_TEXT[lang][level]}`} onPress={() => void send(level)} loading={busy} height={48}
            disabled={incident.trim().length === 0 || reason.trim().length < 5 || !numOk} />
          {st.level !== 'NORMAL' && st.canStandDown !== false ? (
            <KButton k={k} kind="ghost" label={s.standDown} onPress={() => void send('NORMAL')} disabled={busy || reason.trim().length < 5} height={48} />
          ) : null}
          {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
        </KPanel>
      ) : (
        <AppText variant="secondary" color={k.soft}>{s.readOnly}</AppText>
      )}

      {st.canDeclare ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="bold" color={k.text}>{s.history}</AppText>
          <LoadView k={k} state={hist} loading={s.loading} isEmpty={(h) => h.changes.length === 0} empty={s.noHistory}>
            {(h) => (
              <View style={{ gap: space(2) }}>
                {h.changes.map((c) => (
                  <ListRow key={c.version} title={`${LEVEL_TEXT[lang][c.level] ?? c.level}${c.incident ? `: ${c.incident}` : ''}`} subtitle={`${when(c.recordedAt)} · ${c.reason}`} />
                ))}
              </View>
            )}
          </LoadView>
        </View>
      ) : null}
    </View>
  );
}
