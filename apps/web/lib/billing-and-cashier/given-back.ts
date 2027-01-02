/**
 * The refunds of a chosen period as the billing service adds them up (GET refunds/totals): every refund, of a payment or of a deposit, never the rows of a list
 * that stops at 200. Paid back, waiting and refused stand apart; a transfer marked "not received" was never the hospital's money and is not counted.
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"",num=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)?n:0;},list=(v:unknown):Row[]=>Array.isArray(v)?v.filter((x):x is Row=>x!==null&&typeof x==="object"):[];
export type RefundTotals={currency:string;asked:number;paidBack:number;waiting:number;refused:number;byReason:[string,number][]};
/** One entry per currency; null when the answer is not about these days. */
export function refundTotalsOf(data:unknown,range:{from:string;to:string}):RefundTotals[]|null{
 const d=data as Row|null|undefined;
 if(!d||d.from!==range.from||d.to!==range.to||!Array.isArray(d.currencies))return null;
 return list(d.currencies).map(c=>({currency:s(c.currency).trim(),asked:num(c.asked),paidBack:num(c.paidBackMinor),waiting:num(c.waitingMinor),refused:num(c.refusedMinor),
  byReason:list(c.byReason).map((r):[string,number]=>[s(r.reason)||"—",num(r.amountMinor)])}));
}
