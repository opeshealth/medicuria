"use client";
// One statistical report: what was stored, who prepared, approved and sent it, its revisions and what changed. The figures shown, printed and
// exported are the STORED ones; they are read again from the services only when the user refreshes a draft or opens a revision.
// The figures are read in pages, so a large report is shown whole or not at all. A report is drawn with the form it was prepared with (its
// templateId), never with the form in force now. The facility identity is the one written at the signature, or the settings for an unsigned report.
import {ArrowLeft,BadgeCheck,Check,FilePen,MailCheck,RefreshCw,Send,Undo2,X} from "lucide-react";
import {useMemo,useState} from "react";
import type {MouseEvent} from "react";
import {Button,Field,useConfirmDialog} from "../dashboards/kit";
import {acknowledgeReport,decideReport,getReportWhole,getTemplate,loadIdentity,markReportReady,reviseReport,saveReportContent,submitReport} from "../../lib/statistics/reports";
import type {Identity,StatReport,StatTemplate} from "../../lib/statistics/reports";
import {reportLayout,signedIdentity} from "../../lib/statistics/report-forms.mjs";
import type {Failure,Result} from "../../lib/statistics/client";
import type {FlatRow} from "../../lib/statistics/types";
import {shortDigest} from "./download";
import {draftOf,recompute,reportContent,rmaDocument,templateFor} from "./documents";
import type {Signature,StatDoc} from "./documents";
import {FigureTable,NotCapturedList} from "./FigureTable";
import {ReportDhis2} from "./ReportDhis2";
import {DocActions,RmaLayout,RmaNote,RmaSections} from "./StatPrint";
import {rt} from "./i18n-reports";
import type {RKey} from "./i18n-reports";
import {facilityCurrencyCode,useFacilityProfile} from "../../lib/facility-profile";
import {useMayRead} from "../../lib/app-shell/viewer-access";
import {ActionAlert,Alert,Busy,Done,Fail,PageHead,Section,StatusBadge,areaName,fmtTime,periodWords,screenHref,styles,timesWords,typeName,useLoad,useStat} from "./ui";
import type {Key} from "./i18n";

const ROUTES=["DHIS2_ENTRY","DISTRICT_HANDOVER","EMAIL","PAPER","OTHER"] as const;
const SIGNED=new Set(["APPROVED","SUBMITTED","ACKNOWLEDGED"]);
/** Steps whose approval stands: on a returned report the decision recorded is a return, not an approval. */
const APPROVED=new Set(["APPROVED","SUBMITTED","ACKNOWLEDGED","SUPERSEDED"]);
const none=():Promise<{ok:true;status:number;data:StatTemplate|null}>=>Promise.resolve({ok:true,status:200,data:null});
type Mode="return"|"submit"|"acknowledge"|"revise"|null;

/**
 * One report from draft to acknowledgement: refresh, ready, approve or return, submit, revise. Once submitted it is never changed; a revision is a
 * new report.
 */
export function ReportView({id,onOpen,onBack}:{id:string;onOpen:(id:string)=>void;onBack:()=>void}){
 const {t,lang,zone,facility,facilityCode,who}=useStat();
 const r=(key:RKey,vars?:Record<string,string|number>)=>rt(lang,key,vars);
 const {ask,dialog}=useConfirmDialog(lang);
 // The steps this person's job takes: a step that would only be refused is not offered.
 const prepares=useMayRead("statPrepare"),approves=useMayRead("statApprove"),submits=useMayRead("statSubmit"),reopens=useMayRead("statReopen");
 // Not refreshed on a timer: the stored figures do not move, and a form may be open.
 const report=useLoad(s=>getReportWhole(id,{signal:s}),[id],false);
 const [mode,setMode]=useState<Mode>(null);
 const [text,setText]=useState("");
 const [route,setRoute]=useState<string>("");
 const [recipient,setRecipient]=useState("");
 const [receipt,setReceipt]=useState("");
 const [busy,setBusy]=useState(false);
 const [fail,setFail]=useState<Failure|null>(null);
 const [unread,setUnread]=useState("");
 const [note,setNote]=useState("");
 const x=report.data;
 const rows=useMemo<FlatRow[]>(()=>Array.isArray(x?.content?.rows)?x.content.rows:[],[x]);
 const title=x?typeName(t,lang,x.reportType):"";
 // The version of the form the report was prepared with, read by its id; a report without one is on the draft layout or the flat table.
 const templateId=typeof x?.templateId==="string"?x.templateId:"";
 const form=useLoad(s=>templateId?getTemplate(templateId,{signal:s}):none(),[templateId],false);
 const formPending=templateId!==""&&form.phase==="loading";
 const chosen=useMemo(()=>x&&!formPending?reportLayout(x,form.data?[form.data]:[],draftOf(x)):null,[x,form.data,formPending]);
 const assigned=chosen?.origin==="assigned"?chosen.layout:null;
 const formWords=chosen?.version?chosen.version.formName+" · "+chosen.version.revision:"";
 // Amounts of the layout are in the currency of the hospital (its setting); the screen is drawn again when the setting has been read.
 useFacilityProfile();const currency=facilityCurrencyCode();
 const rma=useMemo(()=>chosen?.layout&&rows.length>0?rmaDocument(rows,lang,chosen.layout,currency):null,[chosen,rows,lang,currency]);
 // Identity: as written at the signature; before it (or for a report signed before identities were kept), the settings in force now.
 const signed=useMemo(()=>signedIdentity(x?.identity) as Identity|null,[x?.identity]);
 const settings=useLoad(s=>loadIdentity({signal:s}),[],false);
 const identity:Identity|null=signed??settings.data??null;
 const signatures=useMemo<Signature[]>(()=>!x?[]:[
  {role:"prepared",name:x.preparedBy&&(x.readyAt||x.status!=="DRAFT")?who(x.preparedBy):"",title:identity?.preparerTitle??null,at:x.readyAt??x.createdAt??""},
  {role:"approved",name:APPROVED.has(x.status)&&x.approvedBy?who(x.approvedBy):"",title:identity?.approverTitle??null,at:x.approvedAt??""},
  {role:"submitted",name:x.submittedBy||x.submittedAt?who(x.submittedBy):"",title:identity?.submitterTitle??null,at:x.submittedAt??""}],[x,identity,who]);
 // How the patients were counted, as kept with the figures; a report without it was counted by exact time.
 const counted=rows.some(q=>q.area==="inpatient")?rt(lang,x?.content?.censusMethod==="MIDNIGHT"?"count.MIDNIGHT":"count.EXACT_TIME"):"";
 const subjects=useMemo(()=>x?[{subject:"STAT_REPORT" as const,reportId:x.id,rows:rows.length}]:[],[x,rows.length]);
 const doc=useMemo<StatDoc|null>(()=>!x||rows.length===0||formPending?null:{title,name:x.reportType.toLowerCase().replaceAll("_","-"),periodStart:x.periodStart,periodEnd:x.periodEnd,cutoff:x.cutoffAt??"",
  status:t(("status."+x.status) as Key),revision:t("doc.revisionNo",{n:x.revisionNo??1}),rows,subjects,rma,layout:assigned,form:formWords,identity:signed,signatures,counted},
  [x,rows,title,rma,t,formPending,subjects,assigned,formWords,signed,signatures,counted]);

 const head=<PageHead title="title.reports" intro="intro.report"><DocActions doc={doc}/></PageHead>;
 const back=<p><Button variant="quiet" icon={ArrowLeft} onClick={onBack}>{t("rep.back")}</Button></p>;
 if(report.phase==="failed")return <>{head}{back}<Fail failure={report.failure!} onRetry={report.reload}/></>;
 if(!x)return <>{head}{back}<Busy/></>;

 const reset=()=>{setMode(null);setText("");setRoute("");setRecipient("");setReceipt("");};
 /** Runs one step of the workflow. The reply carries no figures, so the report is read again. A refusal is shown, never swallowed. */
 const run=async(step:()=>Promise<Result<StatReport>>,done:Key,then?:(r:StatReport)=>void)=>{
  setBusy(true);setFail(null);setUnread("");setNote("");
  const r=await step();
  setBusy(false);
  if(!r.ok){setFail(r);return;}
  reset();setNote(t(done));
  if(then)then(r.data);else report.reload();
 };
 const confirm=(heading:Key,message:Key,label:Key,danger=false)=>ask({title:t(heading),message:t(message,{report:title,period:periodWords(x.periodStart,x.periodEnd)}),confirmLabel:t(label),tone:danger?"danger":"primary"});
 /** The figures of the report's areas read now, as content to store; null (with the reason on screen) when an area cannot be read. */
 const fresh=async()=>{
  const areas=[...new Set([...(x.content?.areas??[]),...(x.content?.missingAreas??[])])];
  const r=await recompute(areas,{from:x.periodStart,to:x.periodEnd},zone,rows[0]?.facility??facility,rows,lang);
  if(!r.ok){setFail(r.failure);setUnread(r.area==="paper"?t("att.paperUnread"):areaName(t,r.area));return null;}
  return {cutoffAt:r.cutoff||new Date().toISOString(),content:reportContent(r.rows,r.responses,x.content?.template??templateFor(x.reportType),{missingAreas:[],withQuality:Array.isArray(x.content?.quality)})};
 };
 const refresh=async()=>{
  if(!await confirm("rep.refreshTitle","rep.refreshConfirm","rep.refresh"))return;
  setBusy(true);setFail(null);setUnread("");setNote("");
  const now=await fresh();
  if(!now){setBusy(false);return;}
  await run(()=>saveReportContent(x.id,{expectedVersion:x.version,...now}),"rep.refreshed");
 };
 const revise=async()=>{
  if(text.trim().length<10)return;
  if(!await confirm("rep.reviseTitle","rep.reviseConfirm","rep.revise"))return;
  setBusy(true);setFail(null);setUnread("");setNote("");
  const now=await fresh();
  if(!now){setBusy(false);return;}
  await run(()=>reviseReport(x.id,{expectedVersion:x.version,reason:text.trim(),...now}),"rep.revised",r=>onOpen(r.id));
 };
 const ready=async()=>{if(await confirm("rep.readyTitle","rep.readyConfirm","rep.markReady"))await run(()=>markReportReady(x.id,{expectedVersion:x.version}),"rep.readyDone");};
 const approve=async()=>{if(await confirm("rep.approveTitle","rep.approveConfirm","rep.approve"))await run(()=>decideReport(x.id,{expectedVersion:x.version,approve:true,note:""}),"rep.approved");};
 const giveBack=async()=>{if(text.trim()&&await confirm("rep.returnTitle","rep.returnConfirm","rep.return",true))await run(()=>decideReport(x.id,{expectedVersion:x.version,approve:false,note:text.trim()}),"rep.returned");};
 const submit=async()=>{if(route&&recipient.trim()&&await confirm("rep.submitTitle","rep.submitConfirm","rep.recordSubmission"))
  await run(()=>submitReport(x.id,{expectedVersion:x.version,route,recipient:recipient.trim(),receiptRef:receipt.trim()||undefined}),"rep.submitted");};
 const acknowledge=async()=>{if(receipt.trim()&&await confirm("rep.ackTitle","rep.ackConfirm","rep.recordAck"))
  await run(()=>acknowledgeReport(x.id,{expectedVersion:x.version,receiptRef:receipt.trim()}),"rep.acknowledged");};
 const openRevision=(e:MouseEvent,revisionId:string)=>{e.preventDefault();onOpen(revisionId);};
 const fact=(label:Key,value:string|null|undefined)=><div><dt>{t(label)}</dt><dd>{value||"—"}</dd></div>;
 /** A setting on screen: its value, "not configured" when empty, or that the settings could not be read. */
 const setting=(label:RKey,value:string|null|undefined)=><div><dt>{r(label)}</dt><dd>{value||r(identity?"facil.notConfigured":"facil.unread")}</dd></div>;
 const formFact=chosen?.origin==="assigned"?formWords:chosen?.origin==="draft"?r("form.draftLabel"):chosen?.origin==="unavailable"?r("form.unavailableShort"):"";
 const person=(by:string|null|undefined,at:string|null|undefined)=>by||at?who(by)+" · "+fmtTime(lang,at):"";
 const revisions=x.revisions??[];
 const changes=Array.isArray(x.changes)?x.changes:[];
 const changesTotal=x.changesTotal??changes.length;
 const missingAreas=x.content?.missingAreas??[];
 const figure=(v:string|number|null)=>v===null||v===""?t("rep.noFigure"):String(v);

 return <>
  <RmaLayout.Provider value={assigned}>
  {dialog}
  {head}
  {back}
  {note&&<Done>{note}</Done>}
  <ActionAlert failure={fail}>
   {unread&&<span>{t("rep.areaUnread",{area:unread})} </span>}
   {fail?.code==="stale_version"&&<Button variant="quiet" icon={RefreshCw} onClick={()=>{setFail(null);report.reload();}}>{t("common.reload")}</Button>}
  </ActionAlert>

  <Section id="rep-head" title={title} aside={<StatusBadge status={x.status}/>}>
   <dl className={styles.facts}>
    {fact("doc.period",periodWords(x.periodStart,x.periodEnd))}
    {fact("doc.revision",t("doc.revisionNo",{n:x.revisionNo??1}))}
    {fact("doc.cutoff",x.cutoffAt?fmtTime(lang,x.cutoffAt):"")}
    {fact("rep.prepared",person(x.preparedBy,x.createdAt))}
    {fact("rep.approvedBy",person(x.approvedBy,x.approvedAt))}
    {x.approvalNote&&fact(x.status==="RETURNED"?"rep.returnNote":"rep.approvalNote",x.approvalNote)}
    {fact("rep.route",x.submissionRoute?t(("route."+x.submissionRoute) as Key):"")}
    {fact("rep.recipient",x.recipient)}
    {fact("rep.receipt",x.receiptRef)}
    {fact("rep.submittedAt",x.submittedAt?fmtTime(lang,x.submittedAt):"")}
    {fact("rep.acknowledgedAt",x.acknowledgedAt?fmtTime(lang,x.acknowledgedAt):"")}
    {fact("rep.printed",x.outputs?.printed==null?t("rep.countUnknown"):timesWords(t,x.outputs.printed))}
    {fact("rep.exported",x.outputs?.exported==null?t("rep.countUnknown"):timesWords(t,x.outputs.exported))}
    {formFact&&<div><dt>{r("form.form")}</dt><dd>{formFact}</dd></div>}
    <div className={styles.wideFact}><dt>{t("rep.sha")}</dt><dd className={styles.digest}>{x.contentSha256||"—"}</dd></div>
   </dl>
   {missingAreas.length>0&&<Alert>{t("rep.savedWithMissing",{areas:missingAreas.map(a=>areaName(t,a)).join(", ")})}</Alert>}
   {form.phase==="failed"&&<Fail failure={form.failure!} onRetry={form.reload} what={r("form.unread")}/>}
   {chosen?.origin==="unavailable"&&form.phase!=="failed"&&<Alert>{r("form.unavailable")}</Alert>}
  </Section>

  <Section id="rep-identity" title={r("facil.title")}>
   <p className={styles.helper}>{r(signed?"facil.signedNote":"facil.currentNote")}</p>
   {!signed&&settings.phase==="failed"&&<Fail failure={settings.failure!} onRetry={settings.reload} what={r("facil.unread")}/>}
   <dl className={styles.facts}>
    {setting("facil.name",identity?.facilityNameOnReports)}
    <div><dt>{r("facil.code")}</dt><dd>{identity?.facilityCode||facilityCode||r(identity?"facil.notConfigured":"facil.unread")}</dd></div>
    {setting("facil.district",identity?.district)}
    {setting("facil.region",identity?.region)}
    {setting("facil.focal",identity?.surveillanceFocalPerson)}
    {counted&&<div><dt>{r("count.label")}</dt><dd>{counted}</dd></div>}
   </dl>
   <h3>{r("sign.heading")}</h3>
   <dl className={styles.facts}>
    {signatures.map(s=><div key={s.role}><dt>{r(s.role==="prepared"?"sign.prepared":s.role==="approved"?"sign.approved":"sign.submitted")}</dt>
     <dd>{s.name?s.name+" · "+(s.title||r(identity?"facil.notConfigured":"facil.unread"))+" · "+fmtTime(lang,s.at):
      r(s.role==="prepared"?"sign.notPrepared":s.role==="approved"?"sign.notApproved":"sign.notSubmitted")}</dd></div>)}
   </dl>
  </Section>

  <Section id="rep-next" title={t("rep.next")}>
   {(x.status==="DRAFT"||x.status==="RETURNED")&&<>
    <p>{t(x.status==="RETURNED"?"rep.returnedExplain":"rep.draftExplain")}</p>
    {prepares&&<div className={styles.rowActions}>
     {x.status==="DRAFT"&&<Button variant="primary" icon={Check} busy={busy} onClick={ready}>{t("rep.markReady")}</Button>}
     <Button variant={x.status==="RETURNED"?"primary":"secondary"} icon={RefreshCw} busy={busy} onClick={refresh}>{t("rep.refresh")}</Button>
    </div>}
   </>}
   {x.status==="READY"&&<>
    <p>{t("rep.independent")}</p>
    {mode==="return"?<div className={styles.inlineForm}>
     <Field label={t("rep.returnNote")} lang={lang} required><textarea rows={3} maxLength={500} value={text} onChange={e=>setText(e.target.value)}/></Field>
     <div className={styles.rowActions}>
      <Button variant="danger" icon={Undo2} busy={busy} disabled={!text.trim()} onClick={giveBack}>{t("rep.return")}</Button>
      <Button variant="quiet" icon={X} onClick={reset}>{t("common.cancel")}</Button>
     </div>
    </div>:approves&&<div className={styles.rowActions}>
     <Button variant="primary" icon={BadgeCheck} busy={busy} onClick={approve}>{t("rep.approve")}</Button>
     <Button icon={Undo2} onClick={()=>{reset();setMode("return");}}>{t("rep.return")}</Button>
    </div>}
   </>}
   {x.status==="APPROVED"&&(mode==="submit"?<div className={styles.inlineForm}>
     <p><strong>{t("rep.submitExplain")}</strong></p>
     <div className="form-section" data-columns={2}>
      <Field label={t("rep.route")} lang={lang} required>
       <select value={route} onChange={e=>setRoute(e.target.value)}>
        <option value="">{t("common.choose")}</option>
        {ROUTES.map(r=><option key={r} value={r}>{t(("route."+r) as Key)}</option>)}
       </select>
      </Field>
      <Field label={t("rep.recipient")} lang={lang} required><input value={recipient} maxLength={160} onChange={e=>setRecipient(e.target.value)}/></Field>
      <Field label={t("rep.receipt")} lang={lang} optional><input value={receipt} maxLength={120} onChange={e=>setReceipt(e.target.value)}/></Field>
     </div>
     <div className={styles.rowActions}>
      <Button variant="primary" icon={Send} busy={busy} disabled={!route||!recipient.trim()} onClick={submit}>{t("rep.recordSubmission")}</Button>
      <Button variant="quiet" icon={X} onClick={reset}>{t("common.cancel")}</Button>
     </div>
    </div>:mode!=="revise"&&<><p>{t("rep.approvedExplain")}</p>{submits&&<div className={styles.rowActions}>
     <Button variant="primary" icon={Send} onClick={()=>{reset();setMode("submit");}}>{t("rep.recordSubmission")}</Button>
    </div>}</>)}
   {x.status==="SUBMITTED"&&(mode==="acknowledge"?<div className={styles.inlineForm}>
     <Field label={t("rep.receipt")} lang={lang} required hint={t("rep.ackHint")}><input value={receipt} maxLength={120} onChange={e=>setReceipt(e.target.value)}/></Field>
     <div className={styles.rowActions}>
      <Button variant="primary" icon={MailCheck} busy={busy} disabled={!receipt.trim()} onClick={acknowledge}>{t("rep.recordAck")}</Button>
      <Button variant="quiet" icon={X} onClick={reset}>{t("common.cancel")}</Button>
     </div>
    </div>:mode!=="revise"&&<><p>{t("rep.submittedExplain")}</p>{submits&&<div className={styles.rowActions}>
     <Button variant="primary" icon={MailCheck} onClick={()=>{reset();setMode("acknowledge");}}>{t("rep.recordAck")}</Button>
    </div>}</>)}
   {x.status==="ACKNOWLEDGED"&&mode!=="revise"&&<p>{t("rep.acknowledgedExplain")}</p>}
   {x.status==="SUPERSEDED"&&<p>{t("rep.supersededExplain")}</p>}
   {SIGNED.has(x.status)&&(mode==="revise"?<div className={styles.inlineForm}>
     <p>{t("rep.reviseExplain")}</p>
     <Field label={t("rep.reviseReason")} lang={lang} required hint={t("rep.reviseHint")} error={text.trim()!==""&&text.trim().length<10?t("rep.reviseShort"):null}>
      <textarea rows={3} maxLength={500} value={text} onChange={e=>setText(e.target.value)}/>
     </Field>
     <div className={styles.rowActions}>
      <Button variant="primary" icon={FilePen} busy={busy} disabled={text.trim().length<10} onClick={revise}>{t("rep.revise")}</Button>
      <Button variant="quiet" icon={X} onClick={reset}>{t("common.cancel")}</Button>
     </div>
    </div>:mode===null&&reopens&&<div className={styles.rowActions}><Button icon={FilePen} onClick={()=>{reset();setMode("revise");}}>{t("rep.revise")}</Button></div>)}
  </Section>

  {(x.revisionNo??1)>1&&<Section id="rep-changes" title={t("rep.changes")}>
   <p><strong>{t("rep.reopenReason")}{t("common.colon")}</strong>{x.reopenReason||"—"}</p>
   {x.changes==null?<p className={styles.helper}>{t("rep.changesUnknown")}</p>:changes.length===0?<p className={styles.quiet}>{t("rep.noChanges")}</p>:<>
    <div className={styles.figureWrap}><table className={styles.figures}>
     <caption>{t("rep.changesCaption",{n:changesTotal})}</caption>
     <thead><tr><th scope="col">{t("fig.indicator")}</th><th scope="col">{t("fig.breakdown")}</th><th scope="col" data-num>{t("rep.before")}</th><th scope="col" data-num>{t("rep.after")}</th></tr></thead>
     <tbody>{changes.map((c,i)=><tr key={i}>
      <th scope="row" data-label={t("fig.indicator")}>{c.indicator}</th>
      <td data-label={t("fig.breakdown")}>{typeof c.breakdown==="string"&&c.breakdown!==""?c.breakdown.replaceAll("=",t("common.colon")).replaceAll("; "," · "):t("fig.total")}</td>
      <td data-label={t("rep.before")} data-num>{figure(c.before)}</td><td data-label={t("rep.after")} data-num>{figure(c.after)}</td>
     </tr>)}</tbody>
    </table></div>
    {changesTotal>changes.length&&<p className={styles.helper}>{t("rep.changesMore",{n:changesTotal-changes.length})}</p>}
   </>}
  </Section>}

  {revisions.length>1&&<Section id="rep-chain" title={t("rep.chain")}>
   <ol className={styles.rowList}>{revisions.map(r=><li key={r.id}>
    <div>{r.id===x.id?<strong aria-current="true">{t("doc.revisionNo",{n:r.revisionNo})} · {t("rep.thisOne")}</strong>:
     <a href={screenHref("M28-S24","?report="+encodeURIComponent(r.id))} onClick={e=>openRevision(e,r.id)}>{t("doc.revisionNo",{n:r.revisionNo})}</a>}
     <span className={styles.helper}>{fmtTime(lang,r.createdAt)}{r.reopenReason?" · "+r.reopenReason:""}</span></div>
    <StatusBadge status={r.status}/>
   </li>)}</ol>
  </Section>}

  <Section id="rep-figures" title={t("rep.stored")}>
   {rows.length===0?<Alert>{t("rep.noStored")}</Alert>:<>
    {formPending&&<Busy/>}
    {rma&&<><RmaNote/><h3>{rma.title}</h3>{formWords&&<p className={styles.helper}>{r("form.preparedOn",{form:formWords})}</p>}
     <div className={styles.rma}><RmaSections rma={rma}/></div><h3>{t("doc.figures")}</h3></>}
    <FigureTable rows={rows} caption={t("rep.storedCaption",{report:title,period:periodWords(x.periodStart,x.periodEnd)})} showArea={new Set(rows.map(r=>r.area)).size>1}/>
    <footer className={styles.tableNote}>
     <span>{t("doc.cutoff")}{t("common.colon")}{x.cutoffAt?fmtTime(lang,x.cutoffAt):t("doc.cutoffUnknown")}</span>
     <span>{t("doc.reference")}{t("common.colon")}<span className={styles.digest}>{shortDigest(rows)}</span></span>
    </footer>
   </>}
  </Section>
  {Array.isArray(x.content?.quality)&&<Section id="rep-quality" title={t("rep.quality")}>
   <ul className={styles.rowList}>{x.content.quality.map(q=><li key={q.area+q.key}>
    <div>{lang==="fr"?q.fr:q.en}<span className={styles.helper}>{areaName(t,q.area)}</span></div>
    <span>{q.count>0?t("att.records",{n:q.count}):t("att.passed")}</span>
   </li>)}</ul>
  </Section>}
  <ReportDhis2 report={x} rma={rma} subjects={subjects}/>
  {rows.length>0&&<Section id="rep-nc" title={t("nc.titleLong")}><NotCapturedList rows={rows} showArea/></Section>}
  </RmaLayout.Provider>
 </>;
}
