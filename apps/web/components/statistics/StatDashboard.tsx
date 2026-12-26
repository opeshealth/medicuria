"use client";
// Statistician dashboard (M28-S21): today's figures, the reports due, the data needing attention and the latest submissions.
// Each section reads on its own; one that fails says so and offers "Try again" without blanking the others.
import {Archive,FileOutput,FilePlus2,Printer,RefreshCw,SearchCheck,TriangleAlert} from "lucide-react";
import {useMemo,useState} from "react";
import {Button,StatTile,TileList} from "../dashboards/kit";
import {displayValue,flatRows,noteLabel,statusLabel} from "../../lib/statistics/table.mjs";
import {listReports,reportCalendar} from "../../lib/statistics/reports";
import type {FlatRow,StatArea} from "../../lib/statistics/types";
import {areaSubjects} from "./download";
import {earliestCutoff} from "./documents";
import type {StatDoc} from "./documents";
import {DepartmentActivity} from "./DepartmentTable";
import {StatPrint} from "./StatPrint";
import {monthOf} from "./periods";
import {useAreaData} from "./useAreaData";
import type {AreaState} from "./useAreaData";
import {ALL_AREAS,Alert,Announce,Busy,DueZoneNote,Fail,Nothing,PageHead,Section,StatProvider,StatusBadge,an,areaName,failKey,fmtDay,fmtTime,isOff,periodWords,screenHref,styles,typeName,useLoad,useStat} from "./ui";
import type {Key} from "./i18n";

const HEADLINES:{key:string;area:StatArea;label:Key}[]=[
 {key:"outpatient.visits_queued",area:"outpatient",label:"head.visitsQueued"},
 {key:"outpatient.consultations_completed",area:"outpatient",label:"head.consultations"},
 {key:"triage.emergency_registrations",area:"triage",label:"head.emergency"},
 {key:"inpatient.admissions",area:"inpatient",label:"head.admissions"},
 {key:"inpatient.current_inpatients",area:"inpatient",label:"head.inpatients"},
 {key:"inpatient.bed_occupancy_rate",area:"inpatient",label:"head.occupancy"},
 {key:"laboratory.tests_ordered",area:"laboratory",label:"head.tests"},
 {key:"imaging.examinations_requested",area:"imaging",label:"head.examinations"},
 {key:"finance.payments_confirmed",area:"finance",label:"head.payments"}
];
const HEAD_AREAS=[...new Set(HEADLINES.map(h=>h.area))];
const OPEN=new Set(["NOT_STARTED","DRAFT","READY","RETURNED"]);
/** How many single reports the dashboard lists under the summary of each report type. */
const DUE_SHOWN=5;

/** The failed areas of a section, each with its reason and its own "Try again". */
function AreaFailures({states,areas,onRetry}:{states:AreaState[];areas:readonly StatArea[];onRetry:(a:StatArea)=>void}){
 const {t}=useStat();
 const failed=states.filter(s=>s.phase==="failed"&&areas.includes(s.area));
 return <>{failed.map(s=>s.phase==="failed"&&<Fail key={s.area} failure={s.failure} what={areaName(t,s.area)} onRetry={()=>onRetry(s.area)}/>)}</>;
}

/** Today's figures of all areas. An area that failed is named and can be asked again by itself. */
function Body(){
 const {t,lang,today,zone,facility}=useStat();
 const [print,setPrint]=useState<StatDoc|null>(null);
 const [printNote,setPrintNote]=useState(false);
 const data=useAreaData(ALL_AREAS,today?{from:today,to:today}:null,zone);
 const rows=useMemo<FlatRow[]>(()=>flatRows(data.responses,facility,lang),[data.responses,facility,lang]);
 const state=(area:StatArea)=>data.states.find(s=>s.area===area);
 const span=useMemo(()=>today?{from:monthOf(today,-1).from,to:monthOf(today,0).to}:null,[today]);
 const calendar=useLoad(s=>span?reportCalendar(span,{signal:s}):new Promise<never>(()=>{}),[span?.from,span?.to]);
 const submitted=useLoad(s=>listReports({status:"SUBMITTED",size:5},{signal:s}),[]);
 const acknowledged=useLoad(s=>listReports({status:"ACKNOWLEDGED",size:5},{signal:s}),[]);

 const census=()=>{
  const inpatient=rows.filter(r=>r.area==="inpatient");
  if(state("inpatient")?.phase!=="ready"||inpatient.length===0){setPrintNote(true);return;}
  setPrintNote(false);
  setPrint({title:t("dash.censusTitle"),name:"daily-census",periodStart:today,periodEnd:today,cutoff:earliestCutoff(inpatient),status:t("doc.unsigned"),revision:t("doc.noRevision"),
   rows:inpatient,subjects:areaSubjects(inpatient)});
 };
 const head=<PageHead title="title.dashboard" intro="intro.dashboard">
  <Button variant="primary" icon={FilePlus2} href={screenHref("M28-S24","?do=new")}>{t("dash.prepareMonthly")}</Button>
  <Button icon={Printer} disabled={!today} onClick={census}>{t("dash.printCensus")}</Button>
  <Button icon={SearchCheck} href={screenHref("M28-S23")}>{t("dash.reviewMissing")}</Button>
 </PageHead>;
 // The one live region: said while the figures are read, then how many are on screen or how many areas could not be read.
 const live=<Announce>{data.loading?t("state.loading"):rows.length===0?t("state.noFigures"):data.failed.length>0?t("state.someUnread",{n:data.failed.length}):t("state.figuresReady",{n:rows.length})}</Announce>;
 if(!today)return <>{head}{live}<Busy/></>;

 const due=(calendar.data?.items??[]).filter(e=>e.periodEnd<=today&&(e.overdue===true||OPEN.has(e.status??"NOT_STARTED")))
  .sort((a,b)=>Number(b.overdue===true)-Number(a.overdue===true)||String(a.dueAt??"").localeCompare(String(b.dueAt??"")));
 // One line per report type: how many are waiting, how many of them are late and the oldest period. The types with late reports come first.
 const dueTypes=[...new Set(due.map(e=>e.reportType))].map(type=>{
  const own=due.filter(e=>e.reportType===type);
  return {type,open:own.filter(e=>(e.status??"NOT_STARTED")==="NOT_STARTED").length,started:own.filter(e=>(e.status??"NOT_STARTED")!=="NOT_STARTED").length,
   overdue:own.filter(e=>e.overdue===true).length,oldest:own.reduce((m,e)=>e.periodEnd<m.periodEnd?e:m)};
 }).sort((a,b)=>b.overdue-a.overdue||typeName(t,lang,a.type).localeCompare(typeName(t,lang,b.type),lang));
 const sent=[...(submitted.data?.items??[]),...(acknowledged.data?.items??[])]
  .sort((a,b)=>String(b.submittedAt??"").localeCompare(String(a.submittedAt??""))).slice(0,5);
 const quality=data.states.map(s=>({s,count:s.phase==="ready"?s.data.quality.reduce((n,q)=>n+(q.count>0?q.count:0),0):null}));
 const waiting=quality.reduce((n,q)=>q.count===null?n:n+q.count,0);
 const unread=quality.filter(q=>q.s.phase==="failed"&&!isOff(q.s.failure)).length;

 return <>
  {head}
  {live}
  {printNote&&<Alert>{t("dash.censusNotReady")}</Alert>}
  <Section id="dash-today" title={t("dash.today")} aside={<span className={styles.helper}>{fmtDay(today)}</span>}>
   <TileList label={t("dash.today")}>
    {HEADLINES.map(h=>{
     const s=state(h.area);
     const row=rows.find(r=>r.indicatorKey===h.key&&r.breakdown==="");
     const label=row?.indicator||t(h.label);
     if(!s||s.phase==="loading")return <StatTile key={h.key} label={label} state={{kind:"loading",message:t("state.loading"),lang}}/>;
     if(s.phase==="failed")return <StatTile key={h.key} label={label} state={{kind:isOff(s.failure)?"unavailable":"error",message:t(failKey(s.failure)),lang}}/>;
     // An indicator the service did not send is a missing figure, in words.
     if(!row)return <StatTile key={h.key} label={label} value={statusLabel(rows.some(r=>r.indicatorKey===h.key&&r.status==="NOT_CAPTURED")?"NOT_CAPTURED":"MISSING",lang)}/>;
     const share=row.numerator!==""&&row.denominator!==""?t("dash.share",{n:row.numerator,d:row.denominator}):undefined;
     return <StatTile key={h.key} label={label} value={displayValue(row,lang)} hint={share??(row.note?noteLabel(row.note,lang):undefined)}/>;
    })}
   </TileList>
   <AreaFailures states={data.states} areas={HEAD_AREAS} onRetry={data.retry}/>
   {data.paperFailure&&<Fail failure={data.paperFailure} what={t("att.paperUnread")} onRetry={data.refreshPaper}/>}
  </Section>

  <Section id="dash-dep" title={t("dash.departments")} aside={<span className={styles.helper}>{fmtDay(today)}</span>}>
   <DepartmentActivity rows={rows} states={data.states} onRetry={data.retry}/>
  </Section>

  <Section id="dash-due" title={t("dash.due")}>
   {calendar.phase==="failed"?<Fail failure={calendar.failure!} onRetry={calendar.reload}/>:!calendar.data?<Busy/>:
    due.length===0?<Nothing message="dash.nothingDue"/>:<>
     <DueZoneNote zone={calendar.data.zone}/>
     <ul className={styles.rowList}>{dueTypes.map(g=><li key={g.type}>
      <div><strong>{typeName(t,lang,g.type)}</strong>
       <span className={styles.helper}>{t("dash.dueSummary",{open:g.open,started:g.started,overdue:g.overdue,day:periodWords(g.oldest.periodStart,g.oldest.periodEnd)})}</span></div>
      {g.overdue>0&&<span className={styles.overdue}><TriangleAlert aria-hidden="true"/>{t("due.overdue")}</span>}
     </li>)}</ul>
     <h3 id="dash-due-urgent">{t("dash.mostUrgent")}</h3>
     <ul className={styles.rowList} aria-labelledby="dash-due-urgent">{due.slice(0,DUE_SHOWN).map(e=><li key={e.reportType+e.periodStart+e.periodEnd}>
      <div><strong>{typeName(t,lang,e.reportType)}</strong><span className={styles.helper}>{periodWords(e.periodStart,e.periodEnd)} · {t("due.by",{time:fmtTime(lang,e.dueAt)})}</span></div>
      <span className={styles.marks}>
       <StatusBadge status={e.status??"NOT_STARTED"}/>
       {e.overdue===true&&<span className={styles.overdue}><TriangleAlert aria-hidden="true"/>{t("due.overdue")}</span>}
      </span>
     </li>)}</ul>
     <p className={styles.helper}>{due.length>DUE_SHOWN&&t("dash.moreDue",{n:due.length-DUE_SHOWN})+" "}<a className={styles.rowLink} href={screenHref("M28-S24")}>{t("dash.openReports")}</a></p>
    </>}
  </Section>

  <Section id="dash-attention" title={t("dash.attention")} aside={<Button variant="quiet" icon={SearchCheck} href={screenHref("M28-S23")}>{t("dash.openAttention")}</Button>}>
   {/* Every area ends in a state of its own: a count, nothing waiting, not switched on, or could not be read with "Try again". The line above them waits for all. */}
   {!data.loading&&(unread>0?<p>{t("dash.attentionPartial",{n:waiting,areas:unread})}</p>:waiting===0?<p className={styles.quiet}>{t("dash.attentionNone")}</p>:<p><strong>{t("dash.attentionTotal",{n:waiting})}</strong></p>)}
   <ul className={styles.rowList}>{quality.map(({s,count})=><li key={s.area}>
    <div><strong>{areaName(t,s.area)}</strong></div>
    {s.phase==="loading"?<span className={styles.quiet}>{t("state.loadingShort")}</span>:
     s.phase==="failed"?<span className={styles.marks}>
      <span className={styles.helper}>{t(failKey(s.failure))}</span>
      {!isOff(s.failure)&&failKey(s.failure)!=="err.forbidden"&&<Button variant="quiet" icon={RefreshCw} aria-label={t("common.retryNamed",{name:areaName(t,s.area)})} onClick={()=>data.retry(s.area)}>{t("common.retry")}</Button>}
     </span>:
     count===0?<span className={styles.quiet}>{t("dash.nothingWaiting")}</span>:<span className={an.mono}>{t("dash.records",{n:count??""})}</span>}
   </li>)}</ul>
  </Section>

  <Section id="dash-sent" title={t("dash.submitted")}>
   {submitted.phase==="failed"?<Fail failure={submitted.failure!} onRetry={submitted.reload}/>:acknowledged.phase==="failed"?<Fail failure={acknowledged.failure!} onRetry={acknowledged.reload}/>:
    !submitted.data||!acknowledged.data?<Busy/>:sent.length===0?<Nothing message="dash.noneSubmitted"/>:
    <ul className={styles.rowList}>{sent.map(r=><li key={r.id}>
     <div><a className={styles.rowLink} href={screenHref("M28-S24","?report="+encodeURIComponent(r.id))}><strong>{typeName(t,lang,r.reportType)}</strong></a>
      <span className={styles.helper}>{periodWords(r.periodStart,r.periodEnd)} · {t("dash.sentOn",{time:fmtTime(lang,r.submittedAt)})}</span></div>
     <StatusBadge status={r.status}/>
    </li>)}</ul>}
  </Section>

  <Section id="dash-quick" title={t("dash.quick")}>
   <ul className={styles.quickList}>
    <li><Button icon={FileOutput} href={screenHref("M28-S22")}>{t("dash.exportDepartment")}</Button></li>
    <li><Button icon={Archive} href={screenHref("M28-S25")}>{t("dash.openArchive")}</Button></li>
   </ul>
  </Section>
  {print&&<StatPrint doc={print} onClose={()=>setPrint(null)}/>}
 </>;
}
export function StatDashboard(){return <StatProvider screen="M28-S21"><Body/></StatProvider>;}
