import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, Button, Card, Screen } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { minTarget, space } from '../../src/theme';
import { getWardPatients, tewsTone, type WardAdmission } from '../../src/ward/api';
import { useWardT } from '../../src/ward/i18n';

/** Nurse ward list: each admitted patient with latest TEWS and doses due; tap to open the ward patient screen. */
export default function WardPatients() {
  const t = useWardT();
  const router = useRouter();
  const { palette, haptic } = useA11y();
  const [rows, setRows] = useState<WardAdmission[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setRows(await getWardPatients()); setError(null); } catch { setError(t.loadError); }
  }, [t.loadError]);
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
        {!rows && !error ? <AppText>{t.loading}</AppText> : null}
        {rows?.length === 0 ? <AppText>{t.noPatients}</AppText> : null}
        {rows?.map((a) => {
          const obs = a.latest_observation;
          const label = `${a.patient.full_name ?? ''}, ${a.ward?.name ?? ''} ${t.bed} ${a.bed?.label ?? '-'}, ${obs ? `${t.tews} ${obs.tews_score}` : t.noObs}, ${a.doses_due ?? 0} ${t.dosesDue}`;
          return (
            <Pressable key={a.id} accessibilityRole="button" accessibilityLabel={label}
              onPress={() => { haptic('tap'); router.push({ pathname: '/(staff)/ward/[id]', params: { id: String(a.id) } } as never); }}
              style={{ minHeight: minTarget }}>
              <Card>
                <AppText weight="bold">{a.patient.full_name}</AppText>
                <AppText color={palette.slate}>{a.ward?.name} · {t.bed} {a.bed?.label ?? '—'}</AppText>
                <AppText variant="secondary">{a.reason}</AppText>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2), marginTop: space(2) }}>
                  <Badge tone={tewsTone(obs?.tews_colour)} label={obs ? `${t.tews} ${obs.tews_score}` : t.noObs} />
                  <Badge tone={a.doses_overdue ? 'danger' : 'neutral'} label={`${a.doses_due ?? 0} ${t.dosesDue}${a.doses_overdue ? ` · ${a.doses_overdue} ${t.overdue}` : ''}`} />
                  {a.pregnancy ? <Badge tone="primary" label={`${t.pregnant} ${a.pregnancy.gestation_label}`} /> : null}
                </View>
              </Card>
            </Pressable>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
