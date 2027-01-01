/**
 * The cashier's list by patient: one row per patient with everything they owe, and the bills behind it. A patient with a consultation bill and a
 * laboratory bill stood twice in the list and needed two payments (launch test C8, NW11). Pure, unit-tested (tests/cashier_one_row_per_patient.test.mjs).
 *
 * Nothing here changes how money is recorded: each bill keeps its own payment in the service, and the payments of one intention carry one group and
 * print one receipt (POST payments/bills, V1860). Only the list and the order of the bills are decided here.
 */
type Row=Record<string,unknown>;
const text=(x:unknown)=>typeof x==="string"?x:x==null?"":String(x);
const amount=(x:unknown)=>{const n=Number(x);return Number.isFinite(n)?n:0;};

export type PatientBills<T>={/** Stays the same while the patient still owes something: the patient and the currency, or the bill itself when it names no patient. */key:string;
 /** The first bill, in the order of the list: its patient names the row. */lead:T;bills:T[];dueMinor:number;currency:string;emergency:boolean};

/**
 * One entry per patient, in the order the bills came (an emergency first, when the list is so ordered). Two currencies are never added together: a
 * patient who owes in two has one entry for each. A bill that names no patient stays alone, so two unknown patients are never put together.
 */
export function billsByPatient<T extends Row>(rows:readonly T[],idOf:(r:T)=>string):PatientBills<T>[]{
 const by=new Map<string,PatientBills<T>>();
 for(const r of rows){
  const patient=text(r.patientRef),currency=text(r.currency),key=patient?"patient:"+patient+":"+currency:idOf(r);
  const g=by.get(key);
  if(g){g.bills.push(r);g.dueMinor+=amount(r.patientDueMinor);g.emergency=g.emergency||r.emergency===true;}
  else by.set(key,{key,lead:r,bills:[r],dueMinor:amount(r.patientDueMinor),currency,emergency:r.emergency===true});
 }
 return [...by.values()];
}

/**
 * The cash a patient gave for several bills, shared over them in order: every bill is paid in full and receives exactly its amount, and the last one
 * receives the rest, so the change to give back stands once, on the last receipt, and is the change of the whole payment. Null when the cash does not
 * cover every bill: nothing is taken then, a part payment is taken on the bill itself.
 */
export function cashOverBills(dues:readonly number[],receivedMinor:number):{amountMinor:number;receivedMinor:number}[]|null{
 const total=dues.reduce((s,d)=>s+d,0);
 if(!dues.length||dues.some(d=>!Number.isSafeInteger(d)||d<=0)||!Number.isSafeInteger(receivedMinor)||receivedMinor<total)return null;
 return dues.map((d,i)=>({amountMinor:d,receivedMinor:i===dues.length-1?receivedMinor-(total-d):d}));
}

/**
 * One amount over the ticked bills, in the order of the list: each bill takes what it owes until the amount is used up, so a part payment leaves the
 * last bill it reaches partly paid and the bills after it untouched (0). The same rule as the service (CashierService.payBills), which decides; this
 * tells the cashier beforehand and names only the bills the amount reaches. Null when the amount is nothing or more than the bills owe.
 */
export function amountOverBills(dues:readonly number[],amountMinor:number):number[]|null{
 const total=dues.reduce((s,d)=>s+d,0);
 if(!dues.length||dues.some(d=>!Number.isSafeInteger(d)||d<=0)||!Number.isSafeInteger(amountMinor)||amountMinor<=0||amountMinor>total)return null;
 let left=amountMinor;
 return dues.map(d=>{const take=Math.min(d,left);left-=take;return take;});
}
