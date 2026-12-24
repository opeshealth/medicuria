/** The doctor's ward round: the admitted patients in their care. */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { currentRequestLanguage } from '../../src/api/client';
import { showDateTime } from '../../src/drawn/wire/util';
import { space } from '../../src/theme';
import { useCan, P } from '../../src/medicuria/permissions';
import { myRound, type RoundRow } from '../../src/round/api';
import { usePatientNumbers } from '../../src/reception/numbers';
import { useRoundT } from '../../src/round/i18n';
import { useWardT, wardError } from '../../src/ward/i18n';
import { usePatientLines } from '../../src/ward/names';

/** Doctor's ward round: admitted visits where I am the responsible doctor or on the care team (server-filtered). */
export default function WardRound() {
  const t = useRoundT();
  const wt = useWardT();
  const router = useRouter();
  const canRead = useCan(P.encounterWorklist);
  const [rows, setRows] = useState<RoundRow[] | null>(null);
  const [more, setMore] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const r = await myRound(); setRows(r.rows); setMore(r.more); setError(null); } catch (e) { setError(wardError(wt, e)); }
  }, [wt]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (canRead) load();
  }, [canRead, load]);

  const no = usePatientNumbers((rows ?? []).map((r) => r.patientId));
  const who = usePatientLines((rows ?? []).map((r) => r.patientId));
  const when = (iso: string | null) => showDateTime(iso, currentRequestLanguage()) || '—';

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        <AppText>{t.note}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {canRead && !rows && !error ? <StateView kind="loading" message={t.loading} /> : null}
        {rows?.length === 0 ? <StateView kind="empty" message={t.empty} /> : null}
        {more ? <AppText>{t.more}</AppText> : null}
        {rows?.map((r) => (
          <ListRow
            key={r.encounterId}
            title={who(r.patientId) || `${t.patient} ${no(r.patientId)}`}
            subtitle={[`${t.patient} ${no(r.patientId)}`, (t as Record<string, string>)[`stage_${r.stage}`] ?? r.stage].join(' · ')}
            values={[
              { label: t.since, value: when(r.startedAt) },
              { label: t.role, value: r.responsibleIsMe ? t.responsible : t.team },
              ...(r.admissionAwaitingApproval ? [{ label: t.stage, value: t.awaitingAdmission, tone: 'warning' as const }] : []),
              ...(r.transferAwaitingAcceptance ? [{ label: t.stage, value: t.awaitingTransfer, tone: 'warning' as const }] : []),
            ]}
            actions={<RowAction label={t.openChart} icon="records" onPress={() => router.push({ pathname: '/(staff)/chart/[patientId]', params: { patientId: r.patientId } } as never)} />}
          />
        ))}
      </ScrollView>
    </Screen>
  );
}
