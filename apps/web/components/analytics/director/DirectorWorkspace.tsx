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
import {Activity,Banknote,BedDouble,Building2,CircleHelp,ClipboardCheck,FileText,Eye,ListChecks,Megaphone,PackageOpen,Play,Plus,Printer,Settings,ShieldAlert,Stethoscope,UserCog,Users,Wallet,Bell,Signature,Send,Check,X,MessageCircleQuestion,Pencil,Clock,UserPlus,Download,ArrowLeft,Search,type LucideIcon} from "lucide-react";
import {Suspense,useEffect,useMemo,useState,type ReactNode} from "react";
import {CriticalAlert,StateMessage} from "../../dashboards/kit";
import {Alerts,Banner,Bars,Btn,Card,Crumb,DocTable,Drawer,Due,DwCtx,Empty,Fnote,FormDrawer,Grid,Head,Kpis,Kv,ListTools,NcTable,NotConnected,Pill,Row,SetupPage,Table,Timeline,Dw,useAddress,type FormSpec,type Kpi,type SetSection,type Field} from "../../dashboards/dw/dw";
import {NotificationsView} from "../../dashboards/dw/dw-inbox";
import catalog from "../../../lib/app-shell/catalog.json";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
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
const MENUS:Record<Role,View[]>={director:ALL,acting:ALL.filter(v=>v!=="settings"),deputy:["home","approvals","settings","account","notices","help"]};
const isView=(v:string|null):v is View=>!!v&&(ALL as string[]).includes(v);
const roleOf=(_profile:string|null|undefined,asked:string|null):Role=>asked==="acting"||asked==="deputy"||asked==="director"?asked:"director";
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
 settings:[{label:["Hospital settings (facility)","Paramètres de l’hôpital (établissement)"],href:screenPath("M29-S01"),module:"M29"},{label:["Price list","Tarifs"],href:screenPath("M19-S08"),module:"M19"}],
};
const rowOf=(rows:FlatRow[],key:string)=>rows.find(r=>r.indicatorKey===key&&r.breakdown==="");
const num=(r:FlatRow|undefined)=>r&&r.status==="OBSERVED"&&r.value!==""&&Number.isFinite(Number(r.value))?Number(r.value):null;
const bucketsOf=(rows:FlatRow[],key:string,dim:string)=>rows.filter(r=>r.indicatorKey===key&&r.status==="OBSERVED"&&Object.keys(r.dims).length===1&&r.dims[dim]!==undefined);

type Incident={incidentId:string;category:string;severity:string;harm:string|null;description:string;occurredAt:string;reportedAt:string;status:string;place:string|null};
function useIncidents(on:boolean){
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
 },[on]);
 return rows;
}

/** A list of the director governance service (operations-core V610). The service checks gov:read; a refusal keeps the drawn "Not connected" table. */
type GovRow=Record<string,unknown>;
function useGovList(path:"complaints"|"actions"|"budgets",on:boolean){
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
 },[path,on]);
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
function useRead<T>(url:string,on:boolean,pick:(b:unknown)=>T|null){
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
 },[url,on]);
 return v;
}
type DRow=Record<string,unknown>;
const listOf=(b:unknown):DRow[]|null=>Array.isArray(b)?b as DRow[]:b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?(b as {items:DRow[]}).items:null;
const totalOf=(b:unknown):number|null=>b&&typeof b==="object"&&typeof (b as {total?:unknown}).total==="number"?(b as {total:number}).total:null;
const nOf=(v:unknown)=>typeof v==="number"?v:typeof v==="string"&&v!==""&&Number.isFinite(Number(v))?Number(v):0;
/** Closed cashier shifts grouped by the day they closed: received = counted cash less the opening float (M19 shifts). */
export function closingsByDay(rows:DRow[]):{day:string;currency:string;received:number;variance:number}[]{
 const m=new Map<string,{day:string;currency:string;received:number;variance:number}>();
 for(const r of rows){const at=String(r.closedAt??r.submittedAt??"");if(!at)continue;const day=at.slice(0,10),cur=String(r.currency??"");
  const k=day+"|"+cur;const e=m.get(k)??{day,currency:cur,received:0,variance:0};
  e.received+=nOf(r.countedCashMinor)-nOf(r.openingFloatMinor);e.variance+=nOf(r.varianceMinor);m.set(k,e);}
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
 const incidents=useIncidents(view==="quality");
 const staffCount=useStaffCount(view==="staff");
 const complaints=useGovList("complaints",view==="quality");
 const audit=useAuditLatest(view==="quality");
 const budgets=useRead("/api/operations/proxy/M21/procurement/office/budgets",view==="money",listOf);
 const orders=useRead("/api/operations/proxy/M21/procurement/office/orders?limit=100",view==="supplies",listOf);
 const statements=useRead("/api/operations/proxy/M21/procurement/office/supplier-statements?limit=100",view==="money",listOf);
 const supPaid=useRead("/api/operations/proxy/M21/procurement/office/supplier-payments?limit=100",view==="money",listOf);
 const cashBank=useRead("/api/billing-and-cashier/proxy/ledger/cash-and-bank",view==="money",listOf);
 const closings=useRead("/api/billing-and-cashier/proxy/shifts?status=CLOSED",view==="money",listOf);
 const belowPar=useRead("/api/operations/proxy/M22/stores/office/par-levels?limit=100",view==="supplies",b=>listOf(b)?.filter(r=>nOf(r.toTopUp)>0&&r.active!==false)??null);
 const people=useRead("/api/hr/proxy/staff-directory",view==="supplies",b=>{const l=listOf(b);if(!l)return null;const m=new Map<string,string>();
  for(const r of l){const u=String(r.user_ref??""),n=String(r.display_name??"");if(u&&n)m.set(u,n);}return m;});
 const onDuty=useRead("/api/hr/proxy/on-duty/now",view==="staff",b=>b&&typeof b==="object"&&typeof (b as {onDuty?:unknown}).onDuty==="number"?(b as {onDuty:number}).onDuty:null);
 const vacant=useRead("/api/hr/proxy/establishment",view==="staff",b=>b&&typeof b==="object"&&typeof (b as {vacantTotal?:unknown}).vacantTotal==="number"?(b as {vacantTotal:number}).vacantTotal:null);
 const onLeave=useRead("/api/hr/proxy/leave-requests?status=APPROVED&size=100",view==="staff",b=>{const l=listOf(b);if(!l)return null;const d=new Date().toISOString().slice(0,10);
  return l.filter(r=>String(r.from_date??"")<=d&&String(r.to_date??"")>=d).length;});
 const actions=useGovList("actions",view==="followup");
 /* Approvals inbox (operations-core GET /governance/approvals-inbox via /api/operations/approvals-inbox): items the director may decide, never their own. */
 const inbox=useRead("/api/operations/approvals-inbox",view==="home"||view==="approvals",b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?{items:(b as {items:DRow[]}).items,unavailable:Array.isArray((b as {unavailable?:unknown}).unavailable)?(b as {unavailable:string[]}).unavailable:[]}:null);
 /* Emergency (break-glass) accesses and their review status (identity deployable via /api/identity-and-access/emergency-access-overview). */
 const emergency=useRead("/api/identity-and-access/emergency-access-overview",view==="quality",b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)?{items:(b as {items:DRow[]}).items,pending:nOf((b as DRow).pendingReview),overdue:nOf((b as DRow).overdue)}:null);
 /* Hospital settings: the two-signature limit (0 = off) and the price list in force, read-only. */
 const twoSig=useRead("/api/operations/proxy/governance/approvals-policy",view==="settings",b=>b&&typeof b==="object"&&typeof (b as {twoSignaturesAboveMinor?:unknown}).twoSignaturesAboveMinor==="number"?(b as {twoSignaturesAboveMinor:number}).twoSignaturesAboveMinor:null);
 const fees=useRead("/api/billing-and-cashier/proxy/director-fees",view==="settings",listOf);
 const amt=(v:unknown,cur:unknown)=>moneyOf(v,cur,L==="fr"?"fr":"en");
 /* The module screen where an inbox item is decided; nothing when that module's screen is not open to this facility. */
 const OWNER:Record<string,string>={REQUISITION:"M21-S03",STOCK_REQUEST:"M22-S03",DISCOUNT:"M19-S03",DEPOSIT_REFUND:"M19-S06",LEAVE:"M24-S04",PAYROLL_RUN:"M24-S06"};
 const ownerScreen=(x:DRow)=>{const sc=OWNER[String(x.kind??"")];return sc&&allowedModule(sc.slice(0,3))?screenPath(sc):null;};
 const stageLabel=(st:unknown)=>st==="FIRST_SIGNATURE"?tr("First signature","Première signature"):st==="SECOND_SIGNATURE"?tr("Second signature","Seconde signature"):tr("Waiting","En attente");
 const inboxRows=(l:DRow[])=>l.map((x,i)=>({key:String(x.source??"")+String(x.id??i),cells:[<><b>{String(x.title??"")}</b><small>{String(x.source??"")}</small></>,
  <span key="a" className="tnum">{x.amountMinor==null?"—":amt(x.amountMinor,x.currency)}</span>,<span key="w">{x.who==null?"—":String(x.who)}</span>,<Pill key="s" tone="warn">{stageLabel(x.stage)}</Pill>,(h=>h?<Btn key="d" icon={Signature} label={tr("Decide","Décider")} href={h}/>:"")(ownerScreen(x))]}));
 const inboxBody=(cols:string[])=>inbox===null?<Busy/>:inbox==="denied"||inbox==="unavailable"?<NcTable cols={cols} why={tr("The approvals inbox could not be read.","La boîte d’approbations n’a pas pu être lue.")}/>:<>
  {inbox.items.length>0?<Table cols={cols} rows={inboxRows(inbox.items)}/>:<Empty>{tr("Nothing is waiting for your decision.","Rien n’attend votre décision.")}</Empty>}
  {inbox.unavailable.length>0&&<NotConnected why={tr("Not read just now: ","Non lu pour l’instant : ")+inbox.unavailable.join(", ")}/>}</>;

 const allowedModule=(m?:string)=>!m||isNavigableStatus(state.statuses[m]);
 const links=(v:View)=>(LINKS[v]??[]).filter(l=>allowedModule(l.module));
 /* Not drawn as a card: the screens that hold this work today are named in the drawing's own footnote style, one line under the page. */
 const linksCard=(v:View)=>{const ls=links(v);return ls.length===0?null:<p className="fnote" id={"dr-links-"+v}>{tr("Done today on: ","Se fait aujourd’hui sur : ")}
  {ls.map((l,i)=><span key={l.href}>{i>0?" · ":""}<a href={l.href}>{l.label[L==="fr"?1:0]}</a></span>)}</p>;};
 /* Count chips of a list with no service: the drawn chip without a count (a dash in a pill reads as broken; a zero would be a false figure). */
 const ncChips=(label:string,items:{id:string;label:string}[])=><div className="cx-chips" role="group" aria-label={label}>{items.map(c=><button key={c.id} type="button" aria-pressed={chip===c.id} onClick={()=>setChip(c.id)}>{c.label}</button>)}</div>;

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
 const F=(k:string,label:string,type:Field["type"]="text",req=false,options?:[string,string][]):Field=>({k,label,type,req,options});

 /* ---------- the drawn forms (15) ---------- */
 const off=(en:string,fr:string)=>tr(en,fr);
 const noApprovals=off("No approvals service gathers the requests that need the director yet, so a decision cannot be saved here.","Aucun service d’approbations ne rassemble encore les demandes qui exigent le directeur : une décision ne peut pas être enregistrée ici.");
 const SPEC:Record<string,()=>FormSpec>={
  approve:()=>({title:tr("Approve","Approuver"),submit:tr("Approve","Approuver"),off:noApprovals,fields:[F("note",tr("Note (optional)","Note"),"textarea")]}),
  refuse:()=>({title:tr("Refuse","Refuser"),submit:tr("Save","Enregistrer"),off:noApprovals,fields:[F("why",tr("Reason","Motif"),"textarea",true)]}),
  ask:()=>({title:tr("Ask for more information","Demander un complément"),submit:tr("Save","Enregistrer"),off:noApprovals,fields:[F("q",tr("What you need","Ce qu’il faut"),"textarea",true)]}),
  action:()=>({title:tr("New action","Nouvelle action"),submit:tr("Save","Enregistrer"),off:off("Actions given by the director have no service yet.","Les actions confiées par le directeur n’ont pas encore de service."),fields:[F("text",tr("What to do","Quoi faire"),"text",true),F("owner",tr("Who","Qui"),"text",true),F("due",tr("By when","Échéance"),"date",true)]}),
  markDone:()=>({title:tr("Mark done","Marquer fait"),submit:tr("Save","Enregistrer"),off:off("Actions given by the director have no service yet.","Les actions confiées par le directeur n’ont pas encore de service."),fields:[F("note",tr("What was done","Ce qui a été fait"),"textarea",true)]}),
  incident:()=>({title:tr("Report an incident","Signaler un incident"),submit:tr("Save","Enregistrer"),off:off("An incident is reported with its category, harm and place on the incident screen of the care units; this short form has no service.","Un incident se déclare avec sa catégorie, son dommage et son lieu sur l’écran des incidents des unités de soins ; ce formulaire court n’a pas de service."),
   fields:[F("title",tr("In one line","En une ligne"),"text",true),F("level",tr("Level","Gravité"),"select",true,[["near",tr("Near miss","Quasi-incident")],["minor",tr("Minor","Mineur")],["moderate",tr("Moderate","Modéré")],["serious",tr("Serious","Grave")]]),
    F("dept",tr("Department","Service"),"select",true,[["OPD",tr("Outpatients","Consultations externes")],["ED",tr("Emergency","Urgences")],["WRD",tr("Wards","Hospitalisation")],["THR",tr("Theatre","Bloc opératoire")],["MAT",tr("Maternity","Maternité")],["LAB",tr("Laboratory","Laboratoire")],["IMG",tr("Imaging","Imagerie")],["PHA",tr("Pharmacy","Pharmacie")]]),F("notes",tr("What happened","Faits"),"textarea",true)]}),
  review:()=>({title:tr("Review emergency access","Revoir l’accès d’urgence"),submit:tr("Save","Enregistrer"),off:off("Emergency accesses are reviewed on the access review screen.","Les accès d’urgence se revoient sur l’écran de revue des accès."),link:{href:screenPath("M33-S07"),label:tr("Open the access review","Ouvrir la revue des accès")},fields:[F("v",tr("Finding","Conclusion"),"select",true,[["ok",tr("Justified","Justifié")],["no",tr("Not justified","Non justifié")]]),F("n",tr("Note","Note"),"textarea")]}),
  message:()=>({title:tr("New announcement","Nouvelle annonce"),submit:tr("Send","Envoyer"),off:off("Announcements to staff have no service yet.","Les annonces au personnel n’ont pas encore de service."),fields:[F("title",tr("Title","Titre"),"text",true),F("text",tr("Message","Message"),"textarea",true),F("to",tr("To","À"),"select",true,[["all",tr("All staff","Tout le personnel")],["OPD",tr("Outpatients","Consultations externes")],["ED",tr("Emergency","Urgences")],["WRD",tr("Wards","Hospitalisation")],["THR",tr("Theatre","Bloc opératoire")],["MAT",tr("Maternity","Maternité")],["LAB",tr("Laboratory","Laboratoire")],["IMG",tr("Imaging","Imagerie")],["PHA",tr("Pharmacy","Pharmacie")]])]}),
  delegate:()=>({title:tr("Name an acting director","Désigner un intérimaire"),submit:tr("Save","Enregistrer"),off:off("Naming an acting director has no service yet.","La désignation d’un directeur par intérim n’a pas encore de service."),fields:[F("who",tr("Person","Personne"),"select",true,[]),F("from",tr("From","Du"),"date",true),F("to",tr("To","Au"),"date",true)]}),
  entry:()=>({title:tr("Record an entry","Saisir une écriture"),submit:tr("Save","Enregistrer"),off:off("The director’s own account of money advanced or paid back has no service yet.","Le compte propre du directeur (argent avancé ou rendu) n’a pas encore de service."),fields:[F("date",tr("Date","Date"),"date",true),F("kind",tr("Kind","Type"),"select",true,[["adv",tr("Advance to director","Avance au directeur")],["back",tr("Paid back by director","Remboursement par le directeur")],["paid",tr("Paid by director for hospital","Payé par le directeur pour l’hôpital")],["rep",tr("Repaid to director","Remboursé au directeur")]]),F("amount",inCurrency(tr("Amount ({currency})","Montant ({currency})")),"number",true),F("purpose",tr("Purpose","Objet"),"textarea",true),F("proof",tr("Proof","Justificatif"))]}),
  head:()=>({title:tr("Change head of department","Changer de responsable"),submit:tr("Save","Enregistrer"),off:off("Heads of department are held by HR; they cannot be changed from here yet.","Les chefs de service sont tenus par les RH ; ils ne peuvent pas encore être changés d’ici."),fields:[F("head",tr("New head","Nouveau responsable"),"text",true)]}),
  assign:()=>({title:tr("Assign","Confier"),submit:tr("Save","Enregistrer"),off:off("Following up an incident has no service for the director yet.","Le suivi d’un incident n’a pas encore de service pour le directeur."),fields:[F("owner",tr("Who follows it up","Qui suit"),"text",true)]}),
  correct:()=>({title:tr("Correct details","Corriger"),submit:tr("Save","Enregistrer"),off:off("The director’s own account has no service yet.","Le compte propre du directeur n’a pas encore de service."),fields:[F("date",tr("Date","Date"),"date",true),F("kind",tr("Kind","Type"),"select",true,[["adv",tr("Advance to director","Avance au directeur")],["back",tr("Paid back by director","Remboursement par le directeur")],["paid",tr("Paid by director for hospital","Payé par le directeur pour l’hôpital")],["rep",tr("Repaid to director","Remboursé au directeur")]]),F("amount",inCurrency(tr("Amount ({currency})","Montant ({currency})")),"number",true),F("purpose",tr("Purpose","Objet"),"textarea",true),F("proof",tr("Proof","Justificatif")),F("why",tr("Reason for the correction","Motif de la correction"),"textarea",true)]}),
  attach:()=>({title:tr("Attach a file","Joindre un fichier"),submit:tr("Attach","Joindre"),off:off("The director’s own account has no service yet, so no file can be stored.","Le compte propre du directeur n’a pas encore de service : aucun fichier ne peut être conservé."),fields:[F("file",tr("File","Fichier"),"file",true)]}),
  confirm:()=>({title:tr("Confirm","Confirmer"),submit:tr("Confirm","Confirmer"),off:off("The director’s own account has no service yet, so a second person cannot confirm an entry.","Le compte propre du directeur n’a pas encore de service : une seconde personne ne peut pas confirmer une écriture."),fields:[F("ok",tr("I have checked this","J’ai vérifié"),"checkbox")]}),
  askStores:()=>({title:tr("New action","Nouvelle action"),submit:tr("Save","Enregistrer"),off:off("Actions given by the director have no service yet.","Les actions confiées par le directeur n’ont pas encore de service."),fields:[F("text",tr("What to do","Quoi faire"),"text",true),F("owner",tr("Who","Qui"),"text",true),F("due",tr("By when","Échéance"),"date",true)]}),
 };
 const form_=(id:keyof typeof SPEC)=>()=>openForm(SPEC[id]());
 const dialog=(title:string,body:ReactNode)=>setDlg({title,body});

 /* ---------- documents (letterhead; only figures the service sent) ---------- */
 const figureDoc=(title:string,rows:FlatRow[],area?:StatArea)=>doc(title,<DocTable head={[tr("Item","Élément"),tr("Value","Valeur")]} rows={rows.filter(r=>r.breakdown===""&&(!area||r.area===area)&&r.status!=="NOT_CAPTURED").map(r=>[r.indicator,displayValue(r,L)])}/>);

 /* ---------- My work ---------- */
 const bars=bucketsOf(monRows,"outpatient.consultations_completed","clinic").map(r=>[r.dims.clinic,num(r)??0] as [string,number]).sort((a,b)=>b[1]-a[1]);
 const monthState=areaState(month,"outpatient");
 const nextApproval=links("approvals")[0];
 const home=<>
  {role==="acting"&&<Banner icon={ShieldAlert} title={tr("No delegation","Aucune délégation")}>{tr("You can read, not decide, until the director names you.","Lecture seule tant que le directeur ne vous a pas désigné.")}</Banner>}
  <div className="hero">
   <div className="greet"><span>{tr("Welcome back,","Bon retour,")}</span><b>{state.user??PAGE.home[L]}</b><span>{TITLE[role][L==="fr"?1:0]} · {today?today.split("-").reverse().join("/"):""}</span></div>
   {nextApproval?<Btn primary icon={Play} label={tr("Next approval","Approbation suivante")} href={nextApproval.href}/>:<Btn primary icon={Play} label={tr("Next approval","Approbation suivante")} onClick={()=>go("approvals")}/>}
   <Btn icon={Megaphone} label={tr("Announce to staff","Informer le personnel")} onClick={()=>go("announce")}/>
   <Btn icon={FileText} label={tr("Daily report","Rapport du jour")} onClick={()=>go("reports")}/>
  </div>
  <Kpis items={[
   inbox!==null&&inbox!=="denied"&&inbox!=="unavailable"?{label:tr("Waiting for you","En attente de vous"),value:String(inbox.items.length),icon:Signature,go:()=>go("approvals")}:{label:tr("Waiting for you","En attente de vous"),value:"—",icon:Signature,tone:"off",hint:tr("Not connected","Non relié"),go:()=>go("approvals")},
   ...shown([kpi(day,dayRows,"finance","finance.collected_amount",tr("Cash received today","Encaissements du jour"),Wallet,{go:()=>go("money")})]),
   ...shown([kpi(day,dayRows,"inpatient","inpatient.current_inpatients",tr("Beds occupied","Lits occupés"),BedDouble,{go:()=>go("activity"),hint:(()=>{const b=rowOf(dayRows,"inpatient.beds_in_service");return b?"/ "+displayValue(b,L):undefined;})()})]),
   {label:tr("Open safety matters","Incidents ouverts"),value:"—",icon:ShieldAlert,tone:"off",hint:tr("Not connected","Non relié"),go:()=>go("quality")},
  ]}/>
  <div className="home2"><div>
   <Card title={tr("Waiting for your decision","Votre décision")} id="dr-wait" extra={<Btn icon={Eye} label={tr("View all","Tout voir")} onClick={()=>go("approvals")}/>}>
    {inboxBody([tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""])}</Card>
   {monthState.kind!=="hide"&&<Card title={tr("Patients by department this month","Patients par service ce mois-ci")} id="dr-dept">
    {monthState.kind==="loading"?<Busy/>:monthState.kind==="fail"?<StateMessage kind={monthState.off?"unavailable":"error"} message={monthState.text} lang={L} onRetry={monthState.off?undefined:month.reload} retryLabel={tr("Try again","Réessayer")}/>:<Bars items={bars} empty={tr("No figure for this period.","Aucun chiffre pour cette période.")}/>}</Card>}
  </div><div>
   <Card title={tr("Needs attention","À traiter")} id="dr-attn">
    {day.loading?<Busy/>:quality>0?<Alerts label={tr("Needs attention","À traiter")}><CriticalAlert id="stat-attention" title={tr(quality+" records need attention in the statistics areas",quality+" dossiers à vérifier dans les domaines de statistiques")} href={isNavigableStatus(state.statuses.M28)?screenPath("M28-S23"):undefined} actionLabel={tr("Open","Ouvrir")}/></Alerts>:<Empty>{tr("Nothing needs attention.","Rien à traiter.")}</Empty>}
    <NotConnected why={tr("Stock below the agreed level, overdue actions and open complaints are not listed: no service holds them.","Le stock sous le seuil, les actions en retard et les réclamations ouvertes ne sont pas listés : aucun service ne les détient.")}/></Card>
   <Card title={tr("Money, last 5 days","Trésorerie, 5 jours")} id="dr-money5"><NotConnected why={tr("A day-by-day money figure is not connected yet. The totals for the period are on the Money screen.","Le chiffre jour par jour n’est pas encore relié. Les totaux de la période sont sur l’écran Argent.")}/></Card>
  </div></div></>;

 /* ---------- Approvals ---------- */
 const approvalCols=[tr("Request","Demande"),tr("Amount","Montant"),tr("Asked by","Par"),tr("State","État"),""];
 const approvals=key?<>
  <Crumb items={[{label:PAGE.approvals[L],go:()=>go("approvals")}]} current={key}/>
  <Head icon={Signature} title={key} sub="—"><Btn primary icon={Check} label={tr("Approve","Approuver")} onClick={form_("approve")}/><Btn icon={X} label={tr("Refuse","Refuser")} onClick={form_("refuse")}/><Btn icon={MessageCircleQuestion} label={tr("Ask for more","Demander un complément")} onClick={form_("ask")}/><Btn icon={Printer} label={tr("Print","Imprimer")} why={noApprovals}/></Head>
  <div className="home2"><div><Card title={tr("Request","Demande")} id="ap-req"><NotConnected why={noApprovals}/></Card></div><div><Card title={tr("History","Historique")} id="ap-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[]}/></Card><Card title={tr("Attachments","Pièces jointes")} id="ap-a"><Empty>{tr("No file.","Aucun fichier.")}</Empty></Card></div></div></>
  :<>
  <Head icon={Signature} title={PAGE.approvals[L]} sub={tr("Everything that needs the director. Nobody approves their own request.","Tout ce qui exige le directeur. Personne n’approuve sa propre demande.")}/>
  <div className="cx-card">{ncChips(PAGE.approvals[L],[{id:"all",label:tr("All","Tous")},{id:"wait",label:tr("Waiting","En attente")},{id:"ok",label:tr("Approved","Approuvé")}])}
   <div className="cx-bar fil"><label className="cx-search"><Search aria-hidden="true"/><input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} disabled/></label><label className="fsel">{tr("Sort","Trier")}<select disabled><option>{tr("As listed","Ordre initial")}</option><option>{tr("By name","Par nom")}</option></select></label><span className="cx-count">0 / 0</span></div>
   {inboxBody(approvalCols)}</div>
  <ListTools><Btn icon={Download} label={tr("Export","Exporter")} why={noApprovals}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} why={noApprovals}/></ListTools>
  {linksCard("approvals")}</>;

 /* ---------- Money ---------- */
 const byDept=perRows.filter(r=>r.indicatorKey==="finance.charges_by_department"&&r.status==="OBSERVED"&&r.breakdown!=="");
 const moneyKpi=(k:Kpi|null,body?:ReactNode):Kpi|null=>k?{...k,go:()=>dialog(k.label,body??<Kv rows={[[tr("Figure","Chiffre"),k.value]]}/>)}:null;
 const ncKpi=(label:string,icon:LucideIcon):Kpi=>({label,value:"—",icon,tone:"off",hint:tr("Not connected","Non relié"),go:()=>dialog(label,<NotConnected why={tr("No service holds this figure yet.","Aucun service ne détient encore ce chiffre.")}/>)});
 const money=key?<>
  <Crumb items={[{label:PAGE.money[L],go:()=>go("money")}]} current={key}/>
  <Head icon={Wallet} title={tr("Closing of ","Clôture du ")+key} sub={tr("Counted by the cashier, checked by finance.","Compté par la caisse, contrôlé par la finance.")}><Btn icon={Printer} label={tr("Print","Imprimer")} why={ncWhy}/></Head>
  <Card title={tr("Figures","Chiffres")} id="mo-fig"><NotConnected why={tr("Daily closings are not connected: the cashier’s closing is not published to this screen.","Les clôtures journalières ne sont pas reliées : la clôture de la caisse n’est pas publiée à cet écran.")}/></Card></>
  :<>
  <Head icon={Wallet} title={PAGE.money[L]} sub={tr("Takings, spending, debts and budget. Read only here; the cashier and finance record it.","Recettes, dépenses, créances. Lecture seule ici ; la caisse et la finance les enregistrent.")}><Btn icon={Printer} label={tr("Monthly finance summary","Synthèse financière")} onClick={()=>figureDoc(tr("Finance summary","Synthèse financière"),perRows,"finance")} disabled={!perRows.length}/></Head>
  {periodBar}{retryBar(period)}
  <Kpis items={[...shown([moneyKpi(kpi(period,perRows,"finance","finance.collected_amount",choice.preset==="thisMonth"?tr("Revenue this month","Recettes du mois"):tr("Revenue this period","Recettes de la période"),Wallet)),moneyKpi(kpi(period,perRows,"finance","finance.invoiced_amount",tr("Invoiced","Facturé"),FileText)),
   moneyKpi(kpi(period,perRows,"finance","finance.outstanding_payer_amount",tr("Owed by insurers","Dû par les assureurs"),Clock,{tone:"warn"})),moneyKpi(kpi(period,perRows,"finance","finance.outstanding_patient_amount",tr("Owed by patients","Dû par les patients"),Users,{tone:"warn"}))]),
   (cashBankFigure(cashBank)?{label:tr("Cash and bank","Caisse et banque"),value:cashBankFigure(cashBank)!,icon:Banknote,hint:tr("Ledger balance of the cash and bank accounts","Solde comptable des comptes de caisse et de banque")}:ncKpi(tr("Cash and bank","Caisse et banque"),Banknote)),(owedToSuppliers(statements,supPaid)?{label:tr("Owed to suppliers","Dû aux fournisseurs"),value:owedToSuppliers(statements,supPaid)!,icon:PackageOpen,tone:"warn",hint:tr("Supplier invoices less payments recorded","Factures fournisseurs moins paiements enregistrés")}:ncKpi(tr("Owed to suppliers","Dû aux fournisseurs"),PackageOpen))]}/>
  <Card title={tr("Daily closings","Clôtures journalières")} id="mo-close">{closings===null?<Busy/>:Array.isArray(closings)?(closings.length===0?<Empty>{tr("No closed till.","Aucune caisse clôturée.")}</Empty>
   :<Table cols={[tr("Day","Jour"),tr("Received","Encaissé"),tr("Paid out","Décaissé"),tr("Net","Solde"),""]} rows={closingsByDay(closings).map(c=>({key:c.day+c.currency,cells:[c.day,<span key="r" className="tnum">{moneyOf(c.received,c.currency,L==="fr"?"fr":"en")}</span>,"—",<span key="n" className="tnum">{moneyOf(c.received,c.currency,L==="fr"?"fr":"en")}</span>,c.variance!==0?<Pill key="v" tone="warn">{tr("Variance","Écart")}</Pill>:""]}))}/>)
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
 const departments=key?<>
  <Crumb items={[{label:PAGE.departments[L],go:()=>go("departments")}]} current={key}/>
  <Head icon={Building2} title={key} sub="—"><Btn primary icon={Plus} label={tr("Give an action","Confier une action")} onClick={form_("action")}/><Btn icon={Pencil} label={tr("Change head","Changer de responsable")} onClick={form_("head")}/></Head>
  <Card title={tr("This month","Ce mois")} id="de-m"><NotConnected why={ncWhy}/></Card>
  <Card title={tr("Incidents","Incidents")} id="de-i"><NcTable cols={[tr("Incident","Incident"),tr("State","État"),""]} why={ncWhy}/></Card>
  <Card title={tr("History","Historique")} id="de-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[]}/></Card></>
  :<>
  <Head icon={Building2} title={PAGE.departments[L]} sub={tr("Head, activity and open matters.","Responsable, activité et dossiers ouverts.")}/>
  {periodBar}
  <Card title={PAGE.departments[L]} id="dr-deps"><p className="note">{tr("One row per ward and per clinic. Staff and revenue by department are not in the statistics service.","Une ligne par unité de soins et par consultation. Le personnel et les recettes par service ne sont pas dans le service de statistiques.")}</p>
   <DepartmentActivity rows={perRows} states={period.states} onRetry={period.retry}/></Card>
  <ListTools><Btn icon={Download} label={tr("Export","Exporter")} why={tr("Use Export on the statistics table.","Utilisez Exporter sur le tableau de statistiques.")}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} onClick={()=>figureDoc(tr("Departments","Services"),perRows)} disabled={!perRows.length}/></ListTools></>;

 /* ---------- Staff ---------- */
 const staffKpi=(label:string,icon:LucideIcon,tone?:Kpi["tone"]):Kpi=>({label,value:"—",icon,tone:"off",hint:tr("Not connected","Non relié"),go:()=>dialog(label,<NotConnected why={tr("Staff figures are not published to the statistics service. The staff records and roster screens hold the people.","Les chiffres du personnel ne sont pas publiés au service de statistiques. Les écrans des dossiers et du planning détiennent les personnes.")}/>)});
 const staff=<>
  <Head icon={Users} title={PAGE.staff[L]} sub={tr("Numbers only; the staff files are with HR.","Effectifs ; les dossiers sont aux RH.")}><Btn icon={Printer} label={tr("Staff summary","Synthèse du personnel")} why={ncWhy}/></Head>
  <Kpis items={[typeof staffCount==="number"?{label:tr("Employed","Employés"),value:String(staffCount),icon:Users,hint:tr("Active in the staff register","Actifs au registre du personnel")}:staffKpi(tr("Employed","Employés"),Users),(typeof onDuty==="number"?{label:tr("On duty now","En service"),value:String(onDuty),icon:Clock,hint:tr("Clocked in, not yet out","Pointés, pas encore sortis")}:staffKpi(tr("On duty now","En service"),Clock)),(typeof onLeave==="number"?{label:tr("On leave today","En congé"),value:String(onLeave),icon:UserCog,hint:tr("Approved leave covering today","Congés approuvés couvrant aujourd’hui")}:staffKpi(tr("On leave today","En congé"),UserCog)),(typeof vacant==="number"?{label:tr("Posts vacant","Postes vacants"),value:String(vacant),icon:UserPlus,tone:vacant>0?"warn":undefined,hint:tr("Approved headcount less active staff","Effectif approuvé moins personnel actif")}:staffKpi(tr("Posts vacant","Postes vacants"),UserPlus))]}/>
  <Grid n={3}>{[[tr("By department","Par service")],[tr("Expiring in 90 days","Expire sous 90 jours")],[tr("Absence this month","Absences")]].map(([t0])=><Card key={t0} title={t0} id={"st-"+t0}><NotConnected why={ncWhy}/></Card>)}</Grid>
  <PeopleFrame profile="director"><DecisionsCard/></PeopleFrame>
  {linksCard("staff")}</>;

 /* ---------- Supplies ---------- */
 const supplies=<>
  <Head icon={PackageOpen} title={PAGE.supplies[L]} sub={tr("What is short and what was ordered.","Ce qui manque et ce qui est commandé.")}/>
  <Card title={tr("Below the agreed level","Sous le seuil")} id="su-low">{belowPar===null?<Busy/>:Array.isArray(belowPar)?(belowPar.length===0?<Empty>{tr("Nothing below the agreed level.","Rien sous le seuil.")}</Empty>
   :<Table cols={[tr("Item","Article"),tr("Left","Reste"),tr("Level","Seuil"),""]} rows={belowPar.map(r=>({key:String(r.parId),cells:[<><b>{String(r.title??r.sku??"")}</b><small>{String(r.unitCode??"")}</small></>,<span key="l" className="tnum">{String(r.cupboardQuantity??"")}</span>,<span key="p" className="tnum">{String(r.parQuantity??"")}</span>,<Pill key="w" tone="warn">{tr("Below","Sous")}</Pill>]}))}/>)
   :<NcTable cols={[tr("Item","Article"),tr("Left","Reste"),tr("Level","Seuil"),""]} why={tr("Not connected: the items below the agreed level are not published here. The stores hold them.","Non relié : les articles sous le seuil ne sont pas publiés ici. Les stocks les détiennent.")}/>}
   <Row><Btn icon={Send} label={tr("Ask stores","Demander au magasin")} onClick={form_("askStores")}/></Row></Card>
  <Card title={tr("Purchases","Achats")} id="su-buy">{orders===null?<Busy/>:Array.isArray(orders)&&orders.length>0?<Table cols={approvalCols} rows={orders.slice(0,20).map((r,i)=>({key:String(r.itemId??i),cells:[<><b>{String(r.purchaseRef??"")}</b><small>{String(r.supplierTitle??r.supplierRef??"")}</small></>,<span key="a" className="tnum">{amt(r.orderAmountMinor??r.amountMinor,r.currency)}</span>,<span key="b" className="tnum">{(people instanceof Map?people.get(String(r.askedBy??"")):undefined)??(String(r.askedBy??"").slice(0,8)||"—")}</span>,<Pill key="s" tone="warn">{String(r.orderState??r.state??"")}</Pill>,""]}))}/>:Array.isArray(orders)?<Empty>{tr("No purchase order.","Aucun bon de commande.")}</Empty>:<NcTable cols={approvalCols} why={noApprovals}/>}</Card>
  {linksCard("supplies")}</>;

 /* ---------- Quality and safety ---------- */
 const incRows=Array.isArray(incidents)?incidents:[];
 const one=key&&Array.isArray(incidents)?incidents.find(i=>i.incidentId===key):null;
 const qualityV=key?<>
  <Crumb items={[{label:PAGE.quality[L],go:()=>go("quality")}]} current={one?one.incidentId.slice(0,8):key}/>
  <Head icon={ShieldAlert} title={one?one.description.slice(0,80):key} sub={one?one.severity+" · "+showTime(one.occurredAt):"—"}>
   {one&&<Pill tone={one.status==="OPEN"||one.status==="REPORTED"?"warn":"ok"}>{one.status}</Pill>}
   <Btn icon={UserCog} label={tr("Assign","Confier")} onClick={form_("assign")}/><Btn primary icon={Check} label={tr("Close incident","Clore")} why={tr("Closing an incident is done on the incident review screen of the care units.","La clôture d’un incident se fait sur l’écran de revue des incidents des unités de soins.")}/><Btn icon={Printer} label={tr("Print","Imprimer")} disabled={!one} onClick={()=>one&&doc(tr("Incident report","Fiche d’incident"),<DocTable head={[tr("Item","Élément"),tr("Detail","Détail")]} rows={[[tr("Incident","Incident"),one.description],[tr("Category","Catégorie"),one.category],[tr("Severity","Gravité"),one.severity],[tr("Place","Lieu"),one.place??"—"]]}/>)}/></Head>
  <Card title={tr("Details","Détails")} id="qu-d">{one?<Kv rows={[[tr("Category","Catégorie"),one.category],[tr("Severity","Gravité"),one.severity],[tr("Harm","Dommage"),one.harm??"—"],[tr("Place","Lieu"),one.place??"—"],[tr("What happened","Faits"),one.description]]}/>:<Empty>{tr("This incident is not in the list read.","Cet incident n’est pas dans la liste lue.")}</Empty>}</Card>
  <Card title={tr("History","Historique")} id="qu-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={one?[{key:"r",what:tr("Reported","Signalé"),meta:showTime(one.reportedAt)}]:[]}/></Card></>
  :<>
  <Head icon={ShieldAlert} title={PAGE.quality[L]} sub={tr("Incidents, complaints and every emergency access to a record.","Incidents, réclamations et accès d’urgence.")}><Btn primary icon={Plus} label={tr("Report an incident","Signaler un incident")} onClick={form_("incident")}/></Head>
  <Card title={tr("Incidents","Incidents")} id="qu-inc">{incidents===null?<Busy/>:incidents==="denied"?<StateMessage kind="denied" message={tr("You do not have access to the incident list.","Vous n’avez pas accès à la liste des incidents.")} lang={L}/>:incidents==="unavailable"?<StateMessage kind="unavailable" message={tr("The incident list could not be read.","La liste des incidents n’a pas pu être lue.")} lang={L}/>
   :incRows.length===0?<Empty>{tr("No incident reported.","Aucun incident signalé.")}</Empty>
   :<Table cols={[tr("Incident","Incident"),tr("Level","Gravité"),tr("State","État"),""]} rows={incRows.map(i=>({key:i.incidentId,cells:[<><b>{i.description.slice(0,90)}</b><small>{showTime(i.occurredAt)}</small></>,i.severity,<Pill key="s" tone={i.status==="OPEN"||i.status==="REPORTED"?"warn":"ok"}>{i.status}</Pill>,<Btn key="o" icon={Eye} label={tr("Open","Ouvrir")} onClick={()=>go("quality",i.incidentId)}/>]}))}/>}</Card>
  <Card title={tr("Complaints","Réclamations")} id="qu-cpl">{Array.isArray(complaints)?(complaints.length===0?<Empty>{tr("No complaint registered.","Aucune réclamation enregistrée.")}</Empty>:<Table cols={[tr("Complaint","Réclamation"),tr("State","État"),""]} rows={complaints.map(c=>({key:String(c.complaintId),cells:[<><b>{String(c.subject??"")}</b><small>{String(c.code??"")} · {showTime(String(c.createdAt??""))}</small></>,<Pill key="s" tone={c.state==="CLOSED"?"ok":"warn"}>{String(c.state)}</Pill>,""]}))}/>):complaints===null?<Busy/>:<NcTable cols={[tr("Complaint","Réclamation"),tr("State","État"),""]} why={ncWhy}/>}</Card>
  <Card title={tr("Emergency access to records","Accès d’urgence aux dossiers")} id="qu-acc">{emergency===null?<Busy/>:emergency==="denied"||emergency==="unavailable"?<NcTable cols={[tr("Who","Qui"),tr("Record","Dossier"),tr("Reason","Motif"),tr("Review","Revue"),""]} why={tr("Not connected: emergency accesses are listed on the access review screen.","Non relié : les accès d’urgence sont listés sur l’écran de revue des accès.")}/>:emergency.items.length===0?<Empty>{tr("No emergency access recorded.","Aucun accès d’urgence enregistré.")}</Empty>:<Table cols={[tr("Who","Qui"),tr("When","Quand"),tr("Record","Dossier"),tr("Review","Revue"),""]} rows={emergency.items.map((x,i)=>({key:String(x.grantId??i),urgent:x.overdue===true,cells:[<span key="w" className="tnum">{String(x.actorRef??"")}</span>,<span key="t">{showTime(String(x.grantedAt??""))}</span>,<span key="r">{x.resourceRef==null?"—":String(x.resourceRef)}</span>,<Pill key="s" tone={x.reviewStatus==="ESCALATED"||x.overdue===true?"crit":x.reviewStatus==="ACCEPTED"?"ok":"warn"}>{x.reviewStatus==="ACCEPTED"?tr("Accepted","Acceptée"):x.reviewStatus==="ESCALATED"?tr("Escalated","Escaladée"):x.overdue===true?tr("Overdue","En retard"):tr("To review","À revoir")}</Pill>,""]}))}/>}<Row><Btn icon={Eye} label={tr("Review","Revoir")} onClick={form_("review")}/></Row></Card>
  <Card title={tr("Audit log, latest","Journal d’audit")} id="qu-aud">{audit===null?<Busy/>:Array.isArray(audit)?(audit.length===0?<Empty>{tr("Nothing recorded.","Rien d’enregistré.")}</Empty>
   :<Table cols={[tr("When","Quand"),tr("Who","Qui"),tr("What","Action")]} rows={audit.map(e=>({key:e.id,cells:[showTime(String(e.occurred_at??"")),<span key="w" className="tnum">{String(e.source_actor??"").slice(0,8)}</span>,<>{String(e.action??"")} <Pill key="o" tone={e.outcome==="SUCCESS"?"ok":"warn"}>{String(e.outcome??"")}</Pill></>]}))}/>)
   :<NcTable cols={[tr("When","Quand"),tr("Who","Qui"),tr("What","Action")]} why={audit==="denied"?tr("Not connected: you do not have the audit read permission.","Non relié : vous n’avez pas la permission de lire le journal d’audit."):tr("The audit log could not be read.","Le journal d’audit n’a pas pu être lu.")}/>}</Card>
  {linksCard("quality")}</>;

 /* ---------- Follow-up, announcements, delegation, account ---------- */
 const followWhy=tr("Actions given by the director have no service yet.","Les actions confiées par le directeur n’ont pas encore de service.");
 const followup=<>
  <Head icon={ListChecks} title={PAGE.followup[L]} sub={tr("What you asked people to do.","Ce que vous avez demandé.")}><Btn primary icon={Plus} label={tr("New action","Nouvelle action")} onClick={form_("action")}/></Head>
  <div className="cx-card">{ncChips(PAGE.followup[L],[{id:"all",label:tr("All","Tous")},{id:"open",label:tr("Open","Ouvert")},{id:"late",label:tr("Late","En retard")}])}
   <div className="cx-bar fil"><label className="cx-search"><Search aria-hidden="true"/><input type="search" placeholder={tr("Search this list","Chercher")} aria-label={tr("Search","Chercher")} disabled/></label><span className="cx-count">0 / 0</span></div>
   {Array.isArray(actions)?(actions.length===0?<Empty>{tr("No action given.","Aucune action confiée.")}</Empty>:<Table cols={[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),""]} rows={actions.map(x=>({key:String(x.actionId),cells:[<b key="t">{String(x.title??"")}</b>,String(x.ownerId??"").slice(0,8),String(x.dueOn??""),<Pill key="s" tone={x.state==="DONE"?"ok":x.late?"warn":"off"}>{String(x.state)}</Pill>]}))}/>):actions===null?<Busy/>:<NcTable cols={[tr("Action","Action"),tr("Owner","Responsable"),tr("Due","Échéance"),""]} why={followWhy}/>}</div>
  <ListTools><Btn icon={Check} label={tr("Mark done","Marquer fait")} onClick={form_("markDone")}/><Btn icon={Download} label={tr("Export","Exporter")} why={followWhy}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} why={followWhy}/></ListTools></>;
 const announce=<>
  <Head icon={Megaphone} title={PAGE.announce[L]} sub={tr("Messages to staff.","Messages au personnel.")}><Btn primary icon={Plus} label={tr("New announcement","Nouvelle annonce")} onClick={form_("message")}/></Head>
  <div className="cx-card"><NcTable cols={[tr("Title","Titre"),tr("To","À"),tr("Sent","Envoyée"),""]} why={tr("Announcements to staff have no service yet.","Les annonces au personnel n’ont pas encore de service.")}/></div>
  <ListTools><Btn icon={Printer} label={tr("Print notice","Imprimer")} why={ncWhy}/></ListTools></>;
 const delegation=<>
  <Head icon={UserCog} title={PAGE.delegation[L]} sub={tr("Who decides while you are away. Recorded, dated and limited.","Qui décide en votre absence.")}>{role==="director"&&<Btn primary icon={Plus} label={tr("Name an acting director","Désigner un intérimaire")} onClick={form_("delegate")}/>}</Head>
  <div className="cx-card"><NcTable cols={[tr("Person","Personne"),tr("From","Du"),tr("To","Au"),tr("State","État"),""]} why={tr("Naming an acting director has no service yet.","La désignation d’un directeur par intérim n’a pas encore de service.")}/></div></>;
 const accountWhy=tr("The director’s own account of money advanced or paid back has no service yet.","Le compte propre du directeur (argent avancé ou rendu) n’a pas encore de service.");
 const account=key?<>
  <Crumb items={[{label:PAGE.account[L],go:()=>go("account")}]} current={key}/>
  <Head icon={Banknote} title={key} sub="—"><Btn icon={Pencil} label={tr("Correct details","Corriger")} onClick={form_("correct")}/><Btn icon={Printer} label={tr("Print","Imprimer")} why={accountWhy}/><Btn icon={Plus} label={tr("Attach","Joindre")} onClick={form_("attach")}/></Head>
  <Card title={tr("Details","Détails")} id="ac-d"><NotConnected why={accountWhy}/></Card>
  <Card title={tr("History (added to, never edited)","Historique (ajouts seulement)")} id="ac-h"><Timeline empty={tr("Nothing recorded.","Rien d’enregistré.")} items={[]}/></Card></>
  :<>
  <Head icon={Banknote} title={PAGE.account[L]} sub={tr("Money advanced to or by the director, with proof. Added to, never edited.","Avances et apports, avec justificatifs. Ajouts seulement.")}><Btn primary icon={Plus} label={tr("Record an entry","Saisir une écriture")} onClick={form_("entry")}/></Head>
  <div className="cx-card">{ncChips(PAGE.account[L],[{id:"all",label:tr("All","Tous")},{id:"wait",label:tr("Waiting for a second person","En attente d’une seconde personne")}])}
   <NcTable cols={[tr("Date","Date"),tr("Kind","Type"),inCurrency(tr("Amount ({currency})","Montant ({currency})")),tr("State","État"),""]} why={accountWhy}/></div>
  <ListTools><Btn icon={Check} label={tr("Confirm","Confirmer")} onClick={form_("confirm")}/><Btn icon={Download} label={tr("Export","Exporter")} why={accountWhy}/><Btn icon={Printer} label={tr("Print list","Imprimer la liste")} why={accountWhy}/></ListTools></>;

 /* ---------- Reports ---------- */
 const reports=<>
  <Head icon={FileText} title={PAGE.reports[L]} sub={tr("Documents first. A report leaves the hospital only after approval.","Un rapport ne sort qu’après approbation.")}/>
  {periodBar}
  <Card title={tr("Documents","Documents")} id="rp-docs"><Row>
   <Btn icon={Printer} label={tr("Daily report","Rapport du jour")} onClick={()=>figureDoc(tr("Daily report","Rapport journalier"),dayRows)} disabled={!dayRows.length}/>
   <Btn icon={Printer} label={tr("Activity report","Rapport d’activité")} onClick={()=>figureDoc(tr("Activity report","Rapport d’activité"),perRows)} disabled={!perRows.length}/>
   <Btn icon={Printer} label={tr("Finance summary","Synthèse financière")} onClick={()=>figureDoc(tr("Finance summary","Synthèse financière"),perRows,"finance")} disabled={!perRows.length}/>
   <Btn icon={Printer} label={tr("Staff summary","Personnel")} why={tr("Staff figures are not connected.","Les chiffres du personnel ne sont pas reliés.")}/>
   <Btn icon={Printer} label={tr("Register of decisions","Registre des décisions")} why={noApprovals}/></Row>
   <Fnote>{tr("Only figures the statistics service sent are printed.","Seuls les chiffres envoyés par le service de statistiques sont imprimés.")}</Fnote></Card>
  <Card title={tr("Reports waiting to leave","Rapports en attente")} id="rp-wait"><NcTable cols={approvalCols} why={noApprovals}/></Card>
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
  <SetupPage icon={Settings} title={PAGE.settings[L]} sub={tr("A change is proposed, then approved by a second person.","Un changement est proposé puis approuvé par une seconde personne.")} sections={sections} at={tabAt} onAt={setTabAt} off={settingsOff}/>
  {linksCard("settings")}</>;

 const help=<>
  <Head icon={CircleHelp} title={PAGE.help[L]} sub={tr("How this workspace works.","Fonctionnement.")}/>
  <Card title={tr("Common tasks","Tâches courantes")} id="dr-help"><Kv rows={[[tr("Decide a request","Décider"),tr("Approvals, open it, approve, refuse or ask for more.","Approbations, ouvrir, décider.")],[tr("Be away","S’absenter"),tr("Delegation, name an acting director with dates.","Délégation, désigner un intérimaire.")],[tr("Large purchases","Gros achats"),tr("Two signatures above the limit.","Deux signatures au-delà du seuil.")]]}/></Card></>;

 const body:Record<View,ReactNode>={home,approvals,money,activity,departments,staff,supplies,quality:qualityV,followup,announce,delegation,reports,settings,account,notices:<NotificationsView/>,help};
 const allowed=MENUS[role].includes(view);
 const ctx={L,doc};
 return <>
  <Dw n="12" home={view==="home"} attrs={{"data-director-workspace":"","data-view":view,lang:L}}>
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
