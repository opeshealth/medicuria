/** The body of a drawn page: figures, filters, search, the list with the opened record, and the page's buttons. */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { AppText, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { addressOf, shownButtons, useWho, type Who } from './access';
import { isPaper, mainButton, tabsOf, en, type Button } from './buttons';
import { buttonIcon, iconFor, toneFor } from './icons';
import { useLayout } from './layout';
import { WORK } from './links';
import { useSideMenu } from './menu';
import { Chips, Facts, Figures, Note, Pill, RecordRow, SearchBox } from './parts';
import { SPEC, tr, type DrawnScreen } from './spec';
import { ButtonGrid, Card, PageHead, SectionTitle, Steps, type VbProps } from './ui';
import { useLoad } from './useLoad';
import { wireOf } from './wire';
import { listOf, rememberList, rememberRow } from './wire/rows';
import type { Ctx, WireRow } from './wire/types';
import { fold, showTime } from './wire/util';
import { pageSub, shortLabel } from './words';

const PAGE = 20;

export function useButtonProps(ctx: Ctx, screen: string, openPage: (id: string) => void) {
  const router = useRouter();
  return (b: Button, row: WireRow | null, main?: Button | null): VbProps => ({
    label: tr(shortLabel(b.label), ctx.lang), say: tr(b.label, ctx.lang),
    icon: buttonIcon(b), print: b.target.kind === 'doc' || !!b.places,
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

/** The button already opens this address: "Full page" is not offered beside it. */
const leadsTo = (b: Button, to: string | undefined, ctx: Ctx) => {
  if (b.target.kind !== 'open') return false;
  try { return b.target.wire.href(null, ctx) === to; } catch { return false; }
};

/** The chosen line of a list, with its details, steps and papers. */
function Record({ row, ctx, who, screen, spec, openPage, onClose }: { row: WireRow; ctx: Ctx; who: Who; screen: string; spec: DrawnScreen; openPage: (id: string) => void; onClose?: () => void }) {
  const { palette } = useA11y();
  const props = useButtonProps(ctx, screen, openPage);
  const able = shownButtons(ctx.desk, screen, spec, 'record', who, row), papers = able.filter(isPaper), steps = able.filter((b) => !isPaper(b));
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
      {onClose ? <ButtonGrid items={[{ label: fr ? 'Retour' : 'Back', icon: 'list', onPress: onClose }]} /> : null}
    </View>
  );
}

/** Any drawn page: its buttons, search, tabs and list, filled by the wire of that page. */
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
  const rows = useMemo(() => (list.data ?? []).filter((r) => !r.notice), [list.data]);
  const notices = (list.data ?? []).filter((r) => r.notice);

  const who = useWho();
  const menu = useSideMenu();
  // A link to a page of the side menu, under the same name, is not repeated on the page.
  const beside = new Set([...menu.main, ...menu.mine].map((m) => `${m.path} ${m.say}`));
  const props = useButtonProps(ctx, screen, openPage);
  // A drawn tab may carry a sample number ("Available · 2"); the real one is counted below.
  const names = tabsOf(ctx.desk, screen, spec);
  const tagged = rows.some((r) => r.tags?.length);
  const filters = tagged ? names.filter((n) => en(n) !== 'All' && !wire?.list?.noTabs?.includes(en(n))) : [];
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

  const canPrintList = !!listOf(key)?.length || rows.length > 0;
  const main = shownButtons(ctx.desk, screen, spec, 'page', who)
    .filter((b) => !(b.target.kind === 'doc' && !b.target.wire && !canPrintList) && !beside.has(`${addressOf(b, null, ctx.desk)?.replace('/(staff)', '')} ${tr(b.label, ctx.lang)}`));

  // The words of the next step on each line: the record's first button.
  const nextStep = (r: WireRow) => { const b = shownButtons(ctx.desk, screen, spec, 'record', who, r).find((x) => !isPaper(x) && !x.drawn?.danger && !/^correct /i.test(x.key) && toneFor(x.label) !== 'bad'); return b ? tr(shortLabel(b.label), ctx.lang) : fr ? 'Ouvrir' : 'Open'; };
  const stale = list.error && rows.length ? <Note tone="warn" text={`${list.error} ${list.at ? (fr ? `Liste lue à ${showTime(new Date(list.at).toISOString(), 'fr')}.` : `List read at ${showTime(new Date(list.at).toISOString(), 'en')}.`) : ''}`} /> : null;
  const listPart = !wire?.list ? (!main.length && !work && !wire?.figures ? <Note tone="info" text={fr ? 'Rien à faire sur cette page.' : 'Nothing to do on this page.'} />
    : wire?.noList ? <Note tone="info" text={tr(wire.noList, ctx.lang)} /> : null) : (
    <View style={{ gap: space(3) }}>
      {search || list.data ? <SearchBox value={q} onChange={(v) => { setQ(v); setLimit(PAGE); }} onSubmit={() => setAsked(q.trim())} label={search ? tr(search.label, ctx.lang) : fr ? 'Scanner ou chercher' : 'Scan or search'} /> : null}
      {filters.length ? <Chips value={active} onChange={(k) => { setFilter(k); setLimit(PAGE); }}
        items={[{ key: 'All', label: fr ? 'Tous' : 'All', count: rows.length }, ...filters.map((n) => ({ key: en(n), label: tr(n, ctx.lang), count: rows.filter((r) => has(r, en(n))).length }))]} /> : null}
      {list.error ? (rows.length ? stale : <StateView kind="error" message={list.error} onRetry={list.reload} />) : null}
      {notices.map((r) => <Note key={r.id} tone="info" text={[r.title, r.sub].filter(Boolean).join('. ').replace(/\.\. /g, '. ')} />)}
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
  const record = opened ? <Record row={opened} ctx={ctx} who={who} screen={screen} spec={spec} openPage={openPage} onClose={wide ? undefined : () => setOpenId(null)} /> : null;

  // The drawing puts the buttons under the list; on a wide screen they stay above it.
  const pageButtons = <ButtonGrid wide items={[...main.map((b) => props(b, null, mainButton(main))), ...(work && !main.some((b) => leadsTo(b, WORK[screen], ctx)) ? [work] : [])]} />;
  // The head of the page, with the number of lines of the list beside its name.
  const head = (
    <>
      <Steps steps={spec.steps.map((x) => tr(x, ctx.lang))} />
      <PageHead icon={iconFor(spec.title)} title={title} eyebrow={spec.title.startsWith('Print documents|') ? 'Documents' : undefined} count={!single && !wire?.list?.uncounted && list.data ? rows.length : undefined} sub={tr(pageSub(spec.sub), ctx.lang) || tr(SPEC.desks[ctx.desk].name, ctx.lang)} />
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
            {record ?? (!hits.length ? null : <Card><AppText center color={palette.slate}>{fr ? 'Choisissez une ligne pour voir le dossier.' : 'Choose a line to see the record.'}</AppText></Card>)}
          </View>
        </View>
      ) : listPart}
      {wide ? null : pageButtons}
    </>
  );
}
