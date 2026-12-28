"use client";
// Reads and wording of the cashier, billing officer and finance manager homes (the owner's drawing 1-cashier-billing-finance.html).
// Every figure comes from an existing authorised read of billing (M19) or insurance (M20); each service re-checks the permission.
// A read that is refused or fails says so inside its drawn block and is never shown as zero. No hospital value is set here.
import {useCallback,useEffect,useState} from "react";
import catalog from "../../../lib/app-shell/catalog.json";
import {billingTabPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {call,type Failure} from "../../../lib/billing-and-cashier/client";
import {everyRow} from "../../../lib/billing-and-cashier/every-row";
import {onQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {formatMinor,currencyDisplayName} from "../../../lib/billing-and-cashier/format";
import {decimalsFromCurrencyList,type DecimalsMap} from "../../../lib/billing-and-cashier/amount";
import {receiptState} from "../../../lib/billing-and-cashier/receipt-state";
import {facilityDay} from "../../../lib/facility-format";

export type Lang="en"|"fr";
export type Job="cashier"|"billing"|"insurance"|"finance";
export type Row=Record<string,unknown>;
export type Statuses=Record<string,string|undefined>|undefined;
export type Who={name:string|null;job:string|null;department:string|null};

/**
 * Which drawn home a confirmed role or job opens (ShellState.roleProfile). The cashier, the billing officer, the insurance officer and the finance
 * manager share the billing work area (M19/M20); an unknown profile keeps the existing billing board. Chooses a page, grants nothing.
 */
const JOBS:Record<string,Job>={"JOB-CASHIER":"cashier",R25:"cashier",cashier:"cashier",
 "JOB-BILLINGANDINSURANCEOFFICER":"billing",R26:"billing",billing:"billing",billingconfigmaker:"billing",
 "JOB-INSURANCEOFFICER":"insurance",R27:"insurance",insuranceclerk:"insurance",claimsofficer:"insurance",
 "JOB-FINANCEMANAGER":"finance",R54:"finance",financemaker:"finance",financechecker:"finance",billingapprover:"finance",billingsupervisor:"finance"};
export function financeJobFor(profile:string|null|undefined):Job|null{return typeof profile==="string"&&Object.hasOwn(JOBS,profile)?JOBS[profile]:null;}

const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
export const navigable=(s?:string)=>s==="available"||s==="check";
/** The address of a screen when its module is open to this session; undefined otherwise (the control is then shown disabled). */
export function screenHref(statuses:Statuses,screen:string):string|undefined{return navigable(statuses?.[screen.split("-")[0]])?routes.get(screen):undefined;}
export function billingHref(statuses:Statuses,tab:string):string|undefined{
 if(!navigable(statuses?.M19))return undefined;
 // The billing pages drawn only on the billing page itself (BillingWorkbench QUERY_OF): approvals, the drawn Reports page (?tab=reports) and the price list (?tab=prices).
 if(tab==="approvals"||tab==="reports"||tab==="prices")return billingTabPath("S01").split("?")[0]+"?tab="+tab;
 try{return billingTabPath(tab);}catch{return undefined;}
}

// ------------------------------------------------------------------ reads
export type Src={phase:"loading"}|{phase:"ready";data:unknown}|{phase:"denied"}|{phase:"failed"}|{phase:"off"}|{/** Billing itself is not switched on or not connected. */phase:"billingOff"}|{/** Outside the working time of this person. */phase:"shift"};
type Source={id:string;billing?:string;insurance?:string;stock?:string;query?:Record<string,string|number>;/** The name of a row: the list is read whole, in parts, because the page adds it up. */every?:string};
const B=(id:string,billing:string,query?:Record<string,string|number>):Source=>({id,billing,query});
/** What patients owe: every account that owes, not the first hundred. */
const DEBT:Source={id:"debt",billing:"worklists/patient-debt",query:{kind:"UNCLEARED"},every:"accountId"};
const INS=(id:string,insurance:string):Source=>({id,insurance});
/** The service gives at most this many rows a request. A list that full may be longer: its count is then shown as "200+". */
export const MOST=200;
export const atLeast=(n:number):string=>n>=MOST?MOST+"+":String(n);
const SOURCES:Record<Job,Source[]>={
 cashier:[B("currencies","config/currencies"),B("settings","settings"),{id:"unpaid",billing:"worklists/unpaid",every:"rowId"},B("payments","payments"),B("totals","payments/totals",{days:1}),B("shifts","shifts"),B("invoices","invoices",{limit:100}),
  // Every refund, not only the ones waiting: a receipt given back must not still say "Paid" here, and an approved one has to be paid out.
  B("refunds","refunds"),B("discounts","worklists/discount-requests")],
 billing:[B("currencies","config/currencies"),B("settings","settings"),B("uninvoiced","worklists/uninvoiced",{limit:100}),B("drafts","invoices",{status:"DRAFT",limit:MOST}),
  B("disputes","disputes"),DEBT],
 insurance:[B("currencies","config/currencies"),B("settings","settings"),
  INS("claims","claims?limit=100"),INS("auths","authorizations?limit=100"),INS("payers","payers?limit=100")],
 finance:[B("currencies","config/currencies"),B("settings","settings"),B("payments","payments"),B("totals","payments/totals",{days:7}),B("refunds","refunds",{status:"REQUESTED"}),B("discounts","worklists/discount-requests"),B("coverages","worklists/coverage-requests",{status:"REQUESTED"}),
  // The other requests that wait on the Approvals page, and the transfers nobody has checked yet: counted here as they are counted there.
  B("depositRefunds","deposit-refunds",{status:"REQUESTED"}),B("cancellations","worklists/cancellation-requests",{status:"REQUESTED"}),B("corrections","worklists/correction-requests",{status:"REQUESTED"}),B("unchecked","payments",{unchecked:"true"}),
  DEBT,B("expenses","expenses",{status:"APPROVED"}),B("reconciliations","reconciliations"),B("shifts","shifts",{status:"SUBMITTED"}),
  B("trial","ledger/trial-balance"),B("tenders","config/tender-types"),B("disputes","disputes"),// Only how many wait for approval (total): the price list has about 1,800 lines and this page refreshes itself.
  B("tariffs","config/tariff-prices/page",{status:"DRAFT",limit:1}),B("serviceTariffs","config/service-tariffs/page",{status:"DRAFT",limit:1}),
  INS("claims","claims?limit=100"),INS("auths","authorizations?limit=100"),
  // Supplier bills nobody approved yet, and the decisions that wait in the stores: other pages, but the same person decides them.
  B("billDrafts","expenses",{status:"DRAFT",limit:MOST}),{id:"stockApprovals",stock:"approvals"}]
};
const NO_SHIFT="workforce_shift_inactive";
/** Why billing could not be read. "Not available to your role" is said only when that is the reason: a person off duty and a module that is off are told so. */
export function phaseOf(f:{kind:string;code:string}):Exclude<Src["phase"],"ready">{
 if(f.code===NO_SHIFT)return "shift";
 if(/^(?:module_not_authorized|billing_not_configured|service_token_not_configured)$/.test(f.code))return "billingOff";
 return f.kind==="forbidden"||f.kind==="unauthorized"||f.kind==="notfound"?"denied":"failed";
}
/** What stands in a block whose module is not read, from the status the shell worked out. No status yet is "loading": it is not a module that is off. */
export function closedPhase(status:string|undefined,insurance:boolean):Exclude<Src["phase"],"ready">{
 return status===undefined?"loading":status==="role"||status==="signin"?"denied":status==="unreachable"?"failed":insurance?"off":"billingOff";
}
const readInsurance=(path:string,signal:AbortSignal)=>readProxy("/api/insurance/proxy/"+path,signal);
async function readProxy(address:string,signal:AbortSignal):Promise<Src>{
 try{
  const res=await fetch(address,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal});
  if(res.status===403&&(await res.clone().json().catch(()=>null))?.error===NO_SHIFT)return {phase:"shift"};
  if(res.status===401||res.status===403||res.status===404)return {phase:"denied"};
  if(!res.ok)return {phase:"failed"};
  return {phase:"ready",data:await res.json()};
 }catch{return {phase:"failed"};}
}
/** Reads the job's sources; insurance is read only when M20 is open to this session (its release gate decides, never this page). */
export function useFinanceHome(job:Job,statuses:Statuses){
 const insurance=navigable(statuses?.M20),billing=navigable(statuses?.M19),stock=navigable(statuses?.M22);
 const isOn=(s:Source)=>s.insurance?insurance:s.stock?stock:billing;
 const statusOf=(s:Source)=>statuses?.[s.insurance?"M20":s.stock?"M22":"M19"];
 const [src,setSrc]=useState<Record<string,Src>>({});const [tick,setTick]=useState(0);const [at,setAt]=useState<Date|null>(null);
 const refresh=useCallback(()=>setTick(n=>n+1),[]);
 useAutoRefresh(refresh,billing);
 useEffect(()=>onQueueChanged(refresh),[refresh]);
 useEffect(()=>{
  const ctl=new AbortController();
  const list=SOURCES[job];
  setSrc(prev=>Object.fromEntries(list.map(s=>[s.id,prev[s.id]?.phase==="ready"?prev[s.id]:{phase:isOn(s)?"loading":closedPhase(statusOf(s),!!s.insurance)} as Src])));
  for(const s of list){
   if(!isOn(s))continue;
   const p:Promise<Src>=s.insurance?readInsurance(s.insurance,ctl.signal):s.stock?readProxy("/api/operations/proxy/M22/stores/office/"+s.stock,ctl.signal)
    :(s.every?everyRow<Failure>(part=>call<unknown>("GET",s.billing!,{query:{...s.query,...part},signal:ctl.signal}),s.every,1000):call<unknown>("GET",s.billing!,{query:s.query,signal:ctl.signal})).then(r=>r.ok?{phase:"ready",data:r.data} as Src:{phase:phaseOf(r)} as Src);
   void p.then(v=>{if(!ctl.signal.aborted){setSrc(prev=>({...prev,[s.id]:v}));setAt(new Date());}});
  }
  return()=>ctl.abort();
 },[job,insurance,billing,stock,tick,statuses?.M19,statuses?.M20,statuses?.M22]);
 return {src,refresh,at};
}
export const rows=(s:Src|undefined):Row[]|null=>{
 if(s?.phase!=="ready")return null;
 const d=s.data as unknown;
 const l=Array.isArray(d)?d:d&&typeof d==="object"&&Array.isArray((d as {items?:unknown}).items)?(d as {items:unknown[]}).items
  :d&&typeof d==="object"&&Array.isArray((d as {accounts?:unknown}).accounts)?(d as {accounts:unknown[]}).accounts:null;
 return l?l.filter((r):r is Row=>!!r&&typeof r==="object"):null;
};
/** A list that was not read to its end: a figure added up from it is "at least". */
export const partRead=(s:Src|undefined):boolean=>s?.phase==="ready"&&(s.data as {complete?:unknown}|null)?.complete===false;
export const num=(v:unknown):number=>{const n=typeof v==="number"?v:typeof v==="string"&&/^-?\d+$/.test(v)?Number(v):Number.NaN;return Number.isFinite(n)?n:0;};
export const str=(v:unknown):string=>typeof v==="string"?v:"";
/** Several reads at once: ready when all are, otherwise the first state that is not. */
export function joined(...l:(Src|undefined)[]):Src["phase"]{
 for(const p of ["shift","denied","billingOff","off","failed","loading"] as const)if(l.some(s=>(s?.phase??"loading")===p))return p;
 return "ready";
}

/** Whether this hospital asks another person to issue a draft invoice (setting invoice_issue_needs_second_person). */
export const issueNeedsSecond=(s:Src|undefined):boolean=>s?.phase==="ready"&&num((s.data as {settings?:{key?:string;value?:unknown}[]}|null)?.settings?.find(x=>x?.key==="invoice_issue_needs_second_person")?.value)===1;

// ------------------------------------------------------------------ money
export type Money={sum:(list:Row[],field:string,currencyField?:string)=>string;one:(minor:unknown,currency:unknown)=>string;short:(minor:number,currency:string)=>string;name:(currency:string)=>string};
/** " · given back: 2 000 FCFA" after the receipts of today; nothing when no money went back. */
export function givenBack(received:Row[],money:Money,word:string):string{const back=received.filter(c=>num(c.givenBackMinor)>0);return back.length?" · "+word+": "+money.sum(back,"givenBackMinor"):"";}
/** Totals are kept per currency (never added across currencies); the decimals come only from the hospital's currency list. */
export function useMoney(src:Record<string,Src>,lang:Lang):Money{
 const digits:DecimalsMap=src.currencies?.phase==="ready"?decimalsFromCurrencyList(src.currencies.data):{};
 const settings=src.settings?.phase==="ready"?src.settings.data:null;
 const name=(c:string)=>currencyDisplayName(settings,c,lang);
 const one=(minor:unknown,currency:unknown)=>{const c=str(currency);const d=digits[c];return d===undefined?"—":formatMinor(num(minor),d,name(c),lang);};
 const sum=(list:Row[],field:string,currencyField="currency")=>{
  const by=new Map<string,number>();for(const r of list){const c=str(r[currencyField]);if(!c)continue;by.set(c,(by.get(c)??0)+num(r[field]));}
  if(!by.size){const only=Object.keys(digits);return only.length===1?one(0,only[0]):"—";}
  return [...by].map(([c,v])=>one(v,c)).join(" + ");
 };
 const short=(minor:number,currency:string)=>{const d=digits[currency];if(d===undefined)return "—";const major=minor/10**d;
  return major>=1e6?(major/1e6).toFixed(1)+" M":major>=1000?Math.round(major/1000)+" k":String(Math.round(major));};
 return {sum,one,short,name};
}
/** The main currency of a list (the one most rows use), for charts that need a single scale. */
export function mainCurrency(list:Row[],field="currency"):string{
 const n=new Map<string,number>();for(const r of list){const c=str(r[field]);if(c)n.set(c,(n.get(c)??0)+1);}
 return [...n].sort((a,b)=>b[1]-a[1])[0]?.[0]??"";
}
export const isToday=(v:unknown,zone?:string|null,now=new Date())=>typeof v==="string"&&facilityDay(v,zone)===facilityDay(now,zone);

/** "Friday, 4 December 2026" (English) or "vendredi 4 décembre 2026" (French): the hospital's day, as drawn. */
export function dayWords(now:Date,lang:Lang,timeZone?:string|null){
 const day=facilityDay(now,timeZone);if(!day)return "";
 const d=new Date(day+"T00:00:00Z");
 if(lang==="fr")return new Intl.DateTimeFormat("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(d);
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).formatToParts(d).map(x=>[x.type,x.value]));
 return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}
/** A code as plain words: MTN_MOBILE_MONEY -> Mtn mobile money. */
export const words=(code:unknown)=>{const s=str(code).replace(/[_-]+/g," ").trim().toLowerCase();return s?s.charAt(0).toUpperCase()+s.slice(1):"—";};
/** The ways to pay every hospital has, in both languages. Another code of the hospital's list is shown as plain words. */
const TENDER:Record<string,[string,string]>={CASH:["Cash","Espèces"],CARD:["Card","Carte"],MOBILE_MONEY:["Mobile money","Mobile money"],MTN_MOBILE_MONEY:["MTN Mobile Money","MTN Mobile Money"],
 ORANGE_MONEY:["Orange Money","Orange Money"],BANK_TRANSFER:["Bank transfer","Virement bancaire"],CHEQUE:["Cheque","Chèque"],OTHER:["Other","Autre"]};
export const tenderWord=(code:unknown,lang:Lang)=>TENDER[str(code).toUpperCase()]?.[lang==="fr"?1:0]??words(code);
export const initials=(n:string)=>n.split(/\s+/).filter(Boolean).map(w=>w[0]).slice(0,2).join("").toUpperCase()||"—";

// ------------------------------------------------------------------ wording (the drawing is English; French added)
export const TEXT={
 en:{welcome:"Welcome back,",myWork:"My work",actions:"Page actions",figures:"Figures",viewAll:"View all",loading:"Loading…",denied:"Not available to your role",failed:"Could not be read",
  retry:"Try again",allDone:"All done",nothingFollow:"Nothing to follow up",nothingYet:"Nothing yet",notYet:"Not available yet",
  cashier:"Cashier",cashierDept:"Cashier and billing",billingOfficer:"Billing",insuranceOfficer:"Insurance",finance:"Finance",
  takeNext:"Take next payment",findPayment:"Find payment",resumePayment:"Resume payment",attendClaim:"Attend next claim",findAccount:"Find account",resumeClaim:"Resume claim",
  decideNext:"Decide next request",findDocument:"Find document",resumeRec:"Resume reconciliation",resumeSoon:"Not available yet: resuming where you stopped is to be built.",nothingToResume:"No payment is waiting for an answer.",
  waitingToPay:"Waiting to pay",bills:"{n} bills",receivedToday:"Received today",receivedTodayAll:"Received today, all tills",givenBack:"given back",receipts:"{n} receipts",toCollect:"To collect",fromPatients:"from {n} patients",
  waitingSupervisor:"Waiting for supervisor",myRequests:"my requests",
  quick:"Quick actions",takePayment:"Take a payment",myShift:"My shift",reprint:"Reprint or refund",checkPrice:"Check a price",cover:"Cover & permission",printReport:"Print a report",
  nextToPay:"Next to pay",patient:"Patient",bill:"Bill",balance:"Balance",take:"Take payment",
  noShift:"No shift is open.",openShift:"Open my shift",startAmount:"Start amount",cashTaken:"Cash taken in this shift",shiftOpenSince:"Open since",shiftOld:"Your shift has been open since {n}",shiftOldSub:"Hand it over for the count, then open a new one for today",inDrawer:"Should be in the drawer",
  alerts:"Alerts",shiftClosed:"Your shift is closed",shiftClosedSub:"Open it before taking cash",toCheck:"{n} payments to check",toCheckOne:"1 payment to check",toCheckSub:"Mobile money, card or bank",
  requestsWaiting:"{n} requests waiting",requestWaiting:"1 request waiting",refundsToPay:"{n} approved refunds to pay back",refundToPay:"1 approved refund to pay back",refundToPaySub:"Give the money and record it",withSupervisor:"With the supervisor",
  latestReceipts:"Latest receipts",receipt:"Receipt",how:"How",amount:"Amount",state:"State",
  byCategory:"To collect, by category",stillOwed:"Money still owed",noCategory:"The unpaid bills do not say which service they are for.",
  chargesToPost:"Charges to post",fromDepartments:"from departments",draftInvoices:"Draft invoices",secondPerson:"need a second person",toIssue:"to issue",withInsurers:"Claims sent, whole amount",newest100:"newest 100",atLeast:"at least",waitingAnswer:"waiting for answer",
  deniedClaims:"Denied claims",reviseAppeal:"revise or appeal",claimsAction:"Claims needing action",claim:"Claim",toDo:"To do today",postCharges:"Post charges",nWaiting:"{n} waiting",
  issueInvoices:"Issue invoices",nDrafts:"{n} drafts",disputes:"Disputes",nOpen:"{n} open",permissions:"Permissions",claimsByState:"Claims by state",balanceOwed:"Balance owed",
  byVisit:"By kind of visit",inpatient:"Inpatient",outpatient:"Outpatient",insuranceOff:"Insurance is not switched on for this hospital.",billingOff:"Billing is not switched on for this hospital yet. The administrator does it.",noWorkTime:"You have no working time now. The person who keeps your roster puts it right.",
  needsAttention:"Needs attention: ",disputedInvoice:"{n} disputed invoice",claimAwaiting:"{n} claim awaiting the insurer",permAwaiting:"{n} permission awaiting answer",paymentsToCheck:"{n} payments to check",
  waitingApproval:"Waiting approval",discountsRefunds:"discounts, refunds, credit",stillOwedK:"Still owed",byPatients:"by patients",byPatientsNotInvoiced:"by patients, of which {n} not invoiced yet",billsToPay:"Bills to pay",overdue:"{n} overdue",
  decision:"Waiting for your decision",request:"Request",askedBy:"Asked by",you:"You",discount:"Discount",refund:"Refund",credit:"Credit",exemption:"Exemption",depositRefund:"Deposit refund",cancellation:"Cancellation",correction:"Correction",closingDay:"Closing the day",cashierShifts:"Cashier shifts",
  toClose:"{n} to close",noneWaiting:"None waiting",bankRec:"Bank reconciliation",overdueBills:"Overdue bills",nBills:"{n} bills",priceChanges:"Price changes",billsToApprove:"Supplier bills to approve",stockToApprove:"Stock approvals",othersWait:"No billing request waits. {n} other decisions wait: see Closing the day.",moreWait:"{n} more: stock, supplier bills, prices",toApprove:"{n} to approve",
  received7:"Money received, last 7 days",todayDarker:"Today is darker",moneyHeld:"Money held",heldSub:"Cash, mobile money, bank",
  nEmergency:"{n} emergency",emergency:"Emergency",emergencyWaiting:"{n} emergency patients waiting",emergencyWaitingOne:"1 emergency patient waiting",treatFirst:"Treat first, pay after"},
 fr:{welcome:"Bon retour,",myWork:"Mon travail",actions:"Actions de la page",figures:"Chiffres",viewAll:"Tout voir",loading:"Chargement…",denied:"Non accessible à votre rôle",failed:"Lecture impossible",
  retry:"Réessayer",allDone:"Tout est fait",nothingFollow:"Rien à suivre",nothingYet:"Rien pour l’instant",notYet:"Pas encore disponible",
  cashier:"Caissier",cashierDept:"Caisse et facturation",billingOfficer:"Facturation",insuranceOfficer:"Assurance",finance:"Finances",
  takeNext:"Encaisser le suivant",findPayment:"Chercher un paiement",resumePayment:"Reprendre le paiement",attendClaim:"Traiter la demande suivante",findAccount:"Trouver un compte",resumeClaim:"Reprendre la demande",
  decideNext:"Décider la demande suivante",findDocument:"Trouver un document",resumeRec:"Reprendre le rapprochement",resumeSoon:"Pas encore disponible : reprendre là où vous vous êtes arrêté est à construire.",nothingToResume:"Aucun paiement n'attend de réponse.",
  waitingToPay:"En attente de paiement",bills:"{n} factures",receivedToday:"Reçu aujourd’hui",receivedTodayAll:"Reçu aujourd’hui, toutes les caisses",givenBack:"rendu",receipts:"{n} reçus",toCollect:"À encaisser",fromPatients:"de {n} patients",
  waitingSupervisor:"En attente du superviseur",myRequests:"mes demandes",
  quick:"Actions rapides",takePayment:"Encaisser un paiement",myShift:"Mon poste",reprint:"Réimprimer ou rembourser",checkPrice:"Vérifier un prix",cover:"Prise en charge et autorisations",printReport:"Imprimer un rapport",
  nextToPay:"Prochains à payer",patient:"Patient",bill:"Facture",balance:"Solde",take:"Encaisser",
  noShift:"Aucun poste ouvert.",openShift:"Ouvrir mon poste",startAmount:"Fonds de caisse",cashTaken:"Espèces reçues pendant ce poste",shiftOpenSince:"Ouvert depuis",shiftOld:"Votre poste est ouvert depuis le {n}",shiftOldSub:"Remettez-le pour le comptage, puis ouvrez-en un nouveau pour aujourd’hui",inDrawer:"Doit être dans le tiroir",
  alerts:"Alertes",shiftClosed:"Votre poste est clos",shiftClosedSub:"Ouvrez-le avant d’encaisser",toCheck:"{n} paiements à vérifier",toCheckOne:"1 paiement à vérifier",toCheckSub:"Mobile money, carte ou banque",
  requestsWaiting:"{n} demandes en attente",requestWaiting:"1 demande en attente",refundsToPay:"{n} remboursements approuvés à payer",refundToPay:"1 remboursement approuvé à payer",refundToPaySub:"Rendez l’argent et enregistrez-le",withSupervisor:"Chez le superviseur",
  latestReceipts:"Derniers reçus",receipt:"Reçu",how:"Mode",amount:"Montant",state:"État",
  byCategory:"À encaisser, par catégorie",stillOwed:"Argent encore dû",noCategory:"Les factures impayées n’indiquent pas le service concerné.",
  chargesToPost:"Actes à valider",fromDepartments:"venant des services",draftInvoices:"Factures en brouillon",secondPerson:"nécessite une seconde personne",toIssue:"à émettre",withInsurers:"Demandes envoyées, montant total",newest100:"les 100 plus récentes",atLeast:"au moins",waitingAnswer:"en attente de réponse",
  deniedClaims:"Demandes refusées",reviseAppeal:"à corriger ou contester",claimsAction:"Demandes à traiter",claim:"Demande",toDo:"À faire aujourd’hui",postCharges:"Valider les actes",nWaiting:"{n} en attente",
  issueInvoices:"Émettre les factures",nDrafts:"{n} brouillons",disputes:"Contestations",nOpen:"{n} ouvertes",permissions:"Accords préalables",claimsByState:"Demandes par état",balanceOwed:"Soldes dus",
  byVisit:"Par type de visite",inpatient:"Patient hospitalisé",outpatient:"Patient externe",insuranceOff:"L’assurance n’est pas activée pour cet hôpital.",billingOff:"La facturation n’est pas encore activée pour cet hôpital. L’administrateur s’en charge.",noWorkTime:"Vous n’avez pas d’heures de travail en ce moment. La personne qui tient votre planning peut corriger cela.",
  needsAttention:"À traiter : ",disputedInvoice:"{n} facture contestée",claimAwaiting:"{n} demande chez l’assureur",permAwaiting:"{n} accord en attente de réponse",paymentsToCheck:"{n} paiements à vérifier",
  waitingApproval:"En attente d’approbation",discountsRefunds:"remises, remboursements, crédits",stillOwedK:"Encore dû",byPatients:"par les patients",byPatientsNotInvoiced:"par les patients, dont {n} pas encore facturés",billsToPay:"Factures fournisseurs à payer",overdue:"{n} en retard",
  decision:"En attente de votre décision",request:"Demande",askedBy:"Demandé par",you:"Vous",discount:"Remise",refund:"Remboursement",credit:"Crédit",exemption:"Exonération",depositRefund:"Remboursement d’avance",cancellation:"Annulation",correction:"Correction",closingDay:"Clôture de la journée",cashierShifts:"Sessions de caisse",
  toClose:"{n} à clôturer",noneWaiting:"Aucune en attente",bankRec:"Rapprochement bancaire",overdueBills:"Factures en retard",nBills:"{n} factures",priceChanges:"Changements de prix",billsToApprove:"Factures fournisseurs à approuver",stockToApprove:"Approbations de stock",othersWait:"Aucune demande de facturation en attente. {n} autres décisions attendent : voir la clôture de la journée.",moreWait:"{n} de plus : stock, factures fournisseurs, prix",toApprove:"{n} à approuver",
  received7:"Encaissements, 7 derniers jours",todayDarker:"Aujourd’hui est plus foncé",moneyHeld:"Fonds détenus",heldSub:"Espèces, mobile money, banque",
  nEmergency:"{n} urgence(s)",emergency:"Urgence",emergencyWaiting:"{n} patients en urgence en attente",emergencyWaitingOne:"1 patient en urgence en attente",treatFirst:"Soigner d’abord, payer après"}
} as const;
export type T={[K in keyof (typeof TEXT)["en"]]:string};
export const fill=(s:string,n:number|string)=>s.replace("{n}",String(n));

/** Payment, refund and claim states in words. */
const STATE:Record<string,[string,string,"ok"|"warn"|"urg"|"info"|"off"]>={CONFIRMED:["Paid","Payé","ok"],INITIATED:["Started","Commencé","warn"],UNKNOWN_PENDING_LOOKUP:["Not checked","Non vérifié","warn"],
 FAILED:["Failed","Échoué","urg"],REVERSED:["Reversed","Annulé","off"],REQUESTED:["Waiting","En attente","warn"],DRAFT:["Draft","Brouillon","off"],VALIDATED:["Validated","Validée","info"],
 SUBMITTED:["Submitted","Envoyée","warn"],ADJUDICATED:["Adjudicated","Jugée","info"],APPEALED:["Appealed","Contestée","warn"],SETTLED:["Settled","Réglée","ok"],CANCELLED:["Cancelled","Annulée","off"]};
export const stateOf=(code:unknown,lang:Lang):[string,"ok"|"warn"|"urg"|"info"|"off"]=>{const s=STATE[str(code)];return s?[lang==="fr"?s[1]:s[0],s[2]]:[words(code),"warn"];};
/** The state of a receipt, worked out by the same rule as the Receipts & refunds page, so that both pages always say the same. */
const RECEIPT:Record<string,[string,string,"ok"|"warn"|"urg"|"info"|"off"]>={Paid:["Paid","Payé","ok"],Refunded:["Refunded","Remboursé","ok"],"Partly refunded":["Partly refunded","Remboursé en partie","warn"],
 "Refund requested":["Refund requested","Remboursement demandé","warn"],"Refund approved":["Refund approved","Remboursement approuvé","warn"],Waiting:["Waiting","En attente","warn"],
 "Not received":["Not received","Non reçu","urg"],Cancelled:["Cancelled","Annulé","off"]};
export const receiptStateOf=(payment:Row,refunds:Row[],lang:Lang):[string,"ok"|"warn"|"urg"|"info"|"off"]=>{const s=RECEIPT[receiptState(payment,refunds)];return [lang==="fr"?s[1]:s[0],s[2]];};
/** Service category of a bill when the read gives it (orderCategory). */
export const CATEGORY:Record<string,[string,string]>={CONSULTATION:["Consultation","Consultation"],LAB_TEST:["Laboratory","Laboratoire"],IMAGING:["Imaging","Imagerie"],
 MEDICATION:["Pharmacy","Pharmacie"],PROCEDURE:["Procedures","Actes"],WARD:["Ward","Hospitalisation"],THEATRE:["Theatre","Bloc opératoire"],MATERNITY:["Maternity","Maternité"],OTHER:["Other","Autre"],INVOICE:["Other","Autre"]};
