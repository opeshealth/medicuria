/**
 * A drawn form that really sends. What is typed keeps itself on the phone (sealed) until the hospital has answered yes.
 * One entry has one key: after a lost answer only the same entry can be sent again, so it is never recorded twice.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, View } from 'react-native';
import { useRouter } from 'expo-router';
import { ApiError } from '../api/client';
import { idempotencyKey } from '../medicuria/gateway';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { FormField } from './FormField';
import { useLeaveGuard } from './LeaveGuard';
import { useLayout } from './layout';
import { Note } from './parts';
import { discardPausedForm, pauseForm, type PausedForm } from './paused';
import { tr, type Bi } from './spec';
import { ButtonGrid, Card, PageBar, PageHead, Vb } from './ui';
import { errorWords, useLoad } from './useLoad';
import type { Ctx, FormWire, Option, Values, WireField, WireRow } from './wire/types';
import { afterSend, checkFields, keyAfter, shown } from './wire/util';
import { formIcon } from './icons';
import { shortest } from './words';

type Props = { wire: FormWire; fields: WireField[]; title: Bi; submitLabel: Bi; sub: string; ctx: Ctx; row: WireRow | null; href: string; kept: PausedForm | null; onBack: () => void; onHome: () => void };

function Field({ f, i, ctx, row, ...rest }: { f: WireField; i: number; ctx: Ctx; row: WireRow | null; value: string; onChange: (v: string) => void; problem: 'missing' | 'wrong' | null; disabled?: boolean }) {
  const options = useLoad<Option[]>(`f${i}`, f.options ? () => f.options!(ctx, row) : null, ctx.lang === 'fr');
  return <FormField f={f} id={`f${i}`} options={f.options ? options : null} find={f.find ? (t) => f.find!(ctx, t) : undefined} {...rest} />;
}

/** A form of the drawing: its fields, its checks and its sending. */
export function DrawnForm({ wire, fields, title, submitLabel, sub, ctx, row, href, kept, onBack, onHome }: Props) {
  const { haptic } = useA11y();
  const fr = ctx.lang === 'fr';
  const router = useRouter();
  const { wide } = useLayout();
  const [values, setValues] = useState<Values>(kept?.values ?? {});
  const [touched, setTouched] = useState(!!kept);
  const [key, setKey] = useState(() => kept?.key ?? idempotencyKey());
  const [unknown, setUnknown] = useState(!!kept?.unknown);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const [problems, setProblems] = useState<{ missing: number[]; wrong: number[]; words: string[] }>({ missing: [], wrong: [], words: [] });
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ queued: boolean; text: string; open?: string } | null>(null);

  // Values from the record, unless the person is coming back to what they typed.
  useEffect(() => {
    if (kept || !wire.initial) return;
    let live = true;
    void Promise.resolve(wire.initial(ctx, row)).then((v) => { if (live) setValues((o) => ({ ...Object.fromEntries(Object.entries(v).filter((x): x is [string, string] => typeof x[1] === 'string')), ...o })); }).catch(() => undefined);
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const keep = (patch: { values?: Values; key?: string; unknown?: boolean } = {}) =>
    pauseForm(ctx.userId, { href, title, row, values: patch.values ?? values, key: patch.key ?? key, unknown: patch.unknown ?? unknown });
  const latestKeep = useRef(keep);
  // eslint-disable-next-line react-hooks/refs
  latestKeep.current = keep;
  // Typing keeps itself, a moment after the last letter.
  useEffect(() => {
    if (!touched || done || busy) return;
    const h = setTimeout(() => { void latestKeep.current(); }, 800);
    return () => clearTimeout(h);
  }, [values, touched, done, busy]);

  // A note with a value of this hospital. When it cannot be read the form works without it.
  const [noted, setNoted] = useState<Bi | null>(null);
  useEffect(() => {
    let on = true;
    wire.noteRead?.().then((x) => { if (on) setNoted(x); }, () => undefined);
    return () => { on = false; };
  }, [wire]);

  const guard = useLeaveGuard(touched && !done, () => latestKeep.current(), () => discardPausedForm(href));
  const set = (i: number, v: string) => {
    setTouched(true); setError(null);
    setValues((o) => ({ ...o, [i]: v }));
    setProblems((p) => ({ missing: p.missing.filter((x) => x !== i), wrong: p.wrong.filter((x) => x !== i), words: [] }));
  };

  const send = async () => {
    if (sending.current) return;
    const p = checkFields(fields, values);
    const words = p.missing.length || p.wrong.length ? [] : (wire.check?.(values, ctx, row) ?? []).map((w) => tr(w, ctx.lang));
    setProblems({ ...p, words });
    if (p.missing.length || p.wrong.length || words.length) {
      haptic('tap');
      AccessibilityInfo.announceForAccessibility(words[0] ?? (fr ? 'Des champs sont à corriger.' : 'Some fields need attention.'));
      return;
    }
    sending.current = true; setBusy(true); setError(null);
    // Kept before it leaves: if the phone stops now, the same entry comes back with the same key.
    await keep({ unknown: true }).catch(() => undefined);
    // Hidden fields are never sent.
    const clean: Values = {};
    fields.forEach((f, i) => { clean[i] = shown(f, values) ? (values[i] ?? '').trim() : ''; });
    try {
      const r = await wire.submit({ values: clean, row, key, ctx });
      await discardPausedForm(href).catch(() => undefined);
      const text = tr(r.message, ctx.lang) || (r.kind === 'queued' ? (fr ? 'Gardé sur le téléphone. Sera envoyé dès le retour du réseau.' : 'Kept on this phone. It is sent as soon as the network returns.') : fr ? 'Enregistré.' : 'Saved.');
      guard.release();
      setUnknown(false); setDone({ queued: r.kind === 'queued', text, open: r.open });
      haptic('moved');
      AccessibilityInfo.announceForAccessibility(text);
    } catch (e) {
      const status = e instanceof ApiError ? e.status : null;
      // Refused at the first try: not recorded, so a corrected entry is a new one with a new key. Otherwise the key stays with this entry.
      const { keep: sameKey, unknown: maybe } = keyAfter(status, unknown);
      const nextKey = sameKey ? key : idempotencyKey();
      setKey(nextKey); setUnknown(maybe); setTouched(true);
      setError(status !== null && afterSend(status) === 'unknown' ? null : errorWords(e, fr));
      haptic('tap');
      await keep({ key: nextKey, unknown: maybe }).catch(() => undefined);
    } finally { sending.current = false; setBusy(false); }
  };
  const change = () => { const k = idempotencyKey(); setKey(k); setUnknown(false); void keep({ key: k, unknown: false }); };

  const [label] = shortest([{ label: tr(submitLabel, ctx.lang) || (fr ? 'Envoyer' : 'Send') }], fr ? 'fr' : 'en');
  return (
    <View style={{ gap: space(4), width: '100%', maxWidth: wide ? 720 : undefined, alignSelf: 'center' }}>
      {guard.dialog}
      <PageBar onBack={() => guard.ask(onBack)} onHome={() => guard.ask(onHome)}
        onPause={done ? undefined : async () => { await keep(); guard.release(); onHome(); }} onClose={() => guard.ask(onBack)} />
      <PageHead icon={formIcon(title)} title={tr(title, ctx.lang)} sub={[row?.title, sub].filter(Boolean).join(' · ')} />
      {done ? (
        <Note tone={done.queued ? 'warn' : 'ok'} text={done.text}>
          <ButtonGrid items={[
            ...(done.open ? [{ label: fr ? 'Continuer' : 'Continue', icon: 'arrowRight' as const, go: true, onPress: () => router.replace(done.open as never) }] : []),
            { label: fr ? 'Retour' : 'Back', icon: 'list', go: !done.open, onPress: onBack },
          ]} />
        </Note>
      ) : (
        <Card>
          {wire.note ? <Note tone="info" text={tr(wire.note, ctx.lang)} /> : null}
          {noted ? <Note tone="info" text={tr(noted, ctx.lang)} /> : null}
          {fields.map((f, i) => (shown(f, values) ? (
            <Field key={i} f={f} i={i} ctx={ctx} row={row} value={values[i] ?? ''} onChange={(v) => set(i, v)} disabled={busy || unknown}
              problem={problems.missing.includes(i) ? 'missing' : problems.wrong.includes(i) ? 'wrong' : null} />
          ) : null))}
          {problems.words.map((w) => <Note key={w} tone="bad" text={w} />)}
          {problems.missing.length + problems.wrong.length ? <Note tone="bad" text={(fr ? 'À corriger : ' : 'Needs attention: ') + [...problems.missing, ...problems.wrong].sort((a, b) => a - b).map((i) => tr(fields[i].l, ctx.lang)).join(', ')} /> : null}
          {error ? <Note tone="bad" text={error} /> : null}
          {unknown && !busy ? (
            <Note tone="warn" text={fr ? 'Aucune réponse n’est arrivée : cette saisie est peut-être déjà enregistrée. Envoyez-la de nouveau, elle ne sera pas enregistrée deux fois.'
              : 'No answer arrived: this entry may already be recorded. Send it again; it will not be recorded twice.'}>
              <ButtonGrid items={[
                { label: fr ? 'Envoyer de nouveau' : 'Send again', icon: 'refresh', go: true, onPress: () => { void send(); } },
                { label: fr ? 'Vérifier la liste' : 'Check the list', icon: 'list', onPress: () => { guard.release(); onBack(); } },
                { label: fr ? 'Modifier' : 'Change it', icon: 'edit', onPress: change },
              ]} />
            </Note>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: space(2) }}>
              <Vb alone label={fr ? 'Annuler' : 'Cancel'} icon="back" disabled={busy} onPress={() => guard.ask(onBack)} />
              <Vb alone go label={busy ? (fr ? 'Envoi…' : 'Sending…') : label} icon="check" disabled={busy} onPress={() => { void send(); }} />
            </View>
          )}
        </Card>
      )}
    </View>
  );
}
