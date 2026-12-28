"use client";
// The drawings' own sheets first, so the laboratory and pharmacy overrides come after them.
import {identityAge} from "../../../lib/consultation/queue-row-words.mjs";
import {Dw5} from "../../drawn/Dw5";
import {Dw6} from "../../drawn/Dw6";
import {createContext,createElement,Fragment,lazy,Suspense,useContext,useEffect,useLayoutEffect,useMemo,useRef,useState,type CSSProperties,type MouseEvent,type ReactNode} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {alertVerdict,UNREAD_ALERTS} from "../../../lib/dashboards/alert-verdict.mjs";
import {plainCode} from "../../../lib/dashboards/plain-code";
import {AlertTriangle,ArrowDownRight,ArrowRight,Barcode,Check,CheckCircle2,ChevronLeft,ChevronRight,ChevronsDownUp,ChevronsUpDown,ClipboardCheck,Clock,Droplet,Ellipsis,FileText,Filter,FlaskConical,MessageCircle,Package,Phone,Pill,PillBottle,RefreshCw,ScanBarcode,ScanLine,Search,ShieldAlert,ShieldCheck,ShieldHalf,Siren,TrendingDown,TrendingUp,User,UserRound,Users,Warehouse,X} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {handoffLabTask,handoffCriticalNotification} from "../../lab/lab-workflow";
import {handOffUnit} from "../../blood-bank/unit-handoff";
import {batchHref,medicineHref,prescriptionHref,stockViewHref} from "../../pharmacy/detail-links";
import {setPatientHandoff} from "../../encounters/patient-handoff";
import {recordNumber} from "../../../lib/registry/patient-search";
import {isEncounterNavigation} from "../../encounters/encounter-context";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {bff} from "../../../lib/clinical-bff";
import {medicationCall} from "../../../lib/medication/client";
import {call as billingCall} from "../../../lib/billing-and-cashier/client";
import {staffName,useStaffNames} from "../../notes/use-staff-names";
import type {DrawerAsk} from "../../pharmacy/drawn/RxDrawers";
import {serverMessage} from "../../../lib/clinical/server-message";
import {uuidV4} from "../../../lib/uuid";
import {readLabSettings,useLabStock} from "../../lab/lab-drawn-bits";
import {HomeScan,LabPatientPanel,MachineIcon,MachineLog,WaitingOrders,isReleased,machineState,onHospitalDay,useHomeTestNames} from "./LabHomePanels";
import {nameAlone,namedTests} from "../../../lib/lab/row-words";
import {LAB_PAGE_ROUTES} from "../../lab/lab-pages-text";
import {pages as panelClass} from "../../lab/lab-classes";
import {useLabRequestRight} from "../../lab/drawn/LabViewer";
import {departmentName,jobTitle} from "../../../lib/service-names"; // the staff record keeps job and department in one language
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {allergyGapWords,allergyWords} from "../../../lib/allergies/allergy-reading.mjs";
import {usePatientIdentities} from "../../shared-pickers/pickers";
import {sameNames} from "../../../lib/registry/same-name";
import {facilityDayOf,facilityToday,facilityZone,showTime,useFacilityProfile} from "../../../lib/facility-profile";
// The home names medicines from the same whole list as the pharmacy pages: its own read stopped at the first 100 approved entries.
import {useMedicineNames} from "../../pharmacy/drawn/data";
import {useExpiryWarningDays} from "../../../lib/pharmacy/expiry-warning";
import {doseParts} from "../../../lib/pharmacy/dose-line.mjs";
import {quantityWords} from "../../../lib/pharmacy/quantity-words.mjs";
import {quantityText} from "../../../lib/pharmacy/medicine-list";
import {useMayRead} from "../../../lib/app-shell/viewer-access";
import {DIAGNOSTICS_TEXT,ROW_LIMIT,SOURCES,TARGETS,bloodView,combinedPhase,failedReads,imagingView,isStat,labView,pharmacyView,priorityRank,readPhase,urgentItems,
 type DiagnosticsRole,type Read,type Reads,type Row,type Source} from "../../../lib/dashboards/diagnostics.mjs";
import {CriticalAlert,CriticalAlerts,Badge,DashboardGrid,Panel,StatTile,StateMessage,TileList,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
// One icon set (Lucide, UI rules): the laboratory drawing's Tabler names are kept as aliases so each card still reads like the drawing.
import {TriangleAlert as IconAlertTriangle,ScanBarcode as IconBarcode,CalendarDays as IconCalendar,ChartLine as IconChartLine,SquareCheck as IconCheckbox,CircleCheck as IconCircleCheck,
 Clock as IconClock,FileText as IconFileText,FlaskConical as IconFlask,ListChecks as IconListDetails,Printer as IconPrinter,QrCode as IconQrcode,Search as IconSearch,TestTube as IconTestPipe,Package as IconPackage,ShieldCheck as IconShieldCheck,Wrench as IconTool,CalendarX as IconCalendarX,CalendarClock as IconCalendarClock,type LucideIcon as Icon} from "lucide-react";
import styles from "./diagnostics.module.css";
import lab from "./lab-home.module.css";
import ph from "./pharmacy-home.module.css";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import type {ShellPerson} from "../../../lib/app-shell/shell-person";
import {SameNameNote} from "../kit";
import {HOME_TEXT,HomeFailed,HomeRetry,HomeSkeleton,RoleHome,type HomeAction} from "../../app-shell/RoleDashboard";

/** The drawn pharmacy drawers (dispense, check, hand over, more, scan, cover), read only when somebody opens one. */
const PharmacyDrawers=lazy(()=>import("../../pharmacy/drawn/RxDrawers"));
/** Events shared with the top bar (AppShell): its barcode button, and what is typed in its search box on this home. */
const SCAN_EVENT="medicuria:scan-barcode",BAR_FILTER_EVENT="medicuria:bar-filter";
type Lang="en"|"fr";
type T=typeof DIAGNOSTICS_TEXT.en;
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const href=(screen:string)=>routes.get(screen);
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const screenWithQuery=(screen:string,params?:Record<string,string|null|undefined>)=>{
 const base=href(screen);if(!base)return undefined;
 if(!params)return base;
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(params))if(v!==null&&v!==undefined&&String(v).trim()!=="")q.set(k,String(v));
 const qs=q.toString();
 return qs?`${base}?${qs}`:base;
};

/** One bounded GET on the existing BFF. Failures never read as "nothing waiting". */
export async function readSource(source:Source,signal:AbortSignal):Promise<Read>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetch(source.api,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body:unknown=null;
  try{body=await res.json();}catch{if(res.ok)return {phase:"unavailable"};}
  return readPhase(res.status,body,source);
 }catch{return {phase:"unavailable"};}
}

/** All reads of one home; restarts when the session (user, facility) changes or on refresh. */
export function useDiagnosticsReads(role:DiagnosticsRole,sessionKey:string,closed:readonly string[]=[]){
 const [reads,setReads]=useState<Reads>({});const [tick,setTick]=useState(0);const [readAt,setReadAt]=useState<number|null>(null);
 const shown=useRef("");
 useAutoRefresh(()=>setTick(n=>n+1));
 useEffect(()=>{
  const controller=new AbortController(),session=role+"|"+sessionKey;
  if(shown.current!==session){shown.current=session;setReads({});setReadAt(null);}
  // A module this role cannot open is never requested; its reads stay "denied", which shows nothing.
  setReads(prev=>({...prev,...Object.fromEntries(SOURCES[role].filter(s=>closed.includes(s.module)).map(s=>[s.id,{phase:"denied"} as Read]))}));
  const sources=SOURCES[role].filter(s=>!closed.includes(s.module));let left=sources.length,out=false,again:ReturnType<typeof setTimeout>|undefined;
  for(const source of sources)void readSource(source,controller.signal).then(result=>{
   if(controller.signal.aborted)return;
   setReads(prev=>({...prev,[source.id]:result}));
   if(result.phase==="unavailable")out=true;
   if(--left>0)return;
   setReadAt(Date.now());
   // A list that could not be read is asked for again soon, without waiting for the next refresh; it stays "could not be read" until then.
   if(out)again=setTimeout(()=>setTick(n=>n+1),8000);
  });
  return ()=>{controller.abort();clearTimeout(again);};
 },[role,sessionKey,tick,closed.join(",")]);
 // `round` counts the readings of the whole home: a card with a read of its own follows it, never `reads`, which changes once for every list that answers.
 return {reads,readAt,round:tick,refresh:()=>setTick(n=>n+1)};
}

const show=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
function when(lang:Lang,v:unknown,dateOnly=false){
 if(v===null||v===undefined||v==="")return "—";
 const s=String(v),day=/^\d{4}-\d{2}-\d{2}$/.test(s);
 const ts=typeof v==="number"?new Date(v<1e11?v*1000:v).toISOString():s;
 if(day){
  const t=Date.parse(s+"T00:00:00Z");
  if(!Number.isFinite(t))return s;
  return new Intl.DateTimeFormat(lang==="fr"?"fr":"en-GB",{dateStyle:"medium",timeZone:"UTC"}).format(t);
 }
 const formatted=showTime(ts);
 return dateOnly&&formatted.includes(" ")?formatted.slice(0,formatted.indexOf(" ")):formatted;
}
function parseMs(v:unknown):number|null{
 if(typeof v==="number"&&Number.isFinite(v))return v<1e11?v*1000:v;
 if(typeof v==="string"&&v.trim()){const t=Date.parse(v);return Number.isFinite(t)?t:null;}
 return null;
}
function elapsedMinutes(v:unknown,now:number):number|null{
 const ms=parseMs(v);return ms===null?null:Math.max(0,Math.round((now-ms)/60000));
}
function daysUntil(v:unknown,now:number):number|null{
 const ms=parseMs(v);return ms===null?null:Math.ceil((ms-now)/86400000);
}
/** Refresh of the home, for the "Try again" of a list that failed to load. */
const Retry=createContext<{refresh:()=>void;lang:Lang}>({refresh:()=>{},lang:"en"});
function stateFor(phase:string|undefined,t:T,action?:ReactNode):StateProps|undefined{
 switch(phase??"loading"){
  case "loading":return {kind:"loading",message:t.loading};
  case "empty":return {kind:"empty",message:t.empty};
  case "denied":return {kind:"denied",message:t.denied};
  case "login":return {kind:"login",message:t.login};
  case "off":return {kind:"unavailable",message:t.off};
  case "unavailable":return {kind:"unavailable",message:t.unavailable,action};
  default:return undefined;
 }
}
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const priorityTone=(p:unknown):Tone|undefined=>{const r=priorityRank(p);return r<=2?"urgent":undefined;};
function Priority({value,t}:{value:unknown;t:T}){
 const code=String(value??"").toUpperCase(),label=(t.priority as Record<string,string>)[code]??show(value);
 return <Badge tone={priorityTone(value)}>{label}</Badge>;
}
function Open({screen,t,label}:{screen:string;t:T;label?:string}){
 const target=href(screen);if(!target)return null;
 return <Link className="button-open" href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,target)}>{label??t.open}<ArrowRight aria-hidden="true"/></Link>;
}
function RowChip({screen,params,patientId,onNavigate,variant="secondary",className,children}:{
 screen:string;params?:Record<string,string|null|undefined>;patientId?:unknown;onNavigate?:()=>void;variant?:"primary"|"urgent"|"secondary";className?:string;children:ReactNode;
}){
 const target=screenWithQuery(screen,params);
 if(!target)return null;
 const cls=className??(variant==="urgent"?styles.chipUrgent:variant==="primary"?styles.chipPrimary:styles.chipAction);
 const pid=typeof patientId==="string"&&UUID_RE.test(patientId)?patientId:null;
 return <Link className={cls} href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>{
  if(isEncounterNavigation(e)){if(pid)setPatientHandoff(pid);onNavigate?.();}
  workspaceNavigationIntent(e,target);
 }}>{children}</Link>;
}

/** Interactive toolbar for client-side search & segmented toggles above any diagnostics worklist. */
function WorklistToolbar({query,onQuery,placeholder,lang,children}:{
 query:string;onQuery:(v:string)=>void;placeholder:string;lang:Lang;children?:ReactNode;
}){
 const fr=lang==="fr";
 return <div className={styles.toolbar}>
  <label className={styles.searchBox}>
   <Search aria-hidden="true"/>
   <input type="search" value={query} onChange={e=>onQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off"/>
   {query&&<button type="button" className={styles.searchClear} onClick={()=>onQuery("")} aria-label={fr?"Effacer la recherche":"Clear search"}><X aria-hidden="true"/></button>}
  </label>
  {children&&<div className={styles.toolbarFilters}>{children}</div>}
 </div>;
}

/** Interactive filter chips (replaces dead static count tags): clicking filters the worklist below. */
function FilterChips({label,items,active,onSelect,lang,lowThreshold}:{
 label:string;items:{value:string;label?:string;count:number}[];active:string;onSelect:(value:string)=>void;lang:Lang;lowThreshold?:number;
}){
 if(!items.length)return null;
 const fr=lang==="fr";
 return <div className={styles.counts}>
  <h4>{label}</h4>
  <div className={styles.chipRow} role="group" aria-label={label}>
   {items.map(i=>{
    const selected=active===i.value;
    const low=lowThreshold!==undefined&&i.count<=lowThreshold;
    return <button key={i.value} type="button" className={selected?styles.filterChipActive:styles.filterChip} data-low={low||undefined} aria-pressed={selected} onClick={()=>onSelect(selected?"":i.value)}>
     <span>{i.label??i.value}</span>
     <strong>{i.count}</strong>
    </button>;
   })}
   {active&&<button type="button" className={styles.clearChip} onClick={()=>onSelect("")}>{fr?"Tout afficher":"Clear filter"}</button>}
  </div>
 </div>;
}

/** A panel's list: rows when the reads succeeded, otherwise an explicit state. Supports expandable view when more than ROW_LIMIT rows match. */
function Rows({caption,columns,rows,rowKey,rowTone,phase,capped,t,screen,lang,filteredEmpty}:{
 caption:string;columns:Column<Row>[];rows:Row[];rowKey:(r:Row)=>string;rowTone?:(r:Row)=>Tone|undefined;
 phase:string;capped?:boolean;t:T;screen:string;lang:Lang;filteredEmpty?:boolean;
}){
 const [expanded,setExpanded]=useState(false);
 const fr=lang==="fr";
 const retry=useContext(Retry);
 if((phase??"loading")==="loading")return <HomeSkeleton lang={lang}/>;
 if(phase!=="ready"&&phase!=="empty")return <StateMessage {...stateFor(phase,t,<HomeRetry lang={lang} onRetry={retry.refresh}/>)!}/>;
 if(!rows.length)return <StateMessage kind="empty" message={filteredEmpty?(fr?"Aucun élément ne correspond au filtre actif.":"No records match the active filter."):t.empty}/>;
 const shown=expanded?rows:rows.slice(0,ROW_LIMIT);
 const total=capped?fill(t.atLeast,{n:rows.length}):String(rows.length);
 return <>
  <WorklistTable clinical caption={caption} columns={columns} rows={shown} rowKey={rowKey} rowTone={rowTone}/>
  <div className={styles.more}>
   <span>{fill(t.showing,{n:shown.length,m:total})}</span>
   <div className={styles.moreActions}>
    {rows.length>ROW_LIMIT&&(
     <button type="button" className={styles.expandBtn} onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>
      {expanded?<ChevronsDownUp aria-hidden="true"/>:<ChevronsUpDown aria-hidden="true"/>}{expanded?(fr?`Réduire (${ROW_LIMIT})`:`Show top ${ROW_LIMIT}`):(fr?`Afficher tout (${rows.length})`:`Show all (${rows.length})`)}
     </button>
    )}
    <Open screen={screen} t={t}/>
   </div>
  </div>
 </>;
}

const countText=(t:T,count:number|null,capped:boolean)=>count===null?"—":capped?fill(t.atLeast,{n:count}):String(count);

type StatusRow={key:string;label:string;phase:string|undefined;count:number|null;capped?:boolean;tone?:Tone;badge?:string;target?:string|null};
/** Counts by status as one compact list: quiet at zero, one placeholder while reading, "Try again" when a read failed. Never a tile per status. */
function StatusRows({label,rows,t}:{label:string;rows:StatusRow[];t:T}){
 const retry=useContext(Retry);
 const shown=rows.filter(r=>r.phase!=="denied"&&r.phase!=="off");
 if(shown.some(r=>(r.phase??"loading")==="loading"))return <HomeSkeleton lang={retry.lang}/>;
 if(shown.some(r=>r.phase!=="ready"&&r.phase!=="empty"))return <HomeFailed lang={retry.lang} onRetry={retry.refresh}/>;
 return <ul className={styles.statusRows} aria-label={label} data-status-rows>{shown.map(r=><li key={r.key} data-zero={!r.count||undefined}>
  <span>{r.label}</span>
  {r.count?<><strong>{countText(t,r.count,!!r.capped)}</strong>{r.badge&&<Badge tone={r.tone}>{r.badge}</Badge>}
   {r.target&&<Link className="button-open" href={r.target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,r.target!)}>{t.open}<ArrowRight aria-hidden="true"/></Link>}</>
   :<span className={styles.statusQuiet}>{t.empty}</span>}
 </li>)}</ul>;
}

// ---------------- main card and the column beside it ----------------
type Tab={id:string;label:string;phase:string;count?:number;capped?:boolean;node:ReactNode};
/** One card holds the work lists as tabs; every list stays in the page and the unselected ones are hidden. A count shows only after a successful read. */
function Board({tabs,side,t}:{tabs:Tab[];side:ReactNode;t:T}){
 const [picked,setPicked]=useState<string|null>(null);
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 const tab=tabs.some(x=>x.id===picked)?picked:tabs[0]?.id;
 const moveTab=(idx:number)=>{const next=tabs[idx];if(!next)return;setPicked(next.id);tabRefs.current[idx]?.focus();};
 return <div className={styles.board} data-span={12}>
  <div className={styles.queue} data-diagnostics-queue>
   <div className={styles.tabs} role="tablist" aria-label={t.lists}>{tabs.map((x,i)=>{
    const selected=x.id===tab;
    return <button key={x.id} ref={el=>{tabRefs.current[i]=el;}} type="button" role="tab" id={`diag-tab-${x.id}`} aria-selected={selected} aria-controls={`diag-panel-${x.id}`} tabIndex={selected?0:-1} onClick={()=>setPicked(x.id)} onKeyDown={e=>{
     if(e.key==="ArrowRight"){e.preventDefault();moveTab((i+1)%tabs.length);}
     else if(e.key==="ArrowLeft"){e.preventDefault();moveTab((i-1+tabs.length)%tabs.length);}
     else if(e.key==="Home"){e.preventDefault();moveTab(0);}
     else if(e.key==="End"){e.preventDefault();moveTab(tabs.length-1);}
    }}>
    {x.label}{x.count!==undefined&&(x.phase==="ready"||x.phase==="empty")&&<span> ({x.count}{x.capped?"+":""})</span>}</button>;})}</div>
   {tabs.map(x=><div key={x.id} role="tabpanel" id={`diag-panel-${x.id}`} aria-labelledby={`diag-tab-${x.id}`} hidden={x.id!==tab}>{x.node}</div>)}
  </div>
  <div className={styles.side}>{side}</div>
 </div>;
}

// ---------------- urgent strip ----------------
function UrgentStrip({role,reads,t,now}:{role:DiagnosticsRole;reads:Reads;t:T;now:number}){
 const retry=useContext(Retry);
 const items=urgentItems(role,reads,now,facilityDayOf(now)??undefined),down=failedReads(role,reads);
 const loading=SOURCES[role].some(s=>!reads[s.id]);
 // Nothing urgent is one quiet line above the worklist, not a card.
 if(!items.length&&!down)return <div data-span={12} data-calm className={styles.calm}>{loading?<HomeSkeleton lang={retry.lang} rows={1}/>:<StateMessage kind="empty" message={t.noUrgent}/>}</div>;
 return <div className={styles.banner} data-span={12} data-alert={items.length>0||undefined}><Panel id="diag-urgent" title={t.urgentTitle} icon={Siren} tone={items.length?"urgent":undefined}>
  {down>0&&<HomeFailed lang={retry.lang} onRetry={retry.refresh}/>}
  {items.length>0?<div data-urgent-strip><CriticalAlerts label={t.urgentTitle}>{items.map(item=>{const target=href(item.target);
   return <CriticalAlert key={item.id} id={item.id} title={(item.capped?fill(t.atLeast,{n:item.count}):item.count)+" "+(t.urgent as Record<string,string>)[item.id]} href={target} actionLabel={t.open} onNavigate={target?(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,target):undefined}/>;})}</CriticalAlerts></div>
   :loading?<HomeSkeleton lang={retry.lang} rows={1}/>:down===0?<StateMessage kind="empty" message={t.noUrgent}/>:null}
 </Panel></div>;
}

/**
 * The drawings scale their whole page to the window (transform from the top left corner). From the desktop width the drawn page is
 * laid out at its drawn size and zoomed to the width the home has, so every card, gap and text keeps the drawing's proportions.
 */
function useDrawnZoom(drawnWidth:number){
 const ref=useRef<HTMLDivElement>(null);const [zoom,setZoom]=useState<number|null>(null);
 // Before the first paint: measured after it, the page was seen at its drawn size and then shrank (TWO-14).
 useLayoutEffect(()=>{
  const box=ref.current?.parentElement;if(!box||typeof ResizeObserver==="undefined")return;
  const fit=()=>{const w=box.clientWidth;setZoom(window.matchMedia("(min-width:1200px)").matches&&w>0?Math.round(Math.min(1.4,Math.max(.5,w/drawnWidth))*1000)/1000:null);};
  const watch=new ResizeObserver(fit);watch.observe(box);fit();
  return()=>watch.disconnect();
 },[drawnWidth]);
 return {ref,style:zoom?{zoom}:undefined};
}

// ---------------- pharmacist ----------------
/** Who is signed in, for the welcome card: the name and, when the staff directory knows them, the job and department. */
export type Who={name:string|null;job:string|null;department:string|null};
function useWho(user?:string|null,person?:ShellPerson|null):Who{
 // The words of the top bar first (read by the server with the session), so the card never changes from the job to the person.
 const me=useCurrentStaff(),directory=useStaffDirectory(),entry=directory.find(me);
 return {name:person?.name||entry?.displayName?.trim()||user?.trim()||null,job:person?.title||entry?.role?.trim()||null,department:person?.department||entry?.department?.trim()||null};
}

/**
 * The key of the line with today's date. The server may write another day than the hospital's (its own clock runs on UTC, so just after midnight it is still
 * yesterday), and React keeps the server's text on such a line: a new key makes only this line afresh once in the browser, on the hospital's clock.
 */
function useDayKey():string{
 const [inBrowser,setInBrowser]=useState(false);
 useEffect(()=>{setInBrowser(true);},[]);
 return inBrowser?"browser":"server";
}

/**
 * The owner's approved pharmacy drawing (D:\Medicuria-drawings\5-pharmacy.html, 13 December 2026, first screen "Dashboard"), element
 * for element: welcome card, four count cards, the prescription queue beside the patient and prescription details, then quick actions,
 * common medicines and stock alerts. Figures and rows come only from the pharmacy and stores reads; a drawn element with no read keeps
 * its drawn place and says in one short line that it is not available yet. The interventions and the register checks that the drawing
 * does not put on the home are on their own pages: Dispensing (dispensing exceptions) and Returns & Waste (movements to witness).
 */
function PharmacyHome({reads,t,lang,now,who,readAt,round,refresh}:{reads:Reads;t:T;lang:Lang;now:number;who:Who;readAt:number|null;round:number;refresh:()=>void}){
 const fr=lang==="fr",w=(en:string,f:string)=>fr?f:en;
 const p=t.pharmacy,c=p.cols,g=TARGETS.pharmacy,medicine=useMedicineNames(lang),day=facilityDayOf(now)??undefined,v=pharmacyView(reads,now,{today:day,zone:facilityZone(),entries:medicine.entries,soonDays:useExpiryWarningDays()});
 const qPhase=combinedPhase(reads,["queue"]),dPhase=combinedPhase(reads,["dispenses"]);
 const stage=(s:string)=>(p.stage as Record<string,string>)[s]??s;
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState<""|"urgent"|"routine"|"counselling">("");
 const [filterOpen,setFilterOpen]=useState(false);
 const [picked,setPicked]=useState("");
 const [tab,setTab]=useState<"rx"|"history"|"allergies"|"notes">("rx");
 const [noteText,setNoteText]=useState(""),[noteErr,setNoteErr]=useState(""),[orderNotes,setOrderNotes]=useState<Row[]|null>(null),[notesFailed,setNotesFailed]=useState(false),[noteTick,setNoteTick]=useState(0);
 const noteIntents=useRef<Record<string,string>>({});
 // The drawn drawers open over the home, on the row that was pressed; nothing sends the pharmacist to another page and loses the prescription.
 const [ask,setAsk]=useState<DrawerAsk|null>(null);
 const openDrawer=(kind:"act"|"more"|"scan",order?:unknown)=>setAsk(a=>({n:(a?.n??0)+1,kind,order:order?String(order):undefined}));
 const [find,setFind]=useState("");
 const root=useRef<HTMLDivElement>(null);
 // Urgent as drawn: STAT, ASAP and URGENT; Normal: routine.
 const isUrgent=(r:Row)=>priorityRank(r.priority)<=2;
 const rows=useMemo(()=>{
  const term=search.trim().toLowerCase();
  return v.queue.filter(r=>{
   if(filter==="counselling"?r.counsellingRequired!==true:filter&&isUrgent(r)!==(filter==="urgent"))return false;
   return !term||[show(r.patientLabel),medicine(r.productCode),stage(r.stage),show(r.priority)].join(" ").toLowerCase().includes(term);
  });
 },[v.queue,filter,search,medicine]);
 const chosen=rows.find(r=>show(r.orderRef)===picked)??rows[0];
 const chosenAt=chosen?rows.indexOf(chosen):0;
 const allergy=usePatientAllergyStatus(typeof chosen?.patientRef==="string"?chosen.patientRef:null,lang);
 const allergyCount=allergy.status==="present"?Math.max(1,allergy.summary.split(", ").filter(Boolean).length):allergy.status==="none"?0:null;
 // Notes tab: the prescription's own pharmacist notes (append-only, V011), read and written through the pharmacy BFF.
 // Dose, frequency, duration, prescriber and dates: the medication service's own read of this prescription, as on the prescription page.
 const rxRef=chosen&&UUID_RE.test(String(chosen.orderRef??""))?String(chosen.orderRef).toLowerCase():"";
 const [rx,setRx]=useState<Row|null>(null);
 useEffect(()=>{setRx(null);if(!rxRef)return;let live=true;void medicationCall<Row>("GET","prescription/"+rxRef).then(r=>{if(live&&r.ok&&r.data&&typeof r.data==="object")setRx(r.data);});return()=>{live=false;};},[rxRef,round]);
 const words=(x:unknown)=>x?String(x).replace(/[_.-]+/g," "):"";
 const staff=useStaffNames(),prescriber=rx?.prescriberId?staffName(staff,String(rx.prescriberId),lang):"";
 // Cover: the approved credit or exemption on the patient's open account (billing service). A refused read stays a dash, never "no cover".
 // The cover is billing's own record: a job that may not read billing neither asks for it nor sees the empty chip (AGENTS section 6).
 const mayCover=useMayRead("billing");
 const coverRef=mayCover&&chosen&&UUID_RE.test(String(chosen.patientRef??""))?String(chosen.patientRef).toLowerCase():"";
 const [cover,setCover]=useState<Row|null>(null);
 useEffect(()=>{setCover(null);if(!coverRef)return;let live=true;void billingCall<Row>("GET","pharmacy-cover?"+new URLSearchParams({patient:coverRef}).toString()).then(r=>{if(live&&r.ok)setCover(r.data);});return()=>{live=false;};},[coverRef,round]);
 const covered=cover?.coverage&&typeof cover.coverage==="object"?cover.coverage as Row:null;
 const coverName=covered?[covered.kind==="CREDIT"?w("Credit","Crédit"):covered.kind==="EXEMPTION"?w("Exemption","Exonération"):words(covered.kind),covered.basisRef].filter(Boolean).join(" · "):"";
 const openCover=()=>setAsk(a=>({n:(a?.n??0)+1,kind:"cover",active:!!covered,lines:covered?[[w("Cover","Couverture"),coverName],...(covered.validUntil?[[w("Valid until","Valable jusqu’au"),when(lang,covered.validUntil,true)] as [string,string]]:[])]:[]}));
 const chosenRef2=chosen&&UUID_RE.test(String(chosen.orderRef??""))?String(chosen.orderRef):"";
 useEffect(()=>{setOrderNotes(null);setNotesFailed(false);setNoteText("");setNoteErr("");
  if(!chosenRef2)return;let live=true;
  void bff<Row[]>("pharmacy","GET","orders/"+chosenRef2+"/notes").then(r=>{if(!live)return;if(r.ok&&Array.isArray(r.data)){setOrderNotes(r.data);setNotesFailed(false);}else{setOrderNotes([]);setNotesFailed(true);}});
  return ()=>{live=false;};
 },[chosenRef2,noteTick]);
 const noteFor=useRef("");noteFor.current=chosenRef2;
 /** Keeps a pharmacy note on the open prescription. The key of a note is dropped only after a definite answer, so a retry after a lost reply never
  * writes it twice. */
 const saveNote=async()=>{
  const text=noteText.trim();if(!chosenRef2||!text||text.length>1000){setNoteErr(w("Write a note first","Écrire d’abord une note"));return;}
  const intent="notes/"+chosenRef2+" "+text;const key=noteIntents.current[intent]??(noteIntents.current[intent]=uuidV4());
  const r=await bff<Row>("pharmacy","POST","orders/"+chosenRef2+"/notes",{body:{note:text},idempotencyKey:key});
  if(r.ok||(r.status!==0&&r.status!==502&&r.status!==503&&r.status!==504))delete noteIntents.current[intent];
  if(noteFor.current!==chosenRef2)return;   // another prescription is open: its own note stays
  if(!r.ok){setNoteErr(serverMessage(r.error,lang));return;}
  setNoteText("");setNoteErr("");setNoteTick(n=>n+1);};
 // The drawn age and sex under the name: the patient registry read (the server decides whether this role may read it); "—" when it cannot be read.
 const chosenRef=typeof chosen?.patientRef==="string"&&UUID_RE.test(chosen.patientRef)?chosen.patientRef:"";
 const identity=usePatientIdentities(chosenRef?[chosenRef]:[])[chosenRef];
 const ageText=identityAge(identity,lang)||"—";
 const sexText=!identity||identity.loading?"—":/^f/i.test(String(identity.sex??""))?w("Female","Féminin"):/^m/i.test(String(identity.sex??""))?w("Male","Masculin"):w("Not recorded","Non renseigné");
 // The drawing's status words: one short word per stage, its full name on hover.
 const status=(r:Row)=>{const s=String(r.stage);
  if(stopped(r))return <span className={"pill"+" "+"Urgent"+" "+ph.pillS} title={w("Stop requested by the doctor","Arrêt demandé par le médecin")}>{w("Stop","Arrêt")}</span>;
  if(r.holdStatus==="ACTIVE")return <span className={"pill"+" "+"Pending"+" "+ph.pillS} title={show(r.holdReason)}>{w("On hold","Suspendue")}</span>;
  const [cls,en,f]=s==="verify"?["Pending","Pending","En attente"]:s==="release"?["Pending","2nd check","2e contrôle"]:s==="handover"?["Given","Ready","Prête"]:s==="denied"?[ph.Denied,"Denied","Refusée"]:["Verifying","In progress","En cours"];
  return <span className={"pill"+" "+cls+" "+ph.pillS} title={stage(s)}>{w(en,f)}</span>;};
 const priority=(r:Row)=>{const code=String(r.priority??"").toUpperCase(),label=(t.priority as Record<string,string>)[code]??show(r.priority);
  return <span className={"pill"+" "+(isUrgent(r)?"Urgent":"Normal")+" "+ph.pillP}><i className={"dot"} aria-hidden="true"/>{label}</span>;};
 const quantity=(r:Row)=>quantityWords(r.quantity,r.unit,lang)||"—";
 // Dose and instructions in words, as on the label: the record holds codes and amounts.
 const rxWords=rx?doseParts(rx,lang):null;
 // Dispense, Check, Hand over, Stop and Held open the drawing's one drawer for this prescription; the drawer decides by where it stands.
 const pharmacyAction=(r:Row)=>{
  if(!UUID_RE.test(String(r.orderRef??"")))return <span>—</span>;
  const label=stopped(r)?w("Stop","Arrêt"):r.holdStatus==="ACTIVE"?w("Held","Suspendue"):r.stage==="handover"?w("Hand over","Transmettre"):r.stage==="denied"?w("Review denial","Revoir refus"):r.stage==="release"?w("Check","Vérifier"):w("Dispense","Dispenser");
  return <button type="button" className={ph.dark} aria-haspopup="dialog" onClick={()=>openDrawer("act",r.orderRef)}>{label}</button>;
 };
 // The drawn dots open the More drawer: the next step, Show details, Ask the doctor, Put on hold.
 const more=(r:Row)=>UUID_RE.test(String(r.orderRef??""))?<button type="button" className={ph.phMoreBtn} aria-haspopup="dialog" onClick={()=>openDrawer("more",r.orderRef)} aria-label={w("More for ","Plus pour ")+show(r.patientLabel)} title={w("More","Plus")}><Ellipsis aria-hidden="true"/></button>:<span aria-hidden="true">—</span>;
 // HAZ-24: two patients of the same name in the whole queue are both marked, also when a filter or the page shows only one.
 const refs=v.queue.map(r=>String(r.patientRef??"").toLowerCase()).filter(x=>UUID_RE.test(x)),queuedWho=usePatientIdentities(refs);
 const same=sameNames(refs,id=>queuedWho[id]?.name?queuedWho[id]:{name:String(v.queue.find(r=>String(r.patientRef??"").toLowerCase()===id&&!UUID_RE.test(String(r.patientLabel??"")))?.patientLabel??"")});
 const urgentCount=v.queue.filter(isUrgent).length,normalCount=v.queue.length-urgentCount,counselCount=v.queue.filter(r=>r.counsellingRequired===true).length;
 // The top bar on this home: its barcode button opens the scan drawer, and what is typed in its search filters the queue.
 useEffect(()=>{
  const scan=(e:Event)=>{e.preventDefault();openDrawer("scan");},filterBar=(e:Event)=>{setSearch(String((e as CustomEvent<string>).detail??""));setPage(0);};
  window.addEventListener(SCAN_EVENT,scan);window.addEventListener(BAR_FILTER_EVENT,filterBar);
  return()=>{window.removeEventListener(SCAN_EVENT,scan);window.removeEventListener(BAR_FILTER_EVENT,filterBar);};
 },[]);
 // F3 puts the cursor in the top search box; where the bar has no box to type in, it opens the search.
 const focusTopSearch=()=>{const box=document.querySelector<HTMLInputElement>("[data-shell-bar-filter]");if(box)box.focus();else window.dispatchEvent(new Event("medicuria:open-search"));};
 const stopOn=new Set(v.stops.filter(e=>e.status!=="RESOLVED").map(e=>show(e.dispenseId).toLowerCase()));
 // The queue itself says when the doctor stopped a prescription before the release; the exception list only knows the later ones.
 const stopped=(r:Row)=>r.stopRequested===true||stopOn.has(show(r.latestDispenseId).toLowerCase());
 // The drawing's queue pages: eight rows a page, "Page 1 of 2" beside the title.
 const PER=8,pages=Math.max(1,Math.ceil(rows.length/PER)),[page,setPage]=useState(0),at=Math.min(page,pages-1),shown=rows.slice(at*PER,at*PER+PER);
 const known=(x:string)=>x==="ready"||x==="empty";
 // Low stock is judged by medicine: the stock, the approved reorder levels and the medicines list are all needed, or no figure is given.
 const lowReads=combinedPhase(reads,["stock","references"]),lowPhase=!known(lowReads)?lowReads:medicine.state==="ready"?"ready":medicine.state==="reading"?"loading":medicine.state==="refused"?"denied":"unavailable";
 // The card goes only when the role may read none of its three lists: a store the pharmacist may not open must not hide the pharmacy's own expired stock.
 const stockLists=["stock","references","reorder","expiry"].filter(id=>reads[id]?.phase!=="denied"),stockPhase=stockLists.length?combinedPhase(reads,stockLists):"denied";
 const go=(screen:string)=>href(screen);
 const nav=(e:MouseEvent<HTMLAnchorElement>,to:string)=>workspaceNavigationIntent(e,to);
 const notYet=w("Not available yet","Pas encore disponible");
 const stat=(k:number,icon:Icon,tone:string,title:string,n:ReactNode,sub:ReactNode,screen:string|null,trend?:ReactNode)=>{
  const body=<><span className={ph.phStatIcon+" "+tone}>{createElement(icon,{"aria-hidden":true})}</span><b>{title}</b><strong>{n}</strong>{trend}<small>{sub}</small></>;
  const to=screen?go(screen):undefined;
  return to?<Link key={k} href={to} className={ph.phCard+" "+ph.phStat+" "+ph["phStat"+k]} onClick={e=>nav(e,to)}>{body}</Link>:<div key={k} className={ph.phCard+" "+ph.phStat+" "+ph["phStat"+k]}>{body}</div>;
 };
 const qText=known(qPhase)?countText(t,v.queue.length,!!(reads.queue as Read)?.capped):"—";
 const dCapped=!!(reads.dispenses as Read)?.capped;
 // A change against yesterday, as drawn ("+12%"), only when both days were read in full and yesterday had any.
 const trend=(today:number,before:number)=>{
  if(!known(dPhase)||dCapped||before<=0)return <em className={ph.phTrend} title={notYet}>—</em>;
  const pct=Math.round((today/before-1)*100),up=pct>=0;
  return <em className={ph.phTrend+(up?"":" "+ph.phDown)}>{createElement(up?TrendingUp:TrendingDown,{"aria-hidden":true})}{(up?"+":"−")+Math.abs(pct)+"%"}<span className="visually-hidden">{w(" against yesterday"," par rapport à hier")}</span></em>;
 };
 const dShort=(phase:string)=>phase==="denied"?w("No access to this list","Pas d’accès à cette liste"):phase==="loading"?t.loading:phase==="login"?w("Sign in again","Reconnectez-vous"):w("Could not be read","Lecture impossible");
 // Stock alerts: one line per medicine, the most pressing first; each line opens the list where it is handled.
 const storeWord=w("Store supplies: ","Fournitures du magasin : ");
 const alerts:{key:string;name:string;units:string;word:string;cls:string;to:string;href?:string}[]=[...v.expired.map(r=>({key:"x"+show(r.batchId),name:medicine(r.productCode),units:quantityWords(r.onHand,"",lang)||"—",word:w("Expired","Périmé"),cls:"Urgent",to:g.stock,href:batchHref(r.batchId)??medicineHref(r.productCode)})),
  ...v.outOfStock.map(r=>({key:"o"+show(r.batchId),name:medicine(r.productCode),units:"0",word:w("Out","Rupture"),cls:"Urgent",to:g.stock,href:stockViewHref("out")})),
  // A medicine with an approved reorder level and no batch ever received is out as well: no batch line can name it.
  ...(known(lowPhase)?v.neverHeld:[]).map(m=>({key:"h"+m.id,name:m.listed?m.name:medicine(m.code),units:"0",word:w("Out","Rupture"),cls:"Urgent",to:g.stock,href:medicineHref(m.ref)})),
  // Low with nothing left at all already stands as Out.
  ...(known(lowPhase)?v.lowStock.filter(m=>Object.values(m.available).some(x=>x>0)):[]).map(m=>({key:"l"+m.id,name:m.listed?m.name:medicine(m.code),units:quantityText(m.available,m.units.length>1,lang),word:w("Low","Bas"),cls:"Urgent",to:g.stock,href:medicineHref(m.ref)})),
  ...v.nearExpiry.map(m=>({key:"n"+m.id,name:m.listed?m.name:medicine(m.code),units:Math.round((Date.parse(m.nearest)-Date.parse(day??facilityToday()))/864e5)+w(" d"," j"),word:w("Expiring","Expire bientôt"),cls:"Pending",to:g.stock,href:medicineHref(m.ref)})),
  ...v.blocked.map(r=>({key:"b"+show(r.batchId),name:medicine(r.productCode),units:quantityWords(r.onHand,"",lang)||"—",word:w("Held","Bloqué"),cls:"Pending",to:g.stock,href:medicineHref(r.productCode)})),
  // What the stores hold besides medicines, under its own name.
  ...v.storeLow.map(r=>({key:"sl"+show(r.itemId),name:storeWord+show(r.title??r.sku),units:quantityWords(r.usableAvailable,"",lang)||"—",word:w("Low","Bas"),cls:"Pending",to:g.stores})),
  ...v.storeNear.map(r=>({key:"sn"+[r.itemId,r.lot,r.bin].map(show).join("|"),name:storeWord+show(r.title??r.sku),units:show(r.daysToExpiry)+w(" d"," j"),word:w("Expiring","Expire bientôt"),cls:"Pending",to:g.stores}))];
 // Quick actions as drawn, with their keys (F2 to F5). Scan opens the drawn typed code lookup (camera scanning is not drawn).
 const canDispense=!!chosen&&UUID_RE.test(String(chosen.orderRef??""));
 const quick:[Icon,string,string|null,string,(()=>void)|undefined][]=[[ScanBarcode,w("Scan Prescription","Scanner l’ordonnance"),null,"F2",()=>openDrawer("scan")],[User,w("Find Patient","Trouver un patient"),null,"F3",focusTopSearch],
  // With no prescription waiting, F4 opens the queue page instead of an empty drawer.
  [Pill,w("Dispense","Dispenser"),canDispense?null:g.queue,"F4",canDispense?()=>openDrawer("act",chosen!.orderRef):undefined],[MessageCircle,w("Patient Counselling","Conseil au patient"),g.handover,"F5",undefined]];
 useEffect(()=>{
  const onKey=(e:KeyboardEvent)=>{
   if(!["F2","F3","F4","F5"].includes(e.key)||e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
   const tile=root.current?.querySelector<HTMLElement>(`[data-key="${e.key}"]`);
   if(!tile||tile.matches(":disabled"))return;
   e.preventDefault();tile.click();
  };
  window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);
 },[]);
 const dayKey=useDayKey();
 // The hospital's own day, "Saturday, 12 December 2026" as drawn; French writes no comma.
 const today=(()=>{const at=new Date(now),zone=facilityZone()??undefined,day=new Intl.DateTimeFormat(lang,{weekday:"long",timeZone:zone}).format(at),part=(o:Intl.DateTimeFormatOptions)=>new Intl.DateTimeFormat(lang,{...o,timeZone:zone}).format(at);
  return day+(fr?" ":", ")+[part({day:"numeric"}),part({month:"long"}),part({year:"numeric"})].join(" ");})();
 const items=urgentItems("pharmacy",reads,now,day),down=failedReads("pharmacy",reads);
 const drawn=useDrawnZoom(1378);
 // The hospital's own seal behind the home, cards as flat glass (drawn 17 December 2026). No seal uploaded: the home stays plain.
 const facility=useFacilityProfile(),seal=facility.values.sealBase64&&facility.values.sealMediaType?`url(data:${facility.values.sealMediaType};base64,${facility.values.sealBase64})`:null;
 const filters=[["",w("All","Toutes"),v.queue.length],["urgent","Urgent",urgentCount],["routine",w("Normal","Normales"),normalCount],["counselling",w("Counselling","Conseil"),counselCount]] as const;
 const pickFilter=(value:typeof filter)=>{setFilter(value);setPage(0);setFilterOpen(false);};
 // Patient History tab: this patient's dispenses in the pharmacy's dispenses read, latest first.
 const history=chosen?v.dispenses.filter(d=>show(d.patientRef)===show(chosen.patientRef)&&show(d.patientRef)!=="—").slice(0,5):[];
 const DISPENSE_WORD:Record<string,[string,string]>={RESERVED:["Stock reserved","Stock réservé"],RELEASE_REQUESTED:["Awaiting release","En attente de libération"],PREPARED:["Awaiting release","En attente de libération"],
  CONSUME_PENDING:["Outcome unknown","Résultat inconnu"],AUTHORIZED:["Ready to hand over","Prête à remettre"],DENIED:["Release denied","Libération refusée"],HANDED_OVER:["Handed over","Remis"],
  RECONCILED:["Handed over, reconciled","Remis, rapproché"],RESERVATION_RELEASED:["Reservation released","Réservation libérée"]};
 const dispenseWord=(s:unknown)=>{const x=DISPENSE_WORD[String(s??"")];return x?w(x[0],x[1]):show(s);};
 // Common Medicines: the medicines handed over most often in the dispenses read; the search narrows the tiles.
 const commonTiles=v.common.map(m=>{const full=medicine(m.value),cut=full.indexOf(" · ");return {code:m.value,name:cut>0?full.slice(0,cut):full,form:cut>0?full.slice(cut+3):"",count:m.count};})
  .filter(m=>!find.trim()||(m.name+" "+m.form).toLowerCase().includes(find.trim().toLowerCase()));
 const drugInfo=go("M30-S02");
 // A long name or post takes a second line in smaller letters (data-long), so neither is cut.
 const jobLine=[who.job?jobTitle(who.job,lang):who.name?p.title:null,departmentName(who.department,lang)??p.title].filter((x,i,a)=>x&&a.indexOf(x)===i).join(" | ");

 return <Dw5><div className={ph.phHome} lang={lang} data-seal-home={seal?"":undefined} style={seal?{"--hospital-seal":seal} as CSSProperties:undefined} data-role-home data-diagnostics-home="pharmacy" ref={root}>
  <h1 id="my-work" className="visually-hidden">{HOME_TEXT[lang].title}</h1>
  {/* Below the drawn desktop page (no drawing there, the app's own layout): stop requests, STAT prescriptions, expired stock and denied
      releases show above the cards when there are any. On the drawn page they are where the drawing puts them: the Stop and Denied status
      pills and actions in the queue rows, STAT as Urgent in the queue, expired stock first in Stock Alerts; and on the Prescription Queue page. */}
  {!drawn.style&&(items.length>0||down>0)&&<Retry.Provider value={{refresh,lang}}><UrgentStrip role="pharmacy" reads={reads} t={t} now={now}/></Retry.Provider>}
  <div className={ph.phFit}><div className={ph.phCanvas} ref={drawn.ref} style={drawn.style}>
   <section className={ph.phWelcome} data-long={(who.name??p.title).length>15||jobLine.length>30?"":undefined} aria-label={w("Welcome","Bienvenue")}><span>{w("Welcome back,","Bon retour,")}</span><b title={who.name??p.title}>{who.name??p.title}</b>
    <small title={jobLine}>{jobLine}</small><small key={dayKey} suppressHydrationWarning>{today}</small></section>
   <div className={ph.phKpis} data-kpi-row role="group" aria-label={p.kpis}>
    {stat(0,FileText,ph.phBlueBg,w("Prescription Queue","File des ordonnances"),qText,
     known(qPhase)?<><span className={ph.phRed}>{w(`${urgentCount} Urgent`,`${urgentCount} urgentes`)}</span>{w(` · ${normalCount} Normal · ${counselCount} couns.`,` · ${normalCount} normales · ${counselCount} cons.`)}</>:stateFor(qPhase,t)?.message,g.queue)}
    {stat(1,Check,ph.phGreenBg,w("Dispensed Today","Dispensés aujourd’hui"),known(dPhase)?countText(t,v.givenToday.length,dCapped):"—",
     known(dPhase)?w("vs yesterday","par rapport à hier"):dShort(dPhase),"M28-S04",
     trend(v.givenToday.length,v.givenYesterday.length))}
    {stat(2,Package,ph.phRedBg,w("Low Stock Items","Articles en stock bas"),known(lowPhase)?countText(t,v.lowStock.length,false):"—",
     known(lowPhase)?<><ArrowDownRight aria-hidden="true"/>{w("Requires attention","Attention requise")}</>:dShort(lowPhase),g.stock)}
    {stat(3,Users,ph.phBlueBg,w("Patients Served","Patients servis"),known(dPhase)?(dCapped?fill(t.atLeast,{n:v.servedToday}):String(v.servedToday)):"—",
     known(dPhase)?w("Today","Aujourd’hui"):dShort(dPhase),"M08-S01",trend(v.servedToday,v.servedYesterday))}
   </div>
   <div className={ph.pharmacyWork}>
    <section id="diag-queue" className={ph.phCard+" "+ph.phQueue} aria-labelledby="ph-queue-title">
     <div className={ph.phQueueHead}><h2 id="ph-queue-title" className={ph.phH}>{w("Prescription Queue","File des ordonnances")} <span>({qText})</span></h2>
      {/* Drawn: "‹ Page 1 of 2 ›" beside the title, shown only when the queue has more than one page (more than 8 rows). */}
      {rows.length>PER&&<span className={ph.phPager}><button type="button" onClick={()=>setPage(at-1)} disabled={at<1} aria-label={w("Previous page","Page précédente")}><ChevronLeft aria-hidden="true"/></button>
       {w(`Page ${at+1} of ${pages}`,`Page ${at+1} sur ${pages}`)}<button type="button" onClick={()=>setPage(at+1)} disabled={at>=pages-1} aria-label={w("Next page","Page suivante")}><ChevronRight aria-hidden="true"/></button></span>}
      <span className={ph.phAuto} title={readAt!==null?fill(t.updated,{t:when(lang,readAt)}):undefined}><i className={"dot"} aria-hidden="true"/>{w("Auto refresh","Actualisation auto")}</span>
      <button type="button" className={ph.phRefresh} onClick={refresh} aria-label={w("Refresh","Actualiser")} data-home-refresh><RefreshCw aria-hidden="true"/></button></div>
     <div className={ph.phFilters} role="group" aria-label={p.stageCounts}>
      {filters.map(([value,label,n])=>
       <button key={value||"all"} type="button" className={ph.tbtn+(value==="urgent"?" "+ph.toneUrgent:value==="routine"?" "+ph.toneNormal:value==="counselling"?" "+ph.toneCounsel:"")} aria-pressed={filter===value} onClick={()=>pickFilter(value)}>{value&&<i className={"dot"} aria-hidden="true"/>}{label} ({known(qPhase)?n:"—"})</button>)}
     </div>
     <label className={ph.phSearch}><Search aria-hidden="true"/><input type="search" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} placeholder={w("Search in queue...","Chercher dans la file...")} aria-label={w("Search in queue","Chercher dans la file")} autoComplete="off"/></label>
     <div className={ph.phFilterWrap}>
      <button type="button" className={ph.tbtn+" "+ph.phFilterBtn} aria-expanded={filterOpen} aria-controls="ph-filter-menu" onClick={()=>setFilterOpen(o=>!o)} onKeyDown={e=>{if(e.key==="Escape")setFilterOpen(false);}}><Filter aria-hidden="true"/>{w("Filter","Filtrer")}</button>
      {filterOpen&&<div id="ph-filter-menu" className={ph.phFilterMenu} role="group" aria-label={w("Filter","Filtrer")} onKeyDown={e=>{if(e.key==="Escape")setFilterOpen(false);}}>
       {filters.map(([value,label])=><button key={value||"all"} type="button" className={ph.tbtn} aria-pressed={filter===value} onClick={()=>pickFilter(value)}><Filter aria-hidden="true"/>{label}</button>)}</div>}
     </div>
     {qPhase!=="ready"||!rows.length?<div className={ph.phScroll}><Rows t={t} lang={lang} screen={g.queue} phase={qPhase} caption={p.queue} rows={[]} filteredEmpty={qPhase==="ready"&&v.queue.length>0} rowKey={r=>show(r.orderRef)} columns={[]}/></div>
     :<div className={ph.phScroll+" list-rows-wrap"} tabIndex={0} role="region" aria-label={p.queue}><table className={"list-rows "+ph.phTable} aria-label={p.queue}>
      <colgroup><col style={{width:"4.67%"}}/><col style={{width:"7%"}}/><col style={{width:"20.88%"}}/><col style={{width:"18.8%"}}/><col style={{width:"13.51%"}}/><col style={{width:"13.76%"}}/><col style={{width:"11.79%"}}/><col/></colgroup>
      <thead><tr>
       <th scope="col">#</th><th scope="col">{w("Time","Heure")}</th><th scope="col">{c.patient}</th><th scope="col">{w("Prescription","Ordonnance")}</th><th scope="col">{c.priority}</th><th scope="col">{c.status}</th><th scope="col">{w("Actions","Actions")}</th><th scope="col"><span className="visually-hidden">{w("More","Plus")}</span></th></tr></thead>
      <tbody>{shown.map((r,k)=>{const i=at*PER+k,key=show(r.orderRef),on=r===chosen,name=show(r.patientLabel);return <tr key={key} data-handed={on||undefined}>
       <td data-label="#">{i+1}</td>
       <td data-label={w("Time","Heure")}>{r.updatedAt||r.orderedAt?clock(r.updatedAt??r.orderedAt):"—"}</td>
       <td data-primary="" data-label={c.patient}><button type="button" className={ph.phPick} aria-pressed={on} data-pick="" onClick={()=>{setPicked(key);setTab("rx");}}><span className={ph.phAv+" "+ph["av"+(i%8)]} aria-hidden="true">{initials(name)}</span><span>{name}</span></button><SameNameNote is={same.get(String(r.patientRef??"").toLowerCase())} lang={lang}/></td>
       <td data-label={w("Prescription","Ordonnance")}><span className={ph.phPresc}>{medicine(r.productCode)}</span><small>{quantity(r)}</small></td>
       <td data-label={c.priority}>{priority(r)}</td>
       <td data-label={c.status}>{status(r)}</td>
       <td data-label="Action">{pharmacyAction(r)}</td>
       <td data-label={w("More","Plus")}>{more(r)}</td></tr>;})}</tbody></table></div>}
    </section>
    <section id="diag-detail" className={ph.phCard+" "+ph.phDetail} aria-labelledby="ph-detail-title"><h2 id="ph-detail-title" className={ph.phH}>{w("Patient & Prescription Details","Détails du patient et de l’ordonnance")}</h2>
     {/* The drawn "Patient Verified" pill stays hidden: no read yet says whether this patient's identity was checked, and the screen never makes that claim (P20). */}
     {!chosen?<div className={ph.phTabBody}><StateMessage {...(known(qPhase)?{kind:"empty",message:w("No prescription to show.","Aucune ordonnance à afficher.")}:stateFor(qPhase,t)??{kind:"loading",message:t.loading}) as StateProps}/></div>:<>
     <div className={ph.phBox}><span className={ph.phBigAv+" "+ph["av"+(chosenAt%8)]} aria-hidden="true">{initials(show(chosen.patientLabel))}</span>{prescriptionHref(chosen.orderRef)?<b><Link href={prescriptionHref(chosen.orderRef)!} className={ph.phName} onClick={e=>nav(e,prescriptionHref(chosen.orderRef)!)} aria-label={w("Open the full prescription of ","Ouvrir l’ordonnance complète de ")+show(chosen.patientLabel)}>{show(chosen.patientLabel)}</Link></b>:<b>{show(chosen.patientLabel)}</b>}
      {/* Drawn: prescription number • date time. No read gives a prescription number, so it is a dash. */}
      <span>—{chosen.updatedAt||chosen.orderedAt?<>{" \u00a0•\u00a0 "}{when(lang,chosen.updatedAt??chosen.orderedAt,true)}{" \u00a0"}{clock(chosen.updatedAt??chosen.orderedAt)}</>:null}</span>
      <p className={ph.phFacts}><span><IconCalendar aria-hidden="true"/>{ageText}</span><span><UserRound aria-hidden="true"/>{sexText}</span><span title={notYet}><Phone aria-hidden="true"/>—</span></p>
      {/* The drawn cover chip opens the cover pop-up. The name is what billing recorded for this patient; no insurer is written in the code. */}
      {mayCover&&<><button type="button" className={ph.phCnps} disabled={!cover} aria-haspopup="dialog" title={cover?coverName||w("No cover","Aucune couverture"):notYet} onClick={openCover}><ShieldHalf aria-hidden="true"/><span>{coverName||w("Cover","Couverture")}</span></button>
      <p className={ph.phCover} title={cover?undefined:notYet}><i className={"dot"} data-on={covered?"":undefined} aria-hidden="true"/>{w("Coverage","Couverture")} {cover?covered?w("Active","active"):w("None","aucune"):"—"}</p></>}</div>
     <div className={ph.phTabs} role="group" aria-label={w("Details","Détails")}>
      {([["rx",w("Prescription","Ordonnance")],["history",w("Patient History","Historique")],["allergies",w("Allergies","Allergies")],["notes",w("Notes","Notes")]] as const).map(([id,label])=>
       <button key={id} type="button" className={ph.tbtn} aria-pressed={tab===id} onClick={()=>setTab(id)}>{label}{id==="allergies"&&<b title={allergy.status==="unknown"?allergyGapWords(allergy.why,lang):undefined}>{allergyCount??"—"}</b>}</button>)}
     </div>
     <div className={ph.phTabBody}>
      {tab==="rx"?<><table className={ph.phMeds} aria-label={w("Medicines on the prescription","Médicaments de l’ordonnance")}>
        <colgroup><col style={{width:"7.2%"}}/><col style={{width:"30.9%"}}/><col style={{width:"17.6%"}}/><col style={{width:"12.8%"}}/><col/></colgroup>
        <thead><tr><th scope="col">#</th><th scope="col">{w("Medicine","Médicament")}</th><th scope="col">{w("Dose","Dose")}</th><th scope="col">{w("Qty","Qté")}</th><th scope="col">{w("Instructions","Instructions")}</th></tr></thead>
        <tbody><tr><td>1</td><td>{medicineHref(chosen.productCode)?<b><Link href={medicineHref(chosen.productCode)!} className={ph.phName} onClick={e=>nav(e,medicineHref(chosen.productCode)!)}>{medicine(chosen.productCode)}</Link></b>:<b>{medicine(chosen.productCode)}</b>}</td><td title={rxWords?.dose?undefined:notYet}>{rxWords?.dose||"—"}</td><td>{quantity(chosen)}</td><td title={rx?undefined:notYet}>{[rxWords?.route,rxWords?.frequency,rxWords?.duration].filter(Boolean).join(" · ")||"—"}</td></tr></tbody></table>
       {/* Dose and instructions come from the prescription itself; a dash when this role may not read it. */}</>
      :tab==="allergies"?(allergy.status==="present"?<div className={"w"+" "+ph.wr}><AlertTriangle aria-hidden="true"/><span><b>{allergy.summary}</b></span></div>
       :allergy.status==="none"?<div className={"w"+" "+ph.wk}><CheckCircle2 aria-hidden="true"/><span>{allergyWords(allergy,lang)}</span></div>
       :<div className={"w"+" "+ph.wr}><AlertTriangle aria-hidden="true"/><span>{allergyGapWords(allergy.status==="unknown"?allergy.why:undefined,lang)}</span></div>)
      :tab==="history"?(!known(dPhase)?<p className={ph.phNote}>{dShort(dPhase)}</p>:history.length===0?<p className={ph.phNote}>{w("No dispensing recorded for this patient.","Aucune dispensation enregistrée pour ce patient.")}</p>
       :<ul className={ph.phHistory}>{history.map(d=><li key={show(d.dispenseId)} className={"m"}><b>{when(lang,d.reservedAt,true)}</b><br/>{medicine(d.productCode)} × {quantity(d)} · {dispenseWord(d.status)}</li>)}</ul>)
      :<>{notesFailed?<p className={ph.phNote}>{w("Notes could not be read.","Les notes n’ont pas pu être lues.")}</p>
       :orderNotes&&orderNotes.length>0&&<ul className={ph.phHistory}>{orderNotes.map((n,oi)=><li key={oi} className={"m"}><b>{n.recordedAt?when(lang,String(n.recordedAt),true):""}</b><br/>{show(n.note)}</li>)}</ul>}
       <textarea className={ph.phNotes} aria-label={w("Note","Note")} placeholder={w("Write a note for this prescription","Écrire une note pour cette ordonnance")} value={noteText} onChange={e=>{setNoteText(e.target.value);setNoteErr("");}}/>
       <div className={ph.phNoteBar}><button type="button" className={ph.b+" "+ph.bp} disabled={!noteText.trim()} onClick={()=>void saveNote()}>{w("Save note","Enregistrer la note")}</button>{noteErr&&<span role="alert">{noteErr}</span>}</div></>}
     </div>
     <div className={ph.phFoot}><span aria-hidden="true"><User/></span><p title={prescriber?undefined:notYet}><span className={"g"}>{w("Prescriber","Prescripteur")}</span><br/><b>{prescriber||"—"}</b><br/><span className={"g"}>{rx?.prescribedAt?when(lang,rx.prescribedAt,true):"—"}</span></p><i aria-hidden="true"/>
      <span aria-hidden="true"><FileText/></span><p><span className={"g"}>{w("Prescription Type","Type d’ordonnance")}</span><br/><b>{(t.priority as Record<string,string>)[String(chosen.priority??"").toUpperCase()]??show(chosen.priority)}</b><br/><span className={"g"}>{w("Valid until: —","Valable jusqu’au : —")}</span></p></div></>}
    </section>
   </div>
   <nav className={ph.phCard+" "+ph.phQuick} aria-label={w("Quick Actions","Actions rapides")} data-home-actions><h2 className={ph.phH}>{w("Quick Actions","Actions rapides")}</h2><div>
    {quick.map(([I,label,screen,key,before])=>{const to=screen?go(screen):undefined;
     const body=<><I aria-hidden="true"/><span>{label}</span><small aria-hidden="true">{key}</small></>;
     return to?<Link key={label} href={to} className={ph.phQTile} data-key={key} aria-keyshortcuts={key} onClick={e=>{before?.();nav(e,to);}}>{body}</Link>
      :before?<button key={label} type="button" className={ph.phQTile} data-key={key} aria-keyshortcuts={key} aria-haspopup={key==="F3"?undefined:"dialog"} onClick={before}>{body}</button>
      :<button key={label} type="button" className={ph.phQTile} disabled data-key={key} title={notYet}>{body}</button>;})}
   </div>
   </nav>
   <section className={ph.phCard+" "+ph.phCommon} aria-labelledby="ph-common-title"><h2 id="ph-common-title" className={ph.phH}>{w("Common Medicines","Médicaments courants")}</h2>
    <label className={ph.phFind}><Search aria-hidden="true"/><input type="search" value={find} onChange={e=>setFind(e.target.value)} placeholder={w("Search medicine...","Chercher un médicament...")} aria-label={w("Search medicine","Chercher un médicament")} autoComplete="off"/></label>
    <button type="button" className={ph.phScan} aria-haspopup="dialog" aria-label={w("Scan medicine","Scanner un médicament")} onClick={()=>openDrawer("scan")}><Barcode aria-hidden="true"/></button>
    {drugInfo&&<Link href={drugInfo} className={ph.phLink+" "+ph.phCommonAll} onClick={e=>nav(e,drugInfo)}>{w("View All","Tout voir")}</Link>}
    {!known(dPhase)?<p className={ph.phMsg}>{dShort(dPhase)}</p>:commonTiles.length===0?<p className={ph.phMsg}>{find.trim()?w("No medicine matches.","Aucun médicament ne correspond."):w("No medicine handed over yet in the dispenses that could be read.","Aucun médicament remis dans les dispensations lues.")}</p>
    :<ul className={ph.phTiles} aria-label={w("Medicines handed over most often","Médicaments les plus remis")}>{commonTiles.map(m=>{const to=medicineHref(m.code);
     const body=<><span className={ph.phBoxPic} aria-hidden="true"/><b>{m.name}</b><span className={"g"}>{m.form||"—"}</span></>;
     return <li key={m.code}>{to?<Link href={to} className={ph.phTile} onClick={e=>nav(e,to)} title={w(`${m.count} handed over`,`${m.count} remis`)}>{body}</Link>:<span className={ph.phTile}>{body}</span>}</li>;})}</ul>}
   </section>
   {/* AGENTS §6: a list this viewer may not read is left out, not shown as a refusal card. */}
   {stockPhase!=="denied"&&<section id="diag-stock" className={ph.phCard+" "+ph.phStock}><div className={ph.phStockHead}><h2 className={ph.phH}>{w("Stock Alerts","Alertes de stock")}</h2>
    {go(g.stock)&&<Link href={go(g.stock)!} className={ph.phLink} onClick={e=>nav(e,go(g.stock)!)}>{w("View All","Tout voir")}</Link>}</div>
    {!known(stockPhase)?<p className={ph.phMsg}>{stateFor(stockPhase,t)?.message}</p>:alerts.length===0?<p className={ph.phMsg}>{w("No stock alert.","Aucune alerte de stock.")}</p>
    :<ul aria-label={p.stockAlerts}>{alerts.slice(0,5).map(a=>{const to=a.href??go(a.to);const body=<><PillBottle aria-hidden="true"/><span>{a.name}</span><strong>{a.units}{/\d$/.test(a.units)?w(" units"," unités"):""}</strong><span className={"pill"+" "+ph.pillA+" "+a.cls}>{a.word}</span></>;
     return <li key={a.key}>{to?<Link href={to} onClick={e=>nav(e,to)}>{body}</Link>:<a>{body}</a>}</li>;})}</ul>}
   </section>}
  </div></div>
  {/* Outside the zoomed canvas, so a drawer is never scaled with the page. A finished step reads the home again. */}
  {ask&&<Suspense fallback={null}><PharmacyDrawers ask={ask} onChanged={refresh}/></Suspense>}
 </div></Dw5>;
}

// ---------------- laboratory ----------------
// The owner's approved laboratory drawing, card for card. Figures come only from reads; what has no source says so.
// Drawn words and order. "Released" counts the verified orders whose report is released (releasedAt on the order list row, contract M11 orders reads).
// "Validated" is every verified order not released yet, so no order is counted twice; "In progress" is received plus entered, as drawn.
const WORK=[{key:"validated",en:"Released",fr:"Libérés",from:[]},{key:"progress",en:"In progress",fr:"En cours",from:["RECEIVED","PROCESSED"]},
 {key:"pending",en:"Pending",fr:"En attente",from:["REQUESTED","ACCEPTED","COLLECTED"]},{key:"validate",en:"Validated",fr:"Validés",from:["VERIFIED"]},{key:"rejected",en:"Rejected",fr:"Rejetés",from:["RECOLLECT_REQUIRED"]}] as const;
const clock=(v:unknown)=>parseMs(v)===null?"—":showTime(String(v),{part:"time"});
/** Laboratory home: the time as drawn, hours and minutes only (also "10:15 PM" in a 12-hour hospital). The full text, with any time-zone note,
 * stays in the cell title, so the column never shows a cut "22:…". */
const labClock=(v:unknown)=>{const full=clock(v);return {text:/^\d{1,2}:\d{2}(?: [AP]M)?/.exec(full)?.[0]??full,full};};
function LabTime({at}:{at:unknown}){const c=labClock(at);return <td className={lab.lhTime} title={c.full===c.text?undefined:c.full}>{c.text}</td>;}
const initials=(name:string)=>name.split(/\s+/).filter(Boolean).slice(0,2).map(x=>x[0]).join("").toUpperCase();

/** The welcome name is never cut: from the drawn 27 px it shrinks to fit the card, down to 17 px; a longer name then wraps. */
function useFitName(name:string,zoom?:unknown){
 const ref=useRef<HTMLElement>(null);const [size,setSize]=useState<number|null>(null);
 // Before the first paint, so a long name is not seen large and then small.
 useLayoutEffect(()=>{
  const el=ref.current;if(!el)return;
  // Measured at the drawn 27 px with no wrapping; what React set is put back at once, so a re-measure that finds the same size (no re-render)
  // never leaves the name at 27 px and cut (fault seen on the demo, 13 December). Below 15 px the name wraps instead, as on the doctor home.
  const fitNow=()=>{const size=el.style.fontSize,fit=el.getAttribute("data-fit");el.style.fontSize="";el.removeAttribute("data-fit");
   const room=el.clientWidth,need=el.scrollWidth;
   el.style.fontSize=size;if(fit)el.setAttribute("data-fit",fit);
   setSize(room>0&&need>room?Math.max(15,Math.floor(27*room/need*10)/10):null);};
  fitNow();
  if(typeof ResizeObserver==="undefined")return;
  const watch=new ResizeObserver(fitNow);watch.observe(el.parentElement??el);return()=>watch.disconnect();
 },[name,zoom]);
 return {ref,style:size?{fontSize:size+"px"}:undefined,wrap:size===15};
}

/** The value in force of each of the latest result orders (`correcting`: a correction of it waits): the list reads carry no values, so those of up to five orders are read together, in one call. */
function useResultValues(orders:string[]){
 const [values,setValues]=useState<Record<string,{text:string;correcting:boolean}>>({});
 const key=orders.join(",");
 useEffect(()=>{
  if(!key)return;
  const controller=new AbortController();
  fetch("/api/lab/proxy/results/first/"+key.toLowerCase(),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal:controller.signal})
   .then(async res=>{const body=await res.json() as {results?:Row[]};if(!res.ok||!Array.isArray(body.results))return;
    setValues(Object.fromEntries(body.results.map(r=>[String(r.orderId),{text:[r.valueNumeric??r.valueText,r.unit].filter(x=>x!==null&&x!==undefined&&x!=="").join(" "),correcting:r.beingCorrected===true}])));})
   .catch(()=>{});
  return ()=>controller.abort();
 },[key]);
 return values;
}

function LabHome({reads,t,lang,now,who,round}:{reads:Reads;t:T;lang:Lang;now:number;who:Who;round:number}){
 const fr=lang==="fr",w=(en:string,f:string)=>fr?f:en;
 const l=t.laboratory,v=labView(reads,now),g=TARGETS.laboratory;
 const facility=useFacilityProfile() as {name?:string|null};
 const [filter,setFilter]=useState<""|"ROUTINE"|"URGENT"|"STAT">("");
 const [opened,setOpened]=useState("");
 // The drawn side panels of this page: the scan panel, the two waiting lists of the quick actions, and one machine's log.
 const [panel,setPanel]=useState<""|"scan"|"enter"|"validate">(""),[machine,setMachine]=useState<Row|null>(null);
 // The top bar's scan button sends this event on every page (SHELL_SCAN_EVENT in AppShell, which this file must not import: the shell loads it).
 useEffect(()=>{const open=()=>setPanel("scan");window.addEventListener("medicuria:scan-barcode",open);return()=>window.removeEventListener("medicuria:scan-barcode",open);},[]);
 // The hospital's own time targets for a STAT and an urgent sample (GET lab-settings); a priority without a target is never called late.
 const [targets,setTargets]=useState<{stat:number|null;urgent:number|null}>({stat:null,urgent:null});
 useEffect(()=>{let live=true;void readLabSettings().then(r=>{if(!live||!r)return;const m=(x:unknown)=>{const n=Number(x);return Number.isFinite(n)&&n>0?n:null;};setTargets({stat:m(r.statTurnaroundMinutes),urgent:m(r.urgentTurnaroundMinutes)});});return()=>{live=false;};},[]);
 const [analyzers,setAnalyzers]=useState<Row[]|null>(null);
 useEffect(()=>{let live=true;void bff<{analyzers:Row[]}>("lab","GET","analyzers").then(r=>{if(live)setAnalyzers(r.ok&&Array.isArray(r.data?.analyzers)?r.data.analyzers:null);});return()=>{live=false;};},[]);
 const labStock=useLabStock();
 const stockCount=(f:(l:NonNullable<typeof labStock.lots>[number])=>boolean)=>labStock.lots?new Set(labStock.lots.filter(f).map(l=>l.itemId)).size:null;
 const stockFigures=[stockCount(l=>!l.low&&l.statusWord!=="EXPIRED"&&l.statusWord!=="EXPIRING"),labStock.lowUnread?null:stockCount(l=>l.low),stockCount(l=>l.statusWord==="EXPIRED"),stockCount(l=>l.statusWord==="EXPIRING")];
 const ordersOf=(status:string)=>{const r=reads[("orders-"+status) as keyof Reads] as Read|undefined;return r&&"rows" in r&&Array.isArray(r.rows)?r.rows as Row[]:[];};
 const recent=[...ordersOf("PROCESSED"),...ordersOf("VERIFIED")].sort((a,b)=>String(b.requestedAt??"").localeCompare(String(a.requestedAt??""))).slice(0,5);
 const values=useResultValues(recent.map(r=>String(r.orderId??"")).filter(x=>UUID_RE.test(x)));
 const patientName=usePatientNames([...recent,...v.bench,...v.open].map(r=>typeof r.patientId==="string"?r.patientId:null));
 // HAZ-24: two patients of the same name in the laboratory's lists are both marked.
 const listedIds=[...recent,...v.bench,...v.open].map(r=>String(r.patientId??"").toLowerCase()).filter(x=>UUID_RE.test(x)),listedWho=usePatientIdentities(listedIds);
 const same=sameNames(listedIds,id=>listedWho[id]);
 const onBench=(r:Row)=>r.specimenId!==undefined&&r.specimenId!==null;
 const toVerify=(r:Row)=>onBench(r)&&Number(r.enteredResults??0)>0;
 const queue=[...v.open,...v.bench].sort((a,b)=>priorityRank(a.priority)-priorityRank(b.priority));
 const of=(p:string)=>queue.filter(r=>String(r.priority)===p);
 const shown=filter?of(filter):queue;
 const testNames=useHomeTestNames();
 const tests=(r:Row)=>namedTests(r,testNames,lang)||show(r.accessionNo);
 const nameOf=(r:Row)=>{const id=String(r.patientId??"");return UUID_RE.test(id)?patientName(id):show(r.accessionNo);};
 // Drawing: avatar, the name and under it the sample number; the name opens the patient's tests.
 const person=(r:Row)=>{
  const id=String(r.patientId??""),name=nameAlone(String(nameOf(r)));
  // Drawing: the full name and, under it, the patient number; the specimen number only when the row has no patient reference.
  const second=UUID_RE.test(id)?recordNumber(id):show(r.accessionNo)==="—"||show(r.accessionNo)===String(name)?"":show(r.accessionNo);
  const body=<><span className={("av "+lab.lhAv)} aria-hidden="true">{initials(String(name))}</span><span className={lab.lhWho}>{name}<small>{second}</small><SameNameNote is={same.get(id.toLowerCase())} lang={lang}/></span></>;
  return UUID_RE.test(id)?<button type="button" className={lab.lhPerson} aria-haspopup="dialog" onClick={()=>setOpened(id)}>{body}</button>:<span className={lab.lhPerson}>{body}</span>;
 };
 const stage=(r:Row)=>toVerify(r)?{label:w("Entered","Saisi"),tone:"warn"}:onBench(r)?{label:w("Received","Reçu"),tone:"ok"}
  :r.status==="RECOLLECT_REQUIRED"?{label:w("Rejected","Rejeté"),tone:"bad"}:r.status==="ACCEPTED"?{label:w("To collect","À prélever"),tone:"warn"}
  :r.status==="COLLECTED"?{label:w("Collected","Prélevé"),tone:"info"}:r.status==="REQUESTED"?{label:w("Requested","Demandé"),tone:"mute"}
  :r.status==="VERIFIED"?{label:w("Validated","Validé"),tone:"ok"}:r.status==="PROCESSED"?{label:w("Entered","Saisi"),tone:"warn"}:r.status==="RECEIVED"?{label:w("Received","Reçu"),tone:"ok"}
  :{label:(l.status as Record<string,string>)[String(r.status)]??plainCode(r.status,lang),tone:"mute"};
 /** The button that opens the form of this row. `words` replaces the usual words where the button is a quick action. */
 const nextStep=(r:Row,cls:string=lab.lhNext,words?:ReactNode)=>{
  const order=String(r.orderId??"");
  if(!UUID_RE.test(order))return <span>—</span>;
  if(onBench(r)){
   const screen=toVerify(r)?"M11-S07":"M11-S06",specimen=String(r.specimenId);
   if(!UUID_RE.test(specimen))return <span>—</span>;
   return <RowChip screen={screen} onNavigate={()=>handoffLabTask(screen,{order,specimen})} className={cls}>{words??(toVerify(r)?w("Validate","Valider"):w("Enter result","Saisir le résultat"))}</RowChip>;
  }
  // Drawn next step of an order with no sample on the bench: Accept, Receive, Enter result, Validate, Release; the order travels in memory.
  const step=({REQUESTED:["M11-S01",w("Accept","Accepter")],COLLECTED:["M11-S04",w("Receive","Recevoir")],RECEIVED:["M11-S06",w("Enter result","Saisir le résultat")],
   PROCESSED:["M11-S07",w("Validate","Valider")],VERIFIED:["M11-S09",w("Release","Libérer")]} as const)[String(r.status) as "REQUESTED"];
  if(step)return <RowChip screen={step[0]} onNavigate={()=>handoffLabTask(step[0],{order})} className={cls}>{words??step[1]}</RowChip>;
  const patient=String(r.patientId??"");
  if(!UUID_RE.test(patient))return <span>—</span>;
  return <PatientTaskLink screen="M11-S03" patient={patient} order={order} className={cls}>{r.status==="RECOLLECT_REQUIRED"?w("Collect again","Prélever à nouveau"):l.collect}</PatientTaskLink>;
 };
 const panelButton=panelClass.chip+" "+panelClass.chipPrimary;
 /** The samples waiting for a value, or for the second person: STAT first, as in the queue. */
 const waitingFor=(kind:"enter"|"validate")=>queue.filter(r=>kind==="validate"?toVerify(r)||!onBench(r)&&r.status==="PROCESSED":onBench(r)?!toVerify(r):r.status==="RECEIVED");
 const known=(ph:string)=>ph==="ready"||ph==="empty";
 const verified=reads["orders-VERIFIED" as keyof Reads] as Read|undefined;
 const count=(statuses:readonly string[])=>{let n=0;for(const status of statuses){
  const c=status==="VERIFIED"?(known(verified?.phase??"loading")?ordersOf(status).length:null):v.statuses.find(x=>x.status===status)?.count??null;
  if(c===null)return null;n+=c;}return n;};
 const queueReads=["orders-REQUESTED","orders-ACCEPTED","orders-RECOLLECT_REQUIRED","orders-COLLECTED","orders-RECEIVED","orders-PROCESSED","orders-VERIFIED","bench"];
 const queuePhase=combinedPhase(reads,queueReads);
 // A read that came back full may hold more than it shows: the count then says "at least", never a silent limit.
 const queueCapped=queueReads.some(id=>{const r=reads[id as keyof Reads] as Read|undefined;return !!r?.capped;});
 // A list that was not read is never counted as nothing: with no row at all the count is a dash, with some rows it says "at least".
 const queueCount=(n:number)=>known(queuePhase)?String(n):n?fill(t.atLeast,{n}):"—";
 const recentPhase=combinedPhase(reads,["orders-PROCESSED","orders-VERIFIED"]);
 const released=()=>known(verified?.phase??"loading")?ordersOf("VERIFIED").filter(r=>typeof r.releasedAt==="string"&&r.releasedAt!=="").length:null;
 const work=WORK.map(x=>{const n=x.key==="validated"?released():x.from.length?count(x.from):null,capped=v.statuses.some(s=>s.capped&&(x.from as readonly string[]).includes(s.status))||(x.key==="validated"||x.key==="validate")&&!!verified?.capped;
  // Drawn: "Validated" is validated and not yet released; the released ones have their own part of the ring.
  const own=x.key==="validate"&&n!==null?n-(released()??0):n;return {...x,n:own,text:own===null?"—":capped?fill(t.atLeast,{n:own}):String(own)};});
 const total=work.reduce((n,x)=>n+(x.n??0),0);
 // A target is a screen of the catalogue or one of the drawn laboratory pages (an address under /workforce/laboratory).
 const target=(screen:string)=>screen.startsWith("/")?screen:href(screen);
 const link=(screen:string,label:ReactNode,className:string)=>{const to=target(screen);return to?<Link href={to} className={className} onClick={e=>workspaceNavigationIntent(e,to)}>{label}</Link>:null;};
 const viewAll=(screen:string)=>link(screen,w("View all","Tout voir"),("link "+lab.lhLink));
 const benchPhase=combinedPhase(reads,["bench"]);
 // Today against yesterday up to the same hour, in the hospital's day (GET day-figures). A refused or failed read keeps the counts of the lists.
 const dayKey=useDayKey();
 const [day,setDay]=useState<{today?:Record<string,number>;previousDay?:Record<string,number>;late?:number}|null>(null);
 useEffect(()=>{let live=true;void bff<NonNullable<typeof day>>("lab","GET","day-figures").then(r=>{if(live&&r.ok)setDay(r.data);});return()=>{live=false;};},[round]);
 // Register Sample creates a laboratory request, so it is offered only to who may order one, or enter the paper request of an outside doctor.
 const mayRegister=useLabRequestRight();
 // Without the figures of the day a card of today shows a dash: the bench, or every validated order, is another number. "In progress" is the bench itself.
 const figure=(key:string,other:number|null)=>typeof day?.today?.[key]==="number"?day.today[key]!:other;
 const trendOf=(i:number)=>{
  if(i===3)return typeof day?.late==="number"?day.late+" "+w("late","en retard"):"—";
  const key=["samplesReceived","inProgress","resultsVerified"][i]!,a=day?.today?.[key],b=day?.previousDay?.[key];
  if(typeof a!=="number"||typeof b!=="number"||b===0)return "—";
  const p=Math.round((a-b)/b*100);return (p>0?"+":"")+p+"%";};
 const kpis=[
  {title:w("Samples received","Échantillons reçus"),sub:w("Today","Aujourd’hui"),n:figure("samplesReceived",null),icon:IconFileText,tone:lab.lhInfo,to:g.orders},
  {title:w("Tests in progress","Analyses en cours"),sub:w("Active","Actif"),n:figure("inProgress",known(benchPhase)?v.bench.length:null),icon:IconFlask,tone:lab.lhOk,to:g.bench},
  {title:w("Results validated","Résultats validés"),sub:w("Today","Aujourd’hui"),n:figure("resultsVerified",null),icon:IconCheckbox,tone:lab.lhViolet,to:LAB_PAGE_ROUTES.results},
  // Drawn "Pending (time)": every sample not yet with a result entered (requested, to collect, collected, received), as the drawing counts it.
  {title:w("Pending (time)","En attente (durée)"),sub:w("Since the request","Depuis la demande"),n:count(["REQUESTED","ACCEPTED","COLLECTED","RECOLLECT_REQUIRED","RECEIVED"]),icon:IconClock,tone:("warn "+lab.lhWarn),to:g.bench}];
 // Drawn: Scan Barcode, Enter Results and Validate Results open a side panel here ("panel:..."); the others open their page.
 const quick:[Icon,string,string|null][]=[...(mayRegister?[[IconBarcode,w("Register sample","Enregistrer un échantillon"),href("M11-S01")?href("M11-S01")+"?register=1":null] as [Icon,string,string|null]]:[]),[IconQrcode,w("Scan barcode","Scanner le code-barres"),"panel:scan"],[IconListDetails,w("View worklist","Voir la liste de travail"),g.bench],
  [IconFileText,w("Enter results","Saisir les résultats"),"panel:enter"],[IconCircleCheck,w("Validate results","Valider les résultats"),"panel:validate"],[IconPrinter,w("Print report","Imprimer"),"M11-S09"],[IconChartLine,w("Manage QC","Gérer le CQ"),LAB_PAGE_ROUTES.qc],[IconSearch,w("Patient search","Patients"),LAB_PAGE_ROUTES.patients]];
 const retry=useContext(Retry);
 // Alerts of the drawing, each with a second line, a time and its page. Every line comes from a read of this page; a time nobody recorded is a dash.
 // The critical results and the samples to collect again are not drawn here but were on this card before, so they stay.
 type LabAlert={id:string;tone:string;icon:Icon;title:string;sub:string;at:string;to:string|undefined};
 const alerts:LabAlert[]=urgentItems("laboratory",reads,now).filter(a=>a.id!=="statBench").map(a=>({id:a.id,tone:a.id==="recollect"?lab.lhAmber:lab.lhRed,icon:a.id==="recollect"?IconTestPipe:IconAlertTriangle,
  title:(t.urgent as Record<string,string>)[a.id]+" ("+(a.capped?fill(t.atLeast,{n:a.count}):a.count)+")",sub:"",at:"—",to:href(a.target)}));
 const oldest=(list:Row[],key:string)=>{const times=list.map(r=>r[key]).filter(x=>parseMs(x)!==null).sort((a,b)=>parseMs(a)!-parseMs(b)!);return times.length?labClock(times[0]).text:"—";};
 const statWaiting=queue.filter(r=>isStat(r.priority)&&r.status!=="VERIFIED");
 if(statWaiting.length)alerts.push({id:"stat",tone:lab.lhRed,icon:IconAlertTriangle,title:w("STAT samples waiting","Échantillons STAT en attente")+" ("+statWaiting.length+")",sub:w("Need immediate attention","Attention immédiate requise"),
  at:oldest(statWaiting.map(r=>({at:onBench(r)?r.receivedAt:r.requestedAt})),"at"),to:href(g.bench)});
 // Past time: a sample on the bench longer than the hospital's own target for its priority. Routine samples have no target, so they are not called late.
 // The late figure is the service's own, the one of the card above. The bench list stands in only while that figure is not read, and says it counts the bench.
 const late=v.bench.filter(r=>{const limit=isStat(r.priority)?targets.stat:r.priority==="URGENT"?targets.urgent:null;return limit!==null&&(elapsedMinutes(r.receivedAt,now)??0)>limit;});
 const dayLate=typeof day?.late==="number"?day.late:null;
 if(dayLate)alerts.push({id:"late",tone:lab.lhAmber,icon:IconAlertTriangle,title:dayLate+" "+(dayLate===1?w("order past time","demande en retard"):w("orders past time","demandes en retard")),sub:w("Check the worklist","Vérifier la liste de travail"),at:"—",to:href(g.bench)});
 if(dayLate===null&&late.length)alerts.push({id:"late",tone:lab.lhAmber,icon:IconAlertTriangle,title:late.length+" "+(late.length===1?w("sample past time on the bench","échantillon en retard sur la paillasse"):w("samples past time on the bench","échantillons en retard sur la paillasse")),sub:w("Check the worklist","Vérifier la liste de travail"),at:oldest(late,"receivedAt"),to:href(g.bench)});
 // Quality control: machines in service with no passed control on the hospital's day, the rule of the Quality Control page.
 const machineName=(a:Row)=>String(a.display??a.analyzerCode??"—");
 const qcDue=(analyzers??[]).filter(a=>a.status!=="OUT_OF_SERVICE"&&!(a.lastQcPassedAt&&onHospitalDay(a.lastQcPassedAt)));
 if(qcDue.length)alerts.push({id:"qc",tone:lab.lhBlue,icon:IconShieldCheck,title:w("Quality control due today","Contrôle qualité dû aujourd’hui"),
  sub:w("Run the daily control","Passer le contrôle du jour")+": "+(qcDue.length===1?machineName(qcDue[0]):qcDue.length+" "+w("machines","appareils")),at:"—",to:LAB_PAGE_ROUTES.qc});
 const low=[...new Map((labStock.lots??[]).filter(l=>l.low&&l.statusWord!=="EXPIRED").map(l=>[l.itemId,l])).values()];
 if(low.length){const left=(labStock.lots??[]).filter(l=>l.itemId===low[0].itemId&&l.statusWord!=="EXPIRED").reduce((n,l)=>n+l.onHand-l.reserved-l.held,0);
  alerts.push({id:"reagent",tone:lab.lhOrange,icon:IconPackage,title:w("Reagent low: ","Réactif bas : ")+(low[0].title||low[0].sku)+(low.length>1?" "+w("and","et")+" "+(low.length-1)+" "+w("more","autre(s)"):""),
   sub:left+(low[0].unit?" "+low[0].unit:"")+" "+w("remaining","restant(s)"),at:"—",to:LAB_PAGE_ROUTES.reagents});}
 const service=(analyzers??[]).filter(a=>String(a.nextServiceOn??"").slice(0,10)===facilityToday());
 if(service.length)alerts.push({id:"maintenance",tone:lab.lhBlue,icon:IconTool,title:w("Maintenance today","Maintenance aujourd’hui"),sub:service.map(machineName).join(", "),at:"—",to:LAB_PAGE_ROUTES.equipment});
 const alertsKnown=alertVerdict(SOURCES.laboratory.map(s=>reads[s.id]?.phase).filter(p=>p!=="denied").map(p=>p===undefined||p==="loading"?"loading" as const:p==="ready"||p==="empty"?"ok" as const:"unread" as const));
 const notConnected=(what:string)=><p className={lab.lhEmpty}>{what}</p>;
 const circle=(cls:string,from:number,share:number,part?:string)=><circle key={part??"track"} cx="70" cy="70" r="60" pathLength={100} className={cls||undefined} data-part={part} strokeDasharray={`${share} ${100-share}`} strokeDashoffset={-from}/>;
 const drawn=useDrawnZoom(1242);
 const fit=useFitName(String(who.name??l.title),drawn.style?.zoom);
 // Critical results use the platform's one CriticalAlert (owner, 2026-12-10); acknowledging carries the notification in memory to the screen.
 const critical=v.critical.length>0?<section id="diag-lab-critical" className={lab.lhCritical}><h2><IconAlertTriangle aria-hidden="true"/>{l.critical}</h2>
   <CriticalAlerts label={l.critical}>{v.critical.map(r=>{const target=href(g.critical),id=String(r.notificationId??"");
    return <CriticalAlert key={id} id={"critical-"+id} title={plainCode(r.interpretation,lang)} detail={w("Acknowledge by","À acquitter avant")+" "+when(lang,r.dueAt)+(r.overdue?" · "+l.overdue:"")}
     href={target} actionLabel={w("Acknowledge","Acquitter")} onNavigate={target?(e:MouseEvent<HTMLAnchorElement>)=>{if(isEncounterNavigation(e))handoffCriticalNotification(id);workspaceNavigationIntent(e,target);}:undefined}/>;})}
   </CriticalAlerts></section>:null;
 let offset=0;

 // The approved drawing has no visible page title; the one h1 still names the page "My work" like its tab and menu label (UI rules 1.5, 2.1).
 return <Dw6><div className={lab.lhHome} lang={lang} data-role-home data-diagnostics-home="laboratory">
  <h1 id="my-work" className="visually-hidden">{HOME_TEXT[lang].title}</h1>
  {/* Critical results: on narrow screens above the cards, so they are seen first; on the drawn desktop page at the top of the drawn
      "Alerts & notifications" card, so the drawn layout is not pushed down. */}
  {!drawn.style&&critical}
  <div className={lab.lhCanvas} ref={drawn.ref} style={drawn.style}>
  <section className={lab.lhWelcome}><span>{w("Welcome back,","Bon retour,")}</span><strong ref={fit.ref} style={fit.style} data-fit={fit.wrap?"wrap":undefined}>{who.name??l.title}</strong>
   <small>{[who.job?jobTitle(who.job,lang):who.name?l.title:null,departmentName(who.department,lang)??facility.name].filter(Boolean).join("  |  ")}</small>
   <small key={dayKey} suppressHydrationWarning><IconCalendar aria-hidden="true"/>{new Date(now).toLocaleDateString(fr?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric",timeZone:facilityZone()??undefined})}</small></section>
  {kpis.map((k,i)=>{const I=k.icon,to=target(k.to);
   const body=<><span className={lab.lhKpiIcon+" "+k.tone}><I aria-hidden="true"/></span><span className={lab.lhKpiText}><span>{k.title}</span><strong>{k.n===null?"—":k.n}</strong><small>{k.sub}</small></span>
    {/* The drawn trend beside the figure: no read gives yesterday's figure, so the place shows a dash, never a made-up percentage. */}
    <em className={lab.lhTrend} data-wide={k.n!==null&&k.n>=100?"":undefined} title={trendOf(i)==="—"?w("No comparison available","Pas de comparaison disponible"):i===3?w("Past their target time","Délai cible dépassé"):w("Against yesterday at the same hour","Par rapport à hier à la même heure")}>{trendOf(i)}</em></>;
   // Each figure opens its list, as in the drawing; a figure whose read failed shows "—", never zero.
   return <section key={i} className={lab.lhKpi} data-k={i} data-lab-kpi>{to?<Link href={to} className={lab.lhKpiLink} onClick={e=>workspaceNavigationIntent(e,to)}>{body}</Link>:<span className={lab.lhKpiLink}>{body}</span>}</section>;})}

  <section className={lab.lhQuick}><header><h2 className={("h "+lab.lhH)}>{w("Quick actions","Actions rapides")}</h2></header><div>
   {quick.map(([I,label,screen])=>{
    // One sample waits: the button opens its form at once. With several, the person says which one in the panel; a list not read yet also opens it.
    const kind=screen==="panel:enter"?"enter":screen==="panel:validate"?"validate":null,one=kind&&known(queuePhase)?waitingFor(kind):[];
    if(one.length===1)return <Fragment key={label}>{nextStep(one[0]!,lab.lhTile,<><I aria-hidden="true"/>{label}</>)}</Fragment>;
    return screen?.startsWith("panel:")?<button key={label} type="button" className={lab.lhTile} aria-haspopup="dialog" onClick={()=>setPanel(screen.slice(6) as "scan")}><I aria-hidden="true"/>{label}</button>
    :screen&&target(screen)?<Link key={label} href={target(screen)!} className={lab.lhTile} onClick={e=>workspaceNavigationIntent(e,target(screen)!)}><I aria-hidden="true"/>{label}</Link>
    :<button key={label} type="button" className={lab.lhTile} disabled title={w("Not available yet","Pas encore disponible")}><I aria-hidden="true"/>{label}</button>;})}
  </div></section>

  <section id="diag-lab-bench" className={lab.lhQueue}><header><h2 className={("h "+lab.lhH)}>{w("Today’s sample queue","File des échantillons du jour")} <span>({queueCapped?fill(t.atLeast,{n:queue.length}):queueCount(queue.length)})</span></h2>{viewAll(g.orders)}</header>
   <div className={lab.lhChips} role="group" aria-label={w("Filter the queue","Filtrer la file")}>
    {([["",w("All","Tout")],["ROUTINE",w("Routine","Routine")],["URGENT",w("Urgent","Urgent")],["STAT","STAT"]] as const).map(([value,label])=><button key={label} type="button" aria-pressed={filter===value} data-tone={value||undefined} onClick={()=>setFilter(value)}>{value==="URGENT"||value==="STAT"?<i className={("dot "+lab.lhDot)} aria-hidden="true"/>:null}{label} ({queueCount(value?of(value).length:queue.length)})</button>)}
   </div>
   <div className={lab.lhScroll} tabIndex={0} role="region" aria-label={w("Sample queue","File des échantillons")}><table className={lab.lhTable}>
    <colgroup><col style={{width:50}}/><col style={{width:145}}/><col/><col style={{width:90}}/><col style={{width:88}}/><col style={{width:110}}/></colgroup>
    <thead><tr><th>{w("Time","Heure")}</th><th>{l.patient}</th><th>{w("Test(s)","Analyse(s)")}</th><th>{w("Priority","Priorité")}</th><th>{w("Status","État")}</th><th>{w("Next step","Étape suivante")}</th></tr></thead>
    <tbody>{shown.map(r=>{const s=stage(r);return <tr key={String(r.specimenId??r.orderId)}><LabTime at={onBench(r)?r.receivedAt:r.requestedAt}/><td className={lab.lhWrap}>{person(r)}</td><td className={lab.lhWrap}>{tests(r)}</td>
     <td><span className={("pill "+lab.lhPill)} data-tone={String(r.priority)}><i aria-hidden="true"/>{String(r.priority)==="STAT"?"STAT":plainCode(r.priority,lang)}</span></td><td><span className={("pill "+lab.lhPill)} data-tone={s.tone}>{s.label}</span></td><td>{nextStep(r)}</td></tr>;})}
     {shown.length===0&&<tr><td colSpan={6} className={lab.lhEmptyCell}>{known(queuePhase)?w("No sample matches.","Aucun échantillon ne correspond."):<StateMessage {...stateFor(queuePhase,t)!}/>}</td></tr>}</tbody></table></div>
  </section>

  <section id="diag-lab-status" className={lab.lhWorkload}><header><h2 className={("h "+lab.lhH)}>{w("Today’s workload","Charge du jour")}</h2>{viewAll(LAB_PAGE_ROUTES.reports)}</header><div>
   <div className={lab.lhRing}><svg viewBox="0 0 140 140" role="img" aria-label={work.map(x=>`${w(x.en,x.fr)} ${x.n??"—"}`).join(", ")}>{circle(lab.lhTrack,0,100)}
    {work.map(x=>{const share=total?(x.n??0)/total*100:0;const c=circle("",offset,share,x.key);offset+=share;return c;})}</svg>
    <span><b>{total||work.every(x=>x.n!==null)?total:"—"}</b><small>{w("Samples","Échantillons")}</small></span></div>
   <ul className={lab.lhLegend}>{work.map(x=><li key={x.key} data-part={x.key}><i aria-hidden="true"/><span>{w(x.en,x.fr)}</span><b>{x.text}</b></li>)}</ul></div></section>

  <section className={lab.lhEquipment}><header><h2 className={("h "+lab.lhH)}>{w("Equipment status","État des équipements")}</h2>{link(LAB_PAGE_ROUTES.equipment,w("View all","Tout voir")+(analyzers&&analyzers.length>6?" ("+analyzers.length+")":""),"link "+lab.lhLink)}</header>{analyzers===null?notConnected(w("Analysers could not be read.","Les analyseurs n’ont pas pu être lus.")):analyzers.length===0?notConnected(w("No analysers registered yet.","Aucun analyseur enregistré pour l’instant.")):<ul className={lab.lhMachines}>{analyzers.slice(0,6).map(a=>{const x=machineState(a,lang);return <li key={String(a.analyzerId??a.analyzerCode)}><button type="button" className={lab.lhMachine} aria-haspopup="dialog" onClick={()=>setMachine(a)}>
    <MachineIcon name={machineName(a)}/><span>{machineName(a)}</span><i className={"dot "+lab.lhDot} data-dot={x.dot} aria-hidden="true"/><span className={"pill "+lab.lhPill} data-tone={x.tone}>{x.label}</span></button></li>;})}</ul>}</section>

  <section className={lab.lhRecent}><header><h2 className={("h "+lab.lhH)}>{w("Recent results","Résultats récents")}</h2>{viewAll(LAB_PAGE_ROUTES.results)}</header>
   <div className={lab.lhScroll} tabIndex={0} role="region" aria-label={w("Recent results","Résultats récents")}><table className={lab.lhTable}>
    <colgroup><col style={{width:46}}/><col style={{width:160}}/><col style={{width:96}}/><col/><col style={{width:90}}/><col style={{width:74}}/></colgroup>
    <thead><tr><th>{w("Time","Heure")}</th><th>{l.patient}</th><th>{w("Test(s)","Analyse(s)")}</th><th>{w("Result","Résultat")}</th><th>{w("Status","État")}</th><th><span className="visually-hidden">{t.open}</span></th></tr></thead>
    <tbody>{recent.map(r=>{const id=String(r.orderId??""),name=nameOf(r);return <tr key={id}><LabTime at={r.requestedAt}/><td className={lab.lhWrap}><span className={lab.lhPerson}><span className={("av "+lab.lhAv)} aria-hidden="true">{initials(String(name))}</span><span className={lab.lhWho}>{name}</span></span></td><td className={lab.lhWrap}>{tests(r)}</td><td>{values[id]?.text||"—"}{values[id]?.correcting&&<><br/><small>{w("Being corrected","En cours de correction")}</small></>}</td>
     <td><span className={("pill "+lab.lhPill)} data-tone={r.status==="VERIFIED"?"ok":"warn"}>{isReleased(r)?w("Released","Libéré"):r.status==="VERIFIED"?w("Validated","Validé"):w("Entered","Saisi")}</span></td>
     <td>{UUID_RE.test(id)?<Link className={("link "+lab.lhLink)} href={"/workforce/laboratory/results?order="+id}>{t.open}</Link>:null}</td></tr>;})}
     {recent.length===0&&<tr><td colSpan={6} className={lab.lhEmptyCell}>{known(recentPhase)?w("No result yet.","Aucun résultat."):<StateMessage {...stateFor(recentPhase,t)!}/>}</td></tr>}</tbody></table></div></section>

  <section className={lab.lhStock}><header><h2 className={("h "+lab.lhH)}>{w("Stock & reagents","Stock et réactifs")}</h2>{viewAll(LAB_PAGE_ROUTES.reagents)}</header>
   {/* The drawn four lines from the hospital stores. A figure that was not read is a dash, never zero; the words over it say why. */}
   <ul className={lab.lhStockRows} title={labStock.problem==="denied"?w("Your account may not read the hospital stores.","Votre compte ne peut pas lire le magasin de l’hôpital."):labStock.problem?w("The hospital stores could not be read.","Le magasin de l’hôpital n’a pas pu être lu."):undefined}>
    {([[IconFlask,lab.lhBlue,w("Reagents in stock","Réactifs en stock")],[IconAlertTriangle,lab.lhOrange,w("Low stock","Stock bas")],[IconCalendarX,lab.lhRed,w("Expired","Périmé")],[IconCalendarClock,lab.lhAmber,w("Expiring soon","Bientôt périmé")]] as [Icon,string,string][]).map(([I,tone,label],fi)=>{const to=target(LAB_PAGE_ROUTES.reagents);
     const body=<><span className={tone}><I aria-hidden="true"/></span><span>{label}</span><b>{countText(t,stockFigures[fi],labStock.partial)}</b></>;
     return <li key={label}>{to?<Link href={to} onClick={e=>workspaceNavigationIntent(e,to)}>{body}</Link>:<span>{body}</span>}</li>;})}</ul></section>

  <section id="diag-urgent" className={lab.lhAlerts} data-urgent-strip><header><h2 className={("h "+lab.lhH)}>{w("Alerts & notifications","Alertes et notifications")}</h2>{viewAll("M37-S01")}</header><h3 className="visually-hidden">{t.urgentTitle}</h3>
   <div>{drawn.style&&critical}{failedReads("laboratory",reads)>0&&<HomeFailed lang={lang} onRetry={retry.refresh}/>}
   {/* T8: said only when every list behind this card was read. The failed ones are named above with "Try again". */}
   {alerts.length===0&&!(drawn.style&&critical)?(alertsKnown==="clear"?notConnected(w("Nothing needs attention now.","Rien à traiter.")):alertsKnown==="loading"?notConnected(w("Loading…","Chargement…")):notConnected(UNREAD_ALERTS[lang])):alerts.length===0?null:<ul>{alerts.map(a=>{const I=a.icon;
    const body=<><span className={a.tone}><I aria-hidden="true"/></span><span title={a.title+(a.sub?". "+a.sub:"")}>{a.title}{a.sub&&<small>{a.sub}</small>}</span><small className={lab.lhAlertTime} title={a.at==="—"?w("No time is recorded","Aucune heure enregistrée"):undefined}>{a.at}</small></>;
    return <li key={a.id}>{a.to?<Link href={a.to} className={lab.lhAlert} onClick={e=>workspaceNavigationIntent(e,a.to!)}>{body}</Link>:<span className={lab.lhAlert}>{body}</span>}</li>;})}</ul>}</div>
  </section>

  </div>
  {opened&&<LabPatientPanel tests={testNames} patient={opened} name={patientName(opened)} lang={lang} next={r=>nextStep(r,panelButton)} onClose={()=>setOpened("")}/>}
  {(panel==="enter"||panel==="validate")&&<WaitingOrders tests={testNames} kind={panel} lang={lang} loading={queuePhase==="loading"} readable={queuePhase==="loading"||known(queuePhase)} next={r=>nextStep(r,panelButton)} onClose={()=>setPanel("")}
   orders={waitingFor(panel)}/>}
  {machine&&<MachineLog machine={machine} lang={lang} equipment={LAB_PAGE_ROUTES.equipment} onClose={()=>setMachine(null)}/>}
  {panel==="scan"&&href(g.orders)&&<HomeScan lang={lang} samples={href(g.orders)!} onClose={()=>setPanel("")}/>}
 </div></Dw6>;
}

/** A source that is not connected: stated in words, never shown as zero or as a made-up value. */
function Gap({children,t}:{children:ReactNode;t:T}){
 return <div className={styles.gap} data-gap><p><Badge tone="info">{t.notConnected}</Badge> {children}</p></div>;
}

// ---------------- imaging ----------------
function ImagingPanels({reads,t,lang}:{reads:Reads;t:T;lang:Lang}){
 const fr=lang==="fr";
 const m=t.imaging,c=m.cols,v=imagingView(reads),g=TARGETS.imaging;
 const rPhase=combinedPhase(reads,["requests"]),vPhase=combinedPhase(reads,["verification"]);
 const state=(s:unknown)=>(m.state as Record<string,string>)[String(s)]??show(s);

 const [imgSearch,setImgSearch]=useState("");
 const [modalityFilter,setModalityFilter]=useState("");
 const [priorityFilter,setPriorityFilter]=useState("");

 const filteredOpen=useMemo(()=>{
  const term=imgSearch.trim().toLowerCase();
  return v.open.filter(r=>{
   if(modalityFilter&&String(r.modalityCode??"—")!==modalityFilter)return false;
   if(priorityFilter&&String(r.priority??"—")!==priorityFilter)return false;
   if(!term)return true;
   return [show(r.accessionNumber),show(r.procedureDisplay),show(r.modalityCode),state(r.lifecycleState)].join(" ").toLowerCase().includes(term);
  });
 },[v.open,modalityFilter,priorityFilter,imgSearch]);

 const imagingRowAction=(r:Row)=>{
  const params={request:r.requestId?String(r.requestId):undefined,accession:r.accessionNumber?String(r.accessionNumber):undefined};
  const ls=String(r.lifecycleState??"").toUpperCase();
  const urgent=priorityRank(r.priority)<=1;
  if(ls==="ACQUIRED"){
   return <div className={styles.rowActions}>
    <RowChip screen={g.report} params={params} variant={urgent?"urgent":"primary"}>{fr?"Rédiger CR":"Write report"}<ArrowRight aria-hidden="true"/></RowChip>
    <RowChip screen={g.study} params={params}>{fr?"Étude":"Study"}</RowChip>
   </div>;
  }
  if(ls==="REPORTED"){
   return <RowChip screen={g.verify} params={params} variant="primary">{fr?"Valider CR":"Verify"}<ArrowRight aria-hidden="true"/></RowChip>;
  }
  if(ls==="SCHEDULED"){
   return <RowChip screen={g.acquisition} params={params} variant={urgent?"urgent":"primary"}>{fr?"Réaliser":"Acquire"}<ArrowRight aria-hidden="true"/></RowChip>;
  }
  return <RowChip screen={g.screening} params={params} variant={urgent?"urgent":"primary"}>{fr?"Dépister & planifier":"Screen & schedule"}<ArrowRight aria-hidden="true"/></RowChip>;
 };

 const requestCols:Column<Row>[]=[
  {key:"priority",label:c.priority,render:r=><Priority value={r.priority} t={t}/>},
  {key:"accession",label:c.accession,render:r=><span className={styles.mono}>{show(r.accessionNumber)}</span>},
  {key:"procedure",label:c.procedure,render:r=><strong>{show(r.procedureDisplay)}</strong>},
  {key:"modality",label:c.modality,render:r=>show(r.modalityCode)},
  {key:"state",label:c.state,render:r=>state(r.lifecycleState)},
  {key:"requested",label:c.requested,render:r=>when(lang,r.createdAt)},
  {key:"act",label:fr?"Action":"Workflow",render:imagingRowAction}];
 const reportCols:Column<Row>[]=[
  {key:"accession",label:c.accession,render:r=><span className={styles.mono}>{show(r.accessionNumber)}</span>},
  {key:"version",label:c.version,render:r=>show(r.versionNo)+" · "+(r.kind==="AMENDMENT"?m.amendment:m.original)},
  {key:"submitted",label:c.submitted,render:r=>when(lang,r.submittedAt)},
  {key:"critical",label:c.critical,render:r=>r.criticalFinding?<Badge tone="urgent">{m.yes}</Badge>:"—"},
  {key:"act",label:fr?"Validation":"Action",render:r=><RowChip screen={g.verify} params={{version:r.versionId?String(r.versionId):undefined,accession:r.accessionNumber?String(r.accessionNumber):undefined}} variant={r.criticalFinding?"urgent":"primary"}>{fr?"Valider & signer":"Verify & sign"}<ArrowRight aria-hidden="true"/></RowChip>}];
 const urgentRow=(r:Row)=>priorityRank(r.priority)<=1?"urgent" as const:undefined;

 return <>
  <Board t={t} tabs={[
   {id:"worklist",label:m.worklist,phase:rPhase,count:v.open.length,capped:v.requestsCapped,node:
    <Panel id="diag-img-worklist" span={8} icon={ScanLine} title={m.worklist} description={fill(m.worklistDesc,{n:200})} action={<Open screen={g.requests} t={t}/>}>
     {rPhase==="ready"&&v.open.length>0&&<>
      <div className={styles.countRow}>
       <FilterChips label={m.byModality} items={v.byModality} active={modalityFilter} onSelect={setModalityFilter} lang={lang}/>
       <FilterChips label={m.byPriority} items={v.byPriority.map(x=>({...x,label:(t.priority as Record<string,string>)[x.value]??x.value}))} active={priorityFilter} onSelect={setPriorityFilter} lang={lang}/>
      </div>
      <WorklistToolbar query={imgSearch} onQuery={setImgSearch} lang={lang} placeholder={fr?"Rechercher examen, modalité ou n° d'accès…":"Search procedure, modality, or accession #…"}/>
     </>}
     <Rows t={t} lang={lang} screen={g.requests} phase={rPhase} capped={v.requestsCapped} caption={m.worklist} rows={filteredOpen}
      filteredEmpty={v.open.length>0&&filteredOpen.length===0} rowKey={r=>show(r.requestId)} rowTone={urgentRow} columns={requestCols}/>
    </Panel>},
   {id:"report",label:m.toReport,phase:rPhase,count:v.toReport.length,capped:v.requestsCapped,node:
    <Panel id="diag-img-report" span={6} icon={ClipboardCheck} title={m.toReport} description={m.toReportDesc} action={<Open screen={g.report} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.report} phase={rPhase} capped={v.requestsCapped} caption={m.toReport} rows={v.toReport} rowKey={r=>show(r.requestId)} rowTone={urgentRow}
      columns={requestCols.filter(x=>x.key!=="state")}/>
    </Panel>},
   {id:"verify",label:m.toVerify,phase:vPhase,count:v.verification.length,capped:!!(reads.verification as Read)?.capped,node:
    <Panel id="diag-img-verify" span={6} icon={ShieldAlert} title={m.toVerify} description={m.toVerifyDesc} action={<Open screen={g.verify} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.verify} phase={vPhase} capped={(reads.verification as Read)?.capped} caption={m.toVerify} rows={v.verification} rowKey={r=>show(r.versionId)}
      rowTone={r=>r.criticalFinding?"urgent":undefined} columns={reportCols}/>
    </Panel>},
   {id:"acquisition",label:m.acquisition,phase:combinedPhase(reads,["acquisition"]),count:v.acquisition.length,capped:!!(reads.acquisition as Read)?.capped,node:
    <Panel id="diag-img-acquisition" icon={Clock} title={m.acquisition} description={m.acquisitionDesc} action={<Open screen={g.acquisition} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.acquisition} phase={combinedPhase(reads,["acquisition"])} capped={(reads.acquisition as Read)?.capped} caption={m.acquisition} rows={v.acquisition}
      rowKey={r=>show(r.requestId)} rowTone={urgentRow} columns={requestCols.filter(x=>x.key!=="state")}/>
    </Panel>},
  ]} side={
   <Panel id="diag-img-critical" span={4} icon={AlertTriangle} tone={v.critical.length?"urgent":undefined} title={m.critical} description={m.criticalDesc} action={<Open screen={g.verify} t={t}/>}>
    <Rows t={t} lang={lang} screen={g.verify} phase={vPhase} caption={m.critical} rows={v.critical} rowKey={r=>show(r.versionId)} rowTone={()=>"urgent"} columns={[
     reportCols[0]!,reportCols[1]!,reportCols[4]!,
    ]}/>
   </Panel>}/>
 </>;
}

// ---------------- blood bank ----------------
function BloodPanels({reads,t,lang,now}:{reads:Reads;t:T;lang:Lang;now:number}){
 const fr=lang==="fr";
 const b=t.bloodbank,c=b.cols,v=bloodView(reads),g=TARGETS.bloodbank;
 const state=(s:unknown)=>(b.state as Record<string,string>)[String(s)]??show(s);

 /** The service applies the hospital's own warning days to every bag. */
 const soonOrPast=(r:Row)=>r.expired===true||r.expiringSoon===true;
 const [groupFilter,setGroupFilter]=useState("");
 const [expiringSoonOnly,setExpiringSoonOnly]=useState(false);
 const [bloodSearch,setBloodSearch]=useState("");

 const filteredAvailable=useMemo(()=>{
  const term=bloodSearch.trim().toLowerCase();
  return v.available.filter(r=>{
   if(groupFilter&&String(r.groupCode??"—")!==groupFilter)return false;
   if(expiringSoonOnly&&!soonOrPast(r))return false;
   if(!term)return true;
   return [show(r.unitRef),show(r.productCode),show(r.groupCode),show(r.storageCode)].join(" ").toLowerCase().includes(term);
  });
 },[v.available,groupFilter,expiringSoonOnly,bloodSearch]);

 const expiringCount=v.available.filter(soonOrPast).length;

 const expires=(r:Row)=>{
  const d=daysUntil(r.expiresAt,now);
  return <span className={styles.cell}>
   <span>{when(lang,r.expiresAt)}</span>
   {r.expired===true?<Badge tone="urgent">{b.expired}</Badge>
    :d!==null&&r.expiringSoon===true?<Badge tone="warning">{fr?`J-${Math.max(0,d)}`:`${Math.max(0,d)}d left`}</Badge>:null}
  </span>;
 };

 return <>
  <Board t={t} tabs={[
   {id:"expiry",label:b.expiry,phase:combinedPhase(reads,["units-AVAILABLE"]),count:v.available.length,capped:!!(reads["units-AVAILABLE"] as Read)?.capped,node:
    <Panel id="diag-blood-expiry" icon={Clock} title={b.expiry} description={b.expiryDesc} action={<Open screen={g.inventory} t={t}/>}>
     {combinedPhase(reads,["units-AVAILABLE"])==="ready"&&v.available.length>0&&<>
      <FilterChips label={b.byGroup} items={v.byGroup} active={groupFilter} onSelect={setGroupFilter} lang={lang} lowThreshold={2}/>
      <WorklistToolbar query={bloodSearch} onQuery={setBloodSearch} lang={lang} placeholder={fr?"Rechercher n° d'unité, produit, groupe ou stockage…":"Search unit ref, product, blood group, or storage…"}>
       <button type="button" className={expiringSoonOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={expiringSoonOnly} onClick={()=>setExpiringSoonOnly(e=>!e)}>
        <Clock aria-hidden="true"/>{fr?`Bientôt périmées (${expiringCount})`:`Expiring soon (${expiringCount})`}
       </button>
      </WorklistToolbar>
     </>}
     <Rows t={t} lang={lang} screen={g.inventory} phase={combinedPhase(reads,["units-AVAILABLE"])} capped={(reads["units-AVAILABLE"] as Read)?.capped} caption={b.expiry} rows={filteredAvailable}
      filteredEmpty={v.available.length>0&&filteredAvailable.length===0} rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"product",label:c.product,render:r=>show(r.productCode)},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"storage",label:c.storage,render:r=>show(r.storageCode)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Action":"Action",render:r=>r.expired===true
       ?<RowChip screen={g.inventory} onNavigate={()=>handOffUnit(g.inventory,r.unitId)} variant="urgent">{fr?"Retirer":"Quarantine"}<ArrowRight aria-hidden="true"/></RowChip>
       :<RowChip screen={g.reservation} onNavigate={()=>handOffUnit(g.reservation,r.unitId)} variant="primary">{fr?"Réserver / Épreuve de compatibilité":"Reserve / Crossmatch"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>},
   {id:"reserved",label:b.reserved,phase:combinedPhase(reads,["units-RESERVED"]),count:v.reserved.length,capped:!!(reads["units-RESERVED"] as Read)?.capped,node:
    <Panel id="diag-blood-reserved" span={6} icon={ClipboardCheck} title={b.reserved} description={b.reservedDesc} action={<Open screen={g.reservation} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.reservation} phase={combinedPhase(reads,["units-RESERVED"])} capped={(reads["units-RESERVED"] as Read)?.capped} caption={b.reserved} rows={v.reserved}
      rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"request",label:c.request,render:r=>show(r.reservation?.requestRef)},
      {key:"reservation",label:c.reservation,render:r=>r.reservation?.holdEnded===true?<Badge tone="warning">{fr?"Réservation terminée":"Reservation ended"}</Badge>:show(r.reservation?.status)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Délivrance":"Issue / Match",render:r=><div className={styles.rowActions}>
       <RowChip screen={g.issue} onNavigate={()=>handOffUnit(g.issue,r.unitId)} variant="primary">{fr?"Délivrer":"Issue unit"}<ArrowRight aria-hidden="true"/></RowChip>
       <RowChip screen={g.reservation} onNavigate={()=>handOffUnit(g.reservation,r.unitId)}>{fr?"Épreuve de compatibilité":"Crossmatch"}</RowChip>
      </div>}]}/>
     {/* A reservation is not a crossmatch: verified results live on the reservation screen, so this home says it does not list them. */}
     <Gap t={t}>{b.crossmatchGap}</Gap>
    </Panel>},
   {id:"quarantine",label:b.quarantine,phase:combinedPhase(reads,["units-QUARANTINED","units-RECEIVED"]),count:v.quarantine.length,node:
    <Panel id="diag-blood-quarantine" span={6} icon={Warehouse} title={b.quarantine} description={b.quarantineDesc} action={<Open screen={g.intake} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.intake} phase={combinedPhase(reads,["units-QUARANTINED","units-RECEIVED"])} caption={b.quarantine} rows={v.quarantine}
      rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"state",label:c.state,render:r=>state(r.state)},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"received",label:c.received,render:r=>when(lang,r.receivedAt)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Dépistage":"Screening",render:r=>r.state==="QUARANTINED"
       // The service lets a quarantined unit only be discarded: the button opens that form, not a screening it would refuse.
       ?<RowChip screen={g.inventory} onNavigate={()=>handOffUnit(g.inventory,r.unitId)} variant="secondary">{fr?"Éliminer":"Discard"}<ArrowRight aria-hidden="true"/></RowChip>
       :<RowChip screen={g.intake} onNavigate={()=>handOffUnit(g.intake,r.unitId)} variant="primary">{fr?"Contrôler":"Screen"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>},
  ]} side={
   <Panel id="diag-blood-states" icon={Droplet} title={b.states} description={fill(b.statesDesc,{n:200})} action={<Open screen={g.inventory} t={t}/>}>
    <StatusRows label={b.states} t={t} rows={v.counts.map(x=>({key:x.state,label:state(x.state),phase:x.phase,count:x.count,capped:x.capped,
     tone:x.state==="QUARANTINED"?"warning" as const:undefined,badge:x.state==="QUARANTINED"?t.check:undefined,
     target:href(x.state==="RESERVED"?g.reservation:x.state==="ISSUED"?g.issue:x.state==="AVAILABLE"?g.inventory:g.intake)}))}/>
   </Panel>}/>
  <div data-span={12} data-kpi-row>
   <TileList label={fr?"Sécurité transfusionnelle et hémovigilance":"Transfusion safety and haemovigilance"}>
    <StatTile label={fr?"Unités délivrées (en cours)":"Issued / active transfusions"} icon={Droplet} value={String(v.issued.length)} href={href(g.issue)} linkLabel={t.open}/>
    <StatTile label={fr?"Réactions transfusionnelles ouvertes":"Open transfusion reactions"} icon={AlertTriangle} value={String(v.reactions.length)} tone={v.reactions.length>0?"urgent":"good"} badge={v.reactions.length>0?t.attention:(fr?"Aucune":"Clear")} href={href(g.monitoring)} linkLabel={t.open}/>
    <StatTile label={fr?"Réservations crossmatch actives":"Active crossmatch reservations"} icon={CheckCircle2} value={String(v.reserved.length)} href={href(g.reservation)} linkLabel={t.open}/>
    <StatTile label={fr?"Unités périmées détenues":"Expired units still held"} icon={Clock} value={String(v.expiredHeld.length)} tone={v.expiredHeld.length>0?"urgent":"good"} badge={v.expiredHeld.length>0?t.attention:undefined} href={href(g.inventory)} linkLabel={t.open}/>
   </TileList>
  </div>
 </>;
}

/** Presentational home for one diagnostics role: title, urgent banner, quick actions, one tabbed card of work lists with a second panel beside it; reads are passed in so the page and tests share one renderer. */
const ROLE_ICON:Record<DiagnosticsRole,typeof Pill>={pharmacy:Pill,laboratory:FlaskConical,imaging:ScanLine,bloodbank:Droplet};
const NOBODY:Who={name:null,job:null,department:null};
export function DiagnosticsView({role,lang,reads,readAt,round=0,refresh,now=Date.now(),who=NOBODY}:{role:DiagnosticsRole;lang:Lang;reads:Reads;readAt:number|null;round?:number;refresh:()=>void;now?:number;who?:Who}){
 useFacilityProfile();
 const t=DIAGNOSTICS_TEXT[lang] as T,head=t[role];
 // Page actions: RoleHome leaves out what the role menu already offers and keeps at most three.
 const actions:HomeAction[]=Object.entries((head.actions??{}) as Record<string,string>).flatMap(([key,label])=>{const target=href(TARGETS[role][key]);return target?[{key,label,href:target,icon:ROLE_ICON[role]}]:[];});
 // A viewer whose job has none of the laboratory lists (every read refused) gets one line, not the frame of a dashboard with empty cards.
 if(role==="laboratory"&&SOURCES.laboratory.length>0&&SOURCES.laboratory.every(s=>reads[s.id]?.phase==="denied"))return <div data-role-home data-diagnostics-home="laboratory" data-lab-home-refused="" lang={lang}>
  <h1 id="my-work" className="visually-hidden">{HOME_TEXT[lang].title}</h1>
  <StateMessage kind="denied" message={lang==="fr"?"Votre poste ne comprend pas le laboratoire : rien du laboratoire n’est affiché ici.":"Your job does not include the laboratory: nothing of the laboratory is shown here."}/></div>;
 if(role==="laboratory")return <Retry.Provider value={{refresh,lang}}><LabHome reads={reads} t={t} lang={lang} now={now} who={who} round={round}/></Retry.Provider>;
 // The pharmacist home is the owner's drawing itself (its own welcome card and quick actions), so it is not framed by RoleHome.
 if(role==="pharmacy")return <PharmacyHome reads={reads} t={t} lang={lang} now={now} who={who} readAt={readAt} round={round} refresh={refresh}/>;
 return <RoleHome lang={lang} now={new Date(now)} role={`${head.title} · ${head.subtitle}`} note={readAt!==null?fill(t.updated,{t:when(lang,readAt)}):undefined} actions={actions} onRefresh={refresh}
  attributes={{"data-diagnostics-home":role}}>
  <Retry.Provider value={{refresh,lang}}><DashboardGrid>
   <UrgentStrip role={role} reads={reads} t={t} now={now}/>
   {role==="imaging"?<ImagingPanels reads={reads} t={t} lang={lang}/>
    :<BloodPanels reads={reads} t={t} lang={lang} now={now}/>}
  </DashboardGrid></Retry.Provider>
 </RoleHome>;
}

export function DiagnosticsDashboard({role,lang,sessionKey,closed,user,person}:{role:DiagnosticsRole;lang:Lang;sessionKey:string;closed?:readonly string[];user?:string|null;person?:ShellPerson|null}){
 const {reads,readAt,round,refresh}=useDiagnosticsReads(role,sessionKey,closed);
 const who=useWho(user,person);
 return <DiagnosticsView role={role} lang={lang} reads={reads} readAt={readAt} round={round} refresh={refresh} who={who}/>;
}
