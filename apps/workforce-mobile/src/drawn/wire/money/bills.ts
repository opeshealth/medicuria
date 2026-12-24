/** Supplier bills: recorded and approved by finance, paid by the cash desk. */
import type { Ctx, Tone, WireField, WireRow } from '../types';
import { hospitalToday, join, showDate } from '../util';
import { bill, codeWords, money, rowsOf, s, say, seg, send, tenderName } from './kit';

const BILL: Record<string, { label: string; tone: Tone; tag: string }> = { DRAFT: { label: 'Draft|Brouillon', tone: 'info', tag: 'Draft' }, APPROVED: { label: 'Approved, to pay|Accordée, à payer', tone: 'warn', tag: 'Approved' }, PAID: { label: 'Paid|Payée', tone: 'ok', tag: 'Paid' } };
export async function bills(ctx: Ctx, status?: string): Promise<WireRow[]> {
  const [list, m] = await Promise.all([bill('expenses', { status, limit: 100 }), money(ctx)]);
  return rowsOf(list).map((e) => {
    // Late from the day after the due date: the hour kept with the date means nothing.
    const st = BILL[s(e.status)], late = e.status !== 'PAID' && !!s(e.dueDate) && hospitalToday(new Date(s(e.dueDate))) < hospitalToday();
    return {
      id: s(e.expenseId), title: s(e.vendorName), sub: join(s(e.vendorBillNumber) || s(e.billNumber) || s(e.voucherNumber), m.show(e.totalMinor, e.currency), s(e.dueDate) && `${say(ctx, 'due', 'échéance')} ${showDate(s(e.dueDate), ctx.lang)}`),
      status: late ? { label: 'Overdue|En retard', tone: 'bad' } : st ?? { label: codeWords(e.status) },
      facts: [['For|Objet', s(e.description)], ['Kind of expense|Nature', s(e.categoryName)], ['Amount|Montant', m.show(e.totalMinor, e.currency)], ['Due|Échéance', showDate(s(e.dueDate), ctx.lang)], ['Paid by|Payée par', s(e.paidTenderCode) && tenderName(e.paidTenderCode, ctx.lang)], ['Payment reference|Référence du paiement', s(e.paymentRef)]],
      tags: st ? [st.tag] : [], raw: e,
    };
  });
}
export const PAY_REF: WireField = { l: 'Reference|Référence', ty: 'text', req: true };
export const payBill = async (ctx: Ctx, id: string, tenderCode: string, ref: string, version: unknown, key: string) => { await send(ctx, `expenses/${seg(id)}/pay`, { tenderCode, paymentRef: ref.trim().slice(0, 160), expectedVersion: version }, key); return { kind: 'sent' as const, message: 'Payment recorded.|Paiement enregistré.' }; };
