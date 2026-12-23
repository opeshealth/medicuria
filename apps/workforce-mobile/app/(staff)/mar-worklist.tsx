import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, ListRow, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { getWardPatients, getWorklist, type WardAdmission, type Worklist } from '../../src/ward/api';
import { useWardT, wardError } from '../../src/ward/i18n';
import { showTime } from '../../src/drawn/wire/util';

/** Ward nurse home: doses due and overdue in my care scope (GET clinical/medication-administration-worklist). Tap opens the patient's MAR when the bed is known. */
export default function MarWorklist() {
  const t = useWardT();
  const router = useRouter();
  const { haptic, language } = useA11y();
  const [list, setList] = useState<Worklist | null>(null);
  const [beds, setBeds] = useState<WardAdmission[]>([]);
  const [bedsProblem, setBedsProblem] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { setList(await getWorklist(0, 100)); setError(null); } catch (e) { setError(wardError(t, e)); }
    // only used to link a row to its bed; the row stays listed without it, and the page says why it cannot be opened
    getWardPatients().then((b) => { setBeds(b); setBedsProblem(null); }, (e) => setBedsProblem(wardError(t, e)));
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
        <AppText variant="title" accessibilityRole="header">{t.worklist}</AppText>
        {list ? <View style={{ flexDirection: 'row', gap: space(2) }}>
          <Badge tone="neutral" label={`${list.total} ${t.dosesDue}`} />
          {list.overdue ? <Badge tone="danger" label={`${list.overdue} ${t.overdue}`} /> : null}
        </View> : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!list && !error ? <StateView kind="loading" message={t.loading} /> : null}
        {bedsProblem && list?.items.length ? <StateView kind="error" message={`${t.bedsUnread} ${bedsProblem}`} onRetry={load} retryLabel={t.retry} /> : null}
        {list?.items.length === 0 ? <StateView kind="empty" message={t.worklistEmpty} /> : null}
        {list?.items.map((d) => {
          const bed = beds.find((b) => b.patientId === d.patientId.toLowerCase());
          const when = showTime(d.scheduledAt, language);
          const where = bed ? `${bed.ward?.name ?? ''} · ${t.bed} ${bed.bed?.label ?? '—'}` : '';
          return (
            <ListRow key={d.doseId} title={d.medicationDisplay ?? '—'} subtitle={where || null}
              accessibilityLabel={`${d.medicationDisplay ?? ''} ${when} ${d.overdue ? t.overdue : ''} ${where}`}
              leading={<Badge tone={d.overdue ? 'danger' : 'neutral'} label={`${when}${d.overdue ? ` · ${t.overdue}` : ''}`} />}
              onPress={bed ? () => { haptic('tap'); router.push({ pathname: '/(staff)/ward/[id]', params: { id: bed.id, patient: bed.patientId } } as never); } : undefined} />
          );
        })}
        {list && list.total > list.items.length ? <AppText variant="secondary">{t.worklistMore}</AppText> : null}
      </ScrollView>
    </Screen>
  );
}
