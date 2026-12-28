/**
 * What patients owe, one rule for the reports, the finance home and the billing officer's home: charges not billed yet, draft bills and the patient's
 * part of issued bills (outstandingDebtMinor of worklists/patient-debt), over every account that owes. Deposits held stand apart.
 */
type Row=Record<string,unknown>;
const num=(v:unknown)=>{const n=Number(v);return v!=null&&Number.isFinite(n)?n:0;};
export const owedOf=(r:Row):number=>r.outstandingDebtMinor!=null?num(r.outstandingDebtMinor):num(r.unbilledWipMinor)+num(r.billedDueMinor)+num(r.draftedMinor);
/** Of what an account owes, the part that no issued invoice carries yet: charges not billed and draft bills. The Invoices page ("Issued, unpaid") and the
 * ageing table count issued invoices only, so this part is the whole difference between "Still owed" on a home and those two figures. */
export const notInvoicedOf=(r:Row):number=>Math.min(owedOf(r),num(r.unbilledWipMinor)+num(r.draftedMinor));
/** The same part added up, one entry per currency (never added together); empty when everything owed is on issued invoices. */
export function notInvoiced(data:unknown):{currency:string;notInvoicedMinor:number}[]{
 const d=(data??{}) as {items?:unknown;currency?:unknown},by=new Map<string,number>();
 for(const r of (Array.isArray(d.items)?d.items as Row[]:[])){const m=notInvoicedOf(r);if(m>0){const c=String(r.currency??d.currency??"").trim();by.set(c,(by.get(c)??0)+m);}}
 return [...by].map(([currency,notInvoicedMinor])=>({currency,notInvoicedMinor}));
}
export type Debt={/** One entry per currency, never added together. */owed:{currency:string;owedMinor:number}[];patients:number;/** Not every account could be read: the amount is "at least". */atLeast:boolean;/** The rows that owe. */rows:Row[]};
/** The answer of worklists/patient-debt (kind UNCLEARED), read whole or in part. The service's own total, when it gives one, is the whole list. */
export function debtOf(data:unknown):Debt{
 const d=(data??{}) as {items?:unknown;complete?:unknown;total?:unknown;currency?:unknown;summary?:Row|null};
 const rows=(Array.isArray(d.items)?d.items as Row[]:[]).filter(r=>owedOf(r)>0),by=new Map<string,number>();
 for(const r of rows){const c=String(r.currency??d.currency??"").trim();by.set(c,(by.get(c)??0)+owedOf(r));}
 let owed=[...by].map(([currency,owedMinor])=>({currency,owedMinor})),atLeast=d.complete===false;
 const whole=d.summary?.totalOutstandingMinor,cur=String(d.currency??"").trim();
 if(atLeast&&typeof whole==="number"&&cur){owed=[{currency:cur,owedMinor:whole}];atLeast=false;}
 const said=d.summary?.owingCount;
 return {owed,atLeast,rows,patients:typeof said==="number"?said:d.complete===false?Math.max(num(d.total),rows.length):rows.length};
}
