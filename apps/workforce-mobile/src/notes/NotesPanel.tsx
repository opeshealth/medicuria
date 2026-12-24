/**
 * M05 on the phone: the visit's notes list, write a note, send for review, sign, amend a signed note with a reason, and mark a signed
 * note entered in error. Actions are hidden without the grant; the service still decides every state, author and reviewer rule.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { AppText, Card, CriticalAlert, ListRow, RowAction, StateView } from '../components';
import { useA11y } from '../a11y/A11yProvider';
import { space } from '../theme';
import { P, useCan } from '../medicuria/permissions';
import { getSession } from '../shell/session';
import { Field } from '../doctor/ui';
import { errorText } from '../consult/text';
import { idempotencyKey } from '../medicuria/gateway';
import { visitFor } from '../doctor/consultEncounter';
import {
  amendNote, createNote, enteredInError, noteOf, notesOf, readyToSign, requestReview, requestRevision, signAmendment, signNote,
  type NoteIndexRow, type NoteRead,
} from './api';
import { useNotesText } from './text';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
type Mode = 'none' | 'new' | 'review' | 'revise' | 'amend' | 'error' | 'sign';

/** The notes of a visit: read, write, sign and add to. */
export function NotesPanel({ patientId, encounterId }: { patientId: string; encounterId: string }) {
  const t = useNotesText();
  const { language, palette } = useA11y();
  const canRead = useCan(P.noteRead);
  const canWrite = useCan(P.noteWrite);
  const canSign = useCan(P.noteSign);
  const canFlag = useCan(P.noteErrorFlag);
  const [rows, setRows] = useState<NoteIndexRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [open, setOpen] = useState<NoteRead | null>(null);
  const [mode, setMode] = useState<Mode>('none');
  const [a, setA] = useState('');
  const [b, setB] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const working = useRef(false);
  /** Names what is being written now; kept while the person presses again after a failure, so one entry stays one note. */
  const entry = useRef(idempotencyKey());

  const load = useCallback(() => {
    setErr(null);
    notesOf(patientId, encounterId).then(setRows, (e) => setErr(errorText(e, language)));
  }, [patientId, encounterId, language]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (canRead) load(); }, [load, canRead]);

  const show = (id: string) => { setMsg(null); setMode('none'); noteOf(patientId, encounterId, id).then(setOpen, (e) => setMsg({ ok: false, text: errorText(e, language) })); };
  const start = (m: Mode) => { setMode(m); setA(''); setB(''); setMsg(null); entry.current = idempotencyKey(); };
  const act = async (fn: () => Promise<unknown>, reopen?: string) => {
    if (working.current) return;
    working.current = true; setBusy(true); setMsg(null);
    try { await fn(); setMsg({ ok: true, text: t.saved }); setMode('none'); load(); if (reopen) show(reopen); else setOpen(null); }
    catch (e) { setMsg({ ok: false, text: errorText(e, language) }); }
    finally { working.current = false; setBusy(false); }
  };

  if (!canRead) return null;
  const me = String(getSession().id ?? '').toLowerCase();
  const mine = !!open && open.author.toLowerCase() === me;
  const st = open?.status ?? '';
  const signed = st === 'SIGNED' || st === 'AMENDED';
  // The author may sign their own draft at once; a hospital that wants a second reader refuses it and says so.
  const signable = mine && (st === 'READY' || st === 'REVIEW' || st === 'DRAFT');
  const isAmendDraft = !!open && st === 'DRAFT' && !!rows?.find((r) => r.id === open.id)?.parent;

  return (
    <Card style={{ gap: space(3) }}>
      <AppText variant="headline" accessibilityRole="header">{t.title}</AppText>
      {err ? <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} /> : !rows ? <StateView kind="loading" message={t.loading} /> : (
        <>
          {rows.length === 0 ? <StateView kind="empty" message={t.none} /> : rows.map((r) => (
            <ListRow key={r.id} title={r.title || t.untitled}
              subtitle={[r.parent ? t.amendmentOf : null, r.confidential ? t.confidential : null].filter(Boolean).join(' · ') || null}
              values={[{ label: '', value: t.status[r.status] ?? r.status, tone: r.status === 'ENTERED_IN_ERROR' ? 'danger' : r.status === 'SIGNED' ? 'success' : 'normal' }]}
              actions={<RowAction label={t.open} icon="eye" onPress={() => show(r.id)} accessibilityLabel={`${t.open}, ${r.title || t.untitled}`} />} />
          ))}
          {canWrite && mode !== 'new' ? <View style={{ flexDirection: 'row' }}><RowAction label={t.newNote} icon="plus" tone="primary" onPress={() => { setOpen(null); start('new'); }} /></View> : null}
        </>
      )}

      {mode === 'new' ? (
        <View style={{ gap: space(2) }}>
          <Field label={t.noteTitle} value={a} onChangeText={setA} maxLength={160} />
          <Field label={t.body} value={b} onChangeText={setB} maxLength={8192} multiline />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            <RowAction label={t.save} icon="tick" tone="primary" disabled={busy || !a.trim() || !b.trim()} onPress={() => act(() => createNote(patientId, encounterId, a.trim(), b.trim(), entry.current))} />
            <RowAction label={t.cancel} icon="close" onPress={() => setMode('none')} />
          </View>
        </View>
      ) : null}

      {open ? (
        <View style={{ gap: space(2) }}>
          <AppText weight="semibold">{open.title || t.untitled} · {t.status[st] ?? st}</AppText>
          {open.body ? <AppText selectable>{open.body}</AppText> : null}
          {Object.entries(open.sections ?? {}).map(([k, v]) => <AppText key={k}><AppText weight="semibold">{t.section[k] ?? k.replace(/_/g, ' ')}: </AppText>{v}</AppText>)}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {canWrite && st === 'DRAFT' && mine && !isAmendDraft ? <RowAction label={t.requestReview} icon="send" onPress={() => start('review')} /> : null}
            {canWrite && st === 'REVIEW' && !mine ? <RowAction label={t.ready} icon="tick" onPress={() => act(() => readyToSign(patientId, encounterId, open.id), open.id)} disabled={busy} /> : null}
            {canWrite && st === 'REVIEW' && !mine ? <RowAction label={t.revise} icon="back" onPress={() => start('revise')} /> : null}
            {canSign && signable ? <RowAction label={isAmendDraft ? t.signAmend : t.sign} icon="edit" tone="primary" onPress={() => start('sign')} /> : null}
            {canWrite && canSign && signed ? <RowAction label={t.amend} icon="edit" onPress={() => start('amend')} /> : null}
            {canFlag && signed ? <RowAction label={t.error} icon="noEntry" tone="danger" onPress={() => start('error')} /> : null}
            <RowAction label={t.close} icon="close" onPress={() => { setOpen(null); setMode('none'); }} />
          </View>

          {mode === 'review' ? (
            <View style={{ gap: space(2) }}>
              <Field label={t.reviewer} value={a} onChangeText={(v) => setA(v.trim().toLowerCase())} autoCapitalize="none" accessibilityHint={t.reviewerHint} />
              <AppText variant="secondary">{t.reviewerHint}</AppText>
              <RowAction label={t.requestReview} icon="send" tone="primary" disabled={busy || !UUID.test(a) || a === me} onPress={() => act(() => requestReview(patientId, encounterId, open.id, a), open.id)} />
            </View>
          ) : null}
          {mode === 'revise' ? (
            <View style={{ gap: space(2) }}>
              <Field label={t.comment} value={a} onChangeText={setA} maxLength={2048} multiline />
              <RowAction label={t.revise} icon="back" tone="primary" disabled={busy || !a.trim()} onPress={() => act(() => requestRevision(patientId, encounterId, open.id, a.trim(), entry.current), open.id)} />
            </View>
          ) : null}
          {mode === 'sign' ? (
            <CriticalAlert headline={t.confirmSign} actionLabel={t.confirm} actionIcon="tick" actionDisabled={busy}
              onAction={() => act(() => (isAmendDraft ? signAmendment : signNote)(patientId, encounterId, open.id))} />
          ) : null}
          {mode === 'amend' ? (
            <View style={{ gap: space(2) }}>
              <Field label={t.amendReason} value={a} onChangeText={setA} maxLength={512} />
              <Field label={t.amendText} value={b} onChangeText={setB} maxLength={7000} multiline />
              <RowAction label={t.signAmend} icon="edit" tone="primary" disabled={busy || !a.trim() || !b.trim()}
                onPress={() => act(() => amendNote(patientId, encounterId, open.id, `${t.amendLine}: ${a.trim()}`, b.trim(), entry.current))} />
            </View>
          ) : null}
          {mode === 'error' ? (
            <View style={{ gap: space(2) }}>
              <Field label={t.errorReason} value={a} onChangeText={setA} maxLength={1024} />
              <CriticalAlert headline={t.confirmError} actionLabel={t.error} actionIcon="noEntry" actionDisabled={busy || !a.trim()}
                onAction={() => act(() => enteredInError(patientId, encounterId, open.id, a.trim()))} />
            </View>
          ) : null}
        </View>
      ) : null}
      {msg ? <AppText accessibilityLiveRegion="polite" weight="semibold" color={msg.ok ? undefined : palette.danger}>{msg.text}</AppText> : null}
    </Card>
  );
}

/** Mount for the consultation screen: resolves the visit behind the queue entry; nothing until the visit exists. */
export function ConsultNotesPanel({ visitId }: { visitId: string }) {
  const t = useNotesText();
  const { language } = useA11y();
  const [v, setV] = useState<{ patientId: string; encounterId: string } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [again, setAgain] = useState(0);
  const canRead = useCan(P.noteRead);
  useEffect(() => {
    let live = true;
    visitFor(visitId, false).then((r) => { if (live) { setV(r); setErr(null); } }, (e) => { if (live) setErr(errorText(e, language)); });
    return () => { live = false; };
  }, [visitId, language, again]);
  if (err && !v && canRead) return <StateView kind="error" message={`${t.title}: ${err}`} onRetry={() => setAgain((n) => n + 1)} retryLabel={t.retry} />;
  return v ? <NotesPanel patientId={v.patientId} encounterId={v.encounterId} /> : null;
}
