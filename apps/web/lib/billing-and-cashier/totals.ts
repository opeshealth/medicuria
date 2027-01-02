// Money received, as the billing service adds it up (GET payments/totals?days=n): the whole day, never the rows of a list that stops at 200.
// Received = payments confirmed plus deposits taken, as My shift counts it; money given back is a figure of its own. Currencies are never added together.
type Raw = Record<string, unknown>;
export type CurrencyTotals = {
  currency: string;
  /** Payments of bills only. */ todayMinor: number; todayReceipts: number; todayDepositsMinor: number; todayDepositReceipts: number;
  /** Payments and deposits of today. */ receivedMinor: number;
  /** Refunds paid out today, of payments and of deposits. */ givenBackMinor: number;
  /** Payments and deposits of each day. */ byDay: {day: string; amountMinor: number}[];
  depositsByTender: {tenderCode: string; amountMinor: number}[];
  /** Payments and deposits of each hour of today. */ byHour: {hour: number; amountMinor: number}[];
  byTender: {tenderCode: string; kind: string; amountMinor: number; checkedMinor: number; toCheckMinor: number}[];
  byCategory: {category: string; amountMinor: number}[];
};
const num = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const list = (v: unknown): Raw[] => Array.isArray(v) ? v.filter((x): x is Raw => x !== null && typeof x === "object") : [];

/** One entry per currency received in the days asked for; an answer that cannot be read gives none. */
export function totalsOf(data: unknown): CurrencyTotals[] {
  return list((data as Raw | null | undefined)?.currencies).map((c) => ({
    currency: String(c.currency ?? "").trim(), todayMinor: num(c.todayMinor), todayReceipts: num(c.todayReceipts),
    todayDepositsMinor: num(c.todayDepositsMinor), todayDepositReceipts: num(c.todayDepositReceipts), receivedMinor: num(c.todayMinor) + num(c.todayDepositsMinor), givenBackMinor: num(c.todayGivenBackMinor),
    depositsByTender: list(c.depositsByTender).map((x) => ({tenderCode: String(x.tenderCode ?? ""), amountMinor: num(x.amountMinor)})),
    byDay: list(c.byDay).map((x) => ({day: String(x.day ?? ""), amountMinor: num(x.amountMinor) + num(x.depositsMinor)})),
    byHour: list(c.byHour).map((x) => ({hour: num(x.hour), amountMinor: num(x.amountMinor) + num(x.depositsMinor)})),
    byTender: list(c.byTender).map((x) => ({tenderCode: String(x.tenderCode ?? ""), kind: String(x.kind ?? ""), amountMinor: num(x.amountMinor), checkedMinor: num(x.checkedMinor), toCheckMinor: num(x.toCheckMinor)})),
    byCategory: list(c.byCategory).map((x) => ({category: String(x.category ?? ""), amountMinor: num(x.amountMinor)})),
  }));
}
/** The money of a chosen period (GET payments/totals?from=&to=, the answer's `period`), one entry per currency. Payments on bills and deposits stand apart. */
export type PeriodTotals = {
  currency: string;
  /** Payments on bills. */ amountMinor: number; receipts: number; depositsMinor: number; depositReceipts: number; givenBackMinor: number;
  byTender: {tenderCode: string; kind: string; amountMinor: number; receipts: number}[];
  depositsByTender: {tenderCode: string; amountMinor: number; receipts: number}[];
  byCategory: {category: string; amountMinor: number}[];
  byCashier: {cashierId: string; amountMinor: number; receipts: number; depositsMinor: number; depositReceipts: number}[];
};
/** The period the answer covers and its money; null when the answer carries no period (an older service, or no days were asked for). */
export function periodTotalsOf(data: unknown): {from: string; to: string; currencies: PeriodTotals[]} | null {
  const p = (data as Raw | null | undefined)?.period as Raw | null | undefined;
  if (!p || typeof p !== "object") return null;
  return {from: String(p.from ?? ""), to: String(p.to ?? ""), currencies: list(p.currencies).map((c) => ({
    currency: String(c.currency ?? "").trim(), amountMinor: num(c.amountMinor), receipts: num(c.receipts), depositsMinor: num(c.depositsMinor), depositReceipts: num(c.depositReceipts), givenBackMinor: num(c.givenBackMinor),
    byTender: list(c.byTender).map((x) => ({tenderCode: String(x.tenderCode ?? ""), kind: String(x.kind ?? ""), amountMinor: num(x.amountMinor), receipts: num(x.receipts)})),
    depositsByTender: list(c.depositsByTender).map((x) => ({tenderCode: String(x.tenderCode ?? ""), amountMinor: num(x.amountMinor), receipts: num(x.receipts)})),
    byCategory: list(c.byCategory).map((x) => ({category: String(x.category ?? ""), amountMinor: num(x.amountMinor)})),
    byCashier: list(c.byCashier).map((x) => ({cashierId: String(x.cashierId ?? ""), amountMinor: num(x.amountMinor), receipts: num(x.receipts), depositsMinor: num(x.depositsMinor), depositReceipts: num(x.depositReceipts)})),
  }))};
}
/** The currency most receipts of the days asked for are in, for a chart that needs one scale. */
export function mainTotals(all: CurrencyTotals[]): CurrencyTotals | undefined {
  return [...all].sort((a, b) => receiptsToday([b]) - receiptsToday([a]) || b.byDay.reduce((s, x) => s + x.amountMinor, 0) - a.byDay.reduce((s, x) => s + x.amountMinor, 0))[0];
}
/** Receipts of today, deposits included, all currencies: a count, so it may be added up. */
export const receiptsToday = (all: CurrencyTotals[]): number => all.reduce((s, c) => s + c.todayReceipts + c.todayDepositReceipts, 0);
/** A receipt or deposit number as printed and as typed in Check a document: RC- for a receipt, DEP- for a deposit. */
export const receiptNo=(n:unknown,deposit=false):string=>{const s=n==null?"":String(n);return !s?"":/^[A-Z]+-/.test(s)?s:(deposit?"DEP-":"RC-")+s;};
