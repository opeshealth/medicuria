/** The printable lists of billing and insurance. The rows are made in lib/print-lists/billing.ts; here is only where each list is read. */
import {Baby,Banknote,BedDouble,BookOpen,CalendarDays,CircleOff,CreditCard,Hash,Landmark,Moon,ReceiptText,Scissors,ScrollText,ShieldCheck,Stethoscope,Syringe,Undo2,WalletCards} from "lucide-react";
import {readFacilityProfile} from "../../../lib/facility-configuration/facility-settings";
import {facilityDay,showDateTime} from "../../../lib/facility-format";
import {GROUPS,budgetsSheet,chargeCodeSheet,dayPaymentsSheet,givenSheet,groupName,leftAtNightSheet,monthDays,moneyOf,monthPaymentsSheet,paymentsOf,payersSheet,priceSheet,rulesSheet,shiftsSheet,unpaidSheet,unpricedSheet,waysSheet,type Row,type When} from "../../../lib/print-lists/billing";
import {billingStateWords} from "../../../lib/beds/discharge-payment.mjs";
import {ListReadError,readAll,readExtra,readJson} from "../read";
import type {Bi,Ctx,Option,PrintGroup,PrintList} from "../types";

const BILLING_API="/api/billing-and-cashier/proxy/",M20="/api/insurance/proxy/",OPS="/api/operations/proxy/";
type Page={items:Row[];total:number;hasMore?:boolean;nextCursor?:string|null};

/** The hospital's date format and time zone, read with each list: the paper must not carry another clock's dates. */
async function whenOf():Promise<When>{
 const p=await readFacilityProfile(),show=(v:unknown,part:"date"|"time")=>v===null||v===undefined||v===""||Number.isNaN(new Date(v as string).getTime())?null:showDateTime(v as string,p.values,{part},p.timeZone);
 return {date:v=>show(v,"date"),time:v=>show(v,"time"),day:v=>v===null||v===undefined?"":facilityDay(v as string,p.timeZone)};
}
async function tools(c:Ctx){
 const [currencies,settings,when]=await Promise.all([readExtra<Row[]>(BILLING_API+"config/currencies",c.signal),readExtra<unknown>(BILLING_API+"settings",c.signal),whenOf()]);
 return {lang:c.lang,money:moneyOf(currencies,settings,c.lang),when};
}
/** Every page of a list with a cursor, 200 lines at a time. */
const cursor=(path:string,signal?:AbortSignal)=>readAll<Page,Row>(BILLING_API+path+"&limit=200",p=>p.items,p=>{
 if(!p.hasMore)return null;if(!p.nextCursor)throw new ListReadError("unavailable");return BILLING_API+path+"&limit=200&after="+encodeURIComponent(p.nextCursor);},signal);
/** Every page of a list with an offset and a total: the first page says how many there are, the others are read together. */
async function offsets(path:string,key:(r:Row)=>string,signal?:AbortSignal):Promise<Row[]>{
 const url=(at:number)=>BILLING_API+path+"?limit=200&offset="+at,first=await readJson<Page>(url(0),signal),total=Number(first.total)||0;
 const rest=await Promise.all(Array.from({length:Math.max(0,Math.ceil(total/200)-1)},(_,i)=>readJson<Page>(url((i+1)*200),signal)));
 const by=new Map<string,Row>();for(const p of [first,...rest])for(const r of p.items)by.set(key(r),r);
 // A line that moved while the pages were read: a part is never printed as if it were the whole list.
 if(by.size<total)throw new ListReadError("unavailable");
 return [...by.values()];
}
async function optional<T>(read:Promise<T>,signal?:AbortSignal):Promise<T|null>{try{return await read;}catch(e){if(signal?.aborted)throw e;return null;}}
/** The payments of a period from the books (kind PAYMENT), page by page: that list has days and no end, the payments list stops at 200. */
async function payments(from:string,to:string,signal?:AbortSignal){
 const url=(at:number)=>BILLING_API+"ledger/journals?kind=PAYMENT&from="+from+"&to="+to+"&limit=200&offset="+at;
 return readAll<Row[],Row>(url(0),p=>p,(p,read)=>p.length<200?null:url(read),signal);
}
const tenders=(signal?:AbortSignal)=>readJson<Row[]>(BILLING_API+"config/tender-types",signal);
/** The names of the staff behind account references; a job that may not read the staff list prints no name. */
async function staffNames(signal?:AbortSignal):Promise<(id:unknown)=>string|null>{
 const staff=await readExtra<{items?:Row[]}>("/api/hr/proxy/staff-directory",signal),names=new Map<string,string>();
 for(const p of staff?.items??[])for(const id of [p.id,p.userRef])if(id&&String(p.displayName??"").trim())names.set(String(id),String(p.displayName).trim());
 return id=>names.get(String(id))??null;
}
const payers=(signal?:AbortSignal)=>readJson<Row[]>(M20+"payers?limit=100",signal);

/** The price list of one department, for the people of that department to verify. Laboratory, imaging and medicines have their own with the details of the test, examination or medicine. */
const departmentPrices=(group:(typeof GROUPS)[number],ref:string,icon:PrintList["icon"],title:Bi):PrintList=>({id:"billing-prices-"+group.toLowerCase(),read:"billing",title,say:["Every price in force of this department","Tous les prix en vigueur de ce service"],icon,ref,module:"M19",
 load:async c=>{const [t,rows]=await Promise.all([tools(c),cursor("price-list?inForce=true&group="+group+"&sort=name",c.signal)]);return priceSheet(rows,t,group);}});

export const BILLING:PrintGroup={id:"billing",title:["Billing and insurance","Facturation et assurance"],icon:Banknote,lists:[
 {id:"billing-prices",read:"billing",title:["Hospital price list","Tarif des prestations"],say:["Every price in force, by department","Tous les prix en vigueur, par service"],icon:ScrollText,ref:"PRI",module:"M19",
  params:[{key:"department",label:["Department","Service"],kind:"choice",options:({lang}):Option[]=>[{value:"ALL",label:lang==="fr"?"Tous les services":"All departments"},...GROUPS.map(g=>({value:g,label:groupName(g,lang)}))]}],
  load:async c=>{const wanted=c.param.department,groups=GROUPS.filter(g=>!wanted||wanted==="ALL"||g===wanted);
   const read=Promise.all(groups.map(g=>cursor("price-list?inForce=true&group="+g+"&sort=name",c.signal)))
    // A job that only consults the settings (the director) reads the same prices without departments.
    .then(x=>({rows:x.flat(),narrow:false}),async e=>{if(!(e instanceof ListReadError)||e.kind!=="forbidden"||groups.length<GROUPS.length)throw e;return {rows:await readJson<Row[]>(BILLING_API+"tariff-prices",c.signal),narrow:true};});
   const [t,x]=await Promise.all([tools(c),read]);return priceSheet(x.rows,t,wanted,x.narrow);}},
 departmentPrices("CONSULTATION","PRCO",Stethoscope,["Consultation price list","Tarif des consultations"]),
 departmentPrices("WARD","PRWA",BedDouble,["Ward and bed price list","Tarif des hospitalisations et des lits"]),
 departmentPrices("THEATRE","PRTH",Scissors,["Theatre price list","Tarif du bloc opératoire"]),
 departmentPrices("PROCEDURES","PRAC",Syringe,["Procedures price list","Tarif des actes"]),
 departmentPrices("MATERNITY","PRMA",Baby,["Maternity price list","Tarif de la maternité"]),
 {id:"billing-unpriced",read:"billing",title:["Services without a price","Prestations sans prix"],say:["Services that cannot be billed until a price is set","Prestations non facturables tant qu’un prix manque"],icon:CircleOff,ref:"NOP",module:"M19",
  load:async c=>{const [t,codes,prices,mappings,given]=await Promise.all([tools(c),cursor("config/charge-codes/page?status=ACTIVE",c.signal),readJson<Row[]>(BILLING_API+"tariff-prices",c.signal),readExtra<Row[]>(BILLING_API+"config/service-tariffs",c.signal),
   optional(offsets("worklists/unpriced",r=>r.sourceKind+"|"+r.sourceRef,c.signal),c.signal)]);return unpricedSheet(codes,prices,mappings,given,t);}},
 {id:"billing-ways-to-pay",read:"billing",title:["Ways to pay","Modes de paiement"],say:["Cash, card, mobile money and the others, with their account","Espèces, carte, mobile money et autres, avec leur compte"],icon:CreditCard,ref:"WAY",module:"M19",
  load:async c=>{const [t,ways,accounts]=await Promise.all([tools(c),tenders(c.signal),readExtra<Row[]>(BILLING_API+"config/ledger-accounts",c.signal)]);return waysSheet(ways,accounts,t);}},
 {id:"billing-insurers",title:["Insurers and payers","Assureurs et payeurs"],say:["Each insurer with its plan and terms","Chaque assureur avec sa formule et ses conditions"],icon:ShieldCheck,ref:"INS",module:"M20",read:"insurers",landscape:true,
  load:async c=>{const [t,p]=await Promise.all([tools(c),payers(c.signal)]);return payersSheet(p,t);}},
 {id:"billing-insurance-rules",title:["Insurance plan and coverage rules","Formule d’assurance et règles de prise en charge"],say:["What one insurer accepts and what needs permission","Ce qu’un assureur accepte et ce qui demande son accord"],icon:BookOpen,ref:"COV",module:"M20",read:"insurers",
  params:[{key:"payer",label:["Insurer","Assureur"],kind:"choice",options:async({lang,signal}):Promise<Option[]>=>(await payers(signal)).filter(p=>p.status!=="REFUSED").map(p=>({value:String(p.id),label:[p.name,p.plan_name].filter(Boolean).join(" · ")})).sort((a,b)=>a.label.localeCompare(b.label,lang))}],
  load:async c=>{const id=c.param.payer,[t,all,rules]=await Promise.all([tools(c),payers(c.signal),id?readJson<Row[]>(M20+"rules/"+id,c.signal):[]]);return rulesSheet(all.find(p=>String(p.id)===id),rules,t);}},
 {id:"billing-payments-day",read:"billing",title:["Payments received in a day","Paiements reçus dans la journée"],say:["Every payment of the day, with totals for each way to pay","Chaque paiement du jour, avec le total de chaque mode"],icon:ReceiptText,ref:"PAY",module:"M19",signs:true,
  params:[{key:"day",label:["Day","Jour"],kind:"date"}],
  load:async c=>{const day=c.param.day,[t,journals,details,ways]=await Promise.all([tools(c),payments(day,day,c.signal),readExtra<Row[]>(BILLING_API+"payments?status=CONFIRMED",c.signal),tenders(c.signal)]);return dayPaymentsSheet(paymentsOf(journals,details),ways,t,day);}},
 {id:"billing-payments-month",read:"billing",title:["Payments received in a month","Paiements reçus dans le mois"],say:["The money of each day, by way to pay","L’argent de chaque jour, par mode de paiement"],icon:CalendarDays,ref:"PAYM",module:"M19",landscape:true,signs:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  load:async c=>{const [from,to]=monthDays(c.param.month),[t,journals,ways]=await Promise.all([tools(c),payments(from,to,c.signal),tenders(c.signal)]);return monthPaymentsSheet(paymentsOf(journals,null),ways,t,c.param.month);}},
 {id:"billing-shifts",read:"billing",title:["Cashier shifts","Postes de caisse"],say:["The shifts of a month: expected, counted and difference","Les postes du mois : attendu, compté et écart"],icon:WalletCards,ref:"SHI",module:"M19",landscape:true,signs:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  load:async c=>{const [t,closed,submitted,open,staff]=await Promise.all([tools(c),readJson<Row[]>(BILLING_API+"shifts?status=CLOSED",c.signal),readExtra<Row[]>(BILLING_API+"shifts?status=SUBMITTED",c.signal),readExtra<Row[]>(BILLING_API+"shifts?status=OPEN",c.signal),staffNames(c.signal)]);
   return shiftsSheet([{state:"CLOSED",rows:closed},{state:"SUBMITTED",rows:submitted},{state:"OPEN",rows:open}],staff,t,c.param.month);}},
 {id:"billing-unpaid",read:"billing",title:["Unpaid bills","Factures impayées"],say:["Who still owes the hospital, the oldest first","Qui doit encore à l’hôpital, les plus anciens d’abord"],icon:Landmark,ref:"DUE",module:"M19",landscape:true,
  load:async c=>{const [t,rows]=await Promise.all([tools(c),offsets("worklists/unpaid",r=>r.billState+"|"+r.rowId,c.signal)]);return unpaidSheet(rows,t);}},
 // No right is named here: the hospital director may read it too (setting discharge_release_jobs), and the service decides.
 {id:"billing-left-at-night",title:["Patients who left unpaid at night","Patients sortis la nuit sans payer"],say:["Who the ward let go, what they owed and owe now, and why","Qui est sorti, ce qui était dû et l’est encore, et pourquoi"],icon:Moon,ref:"NIG",module:"M19",landscape:true,signs:true,
  params:[{key:"show",label:["Show","Afficher"],kind:"choice",options:({lang}):Option[]=>lang==="fr"?[{value:"OWED",label:"Ceux qui doivent encore"},{value:"MONTH",label:"Toutes les sorties du mois choisi"}]:[{value:"OWED",label:"Those who still owe"},{value:"MONTH",label:"Every departure of the chosen month"}]},
   {key:"month",label:["Month","Mois"],kind:"month"}],
  load:async c=>{const month=c.param.show==="MONTH"?c.param.month:null,[from,to]=month?monthDays(month):["",""];
   const [t,x,staff]=await Promise.all([tools(c),readJson<{left:Row[];leftMore?:boolean}>(BILLING_API+"discharges/waiting"+(month?"?from="+from+"&to="+to:""),c.signal),staffNames(c.signal)]);
   return leftAtNightSheet(x.left,x.leftMore===true,staff,billingStateWords,t,month);}},
 {id:"billing-refunds",read:"billing",title:["Refunds, discounts and write-offs","Remboursements, remises et abandons"],say:["Money given back or given up in a month","L’argent rendu ou abandonné dans le mois"],icon:Undo2,ref:"REF",module:"M19",landscape:true,signs:true,
  params:[{key:"month",label:["Month","Mois"],kind:"month"}],
  load:async c=>{const [from,to]=monthDays(c.param.month),days="?from="+from+"&to="+to,x=(p:string)=>readExtra<Row[]>(p,c.signal),[t,refunds,deposits,credits,discounts,writeOffs,names]=await Promise.all([tools(c),readJson<Row[]>(BILLING_API+"refunds"+days,c.signal),x(BILLING_API+"deposit-refunds"+days),x(BILLING_API+"credit-notes"),x(BILLING_API+"worklists/discount-requests"),x(M20+"claim-writeoffs?limit=100"),x(M20+"payers?limit=100")]);
   return givenSheet({refunds,deposits,credits,discounts,writeOffs,payers:names},t,c.param.month);}},
 {id:"billing-charge-codes",read:"billing",title:["Charge codes","Codes de facturation"],say:["Every code with its unit, tax and income account","Chaque code avec son unité, sa taxe et son compte"],icon:Hash,ref:"COD",module:"M19",
  params:[{key:"state",label:["State","État"],kind:"choice",options:({lang}):Option[]=>lang==="fr"?[{value:"ACTIVE",label:"En service"},{value:"DRAFT",label:"À approuver"},{value:"RETIRED",label:"Arrêtés"}]:[{value:"ACTIVE",label:"In use"},{value:"DRAFT",label:"Waiting for approval"},{value:"RETIRED",label:"Ended"}]}],
  load:async c=>{const state=c.param.state||"ACTIVE",[t,codes,mappings,taxes,accounts]=await Promise.all([tools(c),cursor("config/charge-codes/page?status="+state,c.signal),readExtra<Row[]>(BILLING_API+"config/service-tariffs",c.signal),readExtra<Row[]>(BILLING_API+"config/tax-rates",c.signal),readExtra<Row[]>(BILLING_API+"config/ledger-accounts",c.signal)]);
   return chargeCodeSheet(codes,mappings,taxes,accounts,state,t);}},
 {id:"billing-budgets",title:["Buying budgets","Budgets d’achat"],say:["Limit, ordered and left for each budget","Prévu, engagé et restant pour chaque budget"],icon:Landmark,ref:"BUD",module:"M21",
  load:async c=>{const [t,rows]=await Promise.all([tools(c),readJson<Row[]>(OPS+"M21/procurement/office/budgets?limit=100",c.signal)]);return budgetsSheet(rows,t);}},
]};
