/**
 * IT incidents (reliability-core, M40): list (m40:health_read) and declare (m40:incident_manage). Tap opens the incident to acknowledge,
 * add notes, change mitigation status or escalate. Resolving needs the independent verifier (m40:incident_verify) and is not offered.
 */
import React, { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { space } from '../../src/theme';
import { KButton, KField, KMessage, KPanel, KScreen, KTabs, useKit } from '../../src/console/kit';
import { P, useCan } from '../../src/medicuria/permissions';
import { codeWord, incidentDeclare, incidentList, oneSend, SEVERITIES, type ItIncident } from '../../src/admin/api';
import { failText, Heading, LoadView, Row, useLang, useLoad, when } from '../../src/admin/ui';

type Filter = 'ACTIVE' | 'RESOLVED';
const S = {
  en: {
    eyebrow: 'Reliability', title: 'IT incidents', active: 'Active', resolved: 'Resolved', loading: 'Loading…', empty: 'No incidents.',
    open: 'Opens the incident', overdue: 'Acknowledgement overdue', declareTitle: 'Declare an IT incident', declare: 'Declare', name: 'Title', impact: 'Impact on the hospital',
    severity: 'Severity', send: 'Declare incident', cancel: 'Cancel', declared: 'Incident declared.',
  },
  fr: {
    eyebrow: 'Fiabilité', title: 'Incidents informatiques', active: 'En cours', resolved: 'Résolus', loading: 'Chargement…', empty: 'Aucun incident.',
    open: 'Ouvre l’incident', overdue: 'Acquittement en retard', declareTitle: 'Déclarer un incident informatique', declare: 'Déclarer', name: 'Titre', impact: 'Impact sur l’hôpital',
    severity: 'Gravité', send: 'Déclarer l’incident', cancel: 'Annuler', declared: 'Incident déclaré.',
  },
};

export default function AdminIncidents() {
  const lang = useLang();
  const s = S[lang];
  const k = useKit(true);
  const router = useRouter();
  const canManage = useCan(P.incidentManage);
  const [filter, setFilter] = useState<Filter>('ACTIVE');
  const load = useCallback(async () => {
    if (filter === 'RESOLVED') return (await incidentList('RESOLVED', 0, 50)).items;
    return (await incidentList(undefined, 0, 100)).items.filter((i) => i.status !== 'RESOLVED');
  }, [filter]);
  const [state, reload] = useLoad(load, lang, 30_000);
  const [form, setForm] = useState(false);
  const [title, setTitle] = useState('');
  const [impact, setImpact] = useState('');
  const [severity, setSeverity] = useState<string>('SEV3');
  const [busy, setBusy] = useState(false);
  const [send] = useState(oneSend);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function declare() {
    const entry = { title: title.trim(), severity, impact: impact.trim() }, made: ItIncident[] = [];
    setBusy(true); setMsg(null);
    try {
      if (!(await send(JSON.stringify(entry), async (key) => { made.push(await incidentDeclare(entry, key)); }))) return;
      setForm(false); setTitle(''); setImpact(''); setMsg({ ok: true, text: s.declared }); reload();
      const r = made[0];
      if (r?.id) router.push({ pathname: '/(staff)/admin-incident', params: { id: r.id } } as never);
    } catch (e) {
      setMsg({ ok: false, text: failText(e, lang) });
    } finally { setBusy(false); }
  }

  return (
    <KScreen dark label={s.title}>
      <Heading k={k} eyebrow={s.eyebrow} title={s.title} />
      {canManage && !form ? <KButton k={k} kind="alarm" label={s.declare} onPress={() => { setForm(true); setMsg(null); }} height={48} /> : null}
      {canManage && form ? (
        <KPanel k={k} label={s.declareTitle}>
          <KField k={k} label={s.name} value={title} onChangeText={setTitle} maxLength={200} />
          <KField k={k} label={s.impact} value={impact} onChangeText={setImpact} maxLength={500} multiline />
          <AppText variant="secondary" color={k.soft}>{s.severity}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {SEVERITIES.map((v) => <KButton key={v} k={k} height={44} kind={severity === v ? 'primary' : 'ghost'} label={codeWord(v, lang)} a11yLabel={`${s.severity}: ${codeWord(v, lang)}`} onPress={() => setSeverity(v)} />)}
          </View>
          <View style={{ flexDirection: 'row', gap: space(2), flexWrap: 'wrap' }}>
            <KButton k={k} label={s.send} onPress={() => void declare()} loading={busy} disabled={!title.trim() || !impact.trim()} height={48} />
            <KButton k={k} kind="ghost" label={s.cancel} onPress={() => setForm(false)} disabled={busy} height={48} />
          </View>
        </KPanel>
      ) : null}
      {msg ? <KMessage k={k} text={msg.text} error={!msg.ok} /> : null}
      <KTabs k={k} tabs={[{ key: 'ACTIVE', label: s.active }, { key: 'RESOLVED', label: s.resolved }]} value={filter} onChange={setFilter} />
      <LoadView k={k} state={state} onRetry={reload} loading={s.loading} empty={s.empty} isEmpty={(v) => v.length === 0}>
        {(rows) => <View style={{ gap: space(2) }}>{rows.map((i) => (
          <Row key={i.id} k={k} title={`${codeWord(i.severity, lang)} · ${i.title}`} badge={codeWord(i.status, lang)} hint={s.open}
            onPress={() => router.push({ pathname: '/(staff)/admin-incident', params: { id: i.id } } as never)}
            lines={[when(i.declaredAt), i.impact, i.ackOverdue ? s.overdue : null]} />
        ))}</View>}
      </LoadView>
    </KScreen>
  );
}
