import React, { useCallback, useEffect, useRef, useState } from 'react';
import { MobileController } from '../src/controller.ts';
import { dict } from '../src/i18n.ts';
import type { Locale } from '../src/i18n.ts';
import { classify, CODE, csv, pcall, UUID } from '../src/portal.ts';
import type { Failure, Phase, Portal, Query } from '../src/portal.ts';
import { pdict } from '../../../apps/web/lib/m18/patient-i18n';
import { Btn, Card, Chips, Field, Note, P, Row } from './kit';

type Tab = 'S01' | 'S02' | 'S03' | 'S04' | 'S05' | 'S06' | 'S07' | 'S08' | 'S09';
type Ctx = { p: Portal; locale: Locale; t: (typeof dict)[Locale]; w: (typeof pdict)[Locale]; subject: string };
type Item = Record<string, unknown>;
type View = 'loading' | 'ready' | Phase;
const str = (v: unknown) => v === null || v === undefined || v === '' ? '—' : String(v);
const q = (c: Ctx): Query => ({ subject: c.subject || undefined });

type Loaded<D> = { key: string; view: View; data: D | null; code: string };
/** The result belongs to the route and subject that asked for it: after a switch nothing older is returned, and late answers are dropped. */
function useLoad<D>(c: Ctx, route: string | null, query: Query = {}) {
 const qs = JSON.stringify({ ...query, subject: c.subject || undefined });
 const key = route + '?' + qs, current = useRef(key), ticket = useRef(0);
 current.current = key;
 const [s, setS] = useState<Loaded<D>>({ key, view: 'loading', data: null, code: '' });
 const reload = useCallback(async () => {
  if (!route || current.current !== key) return;
  const mine = ++ticket.current;
  setS(x => ({ key, view: 'loading', data: x.key === key ? x.data : null, code: '' }));
  const r = await pcall<D>(c.p, 'GET', route, { query: JSON.parse(qs) as Query });
  if (mine !== ticket.current || current.current !== key) return;
  setS(r.ok ? { key, view: 'ready', data: r.data, code: '' } : { key, view: classify(r), data: null, code: r.code });
 }, [c.p, route, qs, key]);
 useEffect(() => { void reload(); }, [reload]);
 const own = s.key === key;
 return { view: own ? s.view : 'loading' as View, data: own ? s.data : null, code: own ? s.code : '', reload };
}
function message(c: Ctx, v: Phase) {
 return v === 'not_authorized' ? c.t.moduleBlocked : v === 'identity' ? c.t.identityBlocked : v === 'signin' ? c.w.signin : v === 'forbidden' ? c.w.forbidden : v === 'external' ? c.w.external : v === 'offline' ? c.w.offline : c.w.unavailable;
}
function Gate({ c, l }: { c: Ctx; l: { view: View; code: string; reload: () => Promise<void> } }) {
 if (l.view === 'ready') return null;
 if (l.view === 'loading') return <P muted>{c.w.loading}</P>;
 return <><Note alert>{message(c, l.view)}</Note><Btn secondary label={c.w.refresh} onPress={() => { void l.reload(); }} /></>;
}
function useAct(c: Ctx) {
 const [busy, setBusy] = useState(false);
 const [note, setNote] = useState<{ text: string; alert: boolean } | null>(null);
 const act = async (route: string, body: object, query?: Query) => {
  setBusy(true); setNote(null);
  const r = await pcall<unknown>(c.p, 'POST', route, { body, query });
  setBusy(false);
  if (r.ok) { setNote({ text: c.w.ok, alert: false }); return true; }
  const f = r as Failure, ph = classify(f);
  setNote({ text: f.code === 'thread_team_mismatch' ? c.w.teamMismatch : ph === 'error' ? c.w.failure + f.code.replace(/_/g, ' ') : message(c, ph), alert: true });
  return false;
 };
 return { busy, note, act, invalid: () => setNote({ text: c.w.invalid, alert: true }) };
}
const Result = ({ n }: { n: { text: string; alert: boolean } | null }) => n ? <Note alert={n.alert}>{n.text}</Note> : null;

export function PatientHome({ controller, locale }: { controller: MobileController; locale: Locale }) {
 const t = dict[locale], w = pdict[locale];
 const [tab, setTab] = useState<Tab>('S01');
 const [subject, setSubject] = useState('');
 const [draft, setDraft] = useState('');
 const [bad, setBad] = useState(false);
 const p = controller.portal();
 if (!p) return <Note alert>{w.unavailable}</Note>;
 const c: Ctx = { p, locale, t, w, subject };
 const items = (Object.keys(t.patientNav) as Tab[]).map(id => ({ id, label: t.patientNav[id] }));
 return <>
  {subject ? <Note alert>{w.actingBanner} {w.actingFor}: {subject}</Note> : <P muted>{w.actingFor}: {w.myself}</P>}
  <Chips items={items} active={tab} onSelect={setTab} />
  {tab === 'S01' && <S01 c={c} go={setTab} />}
  {tab === 'S02' && <S02 c={c} />}
  {tab === 'S03' && <S03 c={c} />}
  {tab === 'S04' && <S04 c={c} />}
  {tab === 'S05' && <S05 c={c} />}
  {tab === 'S06' && <S06 c={c} />}
  {tab === 'S07' && <Card title={t.patientNav.S07}>
   <Note>{t.proxyManaged}</Note>
   <Field label={t.proxySubject} value={draft} onChange={v => { setDraft(v); setBad(false); }} />
   {bad ? <Note alert>{t.proxyInvalid}</Note> : null}
   <Btn label={w.apply} onPress={() => { if (UUID.test(draft.trim())) setSubject(draft.trim()); else setBad(true); }} />
   {subject ? <Btn secondary label={t.proxyClear} onPress={() => { setSubject(''); setDraft(''); }} /> : null}
  </Card>}
  {tab === 'S08' && <S08 c={c} />}
  {tab === 'S09' && <S09 c={c} />}
 </>;
}

type Home = { sections: Record<string, { allowed: boolean; count?: number; reason?: string }> };
function S01({ c, go }: { c: Ctx; go: (t: Tab) => void }) {
 const h = useLoad<Home>(c, 'home');
 const target = (k: string): Tab => k === 'MANAGE_APPOINTMENTS' ? 'S04' : k === 'SEND_MESSAGES' ? 'S05' : k === 'VIEW_RECORD' ? 'S02' : 'S09';
 const entries = h.data ? Object.entries(h.data.sections) : [];
 const next = entries.find(([k, v]) => v.allowed && (v.count ?? 0) > 0 && k !== 'MANAGE_PREFERENCES');
 return <Card title={c.t.patientNav.S01}><Gate c={c} l={h} />
  {h.view === 'ready' && <>{entries.map(([k, v]) => <Row key={k} label={(c.w.sections as Record<string, string>)[k] ?? k} value={v.allowed ? str(v.count) : c.w.notAvailable + ' (' + str(v.reason).replace(/_/g, ' ') + ')'} />)}
   {next ? <Btn label={c.w.nextTask} onPress={() => go(target(next[0]))} /> : <P muted>{c.w.noTask}</P>}</>}
 </Card>;
}
function S02({ c }: { c: Ctx }) {
 const r = useLoad<{ items: { releaseId: string; resourceRef: string; releasedAt: string }[] }>(c, 'record');
 const [msg, setMsg] = useState<{ text: string; alert: boolean } | null>(null);
 const open = async (ref: string) => {
  const x = await pcall<unknown>(c.p, 'GET', 'record/open', { query: { resource: ref, ...q(c) } });
  setMsg(x.ok ? { text: ref + ': ' + c.w.contentNotConnected, alert: false } : { text: c.w.failure + (x as Failure).code.replace(/_/g, ' '), alert: true });
 };
 return <Card title={c.w.nav.S02}><Note>{c.w.limits}</Note><Gate c={c} l={r} />
  {r.view === 'ready' && r.data && (r.data.items.length === 0 ? <P muted>{c.w.empty}</P> : r.data.items.map(i => <Card key={i.releaseId}><Row label={c.w.releasedDocs} value={i.resourceRef} /><Row label={c.w.provenance} value={new Date(i.releasedAt).toLocaleString(c.locale)} /><Btn secondary label={c.w.open} onPress={() => { void open(i.resourceRef); }} /></Card>))}
  <Result n={msg} />
 </Card>;
}
function S03({ c }: { c: Ctx }) {
 const [f, setF] = useState({ service: '', from: '', to: '', location: '', channel: '' });
 const [slots, setSlots] = useState<{ note: string | null; rows: Item[] } | null>(null);
 const a = useAct(c);
 const set = (k: keyof typeof f) => (v: string) => setF(x => ({ ...x, [k]: v }));
 const valid = () => CODE.test(f.service) && Number.isFinite(Date.parse(f.from)) && Number.isFinite(Date.parse(f.to)) && Date.parse(f.to) > Date.parse(f.from) && (!f.channel || CODE.test(f.channel));
 const iso = (v: string) => new Date(v).toISOString();
 const check = async () => {
  if (!valid()) return a.invalid();
  const r = await pcall<Item[]>(c.p, 'GET', 'appointments/slots', { query: { service: f.service, from: iso(f.from), to: iso(f.to), ...q(c) } });
  setSlots(r.ok ? { note: null, rows: r.data } : { note: message(c, classify(r as Failure)), rows: [] });
 };
 return <Card title={c.w.nav.S03}><Note>{c.w.confirmNote}</Note>
  <Field label={c.w.service} value={f.service} onChange={set('service')} />
  <Field label={c.w.window1 + ' (ISO 8601)'} value={f.from} onChange={set('from')} />
  <Field label={c.w.window2 + ' (ISO 8601)'} value={f.to} onChange={set('to')} />
  <Field label={c.w.location} value={f.location} onChange={set('location')} />
  <Field label={c.w.channel} value={f.channel} onChange={set('channel')} />
  <Btn secondary label={c.w.slotsCheck} disabled={a.busy} onPress={() => { void check(); }} />
  <Btn label={a.busy ? c.w.busy : c.w.request} disabled={a.busy} onPress={() => { if (!valid()) return a.invalid(); void a.act('appointments', { subject: c.subject || null, serviceCode: f.service, locationRef: f.location || null, windowStart: iso(f.from), windowEnd: iso(f.to), contactChannel: f.channel || null }); }} />
  <Result n={a.note} />
  {slots && (slots.note ? <Note alert>{slots.note}</Note> : slots.rows.length === 0 ? <P muted>{c.w.empty}</P> : slots.rows.map((s, i) => <Row key={i} label={c.w.slotsTitle} value={Object.values(s).map(str).join(' · ')} />))}
 </Card>;
}
type Appt = { id: string; status: string; serviceCode: string; startsAt: string | null; version: number; locationRef?: string | null; preparationRef?: string | null; cancellationPolicyRef?: string | null; declineReason?: string | null; checkinEligible?: boolean };
function S04({ c }: { c: Ctx }) {
 const list = useLoad<Appt[]>(c, 'appointments');
 const [sel, setSel] = useState('');
 const [reason, setReason] = useState('');
 const detail = useLoad<Appt>(c, sel && UUID.test(sel) ? 'appointments/' + sel : null);
 const a = useAct(c);
 const d = sel ? detail.data : null;
 const after = (ok: boolean) => { if (ok) { void list.reload(); void detail.reload(); } };
 return <Card title={c.w.appointments}><Gate c={c} l={list} />
  {list.view === 'ready' && list.data && (list.data.length === 0 ? <P muted>{c.w.empty}</P> : list.data.map(x => <Card key={x.id}><Row label={c.w.service} value={x.serviceCode} /><Row label={c.w.status} value={x.status} /><Btn secondary label={c.w.select} onPress={() => setSel(x.id)} /></Card>))}
  {sel ? <Gate c={c} l={detail} /> : null}
  {d && <Card title={d.serviceCode + ' · ' + d.status}>
   <Row label={c.w.starts} value={d.startsAt ? new Date(d.startsAt).toLocaleString(c.locale) : '—'} />
   {d.locationRef ? <Row label={c.w.location} value={d.locationRef} /> : null}
   {d.preparationRef ? <Row label={c.w.prepare} value={d.preparationRef} /> : null}
   {d.cancellationPolicyRef ? <Row label={c.w.policy} value={d.cancellationPolicyRef} /> : null}
   <Btn label={c.w.checkin} disabled={a.busy || !d.checkinEligible} onPress={() => { void a.act('appointments/' + d.id + '/check-in', { expectedVersion: d.version }, q(c)).then(after); }} />
   {!d.checkinEligible ? <Note>{c.w.checkinNo}</Note> : null}
   <Field label={c.w.cancelReason} value={reason} onChange={setReason} />
   <Btn secondary label={c.w.cancel} disabled={a.busy || !['REQUESTED', 'CONFIRMED'].includes(d.status)} onPress={() => { if (!CODE.test(reason)) return a.invalid(); void a.act('appointments/' + d.id + '/cancel', { expectedVersion: d.version, reason }, q(c)).then(after); }} />
   <Result n={a.note} />
  </Card>}
 </Card>;
}
type Thread = { id: string; teamCode: string; subjectLine: string; unread: number };
type Detail = { id: string; teamCode: string; subjectLine: string; status: string; messages: { id: string; senderKind: string; body: string; createdAt: string }[] };
function S05({ c }: { c: Ctx }) {
 const list = useLoad<Thread[]>(c, 'threads');
 const [sel, setSel] = useState('');
 const [drafts, setDrafts] = useState<Record<string, string>>({});
 const [acted, setActed] = useState('');
 const detail = useLoad<Detail>(c, sel && UUID.test(sel) ? 'threads/' + sel : null);
 const a = useAct(c);
 // Everything below is addressed from the conversation on screen, never from the selection alone.
 const d = detail.data && detail.data.id === sel ? detail.data : null;
 const text = d ? drafts[d.id] ?? '' : '';
 const run = async (id: string, action: string, body: object, sent?: string) => {
  setActed(id);
  if (!await a.act('threads/' + id + '/' + action, body, q(c))) return;
  if (sent !== undefined) setDrafts(x => x[id] === sent ? { ...x, [id]: '' } : x);
  void list.reload(); void detail.reload();
 };
 return <Card title={c.w.threads}><Note>{c.w.responseNote}</Note><Gate c={c} l={list} />
  {list.view === 'ready' && list.data && (list.data.length === 0 ? <P muted>{c.w.empty}</P> : list.data.map(x => <Card key={x.id}><Row label={x.teamCode} value={x.subjectLine} /><Row label={c.w.unread} value={x.unread} /><Btn secondary label={c.w.openThread} onPress={() => setSel(x.id)} /></Card>))}
  {sel ? <Gate c={c} l={detail} /> : null}
  {sel && detail.view === 'ready' && !d ? <Note alert>{c.w.unavailable}</Note> : null}
  {d && <Card title={d.subjectLine}>
   <Row label={c.w.replyTeam} value={d.teamCode} />
   {d.messages.map(m => <Row key={m.id} label={m.senderKind + ' · ' + new Date(m.createdAt).toLocaleString(c.locale)} value={m.body} />)}
   <Btn secondary label={c.w.markRead} disabled={a.busy} onPress={() => { void run(d.id, 'read', {}); }} />
   {d.status === 'OPEN' && <><Note>{c.w.emergency}</Note><Field label={c.w.reply} value={text} onChange={v => setDrafts(x => ({ ...x, [d.id]: v }))} multiline />
    <Btn label={c.w.send} disabled={a.busy || !text.trim()} onPress={() => { void run(d.id, 'messages', { teamCode: d.teamCode, body: text, attachmentRefs: [] }, text); }} /></>}
   <Result n={acted === d.id ? a.note : null} />
  </Card>}
 </Card>;
}
function S06({ c }: { c: Ctx }) {
 const [f, setF] = useState({ team: '', subject: '', body: '', attach: '' });
 const set = (k: keyof typeof f) => (v: string) => setF(x => ({ ...x, [k]: v }));
 const a = useAct(c);
 return <Card title={c.w.nav.S06}><Note alert>{c.w.emergency}</Note>
  <Field label={c.w.team} value={f.team} onChange={set('team')} />
  <Field label={c.w.subject} value={f.subject} onChange={set('subject')} />
  <Field label={c.w.body} value={f.body} onChange={set('body')} multiline />
  <Field label={c.w.attachments} value={f.attach} onChange={set('attach')} />
  <Btn label={a.busy ? c.w.busy : c.w.send} disabled={a.busy} onPress={() => { const refs = csv(f.attach); if (!CODE.test(f.team) || !f.subject.trim() || !f.body.trim() || refs.length > 5) return a.invalid(); void a.act('threads', { subject: c.subject || null, teamCode: f.team, subjectLine: f.subject, body: f.body, attachmentRefs: refs }).then(ok => { if (ok) setF({ team: '', subject: '', body: '', attach: '' }); }); }} />
  <Result n={a.note} />
 </Card>;
}
function S08({ c }: { c: Ctx }) {
 const b = useLoad<Item>(c, 'bills');
 const [invoice, setInvoice] = useState('');
 const a = useAct(c);
 return <Card title={c.w.bills}><Note>{c.t.paymentNote}</Note><Gate c={c} l={b} />
  {b.view === 'ready' && b.data && Object.entries(b.data).map(([k, v]) => <Row key={k} label={k} value={typeof v === 'object' ? JSON.stringify(v) : str(v)} />)}
  <Field label={c.w.invoice} value={invoice} onChange={setInvoice} />
  <Btn label={c.w.startPayment} disabled={a.busy || !invoice.trim()} onPress={() => { void a.act('bills/pay', {}, { invoice: invoice.trim(), ...q(c) }); }} />
  <Result n={a.note} />
 </Card>;
}
function S09({ c }: { c: Ctx }) {
 const p = useLoad<{ languageCode?: string; channels?: string[]; privacyFlags?: string[]; version?: number }>(c, 'preferences');
 const list = useLoad<Item[]>(c, 'corrections');
 const [lang, setLang] = useState(''); const [channels, setChannels] = useState(''); const [privacy, setPrivacy] = useState('');
 const [target, setTarget] = useState(''); const [statement, setStatement] = useState('');
 const a = useAct(c);
 useEffect(() => { if (p.data) { setLang(p.data.languageCode ?? ''); setChannels((p.data.channels ?? []).join(',')); setPrivacy((p.data.privacyFlags ?? []).join(',')); } }, [p.data]);
 return <Card title={c.w.nav.S09}><Gate c={c} l={p} />
  <Field label={c.w.lang} value={lang} onChange={setLang} />
  <Field label={c.w.channels} value={channels} onChange={setChannels} />
  <Field label={c.w.privacy} value={privacy} onChange={setPrivacy} />
  <Btn label={c.w.save} disabled={a.busy || p.view !== 'ready'} onPress={() => { void a.act('preferences', { subject: c.subject || null, expectedVersion: p.data?.version ?? 0, languageCode: lang, channels: csv(channels), privacyFlags: csv(privacy) }).then(ok => { if (ok) void p.reload(); }); }} />
  <Card title={c.w.correction}><Note>{c.w.correctionNote}</Note>
   <Field label={c.w.target} value={target} onChange={setTarget} />
   <Field label={c.w.statement} value={statement} onChange={setStatement} />
   <Btn label={c.w.submitCorrection} disabled={a.busy || !target || !statement} onPress={() => { void a.act('corrections', { subject: c.subject || null, targetRef: target, statementRef: statement }).then(ok => { if (ok) void list.reload(); }); }} />
  </Card>
  <Result n={a.note} />
  {list.view === 'ready' && list.data && list.data.map((x, i) => <Row key={i} label={c.w.corrections} value={Object.values(x).map(str).join(' · ')} />)}
 </Card>;
}
