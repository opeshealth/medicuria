/** Stock office registers: transfers, returns, loans, batches, bins, cold chain, disposal, recalls, checks and month end (M22 office). */
import { REF } from '../../../stores/ops';
import type { Bi } from '../../spec';
import type { Ctx, DocWire, FormWire, Lang, ScreenMap, WireRow } from '../types';
import { hospitalToday, isoDate, isoMonth, join, num, showAs, showDate, showDateTime } from '../util';
import {
  ONE_PERSON, PO, S, SO, amount, batchLabel, batchOf, batchOptions, batchValue, batches, binOptions, codeOptions, get, itemNames, itemOptions, missing, money, onePersonMay, paperOf, personNote, post, quantityAt, reasonAt, rec, refAt, refFrom, ruleNumber, say, seg, sent, state, step, storeRules,
  supplierStatement, text, tick, unitNames, unitOptions, whole, witnessOptions, type Rec, type Words,
} from './common';
import { OVERVIEW } from './buying';
import { STOCK, countRow, countSheet, issueNote, moveWord, sheetOfAll } from './stock';

const is = (k: string, ...codes: string[]) => (row: WireRow) => codes.includes(text(rec(row), k));
const lotBin = (r: Rec, lang: Lang) => join(text(r, 'lot') && `${say('Batch|Lot', lang)} ${text(r, 'lot')}`, text(r, 'bin') && `${say('Bin|Case', lang)} ${text(r, 'bin')}`);
const list = (path: string, limit = 200) => get(`${SO}/${path}`, { limit });
const storeOptions = async () => (await get(`${SO}/stores`)).filter((s) => s.retired !== true && !!text(s, 'name')).map((s) => ({ value: text(s, 'storeId'), label: text(s, 'name') }));
/** Only stock that is free can leave its bin. */
const freeBatches = async (ctx: Ctx) => (await batches()).filter((r) => (amount(r, 'available') ?? 0) > 0).map((r) => ({ value: batchValue(r), label: batchLabel(r, ctx.lang) }));
const batchField = { l: 'Article and batch|Article et lot' as Bi, ty: 'select' as const, req: true, options: batchOptions };

/** Moves stock from one bin to another; twoStep keeps it on the way until somebody receives it. */
const move = async (from: { itemId: string; lot: string; bin: string }, toBin: string, quantity: number, twoStep: boolean, key: string) =>
  post(`${S}/items/${seg(from.itemId)}/transfers`, { lot: from.lot, fromBin: from.bin, toBin, quantity, referenceCode: refFrom('TR', key), twoStep }, key);

const TRANSFER: Words = { IN_TRANSIT: { label: 'On the way|En route', tone: 'warn' }, RECEIVED: { label: 'Received|Reçu', tone: 'ok' }, COMPLETED: { label: 'Moved|Déplacé', tone: 'ok' } };
const CONDITION: Record<string, Bi> = {
  SERVICEABLE: 'Good, sealed|Bon état, scellé', DAMAGED: 'Damaged|Abîmé', EXPIRED: 'Expired|Périmé', RECALLED: 'Recalled|Rappelé', OPENED_OR_USED: 'Opened or used|Ouvert ou utilisé', QUARANTINE_REVIEW: 'To be checked|À vérifier',
};
const codeFor = (words: Record<string, Bi>, english: string) => Object.keys(words).find((k) => words[k].split('|')[0] === english) ?? '';
const LOAN: Words = {
  PENDING_APPROVAL: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, OPEN: { label: 'Not returned yet|Pas encore rendu', tone: 'info' }, RETURNED: { label: 'Returned|Rendu', tone: 'ok' }, CANCELLED: { label: 'Cancelled|Annulé', tone: 'plain' },
};
const LOAN_KIND: Record<string, Bi> = { LEND: 'Lent out|Prêté', BORROW: 'Borrowed|Emprunté', CONSIGNMENT: 'Held for a supplier|En dépôt d’un fournisseur' };
const DISPOSAL: Words = { REQUESTED: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, APPROVED: { label: 'To destroy|À détruire', tone: 'info' }, REJECTED: { label: 'Refused|Refusé', tone: 'plain' }, COMPLETED: { label: 'Destroyed|Détruit', tone: 'ok' } };
const METHOD: Record<string, Bi> = { RETURN_TO_SUPPLIER: 'Return to the supplier|Retour au fournisseur', INCINERATION: 'Burning|Incinération', ENCAPSULATION: 'Sealing in concrete|Encapsulation', OTHER: 'Other way|Autre moyen' };
const COMPLAINT: Words = { OPEN: { label: 'Open|Ouverte', tone: 'warn' }, REPORTED: { label: 'Sent on|Transmise', tone: 'info' }, CLOSED: { label: 'Closed|Close', tone: 'ok' } };
const INSPECTION: Record<string, Bi> = { HOUSEKEEPING: 'Cleanliness|Propreté', PEST_CONTROL: 'Pests|Nuisibles', TEMPERATURE_MAPPING: 'Temperature|Température', GENERAL: 'General|Générale' };
const ADJUSTMENT: Words = { PENDING: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, APPROVED: { label: 'Approved|Approuvé', tone: 'ok' }, REJECTED: { label: 'Refused|Refusé', tone: 'plain' } };
const DONATION: Words = { RECEIVED: { label: 'To decide|À décider', tone: 'warn' }, APPROVED: { label: 'Accepted|Accepté', tone: 'ok' }, REFUSED: { label: 'Refused|Refusé', tone: 'plain' } };
const CREDIT: Words = {
  EXPECTED: { label: 'Credit expected|Avoir attendu', tone: 'warn' }, RECEIVED: { label: 'Credit received|Avoir reçu', tone: 'ok' }, REPLACED: { label: 'Goods replaced|Marchandise remplacée', tone: 'ok' }, WAIVED: { label: 'No credit asked|Sans avoir', tone: 'plain' },
};
const RETURN_WHY: Record<string, Bi> = { DAMAGED: 'Damaged|Abîmé', WRONG_ITEM: 'Wrong article|Mauvais article', EXCESS: 'Too many|En trop', QUALITY: 'Poor quality|Mauvaise qualité', OTHER: 'Other reason|Autre motif' };

/** What happens to returned goods: another person than the one who returned them decides. */
const settle = (outcome: string, message: Bi, note: Bi): FormWire => ({
  fields: [{ l: 'Reason|Motif', ty: 'textarea', req: true }], note, check: reasonAt(0),
  submit: async ({ values: v, row, key }) => { await post(`${S}/returns/${seg(text(rec(row), 'movementId'))}/disposition`, { outcome, referenceCode: refFrom('RT', key), narrative: v[0] }, key); return sent(message); },
});
const mayRestock = is('conditionCode', 'SERVICEABLE', 'QUARANTINE_REVIEW');
const inspected = (row: WireRow) => !!text(rec(row), 'conditionCode');

const temperature: FormWire = {
  fields: [{ l: 'Temperature °C|Température °C', ty: 'number', req: true }, { l: 'Fridge or room|Réfrigérateur ou salle', ty: 'select', req: true, options: unitOptions }, { l: 'This is a freezer|C’est un congélateur', ty: 'checkbox' }],
  initial: async (_ctx, row) => (row ? { 1: text(rec(row), 'unitCode'), 2: rec(row).freezer === true ? 'yes' : '' } : {}),
  check: (v) => (num(v[0]) === null ? ['Write the temperature as a number.|Écrivez la température en chiffres.'] : []),
  submit: async ({ values: v, key }) => {
    const r = await post(`${SO}/temperature`, { unitCode: v[1], temperatureCelsius: num(v[0]), freezer: v[2] === 'yes' }, key);
    return sent(r.result === 'ALARM' ? 'Recorded. This temperature is outside the limits. Tell the person in charge of the store: each batch must be blocked.|Noté. Température hors limites. Prévenez le responsable du magasin : chaque lot doit être bloqué.' : 'Recorded. The temperature is within the limits.|Noté. La température est dans les limites.');
  },
};
const excursion: FormWire = {
  fields: [{ l: 'Temperature °C|Température °C', ty: 'number', req: true }, { l: 'What happened|Événement', ty: 'textarea', req: true }, batchField],
  note: 'The batch is blocked until the pharmacist decides.|Le lot est bloqué jusqu’à la décision du pharmacien.', check: (v) => (num(v[0]) === null ? ['Write the temperature as a number.|Écrivez la température en chiffres.'] : reasonAt(1)(v)),
  submit: async ({ values: v, key }) => { await post(`${SO}/excursions`, { lot: batchOf(v[2]).lot, reason: `${v[0]} °C. ${v[1]}`.slice(0, 500) }, key); return sent('Reported. The batch is blocked.|Signalé. Le lot est bloqué.'); },
};
const donation: FormWire = {
  fields: [
    { l: 'Donor|Donateur', ty: 'text', req: true }, { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'Expiry|Péremption', ty: 'date', req: true }, { l: 'Article|Article', ty: 'select', req: true, options: itemOptions }, { l: 'Batch|Lot', ty: 'text', req: true },
    { l: 'Put in bin|Ranger dans la case', ty: 'select', req: true, options: binOptions }, { l: 'Condition set by the donor, or why a short date is accepted|Condition du donateur, ou pourquoi une date courte est acceptée', ty: 'textarea' },
  ],
  check: (v) => [...quantityAt(1)(v), ...refAt(4)(v), ...((isoDate(v[2]) ?? '9') <= hospitalToday() ? ['This batch has expired: it cannot be accepted.|Ce lot est périmé : il ne peut pas être accepté.' as Bi] : [])],
  submit: async ({ values: v, key, ctx }) => {
    const itemTitle = (await itemNames(ctx.lang))(v[3]);
    await post(`${SO}/donations`, { donor: v[0], itemId: v[3], itemTitle, quantity: whole(v[1]), restriction: v[6] || null, expiryDate: isoDate(v[2]), lot: v[4], bin: v[5] }, key);
    return sent('Recorded. It is checked and accepted before it goes into stock.|Enregistré. Il est contrôlé et accepté avant l’entrée en stock.');
  },
};
const complaint: FormWire = {
  fields: [batchField, { l: 'What is wrong|Le problème', ty: 'textarea', req: true }], check: reasonAt(1),
  submit: async ({ values: v, key, ctx }) => {
    const b = batchOf(v[0]);
    await post(`${SO}/complaints`, { itemId: b.itemId, itemTitle: (await itemNames(ctx.lang))(b.itemId), lot: b.lot, description: v[1] }, key);
    return sent('The complaint is recorded.|La réclamation est enregistrée.');
  },
};
const block: FormWire = {
  fields: [{ l: 'Note|Note', ty: 'textarea', req: true }, batchField], note: 'Every bin of this batch is blocked and the departments that received it are listed.|Toutes les cases de ce lot sont bloquées et les services qui l’ont reçu sont listés.', check: reasonAt(0),
  submit: async ({ values: v, key }) => {
    const r = await post(`${SO}/recalls`, { lot: batchOf(v[1]).lot, reason: v[0] }, key), n = text(r, 'heldQuantity') || '0';
    return sent(`The batch is blocked: ${n} held.|Le lot est bloqué : ${n} retenus.`);
  },
};
const inspection: FormWire = {
  fields: [{ l: 'Temperature, pests and storage in order|Conditions conformes', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }, { l: 'Note|Note', ty: 'textarea', req: true },
    { l: 'Store|Magasin', ty: 'select', req: true, options: async () => (await get(`${SO}/stores`)).filter((s) => s.retired !== true && !!text(s, 'name')).map((s) => ({ value: text(s, 'name'), label: text(s, 'name') })) },
    { l: 'What you inspected|Objet de l’inspection', ty: 'select', req: true, o: Object.values(INSPECTION) }],
  submit: async ({ values: v, key }) => {
    await post(`${SO}/inspections`, { storeCode: v[2], kind: codeFor(INSPECTION, v[3]), result: v[0] === 'Yes' ? 'PASS' : 'ACTION_NEEDED', note: v[1] }, key);
    return sent('The inspection is recorded.|L’inspection est enregistrée.');
  },
};
const trace = async (lot: string, ctx: Ctx): Promise<WireRow[]> => {
  if (!REF.test(lot.trim())) return [];
  const r = await get<{ movements: Rec[]; positions: Rec[] }>(`${S}/lots/${seg(lot.trim())}/trace`, { limit: 100 });
  if (!r.movements.length && !r.positions.length) return [];
  const name = await itemNames(ctx.lang);
  return [
    ...r.positions.map((p): WireRow => ({ id: `p-${text(p, 'itemId')}-${text(p, 'bin')}`, title: name(text(p, 'itemId')), sub: `${say('Bin|Case', ctx.lang)} ${text(p, 'bin')}`, raw: p, status: { label: 'Now here|Ici maintenant', tone: 'info' },
      facts: [['On the shelf|En rayon', amount(p, 'onHand')], ['Blocked|Bloqué', amount(p, 'held')], ['Expiry|Péremption', showDate(text(p, 'expiryDate'), ctx.lang)]] })),
    ...r.movements.map((m): WireRow => ({ id: text(m, 'movementId'), title: name(text(m, 'itemId')), sub: join(showDateTime(text(m, 'occurredAt'), ctx.lang), moveWord(m, ctx.lang)), raw: m,
      facts: [['Quantity|Quantité', amount(m, 'quantity')], ['Bin|Case', text(m, 'bin')], ['Reference|Référence', text(m, 'referenceCode')]] })),
  ];
};
/** Waiting decisions of the stock office, in one list. */
const WAITING: Record<string, Bi> = {
  REQUEST: 'Request|Demande', REQUISITION: 'Purchase request|Demande d’achat', ORDER: 'Purchase order|Bon de commande', INSPECTION: 'Inspection of a delivery|Contrôle d’une livraison', ADJUSTMENT: 'Adjustment|Ajustement', COUNT: 'Count|Inventaire', DISPOSAL: 'Disposal|Destruction',
};
const monthWords = (iso: string, lang: Lang) => showAs(`${iso.slice(0, 7)}-01`, { month: 'long', year: 'numeric' }, lang);
const monthField = { l: 'Month|Mois' as Bi, ty: 'month' as const, req: true };
const badMonth: Bi = 'Write the month like 12/2026.|Écrivez le mois comme 12/2026.';
const binLabels: DocWire = { kind: 'doc', load: async (ctx) => ({ lines: (await batches()).map((b) => [text(b, 'bin'), text(b, 'title'), text(b, 'lot'), showDate(text(b, 'expiryDate'), ctx.lang)]) }) };

const batchList = async (ctx: Ctx): Promise<WireRow[]> => (await batches()).map((r) => {
  const expired = r.expiryState === 'EXPIRED', soon = r.expiryState === 'EXPIRING';
  return {
    id: `${text(r, 'itemId')}|${text(r, 'lot')}|${text(r, 'bin')}`, title: text(r, 'title'), sub: join(lotBin(r, ctx.lang), showDate(text(r, 'expiryDate'), ctx.lang)), raw: r,
    status: r.lotState === 'RECALLED' ? { label: 'Recalled|Rappelé', tone: 'bad' } : r.lotState === 'QUARANTINE' ? { label: 'Blocked|Bloqué', tone: 'bad' } : expired ? { label: 'Expired|Périmé', tone: 'bad' } : soon ? { label: 'Expires soon|Périme bientôt', tone: 'warn' }
      : r.useFirst === true ? { label: 'Use first|À utiliser d’abord', tone: 'info' } : { label: 'Good|Bon', tone: 'ok' },
    facts: [['Free to issue|Disponible', amount(r, 'available')], ['On the shelf|En rayon', amount(r, 'onHand')], ['Blocked|Bloqué', amount(r, 'held')], ['Days left|Jours restants', amount(r, 'daysToExpiry')], ['Value|Valeur', money(r.valueMinor, r.currency, ctx.lang)]],
  };
});

export const STORES: ScreenMap = {
  'w-ward-par-levels': {
    list: {
      load: async (ctx) => {
        const [rows, unit] = await Promise.all([list('par-levels'), unitNames(ctx.lang)]);
        return rows.filter((r) => r.active !== false).map((r) => ({
          id: text(r, 'parId'), title: text(r, 'title'), sub: unit(text(r, 'unitCode')), raw: r, status: (amount(r, 'toTopUp') ?? 0) > 0 ? { label: 'To top up|À compléter', tone: 'warn' } : { label: 'Full|Complet', tone: 'ok' },
          facts: [['Should hold|Doit contenir', amount(r, 'parQuantity')], ['In the cupboard|Dans l’armoire', amount(r, 'cupboardQuantity')], ['To bring|À apporter', amount(r, 'toTopUp')], ['Free in the store|Disponible au magasin', amount(r, 'centralAvailable')], ['Day|Jour', text(r, 'topupDay')]],
        }));
      }, empty: 'No department has a stock level yet.|Aucun service n’a encore de niveau de stock.',
    },
    rowActions: {
      'Top up': {
        when: (row) => (amount(rec(row), 'toTopUp') ?? 0) > 0, fields: [{ l: 'Needed by|Pour le', ty: 'date', req: true }, tick('Ask for every article this department is short of|Demander tous les articles qui manquent à ce service')],
        note: 'One request is made for the whole cupboard, with the quantities missing.|Une seule demande est faite pour toute l’armoire, avec les quantités manquantes.',
        check: (v) => ((isoDate(v[0]) ?? '') < hospitalToday() ? ['This date is in the past.|Cette date est passée.'] : []),
        submit: async ({ values: v, row, key }) => {
          await post(`${SO}/par-levels/request-below-par`, { unitCode: text(rec(row), 'unitCode'), neededBy: isoDate(v[0]), priority: 'ROUTINE', reason: 'Top up / Réassort', submit: true }, key);
          return sent('The request is sent to the store.|La demande est envoyée au magasin.');
        },
      },
      'Record what is in the cupboard|Noter le contenu de l’armoire': {
        fields: [{ l: 'Quantity|Quantité', ty: 'number', req: true }], check: quantityAt(0, 0),
        submit: async ({ values: v, row, key }) => { await post(`${SO}/par-levels/${seg(text(rec(row), 'parId'))}/cupboard`, { quantity: whole(v[0], 0) }, key); return sent('Recorded.|Noté.'); },
      },
    },
  },
  'w-transfers': {
    list: {
      load: async (ctx) => (await list('transfers')).map((r) => ({
        id: text(r, 'transferId'), title: text(r, 'title'), sub: join(text(r, 'recordNo') || text(r, 'referenceCode'), `${text(r, 'fromBin')} → ${text(r, 'toBin')}`), raw: r, status: state(TRANSFER, text(r, 'state')),
        facts: [['Quantity|Quantité', amount(r, 'quantity')], ['Batch|Lot', text(r, 'lot')], ['Sent|Envoyé', showDateTime(text(r, 'dispatchedAt') || text(r, 'transferredAt'), ctx.lang)], ['Received|Reçu', showDateTime(text(r, 'receivedAt'), ctx.lang)]],
      })), empty: 'No stock has been moved between bins yet.|Aucun stock n’a encore été transféré.',
    },
    actions: {
      'New transfer': {
        fields: [{ ...batchField, options: freeBatches }, { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'To|Vers', ty: 'select', req: true, options: binOptions }],
        check: (v) => [...quantityAt(1)(v), ...(batchOf(v[0]).bin === v[2] ? ['The stock is already in this bin.|Le stock est déjà dans cette case.' as Bi] : [])], note: 'The stock leaves its bin now and waits to be received.|Le stock quitte sa case maintenant et attend sa réception.',
        submit: async ({ values: v, key }) => { await move(batchOf(v[0]), v[2], whole(v[1])!, true, key); return sent('Sent. The other side must receive it.|Envoyé. L’autre côté doit le réceptionner.'); },
      },
    },
    rowActions: {
      'Issue note': {
        kind: 'doc', load: async (ctx, row) => {
          const r = rec(row);
          return { number: text(r, 'recordNo') || text(r, 'referenceCode'), facts: [['From|De', text(r, 'fromBin')], ['To|Vers', text(r, 'toBin')], ['Sent|Envoyé', showDateTime(text(r, 'dispatchedAt') || text(r, 'transferredAt'), ctx.lang)]], lines: [[text(r, 'title'), text(r, 'lot'), '', text(r, 'quantity')]] };
        },
      },
      'Approve and send': missing('A transfer leaves as soon as it is recorded: there is nothing to approve afterwards.|Un transfert part dès qu’il est enregistré : il n’y a rien à approuver ensuite.'),
      Receive: {
        when: is('state', 'IN_TRANSIT'), fields: [tick('The whole quantity has arrived|Toute la quantité est arrivée'), { l: 'Note|Note', ty: 'textarea' }],
        note: 'If something is missing, do not receive it: tell the person who sent it.|S’il manque quelque chose, ne réceptionnez pas : prévenez l’expéditeur.',
        submit: async ({ values: v, row, key }) => { await post(`${SO}/transfers/${seg(text(rec(row), 'transferId'))}/receive`, { note: v[1] || null }, key); return sent('Received. The stock is in its new bin.|Reçu. Le stock est dans sa nouvelle case.'); },
      },
    },
  },
  'w-returns': {
    list: {
      load: async (ctx) => {
        const [rows, name, unit] = await Promise.all([get(`${S}/reports/returns-review`, { limit: 200 }), itemNames(ctx.lang), unitNames(ctx.lang)]);
        return rows.map((r) => ({
          id: text(r, 'movementId'), title: name(text(r, 'itemId')), sub: join(unit(text(r, 'unitRef')), lotBin(r, ctx.lang)), raw: r, status: text(r, 'conditionCode') ? { label: CONDITION[text(r, 'conditionCode')] ?? 'Other|Autre', tone: mayRestock({ id: '', title: '', raw: r }) ? 'info' : 'bad' } : { label: 'To check|À vérifier', tone: 'warn' },
          facts: [['Quantity|Quantité', amount(r, 'quantity')], ['Blocked|Bloqué', amount(r, 'heldQuantity')], ['Returned|Retourné', showDateTime(text(r, 'returnedAt'), ctx.lang)], ['Reference|Référence', text(r, 'referenceCode')]],
        }));
      }, empty: 'No return is waiting for a decision.|Aucun retour n’attend de décision.',
    },
    rowActions: {
      'Accept into stock': { ...settle('RESTOCK', 'Back in stock.|Remis en stock.', 'The whole quantity goes back.|Toute la quantité revient.'), noteRead: personNote('M22', 'Another person than the one who returned it decides|Une autre personne que celle du retour décide', 'stock_check_needs_second_person'), when: mayRestock },
      'Record the condition|Noter l’état': {
        when: (row) => !inspected(row), fields: [{ l: 'Condition|État', ty: 'select', req: true, o: Object.values(CONDITION) }, { l: 'Returned by department|Service qui retourne', ty: 'select', req: true, options: unitOptions }, { l: 'Note|Note', ty: 'textarea' }],
        initial: async (_ctx, row) => ({ 1: text(rec(row), 'unitRef') }),
        submit: async ({ values: v, row, key }) => { await post(`${S}/movements/${seg(text(rec(row), 'movementId'))}/custody`, { unitRef: v[1], conditionCode: codeFor(CONDITION, v[0]), note: v[2] || null }, key); return sent('The condition is recorded.|L’état est noté.'); },
      },
      'Destroy the return|Détruire le retour': { ...settle('DISPOSE', 'Taken out of stock.|Retiré du stock.', 'The whole quantity leaves the stock.|Toute la quantité quitte le stock.'), when: inspected },
      'Send back to the supplier|Renvoyer au fournisseur': { ...settle('RETURN_TO_SUPPLIER', 'Marked as sent back to the supplier.|Noté comme renvoyé au fournisseur.', 'The whole quantity leaves the stock.|Toute la quantité quitte le stock.'), when: inspected },
    },
  },
  'w-loans-and-consignment': {
    list: {
      load: async (ctx) => (await list('loans')).map((r) => ({
        id: text(r, 'loanId'), title: text(r, 'itemTitle'), sub: join(say(LOAN_KIND[text(r, 'kind')] ?? 'Loan|Prêt', ctx.lang), text(r, 'counterparty')), raw: r,
        status: r.status === 'OPEN' && text(r, 'dueDate') && text(r, 'dueDate') < hospitalToday() ? { label: 'Late|En retard', tone: 'bad' } : state(LOAN, text(r, 'status')),
        facts: [['Quantity|Quantité', join(text(r, 'quantity'), text(r, 'unit'))], ['Due|À rendre le', showDate(text(r, 'dueDate'), ctx.lang)], ['Batch|Lot', text(r, 'lot')], ['Bin|Case', text(r, 'bin')]],
      })), empty: 'No loan or consignment is recorded.|Aucun prêt ni dépôt n’est enregistré.',
    },
    rowActions: {
      'Record return': { ...step((r) => `${SO}/loans/${seg(text(r, 'loanId'))}/return`, () => ({}), 'The return is recorded.|Le retour est noté.', { fields: [tick('The whole quantity is returned|Toute la quantité est rendue')] }), when: is('status', 'OPEN') },
      'Approve and move stock|Approuver et sortir': { ...step((r) => `${SO}/loans/${seg(text(r, 'loanId'))}/approve`, () => ({}), 'Approved. The stock has moved.|Approuvé. Le stock a bougé.'), when: is('status', 'PENDING_APPROVAL') },
      'Cancel this loan|Annuler ce prêt': { ...step((r) => `${SO}/loans/${seg(text(r, 'loanId'))}/cancel`, () => ({}), 'Cancelled.|Annulé.'), when: is('status', 'PENDING_APPROVAL') },
    },
  },
  'w-batches-and-expiry': {
    list: { load: batchList, empty: 'No batch is in stock.|Aucun lot n’est en stock.' },
    rowActions: {
      'Use first': {
        when: (row) => rec(row).useFirst !== true && rec(row).expiryState !== 'EXPIRED' && !['RECALLED', 'QUARANTINE'].includes(text(rec(row), 'lotState')), fields: [], note: 'This batch is then offered first when picking.|Ce lot est alors proposé en premier à la préparation.',
        submit: async ({ row, key }) => { const r = rec(row); await post(`${SO}/lots/use-first`, { itemId: text(r, 'itemId'), lot: text(r, 'lot') }, key); return sent('This batch is used first from now on.|Ce lot est utilisé en premier désormais.'); },
      },
    },
  },
  'w-stores-and-bins': {
    list: {
      load: async (ctx) => (await list('stores-bins')).map((r) => ({
        id: text(r, 'bin'), title: `${say('Bin|Case', ctx.lang)} ${text(r, 'bin')}`, sub: text(r, 'store'), raw: r, status: r.retired === true ? { label: 'Out of use|Hors service', tone: 'plain' } : (amount(r, 'onHand') ?? 0) > 0 ? { label: 'In use|Utilisée', tone: 'ok' } : { label: 'Empty|Vide', tone: 'plain' },
        facts: [['Articles|Articles', amount(r, 'items')], ['Batches|Lots', amount(r, 'batches')], ['On the shelf|En rayon', amount(r, 'onHand')], ['Free to issue|Disponible', amount(r, 'available')], ['Blocked|Bloqué', amount(r, 'held')]],
      })), empty: 'No bin is registered yet.|Aucune case n’est encore enregistrée.',
    },
    actions: {
      'New store|Nouveau magasin': {
        fields: [{ l: 'Name|Nom', ty: 'text', req: true, hint: 'For example Main store.|Par exemple Magasin central.' }],
        check: (v) => ((v[0] ?? '').trim().length < 2 ? ['Write the name of the store.|Écrivez le nom du magasin.'] : []),
        submit: async ({ values: v, key }) => { await post(`${SO}/forms`, { kind: 'STORE', page: 'stores-and-bins', fields: { n: v[0] } }, key); return sent('The store is added. Now add its bins.|Le magasin est ajouté. Ajoutez maintenant ses cases.'); },
      },
      'New bin|Nouvelle case': {
        fields: [{ l: 'Store|Magasin', ty: 'select', req: true, options: storeOptions }, { l: 'Bin number|Numéro de case', ty: 'text', req: true, hint: 'Without spaces, for example A-01.|Sans espace, par exemple A-01.' }],
        // A bin number belongs to one store: adding it again would move it to the other store.
        check: refAt(1),
        submit: async ({ values: v, key, ctx }) => {
          const no = v[1].trim();
          if ((await binOptions()).some((b) => b.value.toUpperCase() === no.toUpperCase())) throw new Error(say('This bin already exists.|Cette case existe déjà.', ctx.lang));
          await post(`${SO}/forms`, { kind: 'BIN', page: 'stores-and-bins', subjectRef: v[0], fields: { b: no } }, key);
          return sent('The bin is added.|La case est ajoutée.');
        },
      },
      'Allow requester|Autoriser demande': {
        title: 'Who may ask the store|Qui peut demander au magasin',
        fields: [{ l: 'Staff member|Membre du personnel', ty: 'select', req: true, options: witnessOptions }, { l: 'For department|Pour le service', ty: 'select', req: true, options: unitOptions }, { l: 'May|Peut', ty: 'select', req: true, o: ['Ask|Demander', 'Ask and approve|Demander et approuver'] }],
        note: 'Nobody can add themselves.|Personne ne peut s’ajouter soi-même.',
        submit: async ({ values: v, key }) => { await post(`${S}/request-units/${seg(v[1])}/members`, { actorId: v[0], role: v[2] === 'Ask' ? 'REQUESTER' : 'HEAD' }, key); return sent('This person can now ask the store.|Cette personne peut maintenant demander au magasin.'); },
      },
    },
    rowActions: {
      'Move stock': {
        when: (row) => (amount(rec(row), 'available') ?? 0) > 0,
        fields: [{ l: 'New bin|Nouvelle case', ty: 'select', req: true, options: binOptions }, { l: 'Quantity|Quantité', ty: 'number', req: true },
          { ...batchField, options: async (ctx, row) => (await batchOptions(ctx)).filter((o) => batchOf(o.value).bin === text(rec(row), 'bin')) }],
        check: (v) => [...quantityAt(1)(v), ...(batchOf(v[2] ?? '').bin === v[0] ? ['The stock is already in this bin.|Le stock est déjà dans cette case.' as Bi] : [])],
        submit: async ({ values: v, key }) => { await move(batchOf(v[2]), v[0], whole(v[1])!, false, key); return sent('Moved.|Déplacé.'); },
      },
    },
  },
  'w-cold-chain': {
    list: {
      load: async (ctx) => {
        const [rows, unit] = await Promise.all([list('temperature', 100), unitNames(ctx.lang)]);
        return rows.map((r) => ({ id: text(r, 'readingId'), title: unit(text(r, 'unitCode')), sub: join(`${text(r, 'temperatureCelsius')} °C`, showDateTime(text(r, 'recordedAt'), ctx.lang)), raw: r, status: r.result === 'ALARM' ? { label: 'Outside the limits|Hors limites', tone: 'bad' } : { label: 'Within the limits|Dans les limites', tone: 'ok' },
          facts: [['Kind|Type', say(r.freezer === true ? 'Freezer|Congélateur' : 'Fridge or room|Réfrigérateur ou salle', ctx.lang)]] }));
      }, empty: 'No temperature has been recorded yet.|Aucune température n’a encore été notée.',
    },
    actions: { 'Record temperature|Noter la température': temperature, 'Report an excursion|Signaler un écart': excursion }, rowActions: { 'Record temperature': temperature, 'Report an excursion': excursion },
  },
  'w-kits': {
    list: {
      load: async (ctx) => (await list('kits', 100)).filter((k) => k.active !== false).map((k) => {
        const n = amount(k, 'availableKits') ?? 0;
        return { id: text(k, 'kitId'), title: text(k, ctx.lang === 'fr' ? 'nameFr' : 'nameEn') || text(k, 'nameEn'), sub: say(`${n} can be made|${n} réalisables`, ctx.lang), raw: k, status: n > 0 ? { label: 'Stock is there|Stock présent', tone: 'ok' as const } : { label: 'Something is missing|Il manque un article', tone: 'bad' as const },
          facts: ((k.lines ?? []) as Rec[]).map((l): [Bi, string] => [`${text(l, 'title')}|${text(l, 'title')}`, `${text(l, 'quantityPerKit')} (${text(l, 'available')} ${say('in stock|en stock', ctx.lang)})`]) };
      }), empty: 'No kit is defined yet.|Aucun kit n’est encore défini.',
    },
    rowActions: { 'Assemble a kit': missing('The hospital’s system keeps the content of kits but does not record their preparation yet.|Le système de l’hôpital garde le contenu des kits mais n’enregistre pas encore leur préparation.') },
  },
  'w-supplier-returns': {
    list: {
      load: async (ctx) => (await get(`${PO}/supplier-returns-credit`, { limit: 200 })).map((r) => ({
        id: text(r, 'returnId'), title: text(r, 'supplierTitle'), sub: join(text(r, 'returnRef'), text(r, 'purchaseRef')), raw: { ...r, supplierId: r.supplierRef, title: r.supplierTitle }, status: state(CREDIT, text(r, 'creditState') || 'EXPECTED'),
        facts: [['Quantity|Quantité', amount(r, 'quantity')], ['Reason|Motif', say(RETURN_WHY[text(r, 'reasonCode')] ?? 'Other reason|Autre motif', ctx.lang)], ['Sent back|Renvoyé le', showDate(text(r, 'returnedAt'), ctx.lang)], ['Credit note|Avoir', text(r, 'creditNoteRef')]],
      })), empty: 'Nothing has been sent back to a supplier.|Rien n’a été renvoyé à un fournisseur.',
    },
    rowActions: {
      'Open supplier profile': OVERVIEW, 'Supplier statement': { kind: 'doc', load: (ctx, row) => supplierStatement(text(rec(row), 'supplierRef'), text(rec(row), 'supplierTitle'), ctx.lang) },
      'Record supplier credit': {
        when: (row) => ['', 'EXPECTED'].includes(text(rec(row), 'creditState')),
        fields: [{ l: 'Result|Résultat', ty: 'select', req: true, o: ['Credit note received|Avoir reçu', 'Goods replaced|Marchandise remplacée', 'No credit asked|Sans avoir'] }, { l: 'Credit note number|Numéro d’avoir', ty: 'text', req: true, when: (v) => v[0] !== 'No credit asked' }],
        check: refAt(1),
        submit: async ({ values: v, row, key }) => {
          const creditState = v[0] === 'Goods replaced' ? 'REPLACED' : v[0] === 'No credit asked' ? 'WAIVED' : 'RECEIVED';
          await post(`${PO}/supplier-returns/${seg(text(rec(row), 'returnId'))}/credit`, { creditNoteRef: v[1] || null, creditState }, key);
          return sent('Recorded.|Noté.');
        },
      },
    },
  },
  'w-donations': {
    list: {
      load: async (ctx) => (await list('donations')).map((r) => ({
        id: text(r, 'donationId'), title: text(r, 'itemTitle'), sub: join(text(r, 'recordNo'), text(r, 'donor')), raw: r, status: state(DONATION, text(r, 'status')),
        facts: [['Quantity|Quantité', join(text(r, 'quantity'), text(r, 'unit'))], ['Expiry|Péremption', showDate(text(r, 'expiryDate'), ctx.lang)], ['Batch|Lot', text(r, 'lot')], ['Condition of the donor|Condition du donateur', text(r, 'restriction')], ['Value|Valeur', money(r.valueMinor, r.currency, ctx.lang)], ['Received|Reçu le', showDate(text(r, 'receivedAt'), ctx.lang)]],
      })), empty: 'No donation is recorded.|Aucun don n’est enregistré.',
    },
    actions: { 'Record donation|Saisir le don': donation },
    rowActions: {
      'Goods received note': {
        kind: 'doc', load: async (ctx, row) => {
          const r = rec(row);
          return { number: text(r, 'recordNo') || undefined, facts: [['Donor|Donateur', text(r, 'donor')], ['Received on|Reçu le', showDate(text(r, 'receivedAt'), ctx.lang)]], lines: [[text(r, 'itemTitle'), '', join(text(r, 'quantity'), text(r, 'unit')), join(text(r, 'lot'), showDate(text(r, 'expiryDate'), ctx.lang))]] };
        },
      },
      'Record donation': donation,
      'Accept or refuse|Accepter ou refuser': {
        when: is('status', 'RECEIVED'), fields: [{ l: 'Decision|Décision', ty: 'select', req: true, o: ['Accept|Accepter', 'Refuse|Refuser'] }], noteRead: personNote('M22', 'Another person than the one who received it decides|Une autre personne que celle qui l’a reçu décide', 'stock_exit_needs_second_person'),
        submit: async ({ values: v, row, key }) => { const accept = v[0] === 'Accept'; await post(`${SO}/donations/${seg(text(rec(row), 'donationId'))}/decision`, { accept }, key); return sent(accept ? 'Accepted into stock.|Accepté en stock.' : 'Refused.|Refusé.'); },
      },
    },
  },
  'w-adjustments': {
    list: {
      load: async (ctx) => {
        const [rows, name, reasons] = await Promise.all([get(`${S}/adjustments`, { limit: 200 }), itemNames(ctx.lang), codeOptions('M22', 'adjustment_reasons')(ctx).catch(() => [])]);
        return rows.map((r) => ({
          id: text(r, 'adjustmentId'), title: name(text(r, 'itemId')), sub: join(lotBin(r, ctx.lang), `${r.direction === 'DECREASE' ? '−' : '+'}${text(r, 'quantity')}`), raw: r, status: state(ADJUSTMENT, text(r, 'state')),
          facts: [['Reason|Motif', reasons.find((x) => x.value === text(r, 'reasonCode'))?.label ?? say('Count difference|Écart d’inventaire', ctx.lang)], ['Explanation|Explication', text(r, 'narrative')], ['Asked|Demandé', showDateTime(text(r, 'requestedAt'), ctx.lang)]],
        }));
      }, empty: 'No adjustment is recorded.|Aucun ajustement n’est enregistré.',
    },
    rowActions: {
      'Stock count sheet': countSheet,
      'Approve adjustment': { ...step((r) => `${S}/adjustments/${seg(text(r, 'adjustmentId'))}/decision`, () => ({ accept: true }), 'Approved. The stock is corrected.|Approuvé. Le stock est corrigé.', { note: 'The person who asked may approve only where the hospital allows it.|Le demandeur ne peut approuver que si l’hôpital le permet.' }), when: is('state', 'PENDING') },
      'Refuse adjustment|Refuser l’ajustement': { ...step((r) => `${S}/adjustments/${seg(text(r, 'adjustmentId'))}/decision`, () => ({ accept: false }), 'Refused. The stock does not change.|Refusé. Le stock ne change pas.'), when: is('state', 'PENDING') },
    },
  },
  'w-recall-and-quarantine': {
    list: {
      load: async (ctx) => (await list('recalls', 100)).map((r) => {
        const lines = (r.lines ?? []) as Rec[], where = (r.destinations ?? []) as Rec[];
        return {
          id: text(r, 'recallId'), title: `${say('Batch|Lot', ctx.lang)} ${text(r, 'lot')}`, sub: join(say(r.kind === 'QUARANTINE' ? 'Quarantine|Quarantaine' : r.kind === 'EXCURSION' ? 'Temperature|Température' : 'Recall|Rappel', ctx.lang), text(lines[0], 'title')), raw: r,
          status: r.status === 'CLOSED' ? { label: 'Closed|Clos', tone: 'ok' as const } : { label: 'Blocked|Bloqué', tone: 'bad' as const },
          facts: [['Reason|Motif', text(r, 'reason')], ['Blocked in stock|Bloqué en stock', amount(r, 'heldQuantity')], ['Started|Débuté', showDateTime(text(r, 'createdAt'), ctx.lang)],
            ...where.map((d): [Bi, string] => ['Sent to|Envoyé à', join(text(d, ctx.lang === 'fr' ? 'unitFr' : 'unitEn') || text(d, 'unitRef'), text(d, 'quantity'), say(text(d, 'answeredAt') ? 'answered|répondu' : 'no answer yet|pas de réponse', ctx.lang))])],
        };
      }), empty: 'No batch is recalled or blocked.|Aucun lot n’est rappelé ni bloqué.',
    },
    actions: { 'Trace and block|Tracer et bloquer': block },
    rowActions: {
      'Trace and block': block,
      'Close recall': { ...step((r) => `${SO}/recalls/${seg(text(r, 'recallId'))}/close`, () => ({}), 'Closed.|Clos.', { fields: [tick('Every department has answered and the batch is dealt with|Tous les services ont répondu et le lot est traité')], noteRead: personNote('M22', 'Another person than the one who started it|Une autre personne que celle qui l’a lancé', 'stock_hold_needs_second_person', 'stock_excursion_needs_second_person') }), when: (row) => text(rec(row), 'status') !== 'CLOSED' },
    },
  },
  'w-disposal': {
    list: {
      load: async (ctx) => (await list('disposals')).map((r) => ({
        id: text(r, 'disposalId'), title: text(r, 'title'), sub: join(text(r, 'recordNo'), lotBin(r, ctx.lang)), raw: r, status: state(DISPOSAL, text(r, 'status')),
        facts: [['Quantity|Quantité', amount(r, 'quantity')], ['Reason|Motif', text(r, 'reason')], ['Method|Méthode', say(METHOD[text(r, 'method')] ?? 'Other way|Autre moyen', ctx.lang)], ['Value|Valeur', money(r.valueMinor, r.currency, ctx.lang)], ['Asked|Demandé', showDateTime(text(r, 'createdAt'), ctx.lang)]],
      })), empty: 'Nothing is waiting to be destroyed.|Rien n’est à détruire.',
    },
    rowActions: {
      'Record destruction': {
        when: is('status', 'APPROVED'), fields: [{ l: 'Witness|Témoin', ty: 'select', req: true, options: witnessOptions, hint: 'The person who saw it destroyed.|La personne qui a vu la destruction.' }, { l: 'Method|Méthode', ty: 'textarea', req: true }],
        submit: async ({ values: v, row, key }) => {
          const r = rec(row);
          await post(`${SO}/forms`, { kind: 'DESTRUCTION', page: 'disposal', subjectRef: text(r, 'lot'), subjectId: text(r, 'disposalId'), witnessId: v[0], fields: { method: v[1] } }, key);
          return sent('The destruction is recorded and the stock is reduced.|La destruction est notée et le stock est diminué.');
        },
      },
      'Approve disposal|Approuver la destruction': { ...step((r) => `${SO}/disposals/${seg(text(r, 'disposalId'))}/decision`, () => ({ accept: true }), 'Approved.|Approuvé.'), when: is('status', 'REQUESTED') },
      'Refuse disposal|Refuser la destruction': { ...step((r) => `${SO}/disposals/${seg(text(r, 'disposalId'))}/decision`, () => ({ accept: false }), 'Refused.|Refusé.'), when: is('status', 'REQUESTED') },
    },
  },
  'w-quality-complaints': {
    list: {
      load: async (ctx) => (await list('complaints')).map((r) => ({
        id: text(r, 'complaintId'), title: text(r, 'itemTitle'), sub: join(text(r, 'recordNo'), text(r, 'supplierName')), raw: r, status: state(COMPLAINT, text(r, 'status')),
        facts: [['What is wrong|Le problème', text(r, 'description')], ['Batch|Lot', text(r, 'lot')], ['Sent to|Transmise à', text(r, 'reportedTo')], ['Outcome|Résultat', text(r, 'outcome')], ['Recorded|Enregistrée', showDate(text(r, 'createdAt'), ctx.lang)]],
      })), empty: 'No complaint is recorded.|Aucune réclamation n’est enregistrée.',
    },
    actions: { 'New complaint|Nouvelle réclamation': complaint },
    rowActions: {
      'Send to supplier': {
        when: is('status', 'OPEN'), fields: [{ l: 'Sent to|Transmise à', ty: 'text', req: true, hint: 'Supplier and person told.|Fournisseur et personne prévenue.' }], note: 'This records that you told them. No message leaves the phone.|Ceci note que vous les avez prévenus. Aucun message ne part du téléphone.',
        initial: async (_ctx, row) => ({ 0: text(rec(row), 'supplierName') }), check: (v) => (v[0].length > 160 ? ['This is too long.|C’est trop long.'] : []),
        submit: async ({ values: v, row, key }) => { await post(`${SO}/complaints/${seg(text(rec(row), 'complaintId'))}/report`, { reportedTo: v[0] }, key); return sent('Recorded as sent.|Notée comme transmise.'); },
      },
      'Close complaint|Clore la réclamation': {
        when: is('status', 'REPORTED'), fields: [{ l: 'Outcome|Résultat', ty: 'textarea', req: true }],
        submit: async ({ values: v, row, key }) => { await post(`${SO}/complaints/${seg(text(rec(row), 'complaintId'))}/close`, { outcome: v[0] }, key); return sent('Closed.|Close.'); },
      },
    },
  },
  'w-store-inspections': {
    list: {
      load: async (ctx) => (await list('inspections')).map((r) => ({
        id: text(r, 'inspectionId'), title: text(r, 'storeCode'), sub: join(say(INSPECTION[text(r, 'kind')] ?? 'General|Générale', ctx.lang), showDate(text(r, 'inspectedAt'), ctx.lang)), raw: r, status: r.result === 'PASS' ? { label: 'In order|Conforme', tone: 'ok' } : { label: 'Something to do|À corriger', tone: 'bad' }, facts: [['Note|Note', text(r, 'note')]],
      })), empty: 'No inspection is recorded.|Aucune inspection n’est enregistrée.',
    },
    actions: { 'Record inspection|Noter l’inspection': inspection }, rowActions: { 'Record inspection': inspection },
  },
  'w-count-reconciliation': {
    list: { load: async (ctx) => (await list('counts', 200)).filter((c) => (amount(c, 'variance') ?? 0) !== 0).map((c) => countRow(c, ctx.lang)), empty: 'Every count matches the records.|Tous les comptages concordent.' },
    rowActions: {
      'Stock count sheet': countSheet,
      'Explain difference': {
        fields: [{ l: 'Kind of reason|Type de motif', ty: 'select', req: true, options: codeOptions('M22', 'adjustment_reasons') }, { l: 'Reason|Motif', ty: 'textarea', req: true }], check: reasonAt(1),
        submit: async ({ values: v, row, key }) => { await post(`${SO}/variance-reasons`, { kind: 'COUNT', subjectRef: text(rec(row), 'countId'), month: null, reasonCode: v[0], narrative: v[1] }, key); return sent('The reason is recorded.|Le motif est noté.'); },
      },
    },
  },
  'w-issued-vs-received': {
    list: {
      load: async (ctx) => {
        const [rows, unit] = await Promise.all([get(`${S}/short-deliveries`, { limit: 200 }), unitNames(ctx.lang)]);
        return rows.map((r) => ({
          id: text(r, 'enquiryId'), title: text(r, 'title'), sub: join(unit(text(r, 'unitCode')), text(r, 'issueRef')), raw: r, status: r.state === 'CLOSED' ? { label: 'Settled|Réglé', tone: 'ok' } : { label: 'Missing|Manquant', tone: 'bad' },
          facts: [['Issued|Servi', amount(r, 'quantityIssued')], ['Missing|Manque', amount(r, 'quantityMissing')], ['Said by the department|Dit par le service', text(r, 'reason')], ['Reported|Signalé', showDateTime(text(r, 'reportedAt'), ctx.lang)], ['Finding|Conclusion', text(r, 'finding')]],
        }));
      }, empty: 'Departments received everything that was issued.|Les services ont reçu tout ce qui a été servi.',
    },
    rowActions: {
      'Issue note': issueNote,
      'Goods received note': missing('This is a delivery inside the hospital: its paper is the issue note.|C’est une livraison interne : son papier est le bon de sortie.'),
      'Resolve difference': {
        when: (row) => text(rec(row), 'state') !== 'CLOSED', check: reasonAt(0),
        submit: async ({ values: v, row, key }) => { await post(`${S}/short-deliveries/${seg(text(rec(row), 'enquiryId'))}/close`, { finding: v[0] }, key); return sent('Settled.|Réglé.'); },
      },
    },
  },
  'w-controlled-register': {
    list: {
      load: async () => (await list('controlled')).map((r) => ({
        id: text(r, 'itemId'), title: text(r, 'title'), sub: text(r, 'sku'), raw: r, status: { label: 'Controlled|Contrôlé', tone: 'warn' }, facts: [['On the shelf|En rayon', amount(r, 'onhand') ?? amount(r, 'onHand')], ['Free to issue|Disponible', amount(r, 'available')]],
      })), empty: 'No controlled article is in this store.|Aucun article contrôlé dans ce magasin.',
    },
    rowActions: {
      'Witnessed check': {
        fields: [{ l: 'Quantity|Quantité', ty: 'number', req: true, hint: 'What you both counted.|Ce que vous avez compté à deux.' }, { l: 'Witness|Témoin', ty: 'select', req: true, options: witnessOptions }], check: quantityAt(0, 0),
        submit: async ({ values: v, row, key }) => {
          const r = rec(row);
          await post(`${SO}/forms`, { kind: 'BALANCE_CHECK', page: 'controlled-register', subjectRef: text(r, 'sku'), subjectId: text(r, 'itemId'), witnessId: v[1], fields: { q: String(whole(v[0], 0)) } }, key);
          return sent('The check is recorded with its witness.|Le contrôle est noté avec son témoin.');
        },
      },
    },
  },
  'w-batch-trace': {
    list: { load: async () => [], search: { label: 'Batch number|Numéro de lot', min: 3, load: (ctx, q) => trace(q, ctx) }, empty: 'Type the whole batch number.|Saisissez le numéro de lot en entier.' },
    actions: {
      'Trace a batch': {
        check: refAt(0), submit: async ({ values: v, ctx }) => {
          const rows = await trace(v[0], ctx);
          return sent(rows.length ? rows.map((r) => join(r.title, r.sub, String(r.facts?.[0]?.[1] ?? ''))).join('; ').replace(/\|/g, '/') : 'This batch is not known here.|Ce lot n’est pas connu ici.');
        },
      },
    },
  },
  'w-stk-control': {
    list: {
      load: async (ctx) => (await get<{ items: Rec[] }>(`${SO}/approvals`)).items.map((r) => ({
        id: `${text(r, 'kind')}-${text(r, 'id')}`, title: text(r, 'what'), sub: join(say(WAITING[text(r, 'kind')] ?? 'Decision|Décision', ctx.lang), text(r, 'reference')), raw: r, status: r.urgent === true ? { label: 'Urgent|Urgent', tone: 'bad' } : { label: 'Waiting for a signature|En attente de signature', tone: 'warn' },
        facts: [['Since|Depuis', showDateTime(text(r, 'since'), ctx.lang)], ['Lines|Lignes', amount(r, 'lines')]],
      })), empty: 'Nothing is waiting for your decision.|Rien n’attend votre décision.',
    },
    actions: {
      'Plan a count': {
        fields: [
          { l: 'Store|Magasin', ty: 'select', req: true, options: storeOptions },
          { l: 'Kind|Type', ty: 'select', req: true, o: ['Full|Complet', 'Cycle|Tournant'] }, { l: 'Date|Date', ty: 'date', req: true }, { l: 'Counted by|Compté par', ty: 'text', req: true }, { l: 'Checked by|Vérifié par', ty: 'text', req: true },
        ],
        check: (v) => [...((isoDate(v[2]) ?? '') < hospitalToday() ? ['This date is in the past.|Cette date est passée.' as Bi] : []), ...(v[3].toLowerCase() === v[4].toLowerCase() ? ['Another person must check.|Une autre personne doit vérifier.' as Bi] : [])],
        submit: async ({ values: v, key }) => { await post(`${SO}/forms`, { kind: 'COUNT_PLAN', page: 'stock-counts', fields: { kind: v[1].toUpperCase(), store: v[0], date: isoDate(v[2]), by: v[3], check: v[4] } }, key); return sent('The count is planned.|L’inventaire est planifié.'); },
      },
      'New adjustment': {
        fields: [batchField, { l: 'More or less|Plus ou moins', ty: 'select', req: true, o: ['Less|Moins', 'More|Plus'] }, { l: 'By how many|De combien', ty: 'number', req: true }, { l: 'Reason|Motif', ty: 'select', req: true, options: codeOptions('M22', 'adjustment_reasons', ['COUNT_VARIANCE']) }, { l: 'Explanation|Explication', ty: 'textarea', req: true }],
        check: (v) => [...quantityAt(2)(v), ...reasonAt(4)(v)],
        submit: async ({ values: v, key }) => {
          const b = batchOf(v[0]);
          await post(`${S}/items/${seg(b.itemId)}/adjustments`, { lot: b.lot, bin: b.bin, direction: v[1] === 'More' ? 'INCREASE' : 'DECREASE', quantity: whole(v[2]), reasonCode: v[3], narrative: v[4] }, key);
          // Who may approve is the hospital's choice (adjustment_needs_second_person); when it cannot be read, no person is named.
          const people = ruleNumber(await storeRules(), 'adjustment_needs_second_person');
          return sent(people === 1 ? 'Sent. A second person approves it before the stock changes.|Envoyé. Une seconde personne l’approuve avant tout changement.'
            : 'Sent. The stock changes once it is approved, on the page “Adjustments”.|Envoyé. Le stock change après l’approbation, à la page « Ajustements ».');
        },
      },
      'Report damaged or expired stock': {
        fields: [batchField, { l: 'Quantity|Quantité', ty: 'number', req: true }, { l: 'What happened|Les faits', ty: 'textarea', req: true }, { l: 'What should be done with it|Que faut-il en faire', ty: 'select', req: true, o: Object.values(METHOD) }],
        check: (v) => [...quantityAt(1)(v), ...reasonAt(2)(v)],
        submit: async ({ values: v, key }) => {
          const b = batchOf(v[0]);
          await post(`${SO}/disposals`, { itemId: b.itemId, lot: b.lot, bin: b.bin, quantity: whole(v[1]), reason: v[2], method: codeFor(METHOD, v[3]) }, key);
          return sent('Reported. It is decided under “Disposal”.|Signalé. La décision se prend sous « Destruction ».');
        },
      },
      'Print count sheet': sheetOfAll, 'Print bin labels': binLabels,
    },
  },
  'w-stk-ledger': {
    list: {
      load: async (ctx) => (await list('ledger')).map((r) => {
        const q = amount(r, 'signed') ?? 0;
        return { id: text(r, 'movementId'), title: text(r, 'title'), sub: join(moveWord(r, ctx.lang), showDateTime(text(r, 'occurredAt'), ctx.lang)), raw: r, status: { label: `${q > 0 ? '+' : ''}${q}|${q > 0 ? '+' : ''}${q}`, tone: q < 0 ? 'warn' as const : q > 0 ? 'ok' as const : 'plain' as const },
          facts: [['Batch|Lot', text(r, 'lot')], ['Bin|Case', text(r, 'bin')], ['Quantity|Quantité', amount(r, 'quantity')], ['Balance after|Solde après', amount(r, 'balance')], ['Reference|Référence', text(r, 'referenceCode')]] };
      }), empty: 'No stock has moved yet.|Aucun mouvement de stock.',
    },
    actions: {
      'Close the month': {
        fields: [monthField, tick('Counts signed|Inventaires signés'), tick('Adjustments decided|Ajustements décidés')], check: (v) => (isoMonth(v[0]) ? [] : [badMonth]), note: 'It is refused while a count or an adjustment of the month is waiting.|C’est refusé tant qu’un inventaire ou un ajustement du mois attend.',
        submit: async ({ values: v, key }) => { await post(`${SO}/periods/close`, { month: `${isoMonth(v[0])}-01` }, key); return sent(await onePersonMay('M22', 'stock_month_needs_second_person') === true ? 'The month is closed. It can now be signed.|Le mois est clos. Il peut maintenant être signé.' : 'The month is closed. Another person signs it.|Le mois est clos. Une autre personne le signe.'); },
      },
      'Sign a closed month|Signer un mois clos': {
        fields: [{ l: 'Month|Mois', ty: 'select', req: true, options: async (ctx) => (await get(`${SO}/periods`)).filter((p) => p.state === 'CLOSED').map((p) => ({ value: text(p, 'month'), label: monthWords(text(p, 'month'), ctx.lang) })) }], noteRead: async () => (await onePersonMay('M22', 'stock_month_needs_second_person') === true ? ONE_PERSON : 'Another person than the one who closed it.|Une autre personne que celle qui l’a clos.'),
        submit: async ({ values: v, key }) => { await post(`${SO}/periods/sign`, { month: v[0] }, key); return sent('The month is signed.|Le mois est signé.'); },
      },
      'Print stock card': paperOf('w-items', 'Print stock card', 'Article|Article', () => STOCK['w-items']),
      'Print stock ledger': { kind: 'doc', load: async (ctx) => ({ lines: (await list('ledger')).map((r) => [showDate(text(r, 'occurredAt'), ctx.lang), text(r, 'title'), moveWord(r, ctx.lang), text(r, 'signed') || text(r, 'quantity')]) }) },
    },
  },
};
