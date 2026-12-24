import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, CriticalAlert, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { getWardPatients, type WardAdmission } from '../../src/ward/api';
import { getOpenReactions, listUnits, type OpenReaction, type Unit } from '../../src/transfusion/api';
import { txError, useTxT } from '../../src/transfusion/i18n';
import { usePatientNumbers } from '../../src/reception/numbers';
import { productName } from '../../src/drawn/wire/lab/blood';
import { usePatientLines } from '../../src/ward/names';

/**
 * Bedside transfusion worklist (M15-S05 / M15-S06): units issued and waiting for the two bedside checks, transfusions running, and open
 * reactions waiting for a doctor. GET operations/M15/units?state=ISSUED|ADMINISTERED and operations/M15/open-reactions.
 */
export default function TransfusionList() {
  const t = useTxT();
  const router = useRouter();
  const { haptic, language } = useA11y();
  const canReview = useCan(P.bloodReactionReview);
  const [issued, setIssued] = useState<Unit[] | null>(null);
  const [running, setRunning] = useState<Unit[] | null>(null);
  const [reactions, setReactions] = useState<OpenReaction[] | null>(null);
  const [beds, setBeds] = useState<WardAdmission[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all([listUnits('ISSUED'), listUnits('ADMINISTERED'), getOpenReactions()]);
      setIssued(a); setRunning(b); setReactions(c); setError(null);
    } catch (e) { setError(txError(t, e)); }
    getWardPatients().then(setBeds, () => setBeds([])); // only labels the bed; a unit stays listed without it
  }, [t]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const patients = [...(reactions ?? []).map((r) => r.patientRef), ...[...(issued ?? []), ...(running ?? [])].map((u) => u.reservation?.patientRef)];
  const no = usePatientNumbers(patients), who = usePatientLines(patients);
  const where = (patient?: string | null) => {
    if (!patient) return t.patientUnknown;
    const bed = beds.find((b) => b.patientId === patient.toLowerCase());
    return `${who(patient) || t.patient} · ${no(patient)}${bed ? ` · ${bed.ward?.name ?? ''} · ${t.bed} ${bed.bed?.label ?? '—'}` : ''}`;
  };
  const open = (u: { unitId: string }) => { haptic('tap'); router.push({ pathname: '/(staff)/transfusion-unit', params: { id: u.unitId } } as never); };

  const row = (u: Unit) => (
    <ListRow key={u.unitId} title={`${t.unit} ${u.unitRef} · ${productName(u.productCode, language)} · ${u.groupCode}`} subtitle={where(u.reservation?.patientRef)}
      leading={u.reservation?.reactionOpen ? <Badge tone="danger" label={t.reactionOpenShort} />
        : u.expired ? <Badge tone="danger" label={t.expired} />
        : u.state === 'ISSUED' ? <Badge tone="neutral" label={`${u.reservation?.bedsideChecksPassed ?? 0}/2`} accessibilityLabel={`${t.checks} ${u.reservation?.bedsideChecksPassed ?? 0}/2`} /> : null}
      onPress={() => open(u)}
      actions={<RowAction label={t.open} icon="arrowRight" onPress={() => open(u)} />} />
  );

  const loading = !error && (!issued || !running || !reactions);
  return (
    <Screen scroll={false}>
      <ScrollView contentContainerStyle={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {loading ? <StateView kind="loading" message={t.loading} /> : null}

        {reactions && reactions.length > 0 ? (
          <View style={{ gap: space(2) }}>
            <CriticalAlert headline={`${t.openReactions}: ${reactions.length}`} detail={canReview ? null : t.reactionOpen} />
            {reactions.map((r) => (
              <ListRow key={r.unitId} title={`${t.unit} ${r.unitRef} · ${productName(r.productCode, language)} · ${r.groupCode}`} subtitle={where(r.patientRef)}
                values={[
                  { label: t.category, value: r.category ? (t.categories[r.category] ?? r.category) : '—', tone: 'danger' },
                  { label: t.severity, value: r.severity ? (t.severities[r.severity] ?? r.severity) : '—', tone: 'danger' },
                ]}
                onPress={() => open(r)}
                actions={<RowAction label={canReview ? t.review : t.open} icon={canReview ? 'stethoscope' : 'arrowRight'} tone={canReview ? 'danger' : 'secondary'} onPress={() => open(r)} />} />
            ))}
          </View>
        ) : null}

        {issued ? <AppText variant="headline" accessibilityRole="header">{t.toVerify}</AppText> : null}
        {issued?.length === 0 ? <StateView kind="empty" message={t.noneToVerify} /> : null}
        {issued?.map(row)}

        {running ? <AppText variant="headline" accessibilityRole="header">{t.running}</AppText> : null}
        {running?.length === 0 ? <StateView kind="empty" message={t.noneRunning} /> : null}
        {running?.map(row)}
      </ScrollView>
    </Screen>
  );
}
