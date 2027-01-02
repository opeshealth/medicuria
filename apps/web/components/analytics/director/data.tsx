/**
 * What the director's pages read from the services, and what they remember (search, filter, opened form).
 * Each read is switched on by the page that needs it, so opening one page never asks for the figures of another.
 * A read answers null while waiting; a refusal is a word, never zero, so that a page can say what could not be read.
 */
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {useAddress,type FormSpec} from "../../dashboards/dw/dw";
import {fullAddress} from "../../../lib/patient-context/plain-address.ts";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {localiseCurrency} from "../../../lib/facility-currency";
import {useFacilityProfile} from "../../../lib/facility-profile";
import {flatRows} from "../../../lib/statistics/table.mjs";
import type {FlatRow} from "../../../lib/statistics/types";
import {printDocument} from "../../print/PrintPreview";
import {sectionsFrom} from "../../print/print-page";
import {withTotals} from "../../print/print-adapters";
import {chosenRange,type PeriodChoice} from "../../statistics/PeriodPicker";
import {monthOf} from "../../statistics/periods";
import {useAreaData} from "../../statistics/useAreaData";
import {useStat} from "../../statistics/ui";
import {isNavigableStatus} from "../../../lib/app-shell/navigation-contract.mjs";
import {listReports} from "../../../lib/statistics/reports";
import {useApprovals} from "../../facility-configuration/AwaitingApproval";
import {tilesOf} from "./home-tiles";
import {othersCount} from "./others-count";
import {useStockShort} from "./stock-short";
import {type View,isView,roleOf,AREAS,useIncidents,useGovList,useAuditLatest,useRead,type DRow,type SupplierDebts,MENUS,either,isUrgent,listOf,addDays,dayStart,nOf,
 useStaffCount} from "./shared";

/** How many monthly reports of the statistics office wait for an approval (the list itself is on Reports). A refusal is a word, never zero. */
function useReportsReady(on:boolean,tick:number){
 const [n,setN]=useState<number|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!on){setN(null);return;}
  const c=new AbortController();
  void listReports({status:"READY",size:1},{signal:c.signal}).then(r=>{
   if(c.signal.aborted)return;
   setN(r.ok?r.data.total:r.status===401||r.status===403||r.status===404?"denied":"unavailable");
  }).catch(()=>{if(!c.signal.aborted)setN("unavailable");});
  return()=>c.abort();
 },[on,tick]);
 return n;
}
/** Everything the pages read and remember. It is one hook on purpose: a filter, a search or an opened form is kept while the person moves between pages. */
export function useDirectorData(state:ShellState,profile:string|null){
 const {lang,today,zone,facility,t}=useStat();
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
 /** Opens a page of another part of the hospital (the bed board, the staff directory): a tile can lead there as a button does. */
 const router=useRouter(),openPage=(href:string)=>router.push(href);
 /** A department tab changes the address (it can be sent and reopened) without moving the page to its top. */
 const chooseDept=(slug:string|null)=>{const u=new URL(fullAddress().href);u.searchParams.set("view","staff");
  if(slug)u.searchParams.set("department",slug);else u.searchParams.delete("department");
  window.history.pushState(null,"",u.pathname+u.search);window.dispatchEvent(new Event("medicuria:navigation-change"));};
 const hospital=useFacilityProfile();
 const inCurrency=(text:string)=>localiseCurrency(text,hospital.values.defaultCurrency);
 const [choice,setChoice]=useState<PeriodChoice>({preset:"thisMonth",from:"",to:""});
 const [dlg,setDlg]=useState<{title:string;body:ReactNode}|null>(null);
 const [form,setForm]=useState<FormSpec|null>(null);
 const cmdRef=useRef("");
 const [saved,setTick]=useState(0);
 /** "Try again" of the page: the reads that change with a save are asked with `tick`, the others only with `again`. */
 const [again,setAgain]=useState(0),tick=saved+again;
 const tryAgain=()=>setAgain(n=>n+1);
 const reread=()=>setTick(t=>t+1);
 const [lq,setLq]=useState<Record<string,string>>({});
 const [ls,setLs]=useState<Record<string,"listed"|"name">>({});
 const [apQ,setApQ]=useState("");
 const [apSort,setApSort]=useState<"listed"|"name">("listed");
 /** The one kind of request shown in the approvals list; empty shows them all. */
 const [apKind,setApKind]=useState("");
 /** How many account entries are skipped: the service gives a hundred at a time. */
 const [acSkip,setAcSkip]=useState(0);
 /** The chosen chip of each page: a filter of one page never stays on the next. */
 const [chips,setChips]=useState<Record<string,string>>({});
 const chip=chips[view]??"all",setChip=(id:string)=>setChips(c=>({...c,[view]:id}));
 const [showPeriod,setShowPeriod]=useState(false);
 /** The day of the daily report, when it is not today: any past day the statistics and billing hold. */
 const [reportDay,setReportDay]=useState("");
 const dailyDay=view==="reports"&&/^\d{4}-\d\d-\d\d$/.test(reportDay)&&reportDay<today?reportDay:today;
 /** Opens a paper of the director in the one print preview: the tables and lines of `node`, for the dates in `covers`. */
 const doc=(title:string,node:ReactNode,covers?:string)=>{const {sections,warnings}=sectionsFrom(node);
  // A list or a table of figures prints on the clean list paper. A letter, a note or the sheet of one record (item and detail) keeps its look.
  const record=sections.some(x=>x.type==="table"&&x.columns.length===2&&["Detail","Détail"].includes(String(typeof x.columns[1]==="object"&&"label" in x.columns[1]?x.columns[1].label:x.columns[1])));
  const list=!record&&sections.some(x=>x.type==="table")&&sections.every(x=>x.type==="table"||x.type==="text"||x.type==="notes");
  printDocument({kind:list?"list":"report",title,period:covers,warnings,sections:sections.map(withTotals),record:{kind:"NURSING_SHEET",title}},L);};
 /* The statistics are asked only by the pages that show them: a page without them does not wait for five services. */
 const day=useAreaData(AREAS,today&&(view==="home"||view==="reports")?{from:dailyDay,to:dailyDay}:null,zone);
 const range=chosenRange(choice,today);
 const period=useAreaData(AREAS,view==="money"||view==="activity"||view==="departments"||view==="reports"?range:null,zone);
 /* The closings, debts and budgets also fill the finance summary, which is printed from Reports as well. */
 const forMoney=view==="money"||view==="reports";
 const month=useAreaData(["outpatient"],today&&view==="home"?monthOf(today,0):null,zone);
 const dayRows=useMemo(()=>flatRows(day.responses,facility,lang) as FlatRow[],[day.responses,facility,lang]);
 const perRows=useMemo(()=>flatRows(period.responses,facility,lang) as FlatRow[],[period.responses,facility,lang]);
 const monRows=useMemo(()=>flatRows(month.responses,facility,lang) as FlatRow[],[month.responses,facility,lang]);
 /**
  * What the services said this person has no right to is not asked for on a page that shows more than one job's work: it could only be refused.
  * The deputy director reads neither the stock, nor the tills, nor the incident reports in the standard rights. Unknown is asked, and the service decides.
  */
 const mayAsk=(read:string)=>state.statuses["read."+read]!=="role";
 const incidentsRead=useIncidents(mayAsk("hospitalIncidents")&&(view==="quality"||view==="home"||view==="reports"||(view==="departments"&&!!key)),tick);
 const incidents=mayAsk("hospitalIncidents")?incidentsRead:"denied" as const;
 /* V1520 HR departments with the head in force; the sign-in of each staff file (a head is a staff
  file; an action is given to a sign-in). */
 /** The two pages that say what waits for a decision. */
 const deciding=view==="home"||view==="approvals";
 const heads=useRead("/api/hr/proxy/departments/heads",view==="departments"||view==="quality"
  // Also counted where what waits is said; on the director's Approvals page the card of the staff changes reads and draws them itself.
  ||(view==="home"||view==="approvals"&&role!=="director")&&MENUS[role].includes("departments"),
  b=>b&&typeof b==="object"&&Array.isArray((b as DRow).items)?b as {items:DRow[];twoPerson?:boolean}:null,tick);
 const accountOf=useRead("/api/hr/proxy/staff-directory",view==="departments",
  b=>{const l=listOf(b);
   return l?new Map(l.filter(r=>r.id&&either(r,"userRef","user_ref")).map(r=>[String(r.id),either(r,"userRef","user_ref")])):null;},again);
 const staffFig=useRead("/api/hr/proxy/staff-figures",view==="staff"||view==="reports"||view==="departments",
  b=>b&&typeof b==="object"&&Array.isArray((b as DRow).byDepartment)?b as DRow:null,again);
 /** Every department: from HR with its head, or, for a job that may not read the heads, from the HR figures. */
 const depList:DRow[]|null|"unread"=heads&&typeof heads==="object"?heads.items
  :staffFig&&typeof staffFig==="object"&&heads!==null?staffFig.byDepartment as DRow[]:heads===null||staffFig===null?null:"unread";
 /* The department open on its own page, and its active members: HR accepts nobody else as its head or its assistant head. */
 const openDep=view==="departments"&&key&&Array.isArray(depList)?depList.find(d=>String(d.name??"").toLowerCase()===key.toLowerCase()||String(d.code??"")===key)
  :undefined;
 const depPeople=useRead("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep?.id??""))+"/staff",!!openDep?.id,
  b=>listOf(b)?.filter(r=>r.status==="ACTIVE")??null,tick);
 const depStaff=useMemo(()=>Array.isArray(depPeople)?depPeople.filter(r=>r.role==="MEMBER").map(r=>[String(r.id),String(r.givenName??"")+" "+String(r.familyName??"")
    +(r.jobTitle?" · "+String(r.jobTitle):"")] as [string,string]):depPeople,[depPeople]);
 const leadHistory=useRead("/api/hr/proxy/departments/"+encodeURIComponent(String(openDep?.id??""))+"/lead-history",!!openDep?.id,listOf,tick);
 const staffCount=useStaffCount(view==="staff"||view==="reports",again);
 const complaints=useGovList("complaints",view==="quality"||view==="home",tick);
 const audit=useAuditLatest(view==="quality",again);
 const budgets=useRead("/api/operations/proxy/M21/procurement/office/budgets",forMoney,listOf,again);
 const orders=useRead("/api/operations/proxy/M21/procurement/office/orders?limit=100",view==="supplies",listOf,tick);
 /* The service adds up every supplier. An older service has no such answer: the debt is then said to be not read, never worked out from a part of the list. */
 const debts=useRead("/api/operations/proxy/M21/procurement/office/supplier-debts",forMoney,
  b=>{const x=b as {purchasing?:unknown;suppliers?:unknown;finance?:unknown}|null;
   return Array.isArray(x?.purchasing)&&Array.isArray(x?.suppliers)
    ?{purchasing:x.purchasing,suppliers:x.suppliers,finance:Array.isArray(x.finance)?x.finance:null} as SupplierDebts:null;},again);
 const cashBank=useRead("/api/billing-and-cashier/proxy/ledger/cash-and-bank",forMoney,listOf,again);
 /* Money reads the closings of the chosen period, or of the opened day; the home reads the latest ones. */
 const openDay=view==="money"&&key&&/^\d{4}-\d{2}-\d{2}$/.test(key)?key:"";
 const closeSpan=openDay?{from:openDay,to:openDay}:range;
 const mayClosings=role!=="deputy"||mayAsk("billing");
 const closingsRead=useRead("/api/billing-and-cashier/proxy/shifts?status=CLOSED"+(view!=="home"&&closeSpan?"&from="+closeSpan.from+"&to="+closeSpan.to:""),
  mayClosings&&view==="home"||forMoney&&!!closeSpan,listOf,tick);
 const closings=mayClosings||view!=="home"?closingsRead:"denied" as const;
 const belowRead=useRead("/api/operations/proxy/M22/stores/office/par-levels?limit=200",mayAsk("stockItems")&&(view==="supplies"||view==="home"||view==="reports"),
  // none: no cupboard has a level yet, which is another thing than every cupboard being full.
  b=>{const l=listOf(b);return l?Object.assign(l.filter(r=>nOf(r.toTopUp)>0&&r.active!==false),{none:l.length===0}):null;},tick,200);
 const belowPar=mayAsk("stockItems")?belowRead:"denied" as const;
 /* The store and the pharmacy beside the ward cupboards: each its own figure (stock-short.ts). */
 const stockShort=useStockShort(view==="home"||view==="reports",{stores:isNavigableStatus(state.statuses.M22),medicines:isNavigableStatus(state.statuses.M13)},today,tick);
 const directory=useRead("/api/hr/proxy/staff-directory",
  view==="supplies"||view==="home"||view==="approvals"||view==="delegation"||view==="followup"||view==="account"||view==="reports"||view==="announce"
   ||view==="departments"||view==="quality"||view==="money",
  b=>{const l=listOf(b);if(!l)return null;const names=new Map<string,string>(),files=new Map<string,string>();
   for(const r of l){const u=either(r,"userRef","user_ref"),n=either(r,"displayName","display_name");if(u&&n)names.set(u,n);if(u&&r.id)files.set(u,String(r.id));}return {names,files};},again);
 /** The name of each sign-in, and the staff file it belongs to, so that a name can lead to the person. */
 const people=directory&&typeof directory==="object"?directory.names:directory;
 const fileOf=(id:unknown)=>directory&&typeof directory==="object"?directory.files.get(String(id??"")):undefined;
 const onDuty=useRead("/api/hr/proxy/on-duty/now",view==="staff"||view==="reports",
  b=>b&&typeof b==="object"&&typeof (b as {onDuty?:unknown}).onDuty==="number"?(b as {onDuty:number}).onDuty:null,again);
 const establishment=useRead("/api/hr/proxy/establishment",view==="staff"||view==="reports",b=>{
  // HR answers without a number while no post has been planned for any job: that is an answer, not a failed read.
  if(!b||typeof b!=="object"||!("vacantTotal" in b))return null;
  const n=(b as {vacantTotal:unknown}).vacantTotal,total=typeof n==="number"?n:n===null?"unplanned" as const:null;
  const jobs=(b as {positions?:unknown}).positions;
  return total===null?null:{total,jobs:Array.isArray(jobs)?jobs as DRow[]:[]};},again);
 const vacant=establishment&&typeof establishment==="object"?establishment.total:establishment;
 /** The wards of this hospital by their code, so the bars name the ward; a ward the list does not know keeps the word the statistics gave. */
 const wardList=useRead("/api/beds/proxy/census",view==="activity",
  b=>{const l=(b as {wards?:unknown}|null)?.wards;
   return Array.isArray(l)?new Map((l as DRow[]).filter(x=>x.ward&&x.name).map(x=>[String(x.ward),String(x.name)])):null;},again);
 /* HR counts who is on leave today. Only an older HR service leaves the count to this page, which reads one list of a hundred: a full list may be
    cut, so it gives no number at all. */
 const hrLeave=staffFig&&typeof staffFig==="object"&&typeof staffFig.onLeaveToday==="number"?staffFig.onLeaveToday:null;
 const countHere=staffFig!==null&&hrLeave===null;
 const leaves=useRead("/api/hr/proxy/leave-requests?status=APPROVED&size=100",view==="staff"&&countHere||view==="reports"&&countHere,listOf,again);
 const onLeave=hrLeave!==null?hrLeave:Array.isArray(leaves)?leaves.length>=100?"unavailable" as const
  :leaves.filter(r=>either(r,"fromDate","from_date").slice(0,10)<=today&&either(r,"toDate","to_date").slice(0,10)>=today).length:leaves;
 const actions=useGovList("actions",view==="followup"||view==="home",tick);
 const sumUrl=(from:string,to:string)=>"/api/operations/proxy/governance/money-summary?from="+encodeURIComponent(dayStart(from,zone))+"&to="
  +encodeURIComponent(dayStart(to,zone));
 const todaySum=useRead(today&&zone?sumUrl(dailyDay,addDays(dailyDay,1)):"",view==="reports"&&!!today&&!!zone,listOf,again);
 const yesterdaySum=useRead(today&&zone?sumUrl(addDays(today,-1),today):"",view==="home"&&!!today&&!!zone,listOf,tick);
 const periodSum=useRead(range&&zone?sumUrl(range.from,addDays(range.to,1)):"",forMoney&&!!range&&!!zone,listOf,again);
 /* The opened closing by way of payment: billing's own payments, deposits and insurer shares of that hospital day. */
 const closingDay=zone?openDay:"";
 const dayMethods=useRead(closingDay?sumUrl(closingDay,addDays(closingDay,1)).replace("money-summary","money-by-method"):"",!!closingDay,
  b=>{const x=b as {items?:unknown;insurers?:unknown}|null;
   return Array.isArray(x?.items)&&Array.isArray(x?.insurers)?{items:x.items as DRow[],insurers:x.insurers as DRow[]}:null;},again);
 /* V1220: announcements, acting directors and the director's own account (operations-core governance; gov:read). */
 const outReports=useRead("/api/operations/proxy/governance/reports",view==="reports",listOf,tick);
 const anns=useRead("/api/operations/proxy/governance/announcements",view==="announce",listOf,tick);
 const dels=useRead("/api/operations/proxy/governance/delegations",role==="acting",listOf,tick);
 /** As drawn (acting()): the acting director decides only while an ACTIVE delegation names this person. The service enforces it; this hides the
  *  "No delegation" banner when one is found. Unread (refused or not yet answered) keeps the banner: read only is the safe side. */
 const myDelegation=Array.isArray(dels)&&!!state.staffId&&dels.some(x=>x.state==="ACTIVE"&&String(x.delegateId)===state.staffId);
 /** Who may decide here (drawn mayDecide): the director; the acting director while named; the deputy, whose turn is checked on the request. The service checks it again. */
 const mayDecide=role!=="acting"||myDelegation;
 /* The home names the entries that wait for a second person, for a job whose menu has the account. */
 const entriesRead=useRead("/api/operations/proxy/governance/account-entries"+(acSkip?"?limit=100&offset="+acSkip:""),
  view==="account"||view==="home"&&MENUS[role].includes("account")||view==="approvals"&&MENUS[role].includes("account"),
  b=>{const items=listOf(b),total=(b as {total?:unknown}|null)?.total;return items?{items,total:typeof total==="number"?total:null}:null;},tick);
 const entries=entriesRead&&typeof entriesRead==="object"?entriesRead.items:entriesRead;
 const entriesTotal=entriesRead&&typeof entriesRead==="object"?entriesRead.total:null;
 /* An entry opened by its address may be older than the page of the list that was read. */
 const entryRead=useRead("/api/operations/proxy/governance/account-entries/"+encodeURIComponent(key??""),view==="account"&&!!key,
  b=>b&&typeof b==="object"&&(b as DRow).entryId?b as DRow:null,tick);
 const entry=view!=="account"||!key?null:entryRead&&typeof entryRead==="object"?entryRead:Array.isArray(entries)?entries.find(x=>x.entryId===key)??null:null;
 const statement=useRead(range?"/api/operations/proxy/governance/account-statement?from="+range.from+"&to="+range.to:"",view==="account"&&!key&&!!range,
  b=>b&&typeof b==="object"&&Array.isArray((b as DRow).currencies)?b as {from:string;to:string;complete?:boolean;currencies:DRow[];entries?:DRow[]}:null,tick);
 /* The hospital's emergency level: the director is one of the few who may lower it, so the home says when it is not normal. */
 const alertLevel=useRead("/api/operations/proxy/M29/emergency-status",view==="home",
  b=>{const l=(b as {level?:unknown}|null)?.level;return typeof l==="string"?l:null;},tick);
 /* Rosters sent by the heads wait in their own card on Approvals: the home counts them too, so it never says that nothing waits. */
 const rostersRead=useRead("/api/hr/proxy/rosters/awaiting-approval",view==="home"&&role!=="deputy",
  b=>{const l=listOf(b);return l&&(b as {canApprove?:unknown}).canApprove===true?{n:l.length}:l?{n:0}:null;},tick);
 const rostersWaiting=rostersRead&&typeof rostersRead==="object"?rostersRead.n:0;
 /* What waits for a decision outside the approvals inbox, each read from the service that owns it and only by a job that may open its page.
    They are counted beside the inbox so that "nothing waits" is said only when nothing does (AlsoWaiting.tsx). The account entries and the
    heads of department come from the reads above; nothing is asked twice. */
 const settingsOn=deciding&&MENUS[role].includes("settings")&&isNavigableStatus(state.statuses.M29);
 /* About twenty reads, for one number: they start once the director's own list has answered, so the page is drawn first. */
 const [settled,setSettled]=useState(false);
 const settingsRead=useApprovals(L,settingsOn&&settled,false);
 /** The changes of settings this person may approve or refuse. Part of the lists not read: the number is not known, so none is given. */
 const settingsWaiting=!settingsOn?"denied" as const:!settled||settingsRead.loading?null:settingsRead.failed?"unavailable" as const:settingsRead.rows.filter(x=>x.approve||x.refuse).length;
 const reportsReady=useReportsReady(deciding&&MENUS[role].includes("reports")&&isNavigableStatus(state.statuses.M28),tick);
 /* The staff changes HR proposed are drawn on Approvals by their own card, which reads them there: here they are only counted for the home. */
 const staffSteps=useRead("/api/hr/proxy/domain-steps?status=PROPOSED",view==="home"&&role==="director"&&isNavigableStatus(state.statuses.M24),
  b=>{const l=listOf(b);return l?l.filter(x=>x.canDecide===true).length:null;},tick);
 /* Staff records proposed for deletion that this person may decide (setting staff_change_approvers); refused when the hospital picked other leaders. */
 const staffRemovals=useRead("/api/hr/proxy/staff-removals?status=PROPOSED&size=100",view==="home"&&role==="director"&&isNavigableStatus(state.statuses.M24),
  b=>{const l=listOf(b);return l?l.filter(x=>x.canDecide===true).length:null;},tick);
 /* Which figures stand at the top of the home, and in which order: the hospital's setting, the four drawn ones until it is read. */
 const homeTiles=useRead("/api/hr/proxy/facility-settings",view==="home"&&isNavigableStatus(state.statuses.M24),tilesOf,again);
 const stillWaiting=(states:string[],field="status")=>(b:unknown)=>{const l=listOf(b);return l?l.filter(x=>states.includes(String(x[field]))):null;};
 const mayOpen=(module:string)=>role==="director"&&deciding&&isNavigableStatus(state.statuses[module]);
 const erasureRows=useRead("/api/privacy/proxy/erasure-requests?limit=100&offset=0",mayOpen("M32")&&mayAsk("privacyOffice"),stillWaiting(["REQUESTED","PENDING"]),tick);
 const exportRows=useRead("/api/audit/proxy/exports?limit=100&offset=0",mayOpen("M34.exports"),stillWaiting(["REQUESTED","PENDING"]),tick);
 const recoveryRows=useRead("/api/reliability/proxy/recoveries?page=0&size=50",mayOpen("M40"),stillWaiting(["PLANNED"],"state"),tick);
 /* Approvals inbox (operations-core GET /governance/approvals-inbox via /api/operations/approvals-inbox): items the director may decide, never their own. */
 const inbox=useRead("/api/operations/approvals-inbox",view==="home"||view==="approvals"||view==="supplies"||view==="reports",
  b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)
   ?{viewer:String((b as {viewer?:unknown}).viewer??""),items:(b as {items:DRow[]}).items,unavailable:Array.isArray((b as {unavailable?:unknown}).unavailable)?(b as {unavailable:string[]}).unavailable:[]}:null,
  tick);
 /* The three services refuse a decision about one's own request, so the person's own are not counted as waiting for them. The inbox names the viewer;
    until it answered the number is not known. */
 const viewer=inbox&&typeof inbox==="object"?inbox.viewer:"";
 const countedFor=(rows:typeof erasureRows,...asker:string[])=>Array.isArray(rows)?inbox===null?null:othersCount(rows,viewer,asker):rows;
 const erasures=countedFor(erasureRows,"requester_id","requesterId"),evidenceExports=countedFor(exportRows,"requested_by","requestedBy"),recoveries=countedFor(recoveryRows,"plannedBy","planned_by");
 const answered=inbox!==null;
 useEffect(()=>{if(answered)setSettled(true);},[answered]);
 /** The requests that wait, urgent first: the list and "Next approval" follow this one order. */
 const waiting=inbox&&typeof inbox==="object"?[...inbox.items].sort((a,b)=>Number(isUrgent(b))-Number(isUrgent(a))):[];
 /* What this person decided in the last 30 days: operations and HR keep their own part. */
 const decidedUrl=today&&zone?"?from="+encodeURIComponent(dayStart(addDays(today,-30),zone))+"&to="+encodeURIComponent(dayStart(addDays(today,1),zone)):"";
 const decidedOps=useRead("/api/operations/proxy/governance/decisions"+decidedUrl,view==="approvals"&&!!decidedUrl,listOf,tick);
 const decidedHr=useRead("/api/hr/proxy/decisions/mine"+decidedUrl,view==="approvals"&&!!decidedUrl,listOf,tick);
 const decided:DRow[]=[...(Array.isArray(decidedOps)?decidedOps:[]),
  ...(Array.isArray(decidedHr)?decidedHr:[])].filter(x=>x.source!=="GOV").sort((a,b)=>String(b.decidedAt??"").localeCompare(String(a.decidedAt??"")));
 const askSubject=(()=>{if(view!=="approvals"||!key)return "";const x=(inbox&&typeof inbox==="object"?inbox.items:[]).concat(decided).find(y=>String(y.id)===key);
  return x?String(x.source)+":"+String(x.kind)+":"+String(x.id):"";})();
 const askedMore=useRead("/api/operations/proxy/governance/actions/for?subjectRef="+encodeURIComponent(askSubject),!!askSubject,listOf,tick);
 /* Drawn payroll approval detail (Gross, Deductions, Net to pay, Previous month net): when the open approval is an M24 payroll run, its
    totals are read from GET /api/hr/proxy/runs/{id} (HR keeps the payroll; the read is refused without payroll read, then the card says so).
    Only the run totals are shown here, never a person's pay line. */
 const payRunId=(()=>{if(view!=="approvals"||!key||!inbox||typeof inbox!=="object")return null;
  const x=inbox.items.find(y=>String(y.id)===key||String(y.source??"")+String(y.id??"")===key);
  return x&&String(x.source)==="M24"&&String(x.kind)==="PAYROLL_RUN"&&/^[0-9a-f-]{36}$/i.test(String(x.id))?String(x.id):null;})();
 const payRun=useRead("/api/hr/proxy/runs/"+(payRunId??"none"),payRunId!==null,b=>b&&typeof b==="object"&&(b as DRow).totalNet!=null?b as DRow:null,tick);
 /* Emergency (break-glass) accesses and their review status (identity deployable via /api/identity-and-access/emergency-access-overview). */
 const emergency=useRead("/api/identity-and-access/emergency-access-overview",view==="quality"||view==="home",
  b=>b&&typeof b==="object"&&Array.isArray((b as {items?:unknown}).items)
   ?{items:(b as {items:DRow[]}).items,pending:nOf((b as DRow).pendingReview),overdue:nOf((b as DRow).overdue)}:null,tick);
 /* The two-signature limit (0 = off), read-only. The control panel shows it too, with the main fees (control-panel/DirectorExtras.tsx). */
 const twoSig=useRead("/api/operations/proxy/governance/approvals-policy",view==="approvals",
  b=>b&&typeof b==="object"&&typeof (b as {twoSignaturesAboveMinor?:unknown}).twoSignaturesAboveMinor==="number"
   ?(b as {twoSignaturesAboveMinor:number}).twoSignaturesAboveMinor:null,again);
 /* The page says once, at its top, that parts of it did not come, with one "Try again" for all of them. A read of another page is null by now. */
 const reads:unknown[]=[incidentsRead,heads,accountOf,staffFig,depPeople,leadHistory,staffCount,complaints,audit,budgets,orders,debts,closingsRead,belowRead,cashBank,directory,onDuty,establishment,
  leaves,actions,todaySum,yesterdaySum,periodSum,dayMethods,outReports,anns,dels,entriesRead,statement,alertLevel,inbox,decidedOps,decidedHr,payRun,emergency];
 /* The reads of what also waits are not in this list: each says on its own line that it was not read, and one that is refused is left out. */
 const refused=reads.includes("denied");
 const unanswered=reads.includes("unavailable")||view==="home"&&(stockShort.stores==="failed"||stockShort.medicines==="failed");
 /* A home left open stays true. Not while a form or a panel is open: nothing changes under what the person is reading or typing. */
 useAutoRefresh(reread,view==="home"&&!form&&!dlg,60_000);
 return {unanswered,refused,tryAgain,decidedHr,state,t,today,zone,facility,L,tr,params,askedRole,role,view,key,part,go,chooseDept,hospital,inCurrency,choice,setChoice,setDlg,dlg,setForm,form,
  cmdRef,reread,tick,lq,setLq,ls,setLs,apQ,apSort,setApQ,setApSort,apKind,setApKind,acSkip,setAcSkip,chip,setChip,showPeriod,setShowPeriod,doc,day,range,period,month,dayRows,
  perRows,monRows,incidents,heads,accountOf,staffFig,depList,openDep,depStaff,depPeople,leadHistory,staffCount,complaints,audit,budgets,orders,debts,cashBank,closings,closeSpan,establishment,
  belowPar,stockShort,people,fileOf,onDuty,vacant,wardList,onLeave,actions,todaySum,yesterdaySum,periodSum,dayMethods,outReports,anns,dels,myDelegation,mayDecide,entries,entriesTotal,entry,entryRead,statement,
  alertLevel,waiting,rostersWaiting,openPage,reportDay,setReportDay,dailyDay,settingsWaiting,reportsReady,staffSteps,staffRemovals,homeTiles,erasures,evidenceExports,recoveries,
  inbox,decidedOps,decided,askedMore,payRunId,payRun,emergency,twoSig};
}
export type DirectorData=ReturnType<typeof useDirectorData>;
