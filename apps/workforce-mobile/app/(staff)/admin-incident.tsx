/** AdminIncident design: active mass-casualty banner, casualties per triage tag, casualty board. */
import React, { useCallback, useState } from 'react';
import { useWindowDimensions, View } from 'react-native';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { AppText } from '../../src/components';
import { radius, space } from '../../src/theme';
import { useT } from '../../src/i18n/g8';
import { useAnnounce } from '../../src/g8/ui';
import { hhmm, KButton, KI, KMessage, KPanel, KPill, KScreen, Tone, toneColors, useKit , usePoll } from '../../src/g7/kit';
import { getActiveIncident, getCasualties, getIncident, standDownIncident, type Casualty, type Incident } from '../../src/g8/api';

// Tones follow the web's TriageTag::tone(): immediate=emergency, delayed=urgent, minimal=success, expectant/dead=neutral.
const TAGS = ['immediate', 'delayed', 'minimal', 'expectant', 'dead'] as const;
const tagTone = (tag: string | null): Tone => (tag === 'immediate' ? 'danger' : tag === 'delayed' ? 'warning' : tag === 'minimal' ? 'success' : 'neutral');
const COLS = [1, 2, 1.2, 2];

export default function AdminIncident() {
  const t = useT();
  const a = t.adm;
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string }>();
  const k = useKit(true);
  const announce = useAnnounce();
  const { width } = useWindowDimensions();
  const tablet = width >= 768;
  const [incident, setIncident] = useState<Incident | null | undefined>(undefined);
  const [list, setList] = useState<Casualty[]>([]);
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [now, setNow] = useState(() => Date.now());

  const load = useCallback(async () => {
    try {
      // ?id= opens a past incident from the history screen; without it, the active one.
      const i = params.id ? await getIncident(params.id) : await getActiveIncident();
      setIncident(i);
      setList(i ? await getCasualties(i.id) : []);
      setNow(Date.now());
    } catch { setMsg({ text: t.loadError, error: true }); }
  }, [t.loadError, params.id]);
  usePoll(load, 20_000);

  const standDown = async () => {
    if (!incident) return;
    setBusy(true);
    try {
      await standDownIncident(incident.id);
      announce(a.stoodDown);
      setMsg({ text: a.stoodDown });
      setConfirm(false);
      await load();
    } catch (e) { setMsg({ text: e instanceof Error ? e.message : t.loadError, error: true }); }
    finally { setBusy(false); }
  };

  const who = (c: Casualty) => {
    if (c.patient?.full_name) return `${c.patient.full_name}${c.estimated_age != null ? `, ${c.estimated_age} ${a.y}` : ''}`;
    const sex = c.sex === 'male' ? a.male : c.sex === 'female' ? a.female : '';
    return [a.unknown, sex, c.estimated_age != null ? `~${c.estimated_age} ${a.y}` : null].filter(Boolean).join(' ');
  };
  const dest = (c: Casualty) => [c.disposition ? a.dispositions[c.disposition] ?? c.disposition : null, c.disposition_detail].filter(Boolean).join(' · ') || '—';

  if (incident === null) {
    return (
      <KScreen dark label={t.massCasualty}>
        {msg && <KMessage k={k} text={msg.text} error={msg.error} />}
        <KPanel k={k}><AppText variant="headline" accessibilityRole="header" color={k.text}>{a.noIncident}</AppText></KPanel>
        <KButton k={k} kind="ghost" icon={KI.back} label={a.back} onPress={() => router.push('/(staff)/admin' as never)} />
      </KScreen>
    );
  }
  if (!incident) return <KScreen dark label={t.massCasualty}><AppText color={k.muted}>{t.loading}</AppText></KScreen>;

  const mins = incident.declared_at ? Math.max(0, Math.round((now - new Date(incident.declared_at).getTime()) / 60000)) : null;
  const counts = incident.counts ?? {};
  const bad = toneColors(k, 'danger');
  const tiles = [...((counts.untriaged ?? 0) > 0 ? (['untriaged'] as const) : []), ...TAGS];

  return (
    <KScreen dark label={t.massCasualty}>
      <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: space(3.5), backgroundColor: k.panel, borderWidth: k.hc ? 3 : 1.5, borderColor: k.hc ? '#000000' : bad.fg, borderRadius: radius.card, paddingHorizontal: space(4.5), paddingVertical: space(3.5) }}>
        <View style={{ paddingHorizontal: space(3), paddingVertical: space(1.5), borderRadius: 10, backgroundColor: k.hc ? '#FFFFFF' : bad.bg, borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
          <AppText variant="caption" weight="bold" color={k.hc ? '#000000' : bad.fg}>{a.activeFor}{mins !== null ? ` · ${mins} ${a.min}` : ''}</AppText>
        </View>
        <View style={{ flex: 1, minWidth: 220 }}>
          <AppText variant="headline" weight="bold" accessibilityRole="header" color={k.text}>{[incident.name, incident.location].filter(Boolean).join(' · ')}</AppText>
          <AppText variant="caption" weight="regular" color={k.muted}>
            {[incident.declared_at ? `${a.declaredAt} ${hhmm(incident.declared_at)}` : null, incident.reference, incident.expected_casualties != null ? `${incident.expected_casualties} ${a.expected}` : null].filter(Boolean).join(' · ')}
          </AppText>
        </View>
        {!confirm && <KButton k={k} kind="light" label={a.standDown} height={46} onPress={() => setConfirm(true)} />}
      </View>
      {confirm && (
        <KPanel k={k}>
          <AppText weight="bold" accessibilityRole="alert" color={k.text}>{a.standDownConfirm}</AppText>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <KButton k={k} kind="ghost" label={a.cancel} onPress={() => setConfirm(false)} disabled={busy} />
            <KButton k={k} kind="light" label={a.yesStandDown} onPress={standDown} loading={busy} disabled={busy} />
          </View>
        </KPanel>
      )}
      {msg && <KMessage k={k} text={msg.text} error={msg.error} />}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(3) }}>
        {tiles.map((tag) => (
          <View key={tag} accessible accessibilityLabel={`${a.tags[tag]}: ${counts[tag] ?? 0}`} style={{ flexGrow: 1, flexBasis: tablet ? 150 : 140, backgroundColor: k.panel, borderWidth: k.hc ? 2 : 0, borderColor: '#000000', borderRadius: radius.card, padding: space(3.5), gap: space(1.5) }}>
            <KPill k={k} tone={tag === 'untriaged' ? 'primary' : tagTone(tag)} label={a.tags[tag]} />
            <AppText variant="display" color={k.text} style={{ fontSize: 36 }}>{counts[tag] ?? 0}</AppText>
          </View>
        ))}
      </View>

      <View style={{ backgroundColor: k.panel, borderRadius: radius.hero - 2, overflow: 'hidden', borderWidth: k.hc ? 2 : 0, borderColor: '#000000' }}>
        {tablet && (
          <View style={{ flexDirection: 'row', paddingHorizontal: space(4.5), paddingVertical: space(3), backgroundColor: k.hc ? '#FFFFFF' : k.p.imperial }}>
            {[a.colTag, a.colCasualty, a.colCategory, a.colDestination].map((h, i) => (
              <AppText key={h} variant="caption" weight="bold" color={k.soft} style={{ flex: COLS[i], letterSpacing: 0.8, textTransform: 'uppercase' }}>{h}</AppText>
            ))}
          </View>
        )}
        {list.length === 0 && <AppText color={k.muted} style={{ padding: space(4.5) }}>{a.noCasualties}</AppText>}
        {list.map((c, idx) => {
          const cat = c.tag ? a.tags[c.tag] : a.tags.untriaged;
          const label = `${c.tag_number ?? ''}, ${who(c)}, ${cat}, ${dest(c)}`;
          return tablet ? (
            <View key={String(c.id)} accessible accessibilityLabel={label} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: space(4.5), paddingVertical: space(3), borderTopWidth: idx === 0 ? 0 : 1, borderColor: k.hc ? '#000000' : k.p.imperial }}>
              <AppText weight="bold" color={k.accent} style={{ flex: COLS[0], fontSize: 15 }} mono>{c.tag_number ?? '—'}</AppText>
              <AppText color={k.text} style={{ flex: COLS[1], fontSize: 15 }}>{who(c)}</AppText>
              <View style={{ flex: COLS[2] }}><KPill k={k} tone={c.tag ? tagTone(c.tag) : 'primary'} label={cat} /></View>
              <AppText color={k.muted} style={{ flex: COLS[3], fontSize: 15 }}>{dest(c)}</AppText>
            </View>
          ) : (
            <View key={String(c.id)} accessible accessibilityLabel={label} style={{ padding: space(4), gap: space(1.5), borderTopWidth: idx === 0 ? 0 : 1, borderColor: k.hc ? '#000000' : k.p.imperial }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText weight="bold" color={k.accent} mono>{c.tag_number ?? '—'}</AppText>
                <KPill k={k} tone={c.tag ? tagTone(c.tag) : 'primary'} label={cat} />
              </View>
              <AppText color={k.text}>{who(c)}</AppText>
              <AppText variant="secondary" color={k.muted}>{dest(c)}</AppText>
            </View>
          );
        })}
      </View>
      <KButton k={k} kind="ghost" icon={KI.back} label={a.back} onPress={() => router.push('/(staff)/admin' as never)} />
    </KScreen>
  );
}
