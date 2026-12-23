"use client";
/**
 * The drawn director workspace (12-director.html) in the drawing's own markup and scoped sheet (.dw-12, via Dw12). The sidebar (role-nav.json, R38 drawn
 * entries) is the navigation: an item opens `?view=<id>` and this page follows the address. The job (hospital director, acting director, deputy for the
 * second signature) comes from the shell's role profile; `?role=acting|deputy` previews another. Real reads: the statistics service (activity, money,
 * departments, reports), the facility profile (hospital settings), the incidents list, the M37 inbox. A tile or card whose area the server refuses to
 * this person is left out; a figure the service did not send is a word, never zero. Approvals, announcements, follow-up, delegation, the director's
 * account, cash and bank, supplier debts, staff figures other than the active headcount (M24 staff register) and budgets are not readable by this
 * job (its token holds m24:staff_read and statistics reads only; AGENTS §6): they are drawn in full, "Not connected", actions disabled
 * (see docs/drawings/contracts-needed/12-director.yaml). Links to other modules open the drawn page when one exists.
 */
import {DecisionsCard} from "../../hr/people/Decisions";
import {PeopleFrame} from "../../hr/people/Frame";
import {StaffRegister} from "../../hr/people/StaffRegister";
import {DepartmentPostsCard,RostersWaitingCard} from "../../hr/people/DepartmentDesk";
import {Dw12} from "../../drawn/Dw12"; // after the HR sheets and before the workspace kit, whose overrides must come after it
import {Activity,Banknote,BedDouble,Building2,CalendarClock,CircleHelp,ClipboardCheck,FileText,Eye,ListChecks,Megaphone,PackageOpen,Play,Plus,Printer,Settings,ShieldAlert,Stethoscope,UserCog,Users,Wallet,Bell,Signature,Send,Check,X,MessageCircleQuestion,Pencil,Clock,UserPlus,Download,ArrowLeft,ArrowRight,Search,type LucideIcon} from "lucide-react";
import {Suspense,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {StateMessage} from "../../dashboards/kit";
import {Banner,Bars,Btn,Card,Crumb,DocTable,Drawer,Due,DwCtx,Empty,Fnote,FormDrawer,Grid,Head,Kpis,Kv,ListTools,NcTable,NotConnected,Pill,Row,SetupPage,Table,Timeline,Dw,useAddress,type FormSpec,type Kpi,type SetSection,type Field} from "../../dashboards/dw/dw";
import {NotificationsView} from "../../dashboards/dw/dw-inbox";
import {PageMore} from "../../dashboards/doctor/PageMore";
import {askForAttendance} from "../../app-shell/HomeOrWorkday";
import {HomeUrgentAlerts} from "../../notifications/HomeUrgentAlerts";
import {DischargesWaiting} from "../../billing-and-cashier/DischargesWaiting";
import catalog from "../../../lib/app-shell/catalog.json";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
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
 home:{icon:ClipboardCheck,en:"My work",fr:"Mon travail"},approvals:{icon:Signature,en:"Approvals",fr:"Approbations"},money:{icon:Wallet,en:"Money",fr:"Finances"},activity:{icon:Activity,en:"Hospital activity",fr:"Activité de l’hôpital"},
 departments:{icon:Building2,en:"Departments",fr:"Services"},staff:{icon:Users,en:"Staff",fr:"Personnel"},supplies:{icon:PackageOpen,en:"Supplies",fr:"Approvisionnement"},quality:{icon:ShieldAlert,en:"Quality and safety",fr:"Qualité et sécurité"},
 followup:{icon:ListChecks,en:"Action follow-up",fr:"Suivi des actions"},announce:{icon:Megaphone,en:"Announcements",fr:"Annonces"},delegation:{icon:UserCog,en:"Delegation",fr:"Délégation"},reports:{icon:FileText,en:"Reports",fr:"Rapports"},
 settings:{icon:Settings,en:"Hospital settings",fr:"Paramètres de l’hôpital"},account:{icon:Banknote,en:"Director’s account",fr:"Compte du directeur"},notices:{icon:Bell,en:"Notifications",fr:"Notifications"},help:{icon:CircleHelp,en:"Help",fr:"Aide"},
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
const TITLE:Record<Role,[string,string]>={director:["Hospital director","Directrice"],acting:["Acting director","Directrice par intérim"],deputy:["Deputy director (second signature)","Directeur adjoint"]};
const AREAS:readonly StatArea[]=["outpatient","triage","inpatient","surgery","finance"];

type ScreenInfo={id:string;en:string;fr:string;route:string};
const SCREENS=new Map<string,ScreenInfo>((catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)) as ScreenInfo[]).map(s=>[s.id,s]));
/** Screens that own each kind of work. A drawn page of its own is preferred where one exists (HR, stores); else the catalogue screen. */
type Link={label:[string,string];href:string;module?:string};
const LINKS:Partial<Record<View,Link[]>>={
 approvals:[{label:["Staff approvals (payroll, leave, recruitment)","Approbations du personnel (paie, congés, recrutement)"],href:"/workforce/hr/approval",module:"M24"},{label:["Purchase requests","Demandes d’achat"],href:screenPath("M21-S03"),module:"M21"},{label:["Billing and price approvals","Approbations de facturation et de tarifs"],href:screenPath("M19-S08"),module:"M19"},{label:["Hospital settings approvals","Approbations des paramètres"],href:screenPath("M29-S01"),module:"M29"}],
 staff:[{label:["Staff directory","Annuaire du personnel"],href:"/workforce/hr/directory",module:"M24"},{label:["Roster","Planning"],href:"/workforce/hr/roster",module:"M24"},{label:["Attendance","Présences"],href:"/workforce/hr/attendance",module:"M24"},{label:["Employment","Emploi"],href:"/workforce/hr/employment",module:"M24"}],
 supplies:[{label:["Stock requests of the stores","File des demandes du magasin"],href:"/workforce/stores/request-queue",module:"M22"},{label:["Stock items","Articles en stock"],href:"/workforce/stores/items",module:"M22"},{label:["Purchase requests","Demandes d’achat"],href:screenPath("M21-S03"),module:"M21"}],
 quality:[{label:["Emergency access review","Revue des accès d’urgence"],href:screenPath("M33-S07"),module:"M33"},{label:["Audit log","Journal d’audit"],href:screenPath("M34-S01"),module:"M34"},{label:["Privacy requests and incidents","Demandes et incidents de confidentialité"],href:screenPath("M32-S05"),module:"M32"}],
 reports:[{label:["Daily report","Rapport du jour"],href:screenPath("M28-S24"),module:"M28"},{label:["Activity report","Rapport d’activité"],href:screenPath("M28-S25"),module:"M28"},{label:["Reports waiting to be sent","Rapports à envoyer"],href:screenPath("M28-S27"),module:"M28"}],
 money:[{label:["Billing and finance","Facturation et finance"],href:screenPath("M19-S08"),module:"M19"}],
 settings:[{label:["Hospital settings (facility)","Paramètres de l’hôpital (établissement)"],href:screenPath("M29-S01"),module:"M29"},{label:["Clinical rules and reviews","Règles et revues cliniques"],href:screenPath("M29-S01")+"?section=clinical",module:"M29"},{label:["First-day clinical set-up","Mise en service clinique"],href:"/workforce/clinical/first-day-setup"},{label:["Price list","Tarifs"],href:screenPath("M19-S08"),module:"M19"}],
};
const rowOf=(rows:FlatRow[],key:string)=>rows.find(r=>r.indicatorKey===key&&r.breakdown==="");
const num=(r:FlatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==""&&Number.isFinite(Number(r.value))?Number(r.value):null;
const bucketsOf=(rows:FlatRow[],key:string,dim:string)=>rows.filter(r=>r.indicatorKey===key&&r.status==="OBSERVED"&&Object.keys(r.dims).length===1&&r.dims[dim]!==undefined);

type Incident={incidentId:string;category:string;severity:string;harm:string|null;description:string;occurredAt:string;reportedAt:string;status:string;place:string|null;version?:number;assigneeId?:string|null;reportedByMe?:boolean};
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
const listOf=(b:unknown):DRow[]|null=>Array.isArray(b)?b as DRow[]:b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?(b as {items:DRow[]}).items:null;
const totalOf=(b:unknown):number|null=>b&&typeof b==="object"&&typeof (b as {total?:unknown}).total==="number"?(b as {total:number}).total:null;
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
export function owedToSuppliers(st:unknown,pay:unknown):string|null{
 if(!Array.isArray(st)||!Array.isArray(pay))return null;
 const cur=new Set((st as DRow[]).map(r=>String(r.currency??"")).filter(Boolean));if(cur.size>1)return null;
 const inv=(st as DRow[]).reduce((n,r)=>n+nOf(r.invoicedMinor),0);
 const paid=(pay as DRow[]).reduce((n,r)=>n+(r.reversesPaymentId?-Math.abs(nOf(r.amountMinor)):Math.abs(nOf(r.amountMinor))),0);
 return moneyOf(inv-paid,cur.size?[...cur][0]:"");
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
  :<Table cols={[tr("File","Fichier"),tr("Size","Taille"),""]} rows={trail.map(x=>({key:String(x.attachmentId),cells:[<><b>{String(x.fileName??"")}</b><small>{String(x.note??"")}</small></>,<span key="s" className="tnum">{Math.ceil(nOf(x.sizeBytes)/1024)+" KB"}</span>,<a key="d" href={recordPath(reg,refId!)+"/attachments/"+String(x.attachmentId)}>{tr("Download","Télécharger")}</a>]}))}/>)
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
 const go=(v:View,k:string|null=null)=>navigate({view:v==="home"?null:v,role:askedRole,key:k});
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
 const [chip,setChip]=useState("all");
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
 const incidents=useIncidents(view==="quality"||view==="home",tick);
 /* V1520 HR departments with the head in force; staff of the directory by staff id (a head is a staff record, not a sign-in). */
 const heads=useRead("/api/hr/proxy/departments/heads",view==="departments",b=>b&&typeof b==="object"&&Array.isArray((b as DRow).items)?b as {items:DRow[];twoPerson?:boolean}:null,tick);
 const staffIds=useRead("/api/hr/proxy/staff-directory",view==="departments",b=>{const l=listOf(b);return l?l.filter(r=>r.id&&r.display_name).map(r=>[String(r.id),String(r.display_name)] as [string,string]):null;});
 /* The department open on its own page, and its active members: the only people who can be named its assistant head. */
 const openDep=view==="departments"&&key&&heads&&typeof heads==="object"?heads.items.find(d=>String(d.name??"").toLowerCase()===key.toLowerCase()):undefined;
 const depStaff=useRead("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep?.id??""))+"/staff",!!openDep,b=>{const l=listOf(b);return l?l.filter(r=>r.status==="ACTIVE"&&r.role==="MEMBER").map(r=>[String(r.id),String(r.givenName??"")+" "+String(r.familyName??"")] as [string,string]):null;},tick);
 const staffCount=useStaffCount(view==="staff"||view==="reports");
 const complaints=useGovList("complaints",view==="quality"||view==="home");
 const audit=useAuditLatest(view==="quality");
 const budgets=useRead("/api/operations/proxy/M21/procurement/office/budgets",view==="money",listOf);
 const orders=useRead("/api/operations/proxy/M21/procurement/office/orders?limit=100",view==="supplies",listOf);
 const statements=useRead("/api/operations/proxy/M21/procurement/office/supplier-statements?limit=100",view==="money",listOf);
 const supPaid=useRead("/api/operations/proxy/M21/procurement/office/supplier-payments?limit=100",view==="money",listOf);
 const cashBank=useRead("/api/billing-and-cashier/proxy/ledger/cash-and-bank",view==="money",listOf);
 const closings=useRead("/api/billing-and-cashier/proxy/shifts?status=CLOSED",view==="money"||view==="home",listOf);
 const belowPar=useRead("/api/operations/proxy/M22/stores/office/par-levels?limit=100",view==="supplies"||view==="home",b=>listOf(b)?.filter(r=>nOf(r.toTopUp)>0&&r.active!==false)??null);
 const people=useRead("/api/hr/proxy/staff-directory",view==="supplies"||view==="home"||view==="approvals"||view==="delegation"||view==="followup"||view==="account"||view==="reports"||view==="announce"||view==="departments"||view==="quality",b=>{const l=listOf(b);if(!l)return null;const m=new Map<string,string>();
  for(const r of l){const u=String(r.user_ref??""),n=String(r.display_name??"");if(u&&n)m.set(u,n);}return m;});
 const onDuty=useRead("/api/hr/proxy/on-duty/now",view==="staff"||view==="reports",b=>b&&typeof b==="object"&&typeof (b as {onDuty?:unknown}).onDuty==="number"?(b as {onDuty:number}).onDuty:null);
 const vacant=useRead("/api/hr/proxy/establishment",view==="staff"||view==="reports",b=>b&&typeof b==="object"&&typeof (b as {vacantTotal?:unknown}).vacantTotal==="number"?(b as {vacantTotal:number}).vacantTotal:null);
 const onLeave=useRead("/api/hr/proxy/leave-requests?status=APPROVED&size=100",view==="staff"||view==="reports",b=>{const l=listOf(b);if(!l)return null;const d=new Date().toISOString().slice(0,10);
  return l.filter(r=>String(r.from_date??"")<=d&&String(r.to_date??"")>=d).length;});
 const actions=useGovList("actions",view==="followup"||view==="home",tick);
 /* V1220: announcements, acting directors and the director's own account (operations-core governance; gov:read). */
 const sumUrl=(from:string,to:string)=>"/api/operations/proxy/governance/money-summary?from="+encodeURIComponent(dayStart(from,zone))+"&to="+encodeURIComponent(dayStart(to,zone));
 const yesterdaySum=useRead(today&&zone?sumUrl(addDays(today,-1),today):"",view==="home"&&!!today&&!!zone,listOf);
 const periodSum=useRead(range&&zone?sumUrl(range.from,addDays(range.to,1)):"",view==="money"&&!!range&&!!zone,listOf);
 const outReports=useRead("/api/operations/proxy/governance/reports",view==="reports",listOf,tick);
 const staffFig=useRead("/api/hr/proxy/staff-figures?expiringWithinDays=90",view==="staff"||view==="reports",b=>b&&typeof b==="object"&&Array.isArray((b as DRow).byDepartment)?b as DRow:null);
 const anns=useRead("/api/operations/proxy/governance/announcements",view==="announce",listOf,tick);
 const dels=useRead("/api/operations/proxy/governance/delegations",view==="delegation"||(view==="home"&&role==="acting"),listOf,tick);
 /** As drawn (acting()): the acting director decides only while an ACTIVE delegation names this person. The service enforces it; this hides the
  *  "No delegation" banner when one is found. Unread (refused or not yet answered) keeps the banner: read only is the safe side. */
 const myDelegation=Array.isArray(dels)&&!!state.staffId&&dels.some(x=>x.state==="ACTIVE"&&String(x.delegateId)===state.staffId);
 const entries=useRead("/api/operations/proxy/governance/account-entries",view==="account",listOf,tick);
 /* Approvals inbox (operations-core GET /governance/approvals-inbox via /api/operations/approvals-inbox): items the director may decide, never their own. */
 const inbox=useRead("/api/operations/approvals-inbox",view==="home"||view==="approvals"||view==="supplies",b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?{items:(b as {items:DRow[]}).items,unavailable:Array.isArray((b as {unavailable?:unknown}).unavailable)?(b as {unavailable:string[]}).unavailable:[]}:null);
 /* Drawn payroll approval detail (Gross, Deductions, Net to pay, Previous month net): when the open approval is an M24 payroll run, its
    totals are read from GET /api/hr/proxy/runs/{id} (HR keeps the payroll; the read is refused without payroll read, then the card says so).
    Only the run totals are shown here, never a person's pay line. */
 const payRunId=(()=>{if(view!=="approvals"||!key||!inbox||typeof inbox!=="object")return null;const x=inbox.items.find(y=>String(y.id)===key||String(y.source??"")+String(y.id??"")===key);
  return x&&String(x.source)==="M24"&&String(x.kind)==="PAYROLL_RUN"&&/^[0-9a-f-]{36}$/i.test(String(x.id))?String(x.id):null;})();
 const payRun=useRead("/api/hr/proxy/runs/"+(payRunId??"none"),payRunId!==null,b=>b&&typeof b==="object"&&(b as DRow).totalNet!=null?b as DRow:null,tick);
 /* Emergency (break-glass) accesses and their review status (identity deployable via /api/identity-and-access/emergency-access-overview). */
 const emergency=useRead("/api/identity-and-access/emergency-access-overview",view==="quality"||view==="home",b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?{items:(b as {items:DRow[]}).items,pending:nOf((b as DRow).pendingReview),overdue:nOf((b as DRow).overdue)}:null);
 /* Hospital settings: the two-signature limit (0 = off) and the price list in force, read-only. */
 const twoSig=useRead("/api/operations/proxy/governance/approvals-policy",view==="settings",b=>b&&typeof b==="object"&&typeof (b as {twoSignaturesAboveMinor?:unknown}).twoSignaturesAboveMinor==="number"?(b as {twoSignaturesAboveMinor:number}).twoSignaturesAboveMinor:null);
 const fees=useRead("/api/billing-and-cashier/proxy/director-fees",view==="settings",listOf);
 const amt=(v:unknown,cur:unknown)=>moneyOf(v,cur,L==="fr"?"fr":"en");
 /* The module screen where an inbox item is decided; nothing when that module's screen is not open to this facility. */
 const OWNER:Record<string,string>={REQUISITION:"M21-S03",STOCK_REQUEST:"M22-S03",DISCOUNT:"M19-S03",DEPOSIT_REFUND:"M19-S06",LEAVE:"M24-S04",PAYROLL_RUN:"M24-S06"};
 const ownerScreen=(x:DRow)=>{const sc=OWNER[String(x.kind??"")];return sc&&allowedModule(sc.slice(0,3))?screenPath(sc):null;};
 const stageLabel=(st:unknown)=>st==="FIRST_SIGNATURE"?tr("First signature","Première signature"):st==="SECOND_SIGNATURE"?tr("Second signature","Seconde signature"):tr("Waiting","En attente");
 const inboxRows=(l:DRow[])=>l.map((x,i)=>({key:String(x.source??"")+String(x.id??i),cells:[<><b>{String(x.title??"")}</b><small>{String(x.source??"")}</small></>,
  <span key="a" className="tnum">{x.amountMinor==null?"—":amt(x.amountMinor,x.currency)}</span>,<span key="w">{x.requestedBy!=null?personName(x.requestedBy):x.requestedBy!=null?personName(x.requestedBy):x.who==null?"—":String(x.who)}</span>,<Pill key="s" tone="warn">{stageLabel(x.stage)}</Pill>,<Btn key="o" icon={ArrowRight} label={tr("Review","Examiner")} onClick={()=>go(view==="supplies"?"supplies":"approvals",String(x.id??""))}/>]}));
 /* Approvals list: local search and sort over the rows already read (drawn "Sort: As listed / By name"). */
 const apName=(x:DRow)=>String(x.title??x.summary??x.kind??"");
 const apView=(l:DRow[])=>{const q=apQ.trim().toLowerCase();const f=q?l.filter(x=>JSON.stringify(x).toLowerCase().includes(q)):l;return apSort==="name"?[...f].sort((a,b)=>apName(a).localeCompare(apName(b))):f;};
 const inboxBody=(cols:string[])=>inbox===null?<Busy/>:inbox==="denied"||inbox==="unavailable"?<NcTable cols={cols} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>:<>
  {inbox.items.length>0?<Table cols={cols} rows={inboxRows(apView(inbox.items))}/>:<Empty>{tr("Nothing is waiting for your decision.","Rien n’attend votre décision.")}</Empty>}
  {inbox.unavailable.length>0&&<NotConnected why={tr("Not read just now: ","Non lu pour l’instant : ")+inbox.unavailable.join(", ")}/>}</>;

 const allowedModule=(m?:string)=>!m||isNavigableStatus(state.statuses[m]);
 const links=(v:View)=>(LINKS[v]??[]).filter(l=>allowedModule(l.module));
 /* Not drawn as a card: the screens that hold this work today are named in the drawing's own footnote style, one line under the page. */
 const linksCard=(v:View)=>{const ls=links(v);return ls.length===0?null:<p className="fnote" id={"dr-links-"+v}>{tr("Done today on: ","Se fait aujourd’hui sur : ")}
  {ls.map((l,i)=><span key={l.href}>{i>0?" · ":""}<a href={l.href}>{l.label[L==="fr"?1:0]}</a></span>)}</p>;};
 /* Count chips of a list with no service: the drawn chip without a count (a dash in a pill reads as broken; a zero would be a false figure). */
 const ncChips=(label:string,items:{id:string;label:string}[])=><div className="cx-chips" role="group" aria-label={label}>{items.map(c=><button key={c.id} type="button" aria-pressed={chip===c.id} onClick={()=>setChip(c.id)}>{c.label}</button>)}</div>;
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
 const periodBar=<div className="cx-card"><PeriodPicker id="dr-period" value={choice} onChange={setChoice}/></div>;
 const ncWhy=tr("No service holds this yet, so nothing is shown or saved here.","Aucun service ne le détient encore : rien n’est affiché ni enregistré ici.");
 const quality=day.states.reduce((n,s)=>s.phase==="ready"?n+s.data.quality.reduce((m,q)=>m+(q.count>0?q.count:0),0):n,0);
 const openForm=(spec:FormSpec)=>setForm(spec);
 const gov=(path:string,body:Record<string,unknown>)=>govPost(path,body,cmdRef.current||crypto.randomUUID());
 const F=(k:string,label:string,type:Field["type"]="text",req=false,options?:[string,string][]):Field=>({k,label,type,req,options});

 /* ---------- the drawn forms (15) ---------- */
 const off=(en:string,fr:string)=>tr(en,fr);
 const noApprovals=off("No approvals service gathers the requests that need the director yet, so a decision cannot be saved here.","Aucun service d’approbations ne rassemble encore les demandes qui exigent le directeur : une décision ne peut pas être enregistrée ici.");
 const cur=String(hospital.values.defaultCurrency??"");
 const KIND:Record<string,string>={adv:"ADVANCE",back:"REPAYMENT",paid:"EXPENSE",rep:"REIMBURSEMENT"};
 const KIND_LABEL:Record<string,[string,string]>={ADVANCE:["Advance to director","Avance au directeur"],REPAYMENT:["Paid back by director","Remboursement par le directeur"],EXPENSE:["Paid by director for hospital","Payé par le directeur pour l’hôpital"],REIMBURSEMENT:["Repaid to director","Remboursé au directeur"]};
 /** A person typed by name or staff reference, resolved in the staff directory; null unless exactly one matches. */
 const personOf=(typed:string)=>{if(!(people instanceof Map))return null;const t=typed.trim().toLowerCase();if(!t)return null;
  const hit=[...people].filter(([id,n])=>id.toLowerCase()===t||n.toLowerCase()===t);return hit.length===1?hit[0][0]:null;};
 const personName=(id:unknown)=>(people instanceof Map?people.get(String(id??"")):undefined)??(String(id??"").slice(0,8)||"—");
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
  :code==="already_decided"?tr("This incident is already closed.","Cet incident est déjà clos.")
  :code==="duplicate_record"?tr("A change already waits for a second person.","Un changement attend déjà une seconde personne.")
  :code==="permission_denied"||code==="capability_denied"||code==="403"?tr("Your job cannot save this.","Votre poste ne permet pas d’enregistrer ceci.")
  :errorKey(code)!=="err.generic"?translate(L==="fr"?"fr":"en",errorKey(code))
  :tr("Not saved: ","Non enregistré : ")+code;
 const REG:Partial<Record<View,DirectorRegister>>={approvals:"director-approvals",supplies:"director-supplies",quality:"director-incidents",reports:"director-reports",account:"director-account"};
 const rpOne=()=>key&&Array.isArray(outReports)?outReports.find(x=>x.reportId===key)??null:null;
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
  markDone:()=>({title:tr("Mark done","Marquer fait"),submit:tr("Save","Enregistrer"),run:v=>{const a=Array.isArray(actions)?actions.find(x=>x.state==="OPEN"&&(!key||x.actionId===key)):undefined;return a?gov("actions/"+String(a.actionId)+"/done",{expectedVersion:a.version,note:v.note}).then(e=>e?refusal(e):reread()):tr("No open action to mark done.","Aucune action ouverte à marquer faite.");},fields:[F("note",tr("What was done","Ce qui a été fait"),"textarea",true)]}),
  incident:()=>({title:tr("Report an incident","Signaler un incident"),submit:tr("Save","Enregistrer"),off:off("An incident is reported with its category, harm and place on the incident screen of the care units; this short form has no service.","Un incident se déclare avec sa catégorie, son dommage et son lieu sur l’écran des incidents des unités de soins ; ce formulaire court n’a pas de service."),
   fields:[F("title",tr("In one line","En une ligne"),"text",true),F("level",tr("Level","Gravité"),"select",true,[["near",tr("Near miss","Quasi-incident")],["minor",tr("Minor","Mineur")],["moderate",tr("Moderate","Modéré")],["serious",tr("Serious","Grave")]]),
    F("dept",tr("Department","Service"),"select",true,[["OPD",tr("Outpatients","Consultations externes")],["ED",tr("Emergency","Urgences")],["WRD",tr("Wards","Hospitalisation")],["THR",tr("Theatre","Bloc opératoire")],["MAT",tr("Maternity","Maternité")],["LAB",tr("Laboratory","Laboratoire")],["IMG",tr("Imaging","Imagerie")],["PHA",tr("Pharmacy","Pharmacie")]]),F("notes",tr("What happened","Faits"),"textarea",true)]}),
  review:()=>({title:tr("Review emergency access","Revoir l’accès"),submit:tr("Save","Enregistrer"),off:off("Emergency accesses are reviewed on the access review screen.","Les accès d’urgence se revoient sur l’écran de revue des accès."),link:{href:screenPath("M33-S07"),label:tr("Open the access review","Ouvrir la revue des accès")},fields:[F("v",tr("Finding","Conclusion"),"select",true,[["ok",tr("Justified","Justifié")],["no",tr("Not justified","Non justifié")]]),F("n",tr("Note","Note"),"textarea")]}),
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
  confirm:()=>({title:tr("Confirm","Confirmer"),submit:tr("Confirm","Confirmer"),run:v=>{const w=Array.isArray(entries)?entries.find(x=>x.state==="WAITING"&&(!key||x.entryId===key)):undefined;if(v.ok!=="1")return tr("Tick the box once you have checked.","Cochez la case après vérification.");return w?gov("account-entries/"+String(w.entryId)+"/confirm",{}).then(e=>e?refusal(e):reread()):tr("No entry waits for a second person.","Aucune écriture n’attend une seconde personne.");},fields:[F("ok",tr("I have checked this","J’ai vérifié"),"checkbox")]}),
  askStores:()=>({title:tr("New action","Nouvelle action"),submit:tr("Save","Enregistrer"),run:v=>{const o=personOf(v.owner);return o?gov("actions",{title:v.text,ownerId:o,dueOn:v.due}).then(e=>e?refusal(e):reread()):tr("Name one person from the staff list.","Nommez une personne de la liste du personnel.");},fields:[F("text",tr("What to do","Quoi faire"),"text",true),F("owner",tr("Who","Qui"),"text",true),F("due",tr("By when","Échéance"),"date",true)]}),
 };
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
 const staffSummary=()=>{const n=(v:unknown)=>typeof v==="number"?String(v):notRead;const f=staffFig&&typeof staffFig==="object"?staffFig:null;
  const abs=(f?.absenceThisMonth??null) as DRow|null;
  doc(tr("Staff summary","Synthèse du personnel"),<>
   <DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]} rows={[[tr("Employed","Employés"),n(staffCount)],[tr("On duty now","En service"),n(onDuty)],[tr("On leave today","En congé"),n(onLeave)],[tr("Posts vacant","Postes vacants"),n(vacant)],
    [tr("Staff on leave this month","Personnes en congé ce mois"),abs?String(abs.staff??0):notRead],[tr("Days of leave this month","Jours de congé ce mois"),abs?String(abs.days??0):notRead]]}/>
   {f?<DocTable head={[tr("Department","Service"),tr("Active","Actifs")]} rows={(f.byDepartment as DRow[]).map(x=>[String(x.name??x.code),String(x.active??0)])}/>:<p className="note">{tr("Staff by department could not be read.","Le personnel par service n’a pas pu être lu.")}</p>}
   {f&&(f.expiring as DRow[]).length>0&&<DocTable head={[tr("Expiring in 90 days","Expire sous 90 jours"),tr("Count","Nombre"),tr("First","Premier")]} rows={(f.expiring as DRow[]).map(x=>[String(x.kind),String(x.count??0),String(x.firstOn??"")])}/>}</>);};
 const staffReady=[staffCount,onDuty,onLeave,vacant,staffFig].every(v=>v!==null);
 /* ---------- My work ---------- */
 const bars=bucketsOf(monRows,"outpatient.consultations_completed","clinic").map(r=>[r.dims.clinic,num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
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
 const attnBody=<>{attnItems.map(a=><Due key={a.id} action={a.view?<Btn icon={ArrowRight} label={tr("Open","Ouvrir")} onClick={()=>go(a.view!)}/>:a.href?<Btn icon={ArrowRight} label={tr("Open","Ouvrir")} href={a.href}/>:undefined}><b>{a.title}</b><small className="tnum">{a.n}</small></Due>)}
  {day.loading||belowPar===null||actions===null||complaints===null?<Busy/>:attnItems.length===0&&attnUnread.length===0&&<Empty>{tr("Nothing.","Rien.")}</Empty>}
  {attnUnread.length>0&&<NotConnected why={tr("Not read: ","Non lu : ")+attnUnread.join(", ")+"."}/>}</>;
 /* A home tile without its figure: still reading, not read, or refused. Reading is never said as "Not connected", and none of them is a zero. */
 const noFigure=(read:unknown)=>read===null?{value:"…"}:{value:"—",tone:"off" as const,hint:read==="unavailable"?tr("Could not be read","N’a pas pu être lu"):tr("Not connected","Non relié")};
 /* Drawn as bars, oldest day first. Days in more than one currency cannot share a scale: they stay a table. */
 const moneyFive=(all:ReturnType<typeof closingsByDay>)=>{const five=all.slice(0,5).reverse(),code=five[0]?.currency;
  return five.every(c=>c.currency===code&&c.received>=0)?<Bars items={five.map(c=>[c.day.slice(8,10)+"/"+c.day.slice(5,7),c.received] as [string,number])} empty="" fmt={v=>moneyOf(v,code,L==="fr"?"fr":"en")}/>
   :<Table cols={[tr("Day","Jour"),tr("Received","Encaissé")]} rows={five.map(c=>({key:c.day+c.currency,cells:[c.day,<span key="r" className="tnum">{moneyOf(c.received,c.currency,L==="fr"?"fr":"en")}</span>]}))}/>;};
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
   <Btn icon={Megaphone} label={tr("Announce to staff","Informer le personnel")} onClick={()=>go("announce")}/>
   <Btn icon={FileText} label={tr("Daily report","Rapport du jour")} onClick={()=>go("reports")}/>
   {/* The drawing does not show the director's own shifts and leave: they open from here, as on the ward and nurse homes. */}
   {isNavigableStatus(state.statuses.M24)&&<PageMore always lang={L==="fr"?"fr":"en"} items={[{key:"attendance",icon:CalendarClock,label:tr("My shifts and attendance","Mes postes et ma présence"),onClick:askForAttendance}]}/>}
  </div>
  <Kpis items={[
   inbox!==null&&inbox!=="denied"&&inbox!=="unavailable"?{label:tr("Waiting for you","En attente de vous"),value:String(inbox.items.length),icon:Signature,tone:"warn",go:()=>go("approvals")}:{label:tr("Waiting for you","En attente de vous"),icon:Signature,...noFigure(inbox),go:()=>go("approvals")},
   (f=>f?{label:tr("Cash received yesterday","Encaissements d’hier"),value:f,icon:Wallet,tone:"ok",go:()=>go("money")}:{label:tr("Cash received yesterday","Encaissements d’hier"),icon:Wallet,...noFigure(yesterdaySum),go:()=>go("money")})(summaryFigure(yesterdaySum,"revenueMinor",L==="fr"?"fr":"en")) as Kpi,
   ...shown([kpi(day,dayRows,"inpatient","inpatient.current_inpatients",tr("Beds occupied","Lits occupés"),BedDouble,{go:()=>go("activity")})]).map(k=>{const b=rowOf(dayRows,"inpatient.beds_in_service");return b&&num(b)!==null?{...k,value:<>{k.value} / {displayValue(b,L)}</>}:k;}),
   (Array.isArray(incidents)?(n=>({label:tr("Open safety matters","Incidents ouverts"),value:String(n),icon:ShieldAlert,...(n>0?{tone:"urg" as const}:{}),go:()=>go("quality")}))(incidents.filter(i=>i.status==="OPEN"||i.status==="REPORTED"||i.status==="ASSIGNED").length+(emergency&&typeof emergency==="object"?emergency.pending:0))
    :{label:tr("Open safety matters","Incidents ouverts"),icon:ShieldAlert,...noFigure(incidents),go:()=>go("quality")}) as Kpi,
  ]}/>
  <div className="home2"><div>
   <Card title={tr("Waiting for your decision","Votre décision")} id="dr-wait" extra={<Btn icon={Eye} label={tr("View all","Tout voir")} onClick={()=>go("approvals")}/>}>
    {inboxBody([tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""])}</Card>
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
 const approvals=key?<>
  <Crumb items={[{label:PAGE.approvals[L],go:()=>go("approvals")}]} current={key}/>
  <Head icon={Signature} title={key} sub="—">{/* Deputy (drawn ACT.approve for ROLE deputy): above the two-signature limit the deputy gives the second signature once the first is
   recorded (inbox stage SECOND_SIGNATURE); before that the button says "The director signs first.". The service refuses a second signature by the first signer. */}
  {role==="deputy"&&apItem&&(apItem.stage==="FIRST_SIGNATURE"||apItem.stage==="SECOND_SIGNATURE")
   ?<Btn primary icon={Signature} label={tr("Give second signature","Seconde signature")} onClick={form_("approve")} why={apItem.stage==="FIRST_SIGNATURE"?tr("The director signs first.","Le directeur signe d’abord."):undefined}/>
   :<Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("approve")}/>}<Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("refuse")}/><Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/>{/* Drawn printout "Decision sheet" (FICHE DE DÉCISION) of the open request; disabled while the approvals inbox has not sent it. */}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!apItem} why={inbox==="denied"||inbox==="unavailable"?noApprovals:undefined} onClick={()=>apItem&&doc(tr("Decision sheet","Fiche de décision"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Subject","Objet"),String(apItem.title??"")],[tr("Asked by","Demandeur"),apItem.requestedBy!=null?personName(apItem.requestedBy):apItem.who==null?"—":String(apItem.who)],[tr("Amount","Montant"),apItem.amountMinor==null?"—":amt(apItem.amountMinor,apItem.currency)],[tr("Decision","Décision"),stageLabel(apItem.stage)]]}/>)}/></Head>
  <div className="home2"><div><Card title={tr("Request","Demande")} id="ap-req">{(it=>it?<Kv rows={[[tr("Request","Demande"),String(it.title??"")],[tr("Amount","Montant"),it.amountMinor==null?"—":<span key="a" className="tnum">{amt(it.amountMinor,it.currency)}</span>],[tr("Asked by","Par"),it.requestedBy!=null?personName(it.requestedBy):it.who==null?"—":String(it.who)],[tr("State","État"),stageLabel(it.stage)],[tr("Since","Depuis"),it.since?showTime(String(it.since)):"—"]]}/>:<NotConnected why={noApprovals}/>)(inbox&&typeof inbox==="object"?inbox.items.find(x=>String(x.id)===key||String(x.source??"")+String(x.id??"")===key):undefined)}</Card></div><div><Card title={tr("History","Historique")} id="ap-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[]}/></Card>{payRunId&&<Card title={tr("Payroll","Paie")} id="ap-pay">{payRun===null?<Busy/>:typeof payRun==="object"?(r=>{const big=(v:unknown)=>v==null||v===""?"—":Number(v).toLocaleString(L==="fr"?"fr-FR":"en-GB")+" "+String(r.currency??"").trim();
   const gross=Number(r.totalGross),net=Number(r.totalNet);const va=(r.variance??null) as DRow|null;
   const prevNet=va&&va.basis==="EARLIER_APPROVED_RUN"&&va.totalNetDelta!=null?net-Number(va.totalNetDelta):null;
   return <Kv rows={[[tr("Staff","Personnel"),<span key="c" className="tnum">{String(r.staffCount??"—")}</span>],[tr("Gross","Brut"),<span key="g" className="tnum">{big(r.totalGross)}</span>],
    [tr("Deductions","Retenues"),<span key="d" className="tnum">{Number.isFinite(gross-net)?big(gross-net):"—"}</span>],[tr("Net to pay","Net à payer"),<b key="n" className="tnum">{big(r.totalNet)}</b>],
    [tr("Previous month net","Net du mois précédent"),<span key="p" className="tnum">{prevNet===null?tr("No previous run","Aucune paie précédente"):big(prevNet)}</span>]]}/>;})(payRun):<NotConnected why={tr("The payroll figures could not be read.","Les chiffres de la paie n’ont pas pu être lus.")}/>}</Card>}<AttachmentsCard reg="director-approvals" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div></div></>
  :<>
  <Head icon={Signature} title={PAGE.approvals[L]} sub={tr("Everything that needs the director. Nobody approves their own request.","Tout ce qui exige le directeur.")}/>
  {/* Weekly rosters sent by the heads of department; the card is absent when the hospital has chosen another approver. */}
  {role!=="deputy"&&<PeopleFrame profile="director"><RostersWaitingCard/></PeopleFrame>}
  <div className="cx-card">{ncChips(PAGE.approvals[L],[{id:"all",label:tr("All","Tous")},{id:"wait",label:tr("Waiting","En attente")},{id:"ok",label:tr("Approved","Approuvé")}])}
   <div className="cx-bar fil"><label className="cx-search"><Search aria-hidden="true"/><input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} value={apQ} onChange={e=>setApQ(e.target.value)}/></label><label className="fsel">{tr("Sort","Trier")}<select value={apSort} onChange={e=>setApSort(e.target.value==="name"?"name":"listed")}><option value="listed">{tr("As listed","Ordre initial")}</option><option value="name">{tr("By name","Par nom")}</option></select></label><span className="cx-count tnum">{inbox&&typeof inbox==="object"?apView(inbox.items).length+" / "+inbox.items.length:"0 / 0"}</span></div>
   {inboxBody(approvalCols)}</div>
  <ListTools><Btn icon={Download} label={tr("Export","Exporter")} why={noApprovals}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!(inbox&&typeof inbox==="object"&&inbox.items.length)} onClick={()=>{if(inbox&&typeof inbox==="object")doc(PAGE.approvals[L],<DocTable head={approvalCols.slice(0,4)} rows={apView(inbox.items).map(x=>[String(x.title??""),x.amountMinor==null?"—":amt(x.amountMinor,x.currency),x.requestedBy!=null?personName(x.requestedBy):x.who==null?"—":String(x.who),stageLabel(x.stage)])}/>);}}/></ListTools>
  {linksCard("approvals")}</>;

 /* ---------- Money ---------- */
 const byDept=perRows.filter(r=>r.indicatorKey==="finance.charges_by_department"&&r.status==="OBSERVED"&&r.breakdown!=="");
 const ncKpi=(label:string,icon:LucideIcon):Kpi=>({label,value:"—",icon,tone:"off",hint:tr("Not connected","Non relié"),go:()=>dialog(label,<NotConnected why={tr("No service holds this figure yet.","Aucun service ne détient encore ce chiffre.")}/>)});
 const money=key?<>
  <Crumb items={[{label:PAGE.money[L],go:()=>go("money")}]} current={key}/>
  <Head icon={Wallet} title={tr("Closing of ","Clôture du ")+key} sub={tr("Counted by the cashier, checked by finance.","Compté par la caisse, contrôlé par la finance.")}>{/* Drawn printout "Daily closing" (CLÔTURE JOURNALIÈRE) of this day, from the cashier closings already read below. */}<Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!Array.isArray(closings)||!closingsByDay(closings).some(c=>c.day===key)} onClick={()=>{if(Array.isArray(closings))doc(tr("Daily closing","Clôture journalière")+" · "+key,<DocTable head={[tr("Currency","Devise"),tr("Received","Reçu"),tr("Difference at count","Écart au comptage")]} rows={closingsByDay(closings).filter(c=>c.day===key).map(c=>[c.currency,moneyOf(c.received,c.currency,L==="fr"?"fr":"en"),moneyOf(c.variance,c.currency,L==="fr"?"fr":"en")])}/>);}}/></Head>
  <Card title={tr("Figures","Chiffres")} id="mo-fig">{closings===null?<Busy/>:Array.isArray(closings)?(l=>l.length===0?<Empty>{tr("No closing on this day.","Aucune clôture ce jour.")}</Empty>:<Kv rows={l.map(c=>[c.currency,<span key={c.currency} className="tnum">{moneyOf(c.received,c.currency,L==="fr"?"fr":"en")}{c.variance!==0?" · "+tr("Variance","Écart")+" "+moneyOf(c.variance,c.currency,L==="fr"?"fr":"en"):""}</span>] as [string,ReactNode])}/>)(closingsByDay(closings).filter(c=>c.day===key)):<NotConnected why={tr("The cashier’s daily closings could not be read.","Les clôtures journalières de la caisse n’ont pas pu être lues.")}/>}</Card></>
  :<>
  <Head icon={Wallet} title={PAGE.money[L]} sub={tr("Takings, spending, debts and budget. Read only here; the cashier and finance record it.","Recettes, dépenses, créances. Lecture seule.")}><Btn icon={Printer} label={tr("Monthly finance summary","Synthèse financière")} onClick={()=>figureDoc(tr("Finance summary","Synthèse financière"),perRows,"finance")} disabled={!perRows.length}/></Head>
  {periodBar}{retryBar(period)}
  <Kpis items={[
   /* The four drawn tiles, in drawn order. Revenue and Owed by insurers come from billing (M19) through GET governance/money-summary;
      their dialogs also give the invoiced amount and what patients owe from the statistics service. */
   (f=>({label:choice.preset==="thisMonth"?tr("Revenue this month","Recettes du mois"):tr("Revenue this period","Recettes de la période"),value:f??"—",icon:Wallet,...(f?{}:{tone:"off" as const,hint:tr("Not connected","Non relié")}),
    go:()=>dialog(tr("Revenue this month","Recettes du mois"),Array.isArray(periodSum)?<Table cols={[tr("Currency","Devise"),tr("Received","Encaissé"),tr("Invoiced","Facturé")]} rows={periodSum.map(x=>({key:String(x.currency),cells:[String(x.currency),<span key="r" className="tnum">{amt(x.revenueMinor,x.currency)}</span>,<span key="i" className="tnum">{amt(x.invoicedMinor,x.currency)}</span>]}))}/>:<NotConnected why={tr("Billing figures could not be read.","Les chiffres de facturation n’ont pas pu être lus.")}/>)}))(summaryFigure(periodSum,"revenueMinor",L==="fr"?"fr":"en")) as Kpi,
   (cashBankFigure(cashBank)?{label:tr("Cash and bank","Caisse et banque"),value:cashBankFigure(cashBank)!,icon:Banknote,hint:tr("Ledger balance of the cash and bank accounts","Solde comptable des comptes de caisse et de banque"),go:()=>dialog(tr("Cash and bank","Caisse et banque"),Array.isArray(cashBank)?<Table cols={[tr("Account","Compte"),tr("Balance","Solde")]} rows={cashBank.map((x,i)=>({key:String(x.accountCode??i)+String(x.currency??""),cells:[<><b>{String(x.name??"")}</b><small className="tnum">{String(x.accountCode??"")}</small></>,<span key="b" className="tnum">{amt(x.balanceMinor,x.currency)}</span>]}))}/>:<Empty>{tr("Nothing recorded.","Rien d’enregistré.")}</Empty>)}:ncKpi(tr("Cash and bank","Caisse et banque"),Banknote)),
   (f=>({label:tr("Owed by insurers","Dû par les assureurs"),value:f??"—",icon:Clock,tone:f?"warn" as const:"off" as const,...(f?{}:{hint:tr("Not connected","Non relié")}),
    go:()=>dialog(tr("Owed by insurers","Dû par les assureurs"),<>{Array.isArray(periodSum)?<Table cols={[tr("Currency","Devise"),tr("Owed by insurers","Dû par les assureurs")]} rows={periodSum.map(x=>({key:String(x.currency),cells:[String(x.currency),<span key="o" className="tnum">{amt(x.owedByInsurersMinor,x.currency)}</span>]}))}/>:<NotConnected why={tr("Billing figures could not be read.","Les chiffres de facturation n’ont pas pu être lus.")}/>}<FigureTable rows={perRows.filter(r=>r.indicatorKey==="finance.outstanding_patient_amount"||r.indicatorKey==="finance.outstanding_payer_amount")} caption={tr("Owed","Dû")} showArea={false}/></>)}))(summaryFigure(periodSum,"owedByInsurersMinor",L==="fr"?"fr":"en")) as Kpi,
   (owedToSuppliers(statements,supPaid)?{label:tr("Owed to suppliers","Dû aux fournisseurs"),value:owedToSuppliers(statements,supPaid)!,icon:PackageOpen,tone:"warn",hint:tr("Supplier invoices less payments recorded","Factures fournisseurs moins paiements enregistrés"),go:()=>dialog(tr("Owed to suppliers","Dû aux fournisseurs"),<Kv rows={[[tr("Owed to suppliers","Dû aux fournisseurs"),<span key="v" className="tnum">{owedToSuppliers(statements,supPaid)}</span>],[tr("Source","Source"),tr("Supplier invoices less payments recorded","Factures fournisseurs moins paiements enregistrés")]]}/>)}:ncKpi(tr("Owed to suppliers","Dû aux fournisseurs"),PackageOpen))]}/>
  <Card title={tr("Daily closings","Clôtures journalières")} id="mo-close">{closings===null?<Busy/>:Array.isArray(closings)?(closings.length===0?<Empty>{tr("No closed till.","Aucune caisse clôturée.")}</Empty>
   :<Table cols={[tr("Day","Jour"),tr("Received","Encaissé"),tr("Paid out","Décaissé"),tr("Net","Solde"),""]} rows={closingsByDay(closings).map(c=>({key:c.day+c.currency,cells:[c.day,<span key="r" className="tnum">{moneyOf(c.received,c.currency,L==="fr"?"fr":"en")}</span>,<span key="p" className="tnum">{moneyOf(c.paidOut,c.currency,L==="fr"?"fr":"en")}</span>,<span key="n" className="tnum">{moneyOf(c.net,c.currency,L==="fr"?"fr":"en")}</span>,<span key="v">{c.variance!==0?<Pill tone="warn">{tr("Variance","Écart")}</Pill>:null}<Btn icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("money",c.day)}/></span>]}))}/>)
   :<NcTable cols={[tr("Day","Jour"),tr("Received","Encaissé"),tr("Paid out","Décaissé"),tr("Net","Solde"),""]} why={tr("Not connected: the daily closings of the cashier are not published to this screen.","Non relié : les clôtures journalières de la caisse ne sont pas publiées à cet écran.")}/>}</Card>
  <Grid n={2}>{areaState(period,"finance").kind!=="hide"&&<Card title={tr("Revenue by department","Recettes par service")} id="mo-dept">{waitFor(period,"finance",byDept.length===0?<Empty>{tr("No figure for this period.","Aucun chiffre pour cette période.")}</Empty>:<Table cols={[tr("Department","Service"),tr("Value","Valeur")]} rows={byDept.map(r=>({key:r.breakdown,cells:[Object.values(r.dims).join(" · "),displayValue(r,L)]}))}/>)}</Card>}
   <Card title={tr("Budget used this year","Budget utilisé")} id="mo-bud">{budgets===null?<Busy/>:Array.isArray(budgets)&&budgets.length>0?<Table cols={[tr("Budget","Budget"),tr("On order","Engagé"),tr("Left","Reste")]} rows={budgets.map((b,i)=>({key:String(b.costCentre??i)+String(b.currency??""),cells:[<><b>{String(b.costCentre??"")}</b><small className="tnum">{amt(b.limitMinor,b.currency)}</small></>,<span key="c" className="tnum">{amt(b.committedMinor,b.currency)}</span>,<span key="r" className="tnum">{amt(b.remainingMinor,b.currency)}</span>]}))}/>:Array.isArray(budgets)?<Empty>{tr("No budget set.","Aucun budget défini.")}</Empty>:<NotConnected why={tr("The budget used is not connected: no service holds budgets.","Le budget utilisé n’est pas relié : aucun service ne détient les budgets.")}/>}</Card></Grid>
  {linksCard("money" as View)}</>;

 /* ---------- Hospital activity ---------- */
 const tiles:{a:StatArea;k:string;label:string;icon:LucideIcon}[]=[
  {a:"outpatient",k:"outpatient.consultations_completed",label:tr("Outpatients","Consultants"),icon:Stethoscope},{a:"triage",k:"triage.emergency_registrations",label:tr("Emergencies","Urgences"),icon:ShieldAlert},
  {a:"inpatient",k:"inpatient.admissions",label:tr("Admissions","Admissions"),icon:BedDouble},{a:"surgery",k:"surgery.cases_completed",label:tr("Operations","Interventions"),icon:Activity}];
 const wards=bucketsOf(perRows,"inpatient.bed_occupancy_rate","ward");
 const waits=["outpatient.wait","triage.emergency_wait"].map(k=>rowOf(perRows,k)).filter((r):r is FlatRow=>!!r);
 const sexes=bucketsOf(perRows,"outpatient.registrations","sex").map(r=>[r.dims.sex==="male"?tr("Male","Hommes"):r.dims.sex==="female"?tr("Female","Femmes"):tr("Not recorded","Non renseigné"),num(r)??0] as [string,number]);
 const activity=<>
  <Head icon={Activity} title={PAGE.activity[L]} sub={tr("This period.","Cette période.")}><Btn icon={Printer} label={tr("Activity report","Rapport d’activité")} onClick={()=>figureDoc(tr("Activity report","Rapport d’activité"),perRows)} disabled={!perRows.length}/></Head>
  {periodBar}{retryBar(period)}
  <Kpis items={shown(tiles.map(x=>{const k=kpi(period,perRows,x.a,x.k,x.label,x.icon);if(!k)return null;const rows=perRows.filter(r=>r.area===x.a);return {...k,go:()=>dialog(x.label,rows.some(r=>r.status!=="NOT_CAPTURED")?<FigureTable rows={rows} caption={x.label} showArea={false}/>:<Empty>{tr("No figure for this period.","Aucun chiffre pour cette période.")}</Empty>)};}))}/>
  <Grid n={3}>
   {areaState(period,"inpatient").kind!=="hide"&&<Card title={tr("Bed occupancy by ward","Occupation des lits")} id="ac-wards">{waitFor(period,"inpatient",wards.length===0?<Empty>{tr("No figure for this period.","Aucun chiffre pour cette période.")}</Empty>:<Table cols={[tr("Ward","Service"),tr("Value","Valeur")]} rows={wards.map(r=>({key:r.dims.ward,cells:[r.dims.ward,displayValue(r,L)]}))}/>)}</Card>}
   <Card title={tr("Average wait (minutes)","Attente moyenne")} id="ac-wait">{waits.length===0?<Empty>{tr("No figure for this period.","Aucun chiffre pour cette période.")}</Empty>:<Table cols={[tr("Indicator","Indicateur"),tr("Value","Valeur")]} rows={waits.map(r=>({key:r.indicatorKey,cells:[r.indicator,displayValue(r,L)]}))}/>}</Card>
   {areaState(period,"outpatient").kind!=="hide"&&<Card title={tr("Patients by sex","Patients par sexe")} id="ac-sex"><Bars items={sexes} empty={tr("No figure for this period.","Aucun chiffre pour cette période.")}/></Card>}</Grid></>;

 /* ---------- Departments ---------- */
 /* A department's own figures: the statistics rows broken down by this one ward or clinic (the same rows as the Departments table). */
 const deptRows=(name:string)=>perRows.filter(r=>r.status!=="NOT_CAPTURED"&&Object.keys(r.dims).length===1&&Object.values(r.dims)[0]===name);
 const departments=key?<>
  <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={key}/>
  <Head icon={Building2} title={key} sub={(d=>d?tr("Head: ","Responsable : ")+(d.headName?String(d.headName):tr("not named","non désigné"))+(d.pendingId?" · "+tr("a change waits for a second person","un changement attend une seconde personne"):"")+" · "+tr("Assistant: ","Adjoint : ")+(d.assistantName?String(d.assistantName):tr("not named","non désigné"))+(d.assistantPendingId?" · "+tr("a change waits for a second person","un changement attend une seconde personne"):""):"—")(heads&&typeof heads==="object"&&key?heads.items.find(d=>String(d.name??"").toLowerCase()===key.toLowerCase()):undefined)}><Btn primary icon={Plus} label={tr("Give an action","Confier une action")} onClick={form_("action")}/><Btn icon={Pencil} label={tr("Change head","Changer de responsable")} onClick={form_("head")}/><Btn icon={UserPlus} label={openDep?.assistantStaffId?tr("Change assistant","Changer l’adjoint"):tr("Name an assistant","Nommer un adjoint")} onClick={form_("assistant")}/></Head>
  {periodBar}
  <Card title={tr("This month","Ce mois")} id="de-m">{(rows=>period.loading?<Busy/>:rows.length===0?<Empty>{tr("No figure for this department in this period.","Aucun chiffre pour ce service sur cette période.")}</Empty>:<FigureTable rows={rows} caption={key} showArea/>)(deptRows(key))}{retryBar(period)}</Card>
  <Card title={tr("Incidents","Incidents")} id="de-i"><NcTable cols={[tr("Incident","Incident"),tr("State","État"),""]} why={ncWhy}/></Card>
  <Card title={tr("History","Historique")} id="de-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[]}/></Card></>
  :<>
  <Head icon={Building2} title={PAGE.departments[L]} sub={tr("Head, activity and open matters.","Responsable, activité et dossiers ouverts.")}/>
  <PeopleFrame profile="director"><DepartmentPostsCard onChanged={reread}/></PeopleFrame>
  {periodBar}
  <Card title={PAGE.departments[L]} id="dr-deps"><p className="note">{tr("One row per ward and per clinic. Staff and revenue by department are not in the statistics service.","Une ligne par unité de soins et par consultation. Le personnel et les recettes par service ne sont pas dans le service de statistiques.")}</p>
   {(n=>listBar("de",n,n))(new Set(perRows.filter(r=>r.breakdown!=="").map(r=>r.breakdown)).size)}
   <DepartmentActivity rows={perRows} states={period.states} onRetry={period.retry} filter={lq.de??""} byName={ls.de==="name"} onOpen={n=>go("departments",n)}/></Card>
  <ListTools><Btn icon={Download} label={tr("Export","Exporter")} why={tr("Use Export on the statistics table.","Utilisez Exporter sur le tableau de statistiques.")}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} onClick={()=>figureDoc(tr("Departments","Services"),perRows)} disabled={!perRows.length}/></ListTools></>;

 /* ---------- Staff ---------- */
 const staffKpi=(label:string,icon:LucideIcon,tone?:Kpi["tone"]):Kpi=>({label,value:"—",icon,tone:"off",hint:tr("Not connected","Non relié"),go:()=>dialog(label,<NotConnected why={tr("Staff figures are not published to the statistics service. The staff records and roster screens hold the people.","Les chiffres du personnel ne sont pas publiés au service de statistiques. Les écrans des dossiers et du planning détiennent les personnes.")}/>)});
 const staff=<>
  <Head icon={Users} title={PAGE.staff[L]} sub={tr("The numbers, and the file of every person. HR keeps the files.","Les effectifs et le dossier de chaque personne. Les RH tiennent les dossiers.")}><Btn icon={Printer} label={tr("Staff summary","Synthèse du personnel")} disabled={!staffReady} onClick={staffSummary}/></Head>
  <Kpis items={([typeof staffCount==="number"?{label:tr("Employed","Employés"),value:String(staffCount),icon:Users,hint:tr("Active in the staff register","Actifs au registre du personnel")}:staffKpi(tr("Employed","Employés"),Users),(typeof onDuty==="number"?{label:tr("On duty now","En service"),value:String(onDuty),icon:Clock,hint:tr("Clocked in, not yet out","Pointés, pas encore sortis")}:staffKpi(tr("On duty now","En service"),Clock)),(typeof onLeave==="number"?{label:tr("On leave today","En congé"),value:String(onLeave),icon:UserCog,hint:tr("Approved leave covering today","Congés approuvés couvrant aujourd’hui")}:staffKpi(tr("On leave today","En congé"),UserCog)),(typeof vacant==="number"?{label:tr("Posts vacant","Postes vacants"),value:String(vacant),icon:UserPlus,tone:vacant>0?"warn":undefined,hint:tr("Approved headcount less active staff","Effectif approuvé moins personnel actif")}:staffKpi(tr("Posts vacant","Postes vacants"),UserPlus))] as Kpi[]).map(k=>k.go?k:{...k,go:()=>dialog(k.label,<Kv rows={[[k.label,<span key="v" className="tnum">{k.value}</span>],[tr("Source","Source"),k.hint??"—"]]}/>)})}/>
  <Grid n={3}>
   <Card title={tr("By department","Par service")} id="st-dep">{staffFig===null?<Busy/>:typeof staffFig==="object"?<Table cols={[tr("Department","Service"),tr("Active","Actifs")]} rows={(staffFig.byDepartment as DRow[]).map(x=>({key:String(x.code),cells:[String(x.name??x.code),<span key="n" className="tnum">{String(x.active??0)}</span>]}))}/>:<NotConnected why={tr("HR staff figures could not be read.","Les chiffres du personnel n’ont pas pu être lus.")}/>}</Card>
   <Card title={tr("Expiring in 90 days","Expire sous 90 jours")} id="st-exp">{staffFig===null?<Busy/>:typeof staffFig==="object"?((staffFig.expiring as DRow[]).length===0?<Empty>{tr("Nothing expires.","Rien n’expire.")}</Empty>:<Table cols={[tr("Credential","Titre"),tr("Count","Nombre"),tr("First","Premier")]} rows={(staffFig.expiring as DRow[]).map(x=>({key:String(x.kind),cells:[String(x.kind),<span key="n" className="tnum">{String(x.count??0)}</span>,String(x.firstOn??"")]}))}/>):<NotConnected why={tr("HR staff figures could not be read.","Les chiffres du personnel n’ont pas pu être lus.")}/>}</Card>
   <Card title={tr("Absence this month","Absences")} id="st-abs">{staffFig===null?<Busy/>:typeof staffFig==="object"?(a=><Kv rows={[[tr("Staff on leave","Personnes en congé"),<span key="s" className="tnum">{String(a.staff??0)}</span>],[tr("Days of leave","Jours de congé"),<span key="d" className="tnum">{String(a.days??0)}</span>]]}/>)((staffFig.absenceThisMonth??{}) as DRow):<NotConnected why={tr("HR staff figures could not be read.","Les chiffres du personnel n’ont pas pu être lus.")}/>}</Card></Grid>
  <PeopleFrame profile="director"><StaffRegister embedded/><DecisionsCard/></PeopleFrame>
  {linksCard("staff")}</>;

 /* ---------- Supplies ---------- */
 const suRows=sv("su",Array.isArray(orders)?orders:[],x=>String(x.purchaseRef??x.supplierTitle??""));
 const suOne=key&&Array.isArray(orders)?orders.find(x=>String(x.itemId)===key)??null:null;
 const supplies=key?<>
  <Crumb items={[{label:PAGE.supplies[L],go:()=>go("supplies")}]} current={suOne?String(suOne.purchaseRef??key):key}/>
  <Head icon={PackageOpen} title={suOne?String(suOne.purchaseRef??suOne.title??key):key} sub={suOne?String(suOne.supplierTitle??suOne.supplierRef??""):"—"}><Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("approve")}/><Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("refuse")}/><Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/><Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!suOne} onClick={()=>suOne&&doc(tr("Purchase","Achat"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Request","Demande"),String(suOne.purchaseRef??"")],[tr("Supplier","Fournisseur"),String(suOne.supplierTitle??suOne.supplierRef??"")],[tr("Amount","Montant"),amt(suOne.orderAmountMinor??suOne.amountMinor,suOne.currency)],[tr("Asked by","Par"),personName(suOne.askedBy)],[tr("State","État"),String(suOne.orderState??suOne.state??"")]]}/>)}/></Head>
  <div className="home2"><div><Card title={tr("Request","Demande")} id="su-req">{orders===null?<Busy/>:suOne?<Kv rows={[[tr("Request","Demande"),String(suOne.purchaseRef??"")],[tr("Supplier","Fournisseur"),String(suOne.supplierTitle??suOne.supplierRef??"")],[tr("Amount","Montant"),<span key="a" className="tnum">{amt(suOne.orderAmountMinor??suOne.amountMinor,suOne.currency)}</span>],[tr("Asked by","Par"),personName(suOne.askedBy)],[tr("State","État"),<Pill key="s" tone="warn">{String(suOne.orderState??suOne.state??"")}</Pill>]]}/>:<Empty>{tr("This purchase is not in the list read.","Cet achat n’est pas dans la liste lue.")}</Empty>}</Card></div>
  <div><Card title={tr("History","Historique")} id="su-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={suOne&&suOne.createdAt?[{key:"c",what:tr("Asked","Demandé"),meta:personName(suOne.askedBy)+" · "+showTime(String(suOne.createdAt))}]:[]}/></Card>
  <AttachmentsCard reg="director-supplies" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div></div></>
 :<>
  <Head icon={PackageOpen} title={PAGE.supplies[L]} sub={tr("What is short and what was ordered.","Ce qui manque et ce qui est commandé.")}/>
  <Card title={tr("Below the agreed level","Sous le seuil")} id="su-low">{belowPar===null?<Busy/>:Array.isArray(belowPar)?(belowPar.length===0?<Empty>{tr("Nothing below the agreed level.","Rien sous le seuil.")}</Empty>
   :<Table cols={[tr("Item","Article"),tr("Left","Reste"),tr("Level","Seuil"),""]} rows={belowPar.map(r=>({key:String(r.parId),cells:[<><b>{String(r.title??r.sku??"")}</b><small>{String(r.unitCode??"")}</small></>,<span key="l" className="tnum">{String(r.cupboardQuantity??"")}</span>,<span key="p" className="tnum">{String(r.parQuantity??"")}</span>,<Pill key="w" tone="warn">{tr("Below","Sous")}</Pill>]}))}/>)
   :<NcTable cols={[tr("Item","Article"),tr("Left","Reste"),tr("Level","Seuil"),""]} why={tr("Not connected: the items below the agreed level are not published here. The stores hold them.","Non relié : les articles sous le seuil ne sont pas publiés ici. Les stocks les détiennent.")}/>}
   <Row><Btn icon={Send} label={tr("Ask stores","Demander au magasin")} onClick={form_("askStores")}/></Row></Card>
  <Card title={tr("Purchases","Achats")} id="su-buy">{Array.isArray(orders)&&orders.length>0&&listBar("su",suRows.length,orders.length)}{orders===null?<Busy/>:Array.isArray(orders)&&orders.length>0?<Table cols={approvalCols} rows={suRows.slice(0,50).map((r,i)=>({key:String(r.itemId??i),cells:[<><b>{String(r.purchaseRef??"")}</b><small>{String(r.supplierTitle??r.supplierRef??"")}</small></>,<span key="a" className="tnum">{amt(r.orderAmountMinor??r.amountMinor,r.currency)}</span>,<span key="b" className="tnum">{(people instanceof Map?people.get(String(r.askedBy??"")):undefined)??(String(r.askedBy??"").slice(0,8)||"—")}</span>,<Pill key="s" tone="warn">{String(r.orderState??r.state??"")}</Pill>,r.itemId?<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("supplies",String(r.itemId))}/>:""]}))}/>:Array.isArray(orders)?<Empty>{tr("No purchase order.","Aucun bon de commande.")}</Empty>:<NcTable cols={approvalCols} why={noApprovals}/>}</Card>
  {linksCard("supplies")}</>;

 /* ---------- Quality and safety ---------- */
 const incRows=Array.isArray(incidents)?incidents:[];
 const one=key&&Array.isArray(incidents)?incidents.find(i=>i.incidentId===key):null;
 const qualityV=key?<>
  <Crumb items={[{label:PAGE.quality[L],go:()=>go("quality")}]} current={one?one.incidentId.slice(0,8):key}/>
  <Head icon={ShieldAlert} title={one?one.description.slice(0,80):key} sub={one?one.severity+" · "+showTime(one.occurredAt):"—"}>
   {one&&<Pill tone={one.status==="OPEN"||one.status==="REPORTED"||one.status==="ASSIGNED"?"warn":"ok"}>{one.status}</Pill>}
   <Btn icon={UserCog} label={tr("Assign","Confier")} disabled={!one||one.status==="CLOSED"} onClick={form_("assign")}/><Btn primary icon={Check} label={tr("Close incident","Clore")} disabled={!one||one.status==="CLOSED"} onClick={form_("closeInc")}/><Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!one} onClick={()=>one&&doc(tr("Incident report","Fiche d’incident"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Incident","Incident"),one.description],[tr("Category","Catégorie"),one.category],[tr("Severity","Gravité"),one.severity],[tr("Place","Lieu"),one.place??"—"]]}/>)}/></Head>
  <Card title={tr("Details","Détails")} id="qu-d">{one?<Kv rows={[[tr("Category","Catégorie"),one.category],[tr("Severity","Gravité"),one.severity],[tr("Harm","Dommage"),one.harm??"—"],[tr("Place","Lieu"),one.place??"—"],[tr("Followed up by","Suivi par"),one.assigneeId?personName(one.assigneeId):"—"],[tr("What happened","Faits"),one.description]]}/>:<Empty>{tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.")}</Empty>}</Card>
  <Card title={tr("History","Historique")} id="qu-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={one?[{key:"r",what:tr("Reported","Signalé"),meta:showTime(one.reportedAt)}]:[]}/></Card>
  <AttachmentsCard reg="director-incidents" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></>
  :<>
  <Head icon={ShieldAlert} title={PAGE.quality[L]} sub={tr("Incidents, complaints and every emergency access to a record.","Incidents, réclamations et accès d’urgence.")}><Btn primary icon={Plus} label={tr("Report an incident","Signaler un incident")} onClick={form_("incident")}/></Head>
  <Card title={tr("Incidents","Incidents")} id="qu-inc">{incidents===null?<Busy/>:incidents==="denied"?<StateMessage kind="denied" message={tr("You do not have access to the incident list.","Vous n’avez pas accès à la liste des incidents.")} lang={L}/>:incidents==="unavailable"?<StateMessage kind="unavailable" message={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")} lang={L}/>
   :incRows.length===0?<Empty>{tr("No incident reported.","Aucun incident signalé.")}</Empty>
   :<Table cols={[tr("Incident","Incident"),tr("Level","Gravité"),tr("State","État"),""]} rows={incRows.map(i=>({key:i.incidentId,cells:[<><b>{i.description.slice(0,90)}</b><small>{showTime(i.occurredAt)}</small></>,i.severity,<Pill key="s" tone={i.status==="OPEN"||i.status==="REPORTED"||i.status==="ASSIGNED"?"warn":"ok"}>{i.status}</Pill>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("quality",i.incidentId)}/>]}))}/>}</Card>
  <Row><RegisterComplaint lang={L==="fr"?"fr":"en"} onSaved={reread}/></Row>
  <Card title={tr("Complaints","Réclamations")} id="qu-cpl">{Array.isArray(complaints)?(complaints.length===0?<Empty>{tr("No complaint registered.","Aucune réclamation enregistrée.")}</Empty>:<Table cols={[tr("Complaint","Réclamation"),tr("State","État"),""]} rows={complaints.map(c=>({key:String(c.complaintId),cells:[<><b>{String(c.subject??"")}</b><small>{String(c.code??"")} · {showTime(String(c.createdAt??""))}</small></>,<Pill key="s" tone={c.state==="CLOSED"?"ok":"warn"}>{String(c.state)}</Pill>,<span key="a">{c.state==="ASSIGNED"&&<Btn icon={Pencil} label={tr("Record the answer","Noter la réponse")} onClick={()=>answerComplaint(c)}/>}{c.response!=null&&<Btn icon={Printer} label={tr("Print","Imprimer")} onClick={()=>complaintSheet(c)}/>}</span>]}))}/>):complaints===null?<Busy/>:<NcTable cols={[tr("Complaint","Réclamation"),tr("State","État"),""]} why={ncWhy}/>}</Card>
  <Card title={tr("Emergency access to records","Accès d’urgence aux dossiers")} id="qu-acc">{emergency===null?<Busy/>:emergency==="denied"||emergency==="unavailable"?<NcTable cols={[tr("Who","Qui"),tr("Record","Dossier"),tr("Reason","Motif"),tr("Review","Revue"),""]} why={tr("Not connected: emergency accesses are listed on the access review screen.","Non relié : les accès d’urgence sont listés sur l’écran de revue des accès.")}/>:emergency.items.length===0?<Empty>{tr("No emergency access recorded.","Aucun accès d’urgence enregistré.")}</Empty>:<Table cols={[tr("Who","Qui"),tr("When","Quand"),tr("Record","Dossier"),tr("Review","Revue"),""]} rows={emergency.items.map((x,i)=>({key:String(x.grantId??i),urgent:x.overdue===true,cells:[<span key="w" className="tnum">{String(x.actorRef??"")}</span>,<span key="t">{showTime(String(x.grantedAt??""))}</span>,<span key="r">{x.resourceRef==null?"—":String(x.resourceRef)}</span>,<Pill key="s" tone={x.reviewStatus==="ESCALATED"||x.overdue===true?"crit":x.reviewStatus==="ACCEPTED"?"ok":"warn"}>{x.reviewStatus==="ACCEPTED"?tr("Accepted","Acceptée"):x.reviewStatus==="ESCALATED"?tr("Escalated","Escaladée"):x.overdue===true?tr("Overdue","En retard"):tr("To review","À revoir")}</Pill>,""]}))}/>}<Row><Btn icon={Eye} label={tr("Review","Revoir")} onClick={form_("review")}/></Row></Card>
  <Card title={tr("Audit log, latest","Journal d’audit")} id="qu-aud">{audit===null?<Busy/>:Array.isArray(audit)?(audit.length===0?<Empty>{tr("Nothing recorded.","Rien d’enregistré.")}</Empty>
   :<Table cols={[tr("When","Quand"),tr("Who","Qui"),tr("What","Action")]} rows={audit.map(e=>({key:e.id,cells:[showTime(String(e.occurred_at??"")),<span key="w" className="tnum">{String(e.source_actor??"").slice(0,8)}</span>,<>{String(e.action??"")} <Pill key="o" tone={e.outcome==="SUCCESS"?"ok":"warn"}>{String(e.outcome??"")}</Pill></>]}))}/>)
   :<NcTable cols={[tr("When","Quand"),tr("Who","Qui"),tr("What","Action")]} why={audit==="denied"?tr("Not connected: you do not have the audit read permission.","Non relié : vous n’avez pas la permission de lire le journal d’audit."):tr("The audit log could not be read.","Le journal d’audit n’a pas pu être lu.")}/>}</Card>
  {linksCard("quality")}</>;

 /* ---------- Follow-up, announcements, delegation, account ---------- */
 const followWhy=tr("Actions given by the director have no service yet.","Les actions confiées par le directeur n’ont pas encore de service.");
 const fuRows=sv("fu",(Array.isArray(actions)?actions:[]).filter(x=>chip==="open"?x.state==="OPEN":chip==="late"?x.late===true:true),x=>String(x.title??""));
 const followup=<>
  <Head icon={ListChecks} title={PAGE.followup[L]} sub={tr("What you asked people to do.","Ce que vous avez demandé.")}><Btn primary icon={Plus} label={tr("New action","Nouvelle action")} onClick={form_("action")}/></Head>
  <div className="cx-card">{ncChips(PAGE.followup[L],[{id:"all",label:tr("All","Tous")},{id:"open",label:tr("Open","Ouvert")},{id:"late",label:tr("Late","En retard")}])}
   {listBar("fu",fuRows.length,Array.isArray(actions)?actions.length:0)}
   {Array.isArray(actions)?(actions.length===0?<Empty>{tr("No action given.","Aucune action confiée.")}</Empty>:<Table cols={[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),""]} rows={fuRows.map(x=>({key:String(x.actionId),cells:[<b key="t">{String(x.title??"")}</b>,personName(x.ownerId),String(x.dueOn??""),<Pill key="s" tone={x.state==="DONE"?"ok":x.late?"warn":"off"}>{String(x.state)}</Pill>]}))}/>):actions===null?<Busy/>:<NcTable cols={[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),""]} why={followWhy}/>}</div>
  <ListTools><Btn icon={Check} label={tr("Mark done","Marquer fait")} onClick={form_("markDone")}/><Btn icon={Download} label={tr("Export","Exporter")} why={followWhy}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!fuRows.length} onClick={()=>doc(PAGE.followup[L],<DocTable head={[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),tr("State","État")]} rows={fuRows.map(x=>[String(x.title??""),personName(x.ownerId),String(x.dueOn??""),String(x.state??"")])}/>)}/></ListTools></>;
 const AUD:Record<string,[string,string]>={ALL_STAFF:["All staff","Tout le personnel"],OPD:["Outpatients","Consultations externes"],ED:["Emergency","Urgences"],WRD:["Wards","Hospitalisation"],THR:["Theatre","Bloc opératoire"],MAT:["Maternity","Maternité"],LAB:["Laboratory","Laboratoire"],IMG:["Imaging","Imagerie"],PHA:["Pharmacy","Pharmacie"]};
 const audienceLabel=(c:unknown)=>{const a=AUD[String(c??"")];return a?tr(a[0],a[1]):String(c??"—");};
 const announce=<>
  <Head icon={Megaphone} title={PAGE.announce[L]} sub={tr("Messages to staff.","Messages au personnel.")}><Btn primary icon={Plus} label={tr("New announcement","Nouvelle annonce")} onClick={form_("message")}/></Head>
  <div className="cx-card">{anns===null?<Busy/>:Array.isArray(anns)?(anns.length===0?<Empty>{tr("No announcement sent.","Aucune annonce envoyée.")}</Empty>
   :<Table cols={[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),""]} rows={anns.map(x=>({key:String(x.announcementId),cells:[<><b>{String(x.title??"")}</b><small>{String(x.body??"").slice(0,90)}</small></>,audienceLabel(x.audience),showTime(String(x.sentAt??"")),<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>dialog(String(x.title??""),<Kv rows={[[tr("To","À"),audienceLabel(x.audience)],[tr("Sent","Envoyée"),showTime(String(x.sentAt??""))],[tr("By","Par"),personName(x.sentBy)],[tr("Message","Message"),String(x.body??"")]]}/>)}/>]}))}/>)
   :<NcTable cols={[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),""]} why={tr("The announcements could not be read.","Les annonces n’ont pas pu être lues.")}/>}</div>
  <ListTools><Btn icon={Printer} label={tr("Print notice","Imprimer")} disabled={!(Array.isArray(anns)&&anns.length)} onClick={()=>{if(Array.isArray(anns))doc(tr("Staff notice","Note de service"),<DocTable head={[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),tr("Message","Message")]} rows={anns.map(x=>[String(x.title??""),audienceLabel(x.audience),showTime(String(x.sentAt??"")),String(x.body??"")])}/>);}}/></ListTools></>;
 const delegation=<>
  <Head icon={UserCog} title={PAGE.delegation[L]} sub={tr("Who decides while you are away. Recorded, dated and limited.","Qui décide en votre absence.")}>{role==="director"&&<Btn primary icon={Plus} label={tr("Name an acting director","Désigner un intérimaire")} onClick={form_("delegate")}/>}</Head>
  <div className="cx-card">{dels===null?<Busy/>:Array.isArray(dels)?(dels.length===0?<Empty>{tr("No acting director named.","Aucun intérimaire désigné.")}</Empty>
   :<Table cols={[tr("Person","Personne"),tr("From","Du"),tr("To","Au"),tr("State","État"),"",""]} rows={dels.map(x=>({key:String(x.delegationId),cells:[<b key="p">{personName(x.delegateId)}</b>,String(x.startsOn??""),String(x.endsOn??""),<Pill key="s" tone={x.state==="ACTIVE"?"ok":"off"}>{x.state==="ACTIVE"?tr("Active","Active"):x.state==="EXPIRED"?tr("Expired","Expirée"):tr("Ended","Terminée")}</Pill>,
    x.state==="ACTIVE"&&role==="director"?<Btn key="e" icon={X} label={tr("End now","Terminer")} onClick={()=>{void govPost("delegations/"+String(x.delegationId)+"/end",{expectedVersion:x.version}).then(e=>e?dialog(tr("End","Terminer"),<p className="note">{refusal(e)}</p>):reread());}}/>:"",
    /* Drawn row printout "Letter": the acting decision (DÉCISION D’INTÉRIM) naming the person and the dates, as the service recorded them. */
    <Btn key="l" icon={Printer} label={tr("Letter","Lettre")} onClick={()=>doc(tr("Acting decision","Décision d’intérim"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Acting director","Directeur par intérim"),personName(x.delegateId)],[tr("From","Du"),String(x.startsOn??"")],[tr("To","Au"),String(x.endsOn??"")],[tr("State","État"),x.state==="ACTIVE"?tr("Active","Active"):x.state==="EXPIRED"?tr("Expired","Expirée"):tr("Ended","Terminée")]]}/>)}/>]}))}/>)
   :<NcTable cols={[tr("Person","Personne"),tr("From","Du"),tr("To","Au"),tr("State","État"),""]} why={tr("The acting directors could not be read.","Les intérimaires n’ont pas pu être lus.")}/>}</div></>;
 const accountWhy=tr("The director’s own account could not be read.","Le compte propre du directeur n’a pas pu être lu.");
 const acRows=sv("ac",(Array.isArray(entries)?entries:[]).filter(x=>chip==="wait"?x.state==="WAITING":true),x=>String(x.note??""));
 const entry=key&&Array.isArray(entries)?entries.find(x=>x.entryId===key)??null:null;
 const kindOf=(k:unknown)=>{const a=KIND_LABEL[String(k??"")];return a?tr(a[0],a[1]):String(k??"");};
 const entryState=(x:DRow)=><Pill tone={x.replaced===true?"off":x.state==="WAITING"?"warn":"ok"}>{x.replaced===true?tr("Corrected","Corrigée"):x.state==="WAITING"?tr("Waiting for a second person","En attente d’une seconde personne"):tr("Confirmed","Confirmée")}</Pill>;
 const acCols=[tr("Date","Date"),tr("Kind","Type"),inCurrency(tr("Amount ({currency})","Montant ({currency})")),tr("State","État"),""];
 const account=key?<>
  <Crumb items={[{label:PAGE.account[L],go:()=>go("account")}]} current={key}/>
  <Head icon={Banknote} title={key} sub="—"><Btn icon={Pencil} label={tr("Correct details","Corriger")} onClick={form_("correct")}/><Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!entry} onClick={()=>entry&&doc(PAGE.account[L],<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Date","Date"),String(entry.entryOn??"")],[tr("Kind","Type"),kindOf(entry.kind)],[tr("Amount","Montant"),amt(entry.amountMinor,entry.currency)],[tr("Purpose","Objet"),String(entry.note??"")],[tr("Recorded by","Saisie par"),personName(entry.recordedBy)]]}/>)}/><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Head>
  <Card title={tr("Details","Détails")} id="ac-d">{entries===null?<Busy/>:entry?<Kv rows={[[tr("Date","Date"),String(entry.entryOn??"")],[tr("Kind","Type"),kindOf(entry.kind)],[tr("Amount","Montant"),<span key="a" className="tnum">{amt(entry.amountMinor,entry.currency)}</span>],[tr("Purpose","Objet"),String(entry.note??"")],[tr("State","État"),entryState(entry)]]}/>:Array.isArray(entries)?<Empty>{tr("This entry is not in the list read.","Cette écriture n’est pas dans la liste lue.")}</Empty>:<NotConnected why={accountWhy}/>}</Card>
  <Card title={tr("History (added to, never edited)","Historique (ajouts seulement)")} id="ac-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={entry?[{key:"r",what:tr("Recorded","Saisie"),meta:personName(entry.recordedBy)+" · "+showTime(String(entry.recordedAt??""))},...(entry.confirmedAt?[{key:"c",what:tr("Confirmed","Confirmée"),meta:personName(entry.confirmedBy)+" · "+showTime(String(entry.confirmedAt))}]:[]),...(Array.isArray(entries)?entries.filter(n=>n.correctsEntryId===entry.entryId).map(n=>({key:String(n.entryId),what:tr("Corrected","Corrigée"),meta:personName(n.recordedBy)+" · "+showTime(String(n.recordedAt??""))})):[])]:[]}/></Card>
  <AttachmentsCard reg="director-account" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/></>
  :<>
  <Head icon={Banknote} title={PAGE.account[L]} sub={tr("Money advanced to or by the director, with proof. Added to, never edited.","Avances et apports, avec justificatifs. Ajouts seulement.")}><Btn primary icon={Plus} label={tr("Record an entry","Saisir une écriture")} onClick={form_("entry")}/></Head>
  <div className="cx-card">{ncChips(PAGE.account[L],[{id:"all",label:tr("All","Tous")},{id:"wait",label:tr("Waiting for a second person","En attente d’une seconde personne")}])}
   {listBar("ac",acRows.length,Array.isArray(entries)?entries.length:0)}
   {entries===null?<Busy/>:Array.isArray(entries)?(acRows.length===0?<Empty>{tr("No entry recorded.","Aucune écriture enregistrée.")}</Empty>
    :<Table cols={acCols} rows={acRows.map(x=>({key:String(x.entryId),cells:[String(x.entryOn??""),<><b>{kindOf(x.kind)}</b><small>{String(x.note??"").slice(0,80)}</small></>,<span key="a" className="tnum">{amt(x.amountMinor,x.currency)}</span>,entryState(x),<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("account",String(x.entryId))}/>]}))}/>)
    :<NcTable cols={acCols} why={accountWhy}/>}</div>
  <ListTools><Btn icon={Check} label={tr("Confirm","Confirmer")} onClick={form_("confirm")}/><Btn icon={Download} label={tr("Export","Exporter")} why={accountWhy}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} disabled={!acRows.length} onClick={()=>doc(PAGE.account[L],<DocTable head={[tr("Date","Date"),tr("Kind","Type"),tr("Amount","Montant"),tr("State","État")]} rows={acRows.map(x=>[String(x.entryOn??""),kindOf(x.kind),amt(x.amountMinor,x.currency),x.state==="WAITING"?tr("Waiting","En attente"):tr("Confirmed","Confirmée")])}/>)}/></ListTools></>;

 /* ---------- Reports ---------- */
 const rpRows=sv("rp",Array.isArray(outReports)?outReports:[],x=>String(x.title??""));
 const rpState=(x:DRow)=><Pill tone={x.state==="WAITING"?"warn":x.state==="REFUSED"?"crit":"ok"}>{x.state==="WAITING"?tr("Waiting","En attente"):x.state==="APPROVED"?tr("Approved","Approuvé"):x.state==="SENT"?tr("Sent","Envoyé"):tr("Refused","Refusé")}</Pill>;
 const rp=rpOne();
 const reports=key?<>
  <Crumb items={[{label:PAGE.reports[L],go:()=>go("reports")}]} current={rp?String(rp.title??key):key}/>
  <Head icon={FileText} title={rp?String(rp.title??""):key} sub={rp?String(rp.destination??"")+" · "+String(rp.periodFrom??"")+" – "+String(rp.periodTo??""):"—"}>{rp?.state==="WAITING"&&<><Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("rpApprove")}/><Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("rpRefuse")}/></>}<Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/><Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!rp} onClick={()=>rp&&doc(String(rp.title??""),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Report","Rapport"),String(rp.title??"")],[tr("To","À"),String(rp.destination??"")],[tr("Period","Période"),String(rp.periodFrom??"")+" – "+String(rp.periodTo??"")],[tr("Asked by","Par"),personName(rp.createdBy)],[tr("State","État"),String(rp.state??"")]]}/>)}/></Head>
  <div className="home2"><div><Card title={tr("Request","Demande")} id="rp-req">{outReports===null?<Busy/>:rp?<Kv rows={[[tr("Report","Rapport"),String(rp.title??"")],[tr("To","À"),String(rp.destination??"")],[tr("Period","Période"),String(rp.periodFrom??"")+" – "+String(rp.periodTo??"")],[tr("Asked by","Par"),personName(rp.createdBy)],[tr("State","État"),rpState(rp)]]}/>:<Empty>{tr("This report is not in the list read.","Ce rapport n’est pas dans la liste lue.")}</Empty>}</Card></div>
  <div><Card title={tr("History","Historique")} id="rp-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={rp?[{key:"c",what:tr("Asked","Demandé"),meta:personName(rp.createdBy)+" · "+showTime(String(rp.createdAt??""))},...(rp.decidedAt?[{key:"d",what:rp.state==="REFUSED"?tr("Refused","Refusé"):tr("Approved","Approuvé"),meta:personName(rp.decidedBy)+" · "+showTime(String(rp.decidedAt))}]:[]),...(rp.sentAt?[{key:"s",what:tr("Sent","Envoyé"),meta:personName(rp.sentBy)+" · "+showTime(String(rp.sentAt))}]:[])]:[]}/></Card>
  <AttachmentsCard reg="director-reports" refId={key} tick={tick} lang={L==="fr"?"fr":"en"}/><Row><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Row></div></div></>
 :<>
  <Head icon={FileText} title={PAGE.reports[L]} sub={tr("Documents first. A report leaves the hospital only after approval.","Un rapport ne sort qu’après approbation.")}/>
  {periodBar}
  <Card title={tr("Documents","Documents")} id="rp-docs"><Row>
   <Btn icon={Printer} label={tr("Daily report","Rapport du jour")} onClick={()=>figureDoc(tr("Daily report","Rapport journalier"),dayRows)} disabled={!dayRows.length}/>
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
    doc(tr("Register of decisions","Registre des décisions"),<>{!hrRead&&<p className="note" data-hr-unread>{tr("The staff (HR) decisions could not be read: this register holds the operations decisions only.","Les décisions du personnel (RH) n’ont pas pu être lues : ce registre ne contient que les décisions des opérations.")}</p>}<DocTable head={[tr("When","Quand"),tr("Module","Module"),tr("Request","Demande"),tr("Decision","Décision")]} rows={b.items.map(x=>[showTime(String(x.decidedAt??"")),String(x.source??""),String(x.title??""),String(x.decision??"")])}/></>);});}}/></Row>
   <Fnote>{tr("Only figures the statistics service sent are printed.","Seuls les chiffres envoyés par le service de statistiques sont imprimés.")}</Fnote></Card>
  <Card title={tr("Reports waiting to leave","Rapports en attente")} id="rp-wait">{listBar("rp",rpRows.length,Array.isArray(outReports)?outReports.length:0)}
   {outReports===null?<Busy/>:Array.isArray(outReports)?(rpRows.length===0?<Empty>{tr("No report waiting.","Aucun rapport en attente.")}</Empty>
    :<Table cols={approvalCols} rows={rpRows.map(x=>({key:String(x.reportId),cells:[<><b>{String(x.title??"")}</b><small>{String(x.destination??"")}</small></>,"—",<span key="b">{personName(x.createdBy)}</span>,rpState(x),<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("reports",String(x.reportId))}/>]}))}/>)
    :<NcTable cols={approvalCols} why={tr("The reports could not be read.","Les rapports n’ont pas pu être lus.")}/>}</Card>
  {linksCard("reports")}</>;

 /* ---------- Hospital settings (read from the facility profile) ---------- */
 const hv=(hospital?.values??{}) as Record<string,unknown>;
 const hs=(k:string)=>typeof hv[k]==="string"?hv[k] as string:"";
 const settingsOff=tr("Not connected: a change is proposed and approved on the facility settings screen. Here the profile is read only.","Non relié : un changement se propose et s’approuve sur l’écran des paramètres de l’établissement. Ici le profil est en lecture seule.");
 const feeOf=(row:string)=><span className="tnum">{fees===null?"…":fees==="denied"||fees==="unavailable"?tr("Not connected","Non relié"):(f=>!f||f.chargeCode==null?tr("Not set","Non défini"):f.amountMinor==null?tr("No price in force","Aucun prix en vigueur"):amt(f.amountMinor,f.currency))(fees.find(f=>f.row===row))}</span>;
 const sections:SetSection[]=[
  {id:"prof",name:tr("Hospital profile","Profil"),icon:Building2,desc:tr("Shown on every printed document.","Figure sur chaque document."),rows:[
   {k:"name",label:tr("Name","Nom"),type:"text",value:hs("hospitalName")||hs("name")||facility||""},{k:"city",label:tr("City","Ville"),type:"text",value:hs("city")},{k:"phone",label:tr("Telephone","Téléphone"),type:"text",value:hs("phone")||hs("telephone")},{k:"zone",label:tr("Time zone","Fuseau"),type:"text",value:zone??""}]},
  {id:"appr",name:tr("Approvals","Approbations"),icon:Signature,rows:[{k:"limit",label:tr("Two signatures above","Deux signatures au-delà de"),type:"info",info:<span className="tnum">{twoSig===null?"…":twoSig==="denied"||twoSig==="unavailable"?tr("Not connected","Non relié"):twoSig===0?tr("Off: one approval is enough","Désactivé : une seule approbation suffit"):amt(twoSig,"")}</span>},{k:"self",label:tr("Nobody approves their own request","Personne n’approuve sa propre demande"),type:"lock"}]},
  {id:"fees",name:tr("Main fees","Principaux tarifs"),icon:Banknote,desc:tr("Prices come from the price list.","Les prix viennent du tarif."),rows:[{k:"gen",label:tr("General consultation","Consultation générale"),type:"info",info:feeOf("GENERAL_CONSULTATION")},{k:"spec",label:tr("Specialist consultation","Consultation spécialiste"),type:"info",info:feeOf("SPECIALIST_CONSULTATION")},{k:"del",label:tr("Delivery","Accouchement"),type:"info",info:feeOf("DELIVERY")}]},
 ];
 const settings=<>
  <SetupPage icon={Settings} title={PAGE.settings[L]} sub={tr("A change is proposed, then approved by a second person.","Un changement est proposé puis approuvé par une seconde personne.")} sections={sections} at={tabAt} onAt={setTabAt} off={settingsOff}>
   {/* Drawn head action "Propose a change". The proposal and the second person's approval live on the facility settings screen (M29-S01), where the
       service refuses self-approval; the button opens it, or says why not when this session may not open that module. */}
   <ListTools><Btn primary icon={Pencil} label={tr("Propose a change","Proposer un changement")} href={screenPath("M29-S01")} why={allowedModule("M29")?undefined:tr("The facility settings screen is not open to this session.","L’écran des paramètres de l’établissement n’est pas ouvert à cette session.")}/></ListTools>
  </SetupPage>
  {role==="director"&&<WorkByJobSetting lang={L}/>}
  {linksCard("settings")}</>;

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
