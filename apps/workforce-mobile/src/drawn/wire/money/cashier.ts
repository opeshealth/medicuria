/** Cash desk: bills to pay, payments, receipts, refunds, the cashier's shift, checking a document. Payments are only ever added. */
import { ApiError } from '../../../api/client';
import type { Ctx, DocData, FormWire, HomeWire, Outcome, ScreenMap, Tone, WireRow } from '../types';
import { hospitalToday, join, showDate, showDateTime, stepKey } from '../util';
import { METHOD, PATIENT, REFERENCE, amount, bill, codeWords, currency, docNo, endOfDay, missing, money, n, nameOf, nameless, onePatient, pick, rawOf, readable, reference, refuse, rowsOf, s, say, seg, send, short, tenderName, tenderOf, type Money, type Rec } from './kit';

const NOT_PRINTED = 'Printed and signed copies are made on the hospital computer, which gives each its number.|Les copies imprimées et signées se font sur l’ordinateur de l’hôpital, qui leur donne un numéro.';

// ---------------------------------------------------------------- bills waiting to be paid

const CATEGORY: Record<string, [string, string]> = {
  CONSULTATION: ['Consultation', 'Consultation|Consultation'], LAB_TEST: ['Laboratory', 'Laboratory|Laboratoire'], IMAGING: ['Imaging', 'Imaging|Imagerie'],
  MEDICATION: ['Pharmacy', 'Pharmacy|Pharmacie'], PROCEDURE: ['Procedure', 'Procedure|Acte'], WARD: ['Ward', 'Ward|Hospitalisation'],
  THEATRE: ['Theatre', 'Theatre|Bloc opératoire'], MATERNITY: ['Maternity', 'Maternity|Maternité'], OTHER: ['Other', 'Other|Autre'],
};
const categoryName = (code: unknown, ctx: Ctx) => pick(CATEGORY[s(code)]?.[1] ?? codeWords(code), ctx.lang);
const VISIT: Record<string, string> = { INPATIENT: 'Admitted|Hospitalisé', EMERGENCY: 'Emergency|Urgence', OUTPATIENT: 'Outpatient|Consultation externe' };

export async function unpaid(ctx: Ctx): Promise<WireRow[]> {
  const [list, m] = await Promise.all([bill<Rec>('worklists/unpaid', { limit: 200 }), money(ctx)]), who = await nameless(rowsOf(list));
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
      ],
      tags: [...cats.map((c) => CATEGORY[s(c.category)]?.[0] ?? 'Other'), ...(r.emergency === true ? ['Emergency'] : [])],
      raw: r,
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

const BILL_ACTIONS = { 'Part-payment acknowledgement': RECEIPT_OF_BILL, 'Take payment': TAKE };

// ---------------------------------------------------------------- the cashier's shift

const SHIFT: Record<string, { label: string; tone: Tone }> = { OPEN: { label: 'Open|Ouverte', tone: 'ok' }, SUBMITTED: { label: 'Counted, waiting to close|Comptée, à clôturer', tone: 'warn' }, CLOSED: { label: 'Closed|Clôturée', tone: 'plain' } };
export const shiftRow = (x: Rec, m: Money, ctx: Ctx, title: string): WireRow => ({
  id: s(x.shiftId), title, sub: join(s(x.shiftNumber), showDateTime(s(x.openedAt), ctx.lang)), status: SHIFT[s(x.status)] ?? { label: codeWords(x.status) },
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
    totals: cur.flatMap((c) => [['Receipts|Reçus', s(c.todayReceipts)], ['Total received|Total encaissé', m.show(c.todayMinor, c.currency)]] as [string, string][]),
  };
}

/** Counting closes the drawer: the count goes to the hospital, which works out the difference itself. */
const CLOSE: FormWire & { when: (r: WireRow) => boolean } = {
  fields: [{ l: 'Cash counted FCFA|Espèces comptées FCFA', ty: 'number', req: true }, { l: 'Difference explained|Explication de l’écart', ty: 'textarea', hint: 'Needed when the count is not what is expected|Nécessaire si le comptage diffère du montant attendu' }],
  when: (r) => ['OPEN', 'SUBMITTED'].includes(s(rawOf(r).status)),
  submit: async ({ values, row, key, ctx }) => {
    const x = rawOf(row), m = await money(ctx), counted = await amount(ctx, values[0], x.currency, true);
    const r = await send(ctx, `shifts/${seg(s(x.shiftId))}/close`, { countedCashMinor: counted, varianceReason: values[1]?.trim(), expectedVersion: n(x.version) }, key);
    const d = n(r.varianceMinor);
    const words = (fr: boolean) => join(fr ? 'Caisse clôturée' : 'Shift closed', d === 0 ? (fr ? 'aucun écart' : 'no difference') : `${fr ? 'écart' : 'difference'} ${m.show(d, x.currency)}`);
    return { kind: 'sent', message: `${words(false)}|${words(true)}` };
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
async function payments(ctx: Ctx): Promise<WireRow[]> {
  const [list, refunds, m] = await Promise.all([bill('payments'), bill('refunds').catch(() => null), money(ctx)]), who = await nameless(rowsOf(list));
  const back = new Map(rowsOf(refunds).filter((r) => r.status !== 'REJECTED').map((r) => [s(r.paymentId), r]));
  return rowsOf(list).slice(0, 200).map((p) => {
    const r = back.get(s(p.paymentId));
    return {
      id: s(p.paymentId), title: nameOf(who, p.patientRef, ctx, p.patientName),
      sub: join(docNo('RC', p.receiptNumber), m.show(p.amountMinor, p.currency), tenderName(p.tenderCode, ctx.lang), showDateTime(s(p.createdAt), ctx.lang)),
      status: r ? refundState(r) : PAY[s(p.status)] ?? { label: codeWords(p.status) },
      facts: [['Amount|Montant', m.show(p.amountMinor, p.currency)], ['For|Pour', rowsOf(p.categories).map((c) => categoryName(c.category, ctx)).join(', ')], ['Transaction number|Numéro de transaction', s(p.externalRef)],
        ['Refund asked|Remboursement demandé', r && !neverCame(r) ? m.show(r.amountMinor, r.currency) : ''], ['Reason|Motif', s(r?.reason)]],
      raw: { ...p, refund: r ?? null },
    };
  });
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
      ...BILL_ACTIONS, 'Hospital invoice': INVOICE_OF_BILL,
      'Defer payment': {
        when: hasAccount,
        note: 'Asks for credit for the whole balance until this date. Another person agrees to it.|Demande un crédit pour tout le solde jusqu’à cette date. Une autre personne l’accorde.',
        submit: async ({ values, row, key, ctx }) => {
          const r = rawOf(row);
          await send(ctx, `accounts/${seg(s(r.accountId))}/coverages`, { kind: 'CREDIT', limitMinor: n(r.patientDueMinor), basisRef: values[0].trim().slice(0, 160), validUntil: endOfDay(values[1]) }, key);
          return { kind: 'sent', message: 'Asked. It waits for approval.|Demandé. En attente d’accord.' };
        },
      },
      'Ask for a discount': {
        when: hasAccount,
        submit: async ({ values, row, key, ctx }) => {
          const r = rawOf(row);
          await send(ctx, `accounts/${seg(s(r.accountId))}/discount-requests`, { discountMinor: await amount(ctx, values[0], r.currency), basisRef: values[1].trim().slice(0, 160) }, key);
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
      'Cash up and close': CLOSE,
      'Cashier shift report': { kind: 'doc', load: shiftDoc },
      'Print shift report': { kind: 'doc', load: shiftDoc },
      'Denomination count sheet': missing('Notes and coins are counted one by one on the hospital computer.|Le billetage se fait sur l’ordinateur de l’hôpital.'),
      'Cash book': missing('The numbered cash book is printed on the hospital computer.|Le livre de caisse numéroté s’imprime sur l’ordinateur de l’hôpital.'),
      'Bank or mobile money deposit slip': missing('A deposit slip follows a transfer of cash, which is recorded on the hospital computer.|Le bordereau suit un versement, enregistré sur l’ordinateur de l’hôpital.'),
    },
  },
  'w-direct-payment': {
    noList: 'Payments taken here are in Receipts and refunds.|Les paiements pris ici sont dans Reçus et remboursements.',
    actions: {
      'Take a direct payment': {
        fields: [{ ...PATIENT, l: 'Patient or name|Patient ou nom' }, { l: 'Service|Service', ty: 'select', req: true, o: ['Consultation|Consultation', 'Laboratory|Laboratoire', 'Pharmacy|Pharmacie'] }, { l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true }, METHOD, REFERENCE],
        note: 'Kept as an advance on the patient’s account. The patient must be registered.|Gardé comme avance sur le compte du patient. Le patient doit être enregistré.',
        submit: async ({ values, key, ctx }) => {
          const [t, cur, m] = [await tenderOf(ctx, values[3]), await currency(ctx), await money(ctx)];
          const sum = await amount(ctx, values[2], cur), externalRef = reference(ctx, t, values[4] ?? '');
          const who = await onePatient(ctx, values[0]);
          const r = await send(ctx, 'payments/manual', { patientRef: who.id, currency: cur, amountMinor: sum, tenderCode: t.code, description: values[1], externalRef, receivedMinor: t.kind === 'CASH' ? sum : undefined, businessKey: `phone-${key}` }, key);
          const no = docNo('DEP', (r.deposit as Rec | null)?.receiptNumber);
          return { kind: 'sent', message: `${join('Recorded', no, m.show(sum, cur), who.label)}|${join('Enregistré', no, m.show(sum, cur), who.label)}` };
        },
      },
    },
  },
  'w-receipts-refunds': {
    list: { load: payments, empty: 'No payment yet.|Aucun paiement pour l’instant.' },
    actions: {
      'Reprint a receipt': missing('A second copy is numbered and marked as a copy on the hospital computer. Open a payment in the list to show its receipt here.|Une seconde copie est numérotée et marquée comme copie sur l’ordinateur de l’hôpital. Ouvrez un paiement de la liste pour voir son reçu ici.'),
    },
    rowActions: {
      'Payment receipt': { kind: 'doc', when: confirmed, load: (ctx, row) => receiptDoc(ctx, row!.id, row!.title) },
      'Print receipt': { kind: 'doc', when: confirmed, load: (ctx, row) => receiptDoc(ctx, row!.id, row!.title) },
      'Credit note and refund': { kind: 'doc', when: (r) => !!refundOf(r) && !neverCame(refundOf(r)!), load: (ctx, row) => refundDoc(ctx, refundOf(row)!, row!.title) },
      'Cash payment authorization': { kind: 'doc', when: (r) => ['APPROVED', 'SETTLED'].includes(s(refundOf(r)?.status)) && !neverCame(refundOf(r)!), load: (ctx, row) => refundDoc(ctx, refundOf(row)!, row!.title) },
      'Exit pass': missing('The exit pass is checked against the whole account and printed on the hospital computer.|Le bon de sortie est vérifié sur tout le compte et imprimé sur l’ordinateur de l’hôpital.'),
      'Ask for a refund': {
        when: (r) => confirmed(r) && !refundOf(r),
        fields: [{ l: 'Amount FCFA|Montant FCFA', ty: 'number', req: true }, { l: 'Reason|Motif', ty: 'textarea', req: true }, { l: 'Lower the bill by the same amount (service cancelled or wrong price)|Baisser la facture du même montant (service annulé ou prix erroné)', ty: 'select', req: true, o: ['Yes|Oui', 'No|Non'] }],
        submit: async ({ values, row, key, ctx }) => {
          const p = rawOf(row), sum = await amount(ctx, values[0], p.currency);
          if (sum > n(p.amountMinor)) return refuse(ctx, 'This is more than what was paid.', 'C’est plus que ce qui a été payé.');
          await send(ctx, `payments/${seg(s(p.paymentId))}/refunds`, { amountMinor: sum, reason: values[1].trim().slice(0, 240), correctBill: values[2] === 'Yes' }, key);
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
        const [refunds, pays, m] = await Promise.all([bill('refunds'), bill('payments').catch(() => null), money(ctx)]);
        const by = new Map(rowsOf(pays).map((p) => [s(p.paymentId), p]));
        return rowsOf(refunds).slice(0, 200).map((r) => {
          const p = by.get(s(r.paymentId));
          return {
            id: s(r.refundId), title: s(p?.patientName) || `${say(ctx, 'Refund', 'Remboursement')} ${short(r.refundId)}`, sub: join(m.show(r.amountMinor, r.currency), docNo('RC', p?.receiptNumber), s(r.reason)),
            status: refundState(r),
            facts: [['Asked|Demandé le', showDateTime(s(r.requestedAt), ctx.lang)], ['Paid out|Payé le', neverCame(r) ? '' : showDateTime(s(r.settledAt), ctx.lang)], ['Paid to|Payé à', neverCame(r) ? '' : s(r.settlementRef)], ['Note|Note', s(r.decisionNote)]], raw: r,
          };
        });
      },
    },
    rowActions: {
      'Payment receipt': { kind: 'doc', load: (ctx, row) => receiptDoc(ctx, s(rawOf(row).paymentId), row!.title) },
      'Cash payment authorization': { kind: 'doc', when: (r) => ['APPROVED', 'SETTLED'].includes(s(rawOf(r).status)) && !neverCame(rawOf(r)), load: (ctx, row) => refundDoc(ctx, rawOf(row), row!.title) },
      'Pay the refund': {
        when: (r) => rawOf(r).status === 'APPROVED',
        submit: async ({ values, row, key, ctx }) => {
          await send(ctx, `refunds/${seg(s(rawOf(row).refundId))}/settle`, { settlementRef: values[0].trim().slice(0, 160) }, key);
          return { kind: 'sent', message: 'Refund paid and recorded.|Remboursement payé et enregistré.' };
        },
      },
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
      'Use camera or QR picture': missing('This page cannot open the camera yet. Type the number and the code printed under the QR in Check.|Cette page ne peut pas encore ouvrir l’appareil photo. Saisissez le numéro et le code imprimé sous le QR dans Vérifier.'),
    },
  },
};

export const HOME: HomeWire = async (ctx) => {
  const [wait, shifts, refunds] = await readable<unknown>([bill('worklists/unpaid', { limit: 1 }), bill('shifts', { status: 'OPEN' }), bill('refunds', { status: 'APPROVED' })]);
  const open = shifts ? rowsOf(shifts).filter((x) => x.mine === true) : null;
  return [
    { label: 'Open your shift before taking money|Ouvrez votre caisse avant d’encaisser', count: open && !open.length ? 1 : 0, screen: 'w-my-shift', tone: 'warn' as Tone },
    { label: 'Emergencies waiting to pay|Urgences en attente de paiement', count: n((wait as Rec | null)?.emergencyTotal), screen: 'w-cash-queue', tone: 'bad' as Tone },
    { label: 'Bills to pay|Factures à payer', count: n((wait as Rec | null)?.total), screen: 'invoice', tone: 'info' as Tone },
    { label: 'Refunds to pay out|Remboursements à payer', count: rowsOf(refunds).length, screen: 'w-refunds', tone: 'info' as Tone },
  ].filter((x) => x.count > 0);
};
export { dailyDoc };
