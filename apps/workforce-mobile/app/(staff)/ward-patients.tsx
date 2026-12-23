import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, ListRow, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { getWardPatientsWithDoses, type WardAdmission } from '../../src/ward/api';
import { useWardT, wardError } from '../../src/ward/i18n';
import { showDateTime } from '../../src/drawn/wire/util';

/**
 * Nurse ward list: each occupied bed with the doses due/overdue from the M09 worklist; tap to open the ward patient screen.
 * No patient names: the bed rows carry ids only and no audited name read exists on this path. No per-row early-warning score: the server
 * computes none and reading every patient's observations here would cost seven calls per bed (shown on the patient screen instead).
 */
export default function WardPatients() {
  const t = useWardT();
  const router = useRouter();
  const { palette, haptic, language } = useA11y();
  const [rows, setRows] = useState<WardAdmission[] | null>(null);
  const [doseError, setDoseError] = useState<unknown | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const r = await getWardPatientsWithDoses(); setRows(r.rows); setDoseError(r.doseError); setError(null); } catch (e) { setError(wardError(t, e)); }
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.wardPatients}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {doseError ? <AppText color={palette.danger}>{t.doseCountsUnavailable} {wardError(t, doseError)}</AppText> : null}
        {!rows && !error ? <StateView kind="loading" message={t.loading} /> : null}
        {rows?.length === 0 ? <StateView kind="empty" message={t.noPatients} /> : null}
        {rows?.map((a) => {
          const doses = a.dosesDue == null ? '' : `${a.dosesDue} ${t.dosesDue}${a.dosesOverdue ? ` · ${a.dosesOverdue} ${t.overdue}` : ''}`;
          const label = `${a.ward?.name ?? ''} ${t.bed} ${a.bed?.label ?? '-'}${doses ? `, ${doses}` : ''}`;
          return (
            <ListRow key={a.id} accessibilityLabel={label}
              title={`${a.ward?.name ?? ''} · ${t.bed} ${a.bed?.label ?? '—'}`}
              subtitle={a.admittedAt ? `${t.admitted} ${showDateTime(a.admittedAt, language)}` : null}
              onPress={() => { haptic('tap'); router.push({ pathname: '/(staff)/ward/[id]', params: { id: a.id, patient: a.patientId } } as never); }}>
              {doses ? <Badge tone={a.dosesOverdue ? 'danger' : 'neutral'} label={doses} /> : null}
            </ListRow>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
