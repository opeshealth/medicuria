/** What a receipt says about the money given back, and what a search or a paged read of the money lists holds. Pure, so it is tested without a browser. */
type R=Record<string,unknown>;
const str=(v:unknown)=>v==null?"":String(v);
const num=(v:unknown)=>Number(v)||0;
const WAITING=["INITIATED","UNKNOWN_PENDING_LOOKUP"];

/** The refunds of one payment: the one under way, the last one paid out, what was given back and what can still be asked for. */
export function givenBack(p:R,refunds:R[]){
 const mine=refunds.filter(x=>str(x.paymentId)===str(p.paymentId)&&str(x.status)!=="REJECTED");
 const real=mine.filter(x=>str(x.kind)!=="NOT_RECEIVED"),sum=(l:R[])=>l.reduce((s,x)=>s+num(x.amountMinor),0);
 const open=real.find(x=>["REQUESTED","APPROVED"].includes(str(x.status))),paid=real.filter(x=>str(x.status)==="SETTLED");
 // The refund list stops at 200: an old payment says itself how much was given back.
 const back=Math.max(sum(paid),num(p.refundedMinor));
 return {open,last:paid[0],back,left:Math.max(0,num(p.amountMinor)-back-sum(real.filter(x=>str(x.status)!=="SETTLED"))),notReceived:mine.length>real.length};
}
/** The drawn receipt state. A payment given back in part is "Partly refunded" and the rest can still be asked for. Waiting = the operator has not confirmed it. */
export function receiptState(p:R,refunds:R[]){
 const g=givenBack(p,refunds);
 if(g.notReceived)return "Not received";
 if(WAITING.includes(str(p.status)))return "Waiting";
 if(str(p.status)==="REVERSED"||str(p.status)==="CANCELLED")return "Cancelled";
 // A payment that failed is found by a search too; it is never a receipt.
 if(str(p.status)==="FAILED")return "Not received";
 if(g.open)return str(g.open.status)==="APPROVED"?"Refund approved":"Refund requested";
 return g.back<=0?"Paid":g.back>=num(p.amountMinor)?"Refunded":"Partly refunded";
}
/** Two reads of one list as one, each record once; the first read wins. */
export function oneList<T>(key:(r:T)=>string,...lists:T[][]):T[]{
 const have=new Set<string>();return lists.flat().filter(r=>{const k=key(r);if(have.has(k))return false;have.add(k);return true;});
}
/** The state of a supplier bill in the page's words. */
export const expenseState=(e:R)=>({PAID:"Paid",APPROVED:"Approved",REFUSED:"Refused"}[str(e.status)]??"Draft");
/** Still to be paid: neither paid nor refused. */
export const stillOwed=(e:R)=>!["PAID","REFUSED"].includes(str(e.status));
/** The bill already recorded: the same supplier's invoice number, or, when one of the two has no number, the same supplier and amount. A refused bill can be recorded again. */
export function sameBill(rows:R[],b:{vendor:string;number:string;netMinor:number}){
 const low=(v:unknown)=>str(v).trim().toLowerCase();
 // billNumber falls back to the voucher number; vendorBillNumber is what the supplier wrote, or nothing.
 const no=(e:R)=>low("vendorBillNumber" in e?e.vendorBillNumber:e.billNumber);
 return rows.find(e=>str(e.status)!=="REFUSED"&&low(e.vendorName)===low(b.vendor)&&(no(e)&&low(b.number)?no(e)===low(b.number):num(e.netMinor)===b.netMinor));
}
/** The hours to draw: 7 h to 17 h as drawn, wider when money came in earlier or later. */
export function hoursOf(byHour:{hour:number;amountMinor:number}[]):number[]{
 const paid=byHour.filter(x=>x.amountMinor!==0).map(x=>x.hour),from=Math.min(7,...paid),to=Math.max(17,...paid);
 return Array.from({length:to-from+1},(_,k)=>from+k);
}
