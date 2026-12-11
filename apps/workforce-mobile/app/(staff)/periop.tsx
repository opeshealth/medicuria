import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { listCases, type CaseRow } from '../../src/theatre/api';
import { theatreError, useTheatreT } from '../../src/theatre/i18n';
import { usePeriopT } from '../../src/periop/i18n';

/** Operations in progress (state IN_PROCEDURE), for the anaesthetist and the scrub / circulating nurse. GET operations/M14/cases?state=IN_PROCEDURE (m14:read). */
export default function PeriopNow() {
  const t = useTheatreT();
  const p = usePeriopT();
  const router = useRouter();
  const { haptic } = useA11y();
  const canRead = useCan(P.theatreRead);
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setRows(await listCases({ state: 'IN_PROCEDURE' })); setError(null); } catch (e) { setError(theatreError(t, e)); }
  }, [t]);
  useEffect(() => {
    if (!canRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load, canRead]);

  const open = (c: CaseRow) => { haptic('tap'); router.push({ pathname: '/(staff)/periop-case', params: { id: c.caseId } } as never); };

  if (!canRead) return <Screen><StateView kind="error" message={t.codes.capability_denied} /></Screen>;
  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{p.title}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !rows ? <StateView kind="loading" message={t.loading} /> : null}
        {rows?.length === 0 ? <StateView kind="empty" message={p.none} /> : null}
        {rows?.map((c) => (
          <ListRow key={c.caseId} title={c.procedureCode} subtitle={`${t.patient} ${c.patientRef}`}
            leading={c.priority === 'EMERGENCY' ? <Badge tone="danger" label={t.priorities.EMERGENCY} /> : null}
            values={[{ label: t.room, value: c.roomCode ?? '—' }, { label: t.laterality, value: t.lateralities[c.laterality] ?? c.laterality }]}
            onPress={() => open(c)}
            actions={<RowAction label={p.open} icon="arrowRight" onPress={() => open(c)} />} />
        ))}
      </ScrollView>
    </Screen>
  );
}
