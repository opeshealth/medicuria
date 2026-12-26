/** Admitted patients per ward with their diet, for the dietitian. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { getWorklist, type WorkRow } from '../../src/nutrition/api';
import { codeList, nutError, useNutT, word } from '../../src/nutrition/i18n';

/** Dietitian worklist (M26-S01): admitted patients per ward with diet order, allergies, fasting and exceptions. GET nutrition/worklist. */
export default function DietList() {
  const t = useNutT();
  const router = useRouter();
  const { haptic } = useA11y();
  const [rows, setRows] = useState<WorkRow[] | null>(null);
  const [ward, setWard] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const p = await getWorklist(); setRows(p.items); setError(null); } catch (e) { setError(nutError(t, e)); }
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const wards = useMemo(() => [...new Set((rows ?? []).map((r) => r.wardCode).filter((w): w is string => !!w))].sort(), [rows]);
  const shown = (rows ?? []).filter((r) => !ward || r.wardCode === ward);
  const open = (r: WorkRow) => { haptic('tap'); router.push({ pathname: '/(staff)/diet-patient', params: { patient: r.patientRef } } as never); };

  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.dietTitle}</AppText>
        <AppText variant="secondary">{t.assessmentNone}</AppText>
        {wards.length > 0 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <RowAction label={t.allWards} icon="filter" tone={ward === null ? 'primary' : 'secondary'} onPress={() => setWard(null)} />
            {wards.map((w) => <RowAction key={w} label={`${t.ward} ${w}`} icon="filter" tone={ward === w ? 'primary' : 'secondary'} onPress={() => setWard(w)} />)}
          </View>
        ) : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !rows ? <StateView kind="loading" message={t.loading} /> : null}
        {rows && shown.length === 0 ? <StateView kind="empty" message={t.noPatients} /> : null}
        {shown.map((r) => {
          const allergies = [...(r.allergyWords ?? []), ...(r.allergenCodes ?? []).map((c) => codeList(t, [c]))];
          return (
            <ListRow key={r.patientRef} title={r.patientLabel ?? t.patient} subtitle={`${t.ward} ${r.wardCode ?? '—'} · ${t.bed} ${r.bedCode ?? '—'}`}
              leading={r.exceptions.length ? <Badge tone="warning" label={t.exceptions} /> : null}
              values={[
                { label: t.diet, value: r.orderId ? `${word(t, r.dietCategory)} · ${word(t, r.texture)}` : t.noOrder, tone: r.orderId ? 'normal' : 'warning' },
                { label: t.order, value: word(t, r.orderStatus) },
                { label: t.allergies, value: allergies.length ? allergies.join(', ') : r.noKnownAllergies ? t.nka : t.allergyUnknown, tone: allergies.length ? 'danger' : r.noKnownAllergies ? 'normal' : 'warning' },
                ...(r.fastingReason ? [{ label: t.fasting, value: codeList(t, [r.fastingReason]), tone: 'warning' as const }] : []),
              ]}
              onPress={() => open(r)}
              actions={<RowAction label={t.open} icon="arrowRight" onPress={() => open(r)} />}>
              {r.exceptions.length ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(1) }}>
                  {r.exceptions.map((c) => <Badge key={c} tone="warning" label={word(t, c)} />)}
                </View>
              ) : null}
            </ListRow>
          );
        })}
      </ScrollView>
    </Screen>
  );
}
