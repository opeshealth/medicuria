/**
 * Director dashboard: today's facility figures, read-only. Beds and emergency come from clinical statistics (statistics:read),
 * theatre and cash from operations statistics (ops:statistics_read). Labels are the services' own EN/FR indicator names.
 * No cross-module pending-approvals route exists in Medicuria, so no approvals inbox is offered here.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Stack } from 'expo-router';
import { AppText, Card, ListRow, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { SectionTitle } from '../../src/doctor/ui';
import { failText } from '../../src/admin/ui';
import { P, useCan } from '../../src/medicuria/permissions';
import { DIRECTOR_AREAS, readArea, todayPeriod, totals, type StatReport } from '../../src/director/api';
import { useDirectorText } from '../../src/director/text';
import { money } from '../../src/drawn/wire/office/base';
import { showTime } from '../../src/drawn/wire/util';

type Slot = { report: StatReport | null; error: string | null };

export default function Director() {
  const t = useDirectorText();
  const { palette } = useA11y();
  const canClinical = useCan(P.clinicalStatRead);
  const canOps = useCan(P.opsStatRead);
  const [slots, setSlots] = useState<Record<string, Slot> | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const allowed = (service: string) => (service === 'clinical' ? canClinical : canOps);

  const load = useCallback(async () => {
    const { day, zone } = todayPeriod();
    const specs = DIRECTOR_AREAS.filter((s) => (s.service === 'clinical' ? canClinical : canOps));
    const res = await Promise.allSettled(specs.map((s) => readArea(s, day, zone)));
    const next: Record<string, Slot> = {};
    specs.forEach((s, i) => {
      const r = res[i];
      next[s.area] = r.status === 'fulfilled' ? { report: r.value, error: null } : { report: null, error: failText(r.reason, t.lang) };
    });
    setSlots(next);
  }, [canClinical, canOps, t.lang]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canClinical || canOps) void load(); }, [canClinical, canOps, load]);
  const refresh = async () => { setRefreshing(true); await load(); setRefreshing(false); };

  const valueText = (status: string, value: string | null, unit: string, currency?: string) => {
    if (status === 'NOT_APPLICABLE') return t.notApplicable;
    if (status === 'MISSING') return t.missing;
    if (status === 'UNDEFINED' || value == null) return t.undefinedShare;
    if (unit === 'PERCENT') return `${value} %`;
    return currency ? money(value, t.lang, currency) : value;
  };
  const time = (iso: string) => showTime(iso, t.lang);

  return (
    <View style={{ flex: 1, backgroundColor: palette.glacier }}>
      <Stack.Screen options={{ title: t.title }} />
      <ScrollView contentContainerStyle={{ padding: space(4), gap: space(4), paddingBottom: space(8) }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} />}>
        {!canClinical && !canOps ? <StateView kind="error" message={t.noRead} /> : null}
        {(canClinical || canOps) && !slots ? <StateView kind="loading" message={t.loading} /> : null}
        {slots ? <AppText variant="secondary">{t.readOnly}</AppText> : null}
        {slots && DIRECTOR_AREAS.filter((s) => allowed(s.service)).map((s) => {
          const slot = slots[s.area];
          const title = t[s.area as 'inpatient' | 'triage' | 'surgery' | 'finance'];
          const rows = slot?.report ? totals(slot.report, s.keys) : [];
          return (
            <Card key={s.area}>
              <SectionTitle>{slot?.report ? `${title} · ${t.asOf} ${time(slot.report.cutoff)}` : title}</SectionTitle>
              {slot?.error ? <StateView kind="error" message={slot.error} onRetry={() => void load()} retryLabel={t.retry} /> : null}
              {slot?.report && rows.length === 0 ? <StateView kind="empty" message={t.noData} /> : null}
              {rows.map(({ ind, row }) => {
                const label = t.lang === 'fr' ? ind.fr : ind.en;
                const v = valueText(row.status, row.value, ind.unit, row.breakdown.currency);
                return <ListRow key={`${ind.key}|${row.breakdown.currency ?? ''}`} title={label} subtitle={v} accessibilityLabel={`${label}: ${v}`} />;
              })}
            </Card>
          );
        })}
      </ScrollView>
    </View>
  );
}
