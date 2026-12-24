/**
 * Staff attendance (every office desk): one line per person for the month, then that person's figures.
 * It has a page of its own because the drawing puts example people among the filter buttons; here only people the hospital returned are named.
 */
import React, { useState } from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText, StateView } from '../../../components';
import { useA11y } from '../../../a11y/A11yProvider';
import { space } from '../../../theme';
import { iconFor } from '../../icons';
import { useLayout } from '../../layout';
import { Chips, Facts, Note, RecordRow, SearchBox } from '../../parts';
import { ButtonGrid, Card, PageHead } from '../../ui';
import { useLoad } from '../../useLoad';
import type { Ctx } from '../../wire/types';
import { hours, monthOf, monthRow, personRow, readMonth, readWork, type Person } from '../../wire/office/attendance';
import { rememberRow } from '../../wire/rows';
import { fold, showAs } from '../../wire/util';

const PAGE = 50;

/** The month of one member of staff. */
function One({ p, month, ctx, onClose }: { p: Person; month: string; ctx: Ctx; onClose?: () => void }) {
  const { palette } = useA11y();
  const fr = ctx.lang === 'fr';
  const router = useRouter();
  const work = useLoad(`work:${p.id}:${month}`, () => readWork(p.id, month), fr);
  const x = work.data?.totals, num = (k: string) => Number(x?.[k] ?? 0);
  const print = () => { const row = personRow(p, month); rememberRow(row); router.push({ pathname: '/(staff)/desk/doc', params: { screen: 'w-attendance-all', a: 'Print this person', of: 'record', row: row.id } } as never); };
  return (
    <Card>
      <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy} style={{ fontSize: 18 }}>{p.name}</AppText>
      <AppText variant="secondary" color={palette.slate}>{p.number}</AppText>
      {work.loading && !x ? <StateView kind="loading" /> : null}
      {work.error && !x ? <StateView kind="error" message={work.error} onRetry={work.reload} /> : null}
      {x ? (
        <Facts facts={[
          ['Hours planned|Heures prévues', hours(num('minutesPlanned'))], ['Hours worked|Heures travaillées', hours(num('minutesWorked'))], ['Late arrivals|Retards', num('lateArrivals')],
          ['Shifts without a clock record|Gardes sans pointage', num('shiftsWithoutClockRecord')], ['Clock records without a time out|Pointages sans sortie', num('clockRecordsOpen')], ['Absences recorded|Absences enregistrées', num('absencesRecorded')], ['Days of leave|Jours de congé', num('leaveDays')],
        ]} />
      ) : null}
      <ButtonGrid items={[
        { label: fr ? 'Imprimer ce relevé' : 'Print this statement', icon: 'records', disabled: !x, onPress: print },
        ...(onClose ? [{ label: fr ? 'Retour' : 'Back', icon: 'list' as const, onPress: onClose }] : []),
      ]} />
    </Card>
  );
}

/** Attendance of all staff, for human resources. */
export function AttendanceAll({ ctx, title }: { ctx: Ctx; title: string }) {
  const { palette } = useA11y();
  const fr = ctx.lang === 'fr';
  const router = useRouter();
  const { wide } = useLayout();
  const [back, setBack] = useState(0);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const month = monthOf(back);
  const list = useLoad(`attendance:${month}`, () => readMonth(month), fr);
  const people = list.data?.people ?? [];
  const printMonth = () => { const r = monthRow(month); rememberRow(r); router.push({ pathname: '/(staff)/desk/doc', params: { screen: 'w-attendance-all', a: 'Month attendance', of: 'record', row: r.id } } as never); };
  const toCheck = (p: Person) => p.open + p.disputed > 0;
  const hits = people.filter((p) => (filter === 'check' ? toCheck(p) : filter === 'waiting' ? p.waiting > 0 : true) && fold(`${p.name} ${p.number}`).includes(fold(q.trim())));
  const opened = people.find((p) => p.id === openId) ?? null;
  const one = opened ? <One key={opened.id} p={opened} month={month} ctx={ctx} onClose={wide ? undefined : () => setOpenId(null)} /> : null;
  const when = showAs(`${month}-15`, { month: 'long', year: 'numeric' }, fr ? 'fr' : 'en');
  const head = <PageHead icon={iconFor('Attendance')} title={title} sub={when} count={list.data ? people.length : undefined} />;
  if (one && !wide) return <>{head}{one}</>;

  const rows = (
    <View style={{ gap: space(3) }}>
      <SearchBox value={q} onChange={(v) => { setQ(v); setLimit(PAGE); }} label={fr ? 'Nom ou matricule' : 'Name or staff number'} />
      <Chips value={filter} onChange={(k) => { setFilter(k); setLimit(PAGE); }} items={[
        { key: 'all', label: fr ? 'Tous' : 'All', count: people.length }, { key: 'check', label: fr ? 'À vérifier' : 'To check', count: people.filter(toCheck).length },
        { key: 'waiting', label: fr ? 'Heures à valider' : 'Hours to approve', count: people.filter((p) => p.waiting > 0).length },
      ]} />
      {list.data && !list.data.all ? <Note tone="warn" text={fr ? 'Ce mois compte plus de 1000 pointages : seuls les plus récents sont comptés.' : 'This month has more than 1000 clock records: only the latest are counted.'} /> : null}
      {list.error ? (list.data ? <Note tone="warn" text={list.error} /> : <StateView kind="error" message={list.error} onRetry={list.reload} />) : null}
      {list.loading && !list.data ? <StateView kind="loading" /> : null}
      {list.data && !hits.length ? <StateView kind="empty" message={fr ? 'Aucun pointage dans cette liste.' : 'No clock record in this list.'} /> : null}
      <View accessibilityRole="list" style={{ gap: space(2) }}>
        {hits.slice(0, limit).map((p) => (
          <RecordRow key={p.id} selected={wide && p.id === openId} onPress={() => setOpenId(p.id)} row={{
            id: p.id, title: p.name, sub: `${p.number} · ${p.days} ${fr ? 'jours' : 'days'} · ${hours(p.minutes)}`,
            status: toCheck(p) ? { label: 'To check|À vérifier', tone: 'warn' } : p.waiting ? { label: 'Hours to approve|Heures à valider', tone: 'info' } : { label: 'Complete|Complet', tone: 'ok' },
          }} />
        ))}
      </View>
      {hits.length > limit ? <ButtonGrid items={[{ label: fr ? 'Afficher la suite' : 'Show more', icon: 'list', onPress: () => setLimit((n) => n + PAGE) }]} /> : null}
    </View>
  );
  return (
    <>
      {head}
      <ButtonGrid wide items={[
        { label: back ? (fr ? 'Ce mois' : 'This month') : fr ? 'Mois précédent' : 'Last month', icon: 'calendar', onPress: () => { setBack(back ? 0 : 1); setOpenId(null); } },
        { label: fr ? 'Imprimer le mois' : 'Print the month', icon: 'records', disabled: !people.length, onPress: printMonth },
        { label: list.loading ? (fr ? 'Mise à jour…' : 'Updating…') : fr ? 'Actualiser' : 'Refresh', icon: 'refresh', disabled: list.loading, onPress: list.reload },
      ]} />
      <Note tone="info" text={fr ? 'Ouvrez une personne pour voir ses retards et ses gardes sans pointage. Le système ne calcule pas encore les heures dues pour tout l’hôpital.' : 'Open a person to see late arrivals and shifts without a clock record. The system does not work out hours owed for the whole hospital yet.'} />
      {wide ? (
        <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>{rows}</View>
          <View style={{ flex: 1.2, minWidth: 0 }}>{one ?? <Card><AppText center color={palette.slate}>{fr ? 'Choisissez une personne pour voir son mois.' : 'Choose a person to see their month.'}</AppText></Card>}</View>
        </View>
      ) : rows}
    </>
  );
}
