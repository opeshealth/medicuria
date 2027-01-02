/**
 * Counter sale of the pharmacy (owner, 2 January 2027): a medicine sold without a prescription to somebody who walks in. The pharmacy writes the sale, the
 * cashier takes the money, the pharmacy hands the medicine over. Pure: the words of the page, what is sent and how the service's answer is read. No rule is
 * decided here: the pharmacy service checks who sells, what may be sold, the stock, the price and the payment.
 */
export type Lang="en"|"fr";
export type Bi=readonly [en:string,fr:string];
type Row=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:typeof v==="number"?String(v):"";
const row=(v:unknown):Row=>v!==null&&typeof v==="object"&&!Array.isArray(v)?v as Row:{};
const rows=(v:unknown):Row[]=>Array.isArray(v)?v.map(row):[];
const whole=(v:unknown):number|null=>{const n=typeof v==="number"?v:typeof v==="string"&&v.trim()!==""?Number(v):NaN;return Number.isSafeInteger(n)?n:null;};
export const pick=(b:Bi,lang:Lang)=>b[lang==="fr"?1:0];

export const SALE_STATES=["WAITING_PAYMENT","PAID_READY","HANDED_OVER","CANCELLED","EXPIRED"] as const;
export type SaleState=(typeof SALE_STATES)[number];
export const STATE_WORDS:Record<SaleState,Bi>={
 WAITING_PAYMENT:["Waiting for payment","En attente de paiement"],
 PAID_READY:["Paid, hand over","Payé, à remettre"],
 HANDED_OVER:["Handed over","Remis"],
 CANCELLED:["Cancelled","Annulé"],
 EXPIRED:["Expired, not paid","Expiré, non payé"],
};
export const stateWords=(state:string,lang:Lang)=>Object.hasOwn(STATE_WORDS,state)?pick(STATE_WORDS[state as SaleState],lang):state;

export type SaleLine={no:number|null;code:string;name:string;quantity:string;unit:string;totalMinor:number|null};
export type Sale={id:string;state:string;reference:string;customer:string;phone:string;lines:SaleLine[];/** The cashier's service answered about this bill just now. */billingReached:boolean;/** NOT_PAID, PART_PAID, PAID or CANCELLED; "" while no bill is known. */billingState:string;
 invoiceId:string;invoice:string;currency:string;totalMinor:number|null;/** Why no bill could be made, and the medicines it is about. */refusal:string;refusalProducts:string[];at:string;by:string;expiresAt:string;handedAt:string;reason:string;mayHandOver:boolean;mayCancel:boolean;mayReturn:boolean};

/** One sale as the service gives it. The bill is the cashier's own answer, carried by the same read; it is never worked out here. Who may hand over or cancel, and when, is the service's answer too. */
export function saleOf(raw:unknown):Sale{
 const r=row(raw),bill=row(r.billing);
 return {id:s(r.saleId),state:s(r.state),reference:s(r.reference),customer:s(r.customerName).trim(),phone:s(r.customerPhone).trim(),
  lines:rows(r.lines).map(l=>({no:whole(l.lineNo),code:s(l.productCode),name:s(l.name)||s(l.productCode),quantity:s(l.quantity),unit:s(l.unit),totalMinor:whole(l.totalMinor)})),
  billingReached:bill.reached===true,billingState:s(bill.state),invoiceId:s(bill.invoiceId),invoice:s(bill.invoiceNumber),currency:s(bill.currency),totalMinor:whole(bill.totalMinor),refusal:s(bill.refusal),
  refusalProducts:Array.isArray(bill.refusalProducts)?bill.refusalProducts.map(s).filter(Boolean):[],
  at:s(r.createdAt),by:s(r.createdBy),expiresAt:s(r.expiresAt),handedAt:s(r.handedOverAt),reason:s(r.cancelReason),mayHandOver:r.mayHandOver===true,mayCancel:r.mayCancel===true,mayReturn:r.mayReturn===true};
}
/** One page of the list with what the hospital's settings allow this person. */
export type SalesPage={sales:Sale[];total:number;pageSize:number;byState:Record<string,number>;on:boolean;maySell:boolean;nameRequired:boolean;maxQuantity:number|null};
export function salesPageOf(raw:unknown):SalesPage{
 const r=row(raw),totals=row(r.totals),settings=row(r.settings);
 return {sales:rows(r.items).map(saleOf),total:whole(r.total)??0,pageSize:whole(r.pageSize)||25,byState:Object.fromEntries(Object.entries(row(totals.byState)).map(([k,v])=>[k,whole(v)??0])),
  on:r.on!==false,maySell:r.maySell===true,nameRequired:settings.nameRequired===true,maxQuantity:whole(settings.maxQuantity)};
}
/** The address of one page of the list. No customer's name or phone ever stands in an address: the page looks for the words in the sales it has read. */
export function salesAddress(f:{state:string;day:string;page:number}):string{
 const q=new URLSearchParams();
 if(f.state)q.set("state",f.state);if(f.day)q.set("day",f.day);if(f.page>1)q.set("page",String(f.page));
 const text=q.toString();return "counter-sales"+(text?"?"+text:"");
}
const plain=(t:string)=>t.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
/** The search as you type: every word must be found in the customer, the phone, the reference, the invoice or a medicine. Accents do not count. */
export function saleMatches(x:Sale,q:string):boolean{
 const text=plain([x.customer,x.phone,x.phone.replace(/\s/g,""),x.reference,x.invoice,...x.lines.map(l=>l.name+" "+l.code)].join(" "));
 return plain(q).split(/\s+/).filter(Boolean).every(word=>text.includes(word));
}

/** A medicine the counter may sell now, as the search of the service gives it: one entry for each unit it is kept in. */
export type CounterMedicine={key:string;code:string;name:string;unit:string;available:number;most:number|null};
export function medicinesOf(raw:unknown,lang:Lang):CounterMedicine[]{
 return rows(row(raw).items).filter(m=>m.sold===true&&m.controlled!==true).map(m=>({key:s(m.productCode)+"|"+s(m.unit),code:s(m.productCode),name:(lang==="fr"&&s(m.nameFr))||s(m.name)||s(m.code),unit:s(m.unit),available:Number(s(m.available))||0,most:whole(m.maxQuantity)}));
}
/** One line of the form: the medicine and what was typed. */
export type Draft={medicine:CounterMedicine;quantity:string};
/** A whole number above zero, as it is sent; "" when it is not one. */
export function quantityOf(typed:string):string{
 const t=typed.trim();
 return /^\d{1,6}$/.test(t)&&Number(t)>0?String(Number(t)):"";
}
/** What is wrong with a line before it is sent. The service checks the same again and decides. */
export function lineProblem(l:Draft):"quantity"|"stock"|"most"|""{
 const q=Number(quantityOf(l.quantity));
 return !q?"quantity":l.medicine.most!==null&&q>l.medicine.most?"most":q>l.medicine.available?"stock":"";
}
/** What is sent to the pharmacy. An empty name or phone is left out, never sent as an empty text. */
export function saleBody(name:string,phone:string,lines:readonly Draft[]):{customerName?:string;customerPhone?:string;lines:{productCode:string;quantity:string;unit?:string}[]}{
 const n=name.trim().replace(/\s+/g," "),p=phone.trim();
 return {...(n?{customerName:n}:{}),...(p?{customerPhone:p}:{}),lines:lines.map(l=>({productCode:l.medicine.code,quantity:quantityOf(l.quantity),...(l.medicine.unit?{unit:l.medicine.unit}:{})}))};
}
/** What comes back after the hand-over: the lines with a quantity, or null when a quantity is no whole number, is more than was sold, or nothing comes back. */
export function returnLines(sale:Sale,typed:Readonly<Record<number,string>>):{lineNo:number;quantity:string}[]|null{
 const out:{lineNo:number;quantity:string}[]=[];
 for(const l of sale.lines){
  const t=l.no===null?"":(typed[l.no]??"").trim();
  if(l.no===null||t===""||/^0+$/.test(t))continue;
  const quantity=quantityOf(t);if(!quantity||Number(quantity)>Number(l.quantity))return null;
  out.push({lineNo:l.no,quantity});
 }
 return out.length?out:null;
}
/** The open sales whose bill the cashier's service did not answer about just now. */
export const billingSilent=(sales:readonly Sale[])=>sales.some(x=>!x.billingReached&&(x.state==="WAITING_PAYMENT"||x.state==="PAID_READY"));
/** The details of a refusal: the medicine it is about, then a number. */
export const refusalDetails=(said:unknown):string[]=>{const d=row(said).details;return Array.isArray(d)?d.map(s).filter(Boolean):[];};
