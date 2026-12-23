/** The body of a drawn page: figures, filters, search, the list with the opened record, and the page's buttons. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppText, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { buttonsOf, mainButton, en, type Button } from './buttons';
import { iconFor, toneFor } from './icons';
import { useLayout } from './layout';
import { Chips, Facts, Figures, Note, Pill, RecordRow, SearchBox } from './parts';
import { SPEC, tr, type DrawnScreen } from './spec';
import { ButtonGrid, Card, PageHead, SectionTitle, Steps, type VbProps } from './ui';
import { useLoad } from './useLoad';
import { wireOf } from './wire';
import { listOf, rememberList, rememberRow } from './wire/rows';
import type { Ctx, WireRow } from './wire/types';
import { fold, showTime } from './wire/util';

const PAGE = 20;

export function useButtonProps(ctx: Ctx, screen: string, openPage: (id: string) => void) {
  const router = useRouter();
  return (b: Button, row: WireRow | null, main?: Button | null): VbProps => ({
    label: tr(b.label, ctx.lang),
    icon: b.drawn?.icon ?? (b.target.kind === 'form' ? iconFor(b.drawn?.form?.title ?? b.label) : b.target.kind === 'doc' ? 'file' : /^add/i.test(b.key) ? 'plus' : iconFor(b.label)),
    cta: b.drawn?.act != null, go: !!b.drawn?.main || b === main || toneFor(b.label) === 'ok', danger: !!b.drawn?.danger || toneFor(b.label) === 'bad', outlined: toneFor(b.label) === 'warn',
    onPress: () => {
      if (row) rememberRow(row);
      const params = { screen, a: b.key, of: row ? 'record' : 'page', ...(row ? { row: row.id } : {}) };
      if (b.target.kind === 'form') router.push({ pathname: '/(staff)/desk/form', params } as never);
      else if (b.target.kind === 'doc') router.push({ pathname: '/(staff)/desk/doc', params } as never);
      else if (b.target.kind === 'open') router.push(b.target.wire.href(row, ctx) as never);
      else if (b.target.kind === 'page') openPage(b.target.screen);
    },
  });
}

/** Drawn buttons the phone cannot do yet, named once with the reason, so nobody types into a form that goes nowhere. */
function Elsewhere({ buttons, ctx }: { buttons: Button[]; ctx: Ctx }) {
  const { palette } = useA11y();
  const groups = new Map<string, string[]>();
  for (const b of buttons) if (b.target.kind === 'missing') groups.set(b.target.why, [...(groups.get(b.target.why) ?? []), tr(b.label, ctx.lang)]);
  if (!groups.size) return null;
  return (
    <View style={{ gap: space(2) }}>
      {[...groups].map(([why, names]) => (
        <View key={why} style={{ borderTopWidth: 1, borderTopColor: palette.silverMist, paddingTop: space(2), gap: 2 }}>
          <AppText variant="secondary" weight="semibold" color={palette.slate}>{tr(why, ctx.lang)}</AppText>
          <AppText variant="secondary" color={palette.slate}>{names.join(' · ')}</AppText>
        </View>
      ))}
    </View>
  );
}

const usable = (b: Button) => b.target.kind !== 'missing' && b.target.kind !== 'filter';

function Record({ row, ctx, screen, spec, openPage, onClose }: { row: WireRow; ctx: Ctx; screen: string; spec: DrawnScreen; openPage: (id: string) => void; onClose?: () => void }) {
  const { palette } = useA11y();
  const props = useButtonProps(ctx, screen, openPage);
  const buttons = buttonsOf(ctx.desk, screen, spec, 'record', row);
  const able = buttons.filter(usable), papers = able.filter((b) => b.target.kind === 'doc'), steps = able.filter((b) => b.target.kind !== 'doc');
  const fr = ctx.lang === 'fr';
  return (
    <View style={{ gap: 10 }}>
    <Card>
      <View style={{ flexDirection: 'row', gap: space(3), alignItems: 'flex-start' }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <AppText accessibilityRole="header" weight="bold" color={palette.nightNavy} style={{ fontSize: 17, lineHeight: 26 }}>{row.title}</AppText>
          {row.sub ? <AppText color={palette.slate} style={{ fontSize: 13, lineHeight: 20 }}>{row.sub}</AppText> : null}
        </View>
        {row.status ? <Pill large label={tr(row.status.label, ctx.lang)} tone={row.status.tone} /> : null}
      </View>
    </Card>
      {row.facts?.some(([, v]) => v != null && v !== '') ? <><SectionTitle>{fr ? 'Détails' : 'Details'}</SectionTitle><Facts facts={row.facts} /></> : null}
      <ButtonGrid items={steps.map((b) => props(b, row, mainButton(steps)))} />
      {papers.length ? <><SectionTitle>Documents</SectionTitle><ButtonGrid items={papers.map((b) => props(b, row))} /></> : null}
      <Elsewhere buttons={buttons} ctx={ctx} />
      {onClose ? <ButtonGrid items={[{ label: ctx.lang === 'fr' ? 'Retour à la liste' : 'Back to the list', icon: 'list', onPress: onClose }]} /> : null}
    </View>
  );
}

export function ScreenBody({ ctx, screen, spec, title, openPage, work }: { ctx: Ctx; screen: string; spec: DrawnScreen; title: string; openPage: (id: string) => void; work: VbProps | null }) {
  const { palette } = useA11y();
  const fr = ctx.lang === 'fr';
  const { wide } = useLayout();
  const wire = wireOf(ctx.desk, screen);
  const [filter, setFilter] = useState('All');
  const [q, setQ] = useState('');
  const [asked, setAsked] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  const [limit, setLimit] = useState(PAGE);
  const search = wire?.list?.search;
  const min = search?.min ?? 2;
  // A search by the service waits until the person stops typing.
  useEffect(() => { if (!search) return; const h = setTimeout(() => setAsked(q.trim()), 500); return () => clearTimeout(h); }, [q, search]);
  const searching = !!search && asked.length >= min;
  const list = useLoad(`${ctx.desk}:${screen}:${searching ? asked : ''}`, wire?.list ? () => (searching ? search!.load(ctx, asked) : wire.list!.load(ctx)) : null, fr);
  const figures = useLoad(`${ctx.desk}:${screen}:figures`, wire?.figures ? () => wire.figures!(ctx) : null, fr);
  const rows = useMemo(() => list.data ?? [], [list.data]);

  const buttons = buttonsOf(ctx.desk, screen, spec, 'page');
  const props = useButtonProps(ctx, screen, openPage);
  // A drawn tab may carry a sample number ("Available · 2"); the real one is counted below.
  const names = [...spec.tabs, ...buttons.filter((b) => b.target.kind === 'filter').map((b) => b.label)].map((n) => n.replace(/ · \d+(?=\||$)/g, ''));
  const tagged = rows.some((r) => r.tags?.length);
  const filters = tagged ? names.filter((n) => en(n) !== 'All') : [];
  const has = (r: WireRow, k: string) => k === 'All' || !!r.tags?.includes(k);
  const active = filters.some((n) => en(n) === filter) ? filter : 'All';
  const hits = rows.filter((r) => has(r, active) && (search || !q.trim() || fold([r.title, r.sub, r.status && tr(r.status.label, ctx.lang)].filter(Boolean).join(' ')).includes(fold(q.trim()))));
  // "Preview and print this list" prints the lines the person sees: the chosen tab and search, not the whole list.
  const key = `${ctx.desk}:${screen}`;
  if (list.data) rememberList(key, hits);
  const opened = rows.find((r) => r.id === openId) ?? null;
  const single = !!opened && !wide;
  // Only while this page is in front: under an open form the back button belongs to the form.
  useFocusEffect(useCallback(() => {
    if (!single) return;
    const h = BackHandler.addEventListener('hardwareBackPress', () => { setOpenId(null); return true; });
    return () => h.remove();
  }, [single]));

  // The words of the next step on each line: the record's first button.
  const nextStep = (r: WireRow) => { const b = buttonsOf(ctx.desk, screen, spec, 'record', r).find((x) => usable(x) && x.target.kind !== 'doc' && toneFor(x.label) !== 'bad'); return b ? tr(b.label, ctx.lang) : fr ? 'Ouvrir' : 'Open'; };
  const stale = list.error && rows.length ? <Note tone="warn" text={`${list.error} ${list.at ? (fr ? `Liste lue à ${showTime(new Date(list.at).toISOString(), 'fr')}.` : `List read at ${showTime(new Date(list.at).toISOString(), 'en')}.`) : ''}`} /> : null;
  const listPart = !wire?.list ? (spec.listed ? <Note tone="info" text={tr(wire?.noList, ctx.lang) || (fr ? `La liste « ${title} » se consulte sur l’ordinateur de l’hôpital pour l’instant.` : `The "${title}" list is read on the hospital computer for now.`)} /> : null) : (
    <View style={{ gap: space(3) }}>
      {search || list.data ? <SearchBox value={q} onChange={(v) => { setQ(v); setLimit(PAGE); }} onSubmit={() => setAsked(q.trim())} label={search ? tr(search.label, ctx.lang) : fr ? 'Scanner ou chercher' : 'Scan or search'} /> : null}
      {filters.length ? <Chips value={active} onChange={(k) => { setFilter(k); setLimit(PAGE); }}
        items={[{ key: 'All', label: fr ? 'Tous' : 'All', count: rows.length }, ...filters.map((n) => ({ key: en(n), label: tr(n, ctx.lang), count: rows.filter((r) => has(r, en(n))).length }))]} /> : null}
      {list.error ? (rows.length ? stale : <StateView kind="error" message={list.error} onRetry={list.reload} />) : null}
      {list.loading && !list.data ? <StateView kind="loading" /> : null}
      {list.data && !hits.length ? <StateView kind="empty" message={tr(wire.list.empty, ctx.lang) || (fr ? 'Rien dans cette liste.' : 'Nothing in this list.')} /> : null}
      <View accessibilityRole="list" style={{ gap: space(2) }}>
        {hits.slice(0, limit).map((r) => <RecordRow key={r.id} row={r} go={nextStep(r)} selected={wide && r.id === openId} onPress={() => setOpenId(r.id)} />)}
      </View>
      <ButtonGrid items={[
        ...(hits.length > limit ? [{ label: fr ? 'Afficher la suite' : 'Show more', icon: 'list' as const, onPress: () => setLimit((n) => n + PAGE) }] : []),
        { label: list.loading ? (fr ? 'Mise à jour…' : 'Updating…') : fr ? 'Actualiser' : 'Refresh', icon: 'refresh', disabled: list.loading, onPress: list.reload },
      ]} />
    </View>
  );
  const record = opened ? <Record row={opened} ctx={ctx} screen={screen} spec={spec} openPage={openPage} onClose={wide ? undefined : () => setOpenId(null)} /> : null;
  const canPrintList = !!listOf(`${ctx.desk}:${screen}`)?.length || rows.length > 0;
  const main = buttons.filter((b) => usable(b) && !(b.target.kind === 'doc' && !b.target.wire && !canPrintList));

  // The drawing puts the buttons under the list; on a wide screen they stay above it.
  const pageButtons = <ButtonGrid wide items={[...main.map((b) => props(b, null, mainButton(main))), ...(work ? [work] : [])]} />;
  // The head of the page, with the number of lines of the list beside its name.
  const head = (
    <>
      <Steps steps={spec.steps.map((x) => tr(x, ctx.lang))} />
      <PageHead icon={iconFor(spec.title)} title={title} eyebrow={spec.title.startsWith('Print documents|') ? 'Documents' : undefined} count={!single && list.data ? rows.length : undefined} sub={tr(spec.sub, ctx.lang) || tr(SPEC.desks[ctx.desk].name, ctx.lang)} />
    </>
  );
  if (single) return <>{head}{stale}{record}</>;
  return (
    <>
      {head}
      {figures.data ? <Figures items={figures.data} /> : null}
      {figures.error ? <Note tone="warn" text={`${fr ? 'Chiffres' : 'Figures'} : ${figures.error}`} /> : null}
      {wide ? pageButtons : null}
      {wide && wire?.list ? (
        <View style={{ flexDirection: 'row', gap: space(4), alignItems: 'flex-start' }}>
          <View style={{ flex: 1, minWidth: 0 }}>{listPart}</View>
          <View style={{ flex: 1.2, minWidth: 0 }}>
            {record ?? <Card><AppText center color={palette.slate}>{fr ? 'Choisissez une ligne pour voir le dossier.' : 'Choose a line to see the record.'}</AppText></Card>}
          </View>
        </View>
      ) : listPart}
      {wide ? null : pageButtons}
      <Elsewhere buttons={[...buttons, ...(wire?.list ? [] : buttonsOf(ctx.desk, screen, spec, 'record'))]} ctx={ctx} />
    </>
  );
}
