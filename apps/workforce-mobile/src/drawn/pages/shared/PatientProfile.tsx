/** Patient profile of a desk that does not treat (drawing 22, "w-patient360"): the name, then one part at a time. Nothing can be changed here. */
import React, { useState } from 'react';
import { AppText, StateView } from '../../../components';
import { View } from 'react-native';
import { useA11y } from '../../../a11y/A11yProvider';
import { space } from '../../../theme';
import { Chips, Facts, Note, Pill } from '../../parts';
import { tr } from '../../spec';
import { Card, NotYourJob, PageHead } from '../../ui';
import { useLoad } from '../../useLoad';
import type { Ctx } from '../../wire/types';
import { recordNo } from '../../wire/shared/common';
import { person, profileTabs } from '../../wire/shared/profile';

export function PatientProfile({ ctx, held, patientId }: { ctx: Ctx; held: readonly string[]; patientId: string }) {
  const { palette } = useA11y();
  const fr = ctx.lang === 'fr';
  const tabs = profileTabs(ctx.desk, held);
  const [key, setKey] = useState('overview');
  const tab = tabs.find((t) => t.key === key) ?? tabs[0];
  const who = useLoad(`profile:${patientId}`, tab ? () => person(patientId) : null, fr);
  const part = useLoad(`profile:${patientId}:${tab?.key}:${ctx.lang}`, tab ? () => tab.load(ctx, patientId) : null, fr);
  if (!tab) return <NotYourJob />;
  const p = part.data, facts = (p?.facts ?? []).filter(([, v]) => v !== null && v !== undefined && v !== '');
  return (
    <View style={{ gap: space(3) }}>
      <PageHead icon="user" title={who.data?.legalName || (fr ? 'Dossier patient' : 'Patient profile')} sub={recordNo(patientId)} />
      {tabs.length > 1 ? <Chips value={tab.key} onChange={setKey} items={tabs.map((t) => ({ key: t.key, label: tr(t.label, ctx.lang) }))} /> : null}
      {part.error ? (p ? <Note tone="warn" text={part.error} /> : <StateView kind="error" message={part.error} onRetry={part.reload} />) : null}
      {part.loading && !p ? <StateView kind="loading" /> : null}
      {p?.alert ? <Note tone="bad" text={tr(p.alert, ctx.lang)} /> : null}
      {facts.length ? <Facts facts={facts} /> : null}
      {p && !facts.length && !p.lines?.length && p.none ? <StateView kind="empty" message={tr(p.none, ctx.lang)} /> : null}
      {p?.lines?.length ? (
        <View accessibilityRole="list" style={{ gap: space(2) }}>
          {p.lines.map((l) => (
            <Card key={l.id}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(3) }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <AppText weight="semibold" color={palette.nightNavy}>{l.title}</AppText>
                  {l.sub ? <AppText variant="secondary" color={palette.slate}>{l.sub}</AppText> : null}
                </View>
                {l.status ? <Pill label={tr(l.status.label, ctx.lang)} tone={l.status.tone} /> : null}
              </View>
            </Card>
          ))}
        </View>
      ) : null}
    </View>
  );
}
