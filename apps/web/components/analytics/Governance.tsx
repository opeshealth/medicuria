"use client";
/** Definitions of indicators and reports, shown inside the Reports page: written by one person, approved by another. Calls the analytics service
 * through lib/analytics/client, which refuses the author as approver. */
import {DateInput} from "../ui/DateInput";
import {Check,Save,Send,X} from "lucide-react";
import {useState} from "react";
import {ActionButton,ActionError,Badge,Empty,Field,FailureView,Loading,Notice,Pager,humanize,styles,toneFor,useAn,useLoad} from "./ui";
import {call} from "../../lib/analytics/client";
import type {Failure,Page} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";

type Metric={id:string;metricKey:string;versionNo:number;nameEn:string;nameFr:string;domain:string;unit:string;minCell:number;status:string;createdBy:string;version:number};
type Report={id:string;reportKey:string;versionNo:number;nameEn:string;nameFr:string;metricKeys:string[];maxPeriodDays:number;requiredPermission:string;status:string;version:number};
type Pending={kind:"metric"|"report";id:string;label:string;version:number;approve:boolean}|null;
const DOMAINS=["OPERATIONS","CLINICAL","FINANCIAL"];
const UNITS=["COUNT","RATIO","PERCENT","AMOUNT","MINUTES"];
const KEY=/^[a-z][a-z0-9_.]{1,63}$/;
const num=(v:string,min:number,max:number)=>/^[0-9]{1,5}$/.test(v)&&Number(v)>=min&&Number(v)<=max;
function parseDefinition(text:string):Record<string,unknown>|null{
 try{const v=JSON.parse(text);return v&&typeof v==="object"&&!Array.isArray(v)?v as Record<string,unknown>:null;}catch{return null;}
}

/** Maker-checker authoring of metric and report definitions. Nothing is pre-filled: the facility's agreed definitions are entered here, and a different person approves them. */
export default function Governance(){
 const {t,lang}=useAn();
 const [mPage,setMPage]=useState(0);const [rPage,setRPage]=useState(0);
 const [mKey,setMKey]=useState("");const [mEn,setMEn]=useState("");const [mFr,setMFr]=useState("");const [mDomain,setMDomain]=useState("");
 const [unit,setUnit]=useState("");const [minCell,setMinCell]=useState("");const [from,setFrom]=useState("");const [definition,setDefinition]=useState("");
 const [rKey,setRKey]=useState("");const [rEn,setREn]=useState("");const [rFr,setRFr]=useState("");const [keys,setKeys]=useState("");const [maxDays,setMaxDays]=useState("");const [perm,setPerm]=useState("");
 const [schedule,setSchedule]=useState<string>("");const [every,setEvery]=useState("");const [lookback,setLookback]=useState("");
 const [pending,setPending]=useState<Pending>(null);const [note,setNote]=useState("");
 const [fail,setFail]=useState<Failure|null>(null);const [msg,setMsg]=useState<string|null>(null);const [busy,setBusy]=useState(false);
 const metrics=useLoad<Page<Metric>>(s=>call("GET","metrics",{query:{page:mPage,size:10},signal:s}),[mPage]);
 const reports=useLoad<Page<Report>>(s=>call("GET","reports",{query:{page:rPage,size:10},signal:s}),[rPage]);
 const act=async(p:ReturnType<typeof call>,done:string)=>{
  setBusy(true);setFail(null);setMsg(null);
  const r=await p;setBusy(false);setPending(null);setNote("");
  if(r.ok){setMsg(done);metrics.reload();reports.reload();}else setFail(r);
 };
 const parsed=parseDefinition(definition);
 const metricWhy=!KEY.test(mKey)||!mEn.trim()||!mFr.trim()||!mDomain||!unit||!from?t("disabled.input"):!num(minCell,1,1000)?t("gv.minCellBounds"):!parsed?t("gv.definitionInvalid"):null;
 const createMetric=()=>act(call("POST","metrics",{body:{metricKey:mKey,nameEn:mEn.trim(),nameFr:mFr.trim(),domain:mDomain,unit,minCell:Number(minCell),effectiveFrom:from,definition:parsed}}),t("gv.drafted"));
 const keyList=keys.split(",").map(x=>x.trim()).filter(Boolean);
 const reportWhy=!KEY.test(rKey)||!rEn.trim()||!rFr.trim()||keyList.length<1||keyList.length>20||keyList.some(k=>!KEY.test(k))||!perm.trim()?t("disabled.input"):!num(maxDays,1,800)?t("gv.maxDaysBounds"):null;
 const createReport=()=>act(call("POST","reports",{body:{reportKey:rKey,nameEn:rEn.trim(),nameFr:rFr.trim(),metricKeys:keyList,maxPeriodDays:Number(maxDays),requiredPermission:perm.trim()}}),t("gv.drafted"));
 const scheduleWhy=!schedule?t("disabled.select"):!num(every,15,44640)||!num(lookback,1,800)?t("gv.scheduleBounds"):null;
 const saveSchedule=()=>act(call("POST",`reports/${schedule}/schedule`,{body:{everyMinutes:Number(every),lookbackDays:Number(lookback)}}),t("gv.scheduled"));
 /** Approves or refuses the chosen definition; a refusal carries its note. The version read is sent, so a definition changed since is not approved
  * unseen. */
 const decide=()=>{
  if(!pending)return;
  const path=pending.kind==="metric"?`metrics/${pending.id}/decision`:`reports/${pending.id}/decision`;
  return act(call("POST",path,{body:{expectedVersion:pending.version,approve:pending.approve,note:pending.approve?undefined:note.trim()}}),pending.approve?t("gv.approved"):t("gv.rejected"));
 };
 const nm=(x:{nameEn:string;nameFr:string})=>lang==="fr"?x.nameFr:x.nameEn;
 const decisions=(kind:"metric"|"report",x:{id:string;version:number;status:string},label:string)=>x.status==="DRAFT"&&<span className={styles.actions}>
  <ActionButton icon={Check} label={t("gv.approve")} busy={busy} onClick={()=>setPending({kind,id:x.id,label,version:x.version,approve:true})}/>
  <ActionButton icon={X} label={t("gv.reject")} tone="danger" busy={busy} onClick={()=>setPending({kind,id:x.id,label,version:x.version,approve:false})}/>
 </span>;
 return <section className={styles.panel} aria-labelledby="gv-h">
  <h2 id="gv-h">{t("gv.title")}</h2>
  <p className={styles.hint}>{t("gv.intro")}</p>
  {pending&&<div className={`${styles.banner} ${styles.bannerWarn}`} role="alertdialog" aria-labelledby="gv-cf">
   <strong id="gv-cf">{pending.approve?t("gv.confirmApprove"):t("gv.confirmReject")}</strong>
   <p>{pending.label}</p>
   {!pending.approve&&<Field id="gv-note" label={t("gv.rejectReason")}><input id="gv-note" className={styles.input} maxLength={300} value={note} onChange={e=>setNote(e.target.value)}/></Field>}
   <div className={styles.actions}>
    <ActionButton icon={Check} label={t("gv.confirmYes")} tone={pending.approve?"primary":"danger"} busy={busy} reason={!pending.approve&&note.trim().length<3?t("disabled.input"):null} onClick={decide}/>
    <ActionButton icon={X} label={t("common.cancel")} tone="secondary" onClick={()=>setPending(null)}/>
   </div>
  </div>}
  <ActionError failure={fail} onReload={()=>{metrics.reload();reports.reload();}}/>
  {msg&&<Notice>{msg}</Notice>}
  <h3>{t("gv.metrics")}</h3>
  {metrics.phase==="loading"&&!metrics.data?<Loading/>:metrics.phase==="failed"||!metrics.data?<FailureView failure={metrics.failure!} onRetry={metrics.reload}/>:
   metrics.data.items.length===0?<Empty message="gv.noMetrics" hint={false}/>:<>
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t("gv.key")}</th><th>{t("gv.name")}</th><th>{t("sp.domain")}</th><th>{t("gv.unit")}</th><th>{t("common.status")}</th><th>{t("common.actions")}</th></tr></thead>
    <tbody>{metrics.data.items.map(x=><tr key={x.id}><td><span className={styles.hint}>{x.metricKey} · v{x.versionNo}</span></td><td><strong>{nm(x)}</strong></td><td>{enumLabel(lang,"domain",x.domain)}</td><td>{x.unit}</td>
     <td><Badge tone={toneFor(x.status)}>{enumLabel(lang,"report",x.status)}</Badge></td><td>{decisions("metric",x,`${nm(x)} v${x.versionNo}`)}</td></tr>)}</tbody>
   </table></div>
   <Pager page={mPage} size={10} total={metrics.data.total} onPage={setMPage}/>
  </>}
  <h3>{t("gv.proposeMetric")}</h3>
  <div className={styles.formGrid}>
   <Field id="gv-mk" label={t("gv.key")} hint={t("gv.keyHint")}><input id="gv-mk" className={styles.input} maxLength={64} value={mKey} onChange={e=>setMKey(e.target.value)}/></Field>
   <Field id="gv-me" label={t("gv.nameEn")}><input id="gv-me" className={styles.input} maxLength={200} value={mEn} onChange={e=>setMEn(e.target.value)}/></Field>
   <Field id="gv-mf" label={t("gv.nameFr")}><input id="gv-mf" className={styles.input} maxLength={200} value={mFr} onChange={e=>setMFr(e.target.value)}/></Field>
   <Field id="gv-md" label={t("sp.domain")}><select id="gv-md" className={styles.input} value={mDomain} onChange={e=>setMDomain(e.target.value)}><option value="">{t("common.none")}</option>{DOMAINS.map(d=><option key={d} value={d}>{enumLabel(lang,"domain",d)}</option>)}</select></Field>
   <Field id="gv-mu" label={t("gv.unit")}><select id="gv-mu" className={styles.input} value={unit} onChange={e=>setUnit(e.target.value)}><option value="">{t("common.none")}</option>{UNITS.map(d=><option key={d} value={d}>{d}</option>)}</select></Field>
   <Field id="gv-mc" label={t("sp.minCell")} hint={t("gv.minCellBounds")}><input id="gv-mc" inputMode="numeric" className={styles.input} value={minCell} onChange={e=>setMinCell(e.target.value)}/></Field>
   <Field id="gv-mt" label={t("gv.effectiveFrom")}><DateInput id="gv-mt" type="date" className={styles.input} value={from} onChange={e=>setFrom(e.target.value)}/></Field>
   <Field id="gv-mdf" label={t("gv.definition")} hint={t("gv.definitionHint")} wide><textarea id="gv-mdf" className={styles.input} rows={6} maxLength={20000} value={definition} onChange={e=>setDefinition(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton icon={Send} label={t("gv.proposeMetric")} busy={busy} reason={metricWhy} onClick={createMetric}/></div>
  <h3>{t("gv.reports")}</h3>
  {reports.phase==="loading"&&!reports.data?<Loading/>:reports.phase==="failed"||!reports.data?<FailureView failure={reports.failure!} onRetry={reports.reload}/>:
   reports.data.items.length===0?<Empty message="gv.noReports" hint={false}/>:<>
   <div className={styles.tableWrap}><table className={styles.table}>
    <thead><tr><th>{t("gv.key")}</th><th>{t("gv.name")}</th><th>{t("rp.metrics")}</th><th>{t("common.status")}</th><th>{t("common.actions")}</th></tr></thead>
    <tbody>{reports.data.items.map(x=><tr key={x.id}><td><span className={styles.hint}>{x.reportKey} · v{x.versionNo}</span></td><td><strong>{nm(x)}</strong></td><td>{x.metricKeys.map(k=>{const m=metrics.data?.items.find(y=>y.metricKey===k);return m?nm(m):humanize(k);}).join(", ")}</td>
     <td><Badge tone={toneFor(x.status)}>{enumLabel(lang,"report",x.status)}</Badge></td><td>{decisions("report",x,`${nm(x)} v${x.versionNo}`)}</td></tr>)}</tbody>
   </table></div>
   <Pager page={rPage} size={10} total={reports.data.total} onPage={setRPage}/>
  </>}
  <h3>{t("gv.proposeReport")}</h3>
  <div className={styles.formGrid}>
   <Field id="gv-rk" label={t("gv.key")} hint={t("gv.keyHint")}><input id="gv-rk" className={styles.input} maxLength={64} value={rKey} onChange={e=>setRKey(e.target.value)}/></Field>
   <Field id="gv-re" label={t("gv.nameEn")}><input id="gv-re" className={styles.input} maxLength={200} value={rEn} onChange={e=>setREn(e.target.value)}/></Field>
   <Field id="gv-rf" label={t("gv.nameFr")}><input id="gv-rf" className={styles.input} maxLength={200} value={rFr} onChange={e=>setRFr(e.target.value)}/></Field>
   <Field id="gv-rm" label={t("gv.metricKeys")} hint={t("gv.metricKeysHint")} wide><input id="gv-rm" className={styles.input} value={keys} onChange={e=>setKeys(e.target.value)}/></Field>
   <Field id="gv-rd" label={t("gv.maxDays")} hint={t("gv.maxDaysBounds")}><input id="gv-rd" inputMode="numeric" className={styles.input} value={maxDays} onChange={e=>setMaxDays(e.target.value)}/></Field>
   <Field id="gv-rp" label={t("gv.requiredPermission")}><input id="gv-rp" className={styles.input} maxLength={64} value={perm} onChange={e=>setPerm(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton icon={Send} label={t("gv.proposeReport")} busy={busy} reason={reportWhy} onClick={createReport}/></div>
  <h3>{t("gv.schedule")}</h3>
  <div className={styles.formGrid}>
   <Field id="gv-sr" label={t("rp.catalogue")}><select id="gv-sr" className={styles.input} value={schedule} onChange={e=>setSchedule(e.target.value)}><option value="">{t("common.none")}</option>
    {(reports.data?.items??[]).filter(x=>x.status==="APPROVED").map(x=><option key={x.id} value={x.id}>{nm(x)}</option>)}</select></Field>
   <Field id="gv-se" label={t("gv.everyMinutes")} hint={t("gv.scheduleBounds")}><input id="gv-se" inputMode="numeric" className={styles.input} value={every} onChange={e=>setEvery(e.target.value)}/></Field>
   <Field id="gv-sl" label={t("gv.lookbackDays")}><input id="gv-sl" inputMode="numeric" className={styles.input} value={lookback} onChange={e=>setLookback(e.target.value)}/></Field>
  </div>
  <div className={styles.actions}><ActionButton icon={Save} label={t("gv.saveSchedule")} busy={busy} reason={scheduleWhy} onClick={saveSchedule}/></div>
 </section>;
}
