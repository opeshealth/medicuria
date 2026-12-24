"use client";
/**
 * The drawn director workspace (12-director.html) in the drawing's own markup and scoped sheet (.dw-12, via Dw12). The sidebar (role-nav.json, R38 drawn
 * entries) is the navigation: an item opens `?view=<id>` and this page follows the address. The job (hospital director, acting director, deputy for the
 * second signature) comes from the shell's role profile; `?role=acting|deputy` previews another. Every figure and list is a real read of the service that
 * owns it (statistics, HR, billing, stores, purchasing, incidents, governance, audit). A part the service refuses or cannot send says so in words, never as
 * zero; a person is a name, a state is a word, and no internal number is shown. An action acts on the record that was clicked. What the drawing does not
 * show but the hospital uses stands behind the "More" button of the page's heading. The workers by department are in DepartmentStaff.tsx.
 */
import {DecisionsCard} from "../../hr/people/Decisions";
import {PeopleFrame} from "../../hr/people/Frame";
import {DepartmentStaff,departmentIcon} from "./DepartmentStaff";
import {exportCsv} from "../../hr/people/lists";
import {DepartmentPostsCard,RostersWaitingCard} from "../../hr/people/DepartmentDesk";
import {Dw12} from "../../drawn/Dw12"; // after the HR sheets and before the workspace kit, whose overrides must come after it
import {Activity,ArrowLeft,ArrowLeftRight,ArrowRight,Banknote,BedDouble,Bell,Building2,CalendarClock,CalendarRange,ChartColumn,Check,CircleHelp,ClipboardCheck,Clock,Download,Eye,FileText,Hospital,Landmark,ListChecks,Megaphone,MessageCircleQuestion,MessageSquareWarning,Package,Pencil,Play,Plus,Printer,Search,Send,Settings,Shield,ShieldAlert,Signature,Siren,SquareArrowOutUpRight,SquareCheck,Stethoscope,TreePalm,Truck,User,UserCog,UserPlus,Users,Wallet,X,type LucideIcon} from "lucide-react";
import {Suspense,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {StateMessage} from "../../dashboards/kit";
import {Banner,Bars,Btn,Card,Chips,Crumb,DocTable,Drawer,Due,DwCtx,Empty,FormDrawer,Grid,Head,Kpis,Kv,ListTools,NcTable,NotConnected,Pill,Row,SetupPage,Table,Timeline,Dw,useAddress,type FormSpec,type Kpi,type SetSection,type Field} from "../../dashboards/dw/dw";
import {NotificationsView} from "../../dashboards/dw/dw-inbox";
import {PageMore,type MoreItem} from "../../dashboards/doctor/PageMore";
import {askForAttendance} from "../../app-shell/HomeOrWorkday";
import {HomeUrgentAlerts} from "../../notifications/HomeUrgentAlerts";
import {DischargesWaiting} from "../../billing-and-cashier/DischargesWaiting";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import {whatOf} from "../../../lib/audit/activity";
import {INCIDENT_CATEGORIES,INCIDENT_SEVERITIES,incidentBody,incidentNo,incidentRefusal,incidentsCall} from "../../../lib/nursing/incidents";
import {departmentName,serviceKey} from "../../../lib/service-names";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {errorKey,translate} from "../../../lib/hr/i18n";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {localiseCurrency} from "../../../lib/facility-currency";
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {useFacilityProfile,showTime} from "../../../lib/facility-profile";
import {displayValue,flatRows,statusLabel} from "../../../lib/statistics/table.mjs";
import type {FlatRow,StatArea} from "../../../lib/statistics/types";
import {useNurseSheet} from "../../nursing/NursePrintSheet";
import {DepartmentActivity} from "../../statistics/DepartmentTable";
import {FigureTable} from "../../statistics/FigureTable";
import {PeriodPicker,chosenRange,type PeriodChoice} from "../../statistics/PeriodPicker";
import {monthOf} from "../../statistics/periods";
import {useAreaData,type AreaData} from "../../statistics/useAreaData";
import {Busy,StatProvider,isOff,useStat} from "../../statistics/ui";
import {WorkByJobSetting} from "../../signing/WorkByJobSetting";
import {RegisterComplaint} from "../../dashboards/office/RegisterComplaint";
import dirCss from "./director.module.css";

export type View="home"|"approvals"|"money"|"activity"|"departments"|"staff"|"supplies"|"quality"|"followup"|"announce"|"delegation"|"reports"|"settings"|"account"|"notices"|"help";
type Role="director"|"acting"|"deputy";
const PAGE:Record<View,{icon:LucideIcon;en:string;fr:string}>={
 home:{icon:ClipboardCheck,en:"My work",fr:"Mon travail"},approvals:{icon:SquareCheck,en:"Approvals",fr:"Approbations"},money:{icon:Banknote,en:"Money",fr:"Finances"},activity:{icon:Activity,en:"Hospital activity",fr:"Activité de l’hôpital"},
 departments:{icon:Hospital,en:"Departments",fr:"Services"},staff:{icon:Users,en:"Staff",fr:"Personnel"},supplies:{icon:Package,en:"Supplies",fr:"Approvisionnement"},quality:{icon:Shield,en:"Quality and safety",fr:"Qualité et sécurité"},
 followup:{icon:ListChecks,en:"Action follow-up",fr:"Suivi des actions"},announce:{icon:Megaphone,en:"Announcements",fr:"Annonces"},delegation:{icon:ArrowLeftRight,en:"Delegation",fr:"Délégation"},reports:{icon:ChartColumn,en:"Reports",fr:"Rapports"},
 settings:{icon:Settings,en:"Hospital settings",fr:"Paramètres de l’hôpital"},account:{icon:Wallet,en:"Director’s account",fr:"Compte du directeur"},notices:{icon:Bell,en:"Notifications",fr:"Notifications"},help:{icon:CircleHelp,en:"Help",fr:"Aide"},
};
const ALL:View[]=["home","approvals","money","activity","departments","staff","supplies","quality","followup","announce","delegation","reports","settings","account","notices","help"];
const MENUS:Record<Role,View[]>={director:ALL,acting:ALL.filter(v=>v!=="settings"),deputy:["home","approvals","settings","notices","help"]}; // deputy menu as drawn (12-director menus.deputy): no director's account
const isView=(v:string|null):v is View=>!!v&&(ALL as string[]).includes(v);
/** The signed-in job decides the view: R38A is the acting director, R38D the deputy (second signature), anything else the director.
 *  ?role= only narrows: the director may preview the acting or deputy view; an acting director or deputy can never widen to the director's view.
 *  Presentation only: every action is still checked by the service. */
const roleOf=(profile:string|null|undefined,asked:string|null):Role=>{
 const own:Role=profile==="R38A"?"acting":profile==="R38D"?"deputy":"director";
 if(own==="director"&&(asked==="acting"||asked==="deputy"))return asked;
 return own;
};
const TITLE:Record<Role,[string,string]>={director:["Hospital director","Direction de l’hôpital"],acting:["Acting director","Direction par intérim"],deputy:["Deputy director (second signature)","Direction adjointe (seconde signature)"]};
const AREAS:readonly StatArea[]=["outpatient","triage","inpatient","surgery","finance"];

/** Screens that own each kind of work. A drawn page of its own is preferred where one exists (HR, stores); else the catalogue screen. */
type Link={label:[string,string];href:string;module?:string};
const LINKS:Partial<Record<View,Link[]>>={
 approvals:[{label:["Staff approvals (payroll, leave, recruitment)","Approbations du personnel (paie, congés, recrutement)"],href:"/workforce/hr/approval",module:"M24"},{label:["Purchase requests","Demandes d’achat"],href:screenPath("M21-S03"),module:"M21"},{label:["Billing and price approvals","Approbations de facturation et de tarifs"],href:screenPath("M19-S08"),module:"M19"},{label:["Hospital settings approvals","Approbations des paramètres"],href:screenPath("M29-S01"),module:"M29"}],
 staff:[{label:["Staff directory","Annuaire du personnel"],href:"/workforce/hr/directory",module:"M24"},{label:["Roster","Planning"],href:"/workforce/hr/roster",module:"M24"},{label:["Attendance","Présences"],href:"/workforce/hr/attendance",module:"M24"},{label:["Employment","Emploi"],href:"/workforce/hr/employment",module:"M24"}],
 supplies:[{label:["Stock requests of the stores","File des demandes du magasin"],href:"/workforce/stores/request-queue",module:"M22"},{label:["Stock items","Articles en stock"],href:"/workforce/stores/items",module:"M22"},{label:["Purchase requests","Demandes d’achat"],href:screenPath("M21-S03"),module:"M21"}],
 quality:[{label:["Activity log","Journal d’activité"],href:"/workforce/activity-log",module:"M34.activity"},{label:["Emergency access review","Revue des accès d’urgence"],href:screenPath("M33-S07"),module:"M33"},{label:["Audit log","Journal d’audit"],href:screenPath("M34-S01"),module:"M34"},{label:["Privacy requests and incidents","Demandes et incidents de confidentialité"],href:screenPath("M32-S05"),module:"M32"}],
 reports:[{label:["Daily report","Rapport du jour"],href:screenPath("M28-S24"),module:"M28"},{label:["Activity report","Rapport d’activité"],href:screenPath("M28-S25"),module:"M28"},{label:["Reports waiting to be sent","Rapports à envoyer"],href:screenPath("M28-S27"),module:"M28"}],
 money:[{label:["Billing and finance","Facturation et finance"],href:screenPath("M19-S08"),module:"M19"}],
 settings:[{label:["Hospital settings (facility)","Paramètres de l’hôpital (établissement)"],href:screenPath("M29-S01"),module:"M29"},{label:["Clinical rules and reviews","Règles et revues cliniques"],href:screenPath("M29-S01")+"?section=clinical",module:"M29"},{label:["First-day clinical set-up","Mise en service clinique"],href:"/workforce/clinical/first-day-setup"},{label:["Price list","Tarifs"],href:screenPath("M19-S08"),module:"M19"}],
};
const rowOf=(rows:FlatRow[],key:string)=>rows.find(r=>r.indicatorKey===key&&r.breakdown==="");
const num=(r:FlatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==""&&Number.isFinite(Number(r.value))?Number(r.value):null;
const bucketsOf=(rows:FlatRow[],key:string,dim:string)=>rows.filter(r=>r.indicatorKey===key&&r.status==="OBSERVED"&&Object.keys(r.dims).length===1&&r.dims[dim]!==undefined);

type Incident={incidentId:string;number?:number|null;immediateAction?:string|null;category:string;severity:string;harm:string|null;description:string;occurredAt:string;reportedAt:string;status:string;place:string|null;version?:number;assigneeId?:string|null;reportedByMe?:boolean;closingNote?:string|null;closedAt?:string|null;closedById?:string|null};
function useIncidents(on:boolean,tick=0){
 const [rows,setRows]=useState<Incident[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/incidents/proxy/reports?scope=unit&limit=50",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404){setRows("denied");return;}
   const b=await r.json().catch(()=>null) as {incidents?:Incident[]}|null;
   setRows(r.ok&&Array.isArray(b?.incidents)?b!.incidents!:"unavailable");
  }catch{if(!c.signal.aborted)setRows("unavailable");}})();
  return()=>c.abort();
 },[on,tick]);
 return rows;
}

/** A list of the director governance service (operations-core V610). The service checks gov:read; a refusal keeps the drawn "Not connected" table. */
type GovRow=Record<string,unknown>;
function useGovList(path:"complaints"|"actions"|"budgets",on:boolean,tick=0){
 const [rows,setRows]=useState<GovRow[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/operations/proxy/governance/"+path,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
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
function useAuditLatest(on:boolean){
 const [rows,setRows]=useState<AuditRow[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/audit/proxy/events?limit=10",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404||r.status===503){setRows("denied");return;}
   const b=await r.json().catch(()=>null) as unknown;
   setRows(r.ok&&Array.isArray(b)?(b as AuditRow[]).filter(x=>x&&typeof x.id==="string"):"unavailable");
  }catch{if(!c.signal.aborted)setRows("unavailable");}})();
  return()=>c.abort();
 },[on]);
 return rows;
}

/** One read for a director card: the service checks the permission and the facility; 401/403/404/503 keeps the drawn "Not connected" line. */
function useRead<T>(url:string,on:boolean,pick:(b:unknown)=>T|null,tick=0){
 const [v,setV]=useState<T|null|"denied"|"unavailable">(null);
 // Another address is another record: the answer of the one before is never shown under it.
 const [of,setOf]=useState(url);if(of!==url){setOf(url);setV(null);}
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404||r.status===503){setV("denied");return;}
   const b=await r.json().catch(()=>null) as unknown;const out=r.ok?pick(b):null;setV(out===null?"unavailable":out);
  }catch{if(!c.signal.aborted)setV("unavailable");}})();
  return()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[url,on,tick]);
 return v;
}
type DRow=Record<string,unknown>;
/** The HR service names its fields firstName-style; older answers used first_name. Both are read. */
const either=(r:DRow,a:string,b:string):string=>String(r[a]??r[b]??"");
/** A calendar day or an instant's day as the hospital writes it: 23/12/2026. */
export const dmy=(v:unknown):string=>/^\d{4}-\d\d-\d\d/.test(String(v??""))?String(v).slice(0,10).split("-").reverse().join("/"):"—";
/** Which line a command is for: exactly the record that was clicked, still in the state the command needs. Never "the first one". */
export const sameRecord=<T extends DRow>(rows:T[]|unknown,field:string,id:unknown,state:string):T|undefined=>Array.isArray(rows)&&id!=null?(rows as T[]).find(x=>x[field]===id&&x.state===state):undefined;
const listOf=(b:unknown):DRow[]|null=>Array.isArray(b)?b as DRow[]:b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?(b as {items:DRow[]}).items:null;
/** The operations double-submit token (cookie set at sign-in), sent with every change. */
function opsCsrf(){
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
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-CA",{timeZone:zone,hourCycle:"h23",year:"numeric",month:"2-digit",day:"2-digit",hour:"2-digit",minute:"2-digit",second:"2-digit"}).formatToParts(guess).map(x=>[x.type,x.value]));
 const local=Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day),Number(p.hour),Number(p.minute),Number(p.second));
 return new Date(guess.getTime()-(local-guess.getTime())).toISOString();
}
/** One money figure per currency from the billing money summary (M19), each with the currency's own decimals. */
export function summaryFigure(rows:unknown,field:"revenueMinor"|"invoicedMinor"|"owedByInsurersMinor",lang:"en"|"fr"="en"):string|null{
 if(!Array.isArray(rows)||rows.length===0)return null;
 const l=rows as Record<string,unknown>[];const nz=l.filter(x=>Number(x[field])!==0);
 return (nz.length?nz:l.slice(0,1)).map(x=>moneyOf(x[field],x.currency,lang)).join(" · ");
}
const nOf=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v!==""&&Number.isFinite(Number(v))?Number(v):0;
/** Closed cashier shifts grouped by the day they closed: received = counted cash less the opening float (M19 shifts). */
/** Closed cashier shifts by day: received = cash in (counted less float plus what was paid out), paidOut = refunds settled on the shift, net = counted less float. */
export function closingsByDay(rows:DRow[]):{day:string;currency:string;received:number;paidOut:number;net:number;variance:number}[]{
 const m=new Map<string,{day:string;currency:string;received:number;paidOut:number;net:number;variance:number}>();
 for(const r of rows){const at=String(r.closedAt??r.submittedAt??"");if(!at)continue;const day=at.slice(0,10),cur=String(r.currency??"");
  const k=day+"|"+cur;const e=m.get(k)??{day,currency:cur,received:0,paidOut:0,net:0,variance:0};
  const net=nOf(r.countedCashMinor)-nOf(r.openingFloatMinor),out=nOf(r.paidOutMinor);
  e.net+=net;e.paidOut+=out;e.received+=net+out;e.variance+=nOf(r.varianceMinor);m.set(k,e);}
 return [...m.values()].sort((a,b)=>b.day.localeCompare(a.day)).slice(0,10);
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
 return formatMinor(n,currencyDigits(currency),String(currency??""),lang);
}
/** Cash and bank: sum of the M19 cash and bank ledger balances (accounts chosen by the cash_bank_account_prefixes setting). One currency only. */
export function cashBankFigure(rows:unknown):string|null{
 if(!Array.isArray(rows)||rows.length===0)return null;
 const cur=new Set((rows as DRow[]).map(r=>String(r.currency??"")));if(cur.size!==1)return null;
 return moneyOf((rows as DRow[]).reduce((n,r)=>n+nOf(r.balanceMinor),0),[...cur][0]);
}
/** Owed to suppliers: supplier invoices (M21 supplier statements) less supplier payments (a reversal adds back). One currency only, else null. */
export function owedToSuppliers(st:unknown,pay:unknown,hospitalCurrency="",lang:"en"|"fr"="en"):string|null{
 if(!Array.isArray(st)||!Array.isArray(pay))return null;
 const cur=new Set((st as DRow[]).map(r=>String(r.currency??"")).filter(Boolean));if(cur.size>1)return null;
 const inv=(st as DRow[]).reduce((n,r)=>n+nOf(r.invoicedMinor),0);
 const paid=(pay as DRow[]).reduce((n,r)=>n+(r.reversesPaymentId?-Math.abs(nOf(r.amountMinor)):Math.abs(nOf(r.amountMinor))),0);
 return moneyOf(inv-paid,cur.size?[...cur][0]:hospitalCurrency,lang);
}
/** Active staff headcount from the M24 staff register (m24:staff_read, held by the director). The server counts; a refusal leaves the tile "Not connected". */
function useStaffCount(on:boolean){
 const [n,setN]=useState<number|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on)return;
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/hr/proxy/staff?status=ACTIVE&size=1",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   if(r.status===401||r.status===403||r.status===404){setN("denied");return;}
   const b=await r.json().catch(()=>null) as {total?:unknown}|null;
   setN(r.ok&&typeof b?.total==="number"&&Number.isFinite(b.total)?b.total:"unavailable");
  }catch{if(!c.signal.aborted)setN("unavailable");}})();
  return()=>c.abort();
 },[on]);
 return n;
}

/** One POST through a web proxy with the operations csrf token; the Idempotency-Key header carries the form's command id. */
async function proxyPost(url:string,body:Record<string,unknown>,key:string):Promise<string|void>{
 try{
  const r=await fetch(url,{method:"POST",credentials:"same-origin",redirect:"error",cache:"no-store",
   headers:{Accept:"application/json","Content-Type":"application/json","x-synq-ops-csrf":opsCsrf(),"Idempotency-Key":key},body:JSON.stringify(body)});
  if(r.ok)return;
  const b=await r.json().catch(()=>null) as {error?:unknown;code?:unknown}|null;
  return typeof b?.error==="string"?b.error:typeof b?.code==="string"?b.code:String(r.status);
 }catch{return "unavailable";}
}
/**
 * The director's decision on an approvals-inbox item, sent to the module that owns it (each service refuses a person deciding their own
 * request): M21 requisition (first signature above the two-signature limit, else the APPROVE/REJECT transition), M22 stock request
 * (approve every line as requested, or reject with the reason), M19 discount and deposit refund, M24 leave and payroll run.
 */
export async function decideItem(x:Record<string,unknown>,approve:boolean,note:string,key:string):Promise<string|void>{
 const id=encodeURIComponent(String(x.id??""));const ver=Number(x.version??0);const n=note.trim();
 switch(`${String(x.source)}:${String(x.kind)}`){
  case "M21:REQUISITION":
   if(approve&&x.stage==="FIRST_SIGNATURE")return proxyPost("/api/operations/proxy/M21/procurement/requisitions/"+id+"/first-signature",{commandId:key},key);
   return proxyPost("/api/operations/proxy/M21/items/"+id+"/transitions",{action:approve?"APPROVE":"REJECT",expectedVersion:ver,fields:{},commandId:key},key);
  case "M22:STOCK_REQUEST":{
   if(!approve)return proxyPost("/api/operations/proxy/M22/stores/requests/"+id+"/reject",{reason:n,expectedVersion:ver,commandId:key},key);
   const r=await fetch("/api/operations/proxy/M22/stores/requests/"+id,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}).catch(()=>null);
   const b=r&&r.ok?await r.json().catch(()=>null) as {lines?:{lineNo:number;quantityRequested:number}[];version?:number}|null:null;
   if(!b||!Array.isArray(b.lines))return "unavailable";
   return proxyPost("/api/operations/proxy/M22/stores/requests/"+id+"/approve",{lines:b.lines.map(l=>({lineNo:l.lineNo,approvedQuantity:l.quantityRequested,note:null})),note:n||null,expectedVersion:b.version??ver,commandId:key},key);
  }
  case "M19:DISCOUNT":return proxyPost("/api/billing-and-cashier/proxy/charges/"+id+"/discount/decision",{decision:approve?"APPROVE":"REJECT",...(n?{note:n}:{}),expectedVersion:ver},key);
  case "M19:DEPOSIT_REFUND":return proxyPost("/api/billing-and-cashier/proxy/deposit-refunds/"+id+"/decision",{decision:approve?"APPROVE":"REJECT",...(n?{note:n}:{}),expectedVersion:ver},key);
  case "M24:LEAVE":return proxyPost("/api/hr/proxy/leave-requests/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  case "M24:PAYROLL_RUN":return proxyPost("/api/hr/proxy/runs/"+id+"/decision",{expectedVersion:ver,approve,note:n||null},key);
  // The pay of the person who approved the run (V1546): another approver approves it. It is not refused here; the run is reversed on the payroll page.
  case "M24:PAYROLL_HELD_PAY":return approve?proxyPost("/api/hr/proxy/runs/"+id+"/held-pay/approval",{expectedVersion:ver},key):"not_decidable_here";
  default:return "not_decidable_here";
 }
}
/** A file chosen in the drawn Attach form, read as base64 with its SHA-256 for the V1240 attachment store. */
async function chosenFile(inputId:string):Promise<{fileName:string;contentType:string;contentBase64:string;contentSha256:string}|null>{
 const el=typeof document==="undefined"?null:document.getElementById(inputId) as HTMLInputElement|null;
 const f=el?.files?.[0];if(!f)return null;
 const buf=new Uint8Array(await f.arrayBuffer());
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buf))).map(b=>b.toString(16).padStart(2,"0")).join("");
 let bin="";for(let i=0;i<buf.length;i+=0x8000)bin+=String.fromCharCode(...buf.subarray(i,i+0x8000));
 return {fileName:f.name,contentType:f.type||"application/octet-stream",contentBase64:btoa(bin),contentSha256:hash};
}
export type DirectorRegister="director-approvals"|"director-supplies"|"director-incidents"|"director-reports"|"director-account";
const recordPath=(reg:DirectorRegister,ref:string)=>"/api/operations/proxy/governance/records/"+reg+"/"+encodeURIComponent(ref);
/** The drawn Attachments card of a director record page: files kept in the operations attachment store (V1240), never replaced or deleted. */
function AttachmentsCard({reg,refId,tick,lang}:{reg:DirectorRegister;refId:string|null;tick:number;lang:"en"|"fr"}){
 const tr=(en:string,fr:string)=>lang==="fr"?fr:en;
 const ok=!!refId&&/^[A-Za-z0-9._:|-]{1,80}$/.test(refId);
 const trail=useRead(ok?recordPath(reg,refId!):"",ok,b=>b&&typeof b==="object"&&Array.isArray((b as {attachments?:unknown}).attachments)?(b as {attachments:DRow[]}).attachments:null,tick);
 return <Card title={tr("Attachments","Pièces jointes")} id={"att-"+reg}>{!ok?<Empty>{tr("No file.","Aucun fichier.")}</Empty>:trail===null?<Busy/>:Array.isArray(trail)?(trail.length===0?<Empty>{tr("No file.","Aucun fichier.")}</Empty>
  :<Table cols={[tr("File","Fichier"),tr("Size","Taille"),""]} rows={trail.map(x=>({key:String(x.attachmentId),cells:[<><b>{String(x.fileName??"")}</b><small>{String(x.note??"")}</small></>,<span key="s" className="tnum">{Math.ceil(nOf(x.sizeBytes)/1024)+(lang==="fr"?" Ko":" KB")}</span>,<a key="d" href={recordPath(reg,refId!)+"/attachments/"+String(x.attachmentId)} className="button-secondary b"><Download aria-hidden="true"/>{tr("Download","Télécharger")}</a>]}))}/>)
  :<NotConnected why={tr("The attachments could not be read.","Les pièces jointes n’ont pas pu être lues.")}/>}</Card>;
}
function Body({state,profile}:{state:ShellState;profile:string|null}){
 const {lang,today,zone,facility}=useStat();
 const L=lang as "en"|"fr";
 const tr=(en:string,fr:string)=>L==="fr"?fr:en;
 const {params,navigate}=useAddress();
 const askedRole=params.get("role");
 const role=roleOf(profile,askedRole);
 const asked=params.get("view");
 const view:View=isView(asked)?asked:"home";
 const key=params.get("key");
 /** Some drawn pages hold a second page behind their "More" button or a row: it is named in the address in plain words. */
 const part=params.get("part");
 const go=(v:View,k:string|null=null,p:string|null=null)=>navigate({view:v==="home"?null:v,role:askedRole,key:k,part:p});
 /** A department tab changes the address (it can be sent and reopened) without moving the page to its top. */
 const chooseDept=(slug:string|null)=>{const u=new URL(fullAddress().href);u.searchParams.set("view","staff");if(slug)u.searchParams.set("department",slug);else u.searchParams.delete("department");
  window.history.pushState(null,"",u.pathname+u.search);window.dispatchEvent(new Event("medicuria:navigation-change"));};
 const hospital=useFacilityProfile();
 const inCurrency=(text:string)=>localiseCurrency(text,hospital.values.defaultCurrency);
 const [choice,setChoice]=useState<PeriodChoice>({preset:"thisMonth",from:"",to:""});
 const [dlg,setDlg]=useState<{title:string;body:ReactNode}|null>(null);
 const [form,setForm]=useState<FormSpec|null>(null);
 const [tabAt,setTabAt]=useState("prof");
 const cmdRef=useRef("");
 const [tick,setTick]=useState(0);const reread=()=>setTick(t=>t+1);
 const [lq,setLq]=useState<Record<string,string>>({});const [ls,setLs]=useState<Record<string,"listed"|"name">>({});
 const [apQ,setApQ]=useState("");const [apSort,setApSort]=useState<"listed"|"name">("listed");
 /** The chosen chip of each page: a filter of one page never stays on the next. */
 const [chips,setChips]=useState<Record<string,string>>({});const chip=chips[view]??"all",setChip=(id:string)=>setChips(c=>({...c,[view]:id}));
 const [showPeriod,setShowPeriod]=useState(false);
 const sheet=useNurseSheet(L);
 const [docNode,setDocNode]=useState<ReactNode>(null);const [docTitle,setDocTitle]=useState("");
 const doc=(title:string,node:ReactNode)=>{setDocNode(node);setDocTitle(title);sheet.print(title);};

 const day=useAreaData(AREAS,today?{from:today,to:today}:null,zone);
 const range=chosenRange(choice,today);
 const period=useAreaData(AREAS,range,zone);
 const month=useAreaData(["outpatient"],today?monthOf(today,0):null,zone);
 const dayRows=useMemo(()=>flatRows(day.responses,facility,lang) as FlatRow[],[day.responses,facility,lang]);
 const perRows=useMemo(()=>flatRows(period.responses,facility,lang) as FlatRow[],[period.responses,facility,lang]);
 const monRows=useMemo(()=>flatRows(month.responses,facility,lang) as FlatRow[],[month.responses,facility,lang]);
 const incidents=useIncidents(view==="quality"||view==="home"||view==="reports"||(view==="departments"&&!!key),tick);
 /* V1520 HR departments with the head in force; staff of the directory by staff id (a head is a staff record, not a sign-in). */
 const heads=useRead("/api/hr/proxy/departments/heads",view==="departments",b=>b&&typeof b==="object"&&Array.isArray((b as DRow).items)?b as {items:DRow[];twoPerson?:boolean}:null,tick);
 const staffIds=useRead("/api/hr/proxy/staff-directory",view==="departments",b=>{const l=listOf(b);return l?l.filter(r=>r.id&&either(r,"displayName","display_name")).map(r=>[String(r.id),either(r,"displayName","display_name")] as [string,string]):null;});
 /* The department open on its own page, and its active members: the only people who can be named its assistant head. */
 const staffFig=useRead("/api/hr/proxy/staff-figures?expiringWithinDays=90",view==="staff"||view==="reports"||view==="departments",b=>b&&typeof b==="object"&&Array.isArray((b as DRow).byDepartment)?b as DRow:null);
 /** Every department: from HR with its head, or, for a job that may not read the heads, from the HR figures. */
 const depList:DRow[]|null|"unread"=heads&&typeof heads==="object"?heads.items:staffFig&&typeof staffFig==="object"&&heads!==null?staffFig.byDepartment as DRow[]:heads===null||staffFig===null?null:"unread";
 const openDep=view==="departments"&&key&&Array.isArray(depList)?depList.find(d=>String(d.name??"").toLowerCase()===key.toLowerCase()||String(d.code??"")===key):undefined;
 const depStaff=useRead("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep?.id??""))+"/staff",!!openDep?.id,b=>{const l=listOf(b);return l?l.filter(r=>r.status==="ACTIVE"&&r.role==="MEMBER").map(r=>[String(r.id),String(r.givenName??"")+" "+String(r.familyName??"")] as [string,string]):null;},tick);
 const leadHistory=useRead("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep?.id??""))+"/lead-history",!!openDep?.id,listOf,tick);
 const staffCount=useStaffCount(view==="staff"||view==="reports");
 const complaints=useGovList("complaints",view==="quality"||view==="home",tick);
 const audit=useAuditLatest(view==="quality");
 const budgets=useRead("/api/operations/proxy/M21/procurement/office/budgets",view==="money",listOf);
 const orders=useRead("/api/operations/proxy/M21/procurement/office/orders?limit=100",view==="supplies",listOf,tick);
 const statements=useRead("/api/operations/proxy/M21/procurement/office/supplier-statements?limit=100",view==="money",listOf);
 const supPaid=useRead("/api/operations/proxy/M21/procurement/office/supplier-payments?limit=100",view==="money",listOf);
 const cashBank=useRead("/api/billing-and-cashier/proxy/ledger/cash-and-bank",view==="money",listOf);
 const closings=useRead("/api/billing-and-cashier/proxy/shifts?status=CLOSED",view==="money"||view==="home",listOf);
 const belowPar=useRead("/api/operations/proxy/M22/stores/office/par-levels?limit=100",view==="supplies"||view==="home"||view==="reports",b=>listOf(b)?.filter(r=>nOf(r.toTopUp)>0&&r.active!==false)??null);
 const people=useRead("/api/hr/proxy/staff-directory",view==="supplies"||view==="home"||view==="approvals"||view==="delegation"||view==="followup"||view==="account"||view==="reports"||view==="announce"||view==="departments"||view==="quality",b=>{const l=listOf(b);if(!l)return null;const m=new Map<string,string>();
  for(const r of l){const u=either(r,"userRef","user_ref"),n=either(r,"displayName","display_name");if(u&&n)m.set(u,n);}return m;});
 const onDuty=useRead("/api/hr/proxy/on-duty/now",view==="staff"||view==="reports",b=>b&&typeof b==="object"&&typeof (b as {onDuty?:unknown}).onDuty==="number"?(b as {onDuty:number}).onDuty:null);
 const vacant=useRead("/api/hr/proxy/establishment",view==="staff"||view==="reports",b=>{
  // HR answers without a number while no post has been planned for any job: that is an answer, not a failed read.
  if(!b||typeof b!=="object"||!("vacantTotal" in b))return null;
  const n=(b as {vacantTotal:unknown}).vacantTotal;return typeof n==="number"?n:n===null?"unplanned" as const:null;});
 /** The wards of this hospital by their code, so the bars name the ward; a ward the list does not know keeps the word the statistics gave. */
 const wardList=useRead("/api/beds/proxy/census",view==="activity",b=>{const l=(b as {wards?:unknown}|null)?.wards;return Array.isArray(l)?new Map((l as DRow[]).filter(x=>x.ward&&x.name).map(x=>[String(x.ward),String(x.name)])):null;});
 const leaves=useRead("/api/hr/proxy/leave-requests?status=APPROVED&size=100",view==="staff"||view==="reports",listOf);
 const onLeave=Array.isArray(leaves)?leaves.filter(r=>either(r,"fromDate","from_date").slice(0,10)<=today&&either(r,"toDate","to_date").slice(0,10)>=today).length:leaves;
 const actions=useGovList("actions",view==="followup"||view==="home",tick);
 /* V1220: announcements, acting directors and the director's own account (operations-core governance; gov:read). */
 const sumUrl=(from:string,to:string)=>"/api/operations/proxy/governance/money-summary?from="+encodeURIComponent(dayStart(from,zone))+"&to="+encodeURIComponent(dayStart(to,zone));
 const todaySum=useRead(today&&zone?sumUrl(today,addDays(today,1)):"",view==="reports"&&!!today&&!!zone,listOf);
 const yesterdaySum=useRead(today&&zone?sumUrl(addDays(today,-1),today):"",view==="home"&&!!today&&!!zone,listOf);
 const periodSum=useRead(range&&zone?sumUrl(range.from,addDays(range.to,1)):"",view==="money"&&!!range&&!!zone,listOf);
 /* The opened closing by way of payment: billing's own payments, deposits and insurer shares of that hospital day. */
 const closingDay=view==="money"&&key&&zone&&/^\d{4}-\d{2}-\d{2}$/.test(key)?key:"";
 const dayMethods=useRead(closingDay?sumUrl(closingDay,addDays(closingDay,1)).replace("money-summary","money-by-method"):"",!!closingDay,
  b=>{const x=b as {items?:unknown;insurers?:unknown}|null;return Array.isArray(x?.items)&&Array.isArray(x?.insurers)?{items:x.items as DRow[],insurers:x.insurers as DRow[]}:null;});
 const outReports=useRead("/api/operations/proxy/governance/reports",view==="reports",listOf,tick);
 const anns=useRead("/api/operations/proxy/governance/announcements",view==="announce",listOf,tick);
 const dels=useRead("/api/operations/proxy/governance/delegations",view==="delegation"||role==="acting",listOf,tick);
 /** As drawn (acting()): the acting director decides only while an ACTIVE delegation names this person. The service enforces it; this hides the
  *  "No delegation" banner when one is found. Unread (refused or not yet answered) keeps the banner: read only is the safe side. */
 const myDelegation=Array.isArray(dels)&&!!state.staffId&&dels.some(x=>x.state==="ACTIVE"&&String(x.delegateId)===state.staffId);
 /** Who may decide here (drawn mayDecide): the director; the acting director while named; the deputy, whose turn is checked on the request. The service checks it again. */
 const mayDecide=role!=="acting"||myDelegation;
 const entries=useRead("/api/operations/proxy/governance/account-entries",view==="account",listOf,tick);
 /* Approvals inbox (operations-core GET /governance/approvals-inbox via /api/operations/approvals-inbox): items the director may decide, never their own. */
 /* Rosters sent by the heads wait in their own card on Approvals: the home counts them too, so it never says that nothing waits. */
 const rostersRead=useRead("/api/hr/proxy/rosters/awaiting-approval",view==="home"&&role!=="deputy",b=>{const l=listOf(b);return l&&(b as {canApprove?:unknown}).canApprove===true?{n:l.length}:l?{n:0}:null;},tick);
 const rostersWaiting=rostersRead&&typeof rostersRead==="object"?rostersRead.n:0;
 const inbox=useRead("/api/operations/approvals-inbox",view==="home"||view==="approvals"||view==="supplies"||view==="reports",b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?{items:(b as {items:DRow[]}).items,unavailable:Array.isArray((b as {unavailable?:unknown}).unavailable)?(b as {unavailable:string[]}).unavailable:[]}:null,tick);
 /* What this person decided in the last 30 days: operations and HR keep their own part. */
 const decidedUrl=today&&zone?"?from="+encodeURIComponent(dayStart(addDays(today,-30),zone))+"&to="+encodeURIComponent(dayStart(addDays(today,1),zone)):"";
 const decidedOps=useRead("/api/operations/proxy/governance/decisions"+decidedUrl,view==="approvals"&&!!decidedUrl,listOf,tick);
 const decidedHr=useRead("/api/hr/proxy/decisions/mine"+decidedUrl,view==="approvals"&&!!decidedUrl,listOf,tick);
 const decided:DRow[]=[...(Array.isArray(decidedOps)?decidedOps:[]),...(Array.isArray(decidedHr)?decidedHr:[])].filter(x=>x.source!=="GOV").sort((a,b)=>String(b.decidedAt??"").localeCompare(String(a.decidedAt??"")));
 const askSubject=(()=>{if(view!=="approvals"||!key)return "";const x=(inbox&&typeof inbox==="object"?inbox.items:[]).concat(decided).find(y=>String(y.id)===key);return x?String(x.source)+":"+String(x.kind)+":"+String(x.id):"";})();
 const askedMore=useRead("/api/operations/proxy/governance/actions/for?subjectRef="+encodeURIComponent(askSubject),!!askSubject,listOf,tick);
 /* Drawn payroll approval detail (Gross, Deductions, Net to pay, Previous month net): when the open approval is an M24 payroll run, its
    totals are read from GET /api/hr/proxy/runs/{id} (HR keeps the payroll; the read is refused without payroll read, then the card says so).
    Only the run totals are shown here, never a person's pay line. */
 const payRunId=(()=>{if(view!=="approvals"||!key||!inbox||typeof inbox!=="object")return null;const x=inbox.items.find(y=>String(y.id)===key||String(y.source??"")+String(y.id??"")===key);
  return x&&String(x.source)==="M24"&&String(x.kind)==="PAYROLL_RUN"&&/^[0-9a-f-]{36}$/i.test(String(x.id))?String(x.id):null;})();
 const payRun=useRead("/api/hr/proxy/runs/"+(payRunId??"none"),payRunId!==null,b=>b&&typeof b==="object"&&(b as DRow).totalNet!=null?b as DRow:null,tick);
 /* Emergency (break-glass) accesses and their review status (identity deployable via /api/identity-and-access/emergency-access-overview). */
 const emergency=useRead("/api/identity-and-access/emergency-access-overview",view==="quality"||view==="home",b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?{items:(b as {items:DRow[]}).items,pending:nOf((b as DRow).pendingReview),overdue:nOf((b as DRow).overdue)}:null);
 /* Hospital settings: the two-signature limit (0 = off) and the price list in force, read-only. */
 const twoSig=useRead("/api/operations/proxy/governance/approvals-policy",view==="settings"||view==="approvals",b=>b&&typeof b==="object"&&typeof (b as {twoSignaturesAboveMinor?:unknown}).twoSignaturesAboveMinor==="number"?(b as {twoSignaturesAboveMinor:number}).twoSignaturesAboveMinor:null);
 const fees=useRead("/api/billing-and-cashier/proxy/director-fees",view==="settings",listOf);
 const amt=(v:unknown,cur:unknown)=>moneyOf(v,cur,L==="fr"?"fr":"en");
 /* The module screen where an inbox item is decided; nothing when that module's screen is not open to this facility. */
 const OWNER:Record<string,string>={REQUISITION:"M21-S03",STOCK_REQUEST:"M22-S03",DISCOUNT:"M19-S03",DEPOSIT_REFUND:"M19-S06",LEAVE:"M24-S04",PAYROLL_RUN:"M24-S06",PAYROLL_HELD_PAY:"M24-S06"};
 const ownerScreen=(x:DRow)=>{const sc=OWNER[String(x.kind??"")];return sc&&allowedModule(sc.slice(0,3))?screenPath(sc):null;};
 const stageLabel=(st:unknown)=>st==="FIRST_SIGNATURE"?tr("First signature","Première signature"):st==="SECOND_SIGNATURE"?tr("Second signature","Seconde signature"):tr("Waiting","En attente");
 const KINDS:Record<string,[string,string]>={REQUISITION:["Purchase","Achat"],STOCK_REQUEST:["Stock request","Demande de stock"],DISCOUNT:["Discount","Remise"],DEPOSIT_REFUND:["Deposit refund","Remboursement d’acompte"],LEAVE:["Leave","Congé"],PAYROLL_RUN:["Payroll","Paie"],PAYROLL_HELD_PAY:["Pay of an approver","Paie d’un approbateur"]};
 const kindWord=(x:DRow)=>{const w=KINDS[String(x.kind??"")];return w?tr(w[0],w[1]):x.kind?whatOf(String(x.kind),L):"";};
 const apTitle=(x:DRow)=>{const text=String(x.title??x.summary??""),stock=/^Stock request (\S+) \((.+)\)$/.exec(text),pay=/^Payroll run (\S+)$/.exec(text),held=/^Held pay (\S+)$/.exec(text);
  return stock?tr("Stock request ","Demande de stock ")+stock[1]+" · "+(departmentName(stock[2],L)??stock[2]):pay?tr("Payroll ","Paie ")+pay[1]:held?tr("Pay of an approver, payroll ","Paie d’un approbateur, paie ")+held[1]:text||kindWord(x);};
 const isUrgent=(x:DRow)=>/^(?:URGENT|EMERGENCY|STAT|CRITICAL)$/.test(String(x.priority??""));
 const askedBy=(x:DRow)=>x.requestedBy!=null?personName(x.requestedBy):x.who==null?"—":String(x.who);
 const decisionPill=(x:DRow)=>/REJECT|REFUS/.test(String(x.decision))?<Pill tone="crit" icon={X}>{tr("Refused","Refusé")}</Pill>:<Pill tone="ok" icon={Check}>{x.decision==="SIGNED"?tr("First signature given","Première signature donnée"):tr("Approved","Approuvé")}</Pill>;
 /** Urgent first, then as the services sent them. */
 const inboxRows=(l:DRow[])=>[...l].sort((a,b)=>Number(isUrgent(b))-Number(isUrgent(a))).map((x,i)=>({key:String(x.source??"")+String(x.id??i),urgent:isUrgent(x),cells:[<><b>{apTitle(x)}</b><small>{[kindWord(x),x.neededBy?tr("needed by ","pour le ")+dmy(x.neededBy):"",isUrgent(x)?tr("Urgent","Urgent"):""].filter(Boolean).join(" · ")}</small></>,
  <span key="a" className="tnum">{x.amountMinor==null?"—":amt(x.amountMinor,x.currency)}</span>,<span key="w">{x.decidedAt?tr("Decided ","Décidé le ")+dmy(x.decidedAt):askedBy(x)}</span>,x.decidedAt?<span key="s">{decisionPill(x)}</span>:<Pill key="s" tone="warn" icon={Clock}>{stageLabel(x.stage)}</Pill>,<Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("approvals",String(x.id??""))}/>]}));
 /* Approvals list: local search and sort over the rows already read (drawn "Sort: As listed / By name"). */
 const apView=(l:DRow[])=>{const q=apQ.trim().toLowerCase();const f=q?l.filter(x=>(apTitle(x)+" "+kindWord(x)+" "+askedBy(x)).toLowerCase().includes(q)):l;return apSort==="name"?[...f].sort((a,b)=>apTitle(a).localeCompare(apTitle(b))):f;};
 const SOURCE:Record<string,[string,string]>={M19:["billing","la facturation"],M21:["purchasing","les achats"],M22:["the stores","le magasin"],M24:["HR","les RH"]};
 const inboxBody=(cols:string[],most?:number)=>inbox===null?<Busy/>:inbox==="denied"||inbox==="unavailable"?<NcTable cols={cols} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>:<>
  {rostersWaiting>0&&<Banner icon={Users} title={tr("Rosters waiting for approval","Plannings en attente d’approbation")}>{rostersWaiting+tr(". Open Approvals to decide."," : ouvrez Approbations pour décider.")}</Banner>}
  {inbox.items.length>0?<Table cols={cols} rows={inboxRows(inbox.items).slice(0,most)}/>:rostersWaiting>0?null:<Empty>{tr("Nothing is waiting for your decision.","Rien n’attend votre décision.")}</Empty>}
  {unreadSources}</>;
 const unreadSources=inbox&&typeof inbox==="object"&&inbox.unavailable.length>0?<NotConnected why={tr("Not read just now: ","Non lu pour l’instant : ")+inbox.unavailable.map(s=>SOURCE[s]?tr(SOURCE[s][0],SOURCE[s][1]):s).join(", ")}/>:null;

 const allowedModule=(m?:string)=>!m||isNavigableStatus(state.statuses[m]);
 /** The page's lesser actions and the screens that hold the work, all behind the one "More" button of the heading: the drawing shows none of them. */
 const more=(v:View,items:MoreItem[]=[])=><PageMore always lang={L} items={[...items,...(LINKS[v]??[]).filter(l=>allowedModule(l.module)).map(l=>({key:l.href,icon:SquareArrowOutUpRight,label:l.label[L==="fr"?1:0],href:l.href}))]}/>;
 const periodItem:MoreItem={key:"period",icon:CalendarRange,label:showPeriod?tr("Hide the period","Masquer la période"):tr("Change the period","Changer la période"),onClick:()=>setShowPeriod(s=>!s)};
 const exportList=(name:string,head:string[],rows:string[][])=><Btn icon={Download} label={tr("Export","Exporter")} disabled={!rows.length} onClick={()=>exportCsv(name,[head,...rows])}/>;
 /* The drawn list bar ("Search this list", "Sort: As listed / By name", count) over rows already read; one state per list. */
 const listBar=(id:string,shown:number,total:number)=><div className="cx-bar fil"><label className="cx-search"><Search aria-hidden="true"/><input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} value={lq[id]??""} onChange={e=>{const x=e.target.value;setLq(p=>({...p,[id]:x}));}}/></label><label className="fsel">{tr("Sort","Trier")}<select value={ls[id]??"listed"} onChange={e=>{const x=e.target.value==="name"?"name":"listed";setLs(p=>({...p,[id]:x}));}}><option value="listed">{tr("As listed","Ordre initial")}</option><option value="name">{tr("By name","Par nom")}</option></select></label><span className="cx-count tnum">{shown} / {total}</span></div>;
 const sv=<T,>(id:string,rows:T[],name:(x:T)=>string)=>searchSort(rows,lq[id]??"",ls[id]??"listed",name);

 const areaState=(d:AreaData,a:StatArea)=>{
  const s=d.states.find(x=>x.area===a);
  if(!s||s.phase==="loading")return {kind:"loading" as const};
  if(s.phase==="failed")return s.failure.kind==="forbidden"?{kind:"hide" as const}:{kind:"fail" as const,off:isOff(s.failure),text:isOff(s.failure)?tr("Not switched on","Non activé"):tr("Could not be read","N’a pas pu être lu")};
  return {kind:"ready" as const};
 };
 const kpi=(d:AreaData,rows:FlatRow[],a:StatArea,k:string,label:string,icon:LucideIcon,extra?:Partial<Kpi>):Kpi|null=>{
  const st=areaState(d,a);
  if(st.kind==="hide")return null;
  if(st.kind==="loading")return {label,value:"…",icon,...extra};
  if(st.kind==="fail")return {label,value:"—",icon,tone:"off",hint:st.text};
  const r=rowOf(rows,k);
  return {label,value:r?displayValue(r,L):statusLabel("MISSING",L),icon,...extra};
 };
 const shown=(items:(Kpi|null)[])=>items.filter((k):k is Kpi=>k!==null);
 const retryBar=(d:AreaData)=>d.failed.some(f=>f.failure.kind!=="forbidden"&&!isOff(f.failure))?<StateMessage kind="error" message={tr("Could not be read","N’a pas pu être lu")} lang={L} onRetry={d.reload} retryLabel={tr("Try again","Réessayer")}/>:null;
 const waitFor=(d:AreaData,a:StatArea,body:ReactNode)=>{const s=areaState(d,a);return s.kind==="hide"?null:s.kind==="loading"?<Busy/>:s.kind==="fail"?<StateMessage kind={s.off?"unavailable":"error"} message={s.text} lang={L} onRetry={s.off?undefined:d.reload} retryLabel={tr("Try again","Réessayer")}/>:body;};
 const periodBar=showPeriod&&<div className="cx-card"><PeriodPicker id="dr-period" value={choice} onChange={setChoice}/></div>;
 const quality=day.states.reduce((n,s)=>s.phase==="ready"?n+s.data.quality.reduce((m,q)=>m+(q.count>0?q.count:0),0):n,0);
 const openForm=(spec:FormSpec)=>setForm(spec);
 /** Sends one command to the governance service with the command id of the opened form, so that a retry of the same form is the same command. */
 const gov=(path:string,body:Record<string,unknown>)=>govPost(path,body,cmdRef.current||crypto.randomUUID());
 const F=(k:string,label:string,type:Field["type"]="text",req=false,options?:[string,string][]):Field=>({k,label,type,req,options});

 /* ---------- the drawn forms (15) ---------- */
 const cur=String(hospital.values.defaultCurrency??"");
 const KIND:Record<string,string>={adv:"ADVANCE",back:"REPAYMENT",paid:"EXPENSE",rep:"REIMBURSEMENT"};
 const KIND_LABEL:Record<string,[string,string]>={ADVANCE:["Advance to director","Avance au directeur"],REPAYMENT:["Paid back by director","Remboursement par le directeur"],EXPENSE:["Paid by director for hospital","Payé par le directeur pour l’hôpital"],REIMBURSEMENT:["Repaid to director","Remboursé au directeur"]};
 /** A person typed by name or staff reference, resolved in the staff directory; null unless exactly one matches. */
 const personOf=(typed:string)=>{if(!(people instanceof Map))return null;const t=typed.trim().toLowerCase();if(!t)return null;
  const hit=[...people].filter(([id,n])=>id.toLowerCase()===t||n.toLowerCase()===t);return hit.length===1?hit[0][0]:null;};
 /** A person in words. One the staff directory does not hold is said so; a piece of an internal number is never shown. */
 const personName=(id:unknown)=>id==null||id===""?"—":(people instanceof Map?people.get(String(id)):undefined)??(state.staffId&&String(id)===state.staffId&&state.person?.name?state.person.name:people===null?"…":tr("Name not known","Nom non connu"));
 const refusal=(code:string)=>code==="self_delegation_refused"?tr("Nobody names themselves acting director.","Personne ne se désigne soi-même intérimaire.")
  :code==="self_approval_refused"?tr("A second, different person confirms.","Une seconde personne, différente, confirme.")
  :code==="invalid_audience"?tr("This audience is not in the hospital’s list.","Ce destinataire n’est pas dans la liste de l’hôpital.")
  :code==="already_corrected"?tr("This entry was already corrected.","Cette écriture a déjà été corrigée.")
  :code==="same_person_cannot_sign_twice"?tr("The second signature is given by another person.","La seconde signature est donnée par une autre personne.")
  :code==="second_signature_required"?tr("The director signs first.","Le directeur signe d’abord.")
  :code==="maker_checker_violation"||code==="self_decision_refused"?tr("Nobody decides their own request.","Personne ne décide sa propre demande.")
  :code==="not_decidable_here"?tr("This request is decided on its own screen.","Cette demande se décide sur son propre écran.")
  :code==="approver_must_be_independent"||code==="self_close_refused"?tr("Nobody decides or closes their own matter: another person does it.","Personne ne décide ni ne clôt sa propre affaire : une autre personne le fait.")
  :code==="version_conflict"||code==="stale_version"?tr("Someone changed this meanwhile. Open it again.","Quelqu’un l’a modifié entre-temps. Rouvrez-le.")
  :code==="own_pay_unknown"?tr("Your sign-in is not linked to a staff file. Open the payroll page and confirm there that none of its lines is your own pay.","Votre connexion n’est pas liée à un dossier du personnel. Ouvrez la page de la paie et confirmez-y qu’aucune ligne n’est votre propre paie.")
  :code==="already_decided"?tr("This incident is already closed.","Cet incident est déjà clos.")
  :code==="duplicate_record"?tr("A change already waits for a second person.","Un changement attend déjà une seconde personne.")
  :code==="permission_denied"||code==="capability_denied"||code==="403"?tr("Your job cannot save this.","Votre poste ne permet pas d’enregistrer ceci.")
  :errorKey(code)!=="err.generic"?translate(L==="fr"?"fr":"en",errorKey(code))
  :tr("Not saved: ","Non enregistré : ")+code;
 const REG:Partial<Record<View,DirectorRegister>>={approvals:"director-approvals",supplies:"director-supplies",quality:"director-incidents",reports:"director-reports",account:"director-account"};
 const rpOne=()=>key&&Array.isArray(outReports)?outReports.find(x=>x.reportId===key)??null:null;
 /** Approves or refuses the open governance report. The version read is sent; a refused step shows the service's words and the list is read again only
  * after a success. */
 const rpStep=(step:"approve"|"refuse",note:string)=>{const o=rpOne();return o?gov("reports/"+String(o.reportId)+"/"+step,{expectedVersion:o.version,...(note?{note}:{})}).then(e=>e?refusal(e):reread()):tr("This report is not in the list read.","Ce rapport n’est pas dans la liste lue.");};
 /** The inbox item behind the open approval or supply page (matched by its id, or source+id). */
 const deciding=()=>key&&inbox&&typeof inbox==="object"?inbox.items.find(x=>String(x.id)===key||String(x.source??"")+String(x.id??"")===key)??null:null;
 /** Who is asked and about which item: the inbox item (approvals, supplies) or the outgoing report (reports). */
 const askTarget=()=>{const x=deciding();if(x&&x.requestedBy)return {requesterId:String(x.requestedBy),subjectRef:String(x.source)+":"+String(x.kind)+":"+String(x.id)};
  const o=view==="reports"?rpOne():null;return o?{requesterId:String(o.createdBy),subjectRef:"GOV:REPORT:"+String(o.reportId)}:null;};
 const SPEC:Record<string,()=>FormSpec>={
  rpApprove:()=>({title:tr("Approve","Approuver"),submit:tr("Approve","Approuver"),run:v=>rpStep("approve",v.note??""),fields:[F("note",tr("Note (optional)","Note"),"textarea")]}),
  rpRefuse:()=>({title:tr("Refuse","Refuser"),submit:tr("Save","Enregistrer"),run:v=>rpStep("refuse",v.why??""),fields:[F("why",tr("Reason","Motif"),"textarea",true)]}),
  approve:()=>({title:tr("Approve","Approuver"),submit:tr("Approve","Approuver"),run:v=>{const x=deciding();return x?decideItem(x,true,v.note??"",cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread()):tr("This request is not waiting for your decision.","Cette demande n’attend pas votre décision.");},fields:[F("note",tr("Note (optional)","Note"),"textarea")]}),
  refuse:()=>({title:tr("Refuse","Refuser"),submit:tr("Save","Enregistrer"),run:v=>{const x=deciding();return x?decideItem(x,false,v.why??"",cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread()):tr("This request is not waiting for your decision.","Cette demande n’attend pas votre décision.");},fields:[F("why",tr("Reason","Motif"),"textarea",true)]}),
  ask:()=>({title:tr("Ask for more information","Demander un complément"),submit:tr("Save","Enregistrer"),run:v=>{const t=askTarget();return t?gov("info-requests",{...t,question:v.q}).then(e=>e?refusal(e):reread()):tr("This request is not waiting for your decision.","Cette demande n’attend pas votre décision.");},...((x=>{const h=x?ownerScreen(x):null;return h?{link:{href:h,label:tr("Open the request’s screen","Ouvrir l’écran de la demande")}}:{};})(deciding())),fields:[F("q",tr("What you need","Ce qu’il faut"),"textarea",true)]}),
  action:()=>({title:tr("New action","Nouvelle action"),submit:tr("Save","Enregistrer"),run:v=>{const o=personOf(v.owner);return o?gov("actions",{title:v.text,ownerId:o,dueOn:v.due}).then(e=>e?refusal(e):reread()):tr("Name one person from the staff list.","Nommez une personne de la liste du personnel.");},fields:[F("text",tr("What to do","Quoi faire"),"text",true),F("owner",tr("Who","Qui"),"text",true),F("due",tr("By when","Échéance"),"date",true)]}),
  /* A report goes to the hospital's incident service, as from the wards. The command id of the opened form makes a second send the same report. */
  incident:()=>({title:tr("Report an incident","Signaler un incident"),submit:tr("Save","Enregistrer"),run:async v=>{
    const built=incidentBody({category:v.category??"",severity:v.level??"",place:v.place,description:v.notes??"",immediateAction:v.did,hideReporter:v.hide==="1"},cmdRef.current);
    if(!built.ok)return built.field==="description"?tr("Write what happened, in at least 10 characters.","Écrivez les faits, en au moins 10 caractères."):tr("Choose the kind and the level.","Choisissez le type et la gravité.");
    const r=await incidentsCall("POST","reports",built.body);if(!r.ok)return incidentRefusal(r.error,L)??refusal(r.error);reread();},
   fields:[F("category",tr("What kind","Type"),"select",true,INCIDENT_CATEGORIES.map(c=>[c.code,c[L]] as [string,string])),F("level",tr("Level","Gravité"),"select",true,INCIDENT_SEVERITIES.map(c=>[c.code,c[L]] as [string,string])),
    F("place",tr("Department or place","Service ou lieu")),F("notes",tr("What happened","Faits"),"textarea",true),F("did",tr("Done at once","Fait aussitôt"),"textarea"),F("hide",tr("Hide my name from the report","Masquer mon nom dans la déclaration"),"checkbox")]}),
  message:()=>({title:tr("New announcement","Nouvelle annonce"),submit:tr("Send","Envoyer"),run:v=>gov("announcements",{title:v.title,body:v.text,audience:v.to==="all"?"ALL_STAFF":v.to}).then(e=>e?refusal(e):reread()),fields:[F("title",tr("Title","Titre"),"text",true),F("text",tr("Message","Message"),"textarea",true),F("to",tr("To","À"),"select",true,[["all",tr("All staff","Tout le personnel")],["OPD",tr("Outpatients","Consultations externes")],["ED",tr("Emergency","Urgences")],["WRD",tr("Wards","Hospitalisation")],["THR",tr("Theatre","Bloc opératoire")],["MAT",tr("Maternity","Maternité")],["LAB",tr("Laboratory","Laboratoire")],["IMG",tr("Imaging","Imagerie")],["PHA",tr("Pharmacy","Pharmacie")]])]}),
  delegate:()=>({title:tr("Name an acting director","Désigner un intérimaire"),submit:tr("Save","Enregistrer"),run:v=>gov("delegations",{delegateId:v.who,startsOn:v.from,endsOn:v.to}).then(e=>e?refusal(e):reread()),fields:[F("who",tr("Person","Personne"),"select",true,people instanceof Map?[...people].map(([id,n])=>[id,n] as [string,string]):[]),F("from",tr("From","Du"),"date",true),F("to",tr("To","Au"),"date",true)]}),
  entry:()=>({title:tr("Record an entry","Saisir une écriture"),submit:tr("Save","Enregistrer"),run:v=>{const m=toMinor(v.amount,cur);if(m===null)return tr("Enter an amount above zero.","Saisissez un montant supérieur à zéro.");return gov("account-entries",{entryOn:v.date,kind:KIND[v.kind]??"",amountMinor:m,currency:cur,note:[v.purpose,v.proof].filter(Boolean).join(" · ")}).then(e=>e?refusal(e):reread());},fields:[F("date",tr("Date","Date"),"date",true),F("kind",tr("Kind","Type"),"select",true,[["adv",tr("Advance to director","Avance au directeur")],["back",tr("Paid back by director","Remboursement par le directeur")],["paid",tr("Paid by director for hospital","Payé par le directeur pour l’hôpital")],["rep",tr("Repaid to director","Remboursé au directeur")]]),F("amount",inCurrency(tr("Amount ({currency})","Montant ({currency})")),"number",true),F("purpose",tr("Purpose","Objet"),"textarea",true),F("proof",tr("Proof","Justificatif"))]}),
  head:()=>{const deps=heads&&typeof heads==="object"?heads.items:[];const match=deps.find(d=>String(d.name??"").toLowerCase()===String(key??"").toLowerCase());
   return {title:tr("Change head of department","Changer de responsable"),submit:tr("Save","Enregistrer"),
   ...(heads&&typeof heads==="object"&&Array.isArray(staffIds)?{run:(v:Record<string,string>)=>{const dep=v.dept||(match?String(match.id):"");if(!dep||!v.head)return tr("Choose the department and the new head.","Choisissez le service et le nouveau responsable.");
     return proxyPost("/api/hr/proxy/departments/"+encodeURIComponent(dep)+"/head",{headStaffId:v.head,...(v.why?{reason:v.why}:{})},cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread());}}
    :{off:tr("Heads of department could not be read from HR.","Les chefs de service n’ont pas pu être lus aux RH.")}),
   fields:[F("dept",tr("Department","Service"),"select",true,deps.map(d=>[String(d.id),String(d.name??d.code)] as [string,string])),F("head",tr("New head","Nouveau responsable"),"select",true,Array.isArray(staffIds)?staffIds:[]),F("why",tr("Reason (optional)","Motif (facultatif)"),"textarea")],
   ...(heads&&typeof heads==="object"&&heads.twoPerson?{intro:tr("A second person confirms the change before it takes effect.","Une seconde personne confirme le changement avant son effet.")}:{})} as FormSpec;},
  assistant:()=>({title:tr("Name an assistant head","Nommer un adjoint"),submit:tr("Save","Enregistrer"),
   intro:(openDep?.assistantName?tr("This replaces: ","Ceci remplace : ")+String(openDep.assistantName)+". ":"")+(heads&&typeof heads==="object"&&heads.twoPerson?tr("A second person confirms the change before it takes effect.","Une seconde personne confirme le changement avant son effet."):tr("It takes effect at once, in this department only.","Effet immédiat, dans ce service seulement.")),
   ...(openDep&&Array.isArray(depStaff)?{run:(v:Record<string,string>)=>proxyPost("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep.id))+"/assistant",{assistantStaffId:v.who,...(v.why?{reason:v.why}:{})},cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread())}
    :{off:tr("The staff of this department could not be read from HR.","Le personnel de ce service n’a pas pu être lu aux RH.")}),
   fields:[F("who",tr("Assistant head","Adjoint"),"select",true,Array.isArray(depStaff)?depStaff:[]),F("why",tr("Reason (optional)","Motif (facultatif)"),"textarea")]} as FormSpec),
  assign:()=>({title:tr("Assign","Confier"),submit:tr("Save","Enregistrer"),run:v=>{const o=one;if(!o||o.version==null)return tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.");if(!v.owner)return tr("Choose who follows it up.","Choisissez qui assure le suivi.");
   return proxyPost("/api/incidents/proxy/"+o.incidentId+"/assign",{commandId:cmdRef.current||crypto.randomUUID(),expectedVersion:o.version,assigneeId:v.owner,...(v.note?{note:v.note}:{})},cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread());},
   fields:[F("owner",tr("Who follows it up","Qui suit"),"select",true,people instanceof Map?[...people].map(([id,n])=>[id,n] as [string,string]):[]),F("note",tr("Note (optional)","Note"),"textarea")]}),
  closeInc:()=>({title:tr("Close incident","Clore"),submit:tr("Close","Clore"),run:v=>{const o=one;if(!o||o.version==null)return tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.");
   return proxyPost("/api/incidents/proxy/"+o.incidentId+"/close",{commandId:cmdRef.current||crypto.randomUUID(),expectedVersion:o.version,note:v.note},cmdRef.current||crypto.randomUUID()).then(e=>e?refusal(e):reread());},
   fields:[F("note",tr("What was found and done","Constat et mesures"),"textarea",true)]}),
  correct:()=>({title:tr("Correct details","Corriger"),submit:tr("Save","Enregistrer"),run:v=>{if(!key)return tr("Open the entry to correct first.","Ouvrez d’abord l’écriture à corriger.");const m=toMinor(v.amount,cur);if(m===null)return tr("Enter an amount above zero.","Saisissez un montant supérieur à zéro.");return gov("account-entries",{entryOn:v.date,kind:KIND[v.kind]??"",amountMinor:m,currency:cur,correctsEntryId:key,note:[v.purpose,v.proof,v.why].filter(Boolean).join(" · ")}).then(e=>e?refusal(e):reread());},fields:[F("date",tr("Date","Date"),"date",true),F("kind",tr("Kind","Type"),"select",true,[["adv",tr("Advance to director","Avance au directeur")],["back",tr("Paid back by director","Remboursement par le directeur")],["paid",tr("Paid by director for hospital","Payé par le directeur pour l’hôpital")],["rep",tr("Repaid to director","Remboursé au directeur")]]),F("amount",inCurrency(tr("Amount ({currency})","Montant ({currency})")),"number",true),F("purpose",tr("Purpose","Objet"),"textarea",true),F("proof",tr("Proof","Justificatif")),F("why",tr("Reason for the correction","Motif"),"textarea",true)]}),
  attach:()=>({title:tr("Attach a file","Joindre un fichier"),submit:tr("Attach","Joindre"),run:async()=>{const reg=REG[view];if(!reg||!key)return tr("Open the record first.","Ouvrez d’abord le dossier.");const f=await chosenFile("f-file");if(!f)return tr("Choose a file.","Choisissez un fichier.");return gov("records/"+reg+"/"+encodeURIComponent(key)+"/attachments",f).then(e=>e==="attachment_too_large"?tr("The file is larger than the hospital allows.","Le fichier dépasse la taille admise par l’hôpital."):e?refusal(e):reread());},fields:[F("file",tr("File","Fichier"),"file",true)]}),
 };
 /** Opens a form for the one record that was clicked. */
 const openFor=(spec:FormSpec)=>{cmdRef.current=crypto.randomUUID();openForm(spec);};
 const gone=tr("It changed meanwhile. Close this and look at the list again.","Changé entre-temps. Fermez et revoyez la liste.");
 /** Closes an open action with a note of what was done. The action is looked up again at sending, so one that is no longer open is not closed twice. */
 const markDone=(a:DRow)=>openFor({title:tr("Mark done","Marquer fait"),intro:String(a.title??"")+" · "+personName(a.ownerId),submit:tr("Save","Enregistrer"),
  run:v=>{const x=sameRecord<DRow>(actions,"actionId",a.actionId,"OPEN");return x?gov("actions/"+String(x.actionId)+"/done",{expectedVersion:x.version,note:v.note}).then(e=>e?refusal(e):reread()):gone;},
  fields:[F("note",tr("What was done","Ce qui a été fait"),"textarea",true)]});
 /** Confirms an account entry that waits for a second person. The box must be ticked, and the entry must still be waiting; the service decides who may
  * confirm. */
 const confirmEntry=(e:DRow)=>openFor({title:tr("Confirm","Confirmer"),intro:[dmy(e.entryOn),kindOf(e.kind),amt(e.amountMinor,e.currency),String(e.note??"")].filter(Boolean).join(" · "),submit:tr("Confirm","Confirmer"),
  run:v=>{if(v.ok!=="1")return tr("Tick the box once you have checked.","Cochez la case après vérification.");const x=sameRecord<DRow>(entries,"entryId",e.entryId,"WAITING");return x?gov("account-entries/"+String(x.entryId)+"/confirm",{}).then(r=>r?refusal(r):reread()):gone;},
  fields:[F("ok",tr("I have checked this","J’ai vérifié"),"checkbox")]});
 /** The other answer to an entry that waits (V1397): it stays in the list as written, with who refused it and why. */
 const refuseEntry=(e:DRow)=>openFor({title:tr("Refuse","Refuser"),intro:[dmy(e.entryOn),kindOf(e.kind),amt(e.amountMinor,e.currency),String(e.note??"")].filter(Boolean).join(" · "),submit:tr("Refuse","Refuser"),
  run:v=>{const x=sameRecord<DRow>(entries,"entryId",e.entryId,"WAITING");return x?gov("account-entries/"+String(x.entryId)+"/refuse",{reason:v.why}).then(r=>r?refusal(r):reread()):gone;},
  fields:[F("why",tr("Reason","Motif"),"textarea",true)]});
 /** "New action" already filled in: for an item the stores are short of, or for the head of a department. */
 const giveAction=(text:string,owner="")=>{const spec=SPEC.action();openFor({...spec,fields:spec.fields.map(f=>f.k==="text"?{...f,value:text}:f.k==="owner"?{...f,value:owner}:f)});};
 /** Names the person who answers a complaint. The governance service checks the right and the version. */
 const assignComplaint=(c:GovRow)=>openFor({title:tr("Assign","Confier"),intro:String(c.subject??""),submit:tr("Save","Enregistrer"),run:v=>gov("complaints/"+String(c.complaintId)+"/assign",{expectedVersion:c.version,assignedTo:v.owner}).then(e=>e?refusal(e):reread()),
  fields:[F("owner",tr("Who answers it","Qui répond"),"select",true,people instanceof Map?[...people].map(([id,n])=>[id,n] as [string,string]):[])]});
 /* One command id per opened form: a retry after a lost reply replays on the server, never duplicates. */
 /** Drawn complaint action "Record the answer" (governance POST complaints/{id}/answer; the service checks gov:complaints_manage, the version and the
  *  ASSIGNED state, and writes the audit row in the same transaction). The two drawn fields are kept together as the one recorded response. */
 const answerComplaint=(c:GovRow)=>{cmdRef.current=crypto.randomUUID();openForm({title:tr("Record the answer","Noter la réponse"),submit:tr("Save","Enregistrer"),
  run:v=>{const text=[v.answer??"",v.done??""].map(x=>x.trim()).filter(Boolean).join("\n");if(text.length<3)return tr("Write the answer.","Écrivez la réponse.");
   return gov("complaints/"+String(c.complaintId)+"/answer",{expectedVersion:c.version,response:text}).then(e=>e?refusal(e):reread());},
  fields:[F("answer",tr("Answer","Réponse"),"textarea",true),F("done",tr("What was said or done","Ce qui a été dit ou fait"),"textarea")]});};
 /** Drawn printout "Complaint and answer" (RÉCLAMATION ET RÉPONSE) from the complaint as the service sent it. */
 const complaintSheet=(c:GovRow)=>doc(tr("Complaint and answer","Réclamation et réponse"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Complaint","Réclamation"),String(c.code??"")+" · "+String(c.subject??"")],[tr("Detail","Détail"),String(c.detail??"")],[tr("Received","Reçue"),showTime(String(c.createdAt??""))],[tr("Answer","Réponse"),String(c.response??"")],[tr("Answered","Répondue"),c.answeredAt?showTime(String(c.answeredAt)):"—"]]}/>);
 const form_=(id:keyof typeof SPEC)=>()=>{cmdRef.current=crypto.randomUUID();openForm(SPEC[id]());};
 const dialog=(title:string,body:ReactNode)=>setDlg({title,body});

 /* ---------- documents (letterhead; only figures the service sent) ---------- */
 const figureDoc=(title:string,rows:FlatRow[],area?:StatArea)=>doc(title,<DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]} rows={rows.filter(r=>r.breakdown===""&&(!area||r.area===area)&&r.status!=="NOT_CAPTURED").map(r=>[r.indicator,displayValue(r,L)])}/>);

 /* Staff summary (drawn print): the HR figures read for this screen (M24 through the HR api); a figure not read prints "Not read", never zero. */
 const notRead=tr("Not read","Non lu");
 /* Lateness and unjustified absence this month (M24 staff-figures); absent while the running HR service is older. A figure without clock records is said so, never zero. */
 const att=staffFig&&typeof staffFig==="object"&&staffFig.attendanceThisMonth&&typeof staffFig.attendanceThisMonth==="object"?staffFig.attendanceThisMonth as DRow:null;
 const attRows=(x:DRow):[string,string][]=>{const clock=(v:unknown)=>typeof v==="number"?String(v):tr("Attendance not recorded","Présence non enregistrée");return [
  [tr("Unjustified absences","Absences injustifiées"),String(nOf(x.unjustifiedAbsences))],[tr("Absences waiting for a decision","Absences à examiner"),String(nOf(x.absencesToDecide))],
  [tr("Late arrivals","Arrivées en retard"),clock(x.lateArrivals)],[tr("Staff who came late","Personnes arrivées en retard"),clock(x.lateStaff)],[tr("Shifts without a clock record","Postes sans pointage"),clock(x.shiftsWithoutClockRecord)]];};
 const staffSummary=()=>{const n=(v:unknown)=>typeof v==="number"?String(v):v==="unplanned"?tr("No posts planned yet","Aucun poste planifié pour l’instant"):notRead;const f=staffFig&&typeof staffFig==="object"?staffFig:null;
  const abs=(f?.absenceThisMonth??null) as DRow|null;
  doc(tr("Staff summary","Synthèse du personnel"),<>
   <DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]} rows={[[tr("Employed","Employés"),n(staffCount)],[tr("On duty now","En service"),n(onDuty)],[tr("On leave today","En congé"),n(onLeave)],[tr("Posts vacant","Postes vacants"),n(vacant)],
    [tr("Staff on leave this month","Personnes en congé ce mois"),abs?String(abs.staff??0):notRead],[tr("Days of leave this month","Jours de congé ce mois"),abs?String(abs.days??0):notRead],...(att?attRows(att):[])]}/>
   {f?<DocTable head={[tr("Department","Service"),tr("Active","Actifs")]} rows={(f.byDepartment as DRow[]).map(x=>[departmentName(String(x.name??x.code),L)??"",String(x.active??0)])}/>:<p className="note">{tr("Staff by department could not be read.","Le personnel par service n’a pas pu être lu.")}</p>}
   {f&&(f.expiring as DRow[]).length>0&&<DocTable head={[tr("Expiring in 90 days","Expire sous 90 jours"),tr("Count","Nombre"),tr("First","Premier")]} rows={(f.expiring as DRow[]).map(x=>[whatOf(String(x.kind),L),String(x.count??0),dmy(x.firstOn)])}/>}</>);};
 const staffReady=[staffCount,onDuty,onLeave,vacant,staffFig].every(v=>v!==null);
 /* ---------- My work ---------- */
 const bars=bucketsOf(monRows,"outpatient.consultations_completed","clinic").map(r=>[departmentName(r.dims.clinic,L)??r.dims.clinic,num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
 const monthState=areaState(month,"outpatient");
 /* Drawn: "Next approval" opens the first request waiting; with none waiting, or while the inbox is not read, it opens the Approvals page. */
 const nextApproval=inbox&&typeof inbox==="object"&&inbox.items[0]?.id!=null?String(inbox.items[0].id):null;
 /* Needs attention (drawn): statistics records to check, stock below the agreed level (M22 par levels), overdue actions and open complaints
    (governance). Each source the server refuses or cannot send is named as not read, never counted as zero. */
 const lateActions=Array.isArray(actions)?actions.filter(x=>x.state==="OPEN"&&x.late===true).length:null;
 const openComplaints=Array.isArray(complaints)?complaints.filter(c=>c.state!=="CLOSED").length:null;
 const lowStock=Array.isArray(belowPar)?belowPar.length:null;
 const attnItems:{id:string;title:string;n:number;href?:string;view?:View}[]=[
  ...(lowStock?[{id:"attn-stock",title:tr("Stock below level","Stock sous le seuil"),n:lowStock,view:"supplies" as View}]:[]),
  ...(lateActions?[{id:"attn-actions",title:tr("Overdue actions","Actions en retard"),n:lateActions,view:"followup" as View}]:[]),
  ...(openComplaints?[{id:"attn-complaints",title:tr("Complaints open","Réclamations ouvertes"),n:openComplaints,view:"quality" as View}]:[]),
  ...(quality>0?[{id:"stat-attention",title:tr("Statistics records to check","Dossiers de statistiques à vérifier"),n:quality,href:isNavigableStatus(state.statuses.M28)?screenPath("M28-S23"):undefined}]:[]),
 ].filter(a=>!a.view||MENUS[role].includes(a.view)); // as drawn: a job is not shown a matter whose page is not on its menu
 const attnUnread=[lowStock===null&&belowPar!==null?tr("stock below the agreed level","le stock sous le seuil"):"",lateActions===null&&actions!==null?tr("overdue actions","les actions en retard"):"",openComplaints===null&&complaints!==null?tr("open complaints","les réclamations ouvertes"):""].filter(Boolean);
 /* Drawn: one line per matter (.due), its words, the number under them and "Open". */
 const attnBody=<>{attnItems.map(a=><Due key={a.id} action={a.view?<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go(a.view!)}/>:a.href?<Btn icon={Eye} label={tr("Open","Ouvrir")} href={a.href}/>:undefined}><b>{a.title}</b><small className="tnum">{a.n}</small></Due>)}
  {day.loading||belowPar===null||actions===null||complaints===null?<Busy/>:attnItems.length===0&&attnUnread.length===0&&<Empty>{tr("Nothing.","Rien.")}</Empty>}
  {attnUnread.length>0&&<NotConnected why={tr("Not read: ","Non lu : ")+attnUnread.join(", ")+"."}/>}</>;
 /* A home tile without its figure: still reading, not read, or refused. Reading is never said as "Not connected", and none of them is a zero. */
 /** A tile opens its page only when that page is on this job's menu. */
 const goTo=(v:View)=>MENUS[role].includes(v)?()=>go(v):undefined;
 const noFigure=(read:unknown)=>read===null?{value:"…"}:Array.isArray(read)&&read.length===0?{value:"—",tone:"off" as const,hint:tr("Nothing recorded yet","Rien d’enregistré pour l’instant")}:{value:"—",tone:"off" as const,hint:read==="unavailable"?tr("Could not be read","N’a pas pu être lu"):tr("Not read","Non lu")};
 /* Drawn as bars, oldest day first. Days in more than one currency cannot share a scale: they stay a table. */
 const moneyFive=(all:ReturnType<typeof closingsByDay>)=>{const five=all.slice(0,5).reverse(),code=five[0]?.currency;
  return five.every(c=>c.currency===code&&c.received>=0)?<Bars items={five.map(c=>[c.day.slice(8,10)+"/"+c.day.slice(5,7),c.received] as [string,number])} empty="" fmt={v=>moneyOf(v,code,L==="fr"?"fr":"en")}/>
   :<Table cols={[tr("Day","Jour"),tr("Received","Encaissé")]} rows={five.map(c=>({key:c.day+c.currency,cells:[dmy(c.day),<span key="r" className="tnum">{moneyOf(c.received,c.currency,L==="fr"?"fr":"en")}</span>]}))}/>;};
 const home=<>
  {role==="acting"&&!myDelegation&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>{tr("You can read, not decide, until the director names you.","Lecture seule sans délégation.")}</Banner>}
  {/* The drawing has no visible page title: the one h1 names the page "My work", as on the other drawn homes. */}
  <h1 id="my-work" className="visually-hidden">{tr("My work","Mon travail")}</h1>
  <HomeUrgentAlerts lang={L==="fr"?"fr":"en"} href={"?view=notices"+(askedRole?"&role="+askedRole:"")}/>
  {/* Patients who cannot pay and wait in their bed: the director may let them leave. Drawn only when somebody waits. */}
  <DischargesWaiting lang={L==="fr"?"fr":"en"} digitsOf={currencyDigits}/>
  <div className="hero">
   <div className="greet"><span>{tr("Welcome back,","Bon retour,")}</span><b>{state.person?.name||state.user||PAGE.home[L]}</b><span>{TITLE[role][L==="fr"?1:0]} · {today?today.split("-").reverse().join("/"):""}</span></div>
   <Btn primary icon={Play} label={tr("Next approval","Approbation suivante")} onClick={()=>go("approvals",nextApproval)}/>
   {goTo("announce")&&<Btn icon={Megaphone} label={tr("Announce to staff","Informer le personnel")} onClick={()=>go("announce")}/>}
   {goTo("reports")&&<Btn icon={FileText} label={tr("Daily report","Rapport du jour")} onClick={()=>go("reports")}/>}
   {/* The drawing does not show the director's own shifts and leave: they open from here, as on the ward and nurse homes. */}
   {isNavigableStatus(state.statuses.M24)&&<PageMore always lang={L==="fr"?"fr":"en"} items={[{key:"attendance",icon:CalendarClock,label:tr("My shifts and attendance","Mes postes et ma présence"),onClick:askForAttendance}]}/>}
  </div>
  <Kpis items={[
   inbox!==null&&inbox!=="denied"&&inbox!=="unavailable"?{label:tr("Waiting for you","En attente de vous"),value:String(inbox.items.length+rostersWaiting),icon:SquareCheck,tone:"warn",go:()=>go("approvals")}:{label:tr("Waiting for you","En attente de vous"),icon:SquareCheck,...noFigure(inbox),go:()=>go("approvals")},
   (f=>f?{label:tr("Cash received yesterday","Encaissements d’hier"),value:f,icon:Banknote,tone:"ok",go:goTo("money")}:{label:tr("Cash received yesterday","Encaissements d’hier"),icon:Banknote,...noFigure(yesterdaySum),go:goTo("money")})(summaryFigure(yesterdaySum,"revenueMinor",L==="fr"?"fr":"en")) as Kpi,
   ...shown([kpi(day,dayRows,"inpatient","inpatient.current_inpatients",tr("Beds occupied","Lits occupés"),BedDouble,{go:goTo("activity")})]).map(k=>{const b=rowOf(dayRows,"inpatient.beds_in_service");return b&&num(b)!==null?{...k,value:<>{k.value} / {displayValue(b,L)}</>}:k;}),
   (Array.isArray(incidents)?(n=>({label:tr("Open safety matters","Incidents ouverts"),value:String(n),icon:Shield,...(n>0?{tone:"urg" as const}:{}),go:goTo("quality")}))(incidents.filter(i=>i.status==="OPEN"||i.status==="REPORTED"||i.status==="ASSIGNED").length+(emergency&&typeof emergency==="object"?emergency.pending:0))
    :{label:tr("Open safety matters","Incidents ouverts"),icon:Shield,...noFigure(incidents),go:goTo("quality")}) as Kpi,
  ]}/>
  <div className="home2"><div>
   <Card title={tr("Waiting for your decision","Votre décision")} id="dr-wait" extra={<Btn icon={Eye} label={tr("View all","Tout voir")} onClick={()=>go("approvals")}/>}>
    {inboxBody([tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""],6)}</Card>
   {monthState.kind!=="hide"&&<Card title={tr("Patients by department this month","Patients par service")} id="dr-dept">
    {monthState.kind==="loading"?<Busy/>:monthState.kind==="fail"?<StateMessage kind={monthState.off?"unavailable":"error"} message={monthState.text} lang={L} onRetry={monthState.off?undefined:month.reload} retryLabel={tr("Try again","Réessayer")}/>:<Bars items={bars} empty={tr("No figure for this period.","Aucun chiffre pour cette période.")}/>}</Card>}
  </div><div>
   <Card title={tr("Needs attention","À traiter")} id="dr-attn">
    {attnBody}</Card>
   <Card title={tr("Money, last 5 days","Trésorerie, 5 jours")} id="dr-money5">{closings===null?<Busy/>:Array.isArray(closings)?(closingsByDay(closings).length===0?<Empty>{tr("No closed till.","Aucune caisse clôturée.")}</Empty>
    :moneyFive(closingsByDay(closings)))
    :<NotConnected why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>}</Card>
  </div></div></>;

 /* ---------- Approvals ---------- */
 const approvalCols=[tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""];
 /** The open request of the approvals inbox, when the inbox sent it (used by the detail card and the decision sheet). */
 const apItem=key&&inbox&&typeof inbox==="object"?inbox.items.find(x=>String(x.id)===key||String(x.source??"")+String(x.id??"")===key):undefined;
 const apQuotes=Array.isArray(apItem?.quotes)?apItem!.quotes as DRow[]:[];
 /** A request already decided is still opened from the list: its title and history stay readable. */
 const apDone=key?decided.filter(x=>String(x.id)===key):[];
 const apAny=apItem??apDone[0];
 const twoNeeded=apItem&&(apItem.stage==="FIRST_SIGNATURE"||apItem.stage==="SECOND_SIGNATURE");
 const apHeadName=apAny?apTitle(apAny):inbox===null?"…":tr("Request","Demande");
 const apStory=apAny?[...(apItem?.since?[{key:"asked",what:tr("Asked","Demandé"),meta:askedBy(apItem)+" · "+showTime(String(apItem.since))}]:[]),
  ...(apItem?.stage==="SECOND_SIGNATURE"?[{key:"first",what:tr("First signature given","Première signature donnée"),meta:tr("The second is waited for.","La seconde est attendue.")}]:[]),
  ...(Array.isArray(askedMore)?askedMore.map(x=>({key:String(x.actionId),what:tr("More information asked","Complément demandé"),meta:showTime(String(x.createdAt??"")),note:[String(x.title??""),x.doneNote?tr("Answer: ","Réponse : ")+String(x.doneNote):""].filter(Boolean).join(" · ")})):[]),
  ...[...apDone].reverse().map((x,i)=>({key:"d"+i,what:/REJECT|REFUS/.test(String(x.decision))?tr("Refused","Refusé"):x.decision==="SIGNED"?tr("First signature","Première signature"):tr("Approved","Approuvé"),meta:tr("You","Vous")+" · "+showTime(String(x.decidedAt??""))}))]:[];
 const approvals=key?<>
  <Crumb items={[{label:PAGE.approvals[L],go:()=>go("approvals")}]} current={apHeadName}/>
  <Head icon={PAGE.approvals.icon} title={apHeadName} sub={apAny?[kindWord(apAny),apItem?tr("asked by ","demandé par ")+askedBy(apItem):""].filter(Boolean).join(" · "):tr("This request no longer waits for a decision.","Cette demande n’attend plus de décision.")}>{/* Deputy (drawn ACT.approve for ROLE deputy): above the two-signature limit the deputy gives the second signature once the first is
   recorded (inbox stage SECOND_SIGNATURE); before that the button says "The director signs first.". The service refuses a second signature by the first signer. */}
  {apItem?<Pill tone="warn" icon={Clock}>{stageLabel(apItem.stage)}</Pill>:apDone[0]&&decisionPill(apDone[0])}
  {apItem&&mayDecide&&<>{role==="deputy"&&twoNeeded
   ?<Btn primary icon={Signature} label={tr("Give second signature","Seconde signature")} onClick={form_("approve")} why={apItem.stage==="FIRST_SIGNATURE"?tr("The director signs first.","Le directeur signe d’abord."):undefined}/>
   :<Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("approve")}/>}{apItem.kind!=="PAYROLL_HELD_PAY"&&<Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("refuse")}/>}<Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/></>}{/* Drawn printout "Decision sheet" (FICHE DE DÉCISION) of the open request. */}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!apAny} onClick={()=>apAny&&doc(tr("Decision sheet","Fiche de décision"),<><DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Subject","Objet"),apTitle(apAny)],[tr("Asked by","Demandeur"),askedBy(apAny)],[tr("Amount","Montant"),apAny.amountMinor==null?"—":amt(apAny.amountMinor,apAny.currency)],[tr("Decision","Décision"),apItem?stageLabel(apItem.stage):decisionPill(apAny)]]}/><DocTable head={[tr("Action","Action"),tr("By and when","Par et quand")]} rows={apStory.map(x=>[x.what,x.meta])}/></>)}/></Head>
  {twoNeeded&&<Banner icon={Users} title={tr("Two signatures needed","Deux signatures requises")}>{typeof twoSig==="number"&&twoSig>0?tr("Above ","Au-delà de ")+amt(twoSig,apItem!.currency??cur):tr("This amount is above the hospital’s limit.","Ce montant dépasse le seuil de l’hôpital.")}{apItem!.stage==="SECOND_SIGNATURE"?" · "+tr("the first is given","la première est donnée"):""}</Banner>}
  {!mayDecide&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>{tr("You can read, not decide, until the director names you.","Lecture seule sans délégation.")}</Banner>}
  <div className="home2"><div><Card title={tr("Request","Demande")} id="ap-req">{apAny?<Kv rows={[[tr("Request","Demande"),apTitle(apAny)],[tr("Kind","Type"),kindWord(apAny)],...(apItem?[[tr("Amount","Montant"),apItem.amountMinor==null?"—":<span key="a" className="tnum">{amt(apItem.amountMinor,apItem.currency)}</span>],[tr("Asked by","Par"),askedBy(apItem)],...(apItem.neededBy?[[tr("Needed by","Pour le"),dmy(apItem.neededBy)]]:[]),...(apItem.reason?[[tr("Reason","Motif"),String(apItem.reason)]]:[]),...(apItem.costCentre?[[tr("Paid by the budget of","Budget débité"),departmentName(String(apItem.costCentre),L)??String(apItem.costCentre)]]:[]),...(apQuotes.length?[[tr("Quotations","Devis"),<span key="q" className="tnum">{apQuotes.map(q=>String(q.quoteRef??"")+" "+amt(q.amountMinor,q.currency)+(q.expired===true?tr(" (expired)"," (expiré)"):"")).join(" · ")}</span>]]:apItem.kind==="REQUISITION"&&Array.isArray(apItem.quotes)?[[tr("Quotations","Devis"),tr("None received yet","Aucun reçu pour l’instant")]]:[]),[tr("Since","Depuis"),apItem.since?showTime(String(apItem.since)):"—"],[tr("State","État"),stageLabel(apItem.stage)]] as [string,ReactNode][]:[[tr("State","État"),decisionPill(apAny)]] as [string,ReactNode][])]}/>:inbox===null||decidedOps===null?<Busy/>:inbox==="denied"||inbox==="unavailable"?<NotConnected why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>:<Empty>{tr("This request no longer waits for a decision.","Cette demande n’attend plus de décision.")}</Empty>}</Card></div><div><Card title={tr("History","Historique")} id="ap-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={apStory}/></Card>{payRunId&&<Card title={tr("Payroll","Paie")} id="ap-pay">{payRun===null?<Busy/>:typeof payRun==="object"?(r=>{const big=(v:unknown)=>v==null||v===""?"—":Number(v).toLocaleString(L==="fr"?"fr-FR":"en-GB")+" "+String(r.currency??"").trim();
   const gross=Number(r.totalGross),net=Number(r.totalNet);const va=(r.variance??null) as DRow|null;
   const prevNet=va&&va.basis==="EARLIER_APPROVED_RUN"&&va.totalNetDelta!=null?net-Number(va.totalNetDelta):null;
   return <Kv rows={[[tr("Staff","Personnel"),<span key="c" className="tnum">{String(r.staffCount??"—")}</span>],[tr("Gross","Brut"),<span key="g" className="tnum">{big(r.totalGross)}</span>],
    [tr("Deductions","Retenues"),<span key="d" className="tnum">{Number.isFinite(gross-net)?big(gross-net):"—"}</span>],[tr("Net to pay","Net à payer"),<b key="n" className="tnum">{big(r.totalNet)}</b>],
    [tr("Previous month net","Net du mois précédent"),<span key="p" className="tnum">{prevNet===null?tr("No previous run","Aucune paie précédente"):big(prevNet)}</span>]]}/>;})(payRun):<NotConnected why={tr("The payroll figures could not be read.","Les chiffres de la paie n’ont pas pu être lus.")}/>}</Card>}<AttachmentsCard reg="director-approvals" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div></div></>
  :(waiting=>{
   const approved=decided.filter(x=>!/REJECT|REFUS/.test(String(x.decision)));
   const all=chip==="wait"?waiting:chip==="ok"?approved:[...waiting,...decided],rows=apView(all);
   const plain=rows.map(x=>[apTitle(x),x.amountMinor==null?"":amt(x.amountMinor,x.currency),x.decidedAt?tr("Decided ","Décidé le ")+dmy(x.decidedAt):askedBy(x),x.decidedAt?(/REJECT|REFUS/.test(String(x.decision))?tr("Refused","Refusé"):tr("Approved","Approuvé")):stageLabel(x.stage)]);
   return <>
  <Head icon={PAGE.approvals.icon} title={PAGE.approvals[L]} sub={tr("Everything that needs the director. Nobody approves their own request.","Tout ce qui exige le directeur.")}>{more("approvals")}</Head>
  {!mayDecide&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>{tr("You can read, not decide, until the director names you.","Lecture seule sans délégation.")}</Banner>}
  {/* Weekly rosters sent by the heads of department; the card is absent when the hospital has chosen another approver. */}
  {role!=="deputy"&&<PeopleFrame profile="director"><RostersWaitingCard/></PeopleFrame>}
  <div className="cx-card"><Chips label={PAGE.approvals[L]} value={chip} onChange={setChip} items={[{id:"all",label:tr("All","Tous"),n:waiting.length+decided.length},{id:"wait",label:tr("Waiting","En attente"),n:waiting.length},{id:"ok",label:tr("Approved, 30 days","Approuvé, 30 jours"),n:approved.length}]}/>
   <div className="cx-bar fil"><label className="cx-search"><Search aria-hidden="true"/><input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} value={apQ} onChange={e=>setApQ(e.target.value)}/></label><label className="fsel">{tr("Sort","Trier")}<select value={apSort} onChange={e=>setApSort(e.target.value==="name"?"name":"listed")}><option value="listed">{tr("As listed","Ordre initial")}</option><option value="name">{tr("By name","Par nom")}</option></select></label><span className="cx-count tnum">{rows.length+" / "+all.length}</span></div>
   {inbox===null?<Busy/>:!Array.isArray((inbox as {items?:unknown}).items)?<NcTable cols={approvalCols} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>:rows.length?<Table cols={approvalCols} rows={inboxRows(rows)}/>:<Empty>{apQ?tr("Nothing matches.","Rien ne correspond."):chip==="ok"?tr("Nothing approved in the last 30 days.","Rien d’approuvé ces 30 derniers jours."):tr("No request in this list.","Aucune demande dans cette liste.")}</Empty>}{unreadSources}</div>
  <ListTools>{exportList("approvals",approvalCols.slice(0,4),plain)}<Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!rows.length} onClick={()=>doc(PAGE.approvals[L],<DocTable head={approvalCols.slice(0,4)} rows={plain}/>)}/></ListTools>
  {/* Staff changes and new posts proposed by HR wait for the director too. */}
  {role==="director"&&<PeopleFrame profile="director"><DecisionsCard/></PeopleFrame>}</>;})(inbox&&typeof inbox==="object"?inbox.items:[]);

 /* ---------- Money ---------- */
 const byDept=perRows.filter(r=>r.indicatorKey==="finance.charges_by_department"&&r.status==="OBSERVED"&&r.breakdown!=="");
 const ncKpi=(label:string,icon:LucideIcon,read:unknown):Kpi=>({label,icon,...noFigure(read)});
 const closingCols=[tr("Day","Jour"),tr("Received","Encaissé"),tr("Paid out","Décaissé"),tr("Net","Solde"),""];
 const m=(v:number,c:unknown)=>moneyOf(v,c,L);
 const dayClosings=key&&Array.isArray(closings)?closingsByDay(closings).filter(c=>c.day===key):[];
 const percents=Array.isArray(budgets)?budgets.filter(b=>nOf(b.limitMinor)>0).map(b=>[departmentName(String(b.costCentre??""),L)??"",Math.round(100*nOf(b.committedMinor)/nOf(b.limitMinor))] as [string,number]):[];
 const METHOD:Record<string,[string,string]>={CASH:["Cash","Espèces"],MOBILE_MONEY:["Mobile money","Mobile money"],CARD:["Card","Carte"],BANK_TRANSFER:["Bank transfer","Virement bancaire"],OTHER:["Other","Autre"]};
 const methodCols=[tr("Way of payment","Mode de paiement"),tr("Received","Encaissé"),tr("Paid back","Remboursé")];
 const read3=dayMethods&&typeof dayMethods==="object"?dayMethods:null;
 const methodRows=(read3?.items??[]).map(x=>{const a=METHOD[String(x.method)]??METHOD.OTHER;return [tr(a[0],a[1]),m(nOf(x.receivedMinor),x.currency),m(nOf(x.paidBackMinor),x.currency)];});
 const insurerRows=(read3?.insurers??[]).flatMap(x=>[[tr("Billed to insurers","Facturé aux assureurs"),m(nOf(x.billedMinor),x.currency)],[tr("Paid by insurers","Payé par les assureurs"),m(nOf(x.settledMinor),x.currency)]] as [string,string][]);
 const methodCard=<Card title={tr("By way of payment","Par mode de paiement")} id="mo-method">{dayMethods===null?<Busy/>:!read3?<NotConnected why={tr("The payments of this day could not be read.","Les paiements de ce jour n’ont pas pu être lus.")}/>
  :methodRows.length+insurerRows.length===0?<Empty>{tr("No payment on this day.","Aucun paiement ce jour.")}</Empty>
  :<>{methodRows.length>0&&<Table cols={methodCols} rows={methodRows.map((r,i)=>({key:String(i),cells:[r[0],<span key="r" className="tnum">{r[1]}</span>,<span key="b" className="tnum">{r[2]}</span>]}))}/>}
   {insurerRows.length>0&&<Kv rows={insurerRows.map(([a,b])=>[a,<span key="v" className="tnum">{b}</span>])}/>}
   <p className="fnote">{tr("Payments and deposits confirmed on this day, as billing recorded them.","Paiements et acomptes confirmés ce jour, tels que la facturation les a enregistrés.")}</p></>}</Card>;
 const money=key?<>
  <Crumb items={[{label:PAGE.money[L],go:()=>go("money")}]} current={dmy(key)}/>
  <Head icon={PAGE.money.icon} title={tr("Closing of ","Clôture du ")+dmy(key)} sub={tr("Counted by the cashier, checked by finance.","Compté par la caisse, contrôlé par la finance.")}>{/* Drawn printout "Daily closing" (CLÔTURE JOURNALIÈRE) of this day, from the cashier closings already read below. */}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!dayClosings.length} onClick={()=>doc(tr("Daily closing","Clôture journalière")+" · "+dmy(key),<><DocTable head={[tr("Currency","Devise"),tr("Received","Reçu"),tr("Paid out","Décaissé"),tr("Net","Solde"),tr("Difference at count","Écart au comptage")]} rows={dayClosings.map(c=>[c.currency,m(c.received,c.currency),m(c.paidOut,c.currency),m(c.net,c.currency),m(c.variance,c.currency)])}/>{methodRows.length>0&&<DocTable head={methodCols} rows={methodRows}/>}{insurerRows.length>0&&<DocTable head={[tr("Insurance","Assurance"),tr("Amount","Montant")]} rows={insurerRows}/>}</>)}/></Head>
  <Card title={tr("Figures","Chiffres")} id="mo-fig">{closings===null?<Busy/>:!Array.isArray(closings)?<NotConnected why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>:dayClosings.length===0?<Empty>{tr("No closing on this day.","Aucune clôture ce jour.")}</Empty>
   :<>{dayClosings.map(c=><Kv key={c.currency} rows={[[tr("Cash received","Espèces reçues"),<span key="r" className="tnum">{m(c.received,c.currency)}</span>],[tr("Paid out","Décaissé"),<span key="p" className="tnum">{m(c.paidOut,c.currency)}</span>],[tr("Net","Solde"),<span key="n" className="tnum">{m(c.net,c.currency)}</span>],[tr("Difference at count","Écart de caisse"),<span key="v" className="tnum">{m(c.variance,c.currency)}</span>]]}/>)}
    <p className="fnote">{tr("A till closing counts cash only. Every way of payment is below.","Une clôture de caisse ne compte que les espèces. Tous les modes de paiement sont ci-dessous.")}</p></>}</Card>{methodCard}</>
  :<>
  <Head icon={PAGE.money.icon} title={PAGE.money[L]} sub={tr("Takings, spending, debts and budget. Read only here; the cashier and finance record it.","Recettes, dépenses, créances. Lecture seule.")}><Btn icon={Printer} label={tr("Monthly finance summary","Synthèse financière")} onClick={()=>figureDoc(tr("Finance summary","Synthèse financière"),perRows,"finance")} disabled={!perRows.length}/>{more("money",[periodItem])}</Head>
  {periodBar}{retryBar(period)}
  <Kpis items={[
   /* The four drawn tiles, in drawn order. Revenue and Owed by insurers come from billing (M19) through GET governance/money-summary;
      their dialogs also give the invoiced amount and what patients owe from the statistics service. */
   (f=>({label:choice.preset==="thisMonth"?tr("Revenue this month","Recettes du mois"):tr("Revenue this period","Recettes de la période"),icon:Banknote,...(f?{value:f,tone:"ok" as const,
    go:()=>dialog(tr("Revenue","Recettes"),<Table cols={[tr("Currency","Devise"),tr("Received","Encaissé"),tr("Invoiced","Facturé")]} rows={(periodSum as DRow[]).map(x=>({key:String(x.currency),cells:[String(x.currency),<span key="r" className="tnum">{amt(x.revenueMinor,x.currency)}</span>,<span key="i" className="tnum">{amt(x.invoicedMinor,x.currency)}</span>]}))}/>)}:noFigure(periodSum))}))(summaryFigure(periodSum,"revenueMinor",L)) as Kpi,
   (cashBankFigure(cashBank)?{label:tr("Cash and bank","Caisse et banque"),value:cashBankFigure(cashBank)!,icon:Landmark,go:()=>dialog(tr("Cash and bank","Caisse et banque"),<Table cols={[tr("Account","Compte"),tr("Balance","Solde")]} rows={(cashBank as DRow[]).map((x,i)=>({key:String(x.accountCode??i)+String(x.currency??""),cells:[<><b>{String(x.name??"")}</b><small className="tnum">{String(x.accountCode??"")}</small></>,<span key="b" className="tnum">{amt(x.balanceMinor,x.currency)}</span>]}))}/>)}:ncKpi(tr("Cash and bank","Caisse et banque"),Landmark,cashBank)),
   (f=>({label:tr("Owed by insurers","Dû par les assureurs"),icon:Clock,...(f?{value:f,tone:"warn" as const,
    go:()=>dialog(tr("Owed by insurers","Dû par les assureurs"),<><Table cols={[tr("Currency","Devise"),tr("Owed by insurers","Dû par les assureurs")]} rows={(periodSum as DRow[]).map(x=>({key:String(x.currency),cells:[String(x.currency),<span key="o" className="tnum">{amt(x.owedByInsurersMinor,x.currency)}</span>]}))}/><FigureTable rows={perRows.filter(r=>r.indicatorKey==="finance.outstanding_patient_amount"||r.indicatorKey==="finance.outstanding_payer_amount")} caption={tr("Owed","Dû")} showArea={false}/></>)}:noFigure(periodSum))}))(summaryFigure(periodSum,"owedByInsurersMinor",L)) as Kpi,
   (f=>f?{label:tr("Owed to suppliers","Dû aux fournisseurs"),value:f,icon:Truck,go:()=>dialog(tr("Owed to suppliers","Dû aux fournisseurs"),<Kv rows={[[tr("Owed to suppliers","Dû aux fournisseurs"),<span key="v" className="tnum">{f}</span>],[tr("Source","Source"),tr("Supplier invoices less payments recorded","Factures fournisseurs moins paiements enregistrés")]]}/>)}:ncKpi(tr("Owed to suppliers","Dû aux fournisseurs"),Truck,statements===null||supPaid===null?null:Array.isArray(statements)?supPaid:statements))(owedToSuppliers(statements,supPaid,cur,L))]}/>
  <Card title={tr("Daily closings","Clôtures journalières")} id="mo-close">{closings===null?<Busy/>:!Array.isArray(closings)?<NcTable cols={closingCols} why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>:closings.length===0?<Empty>{tr("No closed till.","Aucune caisse clôturée.")}</Empty>
   :<Table cols={closingCols} rows={closingsByDay(closings).reverse().map(c=>({key:c.day+c.currency,cells:[<span key="d" className="tnum">{dmy(c.day)}{c.variance!==0&&<> <Pill tone="warn">{tr("Difference","Écart")}</Pill></>}</span>,<span key="r" className="tnum">{m(c.received,c.currency)}</span>,<span key="p" className="tnum">{m(c.paidOut,c.currency)}</span>,<span key="n" className="tnum">{m(c.net,c.currency)}</span>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("money",c.day)}/>]}))}/>}</Card>
  <Grid n={2}>{areaState(period,"finance").kind!=="hide"&&<Card title={tr("Revenue by department","Recettes par service")} id="mo-dept">{waitFor(period,"finance",byDept.length===0?<p className="note">{tr("A charge does not carry its department yet, so revenue cannot be split.","Un acte ne porte pas encore son service : les recettes ne peuvent pas être réparties.")}</p>:<Bars items={byDept.map(r=>[departmentName(Object.values(r.dims).join(" · "),L)??"",num(r)??0] as [string,number])} empty="" fmt={v=>m(v,cur)}/>)}</Card>}
   <Card title={tr("Budget used this year","Budget utilisé")} id="mo-bud">{budgets===null?<Busy/>:Array.isArray(budgets)?<Bars items={percents} empty={tr("No budget set.","Aucun budget défini.")} fmt={v=>v+" %"}/>:<NotConnected why={tr("The budgets could not be read.","Les budgets n’ont pas pu être lus.")}/>}</Card></Grid></>;

 /* ---------- Hospital activity ---------- */
 const tiles:{a:StatArea;k:string;label:string;icon:LucideIcon}[]=[
  {a:"outpatient",k:"outpatient.consultations_completed",label:tr("Outpatients","Consultants"),icon:Stethoscope},{a:"triage",k:"triage.emergency_registrations",label:tr("Emergencies","Urgences"),icon:Siren},
  {a:"inpatient",k:"inpatient.admissions",label:tr("Admissions","Admissions"),icon:BedDouble},{a:"surgery",k:"surgery.cases_completed",label:tr("Operations","Interventions"),icon:Activity}];
 const wards=bucketsOf(perRows,"inpatient.bed_occupancy_rate","ward").map(r=>[departmentName((wardList instanceof Map?wardList.get(r.dims.ward):undefined)??r.dims.ward,L)??r.dims.ward,num(r)??0] as [string,number]);
 const waits=([["outpatient.wait_mean_minutes",tr("Consultation","Consultation")],["triage.emergency_wait_mean_minutes",tr("Emergency","Urgences")]] as const).flatMap(([k,l])=>{const v=num(rowOf(perRows,k));return v===null?[]:[[l,Math.round(v)] as [string,number]];});
 const sexRows=bucketsOf(perRows,"outpatient.registrations","sex"),sexAll=sexRows.reduce((n,r)=>n+(num(r)??0),0);
 const sexes=sexAll===0?[]:sexRows.map(r=>[r.dims.sex==="male"?tr("Male","Hommes"):r.dims.sex==="female"?tr("Female","Femmes"):tr("Not recorded","Non renseigné"),Math.round(100*(num(r)??0)/sexAll)] as [string,number]);
 const noPeriod=tr("No figure for this period.","Aucun chiffre pour cette période.");
 const activity=<>
  <Head icon={Activity} title={PAGE.activity[L]} sub={choice.preset==="thisMonth"||!range?tr("This month.","Ce mois."):dmy(range.from)+" – "+dmy(range.to)}><Btn icon={Printer} label={tr("Activity report","Rapport d’activité")} onClick={()=>figureDoc(tr("Activity report","Rapport d’activité"),perRows)} disabled={!perRows.length}/>{more("activity",[periodItem])}</Head>
  {periodBar}{retryBar(period)}
  <Kpis items={shown(tiles.map(x=>{const k=kpi(period,perRows,x.a,x.k,x.label,x.icon);if(!k)return null;const rows=perRows.filter(r=>r.area===x.a);return {...k,go:()=>dialog(x.label,rows.some(r=>r.status!=="NOT_CAPTURED")?<FigureTable rows={rows} caption={x.label} showArea={false}/>:<Empty>{noPeriod}</Empty>)};}))}/>
  <Grid n={3}>
   {areaState(period,"inpatient").kind!=="hide"&&<Card title={tr("Bed occupancy by ward","Occupation des lits")} id="ac-wards">{waitFor(period,"inpatient",<Bars items={wards} empty={noPeriod} fmt={v=>v+" %"}/>)}</Card>}
   {areaState(period,"outpatient").kind!=="hide"&&<Card title={tr("Average wait (minutes)","Attente moyenne (minutes)")} id="ac-wait">{waitFor(period,"outpatient",<><Bars items={waits} empty={noPeriod}/><p className="fnote">{tr("Waits at reception, the laboratory and the pharmacy are not measured yet.","L’attente à l’accueil, au laboratoire et à la pharmacie n’est pas encore mesurée.")}</p></>)}</Card>}
   {areaState(period,"outpatient").kind!=="hide"&&<Card title={tr("Patients by sex","Patients par sexe")} id="ac-sex">{waitFor(period,"outpatient",<Bars items={sexes} empty={noPeriod} fmt={v=>v+" %"}/>)}</Card>}</Grid></>;

 /* ---------- Departments ---------- */
 /* A department's own figures: the statistics rows broken down by this one ward or clinic (the same rows as the Departments table). */
 const isDept=(value:string,d:{code?:unknown;name?:unknown})=>[d.code,d.name].some(x=>!!x&&serviceKey(String(x))===serviceKey(value));
 const deptRows=(name:string)=>perRows.filter(r=>r.status!=="NOT_CAPTURED"&&Object.keys(r.dims).length===1&&(Object.values(r.dims)[0]===name||!!openDep&&isDept(Object.values(r.dims)[0],openDep)));
 /** Patients of a department: consultations completed in its clinic and admissions to its ward. null when the statistics know neither. */
 const patientsOf=(d:DRow):number|null=>{const l=[...bucketsOf(perRows,"outpatient.consultations_completed","clinic"),...bucketsOf(perRows,"inpatient.admissions","ward")].filter(r=>isDept(Object.values(r.dims)[0],d));return l.length?l.reduce((n,r)=>n+(num(r)??0),0):null;};
 const activeIn=(d:DRow):number|null=>{const x=staffFig&&typeof staffFig==="object"?(staffFig.byDepartment as DRow[]).find(y=>y.code===d.code):undefined;return x?nOf(x.active):null;};
 const depLabel=(d:DRow)=>departmentName(String(d.name??d.code??""),L)??"";
 const depHead=(d:DRow)=>d.headName?String(d.headName):heads&&typeof heads==="object"?tr("No head named","Aucun responsable désigné"):"";
 const depAll=Array.isArray(depList)?depList:[];
 const depRows=(rows=>ls.de==="name"?[...rows].sort((a,b)=>depLabel(a).localeCompare(depLabel(b))):rows)(depAll.filter(d=>(depLabel(d)+" "+depHead(d)).toLowerCase().includes((lq.de??"").trim().toLowerCase())));
 const depCols=[tr("Department","Service"),tr("Patients","Patients"),tr("Staff","Personnel"),tr("Revenue","Recettes"),""];
 const figure=(n:number|null)=>n===null?"—":String(n);
 const depPlain=depRows.map(d=>[depLabel(d),depHead(d),figure(patientsOf(d)),figure(activeIn(d))]);
 const incidentTone=(i:Incident)=>i.status==="CLOSED"?"ok" as const:"warn" as const;
 const incidentWord=(i:Incident)=>i.status==="CLOSED"?tr("Closed","Clos"):i.status==="ASSIGNED"?tr("Assigned","Confié"):tr("Open","Ouvert");
 const incidentPill=(i:Incident)=><Pill tone={incidentTone(i)} icon={i.status==="CLOSED"?Check:Clock}>{incidentWord(i)}</Pill>;
 const incidentCols=[tr("Incident","Incident"),tr("Level","Gravité"),tr("State","État"),""];
 const levelWord=(code:string)=>INCIDENT_SEVERITIES.find(s=>s.code===code)?.[L]??whatOf(code,L);
 const incidentRow=(i:Incident)=>({key:i.incidentId,cells:[<><b>{i.description.slice(0,90)}</b><small>{(i.number?incidentNo({number:i.number})+" · ":"")+showTime(i.occurredAt)}</small></>,levelWord(i.severity),<span key="s">{incidentPill(i)}</span>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("quality",i.incidentId)}/>]});
 const depIncidents=openDep&&Array.isArray(incidents)?incidents.filter(i=>{const p=(i.place??"").toLowerCase();return !!p&&[openDep.name,depLabel(openDep)].some(x=>!!x&&p.includes(String(x).toLowerCase()));}):[];
 const depTitle=openDep?depLabel(openDep):key??"";
 const departments=key?<>
  <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={depTitle}/>
  <Head icon={PAGE.departments.icon} title={depTitle} sub={openDep&&heads&&typeof heads==="object"?tr("Head: ","Responsable : ")+(openDep.headName?String(openDep.headName):tr("not named","non désigné"))+(openDep.pendingId?" · "+tr("a change waits for a second person","un changement attend une seconde personne"):"")+" · "+tr("Assistant: ","Adjoint : ")+(openDep.assistantName?String(openDep.assistantName):tr("not named","non désigné"))+(openDep.assistantPendingId?" · "+tr("a change waits for a second person","un changement attend une seconde personne"):""):""}><Btn primary icon={Plus} label={tr("Give an action","Confier une action")} onClick={()=>giveAction("",String(openDep?.headName??""))}/><Btn icon={User} label={tr("Change head","Changer de responsable")} onClick={form_("head")}/>{more("departments",[{key:"assistant",icon:UserPlus,label:openDep?.assistantStaffId?tr("Change assistant","Changer l’adjoint"):tr("Name an assistant","Nommer un adjoint"),onClick:form_("assistant")},periodItem])}</Head>
  {periodBar}{retryBar(period)}
  <Card title={choice.preset==="thisMonth"?tr("This month","Ce mois"):tr("This period","Cette période")} id="de-m">{period.loading||depList===null?<Busy/>:<Kv rows={[[tr("Patients","Patients"),<span key="p" className="tnum">{openDep?figure(patientsOf(openDep)):"—"}</span>],[tr("Staff","Personnel"),<span key="s" className="tnum">{openDep?figure(activeIn(openDep)):"—"}</span>],[tr("Revenue","Recettes"),tr("Not split by department yet","Pas encore réparties par service")],[tr("Open matters","Dossiers ouverts"),<span key="o" className="tnum">{Array.isArray(incidents)?depIncidents.filter(i=>i.status!=="CLOSED").length:"—"}</span>]]}/>}</Card>
  {(rows=>rows.length>0&&<Card title={tr("Figures","Chiffres")} id="de-f"><FigureTable rows={rows} caption={depTitle} showArea/></Card>)(deptRows(key))}
  <Card title={tr("Incidents","Incidents")} id="de-i">{incidents===null?<Busy/>:!Array.isArray(incidents)?<NcTable cols={incidentCols} why={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")}/>:depIncidents.length?<Table cols={incidentCols} rows={depIncidents.map(incidentRow)}/>:<Empty>{tr("No incident names this department as its place.","Aucun incident ne cite ce service comme lieu.")}</Empty>}</Card>
  <Card title={tr("History","Historique")} id="de-h">{openDep?.id&&leadHistory===null?<Busy/>:openDep?.id&&!Array.isArray(leadHistory)?<NotConnected why={tr("The history of heads could not be read.","L’historique des responsables n’a pas pu être lu.")}/>:<Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={(Array.isArray(leadHistory)?leadHistory:[]).map(x=>({key:String(x.id),what:(x.post==="HEAD"?tr("Head of department","Responsable"):tr("Assistant","Adjoint"))+": "+either(x,"staffName","staff_name"),meta:showTime(either(x,"decidedAt","decided_at")||either(x,"proposedAt","proposed_at"))+" · "+(x.status==="PENDING"||x.status==="PROPOSED"?tr("waiting for a second person","attend une seconde personne"):/REJECT|REFUS/.test(String(x.status))?tr("refused","refusé"):tr("in force","en vigueur")),note:x.reason?String(x.reason):undefined}))}/>}</Card></>
  :part==="heads"?<>
  <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={tr("Heads and assistants","Responsables et adjoints")}/>
  <Head icon={UserCog} title={tr("Heads and assistants","Responsables et adjoints")} sub={tr("Who leads each department.","Qui dirige chaque service.")}/>
  <PeopleFrame profile="director"><DepartmentPostsCard onChanged={reread}/></PeopleFrame></>
  :part==="figures"?<>
  <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={tr("Wards and clinics","Unités et consultations")}/>
  <Head icon={ChartColumn} title={tr("Wards and clinics","Unités et consultations")} sub={tr("The activity of each ward and each clinic.","L’activité de chaque unité et de chaque consultation.")}>{more("departments",[periodItem])}</Head>
  {periodBar}
  <Card title={tr("Activity","Activité")} id="dr-deps"><DepartmentActivity rows={perRows} states={period.states} onRetry={period.retry} onOpen={n=>go("departments",n)}/></Card></>
  :<>
  <Head icon={PAGE.departments.icon} title={PAGE.departments[L]} sub={tr("Head, activity and open matters.","Responsable, activité et dossiers ouverts.")}>{more("departments",[{key:"heads",icon:UserCog,label:tr("Heads and assistants","Responsables et adjoints"),onClick:()=>go("departments",null,"heads")},{key:"figures",icon:ChartColumn,label:tr("Wards and clinics","Unités et consultations"),onClick:()=>go("departments",null,"figures")},periodItem])}</Head>
  {periodBar}{retryBar(period)}
  <div className="cx-card">{listBar("de",depRows.length,depAll.length)}
   {depList===null?<Busy/>:depList==="unread"?<NcTable cols={depCols} why={tr("The departments could not be read.","Les services n’ont pas pu être lus.")}/>:depRows.length===0?<Empty>{tr("No department matches.","Aucun service ne correspond.")}</Empty>
    :<Table cols={depCols} rows={depRows.map(d=>{const I=departmentIcon({code:String(d.code??""),name:String(d.name??"")});return {key:String(d.id??d.code),cells:[<><b><I aria-hidden="true" className={dirCss.mark}/>{depLabel(d)}</b><small>{depHead(d)}</small></>,<span key="p" className="tnum">{period.loading?"…":figure(patientsOf(d))}</span>,<span key="s" className="tnum">{staffFig===null?"…":figure(activeIn(d))}</span>,"—",<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("departments",String(d.name??d.code))}/>]};})}/>}
   <p className="fnote">{tr("Revenue is not split: a charge does not carry its department yet.","Recettes non réparties : un acte ne porte pas encore son service.")}</p></div>
  <ListTools>{exportList("departments",[tr("Department","Service"),tr("Head","Responsable"),tr("Patients","Patients"),tr("Staff","Personnel")],depPlain)}<Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!depRows.length} onClick={()=>doc(PAGE.departments[L],<DocTable head={[tr("Department","Service"),tr("Head","Responsable"),tr("Patients","Patients"),tr("Staff","Personnel")]} rows={depPlain}/>)}/></ListTools></>;

 /* ---------- Staff ---------- */
 const byDepartment=staffFig&&typeof staffFig==="object"?staffFig.byDepartment as DRow[]:[];
 /** A job without the staff files still sees the number employed: the HR figures count the active people of each department. */
 const employed=typeof staffCount==="number"?staffCount:staffCount!==null&&byDepartment.length?byDepartment.reduce((n,x)=>n+nOf(x.active),0):staffCount;
 const staffTile=(label:string,icon:LucideIcon,read:unknown,tone?:Kpi["tone"]):Kpi=>typeof read==="number"?{label,value:String(read),icon,tone}:read==="unplanned"?{label,value:"—",icon,tone:"off",hint:tr("No posts planned yet","Aucun poste planifié pour l’instant")}:{label,icon,...noFigure(read)};
 const staffCard=(items:[string,number][],empty:string,note?:string)=>staffFig===null?<Busy/>:typeof staffFig!=="object"?<NotConnected why={tr("HR staff figures could not be read.","Les chiffres du personnel n’ont pas pu être lus.")}/>:<><Bars items={items} empty={empty}/>{note&&<p className="fnote">{note}</p>}</>;
 const absence=(staffFig&&typeof staffFig==="object"?staffFig.absenceThisMonth??{}:{}) as DRow;
 const staff=<>
  <Head icon={Users} title={PAGE.staff[L]} sub={tr("The numbers, and the workers of each department. HR keeps the files.","Les effectifs, et le personnel de chaque service. Les RH tiennent les dossiers.")}><Btn icon={Printer} label={tr("Staff summary","Synthèse du personnel")} disabled={!staffReady} onClick={staffSummary}/>{more("staff")}</Head>
  <Kpis items={[staffTile(tr("Employed","Employés"),Users,employed),staffTile(tr("On duty now","En service"),Clock,onDuty,"ok"),staffTile(tr("On leave today","En congé"),TreePalm,onLeave),staffTile(tr("Posts vacant","Postes vacants"),UserPlus,vacant,typeof vacant==="number"&&vacant>0?"warn":undefined)]}/>
  <Grid n={3}>
   <Card title={tr("By department","Par service")} id="st-dep">{staffCard(byDepartment.map(x=>[departmentName(String(x.name??x.code),L)??"",nOf(x.active)] as [string,number]).filter(x=>x[1]>0).sort((a,b)=>b[1]-a[1]).slice(0,8),tr("Nobody is placed in a department yet.","Personne n’est encore placé dans un service."),byDepartment.filter(x=>nOf(x.active)>0).length>8?tr("The eight largest; all are in the tabs below.","Les huit plus grands ; tous sont dans les onglets ci-dessous."):undefined)}</Card>
   <Card title={tr("Expiring in 90 days","Expire sous 90 jours")} id="st-exp">{staffCard((staffFig&&typeof staffFig==="object"?staffFig.expiring as DRow[]??[]:[]).map(x=>[whatOf(String(x.kind),L),nOf(x.count)] as [string,number]),tr("Nothing expires.","Rien n’expire."))}</Card>
   <Card title={tr("Absence this month","Absences")} id="st-abs">{staffCard([[tr("Staff on leave","Personnes en congé"),nOf(absence.staff)],[tr("Days of leave","Jours de congé"),nOf(absence.days)]],"",tr("Approved leave.","Congés approuvés."))}{att&&<><Kv rows={attRows(att)}/><p className="fnote">{att.recorded===true?tr("Arrivals are compared with the published roster. A shift without a clock record is not an absence until Human Resources decides so.","Les arrivées sont comparées au planning publié. Un poste sans pointage n’est une absence que si les Ressources humaines le décident."):tr("Nobody clocked in this month, so lateness cannot be counted.","Personne n’a pointé ce mois-ci : les retards ne peuvent pas être comptés.")}</p></>}</Card></Grid>
  <DepartmentStaff lang={L} chosen={params.get("department")} onChoose={chooseDept}/></>;

 /* ---------- Supplies ---------- */
 const suRows=sv("su",Array.isArray(orders)?orders:[],x=>String(x.purchaseRef??x.supplierTitle??""));
 const suOne=key&&Array.isArray(orders)?orders.find(x=>String(x.itemId)===key)??null:null;
 const ORDER_WORDS:Record<string,[string,string,"ok"|"warn"|"crit"]>={ORDERED:["Ordered","Commandé","warn"],APPROVED:["Approved","Approuvé","ok"],RECEIVED:["Received","Reçu","ok"],PARTIALLY_RECEIVED:["Partly received","Reçu en partie","warn"],INVOICED:["Invoiced","Facturé","ok"],MATCHED:["Invoice checked","Facture vérifiée","ok"],PAID:["Paid","Payé","ok"],CLOSED:["Closed","Clos","ok"],CANCELLED:["Cancelled","Annulé","crit"],REJECTED:["Refused","Refusé","crit"],
  ORDER_APPROVAL:["Approved","Approuvé","ok"],ORDER_REJECTION:["Refused","Refusé","crit"],ORDER_CANCEL:["Cancelled","Annulé","crit"]};
 /** The state of a purchase in words: a refusal or a cancellation outweighs the step it stood at. */
 const orderCode=(x:DRow)=>x.decision==="ORDER_REJECTION"||x.decision==="ORDER_CANCEL"?String(x.decision):String(x.orderState??x.state??"");
 const orderWord=(x:DRow)=>{const w=ORDER_WORDS[orderCode(x)];return w?tr(w[0],w[1]):whatOf(orderCode(x),L);};
 const orderPill=(x:DRow)=><Pill tone={ORDER_WORDS[orderCode(x)]?.[2]??"warn"}>{orderWord(x)}</Pill>;
 const suItem=deciding();
 const lowCols=[tr("Item","Article"),tr("Left","Reste"),tr("Level","Seuil"),""];
 const suName=suOne?String(suOne.purchaseRef??suOne.title??tr("Purchase","Achat")):tr("Purchase","Achat");
 const supplies=key?<>
  <Crumb items={[{label:PAGE.supplies[L],go:()=>go("supplies")}]} current={suName}/>
  <Head icon={PAGE.supplies.icon} title={suName} sub={suOne?String(suOne.supplierTitle??suOne.title??""):""}>{suOne&&orderPill(suOne)}{suItem&&mayDecide&&<><Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("approve")}/><Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("refuse")}/><Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/></>}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!suOne} onClick={()=>suOne&&doc(tr("Purchase","Achat"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Request","Demande"),String(suOne.purchaseRef??"")],[tr("Supplier","Fournisseur"),String(suOne.supplierTitle??"—")],[tr("Amount","Montant"),amt(suOne.orderAmountMinor??suOne.amountMinor,suOne.currency)],[tr("Asked by","Par"),personName(suOne.askedBy)],[tr("State","État"),orderWord(suOne)]]}/>)}/></Head>
  <div className="home2"><div><Card title={tr("Request","Demande")} id="su-req">{orders===null?<Busy/>:suOne?<Kv rows={[[tr("Request","Demande"),String(suOne.title??suOne.purchaseRef??"")],[tr("Supplier","Fournisseur"),String(suOne.supplierTitle??"—")],[tr("Amount","Montant"),<span key="a" className="tnum">{amt(suOne.orderAmountMinor??suOne.amountMinor,suOne.currency)}</span>],[tr("Asked by","Par"),personName(suOne.askedBy)],[tr("State","État"),<span key="s">{orderPill(suOne)}</span>]]}/>:<Empty>{tr("This purchase is not in the list read.","Cet achat n’est pas dans la liste lue.")}</Empty>}</Card></div>
  <div><Card title={tr("History","Historique")} id="su-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={suOne?[...(suOne.createdAt?[{key:"c",what:tr("Asked","Demandé"),meta:personName(suOne.askedBy)+" · "+showTime(String(suOne.createdAt))}]:[]),...(suOne.orderedAt?[{key:"o",what:tr("Ordered","Commandé"),meta:showTime(String(suOne.orderedAt))}]:[]),...(suOne.decision?[{key:"d",what:orderWord({state:suOne.decision}),meta:String(suOne.purchaseRef??"")}]:[])]:[]}/></Card>
  <AttachmentsCard reg="director-supplies" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div></div></>
 :<>
  <Head icon={PAGE.supplies.icon} title={PAGE.supplies[L]} sub={tr("What is short and what was ordered.","Ce qui manque et ce qui est commandé.")}>{more("supplies")}</Head>
  <Card title={tr("Below the agreed level","Sous le seuil")} id="su-low">{belowPar===null?<Busy/>:Array.isArray(belowPar)?(belowPar.length===0?<Empty>{tr("Nothing below the agreed level.","Rien sous le seuil.")}</Empty>
   :<Table cols={lowCols} rows={belowPar.map(r=>({key:String(r.parId),cells:[<><b>{String(r.title??r.sku??"")}</b><small>{departmentName(String(r.unitCode??""),L)}</small></>,<span key="l" className="tnum">{String(r.cupboardQuantity??"—")}</span>,<span key="p" className="tnum">{String(r.parQuantity??"—")}</span>,<Btn key="a" icon={Send} label={tr("Ask stores","Demander au magasin")} onClick={()=>giveAction(tr("Restock: ","Réapprovisionner : ")+String(r.title??r.sku??"")+(r.unitCode?" · "+(departmentName(String(r.unitCode),L)??""):""))}/>]}))}/>)
   :<NcTable cols={lowCols} why={tr("The items below the agreed level could not be read.","Les articles sous le seuil n’ont pas pu être lus.")}/>}</Card>
  <Card title={tr("Purchases","Achats")} id="su-buy">{Array.isArray(orders)&&orders.length>0&&listBar("su",suRows.length,orders.length)}{orders===null?<Busy/>:!Array.isArray(orders)?<NcTable cols={approvalCols} why={tr("The purchases could not be read.","Les achats n’ont pas pu être lus.")}/>:orders.length===0?<Empty>{tr("No purchase order.","Aucun bon de commande.")}</Empty>:suRows.length===0?<Empty>{tr("Nothing matches.","Rien ne correspond.")}</Empty>
   :<Table cols={approvalCols} rows={suRows.slice(0,50).map((r,i)=>({key:String(r.itemId??i),cells:[<><b>{String(r.title??r.purchaseRef??"")}</b><small>{[r.purchaseRef,r.supplierTitle].filter(Boolean).map(String).join(" · ")}</small></>,<span key="a" className="tnum">{amt(r.orderAmountMinor??r.amountMinor,r.currency)}</span>,personName(r.askedBy),<span key="s">{orderPill(r)}</span>,r.itemId?<Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("supplies",String(r.itemId))}/>:""]}))}/>}
   {suRows.length>50&&<p className="fnote">{tr("The first 50 are shown. Search to find another.","Les 50 premiers sont affichés. Cherchez pour en trouver un autre.")}</p>}</Card></>;

 /* ---------- Quality and safety ---------- */
 const incRows=Array.isArray(incidents)?incidents:[];
 const one=key&&Array.isArray(incidents)?incidents.find(i=>i.incidentId===key):null;
 const oneNo=one?.number?incidentNo({number:one.number}):tr("Incident","Incident");
 const categoryWord=(code:string)=>INCIDENT_CATEGORIES.find(c=>c.code===code)?.[L]??whatOf(code,L);
 const CPL:Record<string,[string,string,"ok"|"warn"]>={OPEN:["Open","Ouverte","warn"],ASSIGNED:["Assigned","Confiée","warn"],ANSWERED:["Answered","Répondue","ok"],CLOSED:["Closed","Close","ok"]};
 const cplPill=(c:GovRow)=>{const w=CPL[String(c.state)];return <Pill tone={w?.[2]??"warn"} icon={w?.[2]==="ok"?Check:Clock}>{w?tr(w[0],w[1]):whatOf(String(c.state),L)}</Pill>;};
 const CPL_FROM:Record<string,[string,string]>={PATIENT:["Patient","Patient"],FAMILY:["Family","Famille"],VISITOR:["Visitor","Visiteur"],STAFF:["Staff","Personnel"],OTHER:["Other","Autre"]};
 const cplFrom=(c:GovRow)=>{const w=CPL_FROM[String(c.source)];return w?tr(w[0],w[1]):"";};
 const cplCols=[tr("Complaint","Réclamation"),tr("State","État"),""];
 const cpl=part==="complaint"&&key&&Array.isArray(complaints)?complaints.find(c=>c.complaintId===key):undefined;
 const accessCols=[tr("Who","Qui"),tr("When","Quand"),tr("Record","Dossier"),tr("Review","Revue"),""];
 const auditCols=[tr("When","Quand"),tr("Who","Qui"),tr("What","Action")];
 const qualityV=key&&part==="complaint"?<>
  <Crumb items={[{label:PAGE.quality[L],go:()=>go("quality")}]} current={cpl?String(cpl.code??""):tr("Complaint","Réclamation")}/>
  <Head icon={MessageSquareWarning} title={tr("Complaint ","Réclamation ")+String(cpl?.code??"")} sub={cpl?[cplFrom(cpl),showTime(String(cpl.createdAt??""))].filter(Boolean).join(" · "):""}>{cpl&&<>{cplPill(cpl)}
   {/* As the service asks: somebody is named first, then the answer is recorded. */}
   {cpl.state==="OPEN"&&<Btn icon={UserCog} label={tr("Assign","Confier")} onClick={()=>assignComplaint(cpl)}/>}
   {(cpl.state==="OPEN"||cpl.state==="ASSIGNED")&&<Btn primary icon={Send} label={tr("Record the answer","Noter la réponse")} onClick={()=>answerComplaint(cpl)} why={cpl.state==="OPEN"?tr("Assign it first.","Confiez-la d’abord."):undefined}/>}</>}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!cpl} onClick={()=>cpl&&complaintSheet(cpl)}/></Head>
  <Card title={tr("Complaint","Réclamation")} id="qu-cd">{cpl?<><p><b>{String(cpl.subject??"")}</b></p><p>{String(cpl.detail??"")}</p>{cpl.assignedTo!=null&&<Kv rows={[[tr("Answered by","Qui répond"),personName(cpl.assignedTo)]]}/>}</>:complaints===null?<Busy/>:<Empty>{tr("This complaint is not in the list read.","Cette réclamation n’est pas dans la liste lue.")}</Empty>}</Card>
  <Card title={tr("Answer","Réponse")} id="qu-ca">{cpl?.response?<><p>{String(cpl.response)}</p>{cpl.answeredAt!=null&&<p className="fnote">{showTime(String(cpl.answeredAt))}</p>}</>:<Empty>{tr("Not answered.","Sans réponse.")}</Empty>}</Card></>
  :key?<>
  <Crumb items={[{label:PAGE.quality[L],go:()=>go("quality")}]} current={oneNo}/>
  <Head icon={ShieldAlert} title={one?one.description.slice(0,80):oneNo} sub={one?levelWord(one.severity)+" · "+showTime(one.occurredAt):""}>
   {one&&incidentPill(one)}
   {one&&one.status!=="CLOSED"&&<><Btn icon={UserCog} label={tr("Assign","Confier")} onClick={form_("assign")}/><Btn primary icon={Check} label={tr("Close incident","Clore")} why={one.assigneeId?undefined:tr("Assign it first.","Confiez-le d’abord.")} onClick={form_("closeInc")}/></>}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!one} onClick={()=>one&&doc(tr("Incident report","Fiche d’incident"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Number","Numéro"),oneNo],[tr("Incident","Incident"),one.description],[tr("Category","Catégorie"),categoryWord(one.category)],[tr("Severity","Gravité"),levelWord(one.severity)],[tr("Place","Lieu"),one.place??"—"],[tr("Followed up by","Suivi par"),personName(one.assigneeId)],[tr("State","État"),incidentWord(one)],...(one.closingNote?[[tr("How it ended","Conclusion"),one.closingNote]]:[])]}/>)}/></Head>
  <Card title={tr("Details","Détails")} id="qu-d">{one?<Kv rows={[[tr("Category","Catégorie"),categoryWord(one.category)],[tr("Severity","Gravité"),levelWord(one.severity)],[tr("Place","Lieu"),one.place??"—"],[tr("Followed up by","Suivi par"),personName(one.assigneeId)],[tr("What happened","Faits"),one.description],[tr("Done at once","Fait aussitôt"),one.immediateAction??"—"]]}/>:incidents===null?<Busy/>:<Empty>{tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.")}</Empty>}</Card>
  <Card title={tr("History","Historique")} id="qu-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={one?[{key:"r",what:tr("Reported","Signalé"),meta:showTime(one.reportedAt)},...(one.assigneeId?[{key:"a",what:tr("Assigned","Confié"),meta:personName(one.assigneeId)}]:[]),...(one.status==="CLOSED"?[{key:"c",what:tr("Closed","Clos"),meta:one.closedAt?[one.closedById?personName(one.closedById):"",showTime(one.closedAt)].filter(Boolean).join(" · "):oneNo,note:one.closingNote??undefined}]:[])]:[]}/></Card>
  <AttachmentsCard reg="director-incidents" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></>
  :<>
  <Head icon={PAGE.quality.icon} title={PAGE.quality[L]} sub={tr("Incidents, complaints and every emergency access to a record.","Incidents, réclamations et accès d’urgence.")}><Btn primary icon={Plus} label={tr("Report an incident","Signaler un incident")} onClick={form_("incident")}/>{more("quality")}</Head>
  <Card title={tr("Incidents","Incidents")} id="qu-inc">{incidents===null?<Busy/>:incidents==="denied"?<StateMessage kind="denied" message={tr("You do not have access to the incident list.","Vous n’avez pas accès à la liste des incidents.")} lang={L}/>:incidents==="unavailable"?<StateMessage kind="unavailable" message={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")} lang={L}/>
   :incRows.length===0?<Empty>{tr("No incident reported.","Aucun incident signalé.")}</Empty>
   :<Table cols={incidentCols} rows={incRows.map(incidentRow)}/>}</Card>
  <Card title={tr("Complaints","Réclamations")} id="qu-cpl" extra={<RegisterComplaint lang={L==="fr"?"fr":"en"} onSaved={reread}/>}>{Array.isArray(complaints)?(complaints.length===0?<Empty>{tr("No complaint registered.","Aucune réclamation enregistrée.")}</Empty>:<Table cols={cplCols} rows={complaints.map(c=>({key:String(c.complaintId),cells:[<><b>{String(c.subject??"")}</b><small>{[String(c.code??""),cplFrom(c)].filter(Boolean).join(" · ")}</small></>,<span key="s">{cplPill(c)}</span>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("quality",String(c.complaintId),"complaint")}/>]}))}/>):complaints===null?<Busy/>:<NcTable cols={cplCols} why={tr("The complaints could not be read.","Les réclamations n’ont pas pu être lues.")}/>}</Card>
  <Card title={tr("Emergency access to records","Accès d’urgence aux dossiers")} id="qu-acc">{emergency===null?<Busy/>:emergency==="denied"||emergency==="unavailable"?<NcTable cols={accessCols} why={tr("The emergency accesses could not be read.","Les accès d’urgence n’ont pas pu être lus.")}/>:emergency.items.length===0?<Empty>{tr("No emergency access recorded.","Aucun accès d’urgence enregistré.")}</Empty>:<Table cols={accessCols} rows={emergency.items.map((x,i)=>{const open=x.reviewStatus!=="ACCEPTED"&&x.reviewStatus!=="ESCALATED";return {key:String(x.grantId??i),urgent:x.overdue===true,cells:[personName(x.actorRef),<span key="t">{showTime(String(x.grantedAt??""))}</span>,x.resourceRef==null?"—":tr("Patient record","Dossier de patient"),<Pill key="s" tone={x.reviewStatus==="ESCALATED"||x.overdue===true?"crit":open?"warn":"ok"} icon={open?Clock:Check}>{x.reviewStatus==="ACCEPTED"?tr("Accepted","Acceptée"):x.reviewStatus==="ESCALATED"?tr("Escalated","Escaladée"):x.overdue===true?tr("Overdue","En retard"):tr("To review","À revoir")}</Pill>,open?<Btn key="r" icon={Eye} label={tr("Review","Revoir")} href={screenPath("M33-S07")}/>:""]};})}/>}</Card>
  {allowedModule("M34.activity")&&<Card title={tr("Activity log","Journal d’activité")} id="qu-act"><p>{tr("Who did what in every department: sign-ins, records opened, orders, medicines, money and access.","Qui a fait quoi dans chaque service : connexions, dossiers ouverts, demandes, médicaments, argent et accès.")}</p><Row><Btn icon={ArrowRight} label={tr("Open the activity log","Ouvrir le journal d’activité")} href="/workforce/activity-log"/></Row></Card>}
  <Card title={tr("Audit log, latest","Journal d’audit")} id="qu-aud">{audit===null?<Busy/>:Array.isArray(audit)?(audit.length===0?<Empty>{tr("Nothing recorded.","Rien d’enregistré.")}</Empty>
   :<Table cols={auditCols} rows={audit.map(e=>({key:e.id,cells:[showTime(String(e.occurred_at??"")),/SWEEP/i.test(String(e.action??""))?tr("Automatic, by the system","Automatique, par le système"):personName(e.source_actor),<span key="a">{whatOf(String(e.action??""),L)}{e.outcome!=="SUCCESS"&&<> <Pill tone="warn">{e.outcome==="DENIED"?tr("Refused","Refusé"):tr("Failed","Échoué")}</Pill></>}</span>]}))}/>)
   :<NcTable cols={auditCols} why={audit==="denied"?tr("Your job cannot read the audit log.","Votre poste ne permet pas de lire le journal d’audit."):tr("The audit log could not be read.","Le journal d’audit n’a pas pu être lu.")}/>}</Card></>;

 /* ---------- Follow-up, announcements, delegation, account ---------- */
 const followWhy=tr("The actions could not be read.","Les actions n’ont pas pu être lues.");
 const fuAll=Array.isArray(actions)?actions:[],isLate=(x:DRow)=>x.state==="OPEN"&&x.late===true;
 const fuRows=sv("fu",fuAll.filter(x=>chip==="open"?x.state==="OPEN":chip==="late"?isLate(x):true),x=>String(x.title??""));
 const fuCols=[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),""];
 const fuWord=(x:DRow)=>x.state==="DONE"?tr("Done","Fait"):isLate(x)?tr("Late","En retard"):tr("Open","Ouvert");
 const fuPlain=fuRows.map(x=>[String(x.title??""),personName(x.ownerId),dmy(x.dueOn),fuWord(x)]);
 const followup=<>
  <Head icon={ListChecks} title={PAGE.followup[L]} sub={tr("What you asked people to do.","Ce que vous avez demandé.")}><Btn primary icon={Plus} label={tr("New action","Nouvelle action")} onClick={form_("action")}/></Head>
  <div className="cx-card"><Chips label={PAGE.followup[L]} value={chip} onChange={setChip} items={[{id:"all",label:tr("All","Tous"),n:fuAll.length},{id:"open",label:tr("Open","Ouvert"),n:fuAll.filter(x=>x.state==="OPEN").length},{id:"late",label:tr("Late","En retard"),n:fuAll.filter(isLate).length}]}/>
   {listBar("fu",fuRows.length,fuAll.length)}
   {actions===null?<Busy/>:!Array.isArray(actions)?<NcTable cols={fuCols} why={followWhy}/>:fuRows.length===0?<Empty>{fuAll.length?tr("Nothing matches.","Rien ne correspond."):tr("No action given.","Aucune action confiée.")}</Empty>
    :<Table cols={fuCols} rows={fuRows.map(x=>({key:String(x.actionId),cells:[<><b>{String(x.title??"")}</b>{x.doneNote!=null&&<small>{String(x.doneNote)}</small>}</>,personName(x.ownerId),<span key="d" className="tnum">{dmy(x.dueOn)}{isLate(x)&&<> <Pill tone="urg" icon={Clock}>{tr("Late","En retard")}</Pill></>}</span>,
     x.state==="OPEN"?<Btn key="m" icon={Check} label={tr("Mark done","Marquer fait")} onClick={()=>markDone(x)}/>:<Pill key="s" tone="ok" icon={Check}>{tr("Done","Fait")}</Pill>]}))}/>}</div>
  <ListTools>{exportList("actions",[...fuCols.slice(0,3),tr("State","État")],fuPlain)}<Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!fuRows.length} onClick={()=>doc(PAGE.followup[L],<DocTable head={[...fuCols.slice(0,3),tr("State","État")]} rows={fuPlain}/>)}/></ListTools></>;
 const AUD:Record<string,[string,string]>={ALL_STAFF:["All staff","Tout le personnel"],OPD:["Outpatients","Consultations externes"],ED:["Emergency","Urgences"],WRD:["Wards","Hospitalisation"],THR:["Theatre","Bloc opératoire"],MAT:["Maternity","Maternité"],LAB:["Laboratory","Laboratoire"],IMG:["Imaging","Imagerie"],PHA:["Pharmacy","Pharmacie"]};
 const audienceLabel=(c:unknown)=>{const a=AUD[String(c??"")];return a?tr(a[0],a[1]):departmentName(String(c??"—"),L)??"—";};
 const annCols=[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),""];
 /** Drawn printout "Staff notice" (NOTE DE SERVICE) of one announcement. */
 const notice=(x:DRow)=>doc(tr("Staff notice","Note de service"),<><DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("To","À"),audienceLabel(x.audience)],[tr("Sent","Envoyée"),showTime(String(x.sentAt??""))],[tr("By","Par"),personName(x.sentBy)],[tr("Title","Titre"),String(x.title??"")]]}/><p>{String(x.body??"")}</p></>);
 const announce=<>
  <Head icon={Megaphone} title={PAGE.announce[L]} sub={tr("Messages to staff.","Messages au personnel.")}><Btn primary icon={Plus} label={tr("New announcement","Nouvelle annonce")} onClick={form_("message")}/></Head>
  <div className="cx-card">{anns===null?<Busy/>:Array.isArray(anns)?(anns.length===0?<Empty>{tr("No announcement sent.","Aucune annonce envoyée.")}</Empty>
   :<Table cols={annCols} rows={anns.map(x=>({key:String(x.announcementId),cells:[<><b>{String(x.title??"")}</b><small>{String(x.body??"").slice(0,90)}</small></>,audienceLabel(x.audience),showTime(String(x.sentAt??"")),<span key="o" className={dirCss.acts}><Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>dialog(String(x.title??""),<Kv rows={[[tr("To","À"),audienceLabel(x.audience)],[tr("Sent","Envoyée"),showTime(String(x.sentAt??""))],[tr("By","Par"),personName(x.sentBy)],[tr("Message","Message"),String(x.body??"")]]}/>)}/><Btn icon={Printer} label={tr("Print notice","Imprimer")} onClick={()=>notice(x)}/></span>]}))}/>)
   :<NcTable cols={annCols} why={tr("The announcements could not be read.","Les annonces n’ont pas pu être lues.")}/>}</div></>;
 const delCols=[tr("Person","Personne"),tr("From","Du"),tr("To","Au"),tr("State","État"),""];
 const delWord=(x:DRow)=>x.state==="ACTIVE"?tr("Active","Active"):x.state==="EXPIRED"?tr("Expired","Expirée"):tr("Ended","Terminée");
 const delegation=<>
  {/* As drawn: nobody else is named while an acting director is in place; "End now" comes first. */}
  <Head icon={PAGE.delegation.icon} title={PAGE.delegation[L]} sub={tr("Who decides while you are away. Recorded, dated and limited.","Qui décide en votre absence.")}>{role==="director"&&Array.isArray(dels)&&!dels.some(x=>x.state==="ACTIVE")&&<Btn primary icon={Plus} label={tr("Name an acting director","Désigner un intérimaire")} onClick={form_("delegate")}/>}</Head>
  <div className="cx-card">{dels===null?<Busy/>:Array.isArray(dels)?(dels.length===0?<Empty>{tr("No delegation.","Aucune délégation.")}</Empty>
   :<Table cols={delCols} rows={dels.map(x=>({key:String(x.delegationId),cells:[<b key="p">{personName(x.delegateId)}</b>,<span key="f" className="tnum">{dmy(x.startsOn)}</span>,<span key="t" className="tnum">{dmy(x.endsOn)}</span>,<Pill key="s" tone={x.state==="ACTIVE"?"ok":"off"} icon={x.state==="ACTIVE"?Check:Clock}>{delWord(x)}</Pill>,
    <span key="a" className={dirCss.acts}>{x.state==="ACTIVE"&&role==="director"&&<Btn icon={X} label={tr("End now","Terminer")} onClick={()=>{void govPost("delegations/"+String(x.delegationId)+"/end",{expectedVersion:x.version}).then(e=>e?dialog(tr("End","Terminer"),<p className="note">{refusal(e)}</p>):reread());}}/>}
    {/* Drawn row printout "Letter": the acting decision (DÉCISION D’INTÉRIM) naming the person and the dates, as the service recorded them. */}
    <Btn icon={Printer} label={tr("Letter","Lettre")} onClick={()=>doc(tr("Acting decision","Décision d’intérim"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Acting director","Directeur par intérim"),personName(x.delegateId)],[tr("From","Du"),dmy(x.startsOn)],[tr("To","Au"),dmy(x.endsOn)],[tr("State","État"),delWord(x)]]}/>)}/></span>]}))}/>)
   :<NcTable cols={delCols} why={tr("The acting directors could not be read.","Les intérimaires n’ont pas pu être lus.")}/>}</div></>;
 const accountWhy=tr("The director’s own account could not be read.","Le compte propre du directeur n’a pas pu être lu.");
 const acAll=Array.isArray(entries)?entries:[];
 const acRows=sv("ac",acAll.filter(x=>chip==="wait"?x.state==="WAITING":true),x=>String(x.note??""));
 const entry=key&&Array.isArray(entries)?entries.find(x=>x.entryId===key)??null:null;
 const kindOf=(k:unknown)=>{const a=KIND_LABEL[String(k??"")];return a?tr(a[0],a[1]):whatOf(String(k??""),L);};
 const entryWord=(x:DRow)=>x.state==="REFUSED"?tr("Refused","Refusée"):x.replaced===true?tr("Corrected","Corrigée"):x.state==="WAITING"?tr("Waiting for a second person","En attente d’une seconde personne"):tr("Confirmed","Confirmée");
 const entryState=(x:DRow)=><Pill tone={x.state==="REFUSED"?"crit":x.replaced===true?"off":x.state==="WAITING"?"warn":"ok"} icon={x.state==="WAITING"?Clock:x.state==="REFUSED"?X:Check}>{entryWord(x)}</Pill>;
 /** On the line itself, and never for an entry one recorded oneself: the service refuses it as well. */
 const confirmBtn=(x:DRow)=>{
  if(x.state!=="WAITING"||x.replaced===true)return null;
  const why=state.staffId&&String(x.recordedBy)===state.staffId?tr("A second, different person confirms.","Une seconde personne, différente, confirme."):undefined;
  return <><Btn icon={Check} label={tr("Confirm","Confirmer")} onClick={()=>confirmEntry(x)} why={why}/><Btn icon={X} label={tr("Refuse","Refuser")} onClick={()=>refuseEntry(x)} why={why}/></>;
 };
 const acCols=[tr("Date","Date"),tr("Kind","Type"),inCurrency(tr("Amount ({currency})","Montant ({currency})")),tr("State","État"),""];
 const acPlain=acRows.map(x=>[dmy(x.entryOn),kindOf(x.kind)+(x.note?" · "+String(x.note):""),amt(x.amountMinor,x.currency),entryWord(x)]);
 const acName=entry?kindOf(entry.kind)+" · "+dmy(entry.entryOn):tr("Entry","Écriture");
 const account=key?<>
  <Crumb items={[{label:PAGE.account[L],go:()=>go("account")}]} current={acName}/>
  <Head icon={PAGE.account.icon} title={acName} sub={entry?String(entry.note??""):""}>{entry&&confirmBtn(entry)}<Btn icon={Pencil} label={tr("Correct details","Corriger")} disabled={!entry} onClick={form_("correct")}/><Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!entry} onClick={()=>entry&&doc(PAGE.account[L],<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Date","Date"),dmy(entry.entryOn)],[tr("Kind","Type"),kindOf(entry.kind)],[tr("Amount","Montant"),amt(entry.amountMinor,entry.currency)],[tr("Purpose","Objet"),String(entry.note??"")],[tr("Recorded by","Saisie par"),personName(entry.recordedBy)],[tr("State","État"),entryWord(entry)]]}/>)}/><Btn icon={Plus} label={tr("Attach","Joindre")} disabled={!entry} onClick={form_("attach")}/></Head>
  <Card title={tr("Details","Détails")} id="ac-d">{entries===null?<Busy/>:entry?<Kv rows={[[tr("Date","Date"),dmy(entry.entryOn)],[tr("Kind","Type"),kindOf(entry.kind)],[tr("Amount","Montant"),<span key="a" className="tnum">{amt(entry.amountMinor,entry.currency)}</span>],[tr("Purpose","Objet"),String(entry.note??"")],[tr("State","État"),entryState(entry)],...(entry.state==="REFUSED"?[[tr("Reason","Motif"),String(entry.refusalReason??"")] as [string,string]]:[])]}/>:Array.isArray(entries)?<Empty>{tr("This entry is not in the list read.","Cette écriture n’est pas dans la liste lue.")}</Empty>:<NotConnected why={accountWhy}/>}</Card>
  <Card title={tr("History (added to, never edited)","Historique (ajouts seulement)")} id="ac-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={entry?[{key:"r",what:tr("Recorded","Saisie"),meta:personName(entry.recordedBy)+" · "+showTime(String(entry.recordedAt??""))},...(entry.confirmedAt?[{key:"c",what:tr("Confirmed","Confirmée"),meta:personName(entry.confirmedBy)+" · "+showTime(String(entry.confirmedAt))}]:[]),...(entry.refusedAt?[{key:"x",what:tr("Refused","Refusée"),meta:personName(entry.refusedBy)+" · "+showTime(String(entry.refusedAt))+" · "+String(entry.refusalReason??"")}]:[]),...acAll.filter(n=>n.correctsEntryId===entry.entryId).map(n=>({key:String(n.entryId),what:tr("Corrected","Corrigée"),meta:personName(n.recordedBy)+" · "+showTime(String(n.recordedAt??""))}))]:[]}/></Card>
  <AttachmentsCard reg="director-account" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/></>
  :<>
  <Head icon={PAGE.account.icon} title={PAGE.account[L]} sub={tr("Money advanced to or by the director, with proof. Added to, never edited.","Avances et apports, avec justificatifs. Ajouts seulement.")}><Btn primary icon={Plus} label={tr("Record an entry","Saisir une écriture")} onClick={form_("entry")}/></Head>
  <div className="cx-card"><Chips label={PAGE.account[L]} value={chip} onChange={setChip} items={[{id:"all",label:tr("All","Tous"),n:acAll.length},{id:"wait",label:tr("Waiting for a second person","En attente d’une seconde personne"),n:acAll.filter(x=>x.state==="WAITING").length}]}/>
   {listBar("ac",acRows.length,acAll.length)}
   {entries===null?<Busy/>:Array.isArray(entries)?(acRows.length===0?<Empty>{acAll.length?tr("Nothing matches.","Rien ne correspond."):tr("No entry recorded.","Aucune écriture enregistrée.")}</Empty>
    :<Table cols={acCols} rows={acRows.map(x=>({key:String(x.entryId),cells:[<span key="d" className="tnum">{dmy(x.entryOn)}</span>,<><b>{kindOf(x.kind)}</b><small>{String(x.note??"").slice(0,80)}</small></>,<span key="a" className="tnum">{amt(x.amountMinor,x.currency)}</span>,entryState(x),<span key="o" className={dirCss.acts}>{confirmBtn(x)}<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("account",String(x.entryId))}/></span>]}))}/>)
    :<NcTable cols={acCols} why={accountWhy}/>}</div>
  <ListTools>{exportList("director-account",acCols.slice(0,4),acPlain)}<Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!acRows.length} onClick={()=>doc(PAGE.account[L],<DocTable head={acCols.slice(0,4)} rows={acPlain}/>)}/></ListTools></>;

 /* ---------- Reports ---------- */
 const rpRows=sv("rp",Array.isArray(outReports)?outReports:[],x=>String(x.title??""));
 const rpWord=(x:DRow)=>x.state==="WAITING"?tr("Waiting","En attente"):x.state==="APPROVED"?tr("Approved","Approuvé"):x.state==="SENT"?tr("Sent","Envoyé"):tr("Refused","Refusé");
 const rpState=(x:DRow)=><Pill tone={x.state==="WAITING"?"warn":x.state==="REFUSED"?"crit":"ok"} icon={x.state==="WAITING"?Clock:x.state==="REFUSED"?X:Check}>{rpWord(x)}</Pill>;
 const rp=rpOne();
 const rpPeriod=(x:DRow)=>dmy(x.periodFrom)+" – "+dmy(x.periodTo);
 const rpName=rp?String(rp.title??tr("Report","Rapport")):tr("Report","Rapport");
 /** The drawn daily report: the day's money, what waits, the open incidents and the items that are short; then the day's activity. What was not read says so. */
 const dailyReport=()=>doc(tr("Daily report","Rapport journalier")+" · "+dmy(today),<><DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]} rows={[
   [tr("Money received today","Encaissements du jour"),summaryFigure(todaySum,"revenueMinor",L)??(Array.isArray(todaySum)?m(0,cur):notRead)],
   [tr("Requests waiting","Demandes en attente"),inbox&&typeof inbox==="object"?String(inbox.items.length):notRead],
   [tr("Incidents open","Incidents ouverts"),Array.isArray(incidents)?String(incidents.filter(i=>i.status!=="CLOSED").length):notRead],
   [tr("Items below the agreed level","Articles sous le seuil"),lowStock===null?notRead:String(lowStock)]]}/>
  <DocTable head={[tr("Activity today","Activité du jour"),tr("Value","Valeur")]} rows={dayRows.filter(r=>r.breakdown===""&&r.status!=="NOT_CAPTURED").map(r=>[r.indicator,displayValue(r,L)])}/></>);
 const reports=key?<>
  <Crumb items={[{label:PAGE.reports[L],go:()=>go("reports")}]} current={rpName}/>
  <Head icon={PAGE.reports.icon} title={rpName} sub={rp?String(rp.destination??"")+" · "+rpPeriod(rp):""}>{rp&&rpState(rp)}{rp?.state==="WAITING"&&mayDecide&&<><Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("rpApprove")}/><Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("rpRefuse")}/><Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/></>}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!rp} onClick={()=>rp&&doc(rpName,<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Report","Rapport"),rpName],[tr("To","À"),String(rp.destination??"")],[tr("Period","Période"),rpPeriod(rp)],[tr("Asked by","Par"),personName(rp.createdBy)],[tr("State","État"),rpWord(rp)]]}/>)}/></Head>
  <div className="home2"><div><Card title={tr("Request","Demande")} id="rp-req">{outReports===null?<Busy/>:rp?<Kv rows={[[tr("Report","Rapport"),rpName],[tr("To","À"),String(rp.destination??"")],[tr("Period","Période"),rpPeriod(rp)],[tr("Asked by","Par"),personName(rp.createdBy)],[tr("State","État"),rpState(rp)]]}/>:<Empty>{tr("This report is not in the list read.","Ce rapport n’est pas dans la liste lue.")}</Empty>}</Card></div>
  <div><Card title={tr("History","Historique")} id="rp-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={rp?[{key:"c",what:tr("Asked","Demandé"),meta:personName(rp.createdBy)+" · "+showTime(String(rp.createdAt??""))},...(rp.decidedAt?[{key:"d",what:rp.state==="REFUSED"?tr("Refused","Refusé"):tr("Approved","Approuvé"),meta:personName(rp.decidedBy)+" · "+showTime(String(rp.decidedAt))}]:[]),...(rp.sentAt?[{key:"s",what:tr("Sent","Envoyé"),meta:personName(rp.sentBy)+" · "+showTime(String(rp.sentAt))}]:[])]:[]}/></Card>
  <AttachmentsCard reg="director-reports" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div></div></>
 :<>
  <Head icon={PAGE.reports.icon} title={PAGE.reports[L]} sub={tr("Documents first. A report leaves the hospital only after approval.","Un rapport ne sort qu’après approbation.")}>{more("reports",[periodItem])}</Head>
  {periodBar}
  <Card title={tr("Documents","Documents")} id="rp-docs"><Row>
   <Btn icon={Printer} label={tr("Daily report","Rapport du jour")} onClick={dailyReport} disabled={!dayRows.length||todaySum===null||inbox===null||incidents===null||belowPar===null}/>
   <Btn icon={Printer} label={tr("Activity report","Rapport d’activité")} onClick={()=>figureDoc(tr("Activity report","Rapport d’activité"),perRows)} disabled={!perRows.length}/>
   <Btn icon={Printer} label={tr("Finance summary","Synthèse financière")} onClick={()=>figureDoc(tr("Finance summary","Synthèse financière"),perRows,"finance")} disabled={!perRows.length}/>
   <Btn icon={Printer} label={tr("Staff summary","Synthèse du personnel")} disabled={!staffReady} onClick={staffSummary}/>
   <Btn icon={Printer} label={tr("Register of decisions","Registre des décisions")} disabled={!range||!zone} onClick={()=>{if(!range||!zone)return;const q="?from="+encodeURIComponent(dayStart(range.from,zone))+"&to="+encodeURIComponent(dayStart(addDays(range.to,1),zone));
    const get=(u:string)=>fetch(u,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"}).then(r=>r.ok?r.json():null).catch(()=>null) as Promise<{items?:DRow[]}|null>;
    /* Operations decisions (governance, M19, M21, M22) and HR decisions (M24, through the HR api with the viewer's HR sign-in), in time order. */
    void Promise.all([get("/api/operations/proxy/governance/decisions"+q),get("/api/hr/proxy/decisions/mine"+q)]).then(([ops,hr])=>{
     const b=ops&&Array.isArray(ops.items)?{items:[...ops.items,...(hr&&Array.isArray(hr.items)?hr.items:[])].sort((x,y)=>String(x.decidedAt??"").localeCompare(String(y.decidedAt??"")))}:null;
     if(!b||!Array.isArray(b.items)){dialog(tr("Register of decisions","Registre des décisions"),<NotConnected why={tr("The register of decisions could not be read.","Le registre des décisions n’a pas pu être lu.")}/>);return;}
     const hrRead=!!hr&&Array.isArray(hr.items);
     /* A governance line holds only the internal number of its record, so its kind is printed in words. */
     doc(tr("Register of decisions","Registre des décisions"),<>{!hrRead&&<p className="note" data-hr-unread>{tr("The staff (HR) decisions could not be read: this register holds the operations decisions only.","Les décisions du personnel (RH) n’ont pas pu être lues : ce registre ne contient que les décisions des opérations.")}</p>}<DocTable head={[tr("When","Quand"),tr("Kind","Type"),tr("Request","Demande"),tr("Decision","Décision")]} rows={b.items.map(x=>[showTime(String(x.decidedAt??"")),kindWord(x),x.source==="GOV"?"—":apTitle(x),whatOf(String(x.decision??""),L)])}/></>);});}}/></Row></Card>
  <Card title={tr("Reports waiting to leave","Rapports en attente")} id="rp-wait">{Array.isArray(outReports)&&outReports.length>0&&listBar("rp",rpRows.length,outReports.length)}
   {outReports===null?<Busy/>:Array.isArray(outReports)?(rpRows.length===0?<Empty>{tr("No report waiting.","Aucun rapport en attente.")}</Empty>
    :<Table cols={approvalCols} rows={rpRows.map(x=>({key:String(x.reportId),cells:[<><b>{String(x.title??"")}</b><small>{String(x.destination??"")}</small></>,"—",<span key="b">{personName(x.createdBy)}</span>,<span key="s">{rpState(x)}</span>,<Btn key="o" icon={Eye} label={tr("Review","Examiner")} onClick={()=>go("reports",String(x.reportId))}/>]}))}/>)
    :<NcTable cols={approvalCols} why={tr("The reports could not be read.","Les rapports n’ont pas pu être lus.")}/>}</Card></>;

 /* ---------- Hospital settings (read from the facility profile) ---------- */
 const hv=(hospital?.values??{}) as Record<string,unknown>;
 const hs=(k:string)=>typeof hv[k]==="string"?hv[k] as string:"";
 const settingsOff=tr("Read only here: a change is proposed, and approved by a second person, on the hospital settings screen.","Lecture seule ici : un changement se propose, et une seconde personne l’approuve, sur l’écran des paramètres de l’hôpital.");
 const feeOf=(row:string)=><span className="tnum">{fees===null?"…":fees==="denied"||fees==="unavailable"?tr("Not read","Non lu"):(f=>!f||f.chargeCode==null?tr("Not set","Non défini"):f.amountMinor==null?tr("No price in force","Aucun prix en vigueur"):amt(f.amountMinor,f.currency))(fees.find(f=>f.row===row))}</span>;
 const sections:SetSection[]=[
  {id:"prof",name:tr("Hospital profile","Profil"),icon:Building2,desc:tr("Shown on every printed document.","Figure sur chaque document."),rows:[
   {k:"name",label:tr("Name","Nom"),type:"text",value:hs("hospitalName")||hs("name")||facility||""},{k:"city",label:tr("City","Ville"),type:"text",value:hs("city")},{k:"phone",label:tr("Telephone","Téléphone"),type:"text",value:hs("phone")||hs("telephone")},{k:"zone",label:tr("Time zone","Fuseau"),type:"text",value:zone??""}]},
  {id:"appr",name:tr("Approvals","Approbations"),icon:Signature,rows:[{k:"limit",label:tr("Two signatures above","Deux signatures au-delà de"),type:"info",info:<span className="tnum">{twoSig===null?"…":twoSig==="denied"||twoSig==="unavailable"?tr("Not read","Non lu"):twoSig===0?tr("Off: one approval is enough","Désactivé : une seule approbation suffit"):amt(twoSig,cur)}</span>},{k:"self",label:tr("Nobody approves their own request","Personne n’approuve sa propre demande"),type:"lock"}]},
  {id:"fees",name:tr("Main fees","Principaux tarifs"),icon:Banknote,desc:tr("Prices come from the price list.","Les prix viennent du tarif."),rows:[{k:"gen",label:tr("General consultation","Consultation générale"),type:"info",info:feeOf("GENERAL_CONSULTATION")},{k:"spec",label:tr("Specialist consultation","Consultation spécialiste"),type:"info",info:feeOf("SPECIALIST_CONSULTATION")},{k:"del",label:tr("Delivery","Accouchement"),type:"info",info:feeOf("DELIVERY")}]},
 ];
 const settings=part==="work-by-job"&&role==="director"?<>
  <Crumb items={[{label:PAGE.settings[L],go:()=>go("settings")}]} current={tr("Work by job","Travail par poste")}/>
  <Head icon={Settings} title={tr("Work by job","Travail par poste")} sub={tr("What each job may do in this hospital.","Ce que chaque poste peut faire dans cet hôpital.")}/><WorkByJobSetting lang={L}/></>
  :<SetupPage icon={Settings} title={PAGE.settings[L]} sub={tr("A change is proposed, then approved by a second person.","Un changement est proposé puis approuvé par une seconde personne.")} sections={sections} at={tabAt} onAt={setTabAt} off={settingsOff}
   /* Drawn head action "Propose a change". The proposal and the second person's approval live on the facility settings screen (M29-S01), where the service
      refuses self-approval; the button opens it, or says why not when this session may not open that module. */
   acts={<><Btn primary icon={Pencil} label={tr("Propose a change","Proposer un changement")} href={screenPath("M29-S01")} why={allowedModule("M29")?undefined:tr("The facility settings screen is not open to this session.","L’écran des paramètres de l’établissement n’est pas ouvert à cette session.")}/>
    {more("settings",role==="director"?[{key:"jobs",icon:UserCog,label:tr("Work by job","Travail par poste"),onClick:()=>go("settings",null,"work-by-job")}]:[])}</>}/>;

 const help=<>
  <Head icon={CircleHelp} title={PAGE.help[L]} sub={tr("How this workspace works.","Fonctionnement.")}/>
  <Card title={tr("Common tasks","Tâches courantes")} id="dr-help"><Kv rows={[[tr("Decide a request","Décider"),tr("Approvals, open it, approve, refuse or ask for more.","Approbations, ouvrir, décider.")],[tr("Be away","S’absenter"),tr("Delegation, name an acting director with dates.","Délégation, désigner un intérimaire.")],[tr("Large purchases","Gros achats"),tr("Two signatures above the limit.","Deux signatures au-delà du seuil.")]]}/></Card></>;

 const body:Record<View,ReactNode>={home,approvals,money,activity,departments,staff,supplies,quality:qualityV,followup,announce,delegation,reports,settings,account,notices:<NotificationsView/>,help};
 const allowed=MENUS[role].includes(view);
 const ctx={L,doc};
 return <>
  <Dw wrap={Dw12} home={view==="home"} attrs={{"data-director-workspace":"","data-view":view,lang:L}}>
   <DwCtx.Provider value={ctx}><div className={dirCss.page}>
    {askedRole&&<p className="note">{TITLE[role][L==="fr"?1:0]}</p>}
    {allowed?body[view]:<Head icon={ShieldAlert} title={tr("Not allowed","Non autorisé")} sub={tr("Your job cannot open this page.","Votre poste ne permet pas d’ouvrir cette page.")}><Btn primary icon={ArrowLeft} label={tr("Back to work","Revenir")} onClick={()=>go("home")}/></Head>}
    {form&&<FormDrawer spec={form} onClose={()=>setForm(null)}/>}
    {dlg&&<Drawer title={dlg.title} onClose={()=>setDlg(null)}>{dlg.body}</Drawer>}
   </div></DwCtx.Provider>
  </Dw>
  {sheet.sheet(docTitle,docNode)}</>;
}

export function DirectorWorkspace({state}:{state:ShellState}){
 return <Suspense fallback={null}><StatProvider screen="M28-S01"><Body state={state} profile={state.roleProfile??null}/></StatProvider></Suspense>;
}
