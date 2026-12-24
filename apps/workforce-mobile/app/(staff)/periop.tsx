/** Operations going on now. */
import React, { useCallback, useEffect, useState } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, Badge, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { people, words, type People } from '../../src/drawn/wire/doctor/common';
import { patientLine } from '../../src/ward/i18n';
import { getConfig, listCases, type CaseRow, type ConfigRow } from '../../src/theatre/api';
import { theatreError, useTheatreT } from '../../src/theatre/i18n';
import { usePeriopT } from '../../src/periop/i18n';

/** Operations in progress (state IN_PROCEDURE), for the anaesthetist and the scrub / circulating nurse. GET operations/M14/cases?state=IN_PROCEDURE (m14:read). */
export default function PeriopNow() {
  const t = useTheatreT();
  const p = usePeriopT();
  const router = useRouter();
  const { haptic, language } = useA11y();
  const canRead = useCan(P.theatreRead);
  const [rows, setRows] = useState<CaseRow[] | null>(null);
  const [config, setConfig] = useState<ConfigRow[]>([]);
  const [who, setWho] = useState<People | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const list = await listCases({ state: 'IN_PROCEDURE' });
      // The operations still show when the names or the procedure words cannot be read.
      const [names, cfg] = await Promise.all([people(list.map((c) => c.patientRef), { desk: 'theatre', lang: language, userId: '' }).catch(() => null), getConfig().catch(() => null)]);
      setWho(() => names); if (cfg) setConfig(cfg);
      setRows(list); setError(null);
    } catch (e) { setError(theatreError(t, e)); }
  }, [t, language]);
  useEffect(() => {
    if (!canRead) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load, canRead]);

  const label = (kind: string, code: string | null) => { const x = config.find((y) => y.kind === kind && y.code === code); return x ? (language === 'fr' ? x.labelFr : x.labelEn) : words(code); };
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
          <ListRow key={c.caseId} title={patientLine(who, c.patientRef, { desk: 'theatre', lang: language, userId: '' })} subtitle={label('PROCEDURE', c.procedureCode)}
            leading={c.priority === 'EMERGENCY' ? <Badge tone="danger" label={t.priorities.EMERGENCY} /> : null}
            values={[{ label: t.room, value: label('ROOM', c.roomCode) || '—' }, { label: t.laterality, value: t.lateralities[c.laterality] ?? c.laterality }]}
            onPress={() => open(c)}
            actions={<RowAction label={p.open} icon="arrowRight" onPress={() => open(c)} />} />
        ))}
      </ScrollView>
    </Screen>
  );
}
