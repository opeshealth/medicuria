/** Cash desk: bills to pay, payments, receipts, refunds, the cashier's shift, checking a document. Payments are only ever added. */
import { ApiError } from '../../../api/client';
import type { Ctx, DocData, FormWire, HomeWire, Outcome, ScreenMap, Tone, WireRow } from '../types';
import { hospitalToday, join, showDate, showDateTime, stepKey } from '../util';
import { PAY_REF, bills, payBill } from './bills';
import { METHOD, NO_PROFILE, PATIENT, REFERENCE, advancesAccount, amount, bill, choice, choiceList, codeWords, currency, docNo, endOfDay, hospitalChoices, missing, money, n, nameOf, nameless, onePatient, pick, rawOf, readable, reference, refusalCode, refuse, rowsOf, s, say, seg, send, short, tenderName, tenderOf, type Money, type Rec } from './kit';
import { CASH_BOOK, COUNT_SHEET, SHIFT_SLIP, isAdvance, numbered, receiptPath } from './print';
import { unreadIn } from '../unread';

const NOT_PRINTED = 'Printed and signed copies are made on the hospital computer, which gives each its number.|Les copies imprimées et signées se font sur l’ordinateur de l’hôpital, qui leur donne un numéro.';

// ---------------------------------------------------------------- bills waiting to be paid

const CATEGORY: Record<string, [string, string]> = {
  CONSULTATION: ['Consultation', 'Consultation|Consultation'], LAB_TEST: ['Laboratory', 'Laboratory|Laboratoire'], IMAGING: ['Imaging', 'Imaging|Imagerie'],
  MEDICATION: ['Pharmacy', 'Pharmacy|Pharmacie'], PROCEDURE: ['Procedure', 'Procedure|Acte'], WARD: ['Ward', 'Ward|Hospitalisation'],
  THEATRE: ['Theatre', 'Theatre|Bloc opératoire'], MATERNITY: ['Maternity', 'Maternity|Maternité'], OTHER: ['Other', 'Other|Autre'],
};
const categoryName = (code: unknown, ctx: Ctx) => pick(CATEGORY[s(code)]?.[1] ?? codeWords(code), ctx.lang);
const VISIT: Record<string, string> = { INPATIENT: 'Admitted|Hospitalisé', EMERGENCY: 'Emergency|Urgence', OUTPATIENT: 'Outpatient|Consultation externe' };

/** The service names the patient of a refund only on the payment or the advance it gives back: the same refunds, with that patient. */
export async function withPatients(refunds: Rec[]): Promise<Rec[]> {
  const some = (k: string) => refunds.some((r) => s(r[k]) && !s(r.patientRef)), none = Promise.resolve<Rec[]>([]);
  const [pays, held] = await Promise.all([some('paymentId') ? bill('payments').then(rowsOf, () => []) : none, some('depositId') ? advances() : none]);
  const of = new Map([...pays.map((p) => [s(p.paymentId), p] as const), ...held.map((d) => [s(d.depositId), d] as const)]);
  return refunds.map((r) => { const p = of.get(s(r.paymentId) || s(r.depositId)); return p ? { ...r, patientRef: s(r.patientRef) || p.patientRef, patientName: s(r.patientName) || p.patientName, receiptNumber: p.receiptNumber } : r; });
}
/** Money patients left in advance. A job or a hospital without it simply shows none. */
const advances = async (): Promise<Rec[]> => rowsOf(await bill('deposits', { limit: 200 }).catch(() => null));
const left = (list: Rec[], accountId: unknown) => list.filter((d) => s(d.accountId) === s(accountId) && n(d.availableMinor) > 0);
/** Bills still to pay. */
export async function unpaid(ctx: Ctx): Promise<WireRow[]> {
  const [list, m, held] = await Promise.all([bill<Rec>('worklists/unpaid', { limit: 200 }), money(ctx), advances()]), who = await nameless(rowsOf(list));
  // The hospital says these are not issued: an invoice issued earlier for the same account is paid, and must not be paid again.
  for (const r of rowsOf(list)) if (!s(r.invoiceId)) issued.delete(s(r.rowId));
  return rowsOf(list).map((r) => {
    const cats = rowsOf(r.categories);
    const due = m.show(r.patientDueMinor, r.currency);
    return {
      id: s(r.rowId) || s(r.invoiceId) || s(r.accountId),
      title: nameOf(who, r.patientRef, ctx, r.patientName),
      sub: join(due, docNo('INV', r.invoiceNumber), s(r.sourceLabel)),
      status: r.emergency === true ? { label: 'Emergency|Urgence', tone: 'bad' } : { label: 'To pay|À payer', tone: 'warn' },
      facts: [
        ['Balance to pay|Solde à payer', due],
        ...cats.map((c) => [CATEGORY[s(c.category)]?.[1] ?? codeWords(c.category), m.show(c.amountMinor, r.currency)] as [string, string]),
        ['Visit|Visite', VISIT[s(r.visitKind)] ?? ''], ['Ward and bed|Service et lit', join(s(r.wardName), s(r.bedCode))],
        ['Insurance card|Carte d’assurance', r.insuranceChecked === true ? 'Checked at reception|Vérifiée à la réception' : ''],
        ['Issued|Émise le', showDateTime(s(r.issuedAt), ctx.lang)],
        ['Advance left|Avance restante', left(held, r.accountId).length ? m.show(left(held, r.accountId).reduce((t, d) => t + n(d.availableMinor), 0), r.currency) : ''],
      ],
      tags: [...cats.map((c) => CATEGORY[s(c.category)]?.[0] ?? 'Other'), ...(r.emergency === true ? ['Emergency'] : [])],
      raw: { ...r, advances: left(held, r.accountId) },
    };
  });
}

/** Bills issued by this phone a moment ago: after a refused payment, the next try pays the same invoice instead of asking for another. */
const issued = new Map<string, string>();
async function payableInvoice(ctx: Ctx, row: WireRow, key: string): Promise<string> {
  const r = rawOf(row);
  if (s(r.invoiceId)) return s(r.invoiceId);
  const had = issued.get(row.id);
  if (had) return had;
  if (!s(r.accountId)) return refuse(ctx, 'This bill has no account yet. Billing must finish it.', 'Cette facture n’a pas encore de compte. La facturation doit la terminer.');
  const made = await send(ctx, `accounts/${seg(s(r.accountId))}/payable-invoice`, { expectedMinor: n(r.patientDueMinor) }, stepKey(key, 1));
  issued.set(row.id, s(made.invoiceId));
  return s(made.invoiceId);
}

/** What the hospital says about a payment. "Received" is only said when the service has confirmed it. */
async function paidOutcome(ctx: Ctx, p: Rec, m: Money): Promise<Outcome> {
  if (p.status === 'FAILED') return refuse(ctx, 'The operator refused this payment. Nothing was taken.', 'L’opérateur a refusé ce paiement. Rien n’a été prélevé.');
  if (p.status !== 'CONFIRMED') return { kind: 'sent', message: 'Not confirmed yet by the operator. Do not take it again: check it in Receipts and refunds.|Pas encore confirmé par l’opérateur. Ne l’encaissez pas de nouveau : vérifiez-le dans Reçus et remboursements.' };
  // The payment is recorded; a receipt that cannot be read now must not look like a failed payment.
  const r = await bill<Rec>(`payments/${seg(s(p.paymentId))}/receipt`).catch(() => null);
  if (!r) return { kind: 'sent', message: 'Payment recorded. Its receipt is in Receipts and refunds.|Paiement enregistré. Son reçu est dans Reçus et remboursements.' };
  const line = (fr: boolean) => join(`${fr ? 'Reçu' : 'Receipt'} ${docNo('RC', r.receiptNumber)}`, m.show(r.amountMinor, r.currency),
    n(r.changeMinor) > 0 && `${fr ? 'Monnaie à rendre' : 'Change to give'} ${m.show(r.changeMinor, r.currency)}`,
    n(r.balanceAfterMinor) > 0 && `${fr ? 'Reste à payer' : 'Still to pay'} ${m.show(r.balanceAfterMinor, r.currency)}`);
  return { kind: 'sent', message: `${line(false)}|${line(true)}` };
}

async function pay(ctx: Ctx, row: WireRow, key: string, method: string, typed: string, ref: string, part: boolean): Promise<Outcome> {
  const r = rawOf(row), due = n(r.patientDueMinor), m = await money(ctx);
  const [t, got] = [await tenderOf(ctx, method), await amount(ctx, typed, r.currency)];
  if (part && got >= due) return refuse(ctx, 'This is the whole balance. Use Take payment.', 'C’est tout le solde. Utilisez Encaisser.');
  if (t.kind !== 'CASH' && got > due) return refuse(ctx, 'This is more than the balance.', 'C’est plus que le solde.');
  const externalRef = reference(ctx, t, ref);
  const invoiceId = await payableInvoice(ctx, row, key);
  // The service recognises a payment by its business key: the same entry sent again is the same payment, never a second one.
  const p = await send(ctx, 'payments', { invoiceId, tenderCode: t.code, amountMinor: Math.min(got, due), businessKey: `phone-${key}`, externalRef, receivedMinor: t.kind === 'CASH' ? got : undefined }, key);
  return paidOutcome(ctx, p, m);
}
const dueTyped = async (ctx: Ctx, row: WireRow | null) => (await money(ctx)).typed(rawOf(row).patientDueMinor, rawOf(row).currency);
const TAKE: FormWire = {
  fields: [METHOD, { l: 'Amount received FCFA|Montant reçu FCFA', ty: 'number', req: true }, REFERENCE],
  note: 'Cash above the balance is given back as change. Less than the balance is kept as a part payment.|L’excédent en espèces est rendu en monnaie. Moins que le solde reste un paiement partiel.',
  initial: async (ctx, row) => ({ 1: await dueTyped(ctx, row) }),
  submit: ({ values, row, key, ctx }) => pay(ctx, row!, key, values[0], values[1], values[2] ?? '', false),
};
const PART: FormWire = {
  fields: [METHOD, { l: 'Amount received FCFA|Montant reçu FCFA', ty: 'number', req: true }, REFERENCE],
  note: 'The rest stays on the bill. To agree a date for it, use Defer payment.|Le reste demeure sur la facture. Pour convenir d’une date, utilisez Différer.',
  submit: ({ values, row, key, ctx }) => pay(ctx, row!, key, values[0], values[1], values[2] ?? '', true),
};

const invoiceDoc = async (ctx: Ctx, id: string, name?: string): Promise<DocData> => {
  const [i, m] = await Promise.all([bill<Rec>(`invoices/${seg(id)}`), money(ctx)]);
  const cur = i.currency;
  return {
    number: docNo('INV', i.invoiceNumber) || say(ctx, 'Draft', 'Brouillon'),
    facts: [['Patient|Patient', name ?? ''], ['Issued|Émise le', showDateTime(s(i.issuedAt), ctx.lang)], ['Pay by|À payer avant', showDate(s(i.dueDate), ctx.lang)]],
    lines: rowsOf(i.lines).map((l) => [s(l.description), s(l.quantity), m.show(l.unitPriceMinor, cur), m.show(l.netMinor, cur)]),
    totals: ([['Tax|Taxe', i.taxMinor], ['Total|Total', i.totalMinor], ['Insurer’s share|Part de l’assureur', i.payerAllocatedMinor], ['Credit notes|Avoirs', i.creditedMinor], ['Paid|Payé', i.paidMinor], ['Balance to pay|Solde à payer', i.patientDueMinor]] as [string, unknown][])
      .filter(([l, v]) => n(v) > 0 || l.startsWith('Total') || l.startsWith('Balance')).map(([l, v]) => [l, m.show(v, cur)]),
    text: [pick(NOT_PRINTED, ctx.lang)],
  };
};
export { invoiceDoc };

const hasInvoice = (row: WireRow) => !!s(rawOf(row).invoiceId);
/** The newest confirmed payment on a bill, for its receipt. */
async function lastPayment(ctx: Ctx, row: WireRow | null): Promise<string> {
  const id = s(rawOf(row).invoiceId) || issued.get(row?.id ?? '');
  const p = id ? rowsOf(await bill('payments', { invoiceId: id, status: 'CONFIRMED' }))[0] : null;
  return p ? s(p.paymentId) : refuse(ctx, 'Nothing has been paid on this bill yet.', 'Rien n’a encore été payé sur cette facture.');
}
async function receiptDoc(ctx: Ctx, paymentId: string, name?: string): Promise<DocData> {
  const [r, m] = await Promise.all([bill<Rec>(`payments/${seg(paymentId)}/receipt`), money(ctx)]);
  // The items paid for come from the invoice; the receipt itself stands without them.
  const inv = await bill<Rec>(`invoices/${seg(s(r.invoiceId))}`).catch(() => null);
  return {
    number: docNo('RC', r.receiptNumber),
    facts: [['Patient|Patient', name ?? ''], ['Invoice|Facture', docNo('INV', r.invoiceNumber)], ['Date|Date', showDateTime(s(r.issuedAt), ctx.lang)], ['Way of paying|Mode de paiement', tenderName(r.tenderCode, ctx.lang)]],
    lines: rowsOf(inv?.lines).map((l) => [s(l.description), s(l.quantity), m.show(l.unitPriceMinor, r.currency), m.show(l.netMinor, r.currency)]),
    totals: [['Paid|Payé', m.show(r.amountMinor, r.currency)], ...(r.receivedMinor != null ? [['Cash received|Espèces reçues', m.show(r.receivedMinor, r.currency)], ['Change|Monnaie', m.show(r.changeMinor, r.currency)]] as [string, string][] : []), ['Still to pay|Reste à payer', m.show(r.balanceAfterMinor, r.currency)]],
    text: [pick(NOT_PRINTED, ctx.lang)],
  };
}
const RECEIPT_OF_BILL = { kind: 'doc' as const, load: async (ctx: Ctx, row: WireRow | null) => receiptDoc(ctx, await lastPayment(ctx, row), row?.title), when: hasInvoice };
const INVOICE_OF_BILL = { kind: 'doc' as const, load: (ctx: Ctx, row: WireRow | null) => invoiceDoc(ctx, s(rawOf(row).invoiceId), row?.title), when: hasInvoice };
const hasAccount = (row: WireRow) => !!s(rawOf(row).accountId);

const USE_ADVANCE: FormWire & { when: (r: WireRow) => boolean } = {
  when: (r) => rowsOf(rawOf(r).advances).length > 0,
  fields: [
    { l: 'Advance|Avance', ty: 'select', req: true, options: async (ctx, row) => { const m = await money(ctx); return rowsOf(rawOf(row).advances).map((d) => ({ value: s(d.depositId), label: join(docNo('DEP', d.receiptNumber), m.show(d.availableMinor, d.currency)) })); } },
    { l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true },
  ],
  note: 'Pays this bill with money the patient already left. No cash is taken.|Paie cette facture avec l’argent déjà laissé par le patient. Aucune espèce n’est encaissée.',
  submit: async ({ values, row, key, ctx }) => {
    const r = rawOf(row), d = rowsOf(r.advances).find((x) => s(x.depositId) === values[0]) ?? refuse(ctx, 'Choose the advance.', 'Choisissez l’avance.');
    const sum = await amount(ctx, values[1], r.currency);
    if (sum > n(d.availableMinor)) return refuse(ctx, 'This is more than what is left of the advance.', 'C’est plus que ce qui reste de l’avance.');
    if (sum > n(r.patientDueMinor)) return refuse(ctx, 'This is more than the balance.', 'C’est plus que le solde.');
    await send(ctx, `deposits/${seg(values[0])}/applications`, { invoiceId: await payableInvoice(ctx, row!, key), amountMinor: sum }, key);
    return { kind: 'sent', message: 'The advance is used on this bill.|L’avance est utilisée sur cette facture.' };
  },
};
const BILL_ACTIONS = { 'Part-payment acknowledgement': RECEIPT_OF_BILL, 'Take payment': TAKE, 'Use an advance|Utiliser une avance': USE_ADVANCE };

// ---------------------------------------------------------------- the cashier's shift

const SHIFT: Record<string, { label: string; tone: Tone }> = { OPEN: { label: 'Open|Ouverte', tone: 'ok' }, SUBMITTED: { label: 'Handed over, to count|Remise, à compter', tone: 'warn' }, CLOSED: { label: 'Closed|Clôturée', tone: 'plain' } };
export const shiftRow = (x: Rec, m: Money, ctx: Ctx, title: string): WireRow => ({
  id: s(x.shiftId), title, sub: join(title !== s(x.shiftNumber) && s(x.shiftNumber), showDateTime(s(x.openedAt), ctx.lang)), status: SHIFT[s(x.status)] ?? { label: codeWords(x.status) },
  facts: [
    ['Opening float|Fond de caisse', m.show(x.openingFloatMinor, x.currency)],
    ...rowsOf(x.takenByTender).map((t) => [tenderName(t.tenderCode, ctx.lang), m.show(t.amountMinor, x.currency)] as [string, string]),
    ['Receipts|Reçus', s(x.receiptsCount)], ['Paid out|Sorties', n(x.paidOutMinor) ? m.show(x.paidOutMinor, x.currency) : ''],
    ['Cash expected|Espèces attendues', m.show(x.expectedCashMinor, x.currency)], ['Cash counted|Espèces comptées', m.show(x.countedCashMinor, x.currency)],
    ['Difference|Écart', x.varianceMinor == null ? '' : m.show(x.varianceMinor, x.currency)], ['Explanation|Explication', s(x.varianceReason)], ['Closed|Clôturée le', showDateTime(s(x.closedAt), ctx.lang)],
  ],
  raw: x,
});
async function myShifts(ctx: Ctx): Promise<WireRow[]> {
  const [list, m] = await Promise.all([bill('shifts'), money(ctx)]);
  return rowsOf(list).filter((x) => x.mine === true).slice(0, 50).map((x) => shiftRow(x, m, ctx, say(ctx, 'My shift', 'Ma caisse')));
}
async function shiftDoc(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const x = rawOf(row), m = await money(ctx);
  return { number: s(x.shiftNumber), facts: row?.facts?.filter(([l]) => !rowsOf(x.takenByTender).some((t) => tenderName(t.tenderCode, ctx.lang) === l)), head: ['Payment way|Mode', 'Amount|Montant'], lines: rowsOf(x.takenByTender).map((t) => [tenderName(t.tenderCode, ctx.lang), m.show(t.amountMinor, x.currency)]) };
}
async function dailyDoc(ctx: Ctx): Promise<DocData> {
  const [r, m] = await Promise.all([bill<Rec>('payments/totals', { days: 1 }), money(ctx)]);
  const cur = rowsOf(r.currencies);
  return {
    facts: [['Day|Jour', showDate(s(r.today) || hospitalToday(), ctx.lang)]],
    lines: cur.flatMap((c) => rowsOf(c.byTender).map((t) => [tenderName(t.tenderCode, ctx.lang), s(t.receipts), m.show(t.amountMinor, c.currency)])),
    // Payments and deposits together, as the shift counts them; money paid back stands on its own line.
    totals: cur.flatMap((c) => [['Receipts|Reçus', s((Number(c.todayReceipts) || 0) + (Number(c.todayDepositReceipts) || 0))], ['Total received|Total encaissé', m.show((Number(c.todayMinor) || 0) + (Number(c.todayDepositsMinor) || 0), c.currency)],
      ...(Number(c.todayGivenBackMinor) > 0 ? [['Given back|Remboursé', m.show(c.todayGivenBackMinor, c.currency)]] : [])] as [string, string][]),
  };
}

/** Counting closes the drawer: the count goes to the hospital, which works out the difference itself. */
const CLOSE: FormWire & { when: (r: WireRow) => boolean } = {
  fields: [{ l: 'Cash counted FCFA|Espèces comptées FCFA', ty: 'number', req: true }, { l: 'Difference explained|Explication de l’écart', ty: 'textarea', hint: 'Needed when the count is not what is expected|Nécessaire si le comptage diffère du montant attendu' }],
  when: (r) => ['OPEN', 'SUBMITTED'].includes(s(rawOf(r).status)) && rawOf(r).canClose !== false,
  submit: async ({ values, row, key, ctx }) => {
    const x = rawOf(row), m = await money(ctx), counted = await amount(ctx, values[0], x.currency, true);
    const r = await send(ctx, `shifts/${seg(s(x.shiftId))}/close`, { countedCashMinor: counted, varianceReason: values[1]?.trim(), expectedVersion: n(x.version) }, key);
    const d = n(r.varianceMinor);
    const words = (fr: boolean) => join(fr ? 'Caisse clôturée' : 'Shift closed', d === 0 ? (fr ? 'aucun écart' : 'no difference') : `${fr ? 'écart' : 'difference'} ${m.show(d, x.currency)}`);
    return { kind: 'sent', message: `${words(false)}|${words(true)}` };
  },
};

/** Where the hospital asks for a second person, the cashier hands the drawer over and that person counts and closes it. */
const HAND_OVER: FormWire & { when: (r: WireRow) => boolean } = {
  when: (r) => rawOf(r).status === 'OPEN' && rawOf(r).canClose === false && rawOf(r).canSubmit === true,
  fields: [], note: 'Another person counts the cash and closes this shift. No payment can be taken in it afterwards.|Une autre personne compte les espèces et clôture cette caisse. Plus aucun paiement ne peut y être pris ensuite.',
  submit: async ({ row, key, ctx }) => {
    await send(ctx, `shifts/${seg(row!.id)}/submit`, { expectedVersion: n(rawOf(row).version) }, key);
    return { kind: 'sent', message: 'Handed over. Another person counts and closes it.|Remise. Une autre personne la compte et la clôture.' };
  },
};

// ---------------------------------------------------------------- receipts and refunds

const PAY: Record<string, { label: string; tone: Tone }> = {
  CONFIRMED: { label: 'Paid|Payé', tone: 'ok' }, INITIATED: { label: 'Not confirmed yet|Pas encore confirmé', tone: 'warn' }, UNKNOWN_PENDING_LOOKUP: { label: 'Not confirmed yet|Pas encore confirmé', tone: 'warn' }, FAILED: { label: 'Refused by the operator|Refusé par l’opérateur', tone: 'bad' },
};
const REFUND: Record<string, { label: string; tone: Tone }> = {
  REQUESTED: { label: 'Waiting for approval|En attente d’accord', tone: 'warn' }, APPROVED: { label: 'Approved, to pay|Accordé, à payer', tone: 'info' }, REJECTED: { label: 'Refused|Refusé', tone: 'bad' }, SETTLED: { label: 'Refunded|Remboursé', tone: 'plain' },
};
/** Kept with the refunds, but no money left the hospital: the payment was recorded and never arrived. */
const neverCame = (r: Rec) => r.kind === 'NOT_RECEIVED';
const refundState = (r: Rec): { label: string; tone?: Tone } => (neverCame(r) ? { label: 'Money never received|Argent jamais reçu', tone: 'bad' } : REFUND[s(r.status)] ?? { label: codeWords(r.status) });
/** Payments taken, with what was given back. */
async function payments(ctx: Ctx): Promise<WireRow[]> {
  const [list, refunds, m, held, given] = await Promise.all([bill('payments'), bill('refunds').catch(() => null), money(ctx), advances(), bill('deposit-refunds').catch(() => null)]), who = await nameless([...rowsOf(list), ...held]);
  const back = new Map(rowsOf(refunds).filter((r) => r.status !== 'REJECTED').map((r) => [s(r.paymentId), r]));
  const returned = new Map(rowsOf(given).filter((r) => r.status !== 'REJECTED').map((r) => [s(r.depositId), r]));
  const taken = rowsOf(list).slice(0, 200).map((p): WireRow & { at: string } => {
    const r = back.get(s(p.paymentId));
    return {
      id: s(p.paymentId), title: nameOf(who, p.patientRef, ctx, p.patientName),
      sub: join(docNo('RC', p.receiptNumber), m.show(p.amountMinor, p.currency), tenderName(p.tenderCode, ctx.lang), showDateTime(s(p.createdAt), ctx.lang)),
      status: r ? refundState(r) : PAY[s(p.status)] ?? { label: codeWords(p.status) },
      facts: [['Amount|Montant', m.show(p.amountMinor, p.currency)], ['For|Pour', rowsOf(p.categories).map((c) => categoryName(c.category, ctx)).join(', ')], ['Transaction number|Numéro de transaction', s(p.externalRef)],
        ['Refund asked|Remboursement demandé', r && !neverCame(r) ? m.show(r.amountMinor, r.currency) : ''], ['Reason|Motif', s(r?.reason)]],
      raw: { ...p, refund: r ?? null }, at: s(p.createdAt),
    };
  });
  const before = held.map((d): WireRow & { at: string } => {
    const r = returned.get(s(d.depositId)), none = n(d.availableMinor) <= 0;
    return {
      id: s(d.depositId), title: nameOf(who, d.patientRef, ctx, d.patientName),
      sub: join(docNo('DEP', d.receiptNumber), m.show(d.amountMinor, d.currency), tenderName(d.tenderCode, ctx.lang), showDateTime(s(d.issuedAt), ctx.lang)),
      status: r ? refundState(r) : none ? { label: 'Advance used|Avance utilisée', tone: 'plain' } : { label: 'Advance held|Avance détenue', tone: 'info' },
      facts: [['Amount|Montant', m.show(d.amountMinor, d.currency)], ['Left|Reste', m.show(d.availableMinor, d.currency)], ['For|Pour', s(d.note)], ['Transaction number|Numéro de transaction', s(d.externalRef)], ['Refund asked|Remboursement demandé', r ? m.show(r.amountMinor, r.currency) : ''], ['Reason|Motif', s(r?.reason)]],
      raw: { ...d, refund: r ?? null }, at: s(d.issuedAt),
    };
  });
  return [...taken, ...before].sort((a, b) => b.at.localeCompare(a.at)).map(({ at: _, ...r }) => r);
}
/** What the hospital's own account check answers now: may this patient leave? Nothing is said from the phone's own sums. */
async function settled(ctx: Ctx, row: WireRow | null): Promise<{ account: string; c: Rec; m: Money }> {
  const p = rawOf(row), account = s(p.accountId) || s((await bill<Rec>(`invoices/${seg(s(p.invoiceId))}`)).accountId);
  const [c, m] = await Promise.all([bill<Rec>(`accounts/${seg(account)}/clearance`), money(ctx)]);
  if (c.cleared !== true) return refuse(ctx, `This account is not settled. Still to pay: ${m.show(c.outstandingMinor, c.currency)}.`, `Ce compte n’est pas soldé. Reste à payer : ${m.show(c.outstandingMinor, c.currency)}.`);
  return { account, c, m };
}
async function exitDoc(ctx: Ctx, row: WireRow | null): Promise<DocData> {
  const { c, m } = await settled(ctx, row);
  return { facts: [['Patient|Patient', row?.title ?? ''], ['Account|Compte', 'Settled|Soldé'], ['Billed|Facturé', m.show(c.obligationMinor, c.currency)], ['Paid|Payé', m.show(c.confirmedMinor, c.currency)], ['Insurer’s share|Part de l’assureur', n(c.insuredMinor) ? m.show(c.insuredMinor, c.currency) : ''], ['Checked on|Vérifié le', showDateTime(new Date().toISOString(), ctx.lang)]], text: [pick(NOT_PRINTED, ctx.lang)] };
}
async function refundDoc(ctx: Ctx, r: Rec, name?: string): Promise<DocData> {
  const m = await money(ctx);
  return { facts: [['Patient|Patient', name ?? ''], ['Amount|Montant', m.show(r.amountMinor, r.currency)], ['Reason|Motif', s(r.reason)], ['State|État', refundState(r).label], ['Asked|Demandé le', showDateTime(s(r.requestedAt), ctx.lang)], ['Paid out|Payé le', neverCame(r) ? '' : showDateTime(s(r.settledAt), ctx.lang)], ['Paid to|Payé à', neverCame(r) ? '' : s(r.settlementRef)], ['Note|Note', s(r.decisionNote)]], text: [pick(NOT_PRINTED, ctx.lang)] };
}
const refundOf = (row: WireRow | null) => (rawOf(row).refund ?? null) as Rec | null;
const confirmed = (row: WireRow) => rawOf(row).status === 'CONFIRMED';

/** Finds a typed receipt, invoice or deposit number; the hospital says whether it is real. */
async function check(ctx: Ctx, number: string, code: string): Promise<Outcome> {
  const v = await bill<Rec>('verify', { doc: number.trim(), sig: code.replace(/[\s-]/g, '') || undefined }).catch((e: unknown) => {
    if (e instanceof ApiError && (e.status === 404 || e.status === 400)) return { status: e.status === 404 ? 'NOT_FOUND' : 'BAD' } as Rec;
    throw e;
  });
  if (v.status === 'BAD') return refuse(ctx, 'This is not a document number or code. Copy it as printed.', 'Ce n’est pas un numéro ou un code de document. Copiez-le tel qu’imprimé.');
  if (v.status === 'NOT_FOUND') return refuse(ctx, 'No such document at this hospital. Do not accept it.', 'Aucun document de ce type dans cet hôpital. Ne l’acceptez pas.');
  if (v.status === 'MISMATCH') return refuse(ctx, 'The code does not match this document. Do not accept it.', 'Le code ne correspond pas à ce document. Ne l’acceptez pas.');
  const m = await money(ctx), what = join(s(v.patientName), v.amountMinor == null ? '' : m.show(v.amountMinor, v.currency), v.duplicate === true && say(ctx, 'copy', 'copie'));
  return { kind: 'sent', message: v.status === 'VALID' ? `Genuine document. ${what}|Document authentique. ${what}` : `This number exists. Compare the paper with: ${what}|Ce numéro existe. Comparez le papier avec : ${what}` };
}
const lookFor = (number: string, code: string, ctx: Ctx) => {
  // A QR code carries the address of the public check page with the document and its code.
  const q = /[?&]doc=([^&\s]+)/i.exec(number), sig = /[?&]sig=([^&\s]+)/i.exec(number);
  return check(ctx, q ? decodeURIComponent(q[1]) : number, sig ? decodeURIComponent(sig[1]) : code);
};

export const SCREENS: ScreenMap = {
  invoice: {
    list: { load: unpaid, empty: 'No bill is waiting to be paid.|Aucune facture n’attend de paiement.' },
    rowActions: {
      ...BILL_ACTIONS, 'Hospital invoice': INVOICE_OF_BILL, 'Open full profile': NO_PROFILE,
      'Defer payment': {
        when: hasAccount,
        // The end date is asked only when the hospital wants it (M19 coverage_ask_limit_and_end_date); the billing service sets its usual number of days otherwise.
        fields: [{ l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'Pay by|Échéance', ty: 'date', req: true, when: () => choice('coverage_ask_limit_and_end_date') !== 0 }],
        initial: async () => { await hospitalChoices(); return {}; },
        note: 'Asks for credit for the whole balance. Another person agrees to it.|Demande un crédit pour tout le solde. Une autre personne l’accorde.',
        submit: async ({ values, row, key, ctx }) => {
          const r = rawOf(row);
          await send(ctx, `accounts/${seg(s(r.accountId))}/coverages`, { kind: 'CREDIT', limitMinor: n(r.patientDueMinor), basisRef: values[0].trim().slice(0, 160), validUntil: values[1] ? endOfDay(values[1]) : undefined }, key);
          return { kind: 'sent', message: 'Asked. It waits for approval.|Demandé. En attente d’accord.' };
        },
      },
      'Ask for a discount': {
        when: hasAccount,
        // The hospital's own list of reasons (M19 discount_reasons), as at the cashier's desk; left out when it has none or it cannot be read.
        fields: [{ l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true }, { l: 'Reason|Motif', ty: 'textarea', req: true },
          { l: 'Kind of reason|Type de motif', ty: 'select', req: true, when: () => choiceList('discount_reasons').length > 0, options: async (ctx) => { await hospitalChoices(); return choiceList('discount_reasons').map((x) => ({ value: x.code, label: ctx.lang === 'fr' ? x.fr : x.en })); } }],
        initial: async () => { await hospitalChoices(); return {}; },
        submit: async ({ values, row, key, ctx }) => {
          const r = rawOf(row);
          await send(ctx, `accounts/${seg(s(r.accountId))}/discount-requests`, { discountMinor: await amount(ctx, values[0], r.currency), basisRef: values[1].trim().slice(0, 160), reasonCode: values[2] }, key);
          return { kind: 'sent', message: 'Asked. The price changes only when it is approved.|Demandé. Le prix ne change qu’après accord.' };
        },
      },
      'Insurance settlement': {
        when: hasInvoice,
        fields: [{ l: 'Insurer|Assureur', ty: 'text', req: true }, { l: 'Reference|Référence', ty: 'text', req: true }, { l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true }],
        note: 'Moves this part of the bill from the patient to the insurer.|Passe cette part de la facture du patient à l’assureur.',
        submit: async ({ values, row, key, ctx }) => {
          const r = rawOf(row);
          const a = await send(ctx, `invoices/${seg(s(r.invoiceId))}/allocations`, { payerRef: values[0].trim().slice(0, 120), claimRef: values[1].trim(), amountMinor: await amount(ctx, values[2], r.currency) }, key);
          return { kind: 'sent', message: a.status === 'REQUESTED' ? 'Asked. It waits for approval.|Demandé. En attente d’accord.' : 'Recorded on the insurer’s part.|Enregistré sur la part de l’assureur.' };
        },
      },
    },
  },
  'w-take-payment': { list: { load: unpaid, empty: 'No bill is waiting to be paid.|Aucune facture n’attend de paiement.' }, rowActions: { ...BILL_ACTIONS, 'Payment receipt': RECEIPT_OF_BILL, 'Part payment': PART } },
  'w-cash-queue': { list: { load: unpaid, empty: 'Nobody is waiting to pay.|Personne n’attend pour payer.' }, rowActions: { 'Take payment|Encaisser': TAKE } },
  'w-my-shift': {
    list: { load: myShifts, empty: 'You have not opened a shift yet.|Vous n’avez pas encore ouvert de caisse.' },
    actions: {
      'Open shift': {
        fields: [{ l: 'Opening float FCFA|Fond de caisse FCFA', ty: 'number', req: true }, { l: 'I counted the float|J’ai compté le fond de caisse', ty: 'checkbox', req: true }],
        submit: async ({ values, key, ctx }) => {
          const cur = await currency(ctx);
          await send(ctx, 'shifts', { currency: cur, openingFloatMinor: await amount(ctx, values[0], cur, true) }, key);
          return { kind: 'sent', message: 'Shift opened.|Caisse ouverte.' };
        },
      },
      'Daily cash report': { kind: 'doc', load: (ctx) => dailyDoc(ctx) },
    },
    rowActions: {
      'Cash up and close': CLOSE, 'Hand over shift|Remettre la caisse': HAND_OVER,
      'Cashier shift report': { kind: 'doc', load: shiftDoc },
      'Print shift report': { kind: 'doc', load: shiftDoc },
      'Denomination count sheet': COUNT_SHEET, 'Cash book': CASH_BOOK, 'Bank or mobile money deposit slip': SHIFT_SLIP,
    },
  },
  'w-direct-payment': {
    noList: 'Payments taken here are in Receipts and refunds.|Les paiements pris ici sont dans Reçus et remboursements.',
    actions: {
      'Take a direct payment': {
        fields: [{ ...PATIENT, l: 'Patient or name|Patient ou nom' }, { l: 'Service|Service', ty: 'select', req: true, o: ['Consultation|Consultation', 'Laboratory|Laboratoire', 'Pharmacy|Pharmacie'] }, { l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true },
          // Kept as an advance: without the account for advances the service refuses it, so no way of paying is offered and the reason stands in its place.
          { ...METHOD, options: async (ctx, row) => { await advancesAccount(ctx); return METHOD.options!(ctx, row); } }, REFERENCE],
        note: 'Kept as an advance on the patient’s account. The patient must be registered.|Gardé comme avance sur le compte du patient. Le patient doit être enregistré.',
        submit: async ({ values, key, ctx }) => {
          const [t, cur, m] = [await tenderOf(ctx, values[3]), await currency(ctx), await money(ctx)];
          const sum = await amount(ctx, values[2], cur), externalRef = reference(ctx, t, values[4] ?? '');
          const who = await onePatient(ctx, values[0]);
          // The entry's key alone makes a second sending the same payment; older hospitals refuse a business key here.
          const r = await send(ctx, 'payments/manual', { patientRef: who.id, currency: cur, amountMinor: sum, tenderCode: t.code, description: values[1], externalRef, receivedMinor: t.kind === 'CASH' ? sum : undefined }, key);
          const no = docNo('DEP', (r.deposit as Rec | null)?.receiptNumber);
          return { kind: 'sent', message: `${join('Recorded', no, m.show(sum, cur), who.label)}|${join('Enregistré', no, m.show(sum, cur), who.label)}` };
        },
      },
    },
  },
  'w-receipts-refunds': {
    list: { load: payments, empty: 'No payment yet.|Aucun paiement pour l’instant.' },
    actions: {
      'Reprint a receipt': numbered('Reprint a receipt|Réimprimer un reçu', async (_row, v, ctx) => receiptPath((await payments(ctx)).find((r) => r.id === v[0]) ?? refuse(ctx, 'This receipt is no longer in the list. Open the page again.', 'Ce reçu n’est plus dans la liste. Rouvrez la page.')), {
        fields: [{ l: 'Receipt|Reçu', ty: 'select', req: true, options: async (ctx) => (await payments(ctx)).filter((r) => confirmed(r) || isAdvance(r)).map((r) => ({ value: r.id, label: join(r.sub?.split(' · ')[0], r.title, r.sub?.split(' · ')[1]) })) }],
      }),
    },
    rowActions: {
      'Payment receipt': { kind: 'doc', when: confirmed, load: (ctx, row) => receiptDoc(ctx, row!.id, row!.title) },
      'Print receipt': numbered('Print receipt|Imprimer le reçu', receiptPath, { when: (r) => confirmed(r) || isAdvance(r) }),
      'Credit note and refund': { kind: 'doc', when: (r) => !!refundOf(r) && !neverCame(refundOf(r)!), load: (ctx, row) => refundDoc(ctx, refundOf(row)!, row!.title) },
      'Cash payment authorization': { kind: 'doc', when: (r) => ['APPROVED', 'SETTLED'].includes(s(refundOf(r)?.status)) && !neverCame(refundOf(r)!), load: (ctx, row) => refundDoc(ctx, refundOf(row)!, row!.title) },
      'Exit pass': { kind: 'doc', when: confirmed, load: exitDoc },
      'Print exit pass|Imprimer le quitus': numbered('Exit pass|Quitus / Bon de sortie', async (row, _v, ctx) => `exit-passes/${seg((await settled(ctx, row)).account)}`, { when: confirmed }),
      'Ask for a refund': {
        // One request at a time on an advance; once it is paid out, the rest can be asked for.
        when: (r) => (isAdvance(r) ? n(rawOf(r).availableMinor) > 0 && !['REQUESTED', 'APPROVED'].includes(s(refundOf(r)?.status)) : confirmed(r) && !refundOf(r)),
        fields: [{ l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true }, { l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'Lower the bill by the same amount (service cancelled or wrong price)|Baisser la facture du même montant (service annulé ou prix erroné)', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }],
        submit: async ({ values, row, key, ctx }) => {
          const p = rawOf(row), sum = await amount(ctx, values[0], p.currency), advance = isAdvance(row), lower = values[2] === 'Yes' && !advance;
          if (sum > n(advance ? p.availableMinor : p.amountMinor)) return refuse(ctx, 'This is more than what was paid.', 'C’est plus que ce qui a été payé.');
          const path = advance ? `deposits/${seg(row!.id)}/refunds` : `payments/${seg(s(p.paymentId))}/refunds`;
          // The bill is named only when it must fall too. A hospital whose system does not know that yet refuses it, and nothing was asked.
          await send(ctx, path, { amountMinor: sum, reason: values[1].trim().slice(0, 240), correctBill: lower || undefined }, key).catch((e: unknown) => {
            if (lower && refusalCode(e) === 'unknown_field') return refuse(ctx, 'This hospital’s system cannot lower the bill with a refund yet. To ask for the money only, answer No.', 'Le système de cet hôpital ne peut pas encore baisser la facture avec un remboursement. Pour demander seulement l’argent, répondez Non.');
            throw e;
          });
          return { kind: 'sent', message: 'Asked. Another person decides.|Demandé. Une autre personne décide.' };
        },
      },
      'Cancel receipt': missing('A receipt is never cancelled or changed. Ask for a refund and lower the bill instead.|Un reçu n’est jamais annulé ni modifié. Demandez plutôt un remboursement avec baisse de la facture.'),
      'Raise a credit note': {
        when: (r) => !!s(rawOf(r).invoiceId),
        submit: async ({ values, row, key, ctx }) => {
          const p = rawOf(row);
          const r = await send(ctx, `invoices/${seg(s(p.invoiceId))}/credit-note`, { amountMinor: await amount(ctx, values[0], p.currency), reason: values[1].trim().slice(0, 240) }, key);
          return { kind: 'sent', message: r.status === 'REQUESTED' ? 'Asked. Another person decides.|Demandé. Une autre personne décide.' : 'Credit note recorded.|Avoir enregistré.' };
        },
      },
    },
  },
  'w-refunds': {
    list: {
      empty: 'No refund is waiting.|Aucun remboursement en attente.',
      load: async (ctx) => {
        const [list, m, given, owed] = await Promise.all([bill('refunds'), money(ctx), bill('deposit-refunds').catch(() => null), bills(ctx, 'APPROVED').catch(() => [])]);
        const all = await withPatients([...rowsOf(list).slice(0, 200), ...rowsOf(given)]), who = await nameless(all);
        const mine = all.filter((r) => !s(r.depositId)).map((r): WireRow => {
          return {
            id: s(r.refundId), title: s(r.patientRef) || s(r.patientName) ? nameOf(who, r.patientRef, ctx, r.patientName) : `${say(ctx, 'Refund', 'Remboursement')} ${short(r.refundId)}`, sub: join(m.show(r.amountMinor, r.currency), docNo('RC', r.receiptNumber), s(r.reason)),
            status: refundState(r),
            facts: [['Asked|Demandé le', showDateTime(s(r.requestedAt), ctx.lang)], ['Paid out|Payé le', neverCame(r) ? '' : showDateTime(s(r.settledAt), ctx.lang)], ['Paid to|Payé à', neverCame(r) ? '' : s(r.settlementRef)], ['Note|Note', s(r.decisionNote)]], raw: r,
          };
        });
        const advance = all.filter((r) => s(r.depositId)).map((r): WireRow => ({
          id: s(r.refundId), title: nameOf(who, r.patientRef, ctx, r.patientName), sub: join(m.show(r.amountMinor, r.currency), docNo('DEP', r.depositReceiptNumber), s(r.reason)), status: refundState(r),
          facts: [['Asked|Demandé le', showDateTime(s(r.requestedAt), ctx.lang)], ['Paid out|Payé le', showDateTime(s(r.settledAt), ctx.lang)], ['Paid to|Payé à', s(r.settlementRef)], ['Note|Note', s(r.decisionNote)]], raw: r,
        }));
        // Supplier bills finance has approved are money to pay out as well, and only a cashier may pay them.
        return [...mine, ...advance, ...owed.filter((b) => rawOf(b).canPay === true).map((b) => ({ ...b, title: `${say(ctx, 'Supplier bill', 'Facture fournisseur')} · ${b.title}` }))];
      },
    },
    rowActions: {
      'Payment receipt': { kind: 'doc', when: (r) => !!s(rawOf(r).paymentId), load: (ctx, row) => receiptDoc(ctx, s(rawOf(row).paymentId), row!.title) },
      'Cash payment authorization': { kind: 'doc', when: (r) => !!s(rawOf(r).refundId) && ['APPROVED', 'SETTLED'].includes(s(rawOf(r).status)) && !neverCame(rawOf(r)), load: (ctx, row) => refundDoc(ctx, rawOf(row), row!.title) },
      'Pay the refund': {
        when: (r) => !!s(rawOf(r).refundId) && rawOf(r).status === 'APPROVED',
        submit: async ({ values, row, key, ctx }) => {
          await send(ctx, `${s(rawOf(row).depositId) ? 'deposit-refunds' : 'refunds'}/${seg(s(rawOf(row).refundId))}/settle`, { settlementRef: values[0].trim().slice(0, 160) }, key);
          return { kind: 'sent', message: 'Refund paid and recorded.|Remboursement payé et enregistré.' };
        },
      },
      'Record payment|Enregistrer paiement': { when: (r) => !!s(rawOf(r).expenseId) && rawOf(r).canPay === true, fields: [{ ...METHOD, l: 'Way of paying|Mode de paiement' }, PAY_REF], submit: ({ values, row, key, ctx }) => payBill(ctx, row!.id, values[0], values[1], rawOf(row).version, key) },
    },
  },
  'w-check-a-document': {
    noList: 'Type the number printed on the paper to check it.|Saisissez le numéro imprimé sur le papier pour le vérifier.',
    actions: {
      Check: {
        fields: [{ l: 'Number on the document|Numéro du document', ty: 'text', req: true, hint: 'For example RC-1024 or INV-310|Par exemple RC-1024 ou INV-310' }, { l: 'Verification code|Code de vérification', ty: 'text' }],
        note: 'Without the code, only the number is checked.|Sans le code, seul le numéro est vérifié.',
        submit: ({ values, ctx }) => lookFor(values[0], values[1] ?? '', ctx),
      },
      'Use camera or QR picture': { fields: [{ l: 'QR code|Code QR', ty: 'scan', req: true }], submit: ({ values, ctx }) => lookFor(values[0], '', ctx) },
    },
  },
};

export const HOME: HomeWire = async (ctx) => {
  const got = await readable<unknown>([bill('worklists/unpaid', { limit: 1 }), bill('shifts', { status: 'OPEN' }), bill('refunds', { status: 'APPROVED' }), bill('deposit-refunds', { status: 'APPROVED' }), bill('expenses', { status: 'APPROVED', limit: 100 })]); const [wait, shifts, refunds, given, owed] = got;
  const open = shifts ? rowsOf(shifts).filter((x) => x.mine === true) : null;
  return [...[
    { label: 'Open your shift before taking money|Ouvrez votre caisse avant d’encaisser', count: open && !open.length ? 1 : 0, screen: 'w-my-shift', tone: 'warn' as Tone },
    { label: 'Emergencies waiting to pay|Urgences en attente de paiement', count: n((wait as Rec | null)?.emergencyTotal), screen: 'w-cash-queue', tone: 'bad' as Tone },
    { label: 'Bills to pay|Factures à payer', count: n((wait as Rec | null)?.total), screen: 'invoice', tone: 'info' as Tone },
    { label: 'Refunds to pay out|Remboursements à payer', count: rowsOf(refunds).length + rowsOf(given).length, screen: 'w-refunds', tone: 'info' as Tone },
    { label: 'Supplier bills to pay|Factures fournisseurs à payer', count: rowsOf(owed).filter((e) => e.canPay === true).length, screen: 'w-refunds', tone: 'info' as Tone },
  ].filter((x) => x.count > 0), ...unreadIn(got)];
};
