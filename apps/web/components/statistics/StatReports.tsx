"use client";
// Prepare and submit reports (M28-S24): what is due, the reports at each step of the workflow, and one report in full.
// The open report is kept in the address (?report=<id>) so it can be linked from the dashboard and the archive.
import {ChevronDown,FilePlus2,TriangleAlert} from "lucide-react";
import {useCallback,useEffect,useMemo,useState} from "react";
import type {MouseEvent} from "react";
import {Button,TabList,TabPanel} from "../dashboards/kit";
import {UUID_RE} from "../../lib/analytics/client";
import {listReportTypes,listReports,reportCalendar} from "../../lib/statistics/reports";
import type {ReportStatus,StatReport,StatReportType} from "../../lib/statistics/reports";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {PrepareReport} from "./PrepareReport";
import type {Preset} from "./PrepareReport";
import {ReportView} from "./ReportView";
import {DetailPanel} from "../ui/DetailPanel";
import {monthOf} from "./periods";
import {Busy,DueZoneNote,Fail,Nothing,PageHead,StatProvider,StatusBadge,an,fmtTime,periodWords,screenHref,styles,typeName,useLoad,useStat} from "./ui";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {NEW,pressDone} from "../drawn-support/one-press";
import {ListPrint} from "./StatPrint";
import type {ListPaper} from "./StatPrint";
import type {Key} from "./i18n";

type Tab="due"|"DRAFT"|"READY"|"APPROVED"|"SUBMITTED"|"RETURNED";
const STEPS:{key:Exclude<Tab,"due">;label:Key;empty:Key}[]=[
 {key:"DRAFT",label:"rep.tabDrafts",empty:"rep.noDrafts"},{key:"READY",label:"rep.tabReady",empty:"rep.noReady"},{key:"APPROVED",label:"rep.tabApproved",empty:"rep.noApproved"},
 {key:"SUBMITTED",label:"rep.tabSubmitted",empty:"rep.noSubmitted"},{key:"RETURNED",label:"rep.tabReturned",empty:"rep.noReturned"}];
/** How many due reports are listed at first, and how many each "Show more" adds. */
const DUE_PAGE=15;

/** The id of the open report, read from and written to the address without leaving the page. */
export function useReportParam():[string|null|undefined,(id:string|null)=>void]{
 // Not known until the address has been read in the browser.
 const [id,setId]=useState<string|null|undefined>(undefined);
 useEffect(()=>{
  const read=()=>{const v=new URLSearchParams(fullAddress().search).get("report");setId(v&&UUID_RE.test(v)?v:null);};
  read();
  window.addEventListener("popstate",read);
  return()=>window.removeEventListener("popstate",read);
 },[]);
 const open=useCallback((next:string|null)=>{
  const url=new URL(fullAddress().href);
  if(next)url.searchParams.set("report",next);else url.searchParams.delete("report");
  window.history.pushState(null,"",url);
  setId(next);
  window.scrollTo(0,0);
 },[]);
 return [id,open];
}

/** A list of reports, with its loading, failed and empty states. */
function ReportRows({list,types,onOpen,empty}:{list:ReturnType<typeof useLoad<{items:StatReport[];total:number}>>;types:StatReportType[]|null|undefined;onOpen:(id:string)=>void;empty:Key}){
 const {t,lang}=useStat();
 if(list.phase==="failed")return <Fail failure={list.failure!} onRetry={list.reload}/>;
 if(!list.data)return <Busy/>;
 if(list.data.items.length===0)return <Nothing message={empty}/>;
 const go=(e:MouseEvent,id:string)=>{e.preventDefault();onOpen(id);};
 return <>
  <ul className={styles.rowList}>{list.data.items.map(r=><li key={r.id}>
   <div><a href={screenHref("M28-S24","?report="+encodeURIComponent(r.id))} onClick={e=>go(e,r.id)}><strong>{typeName(t,lang,r.reportType,types)}</strong></a>
    <span className={styles.helper}>{periodWords(r.periodStart,r.periodEnd)} · {t("doc.revisionNo",{n:r.revisionNo??1})} · {t("rep.cutoffAt",{time:fmtTime(lang,r.cutoffAt)})}</span></div>
   <StatusBadge status={r.status}/>
  </li>)}</ul>
  {list.data.total>list.data.items.length&&<p className={styles.helper}>{t("rep.moreInArchive",{n:list.data.total-list.data.items.length})}</p>}
 </>;
}

/** Reports that are due, in work and submitted, and the start of a new one. */
function Lists({onOpen}:{onOpen:(id:string)=>void}){
 const {t,lang,today}=useStat();
 const [tab,setTab]=useState<Tab>("due");
 const [preset,setPreset]=useState<Preset|null>(null);
 // Preparing a report opens in front of the lists, not at the end of the due list.
 const [prepOpen,setPrepOpen]=useState(false);
 const prepares=useMayRead("statPrepare");
 // A button elsewhere that says "New report" (?do=new) opens the form at once. Read once, then left out of the address, so a refresh does not open it again.
 useEffect(()=>{
  if(!prepares||new URLSearchParams(fullAddress().search).get("do")!==NEW)return;
  window.history.replaceState(null,"",pressDone(fullAddress().href));
  setPreset(null);setPrepOpen(true);
 },[prepares]);
 const types=useLoad(s=>listReportTypes({signal:s}),[],false);
 const span=useMemo(()=>today?{from:monthOf(today,-1).from,to:today}:null,[today]);
 const calendar=useLoad(s=>span?reportCalendar(span,{signal:s}):new Promise<never>(()=>{}),[span?.from,span?.to]);
 const by=(status:ReportStatus)=>(s:AbortSignal)=>listReports({status,size:50},{signal:s});
 const lists={DRAFT:useLoad(by("DRAFT"),[]),READY:useLoad(by("READY"),[]),APPROVED:useLoad(by("APPROVED"),[]),SUBMITTED:useLoad(by("SUBMITTED"),[]),RETURNED:useLoad(by("RETURNED"),[])};
 const due=(calendar.data?.items??[]).filter(e=>!e.reportId&&(e.status??"NOT_STARTED")==="NOT_STARTED")
  .sort((a,b)=>Number(b.overdue===true)-Number(a.overdue===true)||String(a.dueAt??"").localeCompare(String(b.dueAt??"")));
 // The list can be narrowed to one report type; the most urgent come first and the rest follow fifteen at a time.
 const [dueType,setDueType]=useState("");
 const [dueShown,setDueShown]=useState(DUE_PAGE);
 const dueTypes=[...new Set(due.map(e=>e.reportType))];
 const chosenType=dueTypes.includes(dueType)?dueType:"";
 const dueListed=chosenType?due.filter(e=>e.reportType===chosenType):due;
 const tabs=[{key:"due" as const,label:t("rep.tabDue"),count:calendar.data?due.length:undefined,urgent:due.some(e=>e.overdue===true)},
  ...STEPS.map(s=>({key:s.key,label:t(s.label),count:lists[s.key].data?.total}))];
 const prepare=(e:Preset)=>{
  setPreset({...e});setPrepOpen(true);
  requestAnimationFrame(()=>{document.getElementById("prep-type")?.focus();});
 };
 // The open tab on paper: every due report of the chosen type, or the reports at that step.
 const paperOf=():ListPaper|null=>{
  if(tab==="due")return calendar.phase==="failed"||dueListed.length===0?null:{title:t("title.reports")+" · "+t("rep.tabDue"),filters:[chosenType?typeName(t,lang,chosenType,types.data):t("arch.allTypes")],
   sections:[{type:"table",columns:[t("prep.type"),t("doc.period"),lang==="fr"?"Échéance":"Due",t("doc.status")],rows:dueListed.map(e=>[typeName(t,lang,e.reportType,types.data),periodWords(e.periodStart,e.periodEnd),
    fmtTime(lang,e.dueAt),e.overdue===true?{text:t("due.overdue"),tone:"attention" as const}:t("status.NOT_STARTED")])}]};
  const list=lists[tab],step=STEPS.find(s=>s.key===tab)!;
  if(list.phase==="failed"||!list.data||list.data.items.length===0)return null;
  return {title:t("title.reports")+" · "+t(step.label),warnings:list.data.total>list.data.items.length?[t("rep.moreInArchive",{n:list.data.total-list.data.items.length})]:[],
   sections:[{type:"table",columns:[t("prep.type"),t("doc.period"),t("doc.revision"),t("doc.cutoff"),t("doc.status")],rows:list.data.items.map(r=>[typeName(t,lang,r.reportType,types.data),periodWords(r.periodStart,r.periodEnd),
    t("doc.revisionNo",{n:r.revisionNo??1}),r.cutoffAt?fmtTime(lang,r.cutoffAt):null,t(("status."+r.status) as Key)])}]};
 };
 return <>
  <PageHead title="title.reports" intro="intro.reports">
   {prepares&&<Button variant="primary" icon={FilePlus2} onClick={()=>{setPreset(null);setPrepOpen(true);}}>{t("prep.title")}</Button>}
   <ListPrint paper={paperOf()}/>
  </PageHead>
  <TabList tabs={tabs} active={tab} onChange={setTab} label={t("title.reports")} idPrefix="rep" className={styles.statTabs}/>
  <TabPanel idPrefix="rep" tabKey="due" active={tab==="due"} className={styles.tabBody}>
   {calendar.phase==="failed"?<Fail failure={calendar.failure!} onRetry={calendar.reload}/>:!calendar.data?<Busy/>:due.length===0?<Nothing message="rep.nothingDue"/>:
   <>
    <DueZoneNote zone={calendar.data.zone}/>
    <div className={an.filters}>
     <div className={an.field}>
      <label htmlFor="rep-due-type">{t("prep.type")}</label>
      <select id="rep-due-type" className={an.input} value={chosenType} onChange={e=>{setDueType(e.target.value);setDueShown(DUE_PAGE);}}>
       <option value="">{t("arch.allTypes")}</option>
       {dueTypes.map(k=><option key={k} value={k}>{typeName(t,lang,k,types.data)}</option>)}
      </select>
     </div>
    </div>
    <ul className={styles.rowList}>{dueListed.slice(0,dueShown).map(e=><li key={e.reportType+e.periodStart+e.periodEnd}>
     <div><strong>{typeName(t,lang,e.reportType,types.data)}</strong>
      <span className={styles.helper}>{periodWords(e.periodStart,e.periodEnd)} · {t("due.by",{time:fmtTime(lang,e.dueAt)})}</span></div>
     <span className={styles.marks}>
      {e.overdue===true&&<span className={styles.overdue}><TriangleAlert aria-hidden="true"/>{t("due.overdue")}</span>}
      {prepares&&<Button icon={FilePlus2} aria-label={t("rep.prepareNamed",{report:typeName(t,lang,e.reportType,types.data),period:periodWords(e.periodStart,e.periodEnd)})}
       onClick={()=>prepare({reportType:e.reportType,from:e.periodStart,to:e.periodEnd})}>{t("rep.prepare")}</Button>}
     </span>
    </li>)}</ul>
    <div className={an.pager}>
     <span role="status">{t("rep.dueShown",{shown:Math.min(dueShown,dueListed.length),total:dueListed.length})}</span>
     {dueListed.length>dueShown&&<Button icon={ChevronDown} onClick={()=>setDueShown(dueShown+DUE_PAGE)}>{t("rep.showMore",{n:Math.min(DUE_PAGE,dueListed.length-dueShown)})}</Button>}
    </div>
   </>}
   <p className={styles.helper}>{t("rep.dueNote")}</p>
  </TabPanel>
  <DetailPanel open={prepOpen} onClose={()=>setPrepOpen(false)} title={t("prep.title")} closeLabel={lang==="fr"?"Fermer":"Close"} wide>
   <PrepareReport types={types.data} preset={preset} onCreated={onOpen} onOpen={onOpen}/>
  </DetailPanel>
  {STEPS.map(s=><TabPanel key={s.key} idPrefix="rep" tabKey={s.key} active={tab===s.key} className={styles.tabBody}>
   <ReportRows list={lists[s.key]} types={types.data} onOpen={onOpen} empty={s.empty}/>
  </TabPanel>)}
 </>;
}

function Body(){
 const [reportId,open]=useReportParam();
 if(reportId===undefined)return <Busy/>;
 return reportId?<ReportView key={reportId} id={reportId} onOpen={open} onBack={()=>open(null)}/>:<Lists onOpen={open}/>;
}
export function StatReports(){return <StatProvider screen="M28-S24"><Body/></StatProvider>;}
