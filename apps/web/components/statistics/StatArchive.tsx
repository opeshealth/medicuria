"use client";
// Report archive (M28-S25): every report and revision, by type, status and period. Opening one shows it on the report screen.
import {DateInput} from "../ui/DateInput";
import {ChevronLeft,ChevronRight} from "lucide-react";
import {useEffect,useMemo,useState} from "react";
import {Button,TabList,TabPanel} from "../dashboards/kit";
import {getReportHead,listReportTypes,listReports} from "../../lib/statistics/reports";
import type {ReportOutputs,ReportStatus,StatReport} from "../../lib/statistics/reports";
import {TYPE_KEYS} from "./PrepareReport";
import {rangeError} from "./periods";
import {Busy,Fail,Nothing,PageHead,Section,StatProvider,StatusBadge,an,fmtDay,fmtTime,periodWords,screenHref,styles,timesWords,typeName,useLoad,useStat} from "./ui";
import {ListPrint} from "./StatPrint";
import type {Key} from "./i18n";

type Tab="ALL"|ReportStatus;
const STATUSES:ReportStatus[]=["DRAFT","READY","APPROVED","SUBMITTED","ACKNOWLEDGED","RETURNED","SUPERSEDED"];
const LOADED=100,PAGE=10;
/** The print and export counts of a row: read, being read, or not available. Never a zero that was not counted. */
type Counts=ReportOutputs|"loading"|"failed";

/** Earlier reports by kind and period. */
function Body(){
 const {t,lang}=useStat();
 const [type,setType]=useState("");
 const [from,setFrom]=useState("");
 const [to,setTo]=useState("");
 const [tab,setTab]=useState<Tab>("ALL");
 const [page,setPage]=useState(0);
 const [counts,setCounts]=useState<Record<string,Counts>>({});
 const types=useLoad(s=>listReportTypes({signal:s}),[],false);
 const badPeriod=from!==""&&to!==""&&rangeError({from,to})==="order";
 const list=useLoad(s=>listReports({type:type||undefined,from:badPeriod?undefined:from||undefined,to:badPeriod?undefined:to||undefined,size:LOADED},{signal:s}),[type,from,to,badPeriod]);
 const all=useMemo(()=>list.data?.items??[],[list.data]);
 const shown=useMemo(()=>tab==="ALL"?all:all.filter(r=>r.status===tab),[all,tab]);
 const pages=Math.max(1,Math.ceil(shown.length/PAGE));
 const current=Math.min(page,pages-1);
 const visible=useMemo(()=>shown.slice(current*PAGE,current*PAGE+PAGE),[shown,current]);
 // The list does not carry the print and export counts; they are read for the rows on screen only, without the figures.
 useEffect(()=>{
  const wanted=visible.filter(r=>counts[r.id]===undefined);
  if(wanted.length===0)return;
  setCounts(c=>({...c,...Object.fromEntries(wanted.map(r=>[r.id,"loading" as const]))}));
  for(const r of wanted)void getReportHead(r.id).then(res=>setCounts(c=>({...c,[r.id]:res.ok&&res.data.outputs?res.data.outputs:"failed"})));
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[visible]);
 const count=(r:StatReport,field:"printed"|"exported")=>{
  const c=counts[r.id];
  if(c===undefined||c==="loading")return t("state.loadingShort");
  const n=c==="failed"?null:c[field];
  if(n==null)return t("rep.countUnknown");
  return n===0?t("arch.never"):timesWords(t,n);
 };
 const tabs=[{key:"ALL" as Tab,label:t("arch.all"),count:list.data?all.length:undefined},
  ...STATUSES.map(s=>({key:s as Tab,label:t(("status."+s) as Key),count:list.data?all.filter(r=>r.status===s).length:undefined}))];
 const keys=types.data&&types.data.length>0?types.data.map(x=>x.key):[...TYPE_KEYS];
 const link=(r:StatReport)=><a href={screenHref("M28-S24","?report="+encodeURIComponent(r.id))}>{typeName(t,lang,r.reportType,types.data)}</a>;
 return <>
  {/* Every report that matches the choice, not only the page on screen. */}
  <PageHead title="title.archive" intro="intro.archive"><ListPrint paper={!list.data||list.phase==="failed"||shown.length===0?null:{title:t("title.archive"),
   filters:[type?typeName(t,lang,type,types.data):t("arch.allTypes"),...(tab==="ALL"?[]:[t(("status."+tab) as Key)]),...(from&&!badPeriod?[t("arch.from")+" "+fmtDay(from)]:[]),...(to&&!badPeriod?[t("arch.to")+" "+fmtDay(to)]:[])],
   warnings:list.data.total>all.length?[t("arch.partial",{shown:all.length,total:list.data.total})]:[],
   sections:[{type:"table",columns:[t("arch.report"),t("doc.period"),t("doc.revision"),t("doc.status"),t("arch.submitted"),t("arch.acknowledged")],
    rows:shown.map(r=>[typeName(t,lang,r.reportType,types.data),periodWords(r.periodStart,r.periodEnd),t("doc.revisionNo",{n:r.revisionNo??1}),t(("status."+r.status) as Key),
     r.submittedAt?fmtTime(lang,r.submittedAt)+(r.submissionRoute?" · "+t(("route."+r.submissionRoute) as Key):""):t("arch.notYet"),r.acknowledgedAt?fmtTime(lang,r.acknowledgedAt):t("arch.notYet")])}]}}/></PageHead>
  <Section id="arch-filter" title={t("arch.filter")}>
   <div className={an.filters}>
    <div className={an.field}>
     <label htmlFor="arch-type">{t("prep.type")}</label>
     <select id="arch-type" className={an.input} value={type} onChange={e=>{setType(e.target.value);setPage(0);}}>
      <option value="">{t("arch.allTypes")}</option>
      {keys.map(k=><option key={k} value={k}>{typeName(t,lang,k,types.data)}</option>)}
     </select>
    </div>
    <div className={an.field}><label htmlFor="arch-from">{t("arch.from")}</label>
     <DateInput id="arch-from" type="date" className={an.input} value={from} max={to||undefined} onChange={e=>{setFrom(e.target.value);setPage(0);}}/></div>
    <div className={an.field}><label htmlFor="arch-to">{t("arch.to")}</label>
     <DateInput id="arch-to" type="date" className={an.input} value={to} min={from||undefined} aria-invalid={badPeriod||undefined} aria-describedby={badPeriod?"arch-period-error":undefined}
      onChange={e=>{setTo(e.target.value);setPage(0);}}/></div>
   </div>
   {badPeriod&&<p id="arch-period-error" className="field-error">{t("period.order")}</p>}
  </Section>
  <TabList tabs={tabs} active={tab} onChange={k=>{setTab(k);setPage(0);}} label={t("arch.status")} idPrefix="arch" className={styles.statTabs}/>
  <TabPanel idPrefix="arch" tabKey={tab} active className={styles.tabBody}>
   {list.phase==="failed"?<Fail failure={list.failure!} onRetry={list.reload}/>:!list.data?<Busy/>:shown.length===0?<Nothing message="arch.none"/>:<>
    {list.data.total>all.length&&<p className={styles.helper}>{t("arch.partial",{shown:all.length,total:list.data.total})}</p>}
    <div className={styles.figureWrap}><table className={styles.figures}>
     <caption>{t("arch.caption",{n:shown.length})}</caption>
     <thead><tr><th scope="col">{t("arch.report")}</th><th scope="col">{t("doc.period")}</th><th scope="col">{t("doc.revision")}</th><th scope="col">{t("doc.status")}</th>
      <th scope="col">{t("rep.printed")}</th><th scope="col">{t("rep.exported")}</th><th scope="col">{t("arch.submitted")}</th><th scope="col">{t("arch.acknowledged")}</th></tr></thead>
     <tbody>{visible.map(r=><tr key={r.id}>
      <th scope="row" data-label={t("arch.report")}>{link(r)}</th>
      <td data-label={t("doc.period")}>{periodWords(r.periodStart,r.periodEnd)}</td>
      <td data-label={t("doc.revision")}>{t("doc.revisionNo",{n:r.revisionNo??1})}</td>
      <td data-label={t("doc.status")} className={styles.statusCell}><StatusBadge status={r.status}/></td>
      <td data-label={t("rep.printed")}>{count(r,"printed")}</td>
      <td data-label={t("rep.exported")}>{count(r,"exported")}</td>
      <td data-label={t("arch.submitted")}>{r.submittedAt?fmtTime(lang,r.submittedAt)+(r.submissionRoute?" · "+t(("route."+r.submissionRoute) as Key):""):t("arch.notYet")}</td>
      <td data-label={t("arch.acknowledged")}>{r.acknowledgedAt?fmtTime(lang,r.acknowledgedAt):t("arch.notYet")}</td>
     </tr>)}</tbody>
    </table></div>
    {pages>1&&<div className={an.pager}>
     <span role="status">{t("arch.page",{page:current+1,pages})}</span>
     <span className={styles.rowActions}>
      <Button icon={ChevronLeft} disabled={current<=0} onClick={()=>setPage(current-1)}>{t("common.previous")}</Button>
      <Button icon={ChevronRight} disabled={current>=pages-1} onClick={()=>setPage(current+1)}>{t("common.next")}</Button>
     </span>
    </div>}
   </>}
  </TabPanel>
 </>;
}
export function StatArchive(){return <StatProvider screen="M28-S25"><Body/></StatProvider>;}
