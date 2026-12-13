"use client";
// The drawn chart pair under each billing page (owner's drawing 1-cashier-billing-finance.html, "cx-insight"): figures read from the billing
// service's existing endpoints only, summed on the page for display (no business rule, no stored figure). A chart whose data the service does not
// keep says so in a short line ("to be built") instead of showing an example. Amounts are only added within one currency.
// Each insight is one line in its screen (Screens.tsx, PatientFoliosScreen.tsx), so the deposits work on those screens stays untouched.
import {call} from "../../lib/billing-and-cashier/client";
import {dictionaries} from "../../lib/billing-and-cashier/i18n";
import {stateLabel} from "../../lib/clinical/server-message";
import {decimalsFor} from "../../lib/billing-and-cashier/amount";
import {useBilling,useLoad} from "./ui";
import {DBars,DCard,DGrid,DRing,NotBuilt,shortMinor,useMinor,type Point} from "./DrawnKit";

type Row={[key:string]:unknown};
const W={
 en:{balanceOwed:"Balance owed",largest:"Largest balances",notBilled:"Not yet billed",billedDue:"Billed, due",deposits:"Deposits held",
  byDept:"Charges by department",byChargeState:"Charges by state",notInvoiced:"Not yet invoiced",unpriced:"Could not be priced",calculated:"Calculated",posted:"Posted",
  noDept:"The department of each charge is not in the charge lists yet. To be built.",
  invByState:"Invoiced by state",byPayer:"By payer",patients:"Patients",insurers:"Insurers",
  byTender:"By way of paying",byCategory:"By category",noCategory:"Payments do not carry the service category yet. To be built.",
  expectedCounted:"Expected against counted",differences:"Differences",expected:"Expected",counted:"Counted",
  itemsByCategory:"Items by category",priceState:"Price state",noItemCategory:"Price-list items do not carry a category yet. To be built.",
  number:"Number",amount:"Amount",share:"Share",lastShifts:"Last shifts"},
 fr:{balanceOwed:"Solde dû",largest:"Plus grands soldes",notBilled:"Pas encore facturé",billedDue:"Facturé, dû",deposits:"Acomptes détenus",
  byDept:"Actes par service",byChargeState:"Actes par état",notInvoiced:"Pas encore facturés",unpriced:"Sans prix",calculated:"Calculé",posted:"Comptabilisé",
  noDept:"Le service de chaque acte n’est pas encore dans les listes d’actes. À construire.",
  invByState:"Factures par état",byPayer:"Par payeur",patients:"Patients",insurers:"Assureurs",
  byTender:"Par moyen de paiement",byCategory:"Par catégorie",noCategory:"Les paiements ne portent pas encore la catégorie du service. À construire.",
  expectedCounted:"Attendu et compté",differences:"Écarts",expected:"Attendu",counted:"Compté",
  itemsByCategory:"Articles par catégorie",priceState:"État des prix",noItemCategory:"Les articles de la liste des prix ne portent pas encore de catégorie. À construire.",
  number:"Nombre",amount:"Montant",share:"Part",lastShifts:"Dernières sessions"}
};
/** A state in the billing dictionary's words, as the Badge shows it. */
function useWords(){const b=useBilling();return {...b,w:b.lang==="fr"?W.fr:W.en,label:(s:string)=>dictionaries.en["status."+s]?b.t("status."+s):stateLabel(s,b.lang)};}
const items=(d:unknown):Row[]=>Array.isArray(d)?d as Row[]:Array.isArray((d as {items?:unknown})?.items)?(d as {items:Row[]}).items:[];
const n=(v:unknown)=>Number(v)||0;
/** The most frequent currency of a list: the charts never add two currencies together. */
const mainCurrency=(rows:Row[])=>Object.entries(rows.reduce<Record<string,number>>((m,r)=>{const c=String(r.currency??"");if(c)m[c]=(m[c]??0)+1;return m;},{})).sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
const group=(rows:Row[],key:(r:Row)=>string,val:(r:Row)=>number):Point[]=>[...rows.reduce((m,r)=>m.set(key(r),(m.get(key(r))??0)+val(r)),new Map<string,number>())].filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]);

/** Patient accounts: what is owed (not yet billed, billed and due) and the largest balances. */
export function AccountsInsight(){
 const {w,digits}=useWords();const money=useMinor();
 const debt=useLoad<{currency?:string;summary?:Row;items?:Row[]}>(s=>call("GET","worklists/patient-debt",{signal:s,query:{kind:"ALL",limit:200}}),[]);
 if(debt.loading||debt.failure)return null;
 const list=items(debt.data),sum=debt.data?.summary??{},cur=String(debt.data?.currency??mainCurrency(list));
 const owed:Point[]=([[w.notBilled,n(sum.totalWipMinor)],[w.billedDue,n(sum.totalBilledDueMinor)]] as Point[]).filter(p=>p[1]>0);
 const largest=group(list.filter(r=>String(r.currency??cur)===cur),r=>String(r.patientName??"—"),r=>n(r.netPayableMinor??r.outstandingDebtMinor)).slice(0,8);
 return <DGrid>
  <DCard id="di-owed" title={w.balanceOwed} sub={cur}><DRing list={owed} label={w.balanceOwed} show={v=>money(v,cur)} short={shortMinor(owed.reduce((s,p)=>s+p[1],0),decimalsFor(digits,cur))} unit={cur}/></DCard>
  <DCard id="di-largest" title={w.largest} sub={w.amount}><DBars list={largest} show={v=>money(v,cur)}/></DCard>
 </DGrid>;
}
/** Charges: by state (calculated, posted, could not be priced); by department is not kept by the service. */
export function ChargesInsight(){
 const {w}=useWords();
 const open=useLoad<{total?:number;items?:Row[]}>(s=>call("GET","worklists/uninvoiced",{signal:s,query:{offset:0,limit:200}}),[]);
 const unpriced=useLoad<{total?:number;items?:Row[]}>(s=>call("GET","worklists/unpriced",{signal:s,query:{offset:0,limit:1}}),[]);
 if(open.loading||open.failure)return null;
 const list=items(open.data);
 const byState:Point[]=([[w.calculated,list.filter(r=>r.status==="CALCULATED").length],[w.posted,list.filter(r=>r.status==="POSTED").length],[w.unpriced,n(unpriced.data?.total)]] as Point[]).filter(p=>p[1]>0);
 return <DGrid>
  <DCard id="di-dept" title={w.byDept}><NotBuilt text={w.noDept}/></DCard>
  <DCard id="di-cstate" title={w.byChargeState} sub={w.number}><DBars list={byState} show={v=>String(v)}/></DCard>
 </DGrid>;
}
/** Invoices: count by state; what patients and insurers owe on them. */
export function InvoicesInsight(){
 const {w,digits,label}=useWords();const money=useMinor();
 const list=useLoad<Row[]>(s=>call("GET","invoices",{signal:s,query:{limit:200}}),[]);
 if(list.loading||list.failure)return null;
 const rows=items(list.data),cur=mainCurrency(rows),inCur=rows.filter(r=>r.currency===cur);
 const payer:Point[]=([[w.patients,inCur.reduce((s,r)=>s+n(r.patientDueMinor),0)],[w.insurers,inCur.reduce((s,r)=>s+n(r.insurerDueMinor),0)]] as Point[]).filter(p=>p[1]>0);
 return <DGrid>
  <DCard id="di-istate" title={w.invByState} sub={w.number}><DBars list={group(rows,r=>label(String(r.status)),()=>1)} show={v=>String(v)}/></DCard>
  <DCard id="di-payer" title={w.byPayer} sub={w.share}><DRing list={payer} label={w.byPayer} show={v=>money(v,cur)} short={shortMinor(payer.reduce((s,p)=>s+p[1],0),decimalsFor(digits,cur))} unit={cur}/></DCard>
 </DGrid>;
}
/** Receipts: confirmed payments by way of paying; the service category is not on a payment yet. */
export function ReceiptsInsight(){
 const {w,digits}=useWords();const money=useMinor();
 const pays=useLoad<Row[]>(s=>call("GET","payments",{signal:s,query:{status:"CONFIRMED"}}),[]);
 if(pays.loading||pays.failure)return null;
 const rows=items(pays.data),cur=mainCurrency(rows);
 const byTender=group(rows.filter(r=>r.currency===cur),r=>String(r.tenderCode??"—"),r=>n(r.amountMinor));
 return <DGrid>
  <DCard id="di-tender" title={w.byTender} sub={cur}><DRing list={byTender} label={w.byTender} show={v=>money(v,cur)} short={shortMinor(byTender.reduce((s,p)=>s+p[1],0),decimalsFor(digits,cur))} unit={cur}/></DCard>
  <DCard id="di-rcat" title={w.byCategory}><NotBuilt text={w.noCategory}/></DCard>
 </DGrid>;
}
/** Shifts: expected against counted cash, and the differences, for the last closed or submitted shifts. */
export function ShiftInsight(){
 const {w}=useWords();const money=useMinor();
 const shifts=useLoad<Row[]>(s=>call("GET","shifts",{signal:s}),[]);
 if(shifts.loading||shifts.failure)return null;
 const rows=items(shifts.data).filter(r=>r.countedCashMinor!==null&&r.countedCashMinor!==undefined).slice(0,6),cur=mainCurrency(rows);
 const label=(r:Row)=>String(r.openedAt??"").slice(0,10)+" "+String(r.cashierName??r.cashierId??"").slice(0,12);
 const pairs:Point[]=rows.flatMap(r=>[[label(r)+" · "+w.expected,n(r.expectedCashMinor)],[label(r)+" · "+w.counted,n(r.countedCashMinor)]] as Point[]);
 const diffs:Point[]=rows.map(r=>[label(r),Math.abs(n(r.varianceMinor??n(r.countedCashMinor)-n(r.expectedCashMinor)))] as Point).filter(p=>p[1]>0);
 return <DGrid>
  <DCard id="di-exp" title={w.expectedCounted} sub={w.lastShifts}><DBars list={pairs} show={v=>money(v,cur)}/></DCard>
  <DCard id="di-diff" title={w.differences} sub={cur}><DBars list={diffs} show={v=>money(v,cur)}/></DCard>
 </DGrid>;
}
/** Price list: prices by state; the item category is not kept on price-list items yet. */
export function PriceInsight(){
 const {w,label}=useWords();
 const prices=useLoad<Row[]>(s=>call("GET","config/tariff-prices",{signal:s}),[]);
 if(prices.loading||prices.failure)return null;
 return <DGrid>
  <DCard id="di-pcat" title={w.itemsByCategory}><NotBuilt text={w.noItemCategory}/></DCard>
  <DCard id="di-pstate" title={w.priceState} sub={w.number}><DBars list={group(items(prices.data),r=>label(String(r.status)),()=>1)} show={v=>String(v)}/></DCard>
 </DGrid>;
}
