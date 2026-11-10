import React, { useCallback, useEffect, useState } from 'react';
import { Text } from 'react-native';
import type { OfflineView, QueueRow } from '../../offline-device-sdk/src/index.ts';
import { apiCall } from '../src/enrollment.ts';
import { MobileController } from '../src/controller.ts';
import { dict } from '../src/i18n.ts';
import type { Dict, Locale } from '../src/i18n.ts';
import { Btn, Card, Chips, Field, Note, P, Row } from './kit';
import { useSnapshot } from './SessionCard';

type Tab = 'S01' | 'S02' | 'S03' | 'S04' | 'S05';
type Head = { recordType: string; recordKey: string; ownershipEpoch: number; headVersion: number; frozen: boolean };
type Props = { controller: MobileController; locale: Locale; uuid: () => string };

function useOfflineView(c: MobileController) {
 const [v, setV] = useState<OfflineView | null>(null);
 useEffect(() => {
  const d = c.offlineDevice();
  if (!d) return;
  let live = true;
  const load = () => { d.view().then(x => { if (live) setV(x); }).catch(() => { if (live) setV(null); }); };
  load();
  const off = d.subscribe(load);
  return () => { live = false; off(); };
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
 return <Card>
  <Row label={t.action} value={r.operationType + ' · ' + r.recordType} />
  <Row label={t.state_} value={known ?? r.state} />
  {open && <><Row label={t.record} value={r.recordTag} /><Row label={t.localTime} value={new Date(r.createdLocalAt).toLocaleString(locale)} /><Row label={t.idempotency} value={r.idempotencyRef} /><Row label={t.attempts} value={r.attempts} />{r.code ? <Row label={t.reason} value={r.code.replace(/_/g, ' ')} /> : null}</>}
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
 const [op, setOp] = useState(0);
 const [heads, setHeads] = useState<Head[]>([]);
 const [rec, setRec] = useState(0);
 const [field, setField] = useState('');
 const [value, setValue] = useState('');
 const [msg, setMsg] = useState<{ text: string; alert: boolean } | null>(null);
 const current = ops[op];
 useEffect(() => {
  const api = c.offlineApi();
  if (!api || !current) return;
  void apiCall<{ items: Head[] }>(api, 'GET', '/heads?size=100').then(r => setHeads(r.ok ? r.value.items.filter(h => h.recordType === current.recordType && !h.frozen) : []));
 }, [c, current]);
 const head = heads[rec];
 if (!current) return <Card title={t.newChange}><P muted>{t.noOperations}</P></Card>;
 const submit = async () => {
  const d = c.offlineDevice();
  if (!d || !head) return;
  const now = Date.now();
  const r = await d.createCommand({ commandId: uuid(), operationType: current.operationType, recordType: current.recordType, recordKey: head.recordKey, baseVersion: head.headVersion, baseEpoch: head.ownershipEpoch, fields: [field], payload: { [field]: value }, createdLocalAt: new Date(now).toISOString(), expiresAt: new Date(now + current.maxQueueAgeMinutes * 60_000).toISOString() });
  setMsg(r.ok ? { text: t.queued, alert: false } : { text: t.refused + ': ' + r.code.replace(/_/g, ' '), alert: true });
  if (r.ok) { setField(''); setValue(''); }
 };
 return <Card title={t.newChange}>
  <Text>{t.operation}</Text>
  <Chips items={ops.map((o, i) => ({ id: String(i), label: o.operationType }))} active={String(op)} onSelect={x => { setOp(Number(x)); setRec(0); }} />
  <Text>{t.chooseRecord}</Text>
  {heads.length ? <Chips items={heads.map((h, i) => ({ id: String(i), label: h.recordKey }))} active={String(rec)} onSelect={x => setRec(Number(x))} /> : <P muted>{t.noRecords}</P>}
  <Field label={t.field} value={field} onChange={setField} />
  <Field label={t.value} value={value} onChange={setValue} multiline />
  <Btn label={t.queue} disabled={!head || !field || !value} onPress={() => { void submit(); }} />
  {msg ? <Note alert={msg.alert}>{msg.text}</Note> : null}
 </Card>;
}

type Item = Record<string, unknown>;
function ServerList({ t, c, path, render }: { t: Dict; c: MobileController; path: string; render: (x: Item, i: number) => React.ReactNode }) {
 const [state, setState] = useState<{ items: Item[] | null; note: string | null }>({ items: null, note: null });
 const load = useCallback(() => {
  const api = c.offlineApi();
  if (!api) { setState({ items: null, note: t.unavailable }); return; }
  void apiCall<{ items?: Item[] }>(api, 'GET', path).then(r => {
   if (r.ok) setState({ items: r.value.items ?? [], note: null });
   else setState({ items: null, note: r.status === 403 ? t.noPermission : t.unavailable + ' (' + r.code.replace(/_/g, ' ') + ')' });
  });
 }, [c, path, t]);
 useEffect(load, [load]);
 return <>
  <Note>{t.readOnly}</Note>
  {state.note ? <Note alert>{state.note}</Note> : null}
  {state.items && state.items.length === 0 ? <Card><P muted>{t.listEmpty}</P></Card> : null}
  {state.items?.map(render)}
  <Btn secondary label={t.refresh} onPress={load} />
 </>;
}
