/**
 * The refunds of a list, as money: what was paid back, what waits for a decision and what was refused stand apart. Paid back is a settled refund, of a
 * payment or of a deposit; a transfer marked "not received" was never the hospital's money, so it is not money given back (the rule of payments/totals).
 */
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"",num=(v:unknown)=>{const n=Number(v);return Number.isFinite(n)?n:0;};
export type RefundFigures={paidBack:number;waiting:number;refused:number;byReason:[string,number][]};
export function refundFigures(rows:Row[],currency:string):RefundFigures{
 const mine=rows.filter(r=>s(r.currency)===currency&&s(r.kind)!=="NOT_RECEIVED"),sum=(l:Row[])=>l.reduce((n,r)=>n+num(r.amountMinor),0),of=(state:string)=>mine.filter(r=>s(r.status)===state);
 const back=of("SETTLED"),by=new Map<string,number>();
 for(const r of back){const k=s(r.reason).split(":")[0].trim()||"—";by.set(k,(by.get(k)??0)+num(r.amountMinor));}
 return {paidBack:sum(back),waiting:sum(of("REQUESTED")),refused:sum(of("REJECTED")),byReason:[...by].sort((a,b)=>b[1]-a[1])};
}
