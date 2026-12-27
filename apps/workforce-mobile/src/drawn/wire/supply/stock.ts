/** Stock office, daily work: requests, picking, issue notes, items, receiving and counts (M22 stores, M21 goods received). */
import { listItems, type OpsItem } from '../../../stores/ops';
import { ApiError } from '../../../api/client';
import type { Bi } from '../../spec';
import type { Ctx, DocData, DocWire, FormWire, Lang, Option, ScreenMap, ScreenWire, Values, WireField, WireRow } from '../types';
import { refusalCode } from '../money/kit';
import { hospitalToday, isoDate, join, showDate, showDateTime } from '../util';
import {
  P, PO, S, SO, WHOLE, amount, batchOf, batches, batchValue, binOptions, get, goodsReceived, items, itemTitle, money, personNote, post, postPlain,
  quantityAt, reasonAt, rec, refAt, ruleNumber, say, seg, sent, state, step, storeRules, text, tick, transitionItem, unitNames, whole, type Rec, type Rules, type Words,
} from './common';

const REQUEST: Words = {
  DRAFT: { label: 'Not sent yet|Pas encore envoyée', tone: 'plain' }, HEAD_APPROVAL: { label: 'Waiting for the head of department|En attente du chef de service', tone: 'warn' },
  SUBMITTED: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, APPROVED: { label: 'To pick|À préparer', tone: 'info' }, REJECTED: { label: 'Refused|Refusée', tone: 'bad' },
  PICKED: { label: 'Picked, to hand over|Préparée, à remettre', tone: 'info' }, ISSUED: { label: 'Issued|Servie', tone: 'ok' }, PART_ISSUED: { label: 'Issued in part|Servie en partie', tone: 'warn' },
  RECEIVED: { label: 'Received|Reçue', tone: 'ok' }, CANCELLED: { label: 'Cancelled|Annulée', tone: 'plain' },
};
const URGENCY: Record<string, Bi> = { URGENT: 'Urgent|Urgent', EMERGENCY: 'Emergency|Urgence vitale' };
const is = (...codes: string[]) => (row: WireRow) => codes.includes(text(rec(row), 'status'));

type RequestDetail = Rec & { lines: Rec[]; picks: Rec[] };
const request = (no: string) => get<RequestDetail>(`${S}/requests/${seg(no)}`);

async function requests(ctx: Ctx, status: string[] | null, only?: (r: Rec) => boolean): Promise<WireRow[]> {
  const [unit, ...lists] = await Promise.all([unitNames(ctx.lang), ...(status ?? [undefined]).map((st) => get(`${S}/requests`, { scope: 'queue', status: st, limit: 200 }))]);
  return lists.flat().filter((r) => !only || only(r)).map((r) => {
    const lines = amount(r, 'lineCount') ?? 0;
    return {
      id: text(r, 'requestNo'), title: unit(text(r, 'unitCode')), raw: r, urgent: !!URGENCY[text(r, 'priority')] && ['HEAD_APPROVAL', 'SUBMITTED', 'APPROVED', 'PICKED'].includes(text(r, 'status')), status: state(REQUEST, text(r, 'status')),
      sub: join(text(r, 'requestNo'), text(r, 'firstTitle') + (lines > 1 ? ` +${lines - 1}` : ''), say(URGENCY[text(r, 'priority')] ?? '', ctx.lang)),
      facts: [['Articles asked|Articles demandés', lines], ['Needed by|Pour le', showDate(text(r, 'neededBy'), ctx.lang)], ['Sent|Envoyée', showDateTime(text(r, 'submittedAt'), ctx.lang)],
        ['Still owed|Reste à servir', amount(r, 'backOrderQuantity') || null], ['Issue note|Bon de sortie', text(r, 'issueRef')]],
    };
  });
}

/** The paper that goes with the goods. */
export const issueNote: DocWire & { when: (row: WireRow) => boolean } = {
  kind: 'doc', when: (row) => !!text(rec(row), 'issueRef'),
  load: async (ctx, row) => {
    const r = rec(row), ref = text(r, 'issueRef');
    const [n, unit] = await Promise.all([get<{ lines: Rec[]; totalQuantity: unknown }>(`${S}/issue-notes/${seg(ref)}`), unitNames(ctx.lang)]);
    return {
      number: ref, facts: [['Department|Service', unit(text(n.lines[0], 'destinationUnit') || text(r, 'unitCode'))], ['Issued|Servi le', showDateTime(text(n.lines[0], 'issuedAt'), ctx.lang)]],
      lines: n.lines.map((l) => [text(l, 'title'), text(l, 'lot'), showDate(text(l, 'expiryDate'), ctx.lang), join(text(l, 'quantity'), text(l, 'unit'))]),
      totals: [['Total|Total', String(n.totalQuantity ?? '')]],
    };
  },
};

const lineOptions = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> =>
  (await request(text(rec(row), 'requestNo'))).lines.map((l) => ({ value: text(l, 'lineNo'), label: join(text(l, 'title'), `${text(l, 'quantityRequested')} ${text(l, 'unit')}`, `${text(l, 'available')} ${say('available|disponibles', ctx.lang)}`) }));
const LESS: Bi = 'Less of some articles|Moins de certains articles';
const less = (v: Values) => v[0] === 'Less of some articles';
const lessLine = (n: number): WireField[] => [
  { l: `Article ${n}|Article ${n}`, ty: 'select', req: n === 1, options: lineOptions, when: (v) => less(v) && (n === 1 || !!v[2 * n - 2]) },
  { l: 'Quantity approved|Quantité approuvée', ty: 'number', req: true, when: (v) => less(v) && !!v[2 * n - 1] },
];
const lessOf = (v: Values) => [1, 3, 5].filter((i) => v[i]).map((i) => ({ lineNo: Number(v[i]), approvedQuantity: whole(v[i + 1], 0) }));
const approve: FormWire & { when: (row: WireRow) => boolean } = {
  when: is('SUBMITTED'),
  fields: [{ l: 'What do you approve?|Qu’approuvez-vous ?', ty: 'select', req: true, o: ['Everything asked for|Tout ce qui est demandé', LESS] }, ...lessLine(1), ...lessLine(2), ...lessLine(3), { l: 'Note|Note', ty: 'textarea' }],
  check: (v) => {
    const l = less(v) ? lessOf(v) : [];
    return l.some((x) => x.approvedQuantity === null) ? ['Write a whole number.|Écrivez un nombre entier.'] : new Set(l.map((x) => x.lineNo)).size !== l.length ? ['The same article is there twice.|Le même article y est deux fois.'] : [];
  },
  submit: async ({ values: v, row, key }) => {
    const r = rec(row), no = text(r, 'requestNo'), changed = new Map((less(v) ? lessOf(v) : []).map((x) => [x.lineNo, x.approvedQuantity]));
    const lines = (await request(no)).lines.map((l) => ({ lineNo: Number(l.lineNo), approvedQuantity: changed.get(Number(l.lineNo)) ?? Number(l.quantityRequested) }));
    await post(`${S}/requests/${seg(no)}/approve`, { lines, note: v[7] || null, expectedVersion: r.version }, key);
    return sent('Approved. It is now in the picking list.|Approuvée. Elle est dans la liste à préparer.');
  },
};
const requestActions: ScreenWire['rowActions'] = {
  'Issue note': issueNote, Approve: approve,
  Reject: {
    when: is('SUBMITTED'), check: reasonAt(0),
    submit: async ({ values: v, row, key }) => {
      const r = rec(row);
      await post(`${S}/requests/${seg(text(r, 'requestNo'))}/reject`, { reason: v[0], expectedVersion: r.version }, key);
      return sent('Refused. The department sees your reason.|Refusée. Le service voit votre motif.');
    },
  },
};

/** What the hospital proposes to take, earliest expiry first; the picks travel inside the choice, so a retry sends the same ones. */
type PickLine = { lineNo: number; lot: string; bin: string; quantity: number };
async function pickOptions(ctx: Ctx, row: WireRow | null): Promise<Option[]> {
  const r = rec(row), no = text(r, 'requestNo');
  const [plan, detail] = await Promise.all([get(`${S}/requests/${seg(no)}/pick-suggestion`), request(no)]);
  const title = new Map(detail.lines.map((l) => [text(l, 'lineNo'), text(l, 'title')]));
  const pick = (p: Rec): PickLine => ({ lineNo: Number(p.lineNo), lot: text(p, 'lot'), bin: text(p, 'bin'), quantity: Number(p.quantity) });
  const label = (p: Rec) => join(title.get(text(p, 'lineNo')), `${say('Batch|Lot', ctx.lang)} ${text(p, 'lot')}`, `${say('Bin|Case', ctx.lang)} ${text(p, 'bin')}`, `× ${text(p, 'quantity')}`, showDate(text(p, 'expiryDate'), ctx.lang));
  const one = plan.map((p) => ({ value: JSON.stringify([pick(p)]), label: label(p) }));
  return plan.length > 1 ? [{ value: JSON.stringify(plan.map(pick)), label: `${say('All of these|Tous ceux-ci', ctx.lang)}: ${plan.map(label).join('; ')}` }, ...one] : one;
}
const picksOf = (v: string | undefined): PickLine[] => (v ? JSON.parse(v) as PickLine[] : []);

const ITEM_CLASS: Record<string, string> = { 'General supplies': 'GENERAL_SUPPLIES', Housekeeping: 'HOUSEKEEPING', Linen: 'LINEN', Stationery: 'STATIONERY', 'Maintenance spares': 'MAINTENANCE_SPARES' };
const itemRow = (r: Rec, lang: Lang): WireRow => {
  const have = amount(r, 'available') ?? 0, point = amount(r, 'reorderPoint');
  return {
    id: text(r, 'itemId'), title: itemTitle(r, lang), sub: join(text(r, 'sku'), `${have} ${text(r, 'unit')}`), raw: r,
    status: r.retired === true ? { label: 'Out of use|Hors service', tone: 'plain' } : have <= 0 ? { label: 'Out of stock|Rupture', tone: 'bad' } : point !== null && have <= point ? { label: 'Low|Bas', tone: 'warn' } : { label: 'In stock|En stock', tone: 'ok' },
    facts: [['Free to issue|Disponible', have], ['On the shelf|En rayon', amount(r, 'onHand')], ['Kept for requests|Réservé', amount(r, 'reserved')], ['Blocked|Bloqué', amount(r, 'held')], ['Reorder level|Seuil', point],
      ['Most to keep|Maximum', amount(r, 'maxLevel')], ['Batch|Lot', text(r, 'lot')], ['Value|Valeur', money(r.stockValueMinor, r.costCurrency, lang)]],
  };
};

/** One movement of an item, for its card. */
export const MOVE: Record<string, Bi> = {
  RECEIVE: 'Received|Reçu', RECEIPT: 'Received|Reçu', ISSUE: 'Issued|Servi', RETURN: 'Returned|Retourné', ADJUST: 'Corrected|Corrigé', TRANSFER_OUT: 'Sent to another bin|Envoyé vers une autre case', TRANSFER_IN: 'Arrived from another bin|Arrivé d’une autre case',
  RESERVE: 'Kept for a request|Réservé', RELEASE: 'Released|Libéré', RETURN_RESTOCKED: 'Return put back|Retour remis en rayon', RETURN_DISPOSED: 'Return thrown away|Retour détruit', RETURN_TO_SUPPLIER: 'Sent back to the supplier|Renvoyé au fournisseur', DISPOSE: 'Destroyed|Détruit', DISPOSAL: 'Destroyed|Détruit',
};
export const moveWord = (r: Rec, lang: Lang) => say(MOVE[text(r, 'movement')] ?? 'Movement|Mouvement', lang);

const order = (r: Rec) => text(r, 'kind') === 'ORDER';
const hold = (r: Rec) => text(r, 'kind') === 'HOLD';
async function receiving(ctx: Ctx): Promise<WireRow[]> {
  const [orders, holds, ops] = await Promise.all([get(`${PO}/orders`, { limit: 200 }), get(`${SO}/intake-holds`, { limit: 200 }), listItems('M21').catch(() => [] as OpsItem[])]);
  const item = new Map(ops.map((i) => [i.id, i]));
  return [
    ...holds.filter((h) => h.state === 'HELD').map((h): WireRow => ({
      id: `h-${text(h, 'holdId')}`, title: text(h, 'title'), sub: join(text(h, 'receiptRef'), `${say('Batch|Lot', ctx.lang)} ${text(h, 'lot')}`, text(h, 'quantity')), raw: { ...h, kind: 'HOLD' },
      status: { label: 'To inspect|À contrôler', tone: 'warn' }, facts: [['Bin|Case', text(h, 'bin')], ['Quantity|Quantité', amount(h, 'quantity')], ['Received|Reçu le', showDateTime(text(h, 'createdAt'), ctx.lang)]],
    })),
    ...orders.filter((o) => text(o, 'status') === 'ORDERED' && !['ORDER_REJECTION', 'ORDER_CANCEL'].includes(text(o, 'decision'))).map((o): WireRow => ({
      id: `o-${text(o, 'itemId')}`, title: text(o, 'supplierTitle') || text(o, 'purchaseRef'), sub: join(text(o, 'purchaseRef'), text(o, 'title')), raw: { ...o, kind: 'ORDER', item: item.get(text(o, 'itemId')) },
      status: text(o, 'firstReceivedAt') ? { label: 'Delivered in part|Livrée en partie', tone: 'info' } : { label: 'To receive|À recevoir', tone: 'info' },
      facts: [['Expected|Attendue le', showDate(text(o, 'dueDeliveryOn'), ctx.lang)], ['Ordered|Commandée le', showDate(text(o, 'orderedAt'), ctx.lang)], ['First delivery|Première livraison', showDate(text(o, 'firstReceivedAt'), ctx.lang)]],
    })),
  ];
}
const orderLines = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => {
  const o = await get<{ lines: Rec[]; receipts: Rec[] }>(`${P}/${seg(text(rec(row), 'itemId'))}`);
  return o.lines.map((l) => {
    const had = o.receipts.filter((x) => text(x, 'line_no') === text(l, 'lineNo')).reduce((n, x) => n + Number(x.quantity_received ?? 0), 0);
    return { value: text(l, 'lineNo'), label: join(text(l, 'description'), `${say('ordered|commandé', ctx.lang)} ${text(l, 'quantity')}`, `${say('received|reçu', ctx.lang)} ${had}`) };
  });
};
const latestReceipt = async (itemId: string) => (await get(`${PO}/receipts`, { limit: 200 })).filter((x) => text(x, 'itemId') === itemId).sort((a, b) => text(b, 'receivedAt').localeCompare(text(a, 'receivedAt')))[0];
const grn: DocWire & { when: (row: WireRow) => boolean } = {
  kind: 'doc', when: (row) => hold(rec(row)) || !!text(rec(row), 'firstReceivedAt'),
  load: async (ctx, row) => {
    const r = rec(row);
    const receipt = hold(r) ? (await get(`${PO}/receipts`, { limit: 200 })).find((x) => text(x, 'receiptRef') === text(r, 'receiptRef')) : await latestReceipt(text(r, 'itemId'));
    if (!receipt) throw new Error(say('The delivery was not found. Look for it on the hospital computer.|La livraison est introuvable. Cherchez-la sur l’ordinateur de l’hôpital.', ctx.lang));
    return goodsReceived(text(receipt, 'itemId'), text(receipt, 'receiptRef'), ctx.lang);
  },
};

const COUNT: Words = { PENDING: { label: 'To sign|À signer', tone: 'warn' }, REVIEWED: { label: 'Checked|Vérifié', tone: 'info' }, REJECTED: { label: 'Count again|À recompter', tone: 'bad' }, SIGNED: { label: 'Signed|Signé', tone: 'ok' } };
const plan = (r: Rec) => text(r, 'kind') === 'PLAN';
const unsigned = (r: Rec) => !!text(r, 'countId') && !text(r, 'signedBy') && text(r, 'state') !== 'REJECTED';
export const countRow = (c: Rec, lang: Lang): WireRow => {
  const by = amount(c, 'variance') ?? 0;
  return {
    id: text(c, 'countId'), title: text(c, 'title'), sub: join(text(c, 'recordNo'), `${say('Batch|Lot', lang)} ${text(c, 'lot')}`, `${say('Bin|Case', lang)} ${text(c, 'bin')}`), raw: c,
    status: state(COUNT, text(c, 'signedBy') ? 'SIGNED' : text(c, 'state')),
    facts: [['Counted|Compté', amount(c, 'countedOnHand')], ['On record|Au registre', amount(c, 'expectedOnHand')], ['Difference|Écart', by > 0 ? `+${by}` : by], ['Counted on|Compté le', showDateTime(text(c, 'requestedAt'), lang)]],
  };
};
async function counts(ctx: Ctx): Promise<WireRow[]> {
  const [due, done, stops] = await Promise.all([get(`${SO}/count-plan`, { limit: 200 }), get(`${SO}/counts`, { limit: 100 }), get(`${SO}/count-freezes`, { limit: 10 })]);
  return [...stops.filter((f) => !text(f, 'endedAt')).map((f): WireRow => ({
    id: `f-${text(f, 'freezeId')}`, title: say('Stock movements are stopped|Les mouvements de stock sont bloqués', ctx.lang), sub: text(f, 'reason'), raw: { ...f, kind: 'STOP' }, status: { label: 'Stopped|Bloqué', tone: 'bad' },
    facts: [['Since|Depuis', showDateTime(text(f, 'startedAt'), ctx.lang)]],
  })), ...done.filter(unsigned).map((c) => countRow(c, ctx.lang)),
    ...due.map((p): WireRow => ({
      id: `p-${text(p, 'itemId')}`, title: text(p, 'title'), sub: join(text(p, 'sku'), text(p, 'defaultBin')), raw: { ...p, kind: 'PLAN' }, status: p.due === true ? { label: 'To count|À compter', tone: 'warn' } : { label: 'Up to date|À jour', tone: 'ok' },
      facts: [['Last counted|Dernier comptage', text(p, 'lastCountedAt') ? showDate(text(p, 'lastCountedAt'), ctx.lang) : say('Never|Jamais', ctx.lang)], ['Count every (days)|Compter tous les (jours)', amount(p, 'frequencyDays')]],
    })), ...done.filter((c) => !unsigned(c)).map((c) => countRow(c, ctx.lang))];
}
/** Counting is blind: the paper never shows the figure on record. */
export const countSheet: DocWire = {
  kind: 'doc', load: async (ctx, row) => {
    const r = rec(row), rows = (await batches(text(r, 'sku') || text(r, 'title') || undefined)).filter((b) => !text(r, 'itemId') || text(b, 'itemId') === text(r, 'itemId'));
    return { number: text(r, 'recordNo') || undefined, facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], lines: rows.map((b) => [join(text(b, 'title'), text(b, 'lot')), text(b, 'bin'), '']) };
  },
};
export const sheetOfAll: DocWire = {
  kind: 'doc', load: async (ctx): Promise<DocData> => ({ facts: [['Date|Date', showDate(hospitalToday(), ctx.lang)]], lines: (await batches()).map((b) => [text(b, 'title'), join(text(b, 'lot'), text(b, 'bin')), '']) }),
};
const itemBatches = async (ctx: Ctx, row: WireRow | null): Promise<Option[]> => {
  const r = rec(row);
  return (await batches(text(r, 'sku'))).filter((b) => text(b, 'itemId') === text(r, 'itemId')).map((b) => ({ value: batchValue(b), label: join(`${say('Batch|Lot', ctx.lang)} ${text(b, 'lot')}`, `${say('Bin|Case', ctx.lang)} ${text(b, 'bin')}`, showDate(text(b, 'expiryDate'), ctx.lang)) }));
};
const reviewed = (countId: string, accept: boolean, key: string) => postPlain(`operations/integrations/M22/stock-counts/${seg(countId)}/review`, { accept }, key);

const itemsWire: ScreenWire = {
  list: { load: async (ctx) => (await items()).map((r) => itemRow(r, ctx.lang)), empty: 'No article is registered in the stores yet.|Aucun article n’est encore enregistré au magasin.' },
  actions: {
    'New item': {
      fields: [
        { l: 'Name|Désignation', ty: 'text', req: true }, { l: 'Unit|Unité', ty: 'text', req: true, hint: 'For example box, piece, ream.|Par exemple boîte, pièce, rame.' }, { l: 'Reorder level|Seuil', ty: 'number', req: true },
        { l: 'Article code|Code de l’article', ty: 'text', req: true, hint: 'Letters and figures, no space.|Lettres et chiffres, sans espace.' },
        { l: 'Kind of article|Type d’article', ty: 'select', req: true, o: ['General supplies|Fournitures générales', 'Housekeeping|Entretien', 'Linen|Linge', 'Stationery|Papeterie', 'Maintenance spares|Pièces de rechange'] },
        { l: 'Most to keep|Maximum à garder', ty: 'number' }, { l: 'Another article already has this name: it is a different one|Un autre article porte déjà ce nom : celui-ci est différent', ty: 'checkbox' },
      ],
      note: 'Medicines are added by the pharmacy, not here.|Les médicaments sont ajoutés par la pharmacie, pas ici.',
      check: (v) => {
        const low = whole(v[2], 0), high = v[5] ? whole(v[5], 0) : null;
        return [...(low === null || (v[5] && high === null) ? ['Write a whole number.|Écrivez un nombre entier.' as Bi] : []), ...refAt(3)(v),
          ...(low !== null && high !== null && high < low ? ['The most to keep cannot be under the reorder level.|Le maximum ne peut pas être sous le seuil.' as Bi] : [])];
      },
      submit: async ({ values: v, key }) => {
        await post(`${SO}/items`, { sku: v[3].toUpperCase(), title: v[0], unit: v[1], stockClass: ITEM_CLASS[v[4]], reorderPoint: whole(v[2], 0), maximum: v[5] ? whole(v[5], 0) : null, confirmSimilarName: v[6] === 'yes' }, key);
        return sent('The article is added. It has no stock yet.|L’article est ajouté. Il n’a pas encore de stock.');
      },
    },
  },
  rowActions: {
    'Edit item profile': {
      when: (row) => rec(row).retired !== true,
      fields: [{ l: 'Reorder level|Seuil', ty: 'number', req: true }, { l: 'Quantity to order each time|Quantité à commander', ty: 'number', req: true }, { l: 'Most to keep|Maximum à garder', ty: 'number' }],
      initial: async (_ctx, row) => {
        const c = (await get<{ settings: Rec }>(`${SO}/items/${seg(text(rec(row), 'itemId'))}/stock-card`, { limit: 1 })).settings;
        return { 0: text(c, 'reorderPoint'), 1: text(c, 'reorderQuantity'), 2: text(c, 'maxLevel') };
      },
      check: (v) => {
        const low = whole(v[0], 0), high = v[2] ? whole(v[2], 0) : null;
        return low === null || (v[2] && high === null) ? ['Write a whole number.|Écrivez un nombre entier.'] : whole(v[1]) === null ? [WHOLE] : high !== null && high < low ? ['The most to keep cannot be under the reorder level.|Le maximum ne peut pas être sous le seuil.'] : [];
      },
      submit: async ({ values: v, row, key }) => {
        const r = rec(row);
        await postPlain(`${S}/items/${seg(text(r, 'itemId'))}/reorder-level`, { reorderPoint: whole(v[0], 0), reorderQuantity: whole(v[1]), maxLevel: v[2] ? whole(v[2], 0) : null, expectedVersion: amount(r, 'reorderVersion') ?? 0 }, key);
        return sent('The levels are changed.|Les niveaux sont modifiés.');
      },
    },
    'Print stock card|Imprimer la fiche de stock': {
      kind: 'doc', load: async (ctx, row) => {
        const c = await get<Rec & { movements: Rec[]; balances: Rec[] }>(`${SO}/items/${seg(text(rec(row), 'itemId'))}/stock-card`, { limit: 200 });
        return {
          number: text(c, 'sku'), facts: [['Article|Article', text(c, 'title')], ['Unit|Unité', text(c, 'unit')]], head: ['Date|Date', 'Movement|Mouvement', 'Batch|Lot', 'In|Entrée', 'Out|Sortie', 'Balance of the batch|Solde du lot'],
          lines: c.movements.map((m) => { const q = Number(m.signed ?? 0); return [showDate(text(m, 'occurredAt'), ctx.lang), moveWord(m, ctx.lang), join(text(m, 'lot'), text(m, 'bin')), q > 0 ? String(q) : '', q < 0 ? String(-q) : '', text(m, 'balance')]; }),
          totals: [['On the shelf|En rayon', String(c.balances.reduce((n, b) => n + Number(b.onHand ?? 0), 0))]],
        };
      },
    },
  },
};

const found = async (code: string, lang: Lang): Promise<WireRow[]> => {
  const r = await get<Rec[] | Rec>(`${SO}/barcode`, { code });
  return (Array.isArray(r) ? r : [r]).filter((x) => text(x, 'itemId')).map((x) => ({
    id: batchValue(x), title: text(x, 'title'), sub: join(text(x, 'sku'), text(x, 'lot'), text(x, 'bin')), raw: x, status: { label: `${text(x, 'available') || '0'} available|${text(x, 'available') || '0'} disponibles`, tone: (amount(x, 'available') ?? 0) > 0 ? 'ok' : 'bad' },
    facts: [['On the shelf|En rayon', amount(x, 'onHand')], ['Kept for requests|Réservé', amount(x, 'reserved')], ['Blocked|Bloqué', amount(x, 'held')], ['Expiry|Péremption', showDate(text(x, 'expiryDate'), lang)]],
  }));
};

/** The hospital's limits and its rule for a delivery that expires soon, read when the form opens. The service decides; unread, it says so on refusal. */
let deliveryRules: Rules | null = null;
/** The batch expires before the longer of the hospital's two limits: a reason is then asked. */
const expiresSoon = (v: Values): boolean => {
  const day = v[3] ? isoDate(v[3]) : null, warn = ruleNumber(deliveryRules, 'expiry_warning_days'), least = ruleNumber(deliveryRules, 'receipt_min_shelf_life_days');
  if (!day || warn === null || least === null || !((whole(v[5], 0) ?? 0) > 0)) return false;
  return day < new Date(Date.parse(`${hospitalToday()}T00:00:00Z`) + Math.max(warn, least) * 86400000).toISOString().slice(0, 10);
};
const receiverAlone = () => deliveryRules?.find((x) => x.key === 'short_dated_acceptance')?.value === 'RECEIVER_ALONE';
/** The people the hospital lets the receiver name for it. */
const accepters = async (): Promise<Option[]> => (await get(`${SO}/forms/staff-options`, { for: 'short-dated' })).map((r) => ({ value: text(r, 'actorId'), label: text(r, 'label') }));

const receiveGoods: FormWire & { when: (row: WireRow) => boolean } = {
  when: (row) => order(rec(row)),
  initial: async () => { deliveryRules = await storeRules(); return {}; },
  fields: [
    { l: 'Delivery note number|Bon de livraison', ty: 'text', req: true }, { l: 'Article|Article', ty: 'select', req: true, options: orderLines }, { l: 'Batch|Lot', ty: 'text', req: true }, { l: 'Expiry|Péremption', ty: 'date', hint: 'Leave empty when there is none.|Laissez vide s’il n’y en a pas.' },
    { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'Of these, in good condition|Dont en bon état', ty: 'number', req: true }, { l: 'Why not all of it|Pourquoi pas tout', ty: 'select', req: true, o: ['Damaged|Abîmé', 'Refused|Refusé', 'Missing|Manquant'], when: (v) => whole(v[4]) !== null && whole(v[5], 0) !== null && whole(v[5], 0)! < whole(v[4])! },
    { l: 'Put in bin|Ranger dans la case', ty: 'select', req: true, options: binOptions },
    { l: 'It expires soon: why it is accepted|Il périme bientôt : pourquoi il est accepté', ty: 'textarea', req: true, when: expiresSoon },
    { l: 'Accepted by|Accepté par', ty: 'select', req: true, options: accepters, when: (v) => expiresSoon(v) && !receiverAlone() },
  ],
  note: 'One article at a time. For the next article of the same delivery, add -2, -3 to the delivery note number.|Un article à la fois. Pour l’article suivant de la même livraison, ajoutez -2, -3 au numéro du bon.',
  check: (v) => {
    const got = whole(v[4]), good = whole(v[5], 0), day = v[3] ? isoDate(v[3]) : null;
    return [...refAt(0)(v), ...(refAt(2)(v)), ...(got === null || good === null ? [WHOLE] : good > got ? ['Good ones cannot be more than the quantity received.|Le bon état ne peut pas dépasser la quantité reçue.' as Bi] : []),
      ...(day && day <= hospitalToday() ? ['This batch has expired: do not take it into stock.|Ce lot est périmé : ne le prenez pas en stock.' as Bi] : expiresSoon(v) ? reasonAt(8)(v) : [])];
  },
  submit: async ({ values: v, row, key, ctx }) => {
    // A form taken up again after a pause never read the rules: they are read now, and the two questions then appear.
    deliveryRules ??= await storeRules();
    if (expiresSoon(v) && !v[8]) throw new ApiError(422, say('This batch expires soon. Write why it is accepted, then send again.|Ce lot périme bientôt. Écrivez pourquoi il est accepté, puis envoyez de nouveau.', ctx.lang), null);
    const got = whole(v[4])!, good = whole(v[5], 0)!;
    const condition = good === got ? 'GOOD' : ({ Damaged: 'DAMAGED', Refused: 'REJECTED', Missing: 'SHORT' } as Record<string, string>)[v[6]];
    const saved = await post(`${P}/${seg(text(rec(row), 'itemId'))}/receipts`, { receiptRef: v[0], lines: [{ lineNo: Number(v[1]), quantityReceived: got, quantityAccepted: good, condition, lot: v[2], bin: v[7], expiryDate: v[3] ? isoDate(v[3]) : null,
      ...(v[8] ? { shortDatedReason: v[8], shortDatedApprovedBy: v[9] || null } : {}) }] }, key);
    if (good === 0) return sent('The delivery is recorded. No stock was added.|La livraison est enregistrée. Aucun stock n’a été ajouté.');
    // The hospital says what became of this line: inspection is its setting, and an order line without a store article adds no stock.
    const line = ((saved.receipts ?? []) as Rec[]).find((x) => text(x, 'receipt_ref') === v[0] && text(x, 'line_no') === v[1]);
    if (line && !text(line, 'stock_item_id')) return sent('The delivery is recorded. No stock was added: this order line is not linked to a store article.|La livraison est enregistrée. Aucun stock n’a été ajouté : cette ligne n’est liée à aucun article du magasin.');
    if (line && line.quarantined === false) return sent('The delivery is recorded and the stock is added.|La livraison est enregistrée et le stock est ajouté.');
    return sent('The delivery is recorded. It is inspected before it can be used.|La livraison est enregistrée. Elle est contrôlée avant usage.');
  },
};

const picked = is('PICKED');
export const STOCK: ScreenMap = {
  approve: { list: { load: (ctx) => requests(ctx, ['SUBMITTED']), empty: 'No request is waiting for approval.|Aucune demande n’attend d’accord.' }, rowActions: requestActions },
  'w-request-queue': { list: { load: (ctx) => requests(ctx, null), empty: 'No department has sent a request.|Aucun service n’a envoyé de demande.' }, rowActions: requestActions },
  'w-picking-queue': {
    list: { load: (ctx) => requests(ctx, ['APPROVED', 'PART_ISSUED', 'PICKED']), empty: 'Nothing to pick now.|Rien à préparer pour l’instant.' },
    rowActions: {
      'Issue note': issueNote,
      Pick: {
        when: is('APPROVED', 'PART_ISSUED'),
        fields: [{ l: 'Batch, earliest expiry first|Lot à péremption proche', ty: 'select', req: true, options: pickOptions }, { l: 'Quantity|Quantité', ty: 'number', req: true, when: (v) => picksOf(v[0]).length === 1 }],
        check: (v) => { const p = picksOf(v[0]); return p.length !== 1 ? [] : whole(v[1]) === null ? [WHOLE] : whole(v[1])! > p[0].quantity ? ['That is more than what is approved or in this batch.|C’est plus que ce qui est approuvé ou dans ce lot.'] : []; },
        submit: async ({ values: v, row, key }) => {
          const r = rec(row), p = picksOf(v[0]);
          await post(`${S}/requests/${seg(text(r, 'requestNo'))}/pick`, { picks: p.length === 1 ? [{ ...p[0], quantity: whole(v[1]) }] : p, expectedVersion: r.version }, key);
          return sent('Picked. Hand it over when somebody comes to collect it.|Préparé. Remettez-le à la personne qui vient le chercher.');
        },
      },
      Issue: {
        when: picked, submit: async ({ values: v, row, key }) => {
          const r = rec(row);
          await post(`${S}/requests/${seg(text(r, 'requestNo'))}/issue`, { carriedBy: v[0], expectedVersion: r.version }, key);
          return sent('Issued. The stock is reduced and the issue note is ready.|Servi. Le stock est diminué et le bon de sortie est prêt.');
        },
      },
      'Undo pick': step((r) => `${S}/requests/${seg(text(r, 'requestNo'))}/undo-pick`, (r) => ({ expectedVersion: r.version }), 'The picking is undone. The stock is free again.|La préparation est annulée. Le stock est de nouveau libre.',
        { note: 'Everything picked for this request goes back to its bins.|Tout ce qui est préparé pour cette demande retourne dans ses cases.' }),
    },
  },
  'w-items': itemsWire,
  'w-scan': {
    list: { load: async () => [], search: { label: 'Barcode or batch|Code ou lot', min: 2, load: (ctx, q) => found(q, ctx.lang) }, empty: 'Type the whole code or batch number.|Saisissez le code ou le numéro de lot en entier.' },
    actions: {
      'Find by barcode': {
        submit: async ({ values: v, ctx }) => {
          const rows = await found(v[0], ctx.lang);
          const words = rows.map((r) => `${r.title}, ${r.sub}: ${say(r.status!.label, ctx.lang)}`).join('; ').replace(/\|/g, '/');
          return sent(rows.length ? words : 'No article or batch has this code.|Aucun article ni lot n’a ce code.');
        },
      },
    },
  },
  'w-issue-notes': {
    list: { load: (ctx) => requests(ctx, null, (r) => !!text(r, 'issueRef')), empty: 'Nothing has been issued yet.|Rien n’a encore été servi.' },
    rowActions: { 'Issue note': issueNote, 'Print issue note': issueNote },
  },
  'w-receiving-queue': {
    list: { load: receiving, empty: 'No order is on its way and nothing waits for inspection.|Aucune commande en route et rien à contrôler.' },
    rowActions: {
      'Goods received note': grn, 'Receive goods': receiveGoods,
      'Inspect and release': {
        when: (row) => hold(rec(row)), submit: async ({ values: v, row, key }) => {
          await post(`${SO}/intake-holds/${seg(text(rec(row), 'holdId'))}/decision`, { release: v[0] === 'Accept', decisionNote: v[1] }, key);
          return sent(v[0] === 'Accept' ? 'Released. The stock can be used.|Libéré. Le stock peut servir.' : 'Refused. This stock will not be used.|Refusé. Ce stock ne servira pas.');
        },
      },
      'Delivery is complete|Livraison terminée': {
        when: (row) => order(rec(row)) && !!text(rec(row), 'firstReceivedAt') && !!rec(row).item, fields: [], note: 'No more goods will come for this order.|Plus aucune marchandise n’arrivera pour cette commande.',
        submit: async ({ row, key, ctx }) => {
          const r = rec(row), receipt = await latestReceipt(text(r, 'itemId'));
          // As installed, the person who receives closes the order. Only a hospital that asks its records office for a proof answers trusted_evidence_required.
          await transitionItem('M21', r.item as OpsItem, 'RECEIVE', { receiptRef: text(receipt, 'receiptRef') }, key).catch((e: unknown) => {
            if (refusalCode(e) !== 'trusted_evidence_required') throw e;
            throw new ApiError(422, say('The hospital first asks for a proof of this delivery, confirmed by two medical records officers. Nothing was saved.|L’hôpital demande d’abord une preuve de cette livraison, confirmée par deux agents des dossiers médicaux. Rien n’a été enregistré.', ctx.lang), (e as ApiError).data);
          });
          return sent('The order is closed for deliveries.|La commande est close pour les livraisons.');
        },
      },
    },
  },
  'buyer:w-receiving-queue': { list: { load: receiving, empty: 'No order is on its way.|Aucune commande n’est en route.' }, rowActions: { 'Goods received note': grn } },
  'w-stock-counts': {
    list: { load: counts, empty: 'No article is planned for counting.|Aucun article n’est à compter.' },
    rowActions: {
      'Stock count sheet': { ...countSheet, when: (row) => text(rec(row), 'kind') !== 'STOP' },
      'Allow movements again|Débloquer les mouvements': {
        when: (row) => text(rec(row), 'kind') === 'STOP', fields: [], noteRead: personNote('M22', 'Another person than the one who stopped them|Une autre personne que celle qui les a bloqués', 'stock_hold_needs_second_person'),
        submit: async ({ row, key }) => { await post(`${SO}/count-freezes/${seg(text(rec(row), 'freezeId'))}/end`, {}, key); return sent('Stock can move again.|Le stock peut de nouveau bouger.'); },
      },
      'Freeze and start': {
        when: (row) => plan(rec(row)), fields: [{ l: 'Stop all stock movements during the count|Bloquer tous les mouvements pendant le comptage', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }, { l: 'Reason|Motif', ty: 'textarea', req: true, when: (v) => v[0] === 'Yes' }],
        note: 'The stop covers the whole store, until it is ended here.|Le blocage concerne tout le magasin, jusqu’à ce qu’il soit levé ici.',
        check: (v) => (v[0] === 'Yes' ? reasonAt(1)(v) : ['Without a stop there is nothing to send: go to “Enter count”.|Sans blocage il n’y a rien à envoyer : allez à « Saisir le comptage ».']),
        submit: async ({ values: v, key }) => { await post(`${SO}/count-freezes`, { reason: v[1] }, key); return sent('Movements are stopped. You can count.|Les mouvements sont bloqués. Vous pouvez compter.'); },
      },
      'Enter count': {
        when: (row) => plan(rec(row)), fields: [{ l: 'Batch and bin|Lot et case', ty: 'select', req: true, options: itemBatches }, { l: 'Quantity|Quantité', ty: 'number', req: true }], check: quantityAt(1, 0),
        submit: async ({ values: v, key }) => {
          const b = batchOf(v[0]);
          await post(`operations/integrations/M22/stock-counts/${seg(b.itemId)}`, { lot: b.lot, bin: b.bin, countedOnHand: whole(v[1], 0) }, key);
          return sent('The count is recorded. It must still be signed.|Le comptage est enregistré. Il doit encore être signé.');
        },
      },
      'Sign the count': {
        when: (row) => unsigned(rec(row)), fields: [tick('Counted and checked|Compté et vérifié'), { l: 'Reason for the difference|Motif de l’écart', ty: 'textarea' }],
        note: 'Signing corrects the stock to the figure counted.|La signature corrige le stock selon le comptage.',
        check: (v, _ctx, row) => ((amount(rec(row), 'variance') ?? 0) !== 0 && v[1].length < 5 ? ['There is a difference: write its reason.|Il y a un écart : écrivez son motif.'] : []),
        submit: async ({ values: v, row, key }) => {
          const r = rec(row);
          await post(`${SO}/counts/${seg(text(r, 'countId'))}/sign`, { reason: v[1] || null }, key);
          return sent('Signed.|Signé.');
        },
      },
      'Ask to count again|Demander un recomptage': {
        when: (row) => unsigned(rec(row)) && text(rec(row), 'state') === 'PENDING', fields: [], submit: async ({ row, key }) => { await reviewed(text(rec(row), 'countId'), false, key); return sent('Sent back for another count.|Renvoyé pour un autre comptage.'); },
      },
    },
  },
};
