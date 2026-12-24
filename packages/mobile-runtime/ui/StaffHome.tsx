/**
 * The home of the staff phone app after sign-in: the offline store, its waiting work and its state, in five parts.
 * It shows what the offline device reports and never says work is sent before the server confirmed it.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Text } from 'react-native';
import type { OfflineView, QueueRow } from '../../offline-device-sdk/src/index.ts';
import { MobileController } from '../src/controller.ts';
import { dict } from '../src/i18n.ts';
import type { Dict, Locale } from '../src/i18n.ts';
import { mergeBy, readHeads, readPage } from '../src/paging.ts';
import { codeLabel, codeWords } from '../src/labels.ts';
import type { Head, Part } from '../src/paging.ts';
import { Btn, Card, Chips, Field, Note, P, Row } from './kit';
import { useSnapshot } from './SessionCard';

type Tab = 'S01' | 'S02' | 'S03' | 'S04' | 'S05';
type Operation = OfflineView['operations'][number];
type Props = { controller: MobileController; locale: Locale; uuid: () => string };

function useOfflineView(c: MobileController) {
 const [v, setV] = useState<OfflineView | null>(null);
 useEffect(() => {
  const d = c.offlineDevice();
  if (!d) return;
  let last = 0;
  const load = () => { const n = ++last; d.view().then(x => { if (n === last) setV(x); }).catch(() => { if (n === last) setV(null); }); };
  load();
  const off = d.subscribe(load);
  return () => { last++; off(); };
 }, [c]);
 return v;
}

/** M38-S01 and S02 run on the device's own encrypted queue. S03-S05 are server lists, read-only here. */
export function StaffHome({ controller, locale, uuid }: Props) {
 const t = dict[locale];
 const [tab, setTab] = useState<Tab>('S01');
 const v = useOfflineView(controller);
 const items = (Object.keys(t.nav) as Tab[]).map(id => ({ id, label: t.nav[id] }));
 return <>
  <Chips items={items} active={tab} onSelect={setTab} />
  {tab === 'S01' && <Status t={t} locale={locale} v={v} c={controller} open={() => setTab('S02')} />}
  {tab === 'S02' && <Queue t={t} locale={locale} v={v} c={controller} uuid={uuid} />}
  {tab === 'S03' && <ServerList t={t} c={controller} path="/conflicts" render={(x, i) => <Card key={i}><Row label={t.conflictKind} value={str(x.kind)} /><Row label={t.state_} value={str(x.status)} /><Row label={t.version} value={str(x.localBaseVersion)} /><Row label={t.headVersion} value={str(x.authoritativeVersion)} /><Row label={t.epoch} value={str(x.authoritativeEpoch)} /></Card>} />}
  {tab === 'S04' && <ServerList t={t} c={controller} path="/transfers" render={(x, i) => <Card key={i}><Row label={t.transferFrom} value={str(x.fromOwner)} /><Row label={t.transferTo} value={str(x.toOwner)} /><Row label={t.state_} value={str(x.status)} /><Row label={t.epoch} value={str(x.fromEpoch)} /></Card>} />}
  {tab === 'S05' && <ServerList t={t} c={controller} path="/reconciliations" render={(x, i) => <Card key={i}><Row label={t.outcome} value={str(x.outcome)} /><Row label={t.reviewer} value={str(x.reviewer)} /><Row label={t.finalVersion} value={str(x.finalVersion)} /><Row label={t.evidence} value={typeof x.evidence === 'object' ? JSON.stringify(x.evidence) : str(x.evidence)} /></Card>} />}
 </>;
}
const str = (v: unknown) => v === null || v === undefined || v === '' ? '—' : String(v);
/** Codes are shown through the EN/FR tables in src/labels.ts (audit OS-04): the server keeps the code, the screen never shows it. */
const langOf = (t: Dict): Locale => t === dict.fr ? 'fr' : 'en';

function Status({ t, locale, v, c, open }: { t: Dict; locale: Locale; v: OfflineView | null; c: MobileController; open: () => void }) {
 const s = useSnapshot(c);
 const n = v?.counts;
 return <Card title={t.nav.S01}>
  <Row label={t.availability} value={v ? t.indicator[v.indicator] : t.loading} />
  <Row label={t.ownerCell} value={str(s.scope?.split('/')[0])} />
  <Row label={t.lastSync} value={v?.lastSyncAt ? new Date(v.lastSyncAt).toLocaleString(locale) : t.never} />
  <Row label={t.referenceData} value={v?.referenceAt ? new Date(v.referenceAt).toLocaleString(locale) : t.noReference} />
  {n && (Object.keys(t.counts) as (keyof Dict['counts'])[]).map(k => <Row key={k} label={t.counts[k]} value={n[k]} />)}
  {n && n.pendingDomain > 0 ? <Note alert>{t.state.PENDING_DOMAIN}</Note> : null}
  <Btn label={t.syncNow} disabled={!v?.unlocked} onPress={() => { void c.offlineDevice()?.syncNow(); }} />
  <Btn secondary label={t.inspect} onPress={open} />
 </Card>;
}

function RowCard({ t, locale, r }: { t: Dict; locale: Locale; r: QueueRow }) {
 const [open, setOpen] = useState(false);
 const known = (t.state as Record<string, string>)[r.state];
 // Words, not codes; the duplicate-request key stays internal (audit W10-06).
 return <Card>
  <Row label={t.action} value={codeLabel('operation', r.operationType, locale) + ' · ' + codeLabel('record', r.recordType, locale)} />
  <Row label={t.state_} value={known ?? codeWords(r.state)} />
  {open && <><Row label={t.record} value={r.recordTag} /><Row label={t.localTime} value={new Date(r.createdLocalAt).toLocaleString(locale === 'fr' ? 'fr-FR' : 'en-GB')} /><Row label={t.attempts} value={r.attempts} />{r.code ? <Row label={t.reason} value={codeLabel('reason', r.code, locale)} /> : null}</>}
  <Btn secondary label={open ? t.close : t.open} onPress={() => setOpen(!open)} />
 </Card>;
}

function Queue({ t, locale, v, c, uuid }: { t: Dict; locale: Locale; v: OfflineView | null; c: MobileController; uuid: () => string }) {
 return <>
  {v && v.rows.length === 0 ? <Card><P>{t.queueEmpty}</P></Card> : null}
  {v?.rows.map(r => <RowCard key={r.seq} t={t} locale={locale} r={r} />)}
  <NewChange t={t} v={v} c={c} uuid={uuid} />
 </>;
}

/** Only contract-approved operations on server-published records can be chosen, and the SDK's admission gate still decides. */
function NewChange({ t, v, c, uuid }: { t: Dict; v: OfflineView | null; c: MobileController; uuid: () => string }) {
 const ops = v?.operations ?? [];
 const [op, setOp] = useState('');
 const current = ops.find(o => o.operationType === op) ?? ops[0];
 if (!current) return <Card title={t.newChange}><P muted>{t.noOperations}</P></Card>;
 return <Card title={t.newChange}>
  <Text>{t.operation}</Text>
  <Chips items={ops.map(o => ({ id: o.operationType, label: codeLabel('operation', o.operationType, langOf(t)) }))} active={current.operationType} onSelect={setOp} />
  {/* The key gives each change type its own records, selection, draft and requests, so nothing carries over from the previous one. */}
  <ChangeForm key={current.operationType + '/' + current.recordType} t={t} c={c} uuid={uuid} current={current} synced={v?.lastSyncAt + '/' + v?.referenceAt} />
 </Card>;
}

/** Form for one change of a record, stored on the phone and sent later. Frozen records are not offered. */
function ChangeForm({ t, c, uuid, current, synced }: { t: Dict; c: MobileController; uuid: () => string; current: Operation; synced: string }) {
 const type = current.recordType;
 const [list, setList] = useState<Part<Head> | null>(null);
 const [failed, setFailed] = useState(false);
 const [reading, setReading] = useState(false);
 const [rec, setRec] = useState('');
 const [field, setField] = useState('');
 const [value, setValue] = useState('');
 const [sending, setSending] = useState(false);
 const [msg, setMsg] = useState<{ text: string; alert: boolean } | null>(null);
 const request = useRef(0);
 const pagesRead = useRef(0);
 /** `more` continues after the pages already shown. Otherwise those pages are read again from the start. A newer request makes an older reply void. */
 const read = useCallback(async (more: Part<Head> | null) => {
  const n = ++request.current;
  const api = c.offlineApi();
  setReading(true);
  const r = api ? await readHeads(api, type, more?.next ?? 0, more ? 0 : pagesRead.current) : null;
  if (n !== request.current) return;
  setReading(false); setFailed(!r?.ok);
  if (!r?.ok) { setList(null); return; }
  pagesRead.current = r.value.pages;
  setList({ ...r.value, items: mergeBy(h => h.recordKey, more?.items ?? [], r.value.items) });
 }, [c, type]);
 useEffect(() => { void read(null); return () => { request.current++; }; }, [read, synced]);
 const heads = (list?.items ?? []).filter(h => !h.frozen);
 const head = heads.find(h => h.recordKey === rec);
 const choose = (key: string) => {
  if (sending || key === rec) return;
  if (rec) { setField(''); setValue(''); }
  setRec(key); setMsg(null);
 };
 // One command id per set of inputs: pressing again after a storage error queues the same change, never a second copy.
 const pendingCommand = useRef<{ key: string; id: string } | null>(null);
 const submit = async () => {
  const d = c.offlineDevice();
  if (!d || !head || head.recordType !== type || sending) return;
  const now = Date.now();
  const key = JSON.stringify([head.recordType, head.recordKey, head.headVersion, head.ownershipEpoch, current.operationType, field, value]);
  if (pendingCommand.current?.key !== key) pendingCommand.current = { key, id: uuid() };
  setSending(true);
  try {
   const r = await d.createCommand({ commandId: pendingCommand.current.id, operationType: current.operationType, recordType: head.recordType, recordKey: head.recordKey, baseVersion: head.headVersion, baseEpoch: head.ownershipEpoch, fields: [field], payload: { [field]: value }, createdLocalAt: new Date(now).toISOString(), expiresAt: new Date(now + current.maxQueueAgeMinutes * 60_000).toISOString() });
   setMsg(r.ok ? { text: t.queued, alert: false } : { text: t.refused + ': ' + codeLabel('reason', r.code, langOf(t)), alert: true });
   if (r.ok) { pendingCommand.current = null; setField(''); setValue(''); }
  } catch {
   // Nothing was kept on the device: say so instead of silently re-enabling the button.
   setMsg({ text: t.refused + ': ' + codeLabel('reason', 'offline_runtime_unavailable', langOf(t)), alert: true });
  } finally { setSending(false); }
 };
 return <>
  <Text>{t.chooseRecord}</Text>
  {heads.length ? <Chips items={heads.map(h => ({ id: h.recordKey, label: h.recordKey }))} active={rec} onSelect={choose} /> : null}
  {failed ? <><Note alert>{t.unavailable}</Note><Btn secondary label={t.retry} disabled={reading} onPress={() => { void read(null); }} /></>
   : !list ? <P muted>{t.loading}</P> : heads.length ? null : <P muted>{list.next === null ? t.noRecords : t.noRecordsYet}</P>}
  {list && list.next !== null ? <Btn secondary label={t.showMore} disabled={reading} onPress={() => { void read(list); }} /> : null}
  <Field label={t.field} value={field} onChange={setField} />
  <Field label={t.value} value={value} onChange={setValue} multiline />
  <Btn label={t.queue} disabled={!head || !field || !value || sending} onPress={() => { void submit(); }} />
  {msg ? <Note alert={msg.alert}>{msg.text}</Note> : null}
 </>;
}

type Item = Record<string, unknown>;
const LIST_PAGE = 25;
/** A list read from the server page by page. An older answer never replaces a newer one. */
function ServerList({ t, c, path, render }: { t: Dict; c: MobileController; path: string; render: (x: Item, i: number) => React.ReactNode }) {
 const [state, setState] = useState<{ list: Part<Item> | null; note: string | null }>({ list: null, note: null });
 const [reading, setReading] = useState(false);
 const request = useRef(0);
 const read = useCallback(async (more: Part<Item> | null) => {
  const n = ++request.current;
  const api = c.offlineApi();
  if (!api) { setState({ list: null, note: t.unavailable }); return; }
  setReading(true);
  const r = await readPage<Item>(api, path, more?.next ?? 0, LIST_PAGE);
  if (n !== request.current) return;
  setReading(false);
  if (r.ok) setState({ list: { ...r.value, items: mergeBy(x => x.id, more?.items ?? [], r.value.items) }, note: null });
  else setState({ list: null, note: r.status === 403 ? t.noPermission : t.unavailable + ' ' + codeLabel('reason', r.code, langOf(t)) });
 }, [c, path, t]);
 useEffect(() => { void read(null); return () => { request.current++; }; }, [read]);
 const { list } = state;
 return <>
  <Note>{t.readOnly}</Note>
  {state.note ? <Note alert>{state.note}</Note> : null}
  {list && list.items.length === 0 ? <Card><P muted>{t.listEmpty}</P></Card> : null}
  {list?.items.map(render)}
  {list && list.next !== null ? <Btn secondary label={t.showMore} disabled={reading} onPress={() => { void read(list); }} /> : null}
  <Btn secondary label={t.refresh} onPress={() => { void read(null); }} />
 </>;
}
