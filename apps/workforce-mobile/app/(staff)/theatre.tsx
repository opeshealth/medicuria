import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { listCases, type CaseRow } from '../../src/theatre/api';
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
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const end = new Date(start); end.setDate(end.getDate() + 1);
    try {
      const [a, b] = await Promise.all([listCases({ from: start.toISOString(), to: end.toISOString() }), listCases({ state: 'PROPOSED' })]);
      setToday(a); setUnbooked(b); setError(null);
    } catch (e) { setError(theatreError(t, e)); }
  }, [t]);
  useEffect(() => {
    if (!canRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load, canRead]);

  const hhmm = (iso: string | null) => iso ? new Date(iso).toLocaleTimeString(language === 'fr' ? 'fr-FR' : 'en-GB', { hour: '2-digit', minute: '2-digit' }) : '—';
  const open = (c: CaseRow) => { haptic('tap'); router.push({ pathname: '/(staff)/theatre/[id]', params: { id: c.caseId } } as never); };

  const row = (c: CaseRow) => (
    <ListRow key={c.caseId} title={c.procedureCode} subtitle={`${t.patient} ${c.patientRef}`}
      leading={c.priority === 'EMERGENCY' ? <Badge tone="danger" label={t.priorities.EMERGENCY} /> : c.readinessConfirmed ? <Badge tone="success" label={t.readyShort} /> : null}
      values={[
        { label: t.time, value: c.scheduledStart ? `${hhmm(c.scheduledStart)}–${hhmm(c.scheduledEnd)}` : '—' },
        { label: t.room, value: c.roomCode ?? '—' },
        { label: t.state, value: t.states[c.state] ?? c.state },
        { label: t.signIn, value: c.signIn ? (t.phaseStatuses[c.signIn] ?? c.signIn) : '—', tone: c.signIn === 'COMPLETE' ? 'success' : 'normal' },
      ]}
      onPress={() => open(c)}
      actions={<RowAction label={t.open} icon="arrowRight" onPress={() => open(c)} />} />
  );

  if (!canRead) return <Screen><StateView kind="error" message={t.codes.capability_denied} /></Screen>;
  const emergencies = [...(today ?? []), ...(unbooked ?? [])].filter((c) => c.priority === 'EMERGENCY' && !['COMPLETED', 'CANCELLED'].includes(c.state));
  const loading = !error && (!today || !unbooked);
  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {loading ? <StateView kind="loading" message={t.loading} /> : null}
        {emergencies.length > 0 ? <CriticalAlert headline={`${t.emergencyCase}: ${emergencies.length}`} detail={emergencies.map((c) => `${c.procedureCode} · ${t.patient} ${c.patientRef}`).join('\n')} /> : null}

        {today ? <AppText variant="headline" accessibilityRole="header">{t.today}</AppText> : null}
        {today?.length === 0 ? <StateView kind="empty" message={t.noneToday} /> : null}
        {today?.map(row)}

        {unbooked ? <AppText variant="headline" accessibilityRole="header">{t.unbooked}</AppText> : null}
        {unbooked?.length === 0 ? <StateView kind="empty" message={t.noneUnbooked} /> : null}
        {unbooked?.map(row)}
      </ScrollView>
    </Screen>
  );
}
