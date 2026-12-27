/** A drawn form, opened from a page's button or from a record. Its fields, checks and service come from src/drawn/wire. */
import React, { useEffect, useState } from 'react';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { Screen, StateView } from '../../../src/components';
import { useA11y } from '../../../src/a11y/A11yProvider';
import { SPEC, screenOf, tr, type Bi } from '../../../src/drawn/spec';
import { NotConnected, NotYourJob, PageBar } from '../../../src/drawn/ui';
import { DrawnForm } from '../../../src/drawn/DrawnForm';
import { hydratePausedForm, keptForm } from '../../../src/drawn/paused';
import { buttonOf } from '../../../src/drawn/buttons';
import { mayUse, pageAllowed, switchedOff, useWho } from '../../../src/drawn/access';
import { shortLabel } from '../../../src/drawn/words';
import { useCtx } from '../../../src/drawn/useCtx';
import { rowById } from '../../../src/drawn/wire/rows';

/** The form once this hospital's settings are read: its fields, or why it cannot be used here. */
function SettledForm(props: React.ComponentProps<typeof DrawnForm>) {
  const { wire, ctx, row } = props, waits = !!(wire.fieldsRead || wire.blocked);
  const [read, setRead] = useState<{ fields: typeof props.fields | null; why: Bi | null } | null>(waits ? null : { fields: null, why: null });
  useEffect(() => {
    if (!waits) return;
    let live = true;
    void Promise.all([wire.fieldsRead?.(ctx, row).catch(() => null) ?? null, wire.blocked?.(ctx).catch(() => null) ?? null]).then(([fields, why]) => { if (live) setRead({ fields, why }); });
    return () => { live = false; };
    // Read once when the form opens: fields never change under someone who is typing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  if (!read) return <StateView kind="loading" />;
  if (read.why) return <><PageBar onBack={props.onBack} onHome={props.onHome} /><NotConnected reason={tr(read.why, ctx.lang)} /></>;
  return <DrawnForm {...props} fields={read.fields ?? props.fields} />;
}

export default function DrawnFormPage() {
  const p = useLocalSearchParams<{ screen: string; a: string; of?: string; row?: string; desk?: string }>();
  const fr = useA11y().language === 'fr';
  const router = useRouter();
  const ctx = useCtx();
  const { held } = useWho();
  const userId = ctx?.userId ?? null;
  const [ready, setReady] = useState(false);
  useEffect(() => { let live = true; void hydratePausedForm(userId).finally(() => { if (live) setReady(true); }); return () => { live = false; }; }, [userId]);
  const home = () => router.dismissTo('/(staff)/desk' as never);
  const back = () => (router.canGoBack() ? router.back() : home());
  const of = p.of === 'record' ? 'record' : 'page';
  // A paused form belongs to the job it was typed for: another job's form of the same name has other fields.
  const elsewhere = !!ctx && !!p.desk && p.desk !== ctx.desk && !!SPEC.desks[p.desk];
  const s = ctx && !elsewhere ? screenOf(ctx.desk, String(p.screen)) : null;
  const btn = ctx && s ? buttonOf(ctx.desk, String(p.screen), s, of, String(p.a)) : null;
  const href = `/(staff)/desk/form?screen=${encodeURIComponent(String(p.screen))}&a=${encodeURIComponent(String(p.a))}&of=${of}${p.row ? `&row=${encodeURIComponent(p.row)}` : ''}${ctx ? `&desk=${ctx.desk}` : ''}`;

  if (!ready) return <Screen><StateView kind="loading" /></Screen>;
  const kept = keptForm(href);
  const row = kept?.row ?? rowById(p.row);
  if (!ctx || !s || btn?.target.kind !== 'form' || (of === 'record' && !row)) {
    return (
      <Screen>
        <PageBar onBack={back} onHome={home} />
        <NotConnected reason={elsewhere ? (fr ? `ce formulaire a été commencé pour la fonction « ${tr(SPEC.desks[p.desk!].name, 'fr')} ». Utilisez « Changer de poste » dans le menu pour le reprendre` : `this form was started for the job "${tr(SPEC.desks[p.desk!].name, 'en')}". Use Change desk in the menu to resume it`) : of === 'record' && !row ? (fr ? 'ouvrez de nouveau le dossier depuis la liste' : 'open the record from the list again') : fr ? 'ce formulaire n’appartient pas à votre poste' : 'this form is not part of your desk'} />
      </Screen>
    );
  }
  const isOff = switchedOff(ctx.desk, String(p.screen), btn.target.wire.needs);
  // A form somebody had started stays open to them when its part is switched off: nothing typed is lost, and the service says why it cannot be sent.
  if (!(kept && isOff) && (!pageAllowed(ctx.desk, String(p.screen), held) || !mayUse(btn.target.wire.needs, held))) return <Screen><PageBar onBack={back} onHome={home} /><NotYourJob off={isOff} /></Screen>;
  const w = btn.target.wire, drawn = btn.drawn?.form;
  const title = drawn?.title || w.title || btn.label;
  return (
    <Screen avoidKeyboard>
      <Stack.Screen options={{ title: tr(title, ctx.lang) }} />
      <SettledForm key={href} wire={w} fields={w.fields ?? drawn?.fields ?? []} title={title} submitLabel={shortLabel(w.submitLabel || drawn?.submit || btn.label)} sub={tr(s.title, ctx.lang)}
        ctx={ctx} row={row} href={href} kept={kept} onBack={back} onHome={home} />
    </Screen>
  );
}
