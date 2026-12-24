"use client";
// Patient records behind a figure: the patients counted in one figure of a clinical area, for checking it against the registers.
// The reason for access is asked first; nothing is read before it is given, and the clinical service records every read with it.
// The address names the figure, never a person. The reason and the rows are held in memory only: nothing here keeps them, saves them or hands them over as a file or on paper.
import {ChevronLeft,ChevronRight,Eye,LayoutList,ShieldCheck} from "lucide-react";
import {useCallback,useEffect,useMemo,useRef,useState} from "react";
import type {FormEvent} from "react";
import {Button,StateMessage} from "../dashboards/kit";
import {humanize} from "../analytics/ui";
import {PAGE_SIZE,REASON_MAX,REASON_MIN,cleanReason,loadRecords,pageRequest} from "../../lib/statistics/records.mjs";
import type {PatientRecord,RecordsFailureKind,RecordsPage,RecordsRequest} from "../../lib/statistics/records.mjs";
import {has} from "./i18n";
import type {Key} from "./i18n";
import {STANDARD_REASONS,trRec} from "./i18n-records";
import type {RecKey} from "./i18n-records";
import {StatProvider,an,areaName,breakdownWords,fmtTime,indicatorWords,periodWords,screenHref,styles,useStat} from "./ui";

type Words=(key:RecKey,vars?:Record<string,string|number>)=>string;
type Load={phase:"loading"}|{phase:"ready";page:RecordsPage}|{phase:"failed";kind:RecordsFailureKind};
function useWords():Words{
 const {lang}=useStat();
 return useCallback<Words>((key,vars)=>trRec(lang,key,vars),[lang]);
}

/** The statement that the access is recorded: shown before the reason is given and above the list. */
function Recorded(){
 const t=useWords();
 return <p className={styles.recNotice} role="note"><ShieldCheck aria-hidden="true"/><span>{t("rec.recorded")}</span></p>;
}

/** Which figure the records belong to, in words. */
function Figure({request}:{request:RecordsRequest}){
 const t=useWords();
 const {t:statWords}=useStat();
 return <section className={an.panel} aria-labelledby="rec-figure">
  <h2 id="rec-figure">{t("rec.figureTitle")}</h2>
  <dl className={styles.facts}>
   <div><dt>{t("rec.area")}</dt><dd>{areaName(statWords,request.area)}</dd></div>
   <div><dt>{t("rec.indicator")}</dt><dd>{indicatorWords([],request.indicator)}</dd></div>
   <div><dt>{t("rec.breakdown")}</dt><dd>{breakdownWords(statWords,request.breakdown)}</dd></div>
   <div><dt>{t("rec.period")}</dt><dd>{periodWords(request.from,request.to)}</dd></div>
  </dl>
 </section>;
}

/** The reason for access: a standard reason with optional details, or the person's own words. What was typed is kept when it is refused. */
type Entry={choice:string;detail:string};
/** Asks for the reason before patient records behind a figure are shown. */
function ReasonForm({entry,onEntry,refused,onGiven}:{entry:Entry;onEntry:(next:Entry)=>void;refused:boolean;onGiven:(reason:string)=>void}){
 const t=useWords();
 const {t:statWords}=useStat();
 const {choice,detail}=entry;
 const [error,setError]=useState<RecKey|null>(refused?"rec.errRefusedReason":null);
 const other=choice==="other";
 const submit=(e:FormEvent)=>{
  e.preventDefault();
  if(!choice){setError("rec.errChoose");return;}
  const typed=detail.trim();
  const standard=other?"":t(("rec.reason."+choice) as RecKey);
  const reason=cleanReason(other?typed:typed?standard+statWords("common.colon")+typed:standard);
  if(!reason){setError("rec.errLength");return;}
  onGiven(reason);
 };
 const onChoice=error==="rec.errChoose",onDetail=error!==null&&!onChoice;
 return <section className={an.panel} aria-labelledby="rec-reason-title">
  <h2 id="rec-reason-title">{t("rec.reasonTitle")}</h2>
  <Recorded/>
  <form className={styles.recForm} onSubmit={submit} noValidate>
   <div className={an.field}>
    <label htmlFor="rec-reason">{t("rec.reasonLabel")}</label>
    <select id="rec-reason" className={an.input} required value={choice} aria-invalid={onChoice||undefined} aria-describedby={onChoice?"rec-reason-error":undefined}
     onChange={e=>{onEntry({choice:e.target.value,detail});setError(null);}}>
     <option value="">{t("rec.choose")}</option>
     {STANDARD_REASONS.map(id=><option key={id} value={id}>{t(("rec.reason."+id) as RecKey)}</option>)}
     <option value="other">{t("rec.reason.other")}</option>
    </select>
    {onChoice&&<p id="rec-reason-error" className="field-error" role="alert">{t("rec.errChoose")}</p>}
   </div>
   <div className={an.field}>
    <label htmlFor="rec-detail">{t(other?"rec.detailRequired":"rec.detailLabel")}</label>
    <textarea id="rec-detail" className={an.input} rows={3} maxLength={REASON_MAX} required={other} value={detail} aria-invalid={onDetail||undefined}
     aria-describedby={onDetail?"rec-detail-hint rec-detail-error":"rec-detail-hint"} onChange={e=>{onEntry({choice,detail:e.target.value});setError(null);}}/>
    <span id="rec-detail-hint" className={styles.helper}>{t("rec.detailHint",{min:REASON_MIN,max:REASON_MAX})}</span>
    {onDetail&&error&&<p id="rec-detail-error" className="field-error" role="alert">{t(error,{min:REASON_MIN,max:REASON_MAX})}</p>}
   </div>
   <div className={styles.rowActions}><Button variant="primary" type="submit" icon={Eye}>{t("rec.show")}</Button></div>
  </form>
 </section>;
}

/** The pages of the list for one figure and one reason. Nothing is read until a reason is given; every page read is a recorded access. */
function useRecords(request:RecordsRequest|null,reason:string|null,zone:string|null){
 // The cursor of each page opened so far; the last one is the page on screen. The first page has none.
 const [trail,setTrail]=useState<(string|null)[]>([null]);
 const [load,setLoad]=useState<Load>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const cursor=trail[trail.length-1];
 useEffect(()=>{
  if(!reason)return;
  if(!request)return;
  const ctl=new AbortController();
  setLoad({phase:"loading"});
  loadRecords(request,{reason,zone,cursor,signal:ctl.signal}).then(r=>{
   if(ctl.signal.aborted)return;
   setLoad(r.ok?{phase:"ready",page:r}:{phase:"failed",kind:r.kind});
  });
  return()=>ctl.abort();
 },[request,reason,zone,cursor,tick]);
 // Each of these puts the list back to "loading" at once, so a page or a refusal that no longer applies is never on screen.
 const retry=useCallback(()=>{setLoad({phase:"loading"});setTick(x=>x+1);},[]);
 const next=useCallback((to:string)=>{setLoad({phase:"loading"});setTrail(list=>[...list,to]);},[]);
 const previous=useCallback(()=>{setLoad({phase:"loading"});setTrail(list=>list.length>1?list.slice(0,-1):list);},[]);
 const restart=useCallback(()=>{setLoad({phase:"loading"});setTrail([null]);},[]);
 return {load,first:(trail.length-1)*PAGE_SIZE+1,hasPrevious:trail.length>1,retry,next,previous,restart};
}

/** The patient records behind a figure. */
function Rows({rows,caption}:{rows:PatientRecord[];caption:string}){
 const t=useWords();
 const {t:statWords,lang}=useStat();
 const said=(text:string)=>text||t("rec.notGiven");
 const sex=(value:string)=>has("value."+value)?statWords(("value."+value) as Key):value?humanize(value):t("rec.notGiven");
 return <div className={`${styles.figureWrap} ${styles.recList}`}>
  <table className={styles.figures}>
   <caption>{caption}</caption>
   <thead><tr>
    <th scope="col">{t("rec.colName")}</th><th scope="col">{t("rec.colHealthId")}</th><th scope="col">{t("rec.colSex")}</th><th scope="col">{t("rec.colAge")}</th>
    <th scope="col">{t("rec.colWhen")}</th><th scope="col">{t("rec.colPlace")}</th><th scope="col">{t("rec.colType")}</th><th scope="col">{t("rec.colStatus")}</th>
   </tr></thead>
   <tbody>{rows.map((r,i)=><tr key={i}>
    <th scope="row" data-label={t("rec.colName")}>{said(r.name)}</th>
    <td data-label={t("rec.colHealthId")}>{said(r.healthId)}</td>
    <td data-label={t("rec.colSex")}>{sex(r.sex)}</td>
    <td data-label={t("rec.colAge")}>{r.age===null?t("rec.notGiven"):String(r.age)}</td>
    <td data-label={t("rec.colWhen")}>{r.when?fmtTime(lang,r.when):t("rec.notGiven")}</td>
    <td data-label={t("rec.colPlace")}>{said(r.place)}</td>
    <td data-label={t("rec.colType")}>{r.type?humanize(r.type):t("rec.notGiven")}</td>
    <td data-label={t("rec.colStatus")}>{r.status?humanize(r.status):t("rec.notGiven")}</td>
   </tr>)}</tbody>
  </table>
 </div>;
}

/** Patient records behind one figure, read only after a reason was given. */
function Body({query}:{query:Record<string,string|string[]|undefined>}){
 const t=useWords();
 const {lang,zone,t:statWords}=useStat();
 const parsed=useMemo(()=>pageRequest(query),[query]);
 const request=parsed.ok?parsed.request:null;
 const [reason,setReason]=useState<string|null>(null);
 const [reasonRefused,setReasonRefused]=useState(false);
 // What was chosen and typed stays here, so it is still in the form when a reason comes back refused.
 const [entry,setEntry]=useState<Entry>({choice:"",detail:""});
 const records=useRecords(request,reason,zone);
 const heading=useRef<HTMLHeadingElement>(null);
 const {load,restart}=records;
 // The list replaces the form: the keyboard and the screen reader are taken to its title.
 useEffect(()=>{if(reason)heading.current?.focus();},[reason]);
 // A reason the service does not accept brings the form back, with what to do; no list is shown.
 const reasonKind=load.phase==="failed"&&load.kind==="reason";
 useEffect(()=>{if(reason&&reasonKind){setReason(null);setReasonRefused(true);restart();}},[reason,reasonKind,restart]);
 const head=<header className={styles.head}><div className={an.headerText}><h1>{t("rec.title")}</h1><p className={an.intro}>{t("rec.intro")}</p></div></header>;
 if(!request)return <>{head}
  <StateMessage kind="unavailable" lang={lang} message={t(parsed.ok||parsed.why==="invalid"?"rec.invalid":"rec.unavailable")}
   action={<Button icon={LayoutList} href={screenHref("M28-S22")}>{t("rec.openAreas")}</Button>}/>
 </>;
 const figure=indicatorWords([],request.indicator)+" · "+breakdownWords(statWords,request.breakdown);
 const retry=records.retry;
 const page=load.phase==="ready"?load.page:null;
 const last=page?records.first-1+page.rows.length:null;
 return <>{head}
  <Figure request={request}/>
  {!reason?<ReasonForm key={String(reasonRefused)} entry={entry} onEntry={setEntry} refused={reasonRefused} onGiven={given=>{setReasonRefused(false);setReason(given);}}/>:
  <section className={an.panel} aria-labelledby="rec-list">
   <h2 id="rec-list" tabIndex={-1} ref={heading}>{t("rec.listTitle")}</h2>
   <Recorded/>
   <p className={styles.helper}>{t("rec.reasonGiven",{reason})}</p>
   <p className={styles.recPrintNote}>{t("rec.notPrinted")}</p>
   {load.phase==="loading"?<StateMessage kind="loading" lang={lang} message={t("rec.loading")}/>:
    load.phase==="failed"?(
     load.kind==="refused"?<StateMessage kind="denied" lang={lang} message={t("rec.refused")}/>:
     load.kind==="unavailable"?<StateMessage kind="unavailable" lang={lang} message={t("rec.unavailable")}/>:
     load.kind==="signin"?<StateMessage kind="login" lang={lang} message={t("rec.signIn")}/>:
     <StateMessage kind="error" lang={lang} message={t("rec.failed")} onRetry={retry} retryLabel={t("rec.retry")}/>):
    page&&last!==null&&(page.rows.length===0&&!records.hasPrevious?<StateMessage kind="empty" lang={lang} message={t("rec.empty")}/>:<>
     <p className={styles.quiet} role="status">{page.total===1?t("rec.totalOne"):t("rec.total",{total:page.total})}</p>
     {page.rows.length>0&&<Rows rows={page.rows} caption={t("rec.caption",{figure,period:periodWords(request.from,request.to)})}/>}
     <nav className={styles.recPager} aria-label={t("rec.listTitle")}>
      <Button icon={ChevronLeft} disabled={!records.hasPrevious} onClick={records.previous}>{t("rec.previous")}</Button>
      <p role="status">{page.rows.length>0?t("rec.range",{from:records.first,to:last,total:page.total}):t("rec.empty")}</p>
      <Button icon={ChevronRight} disabled={!page.nextCursor} onClick={()=>{if(page.nextCursor)records.next(page.nextCursor);}}>{t("rec.next")}</Button>
     </nav>
    </>)}
  </section>}
 </>;
}
export function StatRecords({query}:{query:Record<string,string|string[]|undefined>}){return <StatProvider screen="M28-S26"><Body query={query}/></StatProvider>;}
