/**
 * M38 offline synchronization (port of apps/staff-mobile/OfflinePanel.tsx, packages/mobile-runtime/ui/StaffHome.tsx and the
 * device part of ui/SessionCard.tsx), restyled with the staff console kit. Status and the pending queue run on the device's own
 * sealed queue; conflicts, transfers and history are server lists, read-only here. Device enrolment is two-step: the phone
 * registers and shows a one-time code; a different authorized person activates it in the web device console.
 */
import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Linking, Platform, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AppText } from '../../src/components';
import { useA11y } from '../../src/a11y/A11yProvider';
import { space } from '../../src/theme';
import { KButton, KField, KHeading, KI, KMessage, KPanel, KPill, KScreen, KStat, useKit, type Kit } from '../../src/g7/kit';
import { offline, newUuid } from '../../src/offline/runtime';
import type { OfflineView, QueueRow } from '../../../../packages/offline-device-sdk/src/index.ts';
import { dict } from '../../../../packages/mobile-runtime/src/i18n.ts';
import type { Dict, Locale } from '../../../../packages/mobile-runtime/src/i18n.ts';
import { mergeBy, readHeads, readPage } from '../../../../packages/mobile-runtime/src/paging.ts';
import type { Head, Part } from '../../../../packages/mobile-runtime/src/paging.ts';
import { codeLabel, codeWords } from '../../../../packages/mobile-runtime/src/labels.ts';
import { apiCall } from '../../../../packages/mobile-runtime/src/enrollment.ts';
import { P, useCan } from '../../src/medicuria/permissions';
import { showDateTime } from '../../src/drawn/wire/util';

type Tab = 'S01' | 'S02' | 'S03' | 'S04' | 'S05';
type Operation = OfflineView['operations'][number];
const EXTRA = {
  en: { title: 'Offline synchronization', eyebrow: 'Offline', device: 'This device', lock: 'Lock', notConfigured: 'Offline synchronization is not set up in this build.', notSignedIn: 'Sign in again to use offline work on this device. If your role has no offline use, this stays off.', phoneOnly: 'Offline work is kept on a phone, not in a browser.', resolveWeb: 'Resolve conflicts on the web: Synchronization conflict review', resolveWebNone: 'Resolve conflicts on a hospital computer: Offline, then Synchronization conflict review.', signIn: 'Sign in', resolve: 'Resolve', keepLocal: 'Use the phone’s change', keepServer: 'Keep the hospital record', reasonPick: 'Reason', note: 'Note (at least 5 characters for Other)', confirmResolve: 'Record decision', resolved: 'Decision recorded.', changed: 'Fields that differ', current: 'Current hospital version', noReasons: 'No reasons are set up.', cancel: 'Close', ownChange: 'You made this change, so another person must decide it.', notRecorded: 'Decision not recorded' },
  fr: { title: 'Synchronisation hors ligne', eyebrow: 'Hors ligne', device: 'Cet appareil', lock: 'Verrouiller', notConfigured: 'La synchronisation hors ligne n’est pas configurée dans cette version.', notSignedIn: 'Reconnectez-vous pour travailler hors ligne sur cet appareil. Si votre rôle n’a pas d’usage hors ligne, cela reste désactivé.', phoneOnly: 'Le travail hors ligne est conservé sur un téléphone, pas dans un navigateur.', resolveWeb: 'Résoudre les conflits sur le web : Revue des conflits de synchronisation', resolveWebNone: 'Résolvez les conflits sur un ordinateur de l’hôpital : Hors ligne, puis Revue des conflits de synchronisation.', signIn: 'Se connecter', resolve: 'Résoudre', keepLocal: 'Garder la modification du téléphone', keepServer: 'Garder le dossier de l’hôpital', reasonPick: 'Motif', note: 'Note (au moins 5 caractères pour Autre)', confirmResolve: 'Enregistrer la décision', resolved: 'Décision enregistrée.', changed: 'Champs différents', current: 'Version actuelle de l’hôpital', noReasons: 'Aucun motif n’est configuré.', cancel: 'Fermer', ownChange: 'Vous avez fait cette modification : une autre personne doit décider.', notRecorded: 'Décision non enregistrée' },
} as const;
type Extra = (typeof EXTRA)[Locale];

/** Web page where conflicts are resolved. Only an https origin set at build time is used; without it the panel says where to go in words. */
/** Wall-clock time for command timestamps (read in the event handler, never during render). */
const clockNow = () => Date.now();

const CONFLICT_PATH = '/workforce/offline/synchronization-conflict-review';
function conflictUrl(): string | null {
  const raw = process.env.EXPO_PUBLIC_MEDICURIA_WEB_ORIGIN;
  if (!raw) return null;
  try { const u = new URL(raw); return u.protocol === 'https:' && !u.username && !u.password && (u.pathname === '/' || u.pathname === '') && !u.search && !u.hash ? u.origin + CONFLICT_PATH : null; } catch { return null; }
}

const useSnapshot = () => useSyncExternalStore(offline.subscribe, offline.snapshot);
/** The device's offline view, kept current while the runtime changes or emits. */
function useOfflineView(): OfflineView | null {
  const [v, setV] = useState<OfflineView | null>(null);
  useEffect(() => {
    let last = 0, off: () => void = () => undefined;
    const load = () => { const n = ++last; const d = offline.offlineDevice(); (d ? d.view() : Promise.resolve(null)).then((x) => { if (n === last) setV(x); }).catch(() => { if (n === last) setV(null); }); };
    const attach = () => { off(); const d = offline.offlineDevice(); off = d ? d.subscribe(load) : () => undefined; load(); };
    const stop = offline.onDevice(attach);
    attach();
    return () => { last++; stop(); off(); };
  }, []);
  return v;
}
const str = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : String(v));

function Row({ k, label, value }: { k: Kit; label: string; value: string | number }) {
  return (
    <View accessible accessibilityLabel={label + ': ' + value} style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: space(2) }}>
      <AppText variant="secondary" color={k.muted} style={{ flexShrink: 1 }}>{label}</AppText>
      <AppText weight="semibold" color={k.text} style={{ flexShrink: 1, textAlign: 'right' }}>{String(value)}</AppText>
    </View>
  );
}
function Chips<T extends string>({ k, items, active, onSelect }: { k: Kit; items: { id: T; label: string }[]; active: T; onSelect: (id: T) => void }) {
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
      {items.map((i) => <KButton key={i.id} k={k} height={44} kind={i.id === active ? 'primary' : 'ghost'} label={i.label} onPress={() => onSelect(i.id)} a11yLabel={i.label} />)}
    </View>
  );
}

export default function OfflineSync() {
  const { language } = useA11y();
  const locale: Locale = language === 'fr' ? 'fr' : 'en';
  const t = dict[locale], x = EXTRA[locale];
  const k = useKit(true);
  const s = useSnapshot();
  const v = useOfflineView();
  const [tab, setTab] = useState<Tab>('S01');
  const phone = Platform.OS === 'ios' || Platform.OS === 'android';
  return (
    <KScreen dark label={x.title}>
      <KHeading k={k} eyebrow={x.eyebrow} title={x.title} />
      {!phone ? <KMessage k={k} error text={x.phoneOnly} /> : <DevicePanel k={k} t={t} x={x} locale={locale} />}
      {s.status === 'READY' ? <>
        <Chips<Tab> k={k} items={(Object.keys(t.nav) as Tab[]).map((id) => ({ id, label: t.nav[id] }))} active={tab} onSelect={setTab} />
        {tab === 'S01' && <Status k={k} t={t} x={x} locale={locale} v={v} open={() => setTab('S02')} openConflicts={() => setTab('S03')} />}
        {tab === 'S02' && <Queue k={k} t={t} locale={locale} v={v} />}
        {tab === 'S03' && <Conflicts k={k} t={t} x={x} locale={locale} />}
        {tab === 'S04' && <ServerList k={k} t={t} locale={locale} path="/transfers" render={(r, i) => <KPanel key={i} k={k}><Row k={k} label={t.transferFrom} value={str(r.fromOwner)} /><Row k={k} label={t.transferTo} value={str(r.toOwner)} /><Row k={k} label={t.state_} value={str(r.status)} /><Row k={k} label={t.epoch} value={str(r.fromEpoch)} /></KPanel>} />}
        {tab === 'S05' && <ServerList k={k} t={t} locale={locale} path="/reconciliations" render={(r, i) => <KPanel key={i} k={k}><Row k={k} label={t.outcome} value={str(r.outcome)} /><Row k={k} label={t.reviewer} value={str(r.reviewer)} /><Row k={k} label={t.finalVersion} value={str(r.finalVersion)} /><Row k={k} label={t.evidence} value={typeof r.evidence === 'object' ? JSON.stringify(r.evidence) : str(r.evidence)} /></KPanel>} />}
      </> : null}
    </KScreen>
  );
}

/** Sign-in and enrolment state of this device (SessionCard without its own browser sign-in: the app's sign-in feeds it). */
function DevicePanel({ k, t, x, locale }: { k: Kit; t: Dict; x: Extra; locale: Locale }) {
  const s = useSnapshot();
  const router = useRouter();
  const busy = s.status === 'ENROLLING';
  if (s.status === 'NOT_CONFIGURED') return <KMessage k={k} error text={x.notConfigured} />;
  return (
    <KPanel k={k} label={x.device}>
      <AppText weight="semibold" color={k.text}>{t.status[s.status]}</AppText>
      {s.error && s.error !== 'offline_not_used' ? <KMessage k={k} error text={t.errors[s.error] ?? t.errorOther + ': ' + s.error} /> : null}
      {s.status === 'SIGNED_OUT' && !s.error ? <AppText color={k.muted}>{x.notSignedIn}</AppText> : null}
      {s.deviceId ? <Row k={k} label={t.deviceId} value={s.deviceId} /> : null}
      {s.verificationCode ? <>
        <Row k={k} label={t.codeLabel} value={s.verificationCode} />
        {s.codeExpiresAt ? <Row k={k} label={t.codeExpires} value={showDateTime(s.codeExpiresAt, locale)} /> : null}
        <AppText color={k.muted}>{t.codeHelp}</AppText>
      </> : s.status === 'AWAITING_VERIFICATION' ? <AppText color={k.muted}>{t.codeGone}</AppText> : null}
      {s.status === 'SIGNED_OUT' ? <KButton k={k} kind="ghost" label={x.signIn} onPress={() => router.navigate('/(staff)/sign-in' as never)} /> : null}
      {s.status === 'AWAITING_VERIFICATION' || (s.status === 'NOT_ENROLLED' && s.error !== 'offline_not_entitled' && s.error !== 'offline_not_used')
        ? <KButton k={k} icon={KI.refresh} label={t.checkActivation} loading={busy} onPress={() => { void offline.enroll(); }} /> : null}
    </KPanel>
  );
}

function Status({ k, t, x, locale, v, open, openConflicts }: { k: Kit; t: Dict; x: Extra; locale: Locale; v: OfflineView | null; open: () => void; openConflicts: () => void }) {
  const canResolve = useCan(P.offlineConflictResolve);
  const s = useSnapshot();
  const n = v?.counts;
  const link = conflictUrl();
  const alert = v && (v.indicator === 'OFFLINE' || v.indicator === 'SUSPENDED' || v.indicator === 'UNAVAILABLE' || v.indicator === 'WIPED');
  return (
    <KPanel k={k} label={t.nav.S01}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: space(2), flexWrap: 'wrap' }}>
        <AppText variant="secondary" color={k.muted}>{t.availability}</AppText>
        <KPill k={k} tone={!v ? 'neutral' : alert ? 'warning' : v.indicator === 'READY' ? 'success' : 'primary'} label={v ? t.indicator[v.indicator] : t.loading} />
      </View>
      <Row k={k} label={t.ownerCell} value={str(s.scope?.split('/')[0])} />
      <Row k={k} label={t.lastSync} value={v?.lastSyncAt ? showDateTime(new Date(v.lastSyncAt).toISOString(), locale) : t.never} />
      <Row k={k} label={t.referenceData} value={v?.referenceAt ? showDateTime(new Date(v.referenceAt).toISOString(), locale) : t.noReference} />
      {n ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        {(Object.keys(t.counts) as (keyof Dict['counts'])[]).map((key) => <KStat key={key} k={k} size={24} label={t.counts[key]} value={String(n[key])} />)}
      </View> : null}
      {n && n.pendingDomain > 0 ? <KMessage k={k} error text={t.state.PENDING_DOMAIN} /> : null}
      {n && n.conflicted > 0 && canResolve ? <KButton k={k} kind="ghost" label={x.resolve} onPress={openConflicts} /> : n && n.conflicted > 0 ? (link
        ? <KButton k={k} kind="ghost" label={x.resolveWeb} onPress={() => { void Linking.openURL(link); }} />
        : <AppText color={k.muted}>{x.resolveWebNone}</AppText>) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
        <KButton k={k} icon={KI.refresh} label={t.syncNow} disabled={!v?.unlocked || v.indicator === 'WIPED'} onPress={() => { void offline.offlineDevice()?.syncNow(); }} />
        <KButton k={k} kind="ghost" label={t.inspect} onPress={open} />
        {v?.unlocked && v.indicator !== 'WIPED' ? <KButton k={k} kind="ghost" label={x.lock} onPress={() => { void offline.offlineDevice()?.lock('locked'); }} /> : null}
      </View>
    </KPanel>
  );
}

function RowCard({ k, t, locale, r }: { k: Kit; t: Dict; locale: Locale; r: QueueRow }) {
  const [open, setOpen] = useState(false);
  const known = (t.state as Record<string, string>)[r.state];
  // Words, not codes; the duplicate-request key stays internal.
  return (
    <KPanel k={k}>
      <Row k={k} label={t.action} value={codeLabel('operation', r.operationType, locale) + ' · ' + codeLabel('record', r.recordType, locale)} />
      <Row k={k} label={t.state_} value={known ?? codeWords(r.state)} />
      {open ? <>
        <Row k={k} label={t.record} value={r.recordTag} />
        <Row k={k} label={t.localTime} value={showDateTime(r.createdLocalAt, locale)} />
        <Row k={k} label={t.attempts} value={r.attempts} />
        {r.code ? <Row k={k} label={t.reason} value={codeLabel('reason', r.code, locale)} /> : null}
      </> : null}
      <KButton k={k} kind="ghost" height={44} label={open ? t.close : t.open} onPress={() => setOpen(!open)} />
    </KPanel>
  );
}

function Queue({ k, t, locale, v }: { k: Kit; t: Dict; locale: Locale; v: OfflineView | null }) {
  return <>
    {v && v.rows.length === 0 ? <KPanel k={k}><AppText color={k.muted}>{t.queueEmpty}</AppText></KPanel> : null}
    {v?.rows.map((r) => <RowCard key={r.seq} k={k} t={t} locale={locale} r={r} />)}
    <NewChange k={k} t={t} locale={locale} v={v} />
  </>;
}

/** Only contract-approved operations on server-published records can be chosen, and the SDK's admission gate still decides. */
function NewChange({ k, t, locale, v }: { k: Kit; t: Dict; locale: Locale; v: OfflineView | null }) {
  const ops = v?.operations ?? [];
  const [op, setOp] = useState('');
  const current = ops.find((o) => o.operationType === op) ?? ops[0];
  if (!current) return <KPanel k={k} label={t.newChange}><AppText weight="semibold" color={k.text}>{t.newChange}</AppText><AppText color={k.muted}>{t.noOperations}</AppText></KPanel>;
  return (
    <KPanel k={k} label={t.newChange}>
      <AppText weight="semibold" color={k.text}>{t.newChange}</AppText>
      <AppText variant="secondary" color={k.muted}>{t.operation}</AppText>
      <Chips k={k} items={ops.map((o) => ({ id: o.operationType, label: codeLabel('operation', o.operationType, locale) }))} active={current.operationType} onSelect={setOp} />
      {/* The key gives each change type its own records, selection, draft and requests, so nothing carries over from the previous one. */}
      <ChangeForm key={current.operationType + '/' + current.recordType} k={k} t={t} locale={locale} current={current} synced={v?.lastSyncAt + '/' + v?.referenceAt} />
    </KPanel>
  );
}

function ChangeForm({ k, t, locale, current, synced }: { k: Kit; t: Dict; locale: Locale; current: Operation; synced: string }) {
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
    const api = offline.offlineApi();
    setReading(true);
    const r = api ? await readHeads(api, type, more?.next ?? 0, more ? 0 : pagesRead.current) : null;
    if (n !== request.current) return;
    setReading(false); setFailed(!r?.ok);
    if (!r?.ok) { setList(null); return; }
    pagesRead.current = r.value.pages;
    setList({ ...r.value, items: mergeBy((h) => h.recordKey, more?.items ?? [], r.value.items) });
  }, [type]);
  useEffect(() => {
    // Start the read after the effect (no synchronous setState in the effect body); a newer request voids an older reply.
    const req = request;
    queueMicrotask(() => { void read(null); });
    return () => { req.current++; };
  }, [read, synced]);
  const heads = (list?.items ?? []).filter((h) => !h.frozen);
  const head = heads.find((h) => h.recordKey === rec);
  const choose = (key: string) => {
    if (sending || key === rec) return;
    if (rec) { setField(''); setValue(''); }
    setRec(key); setMsg(null);
  };
  // One command id per set of inputs: pressing again after a storage error queues the same change, never a second copy.
  const pendingCommand = useRef<{ key: string; id: string } | null>(null);
  const submit = async () => {
    const d = offline.offlineDevice();
    if (!d || !head || head.recordType !== type || sending) return;
    const now = clockNow();
    const key = JSON.stringify([head.recordType, head.recordKey, head.headVersion, head.ownershipEpoch, current.operationType, field, value]);
    if (pendingCommand.current?.key !== key) pendingCommand.current = { key, id: newUuid() };
    setSending(true);
    try {
      const r = await d.createCommand({ commandId: pendingCommand.current.id, operationType: current.operationType, recordType: head.recordType, recordKey: head.recordKey, baseVersion: head.headVersion, baseEpoch: head.ownershipEpoch, fields: [field], payload: { [field]: value }, createdLocalAt: new Date(now).toISOString(), expiresAt: new Date(now + current.maxQueueAgeMinutes * 60_000).toISOString() });
      setMsg(r.ok ? { text: t.queued, alert: false } : { text: t.refused + ': ' + codeLabel('reason', r.code, locale), alert: true });
      if (r.ok) { pendingCommand.current = null; setField(''); setValue(''); }
    } catch {
      // Nothing was kept on the device: say so instead of silently re-enabling the button.
      setMsg({ text: t.refused + ': ' + codeLabel('reason', 'offline_runtime_unavailable', locale), alert: true });
    } finally { setSending(false); }
  };
  return <>
    <AppText variant="secondary" color={k.muted}>{t.chooseRecord}</AppText>
    {heads.length ? <Chips k={k} items={heads.map((h) => ({ id: h.recordKey, label: h.recordKey }))} active={rec} onSelect={choose} /> : null}
    {failed ? <><KMessage k={k} error text={t.unavailable} /><KButton k={k} kind="ghost" label={t.retry} disabled={reading} onPress={() => { void read(null); }} /></>
      : !list ? <AppText color={k.muted}>{t.loading}</AppText> : heads.length ? null : <AppText color={k.muted}>{list.next === null ? t.noRecords : t.noRecordsYet}</AppText>}
    {list && list.next !== null ? <KButton k={k} kind="ghost" label={t.showMore} disabled={reading} onPress={() => { void read(list); }} /> : null}
    <KField k={k} label={t.field} value={field} onChangeText={setField} autoCapitalize="none" />
    <KField k={k} label={t.value} value={value} onChangeText={setValue} multiline />
    <KButton k={k} label={t.queue} disabled={!head || !field || !value || sending} loading={sending} onPress={() => { void submit(); }} />
    {msg ? <KMessage k={k} error={msg.alert} text={msg.text} /> : null}
  </>;
}

type Item = Record<string, unknown>;
type Reason = { code: string; en: string; fr: string };
/**
 * Conflicts list with in-app resolution (offline-sync-core SyncService.resolve). The service keeps every rule: m38:conflict_resolve, an open
 * conflict, the conflict's version, a configured reason (OTHER needs a 5-character note), a resolver other than the author, and for
 * ACCEPT_LOCAL the current head version, an unchanged ownership epoch and an unfrozen record. The phone only sends what the person chose.
 */
function Conflicts({ k, t, x, locale }: { k: Kit; t: Dict; x: Extra; locale: Locale }) {
  const canResolve = useCan(P.offlineConflictResolve);
  const [reasons, setReasons] = useState<Reason[] | null>(null);
  const [gen, setGen] = useState(0);
  useEffect(() => {
    const api = offline.offlineApi();
    if (!api || !canResolve) return;
    let live = true;
    void apiCall<{ settings?: { key: string; value: unknown }[] }>(api, 'GET', '/facility-settings').then((r) => {
      if (!live || !r.ok) return;
      const v = r.value?.settings?.find((s) => s.key === 'conflict_reasons')?.value;
      setReasons(Array.isArray(v) ? (v as Reason[]).filter((c) => typeof c?.code === 'string') : []);
    });
    return () => { live = false; };
  }, [canResolve]);
  return <ServerList key={gen} k={k} t={t} locale={locale} path="/conflicts" readOnly={!canResolve} render={(r, i) => (
    <ConflictCard key={String(r.id ?? i)} k={k} t={t} x={x} locale={locale} r={r} reasons={canResolve ? reasons : null} done={() => setGen((g) => g + 1)} />
  )} />;
}

function ConflictCard({ k, t, x, locale, r, reasons, done }: { k: Kit; t: Dict; x: Extra; locale: Locale; r: Item; reasons: Reason[] | null; done: () => void }) {
  const [open, setOpen] = useState(false);
  const [choice, setChoice] = useState<'ACCEPT_LOCAL' | 'KEEP_AUTHORITATIVE'>('KEEP_AUTHORITATIVE');
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [sending, setSending] = useState(false);
  const [msg, setMsg] = useState<{ text: string; alert: boolean } | null>(null);
  const pending = useRef<{ sig: string; id: string } | null>(null);
  const fields = Array.isArray(r.differingFields) ? (r.differingFields as unknown[]).join(', ') : str(r.differingFields);
  const noteOk = reason !== 'OTHER' || note.trim().length >= 5;
  const submit = async () => {
    const api = offline.offlineApi();
    if (!api || !reason || !noteOk || sending) return;
    const body = { expectedVersion: Number(r.version), resolution: choice, reasonCode: reason, note: note.trim() || null, expectedHeadVersion: Number(r.currentHeadVersion) };
    const sig = JSON.stringify([r.id, body]);
    if (pending.current?.sig !== sig) pending.current = { sig, id: newUuid() };
    setSending(true); setMsg(null);
    const res = await apiCall(api, 'POST', `/conflicts/${encodeURIComponent(String(r.id))}/resolution`, body, pending.current.id);
    setSending(false);
    if (res.ok) { pending.current = null; setMsg({ text: x.resolved, alert: false }); done(); return; }
    if (res.code === 'stale_version' || res.code === 'head_moved' || res.code === 'epoch_changed') pending.current = null;
    setMsg({ text: res.status === 403 ? t.noPermission : res.code === 'resolver_must_be_independent' ? x.ownChange : x.notRecorded + ': ' + codeLabel('reason', res.code, locale), alert: true });
  };
  return (
    <KPanel k={k}>
      <Row k={k} label={t.conflictKind} value={codeWords(str(r.kind))} />
      <Row k={k} label={t.action} value={codeLabel('operation', str(r.operationType), locale) + ' · ' + codeLabel('record', str(r.recordType), locale)} />
      <Row k={k} label={t.state_} value={codeWords(str(r.status))} />
      <Row k={k} label={x.changed} value={fields} />
      <Row k={k} label={t.version} value={str(r.localBaseVersion)} />
      <Row k={k} label={x.current} value={str(r.currentHeadVersion)} />
      {r.status === 'OPEN' && reasons ? (open ? <>
        <Chips k={k} items={[{ id: 'KEEP_AUTHORITATIVE' as const, label: x.keepServer }, { id: 'ACCEPT_LOCAL' as const, label: x.keepLocal }]} active={choice} onSelect={setChoice} />
        <AppText variant="secondary" color={k.muted}>{x.reasonPick}</AppText>
        {reasons.length ? <Chips k={k} items={reasons.map((c) => ({ id: c.code, label: locale === 'fr' ? c.fr : c.en }))} active={reason} onSelect={setReason} /> : <AppText color={k.muted}>{x.noReasons}</AppText>}
        <KField k={k} label={x.note} value={note} onChangeText={setNote} multiline maxLength={500} />
        <KButton k={k} label={x.confirmResolve} disabled={!reason || !noteOk || sending} loading={sending} onPress={() => { void submit(); }} />
        <KButton k={k} kind="ghost" height={44} label={x.cancel} onPress={() => setOpen(false)} />
      </> : <KButton k={k} kind="ghost" height={44} label={x.resolve} onPress={() => setOpen(true)} />) : null}
      {msg ? <KMessage k={k} error={msg.alert} text={msg.text} /> : null}
    </KPanel>
  );
}
const LIST_PAGE = 25;
function ServerList({ k, t, locale, path, render, readOnly = true }: { k: Kit; t: Dict; locale: Locale; path: string; render: (x: Item, i: number) => React.ReactNode; readOnly?: boolean }) {
  const [state, setState] = useState<{ list: Part<Item> | null; note: string | null }>({ list: null, note: null });
  const [reading, setReading] = useState(false);
  const request = useRef(0);
  const read = useCallback(async (more: Part<Item> | null) => {
    const n = ++request.current;
    const api = offline.offlineApi();
    if (!api) { setState({ list: null, note: t.unavailable }); return; }
    setReading(true);
    const r = await readPage<Item>(api, path, more?.next ?? 0, LIST_PAGE);
    if (n !== request.current) return;
    setReading(false);
    if (r.ok) setState({ list: { ...r.value, items: mergeBy((x) => x.id, more?.items ?? [], r.value.items) }, note: null });
    else setState({ list: null, note: r.status === 403 ? t.noPermission : t.unavailable + ' ' + codeLabel('reason', r.code, locale) });
  }, [path, t, locale]);
  useEffect(() => {
    const req = request;
    queueMicrotask(() => { void read(null); });
    return () => { req.current++; };
  }, [read]);
  const { list } = state;
  return <>
    {readOnly ? <AppText color={k.muted}>{t.readOnly}</AppText> : null}
    {state.note ? <KMessage k={k} error text={state.note} /> : null}
    {list && list.items.length === 0 ? <KPanel k={k}><AppText color={k.muted}>{t.listEmpty}</AppText></KPanel> : null}
    {list?.items.map(render)}
    {list && list.next !== null ? <KButton k={k} kind="ghost" label={t.showMore} disabled={reading} onPress={() => { void read(list); }} /> : null}
    <KButton k={k} kind="ghost" icon={KI.refresh} label={t.refresh} onPress={() => { void read(null); }} />
  </>;
}
