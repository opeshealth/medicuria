"use client";
// DHIS2 for a signed monthly activity report: what the file holds, the file itself, taking it to DHIS2, and what DHIS2 answered.
// Medicuria has no direct link to DHIS2 (docs/statistics/REPORT_SUBMISSION_CONTRACT.md): "Send to DHIS2" records that the submitter takes this
// exact file to upload and saves it; the submitter uploads it in DHIS2 and records the answer. A status is said only as the service gives it.
import {ClipboardCheck,Download,RefreshCw,Send,X} from "lucide-react";
import {useState} from "react";
import {Badge,Button,Field,useConfirmDialog} from "../dashboards/kit";
import type {Tone} from "../dashboards/kit";
import {cellWords,dhis2FileText,dhis2Summary,nextOutcomes,transmissionWords} from "../../lib/statistics/report-forms.mjs";
import {getDhis2,listTransmissions,recordOutcome,startTransmission} from "../../lib/statistics/reports";
import type {Dhis2Cell,Outcome,StatReport,Transmission} from "../../lib/statistics/reports";
import type {Failure} from "../../lib/statistics/client";
import type {RmaDocument} from "../../lib/statistics/types";
import type {OutputSubject} from "./download";
import {recordedDhis2File} from "./StatPrint";
import {rt} from "./i18n-reports";
import type {RKey} from "./i18n-reports";
import {ActionAlert,Alert,Busy,Done,Fail,Section,fmtTime,styles,useLoad,useStat} from "./ui";

/** The refusals of the DHIS2 file that come from the hospital's settings or the report, not from a fault: each is said in plain words. */
const SETUP:Record<string,RKey>={dhis2_org_unit_missing:"dhis.noOrgUnit",dhis2_data_set_missing:"dhis.noDataSet",dhis2_template_missing:"dhis.needsForm",
 dhis2_period_unsupported:"dhis.periodUnsupported",report_not_signed:"dhis.notSigned"};
const REASONS:Record<string,RKey>={NO_SOURCE:"dhis.reason.NO_SOURCE",NO_FIGURE:"dhis.reason.NO_FIGURE",MISSING:"dhis.reason.MISSING",NOT_APPLICABLE:"dhis.reason.NOT_APPLICABLE",
 UNDEFINED:"dhis.reason.UNDEFINED",NOT_CAPTURED:"dhis.reason.NOT_CAPTURED",NOT_A_NUMBER:"dhis.reason.NOT_A_NUMBER"};
const OUTCOMES:Record<string,RKey>={SENT:"form.outcome.SENT",ACCEPTED:"form.outcome.ACCEPTED",REJECTED:"form.outcome.REJECTED",FAILED:"form.outcome.FAILED"};
const TONES:Record<string,Tone|undefined>={QUEUED:"info",SENT:"info",ACCEPTED:"good",REJECTED:"urgent",FAILED:"urgent"};
const COUNTS=["imported","updated","ignored","deleted"] as const;
const COUNT_WORDS:Record<typeof COUNTS[number],RKey>={imported:"dhis.imported",updated:"dhis.updated",ignored:"dhis.ignored",deleted:"dhis.deleted"};
const SIGNED=new Set(["APPROVED","SUBMITTED","ACKNOWLEDGED","SUPERSEDED"]);
const MAX_COUNT=1_000_000;

/** A whole number from 0 to 1,000,000 typed in a field; undefined when empty; null when it is not one. */
function countOf(text:string):number|undefined|null{
 const v=text.trim();
 if(v==="")return undefined;
 return /^\d{1,7}$/.test(v)&&Number(v)<=MAX_COUNT?Number(v):null;
}

/** The types a hospital may send. The monthly activity report is always shown; the others only once their data set is chosen in the settings. */
const SENDABLE=new Set(["RMA_MONTHLY","MAPE_WEEKLY","QUARTERLY","ANNUAL"]);

/** The DHIS2 part of a report view. Nothing is shown for a report type that has no DHIS2 data set, or for a report that is not signed. */
export function ReportDhis2({report,rma,subjects}:{report:StatReport;rma:RmaDocument|null;subjects:OutputSubject[]}){
 if(!SENDABLE.has(report.reportType)||!SIGNED.has(report.status))return null;
 return <Dhis2Body report={report} rma={rma} subjects={subjects}/>;
}

/** The report as data for the national health information system: what is mapped, what is left out, and what was sent. */
function Dhis2Body({report,rma,subjects}:{report:StatReport;rma:RmaDocument|null;subjects:OutputSubject[]}){
 const {t,lang,who}=useStat();
 const r=(key:RKey,vars?:Record<string,string|number>)=>rt(lang,key,vars);
 const {ask,dialog}=useConfirmDialog(lang);
 const onForm=Boolean(report.templateId);
 const file=useLoad(s=>onForm?getDhis2(report.id,{signal:s}):new Promise<never>(()=>{}),[report.id,report.version,onForm],false);
 const history=useLoad(s=>listTransmissions(report.id,{signal:s}),[report.id],false);
 const [busy,setBusy]=useState(false);
 const [fail,setFail]=useState<Failure|null>(null);
 const [note,setNote]=useState("");
 const [problem,setProblem]=useState("");
 const [answering,setAnswering]=useState<string|null>(null);
 const [outcome,setOutcome]=useState("");
 const [summaryText,setSummaryText]=useState("");
 const [counts,setCounts]=useState<Record<string,string>>({});
 const [tried,setTried]=useState(false);

 const title=r("dhis.title");
 // Another type than the monthly report stays out of sight until the hospital chose its data set and the file could be read.
 if(report.reportType!=="RMA_MONTHLY"&&(!onForm||!file.data&&(file.phase!=="failed"||file.failure?.code==="dhis2_data_set_missing"||file.failure?.code==="dhis2_org_unit_missing")))return null;
 if(!onForm)return <Section id="rep-dhis2" title={title}><p>{r("dhis.needsForm")}</p></Section>;

 const summary=file.data?dhis2Summary(file.data):null;
 const fileName=summary?"medicuria-dhis2-"+summary.period.replace(/[^A-Za-z0-9]+/g,"-")+".json":"";
 const open=report.status!=="SUPERSEDED";
 const reset=()=>{setAnswering(null);setOutcome("");setSummaryText("");setCounts({});setTried(false);};

 /** Records the file as an output, then saves it. The same file whose fingerprint the service gave: nothing in it is changed here. */
 const download=async()=>{
  if(!summary||!file.data)return;
  setBusy(true);setFail(null);setNote("");setProblem("");
  const done=await recordedDhis2File(subjects,fileName,dhis2FileText(file.data));
  setBusy(false);
  if(done.ok)setNote(r("dhis.downloaded"));else if(done.failure)setFail(done.failure);else setProblem(r("dhis.fileRefused"));
 };
 const send=async()=>{
  if(!summary||!file.data)return;
  const sure=await ask({title:r("dhis.sendTitle"),message:r("dhis.sendConfirm",{period:summary.period,orgUnit:summary.orgUnit,values:summary.values})+" "+
   r("dhis.sendLeftOut",{unmapped:summary.unmapped,omitted:summary.omitted}),confirmLabel:r("dhis.send"),tone:"primary"});
  if(!sure)return;
  setBusy(true);setFail(null);setNote("");setProblem("");
  const started=await startTransmission(report.id,{payloadSha256:summary.payloadSha256});
  if(!started.ok){
   setBusy(false);
   if(started.code==="payload_changed"){setProblem(r("dhis.changed"));file.reload();}
   else if(started.code==="nothing_to_send")setProblem(r("dhis.nothingToSend"));
   else if(started.code==="report_superseded")setProblem(r("dhis.superseded"));
   else if(Object.hasOwn(SETUP,started.code))setProblem(r(SETUP[started.code]));
   else setFail(started);
   return;
  }
  history.reload();
  const saved=await recordedDhis2File(subjects,fileName,dhis2FileText(file.data));
  setBusy(false);
  setNote(r(saved.ok?"dhis.queued":"dhis.queuedNoFile"));
 };
 const record=async(tx:Transmission)=>{
  setTried(true);
  const values=Object.fromEntries(COUNTS.map(k=>[k,countOf(counts[k]??"")]));
  const needsWords=outcome==="REJECTED"||outcome==="FAILED";
  if(!outcome||(needsWords&&!summaryText.trim())||summaryText.length>1000||COUNTS.some(k=>values[k]===null))return;
  const sure=await ask({title:r("dhis.outcomeTitle"),message:r("dhis.outcomeConfirm",{outcome:r(OUTCOMES[outcome]),period:summary?.period??report.periodStart}),
   confirmLabel:r("dhis.recordOutcome"),tone:"primary"});
  if(!sure)return;
  const body:Outcome={status:outcome as Outcome["status"],...(summaryText.trim()?{responseSummary:summaryText.trim()}:{})};
  for(const k of COUNTS){const v=values[k];if(typeof v==="number")body[k]=v;}
  setBusy(true);setFail(null);setNote("");setProblem("");
  const done=await recordOutcome(report.id,tx.id,body);
  setBusy(false);
  if(!done.ok){setFail(done);if(done.code==="invalid_transition")history.reload();return;}
  reset();setNote(r("dhis.outcomeRecorded"));history.reload();
 };

 const cells=(list:Dhis2Cell[]|undefined)=>(list??[]).map((c,i)=><li key={i}>
  <span>{cellWords(rma,c)}</span>{c.reason&&<span className={styles.helper}>{Object.hasOwn(REASONS,c.reason)?r(REASONS[c.reason]):c.reason}</span>}
 </li>);
 const setup=file.phase==="failed"&&file.failure&&Object.hasOwn(SETUP,file.failure.code)?SETUP[file.failure.code]:null;
 const items=history.data?.items??[];

 return <Section id="rep-dhis2" title={title}>
  {dialog}
  <p>{r("dhis.explain")}</p>
  {note&&<Done>{note}</Done>}
  {problem&&<Alert>{problem}</Alert>}
  <ActionAlert failure={fail}/>
  {file.phase==="failed"?(setup?<Alert>{r(setup)}</Alert>:<Fail failure={file.failure!} onRetry={file.reload} what={r("dhis.fileUnread")}/>):
   !file.data?<Busy/>:!summary?<Alert>{r("dhis.unreadable")}</Alert>:<>
   <dl className={styles.facts}>
    <div><dt>{r("dhis.period")}</dt><dd>{summary.period}</dd></div>
    <div><dt>{r("dhis.orgUnit")}</dt><dd>{summary.orgUnit}</dd></div>
    <div><dt>{r("dhis.dataSet")}</dt><dd>{summary.dataSet}</dd></div>
    <div><dt>{r("dhis.values")}</dt><dd>{summary.values}</dd></div>
    <div><dt>{r("dhis.unmapped")}</dt><dd>{summary.unmapped}</dd></div>
    <div><dt>{r("dhis.omitted")}</dt><dd>{summary.omitted}</dd></div>
   </dl>
   {summary.omitted>0&&<details className={styles.formDetails}><summary>{r("dhis.omittedList",{n:summary.omitted})}</summary><ul className={styles.rowList}>{cells(file.data.omitted)}</ul></details>}
   {summary.unmapped>0&&<details className={styles.formDetails}><summary>{r("dhis.unmappedList",{n:summary.unmapped})}</summary><ul className={styles.rowList}>{cells(file.data.unmapped)}</ul></details>}
   {open&&<div className={styles.rowActions}>
    {report.status==="APPROVED"&&<Button variant="primary" icon={Send} busy={busy} disabled={summary.values===0} onClick={send}>{r("dhis.send")}</Button>}
    <Button icon={Download} busy={busy} onClick={download}>{r("dhis.download")}</Button>
   </div>}
   {open&&summary.values===0&&<p className={styles.helper}>{r("dhis.nothingToSend")}</p>}
  </>}

  <h3>{r("dhis.history")}</h3>
  {history.phase==="failed"?<Fail failure={history.failure!} onRetry={history.reload}/>:!history.data?<Busy/>:items.length===0?<p className={styles.quiet}>{r("dhis.noHistory")}</p>:
  <ul className={styles.rowList}>{items.map(tx=>{
   const next=tx.channel==="MANUAL_UPLOAD"&&open?nextOutcomes(tx.status):[];
   return <li key={tx.id} className={styles.formItem}>
    <div>
     <strong>{fmtTime(lang,tx.createdAt)}</strong>
     <span className={styles.helper}>{r(tx.channel==="MANUAL_UPLOAD"?"dhis.channel.MANUAL_UPLOAD":"dhis.channel.UNKNOWN")} · {who(tx.createdBy)}
      {typeof tx.dataValues==="number"?" · "+r("dhis.valuesN",{n:tx.dataValues}):""}{tx.updatedAt&&tx.updatedAt!==tx.createdAt?" · "+r("dhis.updatedAt",{time:fmtTime(lang,tx.updatedAt)}):""}</span>
     {tx.responseSummary&&<span>{r("dhis.answer")}{t("common.colon")}{tx.responseSummary}</span>}
     {COUNTS.some(k=>typeof tx[k]==="number")&&<span className={styles.helper}>{COUNTS.filter(k=>typeof tx[k]==="number").map(k=>r(COUNT_WORDS[k])+t("common.colon")+tx[k]).join(" · ")}</span>}
    </div>
    <span className={styles.marks}>
     <Badge tone={TONES[tx.status]}>{r(transmissionWords(tx.status) as RKey)}</Badge>
     {next.length>0&&answering!==tx.id&&<Button icon={ClipboardCheck} onClick={()=>{reset();setAnswering(tx.id);}}>{r("dhis.recordOutcome")}</Button>}
    </span>
    {answering===tx.id&&<div className={styles.inlineForm}>
     <div className="form-section" data-columns={2}>
      <Field label={r("dhis.outcome")} lang={lang} required error={tried&&!outcome?r("dhis.chooseOutcome"):null}>
       <select value={outcome} onChange={e=>setOutcome(e.target.value)}>
        <option value="">{t("common.choose")}</option>
        {next.map(s=><option key={s} value={s}>{r(OUTCOMES[s])}</option>)}
       </select>
      </Field>
      <Field label={r("dhis.answer")} lang={lang} required={outcome==="REJECTED"||outcome==="FAILED"} optional={!(outcome==="REJECTED"||outcome==="FAILED")} wide hint={r("dhis.answerHint")}
       error={tried&&(outcome==="REJECTED"||outcome==="FAILED")&&!summaryText.trim()?r("dhis.answerRequired"):null}>
       <textarea rows={3} maxLength={1000} value={summaryText} onChange={e=>setSummaryText(e.target.value)}/>
      </Field>
      {COUNTS.map(k=><Field key={k} label={r(COUNT_WORDS[k])} lang={lang} optional error={tried&&countOf(counts[k]??"")===null?r("dhis.countInvalid"):null}>
       <input inputMode="numeric" value={counts[k]??""} maxLength={7} onChange={e=>setCounts({...counts,[k]:e.target.value})}/>
      </Field>)}
     </div>
     <div className={styles.rowActions}>
      <Button variant="primary" icon={ClipboardCheck} busy={busy} onClick={()=>record(tx)}>{r("dhis.recordOutcome")}</Button>
      <Button variant="quiet" icon={X} onClick={reset}>{t("common.cancel")}</Button>
     </div>
    </div>}
   </li>;})}</ul>}
  {history.data&&<p><Button variant="quiet" icon={RefreshCw} onClick={history.reload}>{r("dhis.refreshHistory")}</Button></p>}
 </Section>;
}
