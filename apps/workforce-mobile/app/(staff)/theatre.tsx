import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { hospitalInstant, hospitalToday, showTime, typedDate } from '../../src/drawn/wire/util';
import { P, useCan } from '../../src/medicuria/permissions';
import { people, words, type People } from '../../src/drawn/wire/doctor/common';
import type { Ctx } from '../../src/drawn/wire/types';
import { patientLine } from '../../src/ward/i18n';
import { getConfig, listCases, needsNewTime, type CaseRow, type ConfigRow } from '../../src/theatre/api';
import { theatreError, useTheatreT } from '../../src/theatre/i18n';

/**
 * Theatre schedule for today (M14-S01 worklist on a phone): cases whose scheduled start is today, plus cases still waiting for a room
 * and time (state PROPOSED). GET operations/M14/cases?from&to and ?state=PROPOSED (m14:read).
 */
export default function TheatreToday() {
  const t = useTheatreT();
  const router = useRouter();
  const { haptic, language } = useA11y();
  const canRead = useCan(P.theatreRead);
  const [today, setToday] = useState<CaseRow[] | null>(null);
  const [unbooked, setUnbooked] = useState<CaseRow[] | null>(null);
  const [config, setConfig] = useState<ConfigRow[]>([]);
  const [who, setWho] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const start = new Date(hospitalInstant(typedDate(hospitalToday()), '00:00')!), end = new Date(start.getTime() + 86_400_000); // the hospital's day, not the phone's
    try {
      const [a, b] = await Promise.all([listCases({ from: start.toISOString(), to: end.toISOString() }), listCases({ state: 'PROPOSED' })]);
      // The rows still show when the names or the procedure words cannot be read; each row then says so.
      const [names, cfg] = await Promise.all([people([...a, ...b].map((c) => c.patientRef), { desk: 'theatre', lang: language, userId: '' }).catch(() => null), getConfig().catch(() => null)]);
      setWho(() => names); if (cfg) setConfig(cfg);
      setToday(a); setUnbooked(b); setError(null);
    } catch (e) { setError(theatreError(t, e)); }
  }, [t, language]);
  useEffect(() => {
    if (!canRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load, canRead]);

  const hhmm = (iso: string | null) => showTime(iso, language) || '—';
  const open = (c: CaseRow) => { haptic('tap'); router.push({ pathname: '/(staff)/theatre/[id]', params: { id: c.caseId } } as never); };

  const ctx: Ctx = { desk: 'theatre', lang: language, userId: '' };
  const label = (kind: string, code: string | null) => { const x = config.find((y) => y.kind === kind && y.code === code); return x ? (language === 'fr' ? x.labelFr : x.labelEn) : words(code); };
  const patient = (c: CaseRow) => patientLine(who, c.patientRef, ctx);

  // An emergency took the room: the old time and room no longer stand until the operation is booked again.
  const row = (c: CaseRow) => { const waits = needsNewTime(c); return (
    <ListRow key={c.caseId} title={patient(c)} subtitle={label('PROCEDURE', c.procedureCode)}
      leading={c.priority === 'EMERGENCY' ? <Badge tone="danger" label={t.priorities.EMERGENCY} /> : c.readinessConfirmed ? <Badge tone="success" label={t.readyShort} /> : null}
      values={[
        { label: t.time, value: waits ? t.needsNewTime : c.scheduledStart ? `${hhmm(c.scheduledStart)}–${hhmm(c.scheduledEnd)}` : '—' },
        { label: t.room, value: waits ? '—' : label('ROOM', c.roomCode) || '—' },
        { label: t.state, value: t.states[c.state] ?? c.state },
        { label: t.signIn, value: c.signIn ? (t.phaseStatuses[c.signIn] ?? c.signIn) : '—', tone: c.signIn === 'COMPLETE' ? 'success' : 'normal' },
      ]}
      onPress={() => open(c)}
      actions={<RowAction label={t.open} icon="arrowRight" onPress={() => open(c)} />} />
  ); };

  if (!canRead) return <Screen><StateView kind="error" message={t.codes.capability_denied} /></Screen>;
  const emergencies = [...(today ?? []), ...(unbooked ?? [])].filter((c) => c.priority === 'EMERGENCY' && !['COMPLETED', 'CANCELLED'].includes(c.state));
  const planned = today?.filter((c) => !needsNewTime(c)), waiting = unbooked ? [...(today?.filter(needsNewTime) ?? []), ...unbooked] : null;
  const loading = !error && (!today || !unbooked);
  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {loading ? <StateView kind="loading" message={t.loading} /> : null}
        {emergencies.length > 0 ? <CriticalAlert headline={`${t.emergencyCase}: ${emergencies.length}`} detail={emergencies.map((c) => `${patient(c)} · ${label('PROCEDURE', c.procedureCode)}`).join('\n')} /> : null}

        {planned ? <AppText variant="headline" accessibilityRole="header">{t.today}</AppText> : null}
        {planned?.length === 0 ? <StateView kind="empty" message={t.noneToday} /> : null}
        {planned?.map(row)}

        {waiting ? <AppText variant="headline" accessibilityRole="header">{t.unbooked}</AppText> : null}
        {waiting?.length === 0 ? <StateView kind="empty" message={t.noneUnbooked} /> : null}
        {waiting?.map(row)}
      </ScrollView>
    </Screen>
  );
}
