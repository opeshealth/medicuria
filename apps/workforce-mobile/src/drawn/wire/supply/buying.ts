/** Purchasing: suppliers, requests, quotations, orders, matching, budgets and statements (M21). Money in and out is never paid from here. */
import { listItems, type OpsItem } from '../../../stores/ops';
import type { Bi } from '../../spec';
import type { Ctx, DocData, DocWire, FormWire, Lang, Option, ScreenMap, ScreenWire, Tone, WireField, WireList, WireRow } from '../types';
import { hospitalToday, isoDate, join, showDate } from '../util';
import {
  P, PF, PO, SO, amount, batchOf, batchOptions, get, goodSupplierOptions, itemNames, itemOptions, missing, money, personNote, paperOf, post, quantityAt, reasonAt, rec, refAt, refFrom, say, seg, sent, state, supplierOptions,
  supplierStatement, text, tick, transitionItem, unitNames, unitOptions, whole, type Rec, type Words,
} from './common';

const office = (path: string, limit = 200) => get(`${PO}/${path}`, { limit });
const is = (k: string, ...codes: string[]) => (row: WireRow) => codes.includes(text(rec(row), k));
const past: Bi = 'This date is in the past.|Cette date est passée.';
const future = (i: number) => (v: Record<string, string>): Bi[] => (v[i] && (isoDate(v[i]) ?? '') < hospitalToday() ? [past] : []);
const badMoney: Bi = 'Write the amount in whole francs.|Écrivez le montant en francs entiers.';

const REQUISITION: Words = {
  DRAFT: { label: 'Not sent yet|Pas encore envoyée', tone: 'plain' }, SUBMITTED: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, APPROVED: { label: 'To order|À commander', tone: 'info' }, REJECTED: { label: 'Refused|Refusée', tone: 'bad' },
  ORDERED: { label: 'Ordered|Commandée', tone: 'info' }, RECEIVED: { label: 'Received|Reçue', tone: 'ok' }, MATCHED: { label: 'Invoice agreed|Facture acceptée', tone: 'ok' }, CLOSED: { label: 'Closed|Close', tone: 'plain' },
};
/** The service writes "Requisition: " in English before the articles of a purchase; the pages already say what it is. */
const purchase = (r: Rec) => text(r, 'title').replace(/^Requisition: /, '');
const stopped = (r: Rec) => ['ORDER_REJECTION', 'ORDER_CANCEL'].includes(text(r, 'decision'));
const orderState = (r: Rec): WireRow['status'] => r.decision === 'ORDER_CANCEL' ? { label: 'Cancelled|Annulée', tone: 'plain' } : r.decision === 'ORDER_REJECTION' ? { label: 'Refused|Refusée', tone: 'bad' }
  : text(r, 'status') === 'ORDERED' ? (text(r, 'firstReceivedAt') ? { label: 'Delivered in part|Livrée en partie', tone: 'info' } : text(r, 'dueDeliveryOn') && text(r, 'dueDeliveryOn') < hospitalToday() ? { label: 'Late|En retard', tone: 'bad' } : { label: 'On its way|En cours', tone: 'info' })
    : state(REQUISITION, text(r, 'status'));
const orderRow = (r: Rec, lang: Lang): WireRow => ({
  id: text(r, 'itemId'), title: text(r, 'purchaseRef'), sub: join(text(r, 'supplierTitle'), money(r.amountMinor, r.currency, lang)), raw: r, status: orderState(r),
  facts: [['For|Pour', purchase(r)], ['Ordered|Commandée le', showDate(text(r, 'orderedAt'), lang)], ['Expected|Attendue le', showDate(text(r, 'dueDeliveryOn'), lang)], ['First delivery|Première livraison', showDate(text(r, 'firstReceivedAt'), lang)],
    ['Approved|Approuvée', say(r.decision === 'ORDER_APPROVAL' ? 'Yes|Oui' : 'Not yet|Pas encore', lang)]],
});
const openOrder = (row: WireRow) => text(rec(row), 'status') === 'ORDERED' && !stopped(rec(row));

/** The purchase order as recorded: lines, prices and total. */
const purchaseOrder: DocWire & { when: (row: WireRow) => boolean } = {
  kind: 'doc', when: (row) => !!text(rec(row), 'purchaseRef'),
  load: async (ctx, row) => {
    const r = rec(row), d = await get<Rec & { lines: Rec[] }>(`${P}/${seg(text(r, 'itemId'))}/documents/purchase-order`);
    return {
      number: text(d, 'purchaseRef'), facts: [['Supplier|Fournisseur', text(r, 'supplierTitle')], ['Ordered on|Commandé le', showDate(text(d, 'orderedAt'), ctx.lang)]],
      lines: d.lines.map((l) => [text(l, 'description'), text(l, 'quantity'), money(l.unitPriceMinor, d.currency, ctx.lang), money(Number(l.quantity) * Number(l.unitPriceMinor), d.currency, ctx.lang)]),
      totals: [['Total|Total', money(d.totalMinor, d.currency, ctx.lang)]],
    };
  },
};
/** The supplier of a line that only names its order. */
const supplierOfOrder = async (r: Rec): Promise<{ id: string; title: string }> => {
  if (text(r, 'supplierId') || text(r, 'supplierRef')) return { id: text(r, 'supplierId') || text(r, 'supplierRef'), title: text(r, 'supplierTitle') || text(r, 'title') };
  const o = (await office('orders')).find((x) => text(x, 'itemId') === text(r, 'itemId'));
  return { id: text(o, 'supplierRef'), title: text(o, 'supplierTitle') };
};
const statement: DocWire = { kind: 'doc', load: async (ctx, row) => { const s = await supplierOfOrder(rec(row)); return supplierStatement(s.id, s.title, ctx.lang); } };

/** A purchase stays "ordered" at the service when its order is refused or cancelled: only the list of orders says so. */
const stoppedOrders = async (): Promise<(r: Rec) => WireRow['status'] | null> => {
  const ended = new Set((await office('orders').catch(() => [] as Rec[])).filter(stopped).map((o) => text(o, 'itemId')));
  return (r) => (text(r, 'status') === 'ORDERED' && ended.has(text(r, 'itemId')) ? { label: 'Order cancelled|Commande annulée', tone: 'plain' } : null);
};

const SUPPLIER: Words = { SUPPLIER_DRAFT: { label: 'To check|À vérifier', tone: 'warn' }, SUPPLIER_QUALIFIED: { label: 'Approved|Agréé', tone: 'ok' }, SUPPLIER_SUSPENDED: { label: 'Suspended|Suspendu', tone: 'bad' } };
const CONTRACT: Words = { UNDER_CONTRACT: { label: 'Under contract|Sous contrat' }, ENDING_SOON: { label: 'Ends soon|Bientôt échu' }, NO_CONTRACT: { label: 'No contract|Sans contrat' }, RUNNING: { label: 'Running|En cours' }, ENDED: { label: 'Ended|Terminé' } };
const PAPER: Record<string, Bi> = { REGISTRATION: 'Registration|Immatriculation', TAX: 'Tax|Fiscalité', QUALIFICATION: 'Qualification', INSURANCE: 'Insurance|Assurance', CONTACT: 'Contact', OTHER: 'Other|Autre' };
const PAPER_STATE: Words = { VALID: { label: 'Valid|Valable' }, EXPIRING_SOON: { label: 'Ends soon|Bientôt échu' }, EXPIRED: { label: 'Out of date|Périmé' } };
/** One part of the file of the supplier a line is about, read from the purchasing register. */
const filePart = (part: (id: string, ctx: Ctx) => Promise<DocData>): DocWire => ({
  kind: 'doc', load: async (ctx, row) => {
    const who = await supplierOfOrder(rec(row)), d = await part(who.id, ctx);
    return { ...d, facts: [['Supplier|Fournisseur', who.title], ...(d.facts ?? [])] };
  },
});
const ofSupplier = async (path: string, id: string) => (await office(path)).filter((r) => (text(r, 'supplierRef') || text(r, 'supplierId')) === id);
const word = (x: WireRow['status'], ctx: Ctx) => (x ? say(x.label, ctx.lang) : '');
export const OVERVIEW = filePart(async (id, ctx) => {
  const [r] = await ofSupplier('suppliers', id);
  return { facts: [['Status|Statut', word(state(SUPPLIER, text(r, 'status')), ctx)], ['Orders|Commandes', amount(r, 'orders')], ['Total ordered, cancelled included|Total commandé, annulées comprises', money(r?.spendMinor, 'XAF', ctx.lang)], ['Contract|Contrat', word(state(CONTRACT, text(r, 'contractState')), ctx)], ['Papers|Documents', amount(r, 'documents')], ['Papers out of date|Documents périmés', amount(r, 'expiredDocuments') || null]] };
});
const SUPPLIER_FILE: Record<string, DocWire> = {
  Overview: OVERVIEW,
  'Company and contacts': filePart(async (id) => { const [r] = await ofSupplier('suppliers', id); return { facts: [['Telephone|Téléphone', text(r, 'phone')], ['E-mail|E-mail', text(r, 'email')]] }; }),
  'Products and prices': filePart(async (id, ctx) => {
    // The last orders are enough to see what is bought there and at what price.
    const orders = (await ofSupplier('orders', id)).filter((o) => !stopped(o)).slice(0, 10);
    const papers = await Promise.all(orders.map((o) => get<Rec & { lines: Rec[] }>(`${P}/${seg(text(o, 'itemId'))}/documents/purchase-order`)));
    return { head: ['Item|Article', 'Unit price|P.U.', 'Ordered|Commandé le'], lines: papers.flatMap((d) => d.lines.map((l) => [text(l, 'description'), money(l.unitPriceMinor, d.currency, ctx.lang), showDate(text(d, 'orderedAt'), ctx.lang)])) };
  }),
  Orders: filePart(async (id, ctx) => ({ head: ['Order|Commande', 'For|Pour', 'Value|Montant', 'State|État'], lines: (await ofSupplier('orders', id)).map((r) => [text(r, 'purchaseRef'), purchase(r), money(r.amountMinor, r.currency, ctx.lang), word(orderState(r), ctx)]) })),
  Deliveries: filePart(async (id, ctx) => ({ head: ['Delivery|Livraison', 'Order|Commande', 'Date|Date', 'Accepted|Accepté', 'Refused|Refusé'], lines: (await ofSupplier('receipts', id)).map((r) => [text(r, 'receiptRef'), text(r, 'purchaseRef'), showDate(text(r, 'receivedAt'), ctx.lang), text(r, 'accepted'), text(r, 'refused')]) })),
  'Invoices and payments': statement,
  Contracts: filePart(async (id, ctx) => ({ head: ['Contract|Contrat', 'From|Du', 'Until|Au', 'Ceiling|Plafond', 'State|État'], lines: (await ofSupplier('contracts', id)).map((r) => [text(r, 'contractRef'), showDate(text(r, 'validFrom'), ctx.lang), showDate(text(r, 'effectiveUntil') || text(r, 'validUntil'), ctx.lang), money(r.ceilingMinor, r.currency, ctx.lang), word(state(CONTRACT, text(r, 'state')), ctx)]) })),
  'Quality and returns': filePart(async (id, ctx) => ({ head: ['Return|Retour', 'Order|Commande', 'Quantity|Quantité', 'Sent back|Renvoyé le', 'Credit note|Avoir'], lines: (await ofSupplier('supplier-returns-credit', id)).map((r) => [text(r, 'returnRef'), text(r, 'purchaseRef'), text(r, 'quantity'), showDate(text(r, 'returnedAt'), ctx.lang), text(r, 'creditNoteRef')]) })),
  Performance: filePart(async (id) => {
    const [[r], times] = await Promise.all([ofSupplier('supplier-performance', id), get<{ bySupplier: Rec[] }>(`${PO}/delivery-performance`)]), t = times.bySupplier.find((x) => text(x, 'supplierRef') === id);
    return { facts: [['Orders|Commandes', amount(r, 'orders')], ['Received|Reçu', amount(r, 'received')], ['Accepted|Accepté', amount(r, 'accepted')], ['Lines with a problem|Lignes avec un problème', amount(r, 'qualityIssues')], ['Returns|Retours', amount(r, 'returns')], ['Deliveries with a due date|Livraisons avec échéance', amount(t, 'delivered')], ['On time|À l’heure', amount(t, 'onTime')], ['Late now|En retard', amount(t, 'overdue')]] };
  }),
  Documents: filePart(async (id, ctx) => ({ head: ['Paper|Document', 'Number|Numéro', 'Valid until|Valable jusqu’au', 'State|État'], lines: (await get(`${PO}/supplier-documents`, { supplierRef: id, limit: 200 })).map((r) => [say(PAPER[text(r, 'kind')] ?? PAPER.OTHER, ctx.lang), text(r, 'documentRef'), showDate(text(r, 'validUntil'), ctx.lang), word(state(PAPER_STATE, text(r, 'state')), ctx)]) })),
  Timeline: filePart(async (id, ctx) => {
    const [orders, receipts, invoices, returns] = await Promise.all(['orders', 'receipts', 'invoices', 'supplier-returns-credit'].map((x) => ofSupplier(x, id)));
    const all = [...orders.map((r) => [text(r, 'orderedAt'), 'Order|Commande', text(r, 'purchaseRef')]), ...receipts.map((r) => [text(r, 'receivedAt'), 'Delivery|Livraison', text(r, 'receiptRef')]), ...invoices.map((r) => [text(r, 'recordedAt'), 'Invoice|Facture', text(r, 'invoiceRef')]), ...returns.map((r) => [text(r, 'returnedAt'), 'Return|Retour', text(r, 'returnRef')])];
    return { head: ['Date|Date', 'What|Quoi', 'Number|Numéro'], lines: all.sort((a, b) => b[0].localeCompare(a[0])).map(([at, what, no]) => [showDate(at, ctx.lang), say(what as Bi, ctx.lang), no]) };
  }),
};
const supplierList: WireList = {
  load: async (ctx) => (await office('suppliers')).map((r) => ({
    id: text(r, 'supplierId'), title: text(r, 'title'), sub: join(text(r, 'phone'), text(r, 'email')), raw: r,
    status: text(r, 'statusRequested') ? { label: 'Change waiting for approval|Changement en attente', tone: 'warn' } : state(SUPPLIER, text(r, 'status')),
    facts: [['Orders|Commandes', amount(r, 'orders')], ['Contracts|Contrats', amount(r, 'contracts')], ['Papers|Documents', amount(r, 'documents')], ['Papers out of date|Documents périmés', amount(r, 'expiredDocuments') || null]],
  })), empty: 'No supplier is registered yet.|Aucun fournisseur n’est encore enregistré.',
};
const newSupplier: FormWire = {
  submit: async ({ values: v, key }) => {
    await post(`${PF}/suppliers`, { name: v[0], taxNumber: v[1], phone: v[2], kind: v[3] }, key);
    return sent('Recorded. The supplier must be approved before the first order.|Enregistré. Le fournisseur doit être agréé avant la première commande.');
  },
};
/** A new supplier is approved by another person than the one who registered it (setting supplier_approval_needs_second_person); from then on it can be ordered from. */
const approveSupplier = async (supplierId: string, note: string, key: string) => {
  await post(`${PF}/suppliers/${seg(supplierId)}/approve`, { checked: true, note }, key);
  return sent('The supplier is approved. It can be ordered from.|Le fournisseur est agréé. On peut lui commander.');
};
const askStatus = async (supplierId: string, to: 'SUPPLIER_SUSPENDED' | 'SUPPLIER_QUALIFIED', reason: string, key: string) => {
  const r = await post(`${PF}/suppliers/${seg(supplierId)}/status-requests`, { to, reason }, key);
  return sent(text(r, 'state') === 'PENDING' ? 'Asked. It takes effect once it is approved.|Demandé. Cela prend effet une fois approuvé.' : 'The supplier status is recorded.|L’état du fournisseur est enregistré.');
};

/** Asking to buy: whole packs of one article, with the price expected. The supplier is chosen later, from the quotations. */
const BUY: WireField[] = [
  { l: 'Item|Article', ty: 'select', req: true, options: itemOptions }, { l: 'Quantity|Quantité', ty: 'number', req: true, hint: 'Number of packs.|Nombre de conditionnements.' }, { l: 'Price of one pack, FCFA|Prix d’un conditionnement, FCFA', ty: 'number', req: true },
  { l: 'Needed by|Pour le', ty: 'date' }, { l: 'Why|Motif', ty: 'textarea', req: true },
];
/** What became of a purchase request: a draft waits until somebody sends it. */
const asked = (r: Rec) => sent(text(r, 'status') === 'DRAFT' ? 'Saved but not sent yet: open it under “Purchase requisitions” and send it for approval.|Enregistrée mais pas encore envoyée : ouvrez-la sous « Demandes d’achat » et envoyez-la.' : 'Sent for approval.|Envoyée pour accord.');
const newRequisition: FormWire = {
  fields: BUY, note: 'The supplier is chosen when the quotations are in.|Le fournisseur est choisi une fois les devis reçus.',
  check: (v) => [...quantityAt(1)(v), ...(whole(v[2]) === null ? [badMoney] : []), ...future(3)(v)],
  submit: async ({ values: v, key, ctx }) => {
    const by = isoDate(v[3] ?? ''), reason = by ? `${v[4]} (${say('needed by|pour le', ctx.lang)} ${v[3]})` : v[4];
    const r = await post(`${PF}/requisitions`, { stockItemId: v[0], packs: whole(v[1]), pricePerPackMinor: whole(v[2]), reason, currency: 'XAF' }, key);
    return asked(r);
  },
};
const openRequisitions = async (): Promise<Option[]> => (await office('requisitions', 100)).filter((r) => ['SUBMITTED', 'APPROVED'].includes(text(r, 'status'))).map((r) => ({ value: text(r, 'itemId'), label: purchase(r) }));
const quotation = (withRequisition: boolean): FormWire => {
  const at = withRequisition ? 1 : 0;
  return {
    fields: [...(withRequisition ? [{ l: 'Requisition|Demande d’achat' as Bi, ty: 'select' as const, req: true, options: openRequisitions }] : []), { l: 'Supplier|Fournisseur', ty: 'select', req: true, options: supplierOptions }, { l: 'Total FCFA|Total FCFA', ty: 'number', req: true },
      { l: 'Delivery days|Délai en jours', ty: 'number', req: true }, tick('I have no personal interest in this supplier|Je n’ai aucun intérêt personnel chez ce fournisseur')],
    note: 'How long it stays valid is set by the hospital. Keep the paper quotation.|Sa durée de validité est fixée par l’hôpital. Gardez le devis papier.',
    check: (v) => { const d = whole(v[at + 2], 0); return [...(whole(v[at + 1]) === null ? [badMoney] : []), ...(d === null || d > 365 ? ['Write the delivery time in days, up to 365.|Écrivez le délai en jours, 365 au plus.' as Bi] : [])]; },
    submit: async ({ values: v, row, key }) => {
      const id = withRequisition ? v[0] : text(rec(row), 'itemId');
      await post(`${PF}/requisitions/${seg(id)}/quotations`, { supplierId: v[at], totalMinor: whole(v[at + 1]), currency: 'XAF', deliveryDays: whole(v[at + 2], 0), noInterest: v[at + 3] === 'yes' }, key);
      return sent('The quotation is recorded.|Le devis est enregistré.');
    },
  };
};

/** The supplier of the latest choice among the quotations of a purchase. */
const chosenSupplier = async (itemId: string): Promise<string> => {
  const [last] = await get(PF, { kind: 'QUOTATION_CHOICE', subjectId: itemId, limit: 1 });
  return last ? text(JSON.parse(text(last, 'fields')) as Rec, 'supplierId') : ''; // the service gives the fields of a form as JSON text
};
/** Who can pay for a purchase: the departments with a budget; when none is set, every department of the hospital. */
const payerOptions = async (ctx: Ctx): Promise<Option[]> => {
  const [rows, all] = await Promise.all([office('budgets'), unitOptions(ctx).catch(() => [] as Option[])]), name = new Map(all.map((o) => [o.value, o.label]));
  const codes = [...new Set(rows.map((r) => text(r, 'costCentre')))].filter(Boolean);
  return codes.length ? codes.map((c) => ({ value: c, label: name.get(c) ?? c })) : all;
};
const item = (row: WireRow | null): OpsItem => rec(row).item as OpsItem;
const move = (status: string, action: string, message: Bi, reason = false): FormWire & { when: (row: WireRow) => boolean } => ({
  when: (row) => text(rec(row), 'status') === status && !!item(row), fields: reason ? [{ l: 'Reason|Motif', ty: 'textarea', req: true }] : [],
  submit: async ({ values: v, row, key }) => { await transitionItem('M21', item(row), action, reason ? { description: v[0] } : {}, key); return sent(message); },
});

const rfq: DocWire = {
  kind: 'doc', load: async (ctx, row): Promise<DocData> => {
    const d = await get<Rec & { lines: Rec[] }>(`${PO}/documents/${seg(text(rec(row), 'itemId'))}/request-for-quotation`);
    return { facts: [['Purchase|Achat', text(d, 'requisitionTitle').replace(/^Requisition: /, '')], ['Date|Date', showDate(hospitalToday(), ctx.lang)]], head: ['Item|Article', 'Quantity|Quantité', 'Unit price offered|Prix unitaire proposé'], lines: d.lines.map((l) => [text(l, 'description'), text(l, 'quantity'), '']) };
  },
};
const quotes = async (itemId: string): Promise<Rec[]> => (await get<{ quotations: Rec[] }>(`${P}/${seg(itemId)}/quotation-comparison`)).quotations;
const supplierNames = async () => { const m = new Map((await supplierOptions()).map((o) => [o.value, o.label])); return (id: string) => m.get(id) ?? '—'; };
const quoteTable = (cheapestOnly: boolean): DocWire => ({
  kind: 'doc', load: async (ctx, row) => {
    const [all, name] = await Promise.all([quotes(text(rec(row), 'itemId')), supplierNames()]);
    return {
      facts: [['Purchase|Achat', purchase(rec(row))]], head: ['Supplier|Fournisseur', 'Quotation|Devis', 'Amount|Montant', 'Valid until|Valable jusqu’au'],
      lines: (cheapestOnly ? all.slice(0, 1) : all).map((q) => [name(text(q, 'supplierRef')), text(q, 'quoteRef'), money(q.amountMinor, q.currency, ctx.lang), join(showDate(text(q, 'validUntil'), ctx.lang), q.expired === true ? say('expired|expiré', ctx.lang) : '')]),
    };
  },
});
/** The three papers of one purchase, under their own names. */
export const rfqRows: Record<string, DocWire> = { 'Request for quotation|Demande de cotation': rfq, 'Quotation comparison|Comparatif des devis': quoteTable(false), 'Supplier quotation|Devis fournisseur': quoteTable(true) };
/** A request for quotation goes out before any quotation is in: every purchase still open is offered, not only those with quotations. */
export const RFQ = paperOf('w-print-documents', 'Request for quotation', 'Purchase|Achat', () => BUYING['w-purchase-requisitions'], async (ctx) =>
  (await office('requisitions', 100)).filter((r) => ['DRAFT', 'SUBMITTED', 'APPROVED'].includes(text(r, 'status'))).map((r) => ({ id: text(r, 'itemId'), title: purchase(r), sub: say(REQUISITION[text(r, 'status')].label, ctx.lang), raw: r })));
export const COMPARISON = paperOf('w-print-documents', 'Quotation comparison', 'Purchase|Achat', () => BUYING['w-quotations']);
export const OFFER = paperOf('w-print-documents', 'Supplier quotation', 'Purchase|Achat', () => BUYING['w-quotations']);
const NO_INVITE: Bi = 'The hospital’s system cannot invite suppliers yet. Print the request for quotation of a purchase and send it yourself.|Le système de l’hôpital ne peut pas encore consulter les fournisseurs. Imprimez la demande de cotation d’un achat et envoyez-la vous-même.';

/** Paying what was received: only recorded after the service has checked the invoice against the goods. */
const decide: FormWire = {
  fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Pay what was received|Payer le reçu', 'Query the supplier|Contester'] }, { l: 'Note|Note', ty: 'textarea', req: true }],
  note: 'This accepts the invoice. Finance makes the payment.|Ceci accepte la facture. Les finances font le paiement.',
  check: (v) => (v[0] === 'Query the supplier' ? ['The hospital’s system cannot record a query yet. Leave the invoice undecided and call the supplier.|Le système de l’hôpital ne peut pas encore noter une contestation. Laissez la facture en attente et appelez le fournisseur.'] : []),
  submit: async ({ values: v, row, key }) => {
    const r = await post(`${PF}/orders/${seg(text(rec(row), 'itemId'))}/match`, { note: v[1] }, key), f = (typeof r.fields === 'string' ? JSON.parse(r.fields) : r.fields ?? {}) as Rec;
    // The hospital records the comparison either way; only its own MATCHED accepts the invoice.
    if (text(f, 'outcome') !== 'MATCHED') return sent('Recorded, but not accepted: the invoice and the goods received do not agree. Call the supplier.|Noté, mais pas accepté : la facture et la marchandise reçue ne concordent pas. Appelez le fournisseur.');
    return sent('The invoice is accepted. Finance can pay it.|La facture est acceptée. Les finances peuvent la payer.');
  },
};
const received = (row: WireRow) => text(rec(row), 'status') === 'RECEIVED' && text(rec(row), 'matchstate') !== 'MATCHED';
/** Where an invoice stands: what the hospital decided comes before the plain comparison of the amounts. */
const invoiceState = (r: Rec, agrees: Bi): NonNullable<WireRow['status']> => ['MATCHED', 'CLOSED'].includes(text(r, 'status')) || text(r, 'matchstate') === 'MATCHED' ? { label: 'Accepted|Acceptée', tone: 'ok' }
  : text(r, 'matchstate') === 'DIFFERENCE' || amount(r, 'differenceMinor') ? { label: 'Differs|Écart', tone: 'bad' } : { label: agrees, tone: 'info' };
const category: FormWire = {
  fields: [{ l: 'Name in English|Intitulé en anglais', ty: 'text', req: true }, { l: 'Name in French|Intitulé en français', ty: 'text', req: true }, { l: 'What these suppliers sell|Ce que vendent ces fournisseurs', ty: 'text' }],
  submit: async ({ values: v, key }) => { await post(`${PO}/supplier-categories`, { nameEn: v[0], nameFr: v[1], itemCategories: v[2] || null }, key); return sent('The category is added.|La catégorie est ajoutée.'); },
};
const budgets: WireList = {
  load: async (ctx) => {
    const [rows, unit] = await Promise.all([office('budgets'), unitNames(ctx.lang)]);
    return rows.map((r) => {
      const left = amount(r, 'remainingMinor') ?? 0, limit = amount(r, 'limitMinor') ?? 0, m = (k: string) => money(r[k], r.currency, ctx.lang);
      return {
        id: `${text(r, 'costCentre')}-${text(r, 'currency')}`, title: unit(text(r, 'costCentre')), sub: `${say('Left|Reste', ctx.lang)} ${m('remainingMinor')}`, raw: r,
        status: left < 0 ? { label: 'Over the limit|Dépassé', tone: 'bad' as Tone } : limit > 0 && left * 10 < limit ? { label: 'Almost used up|Presque épuisé', tone: 'warn' as Tone } : { label: 'Within the budget|Dans le budget', tone: 'ok' as Tone },
        facts: [['Budget|Budget', m('limitMinor')], ['Spent|Dépensé', m('spentMinor')], ['On order|En commande', m('onOrderMinor')], ['Left|Reste', m('remainingMinor')]],
      };
    });
  }, empty: 'No budget is set yet.|Aucun budget n’est encore fixé.',
};
const board: DocWire = {
  kind: 'doc', load: async (ctx, row) => {
    const r = rec(row), m = (k: string) => money(r[k], r.currency, ctx.lang);
    return { facts: [['Budget|Budget', row?.title ?? text(r, 'costCentre')], ['Date|Date', showDate(hospitalToday(), ctx.lang)]], head: ['Indicator|Indicateur', 'Amount|Montant'], lines: ([['Budget|Budget', 'limitMinor'], ['Spent|Dépensé', 'spentMinor'], ['On order|En commande', 'onOrderMinor'], ['Left|Reste', 'remainingMinor']] as [Bi, string][]).map(([l, k]) => [say(l, ctx.lang), m(k)]) };
  },
};
const recordStatement = async (supplierId: string, total: string, key: string, currency = 'XAF') => {
  await post(`${PF}/suppliers/${seg(supplierId)}/statement-totals`, { totalMinor: whole(total, 0), currency }, key);
  return sent('Recorded. Print the supplier statement to see the difference.|Enregistré. Imprimez le relevé fournisseur pour voir l’écart.');
};
const statements: ScreenWire = {
  list: {
    load: async (ctx) => (await office('supplier-statements')).map((r) => ({
      id: `${text(r, 'supplierId')}-${text(r, 'currency')}`, title: text(r, 'title'), sub: `${text(r, 'orders') || '0'} ${say(text(r, 'orders') === '1' ? 'order|commande' : 'orders|commandes', ctx.lang)}`, raw: r, status: state(SUPPLIER, text(r, 'status')),
      facts: [['Ordered|Commandé', money(r.orderedMinor, r.currency, ctx.lang)], ['Invoiced|Facturé', money(r.invoicedMinor, r.currency, ctx.lang)]],
    })), empty: 'No supplier account has any movement.|Aucun compte fournisseur n’a de mouvement.',
  },
  rowActions: {
    'Open supplier profile': OVERVIEW, 'Supplier statement': statement, 'Account statement': statement,
    'Expense voucher': missing('An expense voucher belongs to one payment: finance prints it from the payment.|Une pièce de dépense concerne un paiement : les finances l’impriment depuis le paiement.'),
    'Confirm statement': {
      fields: [{ l: 'Total on their statement FCFA|Total de leur relevé FCFA', ty: 'number', req: true }], check: (v) => (whole(v[0], 0) === null ? [badMoney] : []), note: 'It is compared with our own books.|Il est comparé à nos propres comptes.',
      submit: ({ values: v, row, key }) => recordStatement(text(rec(row), 'supplierId'), v[0], key, text(rec(row), 'currency').trim() || 'XAF'),
    },
  },
};
const openOrders = async (): Promise<Option[]> => (await office('orders')).filter((r) => text(r, 'status') === 'ORDERED' && !stopped(r)).map((r) => ({ value: text(r, 'itemId'), label: join(text(r, 'purchaseRef'), text(r, 'supplierTitle')) }));

export const BUYING: ScreenMap = {
  suppliers: {
    list: supplierList, actions: { 'New supplier': newSupplier },
    rowActions: {
      ...SUPPLIER_FILE,
      'Start a purchase order': { ...newRequisition, when: is('status', 'SUPPLIER_QUALIFIED'), note: 'This starts with a purchase request. The supplier is confirmed from the quotations.|Cela commence par une demande d’achat. Le fournisseur est confirmé d’après les devis.' },
      'Approve supplier|Agréer fournisseur': {
        when: is('status', 'SUPPLIER_DRAFT'), fields: [tick('I have seen the supplier’s papers and they are in order|J’ai vu les documents du fournisseur et ils sont en règle'), { l: 'Note|Note', ty: 'textarea' }],
        noteRead: personNote('M21', 'Another person than the one who registered the supplier|Une autre personne que celle qui a enregistré le fournisseur', 'supplier_approval_needs_second_person'), submit: ({ values: v, row, key }) => approveSupplier(text(rec(row), 'supplierId'), v[1] ?? '', key),
      },
      'Decide change|Décider changement': {
        when: (row) => !!text(rec(row), 'statusRequested'), fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Accept|Accepter', 'Refuse|Refuser'] }, { l: 'Reason|Motif', ty: 'textarea', req: true, when: (v) => v[0] === 'Refuse' }],
        noteRead: personNote('M21', 'Another person than the one who asked|Une autre personne que celle qui a demandé', 'supplier_approval_needs_second_person'),
        submit: async ({ values: v, row, key }) => {
          const accept = v[0] === 'Accept';
          await post(`${PF}/suppliers/${seg(text(rec(row), 'supplierId'))}/change-decision`, { accept, note: accept ? null : v[1] }, key);
          return sent(accept ? 'The change is accepted.|Le changement est accepté.' : 'The change is refused.|Le changement est refusé.');
        },
      },
      'Suspend supplier': {
        when: (row) => is('status', 'SUPPLIER_QUALIFIED')(row) && !text(rec(row), 'statusRequested'), fields: [{ l: 'Reason|Motif', ty: 'textarea', req: true }], check: reasonAt(0),
        submit: ({ values: v, row, key }) => askStatus(text(rec(row), 'supplierId'), 'SUPPLIER_SUSPENDED', v[0], key),
      },
    },
  },
  'w-reorder': {
    list: {
      load: async (ctx) => (await get<{ items: Rec[] }>(`${SO}/reorder-suggestions`, { limit: 200 })).items.map((r) => ({
        id: text(r, 'itemId'), title: text(r, 'title'), sub: `${text(r, 'usableAvailable')} ${text(r, 'unit')} ${say('left|restants', ctx.lang)}`, raw: r, status: r.beingBought === true ? { label: 'Being bought|Achat en cours', tone: 'info' } : { label: 'To buy|À acheter', tone: 'warn' },
        facts: [['Reorder level|Seuil', amount(r, 'reorderPoint')], ['On order|En commande', amount(r, 'onOrder')], ['Suggested packs|Conditionnements proposés', amount(r, 'suggestedPacks')], ['Pack|Conditionnement', join(text(r, 'purchaseUnit'), text(r, 'packFactor'))], ['Estimate|Estimation', money(r.suggestedValueMinor, r.currency, ctx.lang)]],
      })), empty: 'Every article is above its reorder level.|Tous les articles sont au-dessus de leur seuil.',
    },
    rowActions: {
      'Purchase order': { ...purchaseOrder, when: () => false },
      'Create requisition': {
        fields: [{ l: 'Quantity|Quantité', ty: 'number', req: true, hint: 'Number of packs.|Nombre de conditionnements.' }, { l: 'Price of one pack, FCFA|Prix d’un conditionnement, FCFA', ty: 'number', req: true }, { l: 'Why|Motif', ty: 'textarea', req: true }],
        initial: async (ctx, row) => {
          const r = rec(row), packs = amount(r, 'suggestedPacks'), value = amount(r, 'suggestedValueMinor');
          return { 0: packs ? String(packs) : '', 1: packs && value ? String(Math.round(value / packs)) : '', 2: say('Stock is at its reorder level|Le stock est à son seuil', ctx.lang) };
        },
        check: (v) => [...quantityAt(0)(v), ...(whole(v[1]) === null ? [badMoney] : [])],
        submit: async ({ values: v, row, key }) => {
          const r = await post(`${PF}/requisitions`, { stockItemId: text(rec(row), 'itemId'), packs: whole(v[0]), pricePerPackMinor: whole(v[1]), reason: v[2], currency: 'XAF' }, key);
          return asked(r);
        },
      },
    },
  },
  'w-purchase-requisitions': {
    list: {
      load: async (ctx) => {
        const [rows, ops, name, unit, ended] = await Promise.all([office('requisitions', 100), listItems('M21', 100), supplierNames(), unitNames(ctx.lang), stoppedOrders()]), byId = new Map(ops.map((i) => [i.id, i]));
        return rows.map((r) => ({
          id: text(r, 'itemId'), title: purchase(r), sub: join(money(r.estimateMinor, r.currency, ctx.lang), unit(text(r, 'costCentre'))), raw: { ...r, supplierTitle: text(r, 'supplierRef') && name(text(r, 'supplierRef')), item: byId.get(text(r, 'itemId')) }, status: ended(r) ?? state(REQUISITION, text(r, 'status')),
          facts: [['Lines|Lignes', amount(r, 'lines')], ['Order|Commande', text(r, 'purchaseRef')], ['Order value|Montant commandé', money(r.orderAmountMinor, r.currency, ctx.lang)], ['Ordered|Commandé le', showDate(text(r, 'orderedAt'), ctx.lang)]],
        }));
      }, empty: 'No purchase has been asked for yet.|Aucun achat n’a encore été demandé.',
    },
    rowActions: {
      'Purchase order': purchaseOrder,
      'Create purchase order': {
        when: (row) => is('status', 'APPROVED')(row) && !!item(row),
        fields: [{ l: 'Supplier|Fournisseur', ty: 'select', options: goodSupplierOptions, hint: 'Leave empty to use the supplier chosen from the quotations.|Laissez vide pour prendre le fournisseur choisi d’après les devis.' }, { l: 'Order number|Numéro de commande', ty: 'text', hint: 'Leave empty and a number is given.|Laissez vide et un numéro est attribué.' }],
        note: 'The prices are those of the approved purchase request.|Les prix sont ceux de la demande d’achat approuvée.', check: refAt(1),
        submit: async ({ values: v, row, key }) => {
          // With quotations on file the service compares the order with the supplier named here, so the chosen one is sent with it.
          const purchaseRef = v[1] || refFrom('PO', key), supplierRef = v[0] || (await chosenSupplier(text(rec(row), 'itemId')));
          await transitionItem('M21', item(row), 'ORDER', { purchaseRef, ...(supplierRef ? { supplierRef } : {}) }, key);
          return sent(`Order ${purchaseRef} is recorded. Print it and send it to the supplier.|La commande ${purchaseRef} est enregistrée. Imprimez-la et envoyez-la au fournisseur.`);
        },
      },
      'Send for approval|Envoyer pour accord': {
        // The service sends nothing for approval without the department that pays (costCentre).
        when: (row) => is('status', 'DRAFT')(row) && !!item(row), fields: [{ l: 'Paid by department|Payé par le service', ty: 'select', req: true, options: payerOptions }], initial: (_ctx, row) => ({ 0: text(rec(row), 'costCentre') }),
        submit: async ({ values: v, row, key }) => { await transitionItem('M21', item(row), 'SUBMIT', { costCentre: v[0] }, key); return sent('Sent for approval.|Envoyée pour accord.'); },
      },
      'Approve purchase|Approuver l’achat': move('SUBMITTED', 'APPROVE', 'Approved. It can be ordered.|Approuvée. Elle peut être commandée.'),
      'Refuse purchase|Refuser l’achat': move('SUBMITTED', 'REJECT', 'Refused.|Refusée.', true),
      'Record a quotation|Saisir un devis': { ...quotation(false), when: is('status', 'DRAFT', 'SUBMITTED', 'APPROVED') },
    },
  },
  'w-purchase-orders': {
    list: { load: async (ctx) => (await office('orders')).map((r) => orderRow(r, ctx.lang)), empty: 'No order has been placed yet.|Aucune commande n’a encore été passée.' },
    rowActions: {
      'Purchase order': purchaseOrder,
      'Send order': missing('The hospital’s system does not send orders. Print the purchase order and send it to the supplier yourself.|Le système de l’hôpital n’envoie pas les commandes. Imprimez le bon et envoyez-le vous-même au fournisseur.'),
      'Approve or refuse order|Approuver ou refuser la commande': {
        when: (row) => openOrder(row) && !text(rec(row), 'decision'), fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Approve|Approuver', 'Refuse|Refuser'] }, { l: 'Reason|Motif', ty: 'textarea', req: true, when: (v) => v[0] === 'Refuse' }],
        submit: async ({ values: v, row, key }) => {
          const accept = v[0] === 'Approve';
          await post(`${PF}/orders/${seg(text(rec(row), 'itemId'))}/decision`, { accept, note: v[1] || null }, key);
          return sent(accept ? 'The order is approved.|La commande est approuvée.' : 'The order is refused.|La commande est refusée.');
        },
      },
      'Cancel order|Annuler la commande': {
        when: (row) => openOrder(row) && !text(rec(row), 'firstReceivedAt'), fields: [{ l: 'Reason|Motif', ty: 'textarea', req: true }],
        submit: async ({ values: v, row, key }) => { await post(`${PF}/orders/${seg(text(rec(row), 'itemId'))}/cancel`, { reason: v[0] }, key); return sent('The order is cancelled. Tell the supplier.|La commande est annulée. Prévenez le fournisseur.'); },
      },
    },
  },
  'w-quotations': {
    list: {
      load: async (ctx) => { const [rows, ended] = await Promise.all([office('quotations-overview'), stoppedOrders()]); return rows.map((r) => ({
        id: text(r, 'itemId'), title: purchase(r), sub: say(`${text(r, 'quotations')} ${text(r, 'quotations') === '1' ? 'quotation' : 'quotations'}|${text(r, 'quotations')} devis`, ctx.lang), raw: r,
        status: ended(r) ? ended(r)! : text(r, 'status') !== 'APPROVED' && text(r, 'status') !== 'SUBMITTED' ? state(REQUISITION, text(r, 'status')) : r.allExpired === true ? { label: 'All expired|Tous expirés', tone: 'bad' } : { label: 'To choose|À choisir', tone: 'warn' },
        facts: [['Lowest|Moins cher', money(r.lowestMinor, r.currency, ctx.lang)], ['Last valid until|Dernier valable jusqu’au', showDate(text(r, 'lastValidUntil'), ctx.lang)]],
      })); }, empty: 'No quotation is recorded yet.|Aucun devis n’est encore enregistré.',
    },
    actions: { 'New quotation request': missing(NO_INVITE), 'Preview request for quotation': RFQ, 'Preview comparison': COMPARISON, 'Preview supplier quotation': OFFER },
    rowActions: {
      'Purchase order': { ...purchaseOrder, when: () => false }, 'Preview request for quotation': rfq, 'Preview comparison': quoteTable(false), 'Preview supplier quotation': quoteTable(true),
      'Choose supplier': {
        when: is('status', 'SUBMITTED', 'APPROVED'),
        fields: [{ l: 'Supplier|Fournisseur', ty: 'select', req: true, options: async (ctx, row) => {
          const [all, name] = await Promise.all([quotes(text(rec(row), 'itemId')), supplierNames()]);
          return all.filter((q) => q.expired !== true).map((q) => ({ value: text(q, 'supplierRef'), label: join(name(text(q, 'supplierRef')), money(q.amountMinor, q.currency, ctx.lang)) }));
        } }, { l: 'Reason|Motif', ty: 'textarea', req: true }],
        submit: async ({ values: v, row, key }) => { await post(`${PF}/requisitions/${seg(text(rec(row), 'itemId'))}/choice`, { supplierId: v[0], reason: v[1] }, key); return sent('The supplier is chosen. The order can be created.|Le fournisseur est choisi. La commande peut être créée.'); },
      },
      'Record a quotation|Saisir un devis': { ...quotation(false), when: is('status', 'DRAFT', 'SUBMITTED', 'APPROVED') },
    },
  },
  'w-invoice-matching': {
    list: {
      load: async (ctx) => {
        const [rows, orders, ways] = await Promise.all([office('invoices'), office('orders'), office('three-way')]), st = new Map(orders.map((o) => [text(o, 'itemId'), text(o, 'status')])), way = new Map(ways.map((w) => [text(w, 'itemId'), w]));
        return rows.map((r) => {
          // The invoice register has the accepted value only after an older kind of match: the comparison page always has it.
          const w = way.get(text(r, 'itemId')), raw: Rec = { ...r, acceptedMinor: r.acceptedMinor ?? w?.acceptedMinor, invoiceMinor: r.invoiceMinor ?? r.amountMinor, differenceMinor: w?.differenceMinor, status: st.get(text(r, 'itemId')) };
          return {
            id: `${text(r, 'itemId')}-${text(r, 'invoiceRef')}`, title: text(r, 'supplierTitle') || text(r, 'title'), sub: join(text(r, 'invoiceRef'), money(r.amountMinor, r.currency, ctx.lang)), raw,
            status: invoiceState(raw, 'Same as received|Conforme au reçu'),
            facts: [['Order|Commande', text(r, 'purchaseRef')], ['Ordered|Commandé', money(r.orderedMinor, r.currency, ctx.lang)], ['Received|Reçu', money(raw.acceptedMinor, r.currency, ctx.lang)], ['Invoiced|Facturé', money(raw.invoiceMinor, r.currency, ctx.lang)], ['Paid|Payé', money(r.paidMinor, r.currency, ctx.lang)]] as WireRow['facts'],
          };
        });
      }, empty: 'No supplier invoice is recorded.|Aucune facture fournisseur n’est enregistrée.',
    },
    rowActions: { 'Supplier statement': statement, 'Record decision': { ...decide, when: received } },
  },
  'w-three-way-match': {
    list: {
      load: async (ctx) => {
        const [rows, invoices, ended] = await Promise.all([office('three-way'), office('invoices'), stoppedOrders()]), decided = new Map(invoices.map((i) => [text(i, 'itemId'), i.matchstate]));
        return rows.map((x) => ({ ...x, matchstate: decided.get(text(x, 'itemId')) ?? x.matchstate }) as Rec).map((r) => {
        const waiting = !text(r, 'invoiceMinor');
        return {
          id: text(r, 'itemId'), title: purchase(r), sub: text(r, 'purchaseRef'), raw: r, status: waiting && ended(r) ? ended(r)! : waiting ? { label: 'No invoice yet|Pas encore de facture', tone: 'plain' as Tone } : invoiceState(r, 'Agrees|Concorde'),
          facts: [['Ordered|Commandé', money(r.orderedMinor, r.currency, ctx.lang)], ['Received|Reçu', money(r.acceptedMinor, r.currency, ctx.lang)], ['Invoiced|Facturé', money(r.invoiceMinor, r.currency, ctx.lang)], ['Difference|Écart', waiting ? '' : money(r.differenceMinor, r.currency, ctx.lang)]],
        };
        });
      }, empty: 'No order is ready to compare.|Aucune commande à comparer.',
    },
    rowActions: { 'Supplier statement': statement, 'Record decision': { ...decide, when: (row) => received(row) && !!text(rec(row), 'invoiceMinor') } },
  },
  'w-supplier-categories': {
    list: {
      load: async (ctx) => (await office('supplier-categories')).map((r) => ({
        id: text(r, 'categoryId'), title: text(r, ctx.lang === 'fr' ? 'nameFr' : 'nameEn'), sub: text(r, 'itemCategories'), raw: r, status: r.state === 'RETIRED' ? { label: 'No longer used|Plus utilisée', tone: 'plain' } : { label: 'In use|Utilisée', tone: 'ok' },
      })), empty: 'No category is defined yet.|Aucune catégorie n’est encore définie.',
    },
    actions: { 'Add a category|Ajouter une catégorie': category },
    rowActions: { 'Add a category': category, 'Open supplier profile': missing('A category is not one supplier: open it under “Suppliers”.|Une catégorie n’est pas un fournisseur : ouvrez-le sous « Fournisseurs ».'), 'Supplier statement': missing('A category has no account: open one supplier under “Supplier statements”.|Une catégorie n’a pas de compte : ouvrez un fournisseur sous « Relevés fournisseurs ».') },
  },
  'w-contracts': {
    list: {
      load: async (ctx) => (await office('contracts')).map((r) => {
        const end = text(r, 'effectiveUntil') || text(r, 'validUntil');
        return {
          id: text(r, 'contractId'), title: text(r, 'supplierTitle'), sub: text(r, 'contractRef'), raw: r, status: r.state === 'ENDED' ? { label: 'Ended|Terminé', tone: 'bad' as Tone } : r.state === 'ENDING_SOON' ? { label: 'Ends soon|Bientôt échu', tone: 'warn' as Tone } : { label: 'Running|En cours', tone: 'ok' as Tone },
          facts: [['From|Du', showDate(text(r, 'validFrom'), ctx.lang)], ['Until|Au', showDate(end, ctx.lang)], ['Ceiling|Plafond', money(r.ceilingMinor, r.currency, ctx.lang)]],
        };
      }), empty: 'No contract is recorded.|Aucun contrat n’est enregistré.',
    },
    rowActions: {
      'Start renewal': {
        when: (row) => rec(row).ended !== true,
        check: (v, _ctx, row) => ((isoDate(v[0]) ?? '') <= (text(rec(row), 'effectiveUntil') || text(rec(row), 'validUntil')) ? ['The new end date must be later than the present one.|La nouvelle échéance doit être après l’actuelle.'] : []),
        submit: async ({ values: v, row, key }) => { await post(`${PF}/contracts/${seg(text(rec(row), 'contractId'))}/extend`, { newEnd: isoDate(v[0]), reason: v[1] }, key); return sent('The contract is extended.|Le contrat est prolongé.'); },
      },
    },
  },
  'w-budgets': {
    list: budgets,
    actions: {
      'New budget|Nouveau budget': {
        fields: [{ l: 'Department|Service', ty: 'select', req: true, options: unitOptions }, { l: 'Budget FCFA|Budget FCFA', ty: 'number', req: true }], check: (v) => (whole(v[1]) === null ? [badMoney] : []),
        note: 'An order is refused when its department has no budget.|Une commande est refusée quand son service n’a pas de budget.',
        submit: async ({ values: v, key, ctx }) => {
          if ((await office('budgets')).some((b) => text(b, 'costCentre') === v[0] && text(b, 'currency').trim() === 'XAF')) throw new Error(say('This department already has a budget.|Ce service a déjà un budget.', ctx.lang));
          await post(`${PO}/budgets`, { costCentre: v[0], currency: 'XAF', limitMinor: whole(v[1]) }, key);
          return sent('The budget is set.|Le budget est fixé.');
        },
      },
    },
    rowActions: { 'Management report': board, 'Ask for more budget': missing('The hospital’s system has no request for more budget yet. Ask finance directly.|Le système de l’hôpital n’a pas encore de demande de complément. Adressez-vous aux finances.') },
  },
  'w-supplier-statements': statements,
  'w-buy-follow': {
    list: { load: async (ctx) => (await office('orders')).filter((r) => text(r, 'status') === 'ORDERED' && !stopped(r)).map((r) => orderRow(r, ctx.lang)), empty: 'No delivery is awaited.|Aucune livraison n’est attendue.' },
    actions: {
      'New requisition': newRequisition, 'Ask for quotes': missing(NO_INVITE), 'Record a quotation': quotation(true),
      'Chase a delivery': {
        fields: [{ l: 'Order number|Numéro de commande', ty: 'select', req: true, options: openOrders }, { l: 'What they said|Réponse reçue', ty: 'textarea', req: true }, { l: 'New date|Nouvelle date', ty: 'date', req: true }], check: future(2),
        submit: async ({ values: v, key }) => { await post(`${PO}/orders/${seg(v[0])}/delivery-dates`, { dueOn: isoDate(v[2]), reason: v[1] }, key); return sent('The new date is recorded.|La nouvelle date est notée.'); },
      },
      'Print quote request': RFQ, 'Print purchase order': paperOf('w-buy-follow', 'Print purchase order', 'Order|Commande', () => BUYING['w-buy-follow']),
    },
    rowActions: { 'Print purchase order|Imprimer le bon de commande': purchaseOrder },
  },
  'w-buy-suppliers': {
    list: supplierList,
    actions: {
      'Change supplier status': {
        fields: [{ l: 'Supplier|Fournisseur', ty: 'select', req: true, options: supplierOptions }, { l: 'Status|État', ty: 'select', req: true, o: ['Approved|Agréé', 'Suspended|Suspendu'] }, { l: 'Why|Motif', ty: 'textarea', req: true }], check: reasonAt(2),
        submit: async ({ values: v, key }) => (v[1] === 'Approved' && (await office('suppliers')).find((s) => text(s, 'supplierId') === v[0])?.status === 'SUPPLIER_DRAFT') ? approveSupplier(v[0], v[2], key) : askStatus(v[0], v[1] === 'Suspended' ? 'SUPPLIER_SUSPENDED' : 'SUPPLIER_QUALIFIED', v[2], key),
      },
      'Report a product problem': {
        fields: [{ l: 'Item and batch|Article et lot', ty: 'select', req: true, options: batchOptions }, { l: 'What is wrong|Le problème', ty: 'textarea', req: true }], check: reasonAt(1), note: 'The supplier is found from the batch.|Le fournisseur est retrouvé d’après le lot.',
        submit: async ({ values: v, key, ctx }: { values: Record<string, string>; key: string; ctx: Ctx }) => {
          const b = batchOf(v[0]);
          await post(`${SO}/complaints`, { itemId: b.itemId, itemTitle: (await itemNames(ctx.lang))(b.itemId), lot: b.lot, description: v[1] }, key);
          return sent('Reported.|Signalé.');
        },
      },
      'Check a statement': {
        fields: [{ l: 'Supplier|Fournisseur', ty: 'select', req: true, options: supplierOptions }, { l: 'Their balance FCFA|Leur solde FCFA', ty: 'number', req: true }], check: (v) => (whole(v[1], 0) === null ? [badMoney] : []),
        submit: ({ values: v, key }) => recordStatement(v[0], v[1], key),
      },
      'Print orders register': { kind: 'doc', load: async (ctx) => ({ lines: (await office('orders')).map((r) => [text(r, 'purchaseRef'), text(r, 'supplierTitle'), money(r.amountMinor, r.currency, ctx.lang), say(orderState(r)?.label ?? '|', ctx.lang)]) }) },
    },
  },
};
