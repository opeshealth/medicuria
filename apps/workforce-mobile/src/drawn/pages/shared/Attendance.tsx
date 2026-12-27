/** My attendance (drawing 22, "w-attendance"): the month's figures, each day with what the gate recorded, and what I asked to be corrected. */
import React from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../../components';
import { useA11y } from '../../../a11y/A11yProvider';
import { space } from '../../../theme';
import { useModulesOff } from '../../../medicuria/modulesOff';
import { useLayout } from '../../layout';
import { Figures, Note, Pill } from '../../parts';
import { tr } from '../../spec';
import { ButtonGrid, Card, PageHead, Vb } from '../../ui';
import { useLoad } from '../../useLoad';
import { attendance, attendanceRequests } from '../../wire/shared/work';
import type { Ctx } from '../../wire/types';
import { join, showDate } from '../../wire/util';

export function Attendance({ ctx, title }: { ctx: Ctx; title: string }) {
  const { palette } = useA11y();
  const { wide } = useLayout();
  const router = useRouter();
  const gate = !useModulesOff().includes('M24');
  const fr = ctx.lang === 'fr';
  const month = useLoad(`attendance:${ctx.lang}`, () => attendance(ctx), fr);
  const asked = useLoad(`attendance-asked:${ctx.lang}`, () => attendanceRequests(ctx), fr);
  const go = (href: string) => () => router.push(href as never);
  const to = (pathname: string, a: string) => () => router.push({ pathname, params: { screen: 'w-attendance', a, of: 'page' } } as never);
  const heading = (s: string) => <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy}>{tr(s, ctx.lang)}</AppText>;
  const line = (key: string, first: boolean, head: string, sub: string, pill: React.ReactNode) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: space(3), minHeight: 48, borderTopWidth: first ? 0 : 1, borderTopColor: palette.silverMist, paddingVertical: space(2) }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText weight="semibold" color={palette.nightNavy}>{head}</AppText>
        {sub ? <AppText variant="secondary" color={palette.slate}>{sub}</AppText> : null}
      </View>
      {pill}
    </View>
  );
  const problem = (l: { error: string | null; reload: () => void }) => (l.error ? <Note tone="bad" text={l.error}><Vb icon="refresh" label={fr ? 'Réessayer' : 'Try again'} onPress={l.reload} /></Note> : null);

  const days = (
    <Card style={wide ? { flex: 1 } : undefined}>
      {heading('This month, day by day|Ce mois, jour par jour')}
      {month.loading && !month.data ? <ActivityIndicator accessibilityLabel={fr ? 'Chargement' : 'Loading'} /> : null}
      {month.data && !month.data.days.length ? <AppText color={palette.slate}>{fr ? 'Aucune garde ni aucun pointage ce mois.' : 'No shift and no check-in this month.'}</AppText> : null}
      {month.data?.days.map((d, i) => line(d.date, i === 0, showDate(d.date, ctx.lang), join(d.clock, d.late ? `${d.late} ${fr ? 'min de retard' : 'min late'}` : ''), <Pill label={tr(d.state, ctx.lang)} tone={d.tone} />))}
    </Card>
  );
  const requests = (
    <Card style={wide ? { flex: 1 } : undefined}>
      {heading('What I explained|Ce que j’ai expliqué')}
      {problem(asked)}
      {asked.data && !asked.data.length ? <AppText color={palette.slate}>{fr ? 'Rien pour l’instant.' : 'Nothing yet.'}</AppText> : null}
      {asked.data?.map((r, i) => line(r.id, i === 0, showDate(r.workDate, ctx.lang), join(r.reason, r.decisionNote), <Pill label={tr(r.label, ctx.lang)} tone={r.tone} />))}
    </Card>
  );
  return (
    <>
      <PageHead icon="clock" title={title} sub={fr ? 'Horaire, jours faits et heures' : 'Timetable, days worked and hours'} />
      {problem(month)}
      {month.data ? <Figures items={month.data.figures} /> : null}
      <ButtonGrid wide items={[
        ...(gate ? [{ label: fr ? 'Pointer' : 'Check in/out', icon: 'checkIn' as const, go: true, onPress: go('/(staff)/gate-attendance') }] : []),
        { label: fr ? 'Expliquer un jour' : 'Explain a day', icon: 'edit', onPress: to('/(staff)/desk/form', 'Explain a day or a missed badge') },
        { label: fr ? 'Imprimer le relevé' : 'Print statement', icon: 'records', onPress: to('/(staff)/desk/doc', 'Preview and print statement') },
        { label: fr ? 'Mes gardes' : 'My shifts', icon: 'calendar', onPress: go('/(staff)/desk/w-my-shifts') },
      ]} />
      {wide ? <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>{days}{requests}</View> : <>{days}{requests}</>}
      <Note tone="info" text={fr ? 'Proposer de rattraper des heures ne peut pas encore se faire du téléphone. Voyez-le avec votre responsable.' : 'Offering to make up hours cannot be done from the phone yet. Agree it with your manager.'} />
    </>
  );
}
