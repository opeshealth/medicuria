"use client";
/**
 * The laboratory pages of the owner's approved drawing (6-laboratory.html) that are not one of the nine laboratory screens: results (the drawn
 * chips over the order steps), patients (of the laboratory's own orders), test catalog, quality control, equipment, reagents and inventory, reports, team and tasks, laboratory settings and stock requests. They render inside
 * LabWorkbench, so every read and action goes through the same /api/lab/proxy connection, the same refusal states and the same
 * one-command-per-intent posts. Data comes only from the laboratory service; a drawn block with no read keeps its drawn place and says in
 * one quiet line that it is not available yet. No number is made up and no button pretends to work.
 */
import Link from "next/link";
import {useCallback,useEffect,useState,type CSSProperties,type ReactNode} from "react";
import {Check,ClipboardCheck,FileText,History,PackagePlus,Phone,Plus,Printer,Download,Send,CalendarPlus,X} from "lucide-react";
import {DetailPanel} from "../ui/DetailPanel";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useFacilityProfile} from "../../lib/facility-profile";
import {useStaffNames} from "../notes/use-staff-names";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {recordNumber} from "../../lib/registry/patient-search";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {TaskLink,useLab,useLabList,useTestNames,rows,s,when,type Row} from "./lab-kit";
import {handoffCriticalNotification} from "./lab-workflow";
import {labStatus,plainCode} from "./lab-text";
import {LAB_CONFIG_ROUTE,LAB_PAGE_ROUTES,LAB_PAGE_TEXT,type LabPage,type LabPageText} from "./lab-pages-text";
import css from "./lab-pages.module.css";
import work from "./lab-workspace.module.css";

const cols=(c:string)=>({"--cols":c} as CSSProperties);
/** A drawn line: one white row with the drawn column widths. */
function DrawnRow({c,children}:{c:string;children:ReactNode[]}){return <div className={css.row} style={cols(c)}>{children.map((x,i)=><div key={i}>{x}</div>)}</div>;}
/** A drawn table in its white box. */
function Table({label,head,children}:{label:string;head:ReactNode[];children:ReactNode}){
 return <div className={css.box} tabIndex={0} role="region" aria-label={label}><table className={css.table} aria-label={label}><thead><tr>{head.map((h,i)=><th key={i} scope="col">{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>;
}
/** A drawn button whose action has no backend yet: it keeps its drawn place, cannot be pressed and says why on hover. */
function NotYet({t,icon,children}:{t:LabPageText;icon?:ReactNode;children:ReactNode}){return <button type="button" className={css.chip} disabled title={t.notBuilt}>{icon}{children}</button>;}
function Tiles({labels}:{labels:string[]}){return <div className={css.tiles}>{labels.map(l=><div key={l} className={css.tile}><b>—</b><span>{l}</span></div>)}</div>;}
function Empty({children}:{children:ReactNode}){return <p className={css.empty} role="status">{children}</p>;}

export function LabDrawnPage({page}:{page:LabPage}){
 const {lang}=useLab();const t=LAB_PAGE_TEXT[lang];
 useFacilityProfile();
 switch(page){
  case "results":return <Results t={t}/>;
  case "patients":return <Patients t={t}/>;
  case "catalog":return <TestCatalog t={t}/>;
  case "qc":return <div className={css.page}><Tiles labels={t.qcTiles}/><Empty>{t.qcEmpty}</Empty></div>;
  case "equipment":return <div className={css.page}><Tiles labels={t.eqTiles}/><Empty>{t.eqEmpty}</Empty></div>;
  case "reagents":return <div className={css.page}>
   <div className={css.bar}><NotYet t={t} icon={<ClipboardCheck aria-hidden="true"/>}>{t.stockCount}</NotYet><NotYet t={t} icon={<PackagePlus aria-hidden="true"/>}>{t.receiveDelivery}</NotYet><span className={css.spacer}/>
    <Link className={css.chip+" "+css.chipPrimary} href={LAB_PAGE_ROUTES.stock}><Send aria-hidden="true"/>{t.requestFromStore}</Link></div>
   <Empty>{t.reagentsEmpty}</Empty></div>;
  case "reports":return <Reports t={t}/>;
  case "team":return <Team t={t}/>;
  case "settings":return <Settings t={t}/>;
  case "stock":return <StockRequests t={t}/>;
 }
}

// ---------------- test catalog: the hospital's laboratory settings, read from the laboratory service ----------------
const KINDS=["TEST","REFERENCE_INTERVAL","CRITICAL_LIMIT","REJECTION_REASON","ESCALATION_TIMER"] as const;
type Kind=typeof KINDS[number];
type Tab="tests"|"sampleTypes"|"ranges"|"critical"|"reasons"|"timer"|"waiting";
const TAB_KIND:Record<Exclude<Tab,"waiting">,Kind>={tests:"TEST",sampleTypes:"TEST",ranges:"REFERENCE_INTERVAL",critical:"CRITICAL_LIMIT",reasons:"REJECTION_REASON",timer:"ESCALATION_TIMER"};
type Lists=Record<Kind,Row[]|null>;

function useConfig(){
 const {get}=useLab();
 const [lists,setLists]=useState<Lists|null>(null),[failed,setFailed]=useState(false);
 const load=useCallback(async()=>{
  const found=await Promise.all(KINDS.map(k=>get<{versions:Row[]}>("config/"+k,true)));
  setLists(Object.fromEntries(KINDS.map((k,i)=>[k,found[i]&&Array.isArray(found[i]?.versions)?found[i]!.versions:null])) as Lists);
  setFailed(found.some(r=>!r));
 },[get]);
 useEffect(()=>{void load();},[load]);
 return {lists,failed,load};
}
const bounds=(r:Row)=>r.lowerBound!=null||r.upperBound!=null?s(r.lowerBound??"…")+"–"+s(r.upperBound??"…"):"—";
const words=(v:unknown)=>Array.isArray(v)?v.map(s).filter(Boolean):[];

function TestCatalog({t}:{t:LabPageText}){
 const {lang,post,busy,confirm,t:lt}=useLab();
 const {lists,failed,load}=useConfig();
 const staff=useStaffNames();
 // The drawing has no search on this page; the code keeps the filter so a future search can be put back in one line.
 const query="";
 const [tab,setTab]=useState<Tab>("tests"),[open,setOpen]=useState(""),[notes,setNotes]=useState<Record<string,string>>({}),[noteError,setNoteError]=useState("");
 const active=(k:Kind)=>(lists?.[k]??[]).filter(r=>r.status==="ACTIVE");
 const waiting=KINDS.flatMap(k=>(lists?.[k]??[]).filter(r=>r.status==="PROPOSED").map(r=>({kind:k,r})));
 const needle=query.trim().toLowerCase();
 const tests=active("TEST").filter(r=>!needle||[s(r.testCode),s(r.display),s(r.terminologyCode)].join(" ").toLowerCase().includes(needle));
 const testCodes=new Set(tests.map(r=>s(r.testCode)));
 const name=(r:Row)=>s(r.display)||plainCode(s(r.testCode),lang);
 const critical=(r:Row)=>[r.lowerBound!=null?t.below+" "+s(r.lowerBound):"",r.upperBound!=null?t.above+" "+s(r.upperBound):""].filter(Boolean).join(" "+t.or+" ")||"—";
 const who=(r:Row)=>r.proposedByMe?t.you:staff.people.find(p=>p.practitionerId.toLowerCase()===s(r.proposedBy).toLowerCase())?.displayName??t.staff;
 const value=(k:Kind,r:Row)=>k==="TEST"?s(r.testCode)+" · "+name(r):k==="REJECTION_REASON"?s(r.reasonCode)+" · "+s(r.display):k==="ESCALATION_TIMER"?Math.round(Number(r.timerSeconds)/60)+" "+t.minutes+" · "+plainCode(s(r.escalateToRoleCode),lang)
  :s(r.testCode)+" · "+s(r.analyteCode)+" · "+bounds(r)+" "+s(r.unit);
 const propose=(label:string)=><Link className={css.chip} href={LAB_CONFIG_ROUTE}>{label}</Link>;
 const state=<span className={css.pill+" "+css.ok}>{t.active}</span>;
 const decide=async(kind:Kind,r:Row,decision:"ACTIVATE"|"REJECT")=>{
  const id=s(r.configId),note=(notes[id]??"").trim();
  if(decision==="REJECT"&&!note){setNoteError(id);return;}
  setNoteError("");
  if(!await confirm({title:decision==="ACTIVATE"?t.approve:t.reject,message:(decision==="ACTIVATE"?t.approveConfirm:t.rejectConfirm)+" "+t.kinds[kind]+": "+value(kind,r),confirmLabel:decision==="ACTIVATE"?t.approve:t.reject,tone:decision==="ACTIVATE"?"primary":"danger"}))return;
  if(await post("config/versions/"+id+"/review",{decision,...(decision==="REJECT"?{note}:{})}))void load();
 };
 const ranges=(k:Kind)=>active(k).filter(r=>!needle||testCodes.has(s(r.testCode)));
 const counts:Record<Tab,number|undefined>={tests:active("TEST").length,sampleTypes:undefined,ranges:undefined,critical:undefined,reasons:undefined,timer:undefined,waiting:waiting.length};
 const chosen=active("TEST").find(r=>s(r.configId)===open);
 const body=():ReactNode=>{
  // A list that could not be read says so; it is never shown as empty.
  if(!lists)return <Empty>{lt.loading}</Empty>;
  if(tab!=="waiting"&&!lists[TAB_KIND[tab]]||tab==="waiting"&&failed)return <Empty>{lt.listFailedTitle}</Empty>;
  switch(tab){
   // Drawn rows: code, name, sample, section, price, time, Edit. Section, price and time are not in the laboratory settings yet: a dash.
   case "tests":return tests.length?<div>{tests.map(r=><DrawnRow key={s(r.configId)} c="80px 1fr 170px 140px 110px 90px 90px">{[<b key="c">{s(r.testCode)}</b>,name(r),plainCode(s(r.specimenTypeCode),lang)||"—",
     <span key="s" title={t.notBuilt}>—</span>,<span key="p" title={t.notBuilt}>—</span>,<span key="h" title={t.notBuilt}>—</span>,
     <button key="e" type="button" className={css.chip} aria-haspopup="dialog" onClick={()=>setOpen(s(r.configId))}>{t.edit}</button>]}</DrawnRow>)}</div>
    :<Empty>{needle?t.noMatch:t.noTests}</Empty>;
   // Drawn rows: sample type, container, volume, Edit; the sample types are those of the hospital's tests, container and volume have no setting yet.
   case "sampleTypes":{const types=[...new Set(active("TEST").map(r=>s(r.specimenTypeCode)).filter(Boolean))];
    return types.length?<div>{types.map(code=><DrawnRow key={code} c="1fr 1fr 100px 90px">{[<b key="n">{plainCode(code,lang)}</b>,<span key="c" title={t.notBuilt}>—</span>,<span key="v" title={t.notBuilt}>—</span>,
     <Link key="e" className={css.chip} href={LAB_CONFIG_ROUTE}>{t.edit}</Link>]}</DrawnRow>)}</div>:<Empty>{t.noRows}</Empty>;}
   // Drawn rows: test, reference range, "Critical: …", Edit. Each range with the critical limit of the same analyte.
   case "ranges":{const list=ranges("REFERENCE_INTERVAL");
    return list.length?<div>{list.map(r=>{const lim=active("CRITICAL_LIMIT").find(x=>s(x.testCode)===s(r.testCode)&&s(x.analyteCode)===s(r.analyteCode));
     return <DrawnRow key={s(r.configId)} c="220px 1fr 220px 90px">{[<b key="t">{s(r.testCode)} · {s(r.analyteCode)}</b>,bounds(r)+(s(r.unit)?" "+s(r.unit):""),<span key="l" className={lim?css.red:undefined}>{t.criticalPrefix} {lim?critical(lim):"—"}</span>,propose(t.edit)]}</DrawnRow>;})}</div>
    :<Empty>{t.noRows}</Empty>;}
   case "critical":{const k=TAB_KIND[tab],list=ranges(k);
    return list.length?<Table label={t.catalogTabs[tab]} head={[t.cols.test,t.cols.analyte,t.cols.unit,t.cols.criticalWhen,t.cols.source,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]}>
     {list.map(r=><tr key={s(r.configId)}><td><b>{s(r.testCode)}</b></td><td>{s(r.analyteCode)}</td><td>{s(r.unit)||"—"}</td><td><span className={css.red}>{critical(r)}</span></td><td>{s(r.sourceRef)||"—"}</td><td>{state}</td><td>{propose(t.proposeChange)}</td></tr>)}</Table>
    :<Empty>{t.noRows}</Empty>;}
   case "reasons":{const list=active("REJECTION_REASON");
    return list.length?<Table label={t.catalogTabs.reasons} head={[t.cols.code,t.cols.reason,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]}>
     {list.map(r=><tr key={s(r.configId)}><td>{s(r.reasonCode)}</td><td>{s(r.display)||plainCode(s(r.reasonCode),lang)}</td><td>{state}</td><td>{propose(t.proposeChange)}</td></tr>)}</Table>:<Empty>{t.noRows}</Empty>;}
   case "timer":{const list=active("ESCALATION_TIMER");
    return list.length?<Table label={t.catalogTabs.timer} head={[t.cols.after,t.cols.escalateTo,t.cols.state,<span key="a" className="visually-hidden">{t.cols.action}</span>]}>
     {list.map(r=><tr key={s(r.configId)}><td>{Math.round(Number(r.timerSeconds)/60)} {t.minutes}</td><td>{plainCode(s(r.escalateToRoleCode),lang)}</td><td>{state}</td><td>{propose(t.proposeChange)}</td></tr>)}</Table>:<Empty>{t.noRows}</Empty>;}
   case "waiting":return waiting.length?<Table label={t.catalogTabs.waiting} head={[t.cols.what,t.cols.change,t.cols.by,t.cols.source,<span key="a" className="visually-hidden">{t.cols.action}</span>]}>
     {waiting.map(({kind,r})=>{const id=s(r.configId);return <tr key={id}><td>{t.kinds[kind]}</td><td>{value(kind,r)}</td><td>{who(r)}</td><td>{s(r.sourceRef)||"—"}</td>
      <td>{r.proposedByMe?<span className={css.muted}>{t.ownProposal}</span>:<span className={css.decide}>
       <button type="button" className={css.chip+" "+css.chipPrimary} disabled={busy} onClick={()=>void decide(kind,r,"ACTIVATE")}><Check aria-hidden="true"/>{t.approve}</button>
       <input className={css.input} aria-label={t.rejectNote} placeholder={t.rejectNote} maxLength={300} value={notes[id]??""} aria-invalid={noteError===id||undefined} onChange={e=>{const v=e.target.value;setNotes(x=>({...x,[id]:v}));}}/>
       <button type="button" className={css.chip} disabled={busy} onClick={()=>void decide(kind,r,"REJECT")}><X aria-hidden="true"/>{t.reject}</button>
       {noteError===id&&<span className={css.red} role="alert">{t.needNote}</span>}</span>}</td></tr>;})}</Table>:<Empty>{t.noRows}</Empty>;
  }
 };
 // The analytes of the opened test with their ranges and limits, all from the hospital's settings.
 const analyteRows=chosen?words(chosen.requiredAnalytes).map(a=>{const pick=(k:Kind)=>active(k).find(r=>s(r.testCode)===s(chosen.testCode)&&s(r.analyteCode)===a);
  const ref=pick("REFERENCE_INTERVAL"),lim=pick("CRITICAL_LIMIT");return [a,s(ref?.unit??lim?.unit)||"—",ref?bounds(ref):"—",lim?critical(lim):"—"];}):[];
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.title.catalog}>{(Object.keys(t.catalogTabs) as Tab[]).map(k=><button key={k} type="button" className={css.chip} aria-pressed={tab===k} onClick={()=>setTab(k)}>{t.catalogTabs[k]}{counts[k]!==undefined&&lists?` (${counts[k]})`:""}</button>)}</div>
  {/* Drawn on the Tests tab: Add test, at the right. A new test is proposed and approved by a second person in the laboratory settings. */}
  {tab==="tests"&&<div className={css.bar}><span className={css.spacer}/><Link className={css.chip+" "+css.chipPrimary} href={LAB_CONFIG_ROUTE} title={t.proposeTest}><Plus aria-hidden="true"/>{t.addTest}</Link></div>}
  {body()}
  <DetailPanel open={!!chosen} onClose={()=>setOpen("")} title={chosen?name(chosen):t.details} closeLabel={t.close}>
   {chosen&&<>
    <div className={css.m}><b>{s(chosen.testCode)}{s(chosen.terminologyCode)?" · "+s(chosen.terminologySystem)+" "+s(chosen.terminologyCode):""}</b><small>{plainCode(s(chosen.specimenTypeCode),lang)}</small></div>
    <Table label={t.cols.analytes} head={[t.cols.analyte,t.cols.unit,t.cols.range,t.cols.criticalWhen]}>{analyteRows.map(x=><tr key={x[0]}>{x.map((c,i)=><td key={i}>{c}</td>)}</tr>)}</Table>
    <div className={css.m}><b>{t.history}</b><small>{t.version} {s(chosen.version)} · {t.cols.source}: {s(chosen.sourceRef)||"—"}</small></div>
    <div className={css.bar}>{propose(t.proposeRange)}{propose(t.proposeRetire)}</div>
   </>}
  </DetailPanel>
 </div>;
}

// ---------------- reports ----------------
const OPEN_STATUSES=["REQUESTED","ACCEPTED","RECOLLECT_REQUIRED","COLLECTED","RECEIVED","PROCESSED"] as const;
const PRIORITY=["STAT","ASAP","URGENT","ROUTINE"];
const rank=(p:unknown)=>{const i=PRIORITY.indexOf(s(p));return i<0?PRIORITY.length:i;};
function Reports({t}:{t:LabPageText}){
 const {lang,get,t:lt}=useLab();
 const facility=useFacilityProfile() as {name?:string|null};
 const [period,setPeriod]=useState<"today"|"week"|"month">("today"),[report,setReport]=useState(5);
 const [pending,setPending]=useState<Row[]|null>(null),[failed,setFailed]=useState(false);
 // "Still pending" is the open orders the laboratory service lists by step; the other reports have no read yet.
 const load=useCallback(async()=>{
  const found=await Promise.all(OPEN_STATUSES.map(x=>get<{orders:Row[]}>("orders/status/"+x,true)));
  if(found.every(Boolean)){setPending(found.flatMap(r=>rows(r?.orders)).sort((a,b)=>rank(a.priority)-rank(b.priority)||s(a.requestedAt).localeCompare(s(b.requestedAt))));setFailed(false);}else setFailed(true);
 },[get]);
 useEffect(()=>{if(report===5)void load();},[report,load]);
 const testNames=useTestNames();
 const patient=usePatientNames((pending??[]).map(r=>s(r.patientId)));
 const tone=(p:unknown)=>p==="STAT"?css.stat:p==="URGENT"||p==="ASAP"?css.bad:css.info;
 return <div className={css.page}>
  <div className={css.bar}>
   {(["today","week","month"] as const).map(p=><button key={p} type="button" className={css.chip} aria-pressed={period===p} onClick={()=>setPeriod(p)}>{t.periods[p]}</button>)}
   <span className={css.spacer}/>
   <button type="button" className={css.chip} onClick={()=>window.print()}><Printer aria-hidden="true"/>{t.print}</button><NotYet t={t} icon={<Download aria-hidden="true"/>}>{t.export}</NotYet></div>
  {/* The drawn four figures and the lines by section: no read gives them yet, so the tiles show a dash and the lines say so. */}
  <Tiles labels={t.reportTiles}/><Empty>{t.sectionsEmpty}</Empty>
  {/* The reports the app already had stay under the drawn page, among them "Still pending", read from the laboratory service. */}
  <div className={css.bar} role="group" aria-label={t.title.reports}>{t.reportNames.map((n,i)=><button key={n} type="button" className={css.chip} aria-pressed={report===i} onClick={()=>setReport(i)}>{n}</button>)}</div>
  {report!==5?<Empty>{t.reportEmpty}</Empty>
   :!pending?<Empty>{failed?lt.listFailedTitle:lt.loading}</Empty>
   :pending.length?<Table label={t.reportNames[5]} head={[t.pendingCols.specimen,t.pendingCols.patient,t.pendingCols.tests,t.pendingCols.priority,t.pendingCols.step,t.pendingCols.waiting]}>
    {pending.map(r=><tr key={s(r.orderId)}><td>{s(r.accessionNo)||"—"}</td><td>{patient(r.patientId)}</td><td>{testNames(r.testCodes)}</td>
     <td><span className={css.pill+" "+tone(r.priority)}>{s(r.priority)==="STAT"?"STAT":plainCode(s(r.priority),lang)}</span></td><td><span className={css.pill}>{t.steps[s(r.status)]??plainCode(s(r.status),lang)}</span></td><td>{t.since} {when(r.requestedAt)}</td></tr>)}</Table>
   :<Empty>{t.noRows}</Empty>}
  <p className={css.foot}>{[facility.name,t.preparedFor,t.reportNames[report],t.periods[period]].filter(Boolean).join(" · ")}</p>
 </div>;
}

// ---------------- team and tasks, settings, stock requests ----------------
function Team({t}:{t:LabPageText}){
 const [tab,setTab]=useState<"tasks"|"timetable"|"technicians">("tasks");
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.title.team}>{(Object.keys(t.teamTabs) as (keyof typeof t.teamTabs)[]).map(k=><button key={k} type="button" className={css.chip} aria-pressed={tab===k} onClick={()=>setTab(k)}>{t.teamTabs[k]}</button>)}</div>
  {/* The drawn bars: Tasks has Assign a task; Timetable has Set a shift and Send for approval; Technicians has none. */}
  {tab==="tasks"&&<div className={css.bar}><span className={css.spacer}/><NotYet t={t} icon={<Plus aria-hidden="true"/>}>{t.assignTask}</NotYet></div>}
  {tab==="timetable"&&<div className={css.bar}><NotYet t={t} icon={<CalendarPlus aria-hidden="true"/>}>{t.setShift}</NotYet><span className={css.spacer}/><NotYet t={t} icon={<Send aria-hidden="true"/>}>{t.sendApproval}</NotYet></div>}
  <Empty>{t.teamEmpty}</Empty>
 </div>;
}

function Settings({t}:{t:LabPageText}){
 const {lists}=useConfig();
 const timer=(lists?.ESCALATION_TIMER??[]).find(r=>r.status==="ACTIVE");
 const pill=(text:string,tone?:string)=><span className={css.pill+(tone?" "+tone:"")}>{text}</span>;
 // Value and way to change each drawn setting, from what exists today: the escalation timer is a laboratory setting; the two second-person
 // checks are always enforced by the laboratory service; the others are not settings yet.
 const values:[ReactNode,ReactNode][]=[
  [<span key="v" title={t.alwaysOn}>{pill(t.on,css.ok)}</span>,<NotYet key="c" t={t}>{t.change}</NotYet>],
  [<span key="v" title={t.alwaysOn}>{pill(t.on,css.ok)}</span>,<NotYet key="c" t={t}>{t.change}</NotYet>],
  [pill(t.notSet),<NotYet key="c" t={t}>{t.change}</NotYet>],
  [timer?pill(Math.round(Number(timer.timerSeconds)/60)+" "+t.minutes,css.ok):pill(t.notSet),<Link key="c" className={css.chip} href={LAB_CONFIG_ROUTE}>{t.change}</Link>],
  [pill(t.notSet),<NotYet key="c" t={t}>{t.change}</NotYet>],
  [pill(t.notSet),<NotYet key="c" t={t}>{t.change}</NotYet>],
  [pill(t.notSet),<NotYet key="c" t={t}>{t.change}</NotYet>]];
 return <div className={css.page}>{t.settingsRows.map(([title,hint],i)=><DrawnRow key={title} c="1fr 90px 90px">{[<><b>{title}</b><small>{hint}</small></>,values[i][0],values[i][1]]}</DrawnRow>)}</div>;
}

function StockRequests({t}:{t:LabPageText}){
 const [tab,setTab]=useState(0);
 return <div className={css.page}>
  <div className={css.bar}><span className={css.spacer}/><NotYet t={t} icon={<Plus aria-hidden="true"/>}>{t.newRequest}</NotYet></div>
  <div className={css.bar} role="group" aria-label={t.title.stock}>{t.stockTabs.map((n,i)=><button key={n} type="button" className={css.chip} aria-pressed={tab===i} onClick={()=>setTab(i)}>{n}</button>)}</div>
  <div className={css.bar}><input className={css.input+" "+css.inputWide} type="search" aria-label={t.searchRequests} placeholder={t.searchRequests} disabled/></div>
  <Empty>{t.stockEmpty}</Empty>
 </div>;
}

// ---------------- results: the drawn chips over the order steps and the open critical notifications ----------------
type ResultTab="validate"|"release"|"released"|"critical";
/** Reads the reports of the verified orders a few at a time: an order is "released" once the laboratory service lists a report for it. */
function useReleased(verified:Row[]|null){
 const {get}=useLab();
 const [released,setReleased]=useState<Record<string,boolean>|null>(null),[failed,setFailed]=useState(false);
 const ids=(verified??[]).map(r=>s(r.orderId)).filter(Boolean).join(",");
 useEffect(()=>{
  let live=true;
  if(!ids){setReleased({});setFailed(false);return;}
  setReleased(null);
  void (async()=>{
   const list=ids.split(","),found:Record<string,boolean>={};let bad=false;
   for(let i=0;i<list.length&&live;i+=6){
    const part=list.slice(i,i+6);
    const got=await Promise.all(part.map(id=>get<{reports:Row[]}>("orders/"+id+"/reports",true)));
    got.forEach((r,k)=>{if(r&&Array.isArray(r.reports))found[part[k]]=r.reports.length>0;else bad=true;});
   }
   if(live){setReleased(found);setFailed(bad);}
  })();
  return()=>{live=false;};
 },[get,ids]);
 return {released,failed};
}
function Results({t}:{t:LabPageText}){
 const {lang,t:lt}=useLab();
 const toValidate=useLabList("orders/status/PROCESSED","orders"),verified=useLabList("orders/status/VERIFIED","orders"),critical=useLabList("critical/open","notifications");
 const {released,failed:reportsFailed}=useReleased(verified.rows);
 const [tab,setTab]=useState<ResultTab>("validate");
 const testNames=useTestNames();
 const all=[...(toValidate.rows??[]),...(verified.rows??[]),...(critical.rows??[])];
 const patient=usePatientNames(all.map(r=>s(r.patientId)));
 const byTab:Record<ResultTab,Row[]|null>={
  validate:toValidate.rows,
  release:verified.rows&&released?verified.rows.filter(r=>released[s(r.orderId)]===false):null,
  released:verified.rows&&released?verified.rows.filter(r=>released[s(r.orderId)]===true):null,
  critical:critical.rows?[...critical.rows].sort((a,b)=>s(a.dueAt).localeCompare(s(b.dueAt))):null,
 };
 const failed={validate:toValidate.failed,release:verified.failed||reportsFailed,released:verified.failed||reportsFailed,critical:critical.failed}[tab];
 const list=byTab[tab];
 const finding=(r:Row)=>[testNames(r.testCode),plainCode(s(r.analyteCode),lang),s(r.value),s(r.unit)].filter(Boolean).join(" ")||"—";
 const action=(r:Row)=>{
  const order=s(r.orderId);
  if(tab==="critical")return <Link className={css.chip+" "+css.chipPrimary} href={screenPath("M11-S08")} onClick={()=>handoffCriticalNotification(s(r.notificationId))}><Phone aria-hidden="true"/>{t.callDoctor}</Link>;
  if(tab==="validate")return <TaskLink open screen="M11-S07" context={{order}} icon={ClipboardCheck}>{lt.doVerify}</TaskLink>;
  if(tab==="release")return <TaskLink open screen="M11-S07" context={{order}} icon={ClipboardCheck}>{lt.release}</TaskLink>;
  return <TaskLink open screen="M11-S09" context={{order}} icon={FileText}>{lt.doReport}</TaskLink>;
 };
 const tone={validate:css.warn,release:css.info,released:css.ok,critical:css.bad}[tab];
 return <div className={css.page}>
  <div className={css.bar} role="group" aria-label={t.title.results}>{(Object.keys(t.resultTabs) as ResultTab[]).map(k=>{const n=byTab[k];
   return <button key={k} type="button" className={css.chip} aria-pressed={tab===k} onClick={()=>setTab(k)}>{t.resultTabs[k]} ({n?n.length:"—"})</button>;})}</div>
  {tab==="critical"&&<p className={work.drawnWarn} role="note"><Phone aria-hidden="true"/><span>{lt.criticalTell}</span></p>}
  {!list?<Empty>{failed?lt.listFailedTitle:tab==="release"||tab==="released"?t.checkingReports:lt.loading}</Empty>
   :list.length?<div>{list.map(r=><DrawnRow key={s(r.notificationId)||s(r.orderId)} c="250px 1fr 180px 130px 260px">{[
    <><b>{patient(r.patientId)}</b><small>{recordNumber(s(r.patientId))}</small></>,
    tab==="critical"?<b>{testNames(r.testCode)}</b>:<><b>{testNames(r.testCodes)}</b><small>{t.since} {when(r.requestedAt)}</small></>,
    tab==="critical"?<><b>{finding(r)}</b><small>{t.due} {when(r.dueAt)}</small></>:<span>—</span>,
    <span className={css.pill+" "+tone}>{t.resultSteps[tab]}</span>,
    <div className={css.bar}>{action(r)}</div>]}</DrawnRow>)}</div>
   :<Empty>{t.noRows}</Empty>}
  {failed&&list&&<Empty>{lt.refreshFailed}</Empty>}
 </div>;
}

// ---------------- patients: the patients of the latest laboratory orders ----------------
function Patients({t}:{t:LabPageText}){
 const {lang,t:lt}=useLab();
 const orders=useLabList("orders","orders");
 const [query,setQuery]=useState("");
 const testNames=useTestNames();
 const latest=new Map<string,{order:Row;count:number}>();
 for(const r of [...(orders.rows??[])].sort((a,b)=>s(b.requestedAt).localeCompare(s(a.requestedAt)))){
  const id=s(r.patientId).toLowerCase();if(!id)continue;
  const seen=latest.get(id);if(seen)seen.count++;else latest.set(id,{order:r,count:1});
 }
 const people=[...latest.entries()];
 const patient=usePatientNames(people.map(([id])=>id));
 const needle=query.trim().toLowerCase();
 const shown=people.filter(([id])=>!needle||(patient(id)+" "+recordNumber(id)).toLowerCase().includes(needle));
 return <div className={css.page}>
  <div className={css.bar}><input className={css.input+" "+css.inputWide} type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={t.findPatient} aria-label={t.findPatient}/></div>
  <p className={css.foot}>{t.patientsScope}</p>
  {!orders.rows?<Empty>{orders.failed?lt.listFailedTitle:lt.loading}</Empty>
   :shown.length?<div>{shown.map(([id,{order,count}])=><DrawnRow key={id} c="280px 1fr 120px 200px">{[
    <><b>{patient(id)}</b><small>{recordNumber(id)}</small></>,
    <><b>{testNames(order.testCodes)}</b><small>{t.lastRequest}: {when(order.requestedAt)} · {t.ordersCount}: {count}</small></>,
    <span className={css.pill}>{labStatus(lt,lang,order.status)}</span>,
    <Link className={css.chip} href={screenPath("M11-S01")} onClick={()=>setPatientHandoff(id)}><History aria-hidden="true"/>{t.openHistory}</Link>]}</DrawnRow>)}</div>
   :<Empty>{needle?lt.noMatch:t.noPatients}</Empty>}
  {orders.failed&&orders.rows&&<Empty>{lt.refreshFailed}</Empty>}
 </div>;
}
