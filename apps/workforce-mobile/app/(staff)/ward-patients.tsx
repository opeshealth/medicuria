import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { getWardPatientsWithDoses, type WardAdmission } from '../../src/ward/api';
import { useWardT, wardError } from '../../src/ward/i18n';

/**
 * Nurse ward list: each occupied bed with the doses due/overdue from the M09 worklist; tap to open the ward patient screen.
 * No patient names: the bed rows carry ids only and no audited name read exists on this path. No per-row early-warning score: the server
 * computes none and reading every patient's observations here would cost seven calls per bed (shown on the patient screen instead).
 */
export default function WardPatients() {
  const t = useWardT();
  const router = useRouter();
  const { palette, haptic } = useA11y();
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
        <Button label={t.handover} variant="secondary" onPress={() => router.push('/(staff)/handover' as never)} />
        {error ? <><AppText accessibilityRole="alert" color={palette.danger}>{error}</AppText><Button label={t.retry} onPress={load} /></> : null}
        {doseError ? <AppText color={palette.danger}>{t.doseCountsUnavailable} {wardError(t, doseError)}</AppText> : null}
        {!rows && !error ? <AppText>{t.loading}</AppText> : null}
        {rows?.length === 0 ? <AppText>{t.noPatients}</AppText> : null}
        {rows?.map((a) => {
          const doses = a.dosesDue == null ? '' : `${a.dosesDue} ${t.dosesDue}${a.dosesOverdue ? ` · ${a.dosesOverdue} ${t.overdue}` : ''}`;
          const label = `${a.ward?.name ?? ''} ${t.bed} ${a.bed?.label ?? '-'}${doses ? `, ${doses}` : ''}`;
          return (
            <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={label}
              onPress={() => { haptic('tap'); router.push({ pathname: '/(staff)/ward/[id]', params: { id: a.id, patient: a.patientId } } as never); }}
              style={{ minHeight: minTarget }}>
              <Card>
                <AppText weight="bold">{a.ward?.name} · {t.bed} {a.bed?.label ?? '—'}</AppText>
                {a.admittedAt ? <AppText variant="secondary">{t.admitted} {new Date(a.admittedAt).toLocaleString()}</AppText> : null}
                {doses ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(2) }}>
                  <Badge tone={a.dosesOverdue ? 'danger' : 'neutral'} label={doses} />
                </View> : null}
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
