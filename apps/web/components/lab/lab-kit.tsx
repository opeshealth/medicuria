"use client";
/**
 * Shared parts of the laboratory screens: the connection to the laboratory service, the lists that load on open and refresh themselves,
 * the patient banner and the hand-over of an order from one step to the next. Nothing clinical is written here: tests, ranges, limits and
 * reasons are read from the hospital's laboratory settings.
 */
import Link from "next/link";
import {createContext,useCallback,useContext,useEffect,useRef,useState} from "react";
import type {ComponentType,MouseEvent as ReactMouseEvent,ReactNode} from "react";
import {ArrowLeft,RotateCw,UserRound} from "lucide-react";
import {Badge,PatientBanner,SearchFilterBar,StateMessage,TabList,TabPanel,WorklistTable,type Column,type ConfirmRequest,type Tone} from "../dashboards/kit";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {recordNumber} from "../../lib/registry/patient-search";
import {showTime} from "../../lib/facility-profile";
import {uuid} from "../../lib/clinical-bff";
import {clearLabTask,handoffLabTask,takeLabTask,type LabContext as TaskContext,type LabTask} from "./lab-workflow";
import {labFlag,labStatus,plainCode,type Lang,type LabText} from "./lab-text";
import css from "./lab-workspace.module.css";

export type Row=Record<string,unknown>;
export type LabIcon=ComponentType<{"aria-hidden"?:boolean|"true"}>;
export const s=(v:unknown)=>v==null?"":String(v);
export const rows=(v:unknown):Row[]=>Array.isArray(v)?v as Row[]:[];
export const words=(v:unknown):string[]=>Array.isArray(v)?v.filter((x):x is string=>typeof x==="string"):[];
export const when=(v:unknown)=>v?showTime(String(v)):"—";

export type Lab={
 lang:Lang;t:LabText;busy:boolean;
 /** Reads from the laboratory service. Null means the read failed; the list then offers "Try again". An optional read never closes the page. */
 get:<X,>(route:string,optional?:boolean)=>Promise<X|null>;
 post:(route:string,body?:Record<string,unknown>)=>Promise<boolean>;
 confirm:(request:ConfirmRequest)=>Promise<boolean>;
 openSettings:()=>void;
};
export const LabContext=createContext<Lab|null>(null);
export function useLab():Lab{
 const lab=useContext(LabContext);
 if(!lab)throw new Error("Laboratory screens must be rendered inside LabWorkbench");
 return lab;
}

export function Retry({onClick}:{onClick:()=>void}){
 const {t}=useLab();
 return <button type="button" className={css.secondary} onClick={onClick}><RotateCw aria-hidden="true"/>{t.retry}</button>;
}
/** A list that has not been read yet: loading, or failed with a way to try again. Never shown as empty. */
export function ListState({failed,reload}:{failed:boolean;reload:()=>void}){
 const {t}=useLab();
 return failed?<StateMessage kind="error" title={t.listFailedTitle} message={t.listFailed} action={<Retry onClick={reload}/>}/>:<StateMessage kind="loading" message={t.loading}/>;
}

const PRIORITY_RANK:Record<string,number>={STAT:0,ASAP:1,URGENT:2,ROUTINE:3};
const rank=(row:Row)=>PRIORITY_RANK[s(row.priority)]??4;
/** Most urgent first, then the one that has waited longest. */
export const urgentFirst=(timeKey:string)=>(a:Row,b:Row)=>rank(a)-rank(b)||s(a[timeKey]).localeCompare(s(b[timeKey]));
export const urgentTone=(row:Row):Tone|undefined=>row.priority==="STAT"?"urgent":undefined;

export function PriorityBadge({code}:{code:unknown}){
 const {lang}=useLab();
 return <Badge tone={code==="STAT"||code==="ASAP"||code==="URGENT"?"urgent":"info"}>{stateLabel(code,lang)}</Badge>;
}
export function StatusBadge({code}:{code:unknown}){
 const {t,lang}=useLab();
 const tone:Tone|undefined=code==="VERIFIED"||code==="ACKNOWLEDGED"?"good":code==="RECOLLECT_REQUIRED"||code==="REJECTED"||code==="RETURNED"||code==="ESCALATED"?"warning":code==="CANCELLED"||code==="SUPERSEDED"?undefined:"info";
 return <Badge tone={tone}>{labStatus(t,lang,code)}</Badge>;
}
/** The flag the laboratory service worked out from the hospital's ranges. A word and a colour, never colour alone. */
export function FlagBadge({code}:{code:unknown}){
 const {t,lang}=useLab();
 const value=s(code);
 if(!value)return <>—</>;
 return <Badge tone={value.startsWith("CRITICAL")?"urgent":value==="NORMAL"?"good":value==="NOT_EVALUATED"?undefined:"warning"}>{labFlag(t,lang,value)}</Badge>;
}
/** The time something started waiting, with how long ago in plain words. */
export function Waiting({since}:{since:unknown}){
 const {lang}=useLab();
 const from=Date.parse(s(since));
 if(!Number.isFinite(from))return <>—</>;
 const minutes=Math.max(0,Math.round((Date.now()-from)/60000)),hours=Math.floor(minutes/60),days=Math.floor(hours/24);
 const ago=days>0?days+(lang==="fr"?" j ":" d ")+(hours%24)+" h":hours>0?hours+" h "+(minutes%60)+" min":minutes+" min";
 return <>{showTime(s(since))}<span className={css.waited}>{ago}</span></>;
}

/** Test names from the hospital's active test list; a test that is not listed is shown by its own code, read as words. */
export function useTestNames(){
 const {get}=useLab();
 const [names,setNames]=useState<Record<string,string>>({});
 useEffect(()=>{
  let live=true;
  void get<{versions:Row[]}>("config/TEST",true).then(r=>{
   if(live&&r)setNames(Object.fromEntries(rows(r.versions).filter(v=>v.status==="ACTIVE").map(v=>[s(v.testCode),s(v.display)||plainCode(s(v.testCode))])));
  });
  return()=>{live=false;};
 },[get]);
 return useCallback((codes:unknown)=>(Array.isArray(codes)?codes:[codes]).map(s).filter(Boolean).map(code=>names[code]??plainCode(code)).join(", ")||"—",[names]);
}

/** A list read on open and refreshed while the page is visible. A failed refresh keeps the rows already on screen. */
export function useLabList(route:string,member:string){
 const {get,busy}=useLab();
 const [list,setList]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 const load=useCallback(async()=>{
  const r=await get<Record<string,unknown>>(route);
  if(r&&Array.isArray(r[member])){setList(r[member] as Row[]);setFailed(false);}else setFailed(true);
 },[get,route,member]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(load,!busy);
 return {rows:list,failed,load};
}
export type LabList=ReturnType<typeof useLabList>;
export const useOrders=()=>useLabList("orders","orders");

/** One order opened from a list or handed over from the step before, with its results when the step needs them. */
/** `takeHandoff=false` when the caller reads the hand-over for this screen itself (the orders page reads M11-S01 for its details panel). */
export function useOrderTask(screen:LabTask,withResults:boolean,takeHandoff=true){
 const {get}=useLab();
 const [orderId,setOrderId]=useState(""),[specimenId,setSpecimenId]=useState("");
 const [order,setOrder]=useState<Row|null>(null),[results,setResults]=useState<Row[]>([]),[failed,setFailed]=useState(false);
 const ticket=useRef(0),handed=useRef<TaskContext|null>(null);
 const open=useCallback(async(id:string,specimen="",keep=false)=>{
  const value=id.toLowerCase();
  if(!uuid.test(value))return;
  const mine=++ticket.current;
  setOrderId(value);setSpecimenId(specimen);setFailed(false);
  if(!keep){setOrder(null);setResults([]);}
  const [detail,found]=await Promise.all([get<Row>("orders/"+value),withResults?get<{results:Row[]}>("orders/"+value+"/results"):Promise.resolve(null)]);
  if(mine!==ticket.current)return;
  if(!detail||s(detail.orderId)!==value||(withResults&&(!found||!Array.isArray(found.results)))){setFailed(true);return;}
  if(specimen&&!rows(detail.specimens).some(row=>s(row.specimenId)===specimen&&row.status==="RECEIVED")){setOrder(null);setResults([]);setFailed(true);return;}
  setOrder(detail);setResults(found?.results??[]);
 },[get,withResults]);
 const close=useCallback(()=>{ticket.current++;handed.current=null;setOrderId("");setSpecimenId("");setOrder(null);setResults([]);setFailed(false);},[]);
 /** Reads the open order again and keeps it on screen meanwhile. */
 const reload=useCallback(()=>open(orderId,specimenId,true),[open,orderId,specimenId]);
 // The hand-over is read once. It is kept in a ref so that a development double mount still opens the order.
 useEffect(()=>{
  if(takeHandoff)handed.current=takeLabTask(screen)??handed.current;
  if(handed.current)void open(handed.current.order,handed.current.specimen??"");
  return()=>{ticket.current++;};
 },[screen,open,takeHandoff]);
 return {orderId,specimenId,order,results,failed,open,close,reload};
}
export type OrderTask=ReturnType<typeof useOrderTask>;

/** Opens another laboratory step and carries the order (and specimen) with it in memory: nothing is put in the address or in browser storage. */
/** `open`: the link is a list row's way in to the patient's task, so it has the Open look (sidebar colour, white text). */
export function TaskLink({screen,context,icon:Icon,open=false,children}:{screen:LabTask;context?:TaskContext;icon:LabIcon;open?:boolean;children:ReactNode}){
 const carry=(event:ReactMouseEvent)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(context)handoffLabTask(screen,context);else clearLabTask();
 };
 return <Link className={open?"button-open":css.secondary} href={screenPath(screen)} onClick={carry}><Icon aria-hidden="true"/>{children}</Link>;
}

/** The patient of the open task: name, age and record number, with the allergy flag. */
export function LabPatient({patientId,detail,place}:{patientId:unknown;detail?:string;place?:string}){
 const {lang}=useLab();
 const id=s(patientId).toLowerCase(),known=uuid.test(id);
 const who=usePatientIdentities(known?[id]:[]);
 const allergy=usePatientAllergyStatus(known?id:null,lang);
 if(!known)return null;
 return <PatientBanner name={patientLabel(who[id],lang)} identifier={recordNumber(id)} demographics={detail} location={place} allergy={allergy} lang={lang}/>;
}
/** The patient's name for a confirmation, a label or a search. */
export function usePatientLabel(patientId:unknown){
 const {lang}=useLab();
 const id=s(patientId).toLowerCase();
 const who=usePatientIdentities(uuid.test(id)?[id]:[]);
 return patientLabel(who[id],lang);
}

/** The heading of a task that opens in place of its list (owner rule 2026-12-09: an opened record starts at the top). On opening it is brought to the
 * top of the screen and takes the focus, so keyboard and screen reader users land on it too. The jump is instant, never a smooth scroll. */
export function TaskHeading({children}:{children:ReactNode}){
 const ref=useRef<HTMLHeadingElement>(null);
 useEffect(()=>{
  const heading=ref.current;if(!heading)return;
  heading.focus({preventScroll:true});
  const still=window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  heading.scrollIntoView({block:"start",behavior:still?"instant":"auto"});
 },[]);
 return <h2 ref={ref} tabIndex={-1} className={css.taskHeading}>{children}</h2>;
}
/** The frame of an opened task: a way back to the list, then the task once its order is read. */
export function TaskFrame({task,children}:{task:OrderTask;children:(order:Row)=>ReactNode}){
 const {t}=useLab();
 const testNames=useTestNames(),patient=usePatientLabel(task.order?.patientId);
 return <div className={css.stack}>
  <TaskHeading>{task.order?patient+" · "+testNames(task.order.tests):t.loading}</TaskHeading>
  <div><button type="button" className={css.quiet} onClick={task.close}><ArrowLeft aria-hidden="true"/>{t.backToList}</button></div>
  {task.failed?<StateMessage kind="error" message={t.orderFailed} action={<Retry onClick={()=>void task.reload()}/>}/>
   :!task.order?<StateMessage kind="loading" message={t.loading}/>:children(task.order)}
 </div>;
}

/** The patient's name in a queue row; a button that opens the patient's laboratory page when the list allows it. */
function OpenPatient({name,open}:{name:string;open?:()=>void}){
 const {t}=useLab();
 if(!open)return <>{name}</>;
 return <button type="button" className={css.patientLink} title={t.openPatient} onClick={open}><UserRound aria-hidden="true"/>{name}</button>;
}

/** The drawing's six-step flow (1 Request to 6 Release), `step` being the current one (0 based). */
export function LabFlow({step}:{step:number}){
 const {t}=useLab();
 return <ol className={css.drawnSteps} aria-label={t.flowLabel}>{t.flowSteps.map((name,i)=><li key={name} data-state={i<step?"done":i===step?"now":undefined} aria-current={i===step?"step":undefined}>{name}{i<step&&<span className="visually-hidden"> ({t.flowDone})</span>}</li>)}</ol>;
}
/** priorities: when set, only rows of these priorities (the drawn "STAT and urgent" chip). */
export type QueueTab={key:string;label:string;statuses:readonly string[];priorities?:readonly string[]};
/** A worklist: step tabs with counts, one search field, most urgent first. `statusKey` and `timeKey` name the row members to group and sort by. */
/** `tools`: the drawn buttons at the right end of the chip row (Scan and Register sample, Print worklist); `after`: what the drawing puts
 *  under that row (the six-step flow). */
export function Worklist({id,label,tabs,list,columns,statusKey,timeKey,haystack,searchLabel,rowKey,tools,after}:{
 id:string;label:string;tabs:readonly QueueTab[];list:LabList;columns:Column<Row>[];statusKey:string;timeKey:string;
 haystack:(row:Row)=>string;searchLabel:string;rowKey:(row:Row)=>string;tools?:ReactNode;after?:ReactNode;
}){
 const {t,lang}=useLab();
 const [tab,setTab]=useState(tabs[0].key),[query,setQuery]=useState("");
 if(!list.rows)return <ListState failed={list.failed} reload={()=>void list.load()}/>;
 const all=list.rows;
 const inTab=(key:string)=>{const tab=tabs.find(x=>x.key===key),statuses=tab?.statuses??[];return all.filter(row=>statuses.includes(s(row[statusKey]))&&(!tab?.priorities||tab.priorities.includes(s(row.priority))));};
 const needle=query.trim().toLowerCase(),here=inTab(tab);
 const shown=here.filter(row=>!needle||haystack(row).toLowerCase().includes(needle)).sort(urgentFirst(timeKey));
 return <div className={css.stack}>
  <div className={css.drawnRow}><TabList tabs={tabs.map(x=>{const mine=inTab(x.key);return {key:x.key,label:x.label,count:mine.length,urgent:mine.some(row=>row.priority==="STAT")};})} active={tab} onChange={setTab} label={label} idPrefix={id} className={css.drawnBar}/>
   {tools&&<div className={css.drawnTools}>{tools}</div>}</div>
  {after}
  <SearchFilterBar query={query} onQueryChange={setQuery} placeholder={searchLabel} totalCount={here.length} filteredCount={shown.length} lang={lang}/>
  {list.failed&&<StateMessage kind="unavailable" message={t.refreshFailed} action={<Retry onClick={()=>void list.load()}/>}/>}
  <TabPanel idPrefix={id} tabKey={tab} active>
   {shown.length?<WorklistTable caption={label} columns={columns} rows={shown} rowKey={rowKey} rowTone={urgentTone} clinical/>
    :<StateMessage kind="empty" message={needle?t.noMatch:t.nothingWaiting}/>}
  </TabPanel>
 </div>;
}

/** Laboratory orders at the given steps. The last column holds the one next action of each row. */
/** `onOpen`: the patient name opens that order's patient page in place, on its next step, so nobody searches for the patient again. */
export function OrderList({id,tabs,orders,only,action,onOpen,tools,after}:{id:string;tabs:readonly QueueTab[];orders:LabList;only?:string;action:(order:Row)=>ReactNode;onOpen?:(order:Row)=>void;tools?:ReactNode;after?:ReactNode}){
 const {t,lang}=useLab();
 const testNames=useTestNames();
 const patientName=usePatientNames((orders.rows??[]).map(row=>s(row.patientId)));
 const list:LabList=only&&orders.rows?{...orders,rows:orders.rows.filter(row=>s(row.patientId)===only)}:orders;
 const columns:Column<Row>[]=[
  {key:"patient",label:t.patient,render:row=><OpenPatient name={patientName(row.patientId)} open={onOpen&&(()=>onOpen(row))}/>},
  {key:"tests",label:t.tests,render:row=>testNames(row.testCodes)},
  {key:"priority",label:t.priority,render:row=><PriorityBadge code={row.priority}/>},
  {key:"status",label:t.status,render:row=><StatusBadge code={row.status}/>},
  {key:"waiting",label:t.waitingSince,render:row=><Waiting since={row.requestedAt}/>},
  {key:"action",label:t.action,render:row=><div className={css.rowActions}>{action(row)}</div>},
 ];
 return <Worklist id={id} label={t.orderTabs} tabs={tabs} list={list} columns={columns} statusKey="status" timeKey="requestedAt" searchLabel={t.searchOrders} rowKey={row=>s(row.orderId)} tools={tools} after={after}
  haystack={row=>[patientName(row.patientId),testNames(row.testCodes),stateLabel(row.priority,lang),labStatus(t,lang,row.status)].join(" ")}/>;
}

/** Received specimens on the bench. */
export function BenchList({id,list,action,onOpen,tools,after,drawn}:{id:string;list:LabList;action:(specimen:Row)=>ReactNode;onOpen?:(specimen:Row)=>void;tools?:ReactNode;after?:ReactNode;drawn?:boolean}){
 const {t,lang}=useLab();
 const testNames=useTestNames();
 const patientName=usePatientNames((list.rows??[]).map(row=>s(row.patientId)));
 // The drawn Worklist page (M11-S05) has the chips All, To enter, To validate, STAT and urgent; result entry keeps its two steps.
 const tabs:QueueTab[]=drawn?[{key:"all",label:t.tabs.all,statuses:["RECEIVED","PROCESSED"]},{key:"toEnter",label:t.tabs.enterDrawn,statuses:["RECEIVED"]},{key:"entered",label:t.tabs.validateDrawn,statuses:["PROCESSED"]},
  {key:"statUrgent",label:t.tabs.statUrgent,statuses:["RECEIVED","PROCESSED"],priorities:["STAT","ASAP","URGENT"]}]
  :[{key:"toEnter",label:t.tabs.toEnter,statuses:["RECEIVED"]},{key:"entered",label:t.tabs.entered,statuses:["PROCESSED"]}];
 const columns:Column<Row>[]=[
  {key:"accession",label:t.accession,render:row=><span className={css.accession}>{s(row.accessionNo)}</span>},
  {key:"patient",label:t.patient,render:row=><OpenPatient name={patientName(row.patientId)} open={onOpen&&(()=>onOpen(row))}/>},
  {key:"tests",label:t.tests,render:row=>testNames(row.testCodes)},
  {key:"type",label:t.specimenType,render:row=>plainCode(s(row.specimenTypeCode))||"—"},
  {key:"priority",label:t.priority,render:row=><PriorityBadge code={row.priority}/>},
  {key:"received",label:t.received,render:row=><Waiting since={row.receivedAt}/>},
  {key:"action",label:t.action,render:row=><div className={css.rowActions}>{action(row)}</div>},
 ];
 return <Worklist id={id} label={t.benchTabs} tabs={tabs} list={list} columns={columns} statusKey="orderStatus" timeKey="receivedAt" searchLabel={t.searchBench} rowKey={row=>s(row.specimenId)} tools={tools} after={after}
  haystack={row=>[s(row.accessionNo),patientName(row.patientId),testNames(row.testCodes),plainCode(s(row.specimenTypeCode)),stateLabel(row.priority,lang)].join(" ")}/>;
}
