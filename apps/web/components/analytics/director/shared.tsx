/**
 * Shared by every page of the hospital director's workspace: the list of pages and jobs, the calls to the services through the web
 * proxy, the readers (one small hook per kind of list), and the pure helpers for money, dates and sorting.
 * No page is drawn here, and this file imports none of the other director files.
 */
import {Activity,ArrowLeftRight,Banknote,Bell,ChartColumn,CircleHelp,ClipboardCheck,Download,Hospital,ListChecks,Megaphone,Package,Paperclip,Settings,Shield,SquareCheck,Users,
 Wallet,type LucideIcon} from "lucide-react";
import {useEffect,useState} from "react";
import {Btn,Card,Empty,NotConnected,Row,Table} from "../../dashboards/dw/dw";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {currencyNameNow} from "../../../lib/currency-words";
import type {FlatRow,StatArea} from "../../../lib/statistics/types";
import {Busy} from "../../statistics/ui";

export type View="home"|"approvals"|"money"|"activity"|"departments"|"staff"|"supplies"|"quality"|"followup"|"announce"|"delegation"|"reports"|"settings"|"account"
 |"notices"|"help";
type Role="director"|"acting"|"deputy";
export const PAGE:Record<View,{icon:LucideIcon;en:string;fr:string}>={
 home:{icon:ClipboardCheck,en:"My work",fr:"Mon travail"},approvals:{icon:SquareCheck,en:"Approvals",fr:"Approbations"},money:{icon:Banknote,en:"Money",fr:"Finances"},
 activity:{icon:Activity,en:"Hospital activity",fr:"Activité"},
 departments:{icon:Hospital,en:"Departments",fr:"Services"},staff:{icon:Users,en:"Staff",fr:"Personnel"},supplies:{icon:Package,en:"Supplies",fr:"Approvisionnement"},
 quality:{icon:Shield,en:"Quality and safety",fr:"Qualité et sécurité"},
 followup:{icon:ListChecks,en:"Action follow-up",fr:"Suivi des actions"},announce:{icon:Megaphone,en:"Announcements",fr:"Annonces"},
 delegation:{icon:ArrowLeftRight,en:"Delegation",fr:"Délégation"},reports:{icon:ChartColumn,en:"Reports",fr:"Rapports"},
 settings:{icon:Settings,en:"Control panel",fr:"Panneau de contrôle"},account:{icon:Wallet,en:"Director’s account",fr:"Compte du directeur"},
 notices:{icon:Bell,en:"Notifications",fr:"Notifications"},help:{icon:CircleHelp,en:"Help",fr:"Aide"},
};
const ALL:View[]=["home","approvals","money","activity","departments","staff","supplies","quality","followup","announce","delegation","reports","settings","account",
 "notices","help"];
export const MENUS:Record<Role,View[]>={director:ALL,acting:ALL.filter(v=>v!=="settings"),
 // As drawn, the deputy confirms or refuses the director's entries in the account, and records none.
 deputy:["home","approvals","account","settings","notices","help"]};
export const isView=(v:string|null):v is View=>!!v&&(ALL as string[]).includes(v);
/** The signed-in job decides the view: R38A is the acting director, R38D the deputy (second signature), anything else the director.
 *  ?role= only narrows: the director may preview the acting or deputy view; an acting director or deputy can never widen to the director's view.
 *  Presentation only: every action is still checked by the service. */
export const roleOf=(profile:string|null|undefined,asked:string|null):Role=>{
 const own:Role=profile==="R38A"?"acting":profile==="R38D"?"deputy":"director";
 if(own==="director"&&(asked==="acting"||asked==="deputy"))return asked;
 return own;
};
export const TITLE:Record<Role,[string,string]>={director:["Hospital director","Direction de l’hôpital"],acting:["Acting director","Direction par intérim"],
 deputy:["Deputy director (second signature)","Direction adjointe (seconde signature)"]};
export const AREAS:readonly StatArea[]=["outpatient","triage","inpatient","surgery","finance"];
/** Screens that own each kind of work. A drawn page of its own is preferred where one exists (HR, stores); else the catalogue screen. */
type Link={label:[string,string];href:string;module?:string;/** The list that page is about, when the module alone is not enough. */read?:string};
/** Where billing decides refunds, credit, exemptions and prices. */
export const BILLING_APPROVALS="/workforce/billing/billing-account?tab=approvals";
/** The one control panel of the hospital (27 December 2026): the director, the deputy and the administrators open the same address. */
export const CONTROL_PANEL=screenPath("M29-S01")+"?view=settings";
/** Where an old address of the director's own settings page leads now: the section that has what stood there. */
export const panelAddress=(part:string|null,lang:string|null)=>CONTROL_PANEL+(part==="work-by-job"?"&section=access&area=M33":"&section=profile")+(lang==="fr"||lang==="en"?"&lang="+lang:"");
/** Where the director declares, lowers or ends a mass casualty alert. */
export const MASS_CASUALTY="/workforce/emergency?view=mass";
export const LINKS:Partial<Record<View,Link[]>>={
 approvals:[{label:["Payroll approval","Approbation de la paie"],href:screenPath("M24-S06"),module:"M24"},
  {label:["Purchase requests","Demandes d’achat"],href:screenPath("M21-S03"),module:"M21"},
  {label:["Billing and price approvals","Approbations de facturation et de tarifs"],href:BILLING_APPROVALS,module:"M19"},
  {label:["Hospital settings approvals","Approbations des paramètres"],href:CONTROL_PANEL+"&section=approvals",module:"M29"}],
 staff:[{label:["Recruitment requests","Demandes de recrutement"],href:"/workforce/hr/list/vacancies",module:"M24"},
  {label:["Staff directory","Annuaire du personnel"],href:"/workforce/hr/directory",module:"M24"},
  {label:["Roster","Planning"],href:"/workforce/hr/roster",module:"M24"},{label:["Attendance","Présences"],href:"/workforce/hr/attendance",module:"M24"},
  {label:["Employment","Emploi"],href:"/workforce/hr/employment",module:"M24"}],
 supplies:[{label:["Stock requests of the stores","File des demandes du magasin"],href:"/workforce/stores/request-queue",module:"M22"},
  {label:["Stock items","Articles en stock"],href:"/workforce/stores/items",module:"M22"},
  {label:["Purchase requests","Demandes d’achat"],href:screenPath("M21-S03"),module:"M21"}],
 quality:[{label:["Mass casualty","Afflux massif de victimes"],href:MASS_CASUALTY,module:"M29"},
  {label:["Emergency access review","Revue des accès d’urgence"],href:screenPath("M33-S07"),module:"M33"},
  {label:["Audit log","Journal d’audit"],href:screenPath("M34-S01"),module:"M34"},
  {label:["Privacy requests and incidents","Demandes et incidents de confidentialité"],href:screenPath("M32-S05"),module:"M32",read:"privacyOffice"}],
 reports:[{label:["Prepare and submit reports","Préparer et transmettre les rapports"],href:screenPath("M28-S24"),module:"M28"},
  {label:["Report archive","Archives des rapports"],href:screenPath("M28-S25"),module:"M28"},
  {label:["Report forms","Formulaires de rapport"],href:screenPath("M28-S27"),module:"M28"}],
 money:[{label:["Billing and finance","Facturation et finance"],href:screenPath("M19-S08"),module:"M19"}],
};
export const rowOf=(rows:FlatRow[],key:string)=>rows.find(r=>r.indicatorKey===key&&r.breakdown==="");
export const num=(r:FlatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==""&&Number.isFinite(Number(r.value))?Number(r.value):null;
export const bucketsOf=(rows:FlatRow[],key:string,dim:string)=>rows.filter(r=>r.indicatorKey===key&&r.status==="OBSERVED"&&Object.keys(r.dims).length===1
 &&r.dims[dim]!==undefined);
export type Incident={incidentId:string;number?:number|null;immediateAction?:string|null;category:string;severity:string;harm:string|null;description:string;
 occurredAt:string;reportedAt:string;status:string;place:string|null;version?:number;assigneeId?:string|null;reportedByMe?:boolean;ownCloseAllowed?:boolean;closingNote?:string|null;
 closedAt?:string|null;closedById?:string|null;
 assignedToMe?:boolean;assignmentNote?:string|null;affectedPerson?:string|null;sequenceOfEvents?:string|null;contributingFactors?:string|null;prevention?:string|null;
 witness?:string|null;whyItHappened?:string|null;reviewDueAt?:string|null};
export function useIncidents(on:boolean,tick=0){
 const [rows,setRows]=useState<Incident[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/incidents/proxy/reports?scope=unit&limit=100",
    {headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404){setRows("denied");return;}
   const b=await r.json().catch(()=>null) as {incidents?:Incident[]}|null;
   setRows(r.ok&&Array.isArray(b?.incidents)?b!.incidents!:"unavailable");
  }catch{if(!c.signal.aborted)setRows("unavailable");}})();
  return()=>c.abort();
 },[on,tick]);
 return rows;
}
/** A list of the director governance service (operations-core V610). The service checks gov:read; a refusal keeps the drawn "Not connected" table. */
export type GovRow=Record<string,unknown>;
export function useGovList(path:"complaints"|"actions"|"budgets",on:boolean,tick=0){
 const [rows,setRows]=useState<GovRow[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/operations/proxy/governance/"+path,
    {headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404||r.status===503){setRows("denied");return;}
   const b=await r.json().catch(()=>null) as {items?:GovRow[]}|null;
   setRows(r.ok&&Array.isArray(b?.items)?b!.items!:"unavailable");
  }catch{if(!c.signal.aborted)setRows("unavailable");}})();
  return()=>c.abort();
 },[path,on,tick]);
 return rows;
}
/** Latest audit events of this facility (audit service GET /events, m34:search; the service scopes to the viewer's cell and facility).
 * Read only: the director job holds the audit read overview (pilot-roles.catalog). A refusal keeps the drawn "Not connected" table. */
type AuditRow={id:string;occurred_at?:string;source_actor?:string;action?:string;outcome?:string};
export function useAuditLatest(on:boolean){
 const [rows,setRows]=useState<AuditRow[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/audit/proxy/events?limit=10",
    {headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404||r.status===503){setRows("denied");return;}
   const b=await r.json().catch(()=>null) as unknown;
   setRows(r.ok&&Array.isArray(b)?(b as AuditRow[]).filter(x=>x&&typeof x.id==="string"):"unavailable");
  }catch{if(!c.signal.aborted)setRows("unavailable");}})();
  return()=>c.abort();
 },[on]);
 return rows;
}
/** One read for a director card: the service checks the permission and the facility; 401/403/404/503 keeps the drawn "Not connected" line. */
export function useRead<T>(url:string,on:boolean,pick:(b:unknown)=>T|null,tick=0,
 /** Rows of one page, for a list that is longer than one answer: the next pages are read too, so nothing is missed. */pageOf=0){
 const [v,setV]=useState<T|null|"denied"|"unavailable">(null);
 // Another address is another record: the answer of the one before is never shown under it.
 const [of,setOf]=useState(url);if(of!==url){setOf(url);setV(null);}
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404||r.status===503){setV("denied");return;}
   let b=await r.json().catch(()=>null) as unknown;
   // At most 5000 rows. A page that fails makes the whole list "not read": a part of it is never shown as all of it.
   if(r.ok&&pageOf&&Array.isArray(b))for(let last=b.length,at=pageOf;last===pageOf&&at<5000;at+=pageOf){
    const n=await fetch(url+"&offset="+at,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
    const more=n.ok?await n.json().catch(()=>null) as unknown:null;if(!Array.isArray(more)){setV("unavailable");return;}
    b=[...b as unknown[],...more];last=more.length;}
   const out=r.ok?pick(b):null;setV(out===null?"unavailable":out);
  }catch{if(!c.signal.aborted)setV("unavailable");}})();
  return()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url,on,tick]);
 return v;
}
export type DRow=Record<string,unknown>;
/** The HR service names its fields firstName-style; older answers used first_name. Both are read. */
export const either=(r:DRow,a:string,b:string):string=>String(r[a]??r[b]??"");
/** A calendar day or an instant's day as the hospital writes it: 23/12/2026. */
export const dmy=(v:unknown):string=>/^\d{4}-\d\d-\d\d/.test(String(v??""))?String(v).slice(0,10).split("-").reverse().join("/"):"—";
/** The title over licences and contracts that end soon. The days are the hospital's own (setting hr_expiry_warning_days), as the HR service answers them. */
export const expiringTitle=(fig:unknown,tr:(en:string,fr:string)=>string):string=>{const days=fig&&typeof fig==="object"?Number((fig as DRow).withinDays):NaN;
 return days>0?tr(`Expiring in ${days} days`,`Expire sous ${days} jours`):tr("Expiring soon","Expire bientôt");};
/** Which line a command is for: exactly the record that was clicked, still in the state the command needs. Never "the first one". */
export const sameRecord=<T extends DRow>(rows:T[]|unknown,field:string,id:unknown,state:string):T|undefined=>Array.isArray(rows)&&id!=null
 ?(rows as T[]).find(x=>x[field]===id&&x.state===state):undefined;
export const listOf=(b:unknown):DRow[]|null=>Array.isArray(b)?b as DRow[]
 :b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?(b as {items:DRow[]}).items:null;
/** The operations double-submit token (cookie set at sign-in), sent with every change. */
export function opsCsrf(){
 if(typeof document==="undefined")return "";
 const pair=document.cookie.split("; ").find(x=>x.startsWith("__Host-synq_ops_csrf="));
 return pair?decodeURIComponent(pair.split("=").slice(1).join("=")):"";
}
/** One change to the governance service: a new command id each time the form is sent; returns the refusal code, or nothing when saved. */
export async function govPost(path:string,body:Record<string,unknown>,commandId:string=crypto.randomUUID()):Promise<string|void>{
 try{
  const r=await fetch("/api/operations/proxy/governance/"+path,{method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":opsCsrf()},body:JSON.stringify({commandId,...body})});
  if(r.ok)return;
  const b=await r.json().catch(()=>null) as {error?:unknown}|null;
  return typeof b?.error==="string"?b.error:String(r.status);
 }catch{return "unavailable";}
}
/** An amount typed in the currency's main unit, as whole minor units (the currency's own decimals); null when it is not a positive amount. */
export function toMinor(typed:string,currency:unknown):number|null{
 const t=typed.trim().replace(/\s/g,"").replace(",",".");
 if(!/^\d+(?:\.\d+)?$/.test(t))return null;
 const d=currencyDigits(currency);const [w,f=""]=t.split(".");
 if(f.length>d)return null;
 const n=Number(w)*10**d+Number((f+"0".repeat(d)).slice(0,d)||"0");
 return Number.isSafeInteger(n)&&n>0?n:null;
}
/** Local search and "Sort: As listed / By name" over rows already read (no new request). */
export function searchSort<T>(rows:T[],q:string,sort:"listed"|"name",name:(x:T)=>string):T[]{
 const k=q.trim().toLowerCase();
 const f=k?rows.filter(x=>JSON.stringify(x).toLowerCase().includes(k)):rows;
 return sort==="name"?[...f].sort((a,b)=>name(a).localeCompare(name(b))):f;
}
/** A calendar day plus n days (YYYY-MM-DD). */
export function addDays(d:string,n:number):string{const t=new Date(d+"T00:00:00Z");t.setUTCDate(t.getUTCDate()+n);return t.toISOString().slice(0,10);}
/** The instant a calendar day starts in the hospital's time zone (setting), as an ISO instant; empty until the time zone is known. The browser knows
 *  the date before the hospital profile has arrived, and Intl throws on an empty zone: that closed the whole page (training fault T29). */
export function dayStart(d:string,zone:string|null|undefined):string{
 if(!d||!zone)return "";
 const guess=new Date(d+"T00:00:00Z");
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",
  second:"2-digit"}).formatToParts(guess).map(x=>[x.type,
   x.value]));
 const local=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second));
 return new Date(guess.getTime()-(local-guess.getTime())).toISOString();
}
/** Money received, as the cashier and finance count it: payments of bills and deposits (a direct payment at the desk is kept as a deposit). null: a service that does not give the deposits. */
export const receivedOf=(x:DRow):number|null=>x.depositsMinor==null?null:nOf(x.revenueMinor)+nOf(x.depositsMinor);
/** One money figure per currency from the billing money summary (M19), each with the currency's own decimals. receivedMinor is worked out here (receivedOf). */
export function summaryFigure(rows:unknown,field:"revenueMinor"|"receivedMinor"|"invoicedMinor"|"owedByInsurersMinor"|"paidBackMinor",lang:"en"|"fr"="en"):string|null{
 if(!Array.isArray(rows)||rows.length===0)return null;
 const l=(rows as DRow[]).map(x=>field==="receivedMinor"?{...x,receivedMinor:receivedOf(x)??nOf(x.revenueMinor)}:x) as Record<string,unknown>[];const nz=l.filter(x=>Number(x[field])!==0);
 return (nz.length?nz:l.slice(0,1)).map(x=>moneyOf(x[field],x.currency,lang)).join(" · ");
}
export const nOf=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v!==""&&Number.isFinite(Number(v))?Number(v):0;
/** The hospital's calendar day of an instant. The instant's own date is used only while the time zone is not known. */
export function dayIn(at:string,zone:string|null|undefined):string{
 if(!zone||Number.isNaN(Date.parse(at)))return at.slice(0,10);
 return new Intl.DateTimeFormat("en-CA",{timeZone:zone,year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(at));
}
/** The closed tills of one hospital day in one currency. null: a till of that day was answered without the figure, so no total is honest. */
export type Closing={day:string;currency:string;received:number|null;paidOut:number|null;moved:number|null;net:number|null;variance:number;shifts:DRow[]};
/**
 * Closed cashier shifts by hospital day, newest first: cash received, cash paid out (refunds and bills), cash moved to the bank or the safe.
 * What was moved is not spent: it stands apart and is not taken off the net. The older field paidOutMinor holds refunds only and is not used.
 */
export function closingsByDay(rows:DRow[],zone:string|null|undefined):Closing[]{
 const m=new Map<string,Closing>(),plus=(sum:number|null,v:unknown)=>sum===null||typeof v!=="number"?null:sum+v;
 for(const r of rows){const at=String(r.closedAt??r.submittedAt??"");if(!at)continue;const day=r.closingDay?String(r.closingDay):dayIn(at,zone),currency=String(r.currency??"");
  const k=day+"|"+currency,e=m.get(k)??{day,currency,received:0,paidOut:0,moved:0,net:0,variance:0,shifts:[]};
  e.received=plus(e.received,r.cashReceivedMinor);e.paidOut=plus(e.paidOut,r.cashPaidOutMinor);e.moved=plus(e.moved,r.cashMovedMinor);
  e.net=e.received===null||e.paidOut===null?null:e.received-e.paidOut;e.variance+=nOf(r.varianceMinor);e.shifts.push(r);m.set(k,e);}
 return [...m.values()].sort((x,y)=>y.day.localeCompare(x.day));
}
/** Minor-unit exponent of a currency (ISO 4217 through Intl: XAF and XOF 0, EUR 2); 2 when the code is unknown or missing. */
export function currencyDigits(code:unknown):number{
 const c=String(code??"").trim().toUpperCase();
 if(!/^[A-Z]{3}$/.test(c))return 2;
 try{return new Intl.NumberFormat("en",{style:"currency",currency:c}).resolvedOptions().maximumFractionDigits??2;}catch{return 2;}
}
/** An amount held in minor units, shown with its currency's own number of decimals. */
export function moneyOf(minor:unknown,currency:unknown,lang:"en"|"fr"="en"):string{
 const n=typeof minor==="number"?Math.trunc(minor):typeof minor==="string"&&/^-?\d+$/.test(minor)?minor:0;
 return formatMinor(n,currencyDigits(currency),currencyNameNow(String(currency??""),lang),lang);
}
/** The sum of one amount for each currency ("44 000 XAF · 12.50 EUR"): two currencies are never added together. null when there is no line. */
export function perCurrency(rows:unknown,field:string,lang:"en"|"fr"="en"):string|null{
 if(!Array.isArray(rows)||rows.length===0)return null;
 const sums=new Map<string,number>();
 for(const r of rows as DRow[]){const c=String(r.currency??"");sums.set(c,(sums.get(c)??0)+nOf(r[field]));}
 return [...sums].map(([c,n])=>moneyOf(n,c,lang)).join(" · ");
}
/** Cash and bank: the M19 cash and bank ledger balances (accounts chosen by the cash_bank_account_prefixes setting). */
export const cashBankFigure=(rows:unknown,lang:"en"|"fr"="en"):string|null=>perCurrency(rows,"balanceMinor",lang);
/** What the hospital owes its suppliers. One paper bill may stand in purchasing and in finance, so the two are never added. finance null: not read. */
export type SupplierDebts={purchasing:DRow[];suppliers:DRow[];finance:DRow[]|null};
/** An amount held in minor units as a person types it in a form: "1200" or "12.50". */
export function fromMinor(minor:unknown,currency:unknown):string{
 const d=currencyDigits(currency),s=String(minor??0).padStart(d+1,"0");
 return d?s.slice(0,-d)+"."+s.slice(-d):s;
}
/** The account keeps one note per entry: the purpose, then the proof and the reason of a correction behind their labels, in either language. */
export function noteParts(note:unknown):{purpose:string;proof:string;why:string}{
 const [rest,why=""]=String(note??"").split(/ · (?:Correction|Rectification) ?: /),[purpose,proof=""]=rest.split(/ · (?:Proof|Justificatif) ?: /);
 return {purpose,proof,why};
}
export const isUrgent=(x:DRow)=>/^(?:URGENT|EMERGENCY|STAT|CRITICAL)$/.test(String(x.priority??""));
/** Active staff headcount from the M24 staff register (m24:staff_read, held by the director). The server counts; a refusal leaves the tile "Not connected". */
export function useStaffCount(on:boolean){
 const [n,setN]=useState<number|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/hr/proxy/staff?status=ACTIVE&size=1",
    {headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404){setN("denied");return;}
   const b=await r.json().catch(()=>null) as {total?:unknown}|null;
   setN(r.ok&&typeof b?.total==="number"&&Number.isFinite(b.total)?b.total:"unavailable");
  }catch{if(!c.signal.aborted)setN("unavailable");}})();
  return()=>c.abort();
 },[on]);
 return n;
}
/** One POST through a web proxy with the operations csrf token; the Idempotency-Key header carries the form's command id. Returns the refusal
 *  code; HR sends the precise reason beside a general code, and the precise one is what the person needs to read. */
export async function proxyPost(url:string,body:Record<string,unknown>,key:string):Promise<string|void>{
 try{
  const r=await fetch(url,{method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":opsCsrf(),"Idempotency-Key":key},body:JSON.stringify(body)});
  if(r.ok)return;
  const b=await r.json().catch(()=>null) as {error?:unknown;code?:unknown;details?:unknown}|null;
  const exact=Array.isArray(b?.details)?b.details.map(String).find(x=>/^(?:HEAD|RECRUITMENT)_[A-Z_]+$/.test(x)):undefined;
  if(exact)return exact;
  return typeof b?.error==="string"?b.error:typeof b?.code==="string"?b.code:String(r.status);
 }catch{return "unavailable";}
}
/** A file chosen in the drawn Attach form, read as base64 with its SHA-256 for the V1240 attachment store. */
export async function chosenFile(inputId:string):Promise<{fileName:string;contentType:string;contentBase64:string;contentSha256:string}|null>{
 const el=typeof document==="undefined"?null:document.getElementById(inputId) as HTMLInputElement|null;
 const f=el?.files?.[0];if(!f)return null;
 const buf=new Uint8Array(await f.arrayBuffer());
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map(b=>b.toString(16).padStart(2,"0")).join("");
 let bin="";for(let i=0;i<buf.length;i+=0x8000)bin+=String.fromCharCode(...buf.subarray(i,i+0x8000));
 return {fileName:f.name,contentType:f.type||"application/octet-stream",contentBase64:btoa(bin),contentSha256:hash};
}
export type DirectorRegister="director-approvals"|"director-supplies"|"director-incidents"|"director-reports"|"director-account";
const recordPath=(reg:DirectorRegister,ref:string)=>"/api/operations/proxy/governance/records/"+reg+"/"+encodeURIComponent(ref);
/** The drawn Attachments card of a director record page: files kept in the operations attachment store (V1240), never replaced or deleted. With
 *  personName the list says who attached each file; with onAttach the card has its own Attach button. */
export function AttachmentsCard({reg,refId,tick,lang,personName,onAttach}:{reg:DirectorRegister;refId:string|null;tick:number;lang:"en"|"fr";
 personName?:(id:unknown)=>string;onAttach?:()=>void}){
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en;
 const ok=!!refId&&/^[A-Za-z0-9._:|-]{1,80}$/.test(refId);
 const trail=useRead(ok?recordPath(reg,refId!):"",ok,
  b=>b&&typeof b==="object"&&Array.isArray((b as {attachments?:unknown}).attachments)?(b as {attachments:DRow[]}).attachments:null,tick);
 return <Card title={tr("Attachments","Pièces jointes")} id={"att-"+reg}>
  {!ok?<Empty>{tr("No file.","Aucun fichier.")}</Empty>:trail===null?<Busy/>:Array.isArray(trail)?(trail.length===0?<Empty>{tr("No file.","Aucun fichier.")}</Empty>
   :<Table cols={[tr("File","Fichier"),...(personName?[tr("By","Par")]:[]),tr("Size","Taille"),""]}
    rows={trail.map(x=>({key:String(x.attachmentId),
     cells:[<><b>{String(x.fileName??"")}</b><small>{String(x.note??"")}</small></>,...(personName?[personName(x.attachedBy)]:[]),
      <span key="s" className="tnum">{Math.ceil(nOf(x.sizeBytes)/1024)+(lang==="fr"?" Ko":" KB")}</span>,
      <a key="d" href={recordPath(reg,refId!)+"/attachments/"+String(x.attachmentId)} className="button-secondary b"><Download aria-hidden="true"/>
       {tr("Download","Télécharger")}</a>]}))}/>)
   :<NotConnected why={tr("The attachments could not be read.","Les pièces jointes n’ont pas pu être lues.")}/>}
  {ok&&onAttach&&<Row><Btn icon={Paperclip} label={tr("Attach","Joindre")} onClick={onAttach}/></Row>}</Card>;
}
