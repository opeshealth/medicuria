/** A drawn document (print preview first, then the phone view), opened from a drawn page's button or from a record. */
import React from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, StateView } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { SPEC, screenOf, tr } from '../../../src/drawn/spec';
import { buttonOf, isPrintList, NOT_ON_PHONE } from '../../../src/drawn/buttons';
import { mayUse, pageAllowed, switchedOff, useWho } from '../../../src/drawn/access';
import { DocumentViewer } from '../../../src/drawn/DocumentViewer';
import { Note } from '../../../src/drawn/parts';
import { NotConnected, NotYourJob, PageBar, PageHead } from '../../../src/drawn/ui';
import { useCtx } from '../../../src/drawn/useCtx';
import { useLoad } from '../../../src/drawn/useLoad';
import { listOf, rowById } from '../../../src/drawn/wire/rows';
import type { DocData, WireRow } from '../../../src/drawn/wire/types';

/** The list or the record as it was on the screen. */
function onScreen(rows: WireRow[] | null, row: WireRow | null): DocData {
  if (row) return { facts: [...(row.sub ? [['Details|Détails', row.sub] as [string, string]] : []), ...(row.status ? [['Status|Statut', row.status.label] as [string, string]] : []), ...(row.facts ?? [])] };
  return { head: ['Name|Nom', 'Details|Détails', 'Status|Statut'], lines: (rows ?? []).map((r) => [r.title, r.sub ?? '', r.status?.label ?? '']) };
}

export default function DrawnDocPage() {
  const p = useLocalSearchParams<{ screen: string; a: string; of?: string; row?: string }>();
  const { language } = useA11y();
  const fr = language === 'fr';
  const router = useRouter();
  const ctx = useCtx();
  const screen = String(p.screen);
  const s = ctx ? screenOf(ctx.desk, screen) : null;
  const btn = ctx && s ? buttonOf(ctx.desk, screen, s, p.of === 'record' ? 'record' : 'page', String(p.a)) : null;
  const row = p.of === 'record' ? rowById(p.row) : null;
  const wire = btn?.target.kind === 'doc' ? btn.target.wire : null;
  const spec = btn?.drawn?.doc ? SPEC.docs[btn.drawn.doc] ?? null : null;
  const { held } = useWho();
  const mine = !ctx || (pageAllowed(ctx.desk, screen, held) && mayUse(wire?.needs, held));
  const list = isPrintList(btn?.drawn ?? null);
  const load = useLoad<DocData>(`${screen}:${p.a}:${p.row ?? ''}`, !ctx || !mine || btn?.target.kind !== 'doc' ? null : wire ? () => wire.load(ctx, row) : () => Promise.resolve(onScreen(list ? listOf(`${ctx.desk}:${screen}`) : null, row)), fr);
  const drawnTitle = row && !wire ? row.title : list ? tr(s?.title, language) : tr(spec?.title ?? btn?.drawn?.docTitle ?? btn?.label, language);
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());
  const d = load.data;
  const title = tr(d?.title, language) || drawnTitle;
  const words = (x: readonly (readonly [string, string | number | null | undefined, ...unknown[]])[] | undefined) => (x ?? []).filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => [tr(k, language), tr(String(v), language)] as [string, string]);
  const head = d ? (d.head ?? spec?.head ?? []).map((h) => tr(h, language)) : [];
  return (
    <Screen>
      <Stack.Screen options={{ title }} />
      <PageBar onBack={back} onHome={home} />
      {!mine ? <NotYourJob off={!!ctx && switchedOff(ctx.desk, screen, wire?.needs)} /> : !ctx || !btn ? <NotConnected reason={fr ? 'ce document n’appartient pas à votre poste' : 'this document is not part of your desk'} />
        : btn.target.kind !== 'doc' ? <Note tone="info" text={tr(btn.target.kind === 'missing' ? btn.target.why : NOT_ON_PHONE, language)} />
        : p.of === 'record' && !row ? <NotConnected reason={fr ? 'ouvrez de nouveau le dossier depuis la liste' : 'open the record from the list again'} /> : (
          <>
            <PageHead icon="records" title={title} sub={tr(s?.title, language)} />
            {load.error && !d ? <StateView kind="error" message={load.error} onRetry={load.reload} /> : null}
            {load.loading && !d ? <StateView kind="loading" /> : null}
            {d ? <DocumentViewer doc={{ title, paper: spec?.paper ?? 'A4', number: d.number, qr: d.qr, facts: words(d.facts), head, lines: (d.lines ?? []).map((l) => l.map((c) => tr(c, language))), totals: words(d.totals), text: d.text ?? [], signs: (spec?.signs ?? []).map((x) => tr(x, language)) }} /> : null}
          </>
        )}
    </Screen>
  );
}
