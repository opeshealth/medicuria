/**
 * Blood bank laboratory worklist (M15), as the web /workforce/blood-bank screens: stock by group (AVAILABLE units), results waiting for the
 * second check, reserved units to issue, issued units not yet started, returned units to review.
 * GET operations/M15/units?state=…, lab-results, policy-status.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { listLabResults, listUnits, getPolicyStatus, shortRecord, stockByGroup, UUID, type LabResult, type PolicyStatus, type Unit } from '../../src/bloodBank/api';
import { bbError, useBbT } from '../../src/bloodBank/i18n';
import { usePatientNumbers } from '../../src/reception/numbers';
import { productName } from '../../src/drawn/wire/lab/blood';
import { showDate, showDateTime } from '../../src/drawn/wire/util';

export default function BloodBank() {
  const t = useBbT();
  const router = useRouter();
  const { haptic, language } = useA11y();
  const [data, setData] = useState<{ avail: Unit[]; reserved: Unit[]; issued: Unit[]; returned: Unit[]; lab: LabResult[]; policy: PolicyStatus } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [avail, reserved, issued, returned, lab, policy] = await Promise.all([
        listUnits('AVAILABLE'), listUnits('RESERVED'), listUnits('ISSUED'), listUnits('RETURNED'), listLabResults(), getPolicyStatus(),
      ]);
      setData({ avail, reserved, issued, returned, lab, policy }); setError(null);
    } catch (e) { setError(bbError(t, e)); }
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const no = usePatientNumbers(data ? [...data.avail, ...data.reserved, ...data.issued, ...data.returned].map((u) => u.reservation?.patientRef) : []);
  const open = (u: Unit) => { haptic('tap'); router.push({ pathname: '/(staff)/blood-bank-unit', params: { id: u.unitId } } as never); };
  const openLab = () => { haptic('tap'); router.push('/(staff)/blood-bank-lab' as never); };
  const row = (u: Unit) => (
    <ListRow key={u.unitId} title={`${t.unit} ${u.unitRef} · ${productName(u.productCode, language)} · ${u.groupCode}`}
      subtitle={u.reservation ? `${t.reservedFor}: ${t.patient} ${no(u.reservation.patientRef)} · ${UUID.test(u.reservation.requestRef) ? shortRecord(u.reservation.requestRef) : u.reservation.requestRef}` : null}
      leading={u.expired ? <Badge tone="danger" label={t.expired} /> : null}
      values={[{ label: t.expires, value: showDateTime(u.expiresAt, language), tone: u.expired ? 'danger' : 'normal' }]}
      onPress={() => open(u)} actions={<RowAction label={t.open} icon="arrowRight" onPress={() => open(u)} />} />
  );
  const section = (title: string, list: Unit[], empty: string) => (
    <View style={{ gap: space(2) }}>
      <AppText variant="headline" accessibilityRole="header">{title}</AppText>
      {list.length === 0 ? <StateView kind="empty" message={empty} /> : list.map(row)}
    </View>
  );

  const waiting = data?.lab.filter((r) => r.status === 'RECORDED').length ?? 0;
  const unconfigured = data && (data.policy.compatibilityRules === 0 || data.policy.storageLocations === 0);
  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !data ? <StateView kind="loading" message={t.loading} /> : null}
        {data ? (
          <>
            {unconfigured ? <CriticalAlert headline={t.notConfigured} detail={t.notConfiguredDetail} /> : null}
            <ListRow title={t.labWork} subtitle={waiting === 0 ? t.noLabWork : null}
              leading={waiting > 0 ? <Badge tone="warning" label={String(waiting)} /> : null}
              onPress={openLab} actions={<RowAction label={t.labWorkOpen} icon="flask" tone={waiting > 0 ? 'primary' : 'secondary'} onPress={openLab} />} />
            <AppText variant="caption">{language === 'fr' ? 'Les demandes des services sont à la page « Demandes de sang ».' : 'Requests from the wards are on the page “Blood requests”.'}</AppText>

            <AppText variant="headline" accessibilityRole="header">{t.stock}</AppText>
            {data.avail.length === 0 ? <StateView kind="empty" message={t.stockNone} /> : stockByGroup(data.avail).map((s) => (
              <ListRow key={`${s.groupCode}|${s.productCode}`} title={`${s.groupCode} · ${productName(s.productCode, language)}`}
                leading={<Badge tone={s.usable === 0 ? 'danger' : 'neutral'} label={String(s.usable)} accessibilityLabel={`${t.usable} ${s.usable}`} />}
                values={[
                  { label: t.usable, value: String(s.usable), tone: s.usable === 0 ? 'danger' : 'normal' },
                  { label: t.expiredCount, value: String(s.expired), tone: s.expired > 0 ? 'warning' : 'normal' },
                  { label: t.soonest, value: showDate(s.soonest, language) || t.none },
                ]} />
            ))}

            {section(t.toIssue, data.reserved, t.noneToIssue)}
            {section(t.toReview, data.returned, t.noneToReview)}
            {section(t.issued, data.issued, t.noneIssued)}
            {section(t.toReserve, data.avail, t.stockNone)}
          </>
        ) : null}
      </ScrollView>
    </Screen>
  );
}
