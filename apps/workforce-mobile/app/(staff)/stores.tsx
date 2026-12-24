import React, { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { AppText, Badge, Button, ListRow, RowAction, Screen, StateView } from '../../src/components';
import { space } from '../../src/theme';
import { P, useCan } from '../../src/medicuria/permissions';
import { createItem, fieldText, listItems, REF, transitionItem, UUID_RE, type OpsItem } from '../../src/stores/ops';
import {
  balances, captureCount, openCounts, procurement, RECEIPT_CONDITIONS, recordReceipt, reviewCount,
  type Balance, type OpenCount, type ProcSummary,
} from '../../src/stores/api';
import { Chips, errorText, Field, NoticeView, Section, useSender, useWords } from '../../src/stores/kit';
import { money, supplierOptions, unitNames } from '../../src/drawn/wire/supply/common';

/**
 * Storekeeper (non-medication stores M22 and goods receiving M21, operations-core). Pharmacy stock stays on pharmacy-stock.
 * Ward requests: M22 STOCK_REQUEST create -> APPROVE_REQUEST (another person) -> FULFIL_REQUEST (issue note reference).
 * Goods received: M21 requisitions in ORDERED, receipt lines recorded per purchase line. Stock count: count per lot/bin, reviewed by
 * someone else. Approvals: M21 requisitions in SUBMITTED, approve or reject (never the requester; the server refuses it).
 */
const W = {
  title: { en: 'Stores', fr: 'Magasin' },
  noAccess: { en: 'Your job does not include stores work.', fr: 'Votre poste ne comprend pas le travail du magasin.' },
  tabRequests: { en: 'Ward requests', fr: 'Demandes des services' },
  tabReceive: { en: 'Goods received', fr: 'Réception' },
  tabCount: { en: 'Stock count', fr: 'Inventaire' },
  tabApprove: { en: 'Purchase approvals', fr: 'Approbation des achats' },
  newRequest: { en: 'New ward request', fr: 'Nouvelle demande' },
  itemTitle: { en: 'What is needed (title)', fr: 'Article demandé (titre)' },
  sku: { en: 'Item code (SKU)', fr: 'Code article (SKU)' },
  quantity: { en: 'Quantity', fr: 'Quantité' },
  requestedBy: { en: 'Requesting ward or unit code', fr: 'Code du service demandeur' },
  note: { en: 'Note (optional)', fr: 'Remarque (facultatif)' },
  send: { en: 'Send request', fr: 'Envoyer la demande' },
  sent: { en: 'Request sent. Another person must approve it.', fr: 'Demande envoyée. Une autre personne doit l’approuver.' },
  approve: { en: 'Approve', fr: 'Approuver' },
  reject: { en: 'Reject', fr: 'Rejeter' },
  cancelRequest: { en: 'Cancel request', fr: 'Annuler la demande' },
  issue: { en: 'Issue to ward', fr: 'Délivrer au service' },
  issueRef: { en: 'Issue note number', fr: 'Numéro du bon de sortie' },
  issued: { en: 'Issued.', fr: 'Délivré.' },
  approved: { en: 'Approved.', fr: 'Approuvé.' },
  rejected: { en: 'Rejected.', fr: 'Rejeté.' },
  cancelled: { en: 'Cancelled.', fr: 'Annulé.' },
  noRequests: { en: 'No ward requests.', fr: 'Aucune demande.' },
  noOrders: { en: 'No orders waiting for delivery.', fr: 'Aucune commande en attente de livraison.' },
  noSubmitted: { en: 'No purchase requests waiting for approval.', fr: 'Aucune demande d’achat à approuver.' },
  noItems: { en: 'No stock items.', fr: 'Aucun article en stock.' },
  noOpenCounts: { en: 'No counts waiting for review.', fr: 'Aucun comptage à revoir.' },
  receive: { en: 'Record delivery', fr: 'Enregistrer la livraison' },
  receiptRef: { en: 'Delivery note number', fr: 'Numéro du bon de livraison' },
  received: { en: 'Received', fr: 'Reçu' },
  accepted: { en: 'Accepted', fr: 'Accepté' },
  condition: { en: 'Condition', fr: 'État' },
  GOOD: { en: 'Good', fr: 'Bon' }, SHORT: { en: 'Short', fr: 'Manquant' }, DAMAGED: { en: 'Damaged', fr: 'Endommagé' }, REJECTED: { en: 'Rejected', fr: 'Refusé' },
  recorded: { en: 'Delivery recorded.', fr: 'Livraison enregistrée.' },
  markReceived: { en: 'Mark order received', fr: 'Marquer la commande reçue' },
  ordered: { en: 'Ordered', fr: 'Commandé' },
  orderNo: { en: 'Order number', fr: 'Numéro de commande' },
  needsBatch: { en: 'This order holds articles kept by batch and bin. Record the delivery with “Receive goods” on the receiving page, or on the hospital computer.', fr: 'Cette commande contient des articles suivis par lot et par case. Enregistrez la livraison avec « Réceptionner » sur la page des réceptions, ou sur l’ordinateur de l’hôpital.' },
  line: { en: 'Line', fr: 'Ligne' },
  noLines: { en: 'This order has no lines.', fr: 'Cette commande n’a pas de lignes.' },
  supplier: { en: 'Supplier', fr: 'Fournisseur' },
  amount: { en: 'Amount', fr: 'Montant' },
  costCentre: { en: 'Cost centre', fr: 'Centre de coût' },
  count: { en: 'Count', fr: 'Compter' },
  counted: { en: 'Counted on shelf', fr: 'Compté en rayon' },
  saveCount: { en: 'Save count', fr: 'Enregistrer le comptage' },
  countSaved: { en: 'Count saved. Another person reviews any difference.', fr: 'Comptage enregistré. Une autre personne revoit tout écart.' },
  onHand: { en: 'On hand', fr: 'En stock' },
  available: { en: 'Available', fr: 'Disponible' },
  lotBin: { en: 'Lot / bin', fr: 'Lot / emplacement' },
  noBalances: { en: 'No stock recorded for this item.', fr: 'Aucun stock enregistré pour cet article.' },
  waitingReview: { en: 'Counts waiting for review', fr: 'Comptages à revoir' },
  expected: { en: 'Expected', fr: 'Attendu' },
  variance: { en: 'Difference', fr: 'Écart' },
  acceptCount: { en: 'Accept count', fr: 'Accepter le comptage' },
  rejectCount: { en: 'Reject count', fr: 'Rejeter le comptage' },
  reviewed: { en: 'Review recorded.', fr: 'Revue enregistrée.' },
  status: { en: 'Status', fr: 'Statut' },
  STOCK_REQUESTED: { en: 'Waiting for approval', fr: 'En attente d’approbation' },
  STOCK_APPROVED: { en: 'Approved, to issue', fr: 'Approuvée, à délivrer' },
  STOCK_FULFILLED: { en: 'Issued', fr: 'Délivrée' },
  STOCK_CANCELLED: { en: 'Cancelled', fr: 'Annulée' },
};
type Tab = 'requests' | 'receive' | 'count' | 'approve';
const statusTone = (s: string) => (s.endsWith('CANCELLED') || s === 'REJECTED' ? 'neutral' : s.endsWith('FULFILLED') ? 'success' : 'primary') as 'neutral' | 'success' | 'primary';

export default function Stores() {
  const t = useWords(W);
  const can = {
    read: useCan(P.storesRead), procRead: useCan(P.procRead), create: useCan(P.storesCreate), approve: useCan(P.storesApprove),
    issue: useCan(P.storesIssue), cancel: useCan(P.storesReserve), count: useCan(P.storesCount), adjust: useCan(P.storesAdjust),
    receive: useCan(P.procReceive), procApprove: useCan(P.procApprove),
  };
  const tabs: { key: Tab; label: string; show: boolean }[] = [
    { key: 'requests', label: t.tabRequests, show: can.read },
    { key: 'receive', label: t.tabReceive, show: can.receive },
    { key: 'count', label: t.tabCount, show: can.count || can.adjust },
    { key: 'approve', label: t.tabApprove, show: can.procApprove },
  ];
  const visible = tabs.filter((x) => x.show);
  const [tab, setTab] = useState<Tab | null>(null);
  const current = tab && visible.some((x) => x.key === tab) ? tab : visible[0]?.key ?? null;

  const [m22, setM22] = useState<OpsItem[] | null>(null);
  const [m21, setM21] = useState<OpsItem[] | null>(null);
  const [counts, setCounts] = useState<OpenCount[] | null>(null);
  const [suppliers, setSuppliers] = useState<Record<string, string>>({});
  const [unit, setUnit] = useState<(code: string) => string>(() => (code: string) => code);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [form, setForm] = useState<Record<string, string>>({});
  const set = (k: string, v: string) => setForm((f) => ({ ...f, [k]: v }));

  const load = useCallback(async () => {
    try {
      const [a, b, c] = await Promise.all([
        can.read ? listItems('M22', 100) : Promise.resolve([] as OpsItem[]),
        can.procRead || can.receive || can.procApprove ? listItems('M21', 100) : Promise.resolve([] as OpsItem[]),
        can.read && (can.count || can.adjust) ? openCounts() : Promise.resolve([] as OpenCount[]),
      ]);
      setM22(a); setM21(b); setCounts(c); setError(null);
    } catch (e) { setError(errorText(t.lang, e)); }
    // Names only: a person who may not read them still sees the list.
    if (can.procRead) supplierOptions().then((all) => setSuppliers(Object.fromEntries(all.map((o) => [o.value, o.label]))), () => undefined);
    unitNames(t.lang).then((name) => setUnit(() => name), () => undefined);
  }, [can.read, can.procRead, can.receive, can.procApprove, can.count, can.adjust, t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  const { send, busy, notice, setNotice } = useSender(t.lang, load);
  const choose = (id: string | null) => { setOpen(open === id ? null : id); setForm({}); setNotice(null); };

  if (!visible.length) return <Screen><StateView kind="empty" message={t.title} detail={t.noAccess} /></Screen>;
  const supplier = (x: OpsItem) => { const ref = fieldText(x, 'supplierRef'); return suppliers[ref] ?? (!ref || UUID_RE.test(ref) ? t.none : ref); };
  const requests = (m22 ?? []).filter((x) => x.recordType === 'STOCK_REQUEST');
  const stockItems = (m22 ?? []).filter((x) => x.recordType === 'STOCK_ITEM');
  const ordered = (m21 ?? []).filter((x) => x.recordType === 'REQUISITION' && x.status === 'ORDERED');
  const submitted = (m21 ?? []).filter((x) => x.recordType === 'REQUISITION' && x.status === 'SUBMITTED');
  const word = (k: string) => (W as Record<string, { en: string; fr: string }>)[k]?.[t.lang] ?? k;

  const newRequest = () => {
    const qty = Number(form.qty);
    if (!form.title?.trim() || !form.sku?.trim() || !form.requestedBy?.trim() || !Number.isInteger(qty) || qty < 1) { setNotice({ kind: 'problem', text: t.required }); return; }
    if (!REF.test(form.sku.trim()) || !REF.test(form.requestedBy.trim())) { setNotice({ kind: 'problem', text: t.badRef }); return; }
    const fields: Record<string, unknown> = { title: form.title.trim(), sku: form.sku.trim(), quantity: qty, requestedByRef: form.requestedBy.trim() };
    if (form.note?.trim()) fields.description = form.note.trim();
    send(`new|${JSON.stringify(fields)}`, (k) => createItem('M22', 'STOCK_REQUEST', fields, k), t.sent, () => { setForm({}); setOpen(null); });
  };
  const step = (mod: 'M21' | 'M22', item: OpsItem, action: string, fields: Record<string, unknown>, ok: string) =>
    send(`${item.id}|${item.version}|${action}|${JSON.stringify(fields)}`, (k) => transitionItem(mod, item, action, fields, k), ok, () => { setOpen(null); setForm({}); });

  return (
    <Screen avoidKeyboard>
      <View style={{ gap: space(3), paddingBottom: space(8) }}>
        <AppText variant="title" accessibilityRole="header">{t.title}</AppText>
        {visible.length > 1 ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
            {visible.map((x) => <RowAction key={x.key} label={x.label} icon={x.key === 'requests' ? 'list' : x.key === 'receive' ? 'box' : x.key === 'count' ? 'clipboard' : 'shieldCheck'}
              tone={current === x.key ? 'primary' : 'secondary'} onPress={() => { setTab(x.key); choose(null); }} />)}
          </View>
        ) : null}
        {!open ? <NoticeView notice={notice} /> : null}
        {error ? <StateView kind="error" message={error} onRetry={load} retryLabel={t.retry} /> : null}
        {!error && !m22 ? <StateView kind="loading" message={t.loading} /> : null}

        {m22 && current === 'requests' ? (
          <View style={{ gap: space(3) }}>
            {can.create ? <RowAction label={t.newRequest} icon="plus" tone={open === 'new' ? 'primary' : 'secondary'} onPress={() => choose('new')} /> : null}
            {open === 'new' ? (
              <View style={{ gap: space(2) }}>
                <Field label={t.itemTitle} value={form.title ?? ''} onChangeText={(v) => set('title', v)} />
                <Field label={t.sku} value={form.sku ?? ''} onChangeText={(v) => set('sku', v)} autoCapitalize="characters" />
                <Field label={t.quantity} value={form.qty ?? ''} onChangeText={(v) => set('qty', v.replace(/\D/g, ''))} keyboardType="number-pad" />
                <Field label={t.requestedBy} value={form.requestedBy ?? ''} onChangeText={(v) => set('requestedBy', v)} autoCapitalize="characters" />
                <Field label={t.note} value={form.note ?? ''} onChangeText={(v) => set('note', v)} />
                <NoticeView notice={notice} />
                <Button label={t.send} onPress={newRequest} loading={busy} disabled={busy} />
              </View>
            ) : null}
            {requests.length === 0 ? <StateView kind="empty" message={t.noRequests} /> : null}
            {requests.map((x) => (
              <View key={x.id} style={{ gap: space(2) }}>
                <ListRow title={fieldText(x, 'title') || fieldText(x, 'sku')} subtitle={`${fieldText(x, 'sku')} · ${t.quantity} ${fieldText(x, 'quantity')}`}
                  leading={<Badge tone={statusTone(x.status)} label={word(x.status)} />}
                  values={[{ label: t.requestedBy, value: unit(fieldText(x, 'requestedByRef')) || t.none }, ...(fieldText(x, 'issueRef') ? [{ label: t.issueRef, value: fieldText(x, 'issueRef') }] : [])]}
                  actions={
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                      {x.status === 'STOCK_REQUESTED' && can.approve ? <RowAction label={t.approve} icon="tick" onPress={() => step('M22', x, 'APPROVE_REQUEST', { sku: fieldText(x, 'sku'), quantity: x.fields.quantity, requestedByRef: fieldText(x, 'requestedByRef') }, t.approved)} disabled={busy} /> : null}
                      {x.status === 'STOCK_REQUESTED' && can.cancel ? <RowAction label={t.cancelRequest} icon="close" tone="danger" onPress={() => step('M22', x, 'CANCEL_REQUEST', {}, t.cancelled)} disabled={busy} /> : null}
                      {x.status === 'STOCK_APPROVED' && can.issue ? <RowAction label={t.issue} icon="send" tone={open === x.id ? 'primary' : 'secondary'} onPress={() => choose(x.id)} /> : null}
                    </View>
                  } />
                {open === x.id ? (
                  <View style={{ gap: space(2) }}>
                    <Field label={t.issueRef} value={form.issueRef ?? ''} onChangeText={(v) => set('issueRef', v)} autoCapitalize="characters" />
                    <NoticeView notice={notice} />
                    <Button label={t.issue} loading={busy} disabled={busy} onPress={() => {
                      const ref = form.issueRef?.trim() ?? '';
                      if (!REF.test(ref)) { setNotice({ kind: 'problem', text: ref ? t.badRef : t.required }); return; }
                      step('M22', x, 'FULFIL_REQUEST', { issueRef: ref }, t.issued);
                    }} />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        ) : null}

        {m21 && current === 'receive' ? (
          <View style={{ gap: space(3) }}>
            {ordered.length === 0 ? <StateView kind="empty" message={t.noOrders} /> : null}
            {ordered.map((x) => (
              <View key={x.id} style={{ gap: space(2) }}>
                <ListRow title={fieldText(x, 'title')} subtitle={`${t.supplier} ${supplier(x)}`}
                  leading={<Badge tone="primary" label={t.ordered} />}
                  values={fieldText(x, 'purchaseRef') ? [{ label: t.orderNo, value: fieldText(x, 'purchaseRef') }] : []}
                  actions={<RowAction label={t.receive} icon="box" tone={open === x.id ? 'primary' : 'secondary'} onPress={() => choose(x.id)} />} />
                {open === x.id ? <ReceivePanel item={x} t={t} busy={busy} notice={notice} send={send} setNotice={setNotice} step={step} /> : null}
              </View>
            ))}
          </View>
        ) : null}

        {m22 && current === 'count' ? (
          <View style={{ gap: space(3) }}>
            {can.adjust ? (
              <Section title={t.waitingReview}>
                {(counts ?? []).length === 0 ? <StateView kind="empty" message={t.noOpenCounts} /> : null}
                {(counts ?? []).map((c) => (
                  <ListRow key={c.countId} title={c.title ?? t.none} subtitle={`${t.lotBin} ${c.lot} / ${c.bin}`}
                    values={[{ label: t.expected, value: String(c.expectedOnHand) }, { label: t.counted, value: String(c.countedOnHand) },
                      { label: t.variance, value: String(c.variance), tone: c.variance === 0 ? 'normal' : 'warning' }]}
                    actions={c.state === 'PENDING' ? (
                      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                        <RowAction label={t.acceptCount} icon="tick" disabled={busy} onPress={() => send(`rev|${c.countId}|1`, (k) => reviewCount(c.countId, true, k), t.reviewed)} />
                        <RowAction label={t.rejectCount} icon="close" tone="danger" disabled={busy} onPress={() => send(`rev|${c.countId}|0`, (k) => reviewCount(c.countId, false, k), t.reviewed)} />
                      </View>) : null} />
                ))}
              </Section>
            ) : null}
            {can.count ? (
              <Section title={t.tabCount}>
                {stockItems.length === 0 ? <StateView kind="empty" message={t.noItems} /> : null}
                {stockItems.map((x) => (
                  <View key={x.id} style={{ gap: space(2) }}>
                    <ListRow title={fieldText(x, 'title')} subtitle={fieldText(x, 'sku')}
                      actions={<RowAction label={t.count} icon="clipboard" tone={open === x.id ? 'primary' : 'secondary'} onPress={() => choose(x.id)} />} />
                    {open === x.id ? <CountPanel item={x} t={t} busy={busy} notice={notice} send={send} setNotice={setNotice} /> : null}
                  </View>
                ))}
              </Section>
            ) : null}
          </View>
        ) : null}

        {m21 && current === 'approve' ? (
          <View style={{ gap: space(3) }}>
            {submitted.length === 0 ? <StateView kind="empty" message={t.noSubmitted} /> : null}
            {submitted.map((x) => (
              <ListRow key={x.id} title={fieldText(x, 'title')} subtitle={`${t.supplier} ${supplier(x)}`}
                values={[{ label: t.amount, value: money(fieldText(x, 'amountMinor'), fieldText(x, 'currency'), t.lang) || t.none }, { label: t.costCentre, value: unit(fieldText(x, 'costCentre')) || t.none }]}
                actions={
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space(2) }}>
                    <RowAction label={t.approve} icon="tick" disabled={busy} onPress={() => step('M21', x, 'APPROVE', {}, t.approved)} />
                    <RowAction label={t.reject} icon="close" tone="danger" disabled={busy} onPress={() => step('M21', x, 'REJECT', {}, t.rejected)} />
                  </View>
                } />
            ))}
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

type T = ReturnType<typeof useWords<typeof W>>;
type Send = ReturnType<typeof useSender>['send'];
type SetNotice = ReturnType<typeof useSender>['setNotice'];
type PanelProps = { item: OpsItem; t: T; busy: boolean; notice: ReturnType<typeof useSender>['notice']; send: Send; setNotice: SetNotice };

function ReceivePanel({ item, t, busy, notice, send, setNotice, step }: PanelProps & { step: (m: 'M21', i: OpsItem, a: string, f: Record<string, unknown>, ok: string) => void }) {
  const [sum, setSum] = useState<ProcSummary | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ref, setRef] = useState('');
  const [rows, setRows] = useState<Record<number, { rec: string; acc: string; cond: string }>>({});
  const load = useCallback(async () => {
    try { const s = await procurement(item); setSum(s); setErr(null); } catch (e) { setErr(errorText(t.lang, e)); }
  }, [item, t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  const row = (n: number) => rows[n] ?? { rec: '', acc: '', cond: 'GOOD' };
  const put = (n: number, p: Partial<{ rec: string; acc: string; cond: string }>) => setRows((r) => ({ ...r, [n]: { ...row(n), ...p } }));
  const conds = Object.fromEntries(RECEIPT_CONDITIONS.map((c) => [c, t[c]]));
  const submit = () => {
    if (!sum) return;
    if (!REF.test(ref.trim())) { setNotice({ kind: 'problem', text: ref.trim() ? t.badRef : t.required }); return; }
    const lines = sum.lines.map((l) => ({ lineNo: l.lineNo, quantityReceived: Number(row(l.lineNo).rec), quantityAccepted: Number(row(l.lineNo).acc), condition: row(l.lineNo).cond }));
    if (lines.some((l) => !Number.isInteger(l.quantityReceived) || !Number.isInteger(l.quantityAccepted) || row(l.lineNo).rec === '' || row(l.lineNo).acc === '')) { setNotice({ kind: 'problem', text: t.required }); return; }
    // A line of a stock article needs its batch and bin (ProcurementService: invalid_receipt), which this small form does not ask.
    if (sum.lines.some((l, i) => l.stockItemId && lines[i].quantityAccepted > 0)) { setNotice({ kind: 'problem', text: t.needsBatch }); return; }
    send(`grn|${item.id}|${ref.trim()}|${JSON.stringify(lines)}`, (k) => recordReceipt(item, ref.trim(), lines, k), t.recorded, () => { setRef(''); setRows({}); void load(); });
  };
  if (err) return <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} />;
  if (!sum) return <StateView kind="loading" message={t.loading} />;
  const lastRef = sum.receipts.length ? sum.receipts[sum.receipts.length - 1].receipt_ref : null;
  return (
    <View style={{ gap: space(2) }}>
      {sum.lines.length === 0 ? <StateView kind="empty" message={t.noLines} /> : null}
      <Field label={t.receiptRef} value={ref} onChangeText={setRef} autoCapitalize="characters" />
      {sum.lines.map((l) => (
        <View key={l.lineNo} style={{ gap: space(2) }}>
          <AppText weight="medium">{`${t.line} ${l.lineNo}: ${l.description} · ${t.ordered} ${l.quantity}`}</AppText>
          <Field label={t.received} value={row(l.lineNo).rec} onChangeText={(v) => put(l.lineNo, { rec: v.replace(/\D/g, '') })} keyboardType="number-pad" />
          <Field label={t.accepted} value={row(l.lineNo).acc} onChangeText={(v) => put(l.lineNo, { acc: v.replace(/\D/g, '') })} keyboardType="number-pad" />
          <AppText variant="secondary">{t.condition}</AppText>
          <Chips words={conds} value={row(l.lineNo).cond} onChange={(v) => put(l.lineNo, { cond: v })} />
        </View>
      ))}
      <NoticeView notice={notice} />
      {sum.lines.length ? <Button label={t.receive} onPress={submit} loading={busy} disabled={busy} /> : null}
      {lastRef ? <Button variant="secondary" label={t.markReceived} disabled={busy} onPress={() => step('M21', item, 'RECEIVE', { receiptRef: lastRef }, t.recorded)} /> : null}
    </View>
  );
}

function CountPanel({ item, t, busy, notice, send, setNotice }: PanelProps) {
  const [rows, setRows] = useState<Balance[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [counted, setCounted] = useState<Record<string, string>>({});
  const load = useCallback(async () => {
    try { setRows(await balances(item)); setErr(null); } catch (e) { setErr(errorText(t.lang, e)); }
  }, [item, t.lang]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);
  if (err) return <StateView kind="error" message={err} onRetry={load} retryLabel={t.retry} />;
  if (!rows) return <StateView kind="loading" message={t.loading} />;
  if (!rows.length) return <StateView kind="empty" message={t.noBalances} />;
  return (
    <View style={{ gap: space(2) }}>
      {rows.map((b) => {
        const k = `${b.lot}|${b.bin}`;
        return (
          <View key={k} style={{ gap: space(2) }}>
            <ListRow title={`${t.lotBin} ${b.lot} / ${b.bin}`} values={[{ label: t.onHand, value: String(b.onHand) }, { label: t.available, value: String(b.available) }]} />
            <Field label={t.counted} value={counted[k] ?? ''} onChangeText={(v) => setCounted((c) => ({ ...c, [k]: v.replace(/\D/g, '') }))} keyboardType="number-pad" />
            <Button variant="secondary" label={t.saveCount} loading={busy} disabled={busy} onPress={() => {
              const n = Number(counted[k]);
              if (counted[k] === undefined || counted[k] === '' || !Number.isInteger(n)) { setNotice({ kind: 'problem', text: t.required }); return; }
              send(`cnt|${item.id}|${k}|${n}`, (key) => captureCount(item, b.lot, b.bin, n, key), t.countSaved, () => setCounted((c) => ({ ...c, [k]: '' })));
            }} />
          </View>
        );
      })}
      <NoticeView notice={notice} />
    </View>
  );
}
