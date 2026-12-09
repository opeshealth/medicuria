"use client";
/** Laboratory steps on results: verification and release (M11-S07), critical result acknowledgement (M11-S08), report and amendment (M11-S09). */
import Link from "next/link";
import {useCallback,useEffect,useRef,useState} from "react";
import type {MouseEvent as ReactMouseEvent} from "react";
import {ArrowLeft,BellRing,CalendarPlus,CheckCheck,ClipboardCheck,FileCheck2,FilePen,FileText,FlaskConical,NotebookPen,Pencil,PhoneCall,Pill,Printer,ScanLine,ShieldCheck,Undo2,UserRound,X} from "lucide-react";
import {Badge,CheckField,Field,FormActions,FormError,FormSection,InFrontDialog,Panel,RequiredNote,StateMessage,WorklistTable,WithInFrontConfirm,type Column} from "../dashboards/kit";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {stateLabel} from "../../lib/clinical/server-message";
import {reason,uuid} from "../../lib/clinical-bff";
import {setEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {useStaffNames} from "../notes/use-staff-names";
import {LAB_RESULTS_CHANGED,labPrintPath} from "../../lib/lab/events";
import {takeCriticalNotification} from "./lab-workflow";
import {asCode,plainCode} from "./lab-text";
import {FlagBadge,LabPatient,ListState,OrderList,Retry,StatusBadge,TaskFrame,TaskHeading,TaskLink,rows,s,useLab,useLabList,useOrders,useOrderTask,usePatientLabel,useTestNames,when,words,type LabIcon,type OrderTask,type QueueTab,type Row} from "./lab-kit";
import {PatientLabTask} from "./LabPatientTask";
import css from "./lab-workspace.module.css";

const shownValue=(r:Row)=>s(r.valueNumeric??r.valueText);
const withUnit=(r:Row)=>[shownValue(r),s(r.unit)].filter(Boolean).join(" ");
/**
 * Verified or released results changed. Merged: main's laboratory event (W7-08) plus the owner's billing-queue refresh (3aad95a15), because the
 * billing queues of the owner's design listen to "medicuria:m19-queue-changed" and nothing listens to the laboratory event yet.
 */
function announceLabResults(){window.dispatchEvent(new Event(LAB_RESULTS_CHANGED));window.dispatchEvent(new Event("medicuria:m19-queue-changed"));}
function useResultColumns():Column<Row>[]{
 const {t,lang}=useLab();
 const testNames=useTestNames();
 return [
  {key:"test",label:t.test,render:r=>testNames(r.testCode)},
  {key:"analyte",label:t.analyte,render:r=>plainCode(s(r.analyteCode),lang)},
  {key:"value",label:t.value,render:r=><span className={css.value}>{r.valueKind==="NOT_PERFORMED"?t.kinds.NOT_PERFORMED+": "+plainCode(shownValue(r),lang):withUnit(r)}</span>},
  {key:"range",label:t.range,render:r=>r.referenceLower==null&&r.referenceUpper==null?t.rangeNotSet:s(r.referenceLower??"…")+" – "+s(r.referenceUpper??"…")},
  {key:"flag",label:t.flag,render:r=><FlagBadge code={r.interpretation}/>},
  {key:"source",label:t.source,render:r=>stateLabel(r.sourceSystem||r.source,lang)},
 ];
}

export function Verification(){
 const {t}=useLab();
 const orders=useOrders();
 const task=useOrderTask("M11-S07",true);
 const tabs:QueueTab[]=[{key:"toVerify",label:t.tabs.toVerify,statuses:["PROCESSED"]},{key:"toRelease",label:t.tabs.toRelease,statuses:["VERIFIED"]}];
 if(!task.orderId)return <OrderList id="lab-verify" tabs={tabs} orders={orders} onOpen={order=>void task.open(s(order.orderId))}
  action={order=><button type="button" className={css.secondary} onClick={()=>void task.open(s(order.orderId))}><ClipboardCheck aria-hidden="true"/>{order.status==="VERIFIED"?t.release:t.doVerify}</button>}/>;
 return <PatientLabTask task={task} screen="M11-S07" done={()=>void orders.load()}/>;
}
export function VerificationForm({order,task,done}:{order:Row;task:OrderTask;done:()=>void}){
 const {t,lang,post,busy,confirm}=useLab();
 const testNames=useTestNames(),patient=usePatientLabel(order.patientId),base=useResultColumns();
 const orderId=s(order.orderId);
 const live=task.results.filter(r=>(!task.specimenId||s(r.specimenId)===task.specimenId)&&(r.status==="ENTERED"||r.status==="VERIFIED")),entered=live.filter(r=>r.status==="ENTERED");
 const panels=rows(order.panels);
 const missing=panels.flatMap(p=>words(p.missingAnalytes).map(a=>testNames(p.testCode)+": "+a));
 const complete=panels.length>0&&panels.every(p=>words(p.requiredAnalytes).length>0&&Array.isArray(p.missingAnalytes)&&p.missingAnalytes.length===0);
 const canRelease=order.status==="VERIFIED"&&complete&&!task.results.some(r=>r.status==="ENTERED");
 const [back,setBack]=useState(""),[why,setWhy]=useState(""),[error,setError]=useState("");
 const describe=(r:Row)=>`${testNames(r.testCode)}, ${s(r.analyteCode)}: ${withUnit(r)}`;
 const after=()=>{done();void task.reload();announceLabResults();};
 const verify=async(r:Row)=>{
  if(!await confirm({title:t.verify,message:`${t.verifyConfirm} ${patient} · ${describe(r)}`,confirmLabel:t.verify,tone:"primary"}))return;
  if(await post("results/"+s(r.resultId)+"/verifications",{decision:"VERIFIED"}))after();
 };
 const verifyAll=async()=>{
  if(!await confirm({title:t.verifyAll,message:`${t.verifyAllConfirm} ${patient} · ${entered.map(describe).join(" · ")}`,confirmLabel:t.verifyAll,tone:"primary"}))return;
  for(const r of entered)if(!await post("results/"+s(r.resultId)+"/verifications",{decision:"VERIFIED"}))break;
  after();
 };
 const sendBack=async()=>{
  if(!entered.some(r=>s(r.resultId)===back)||!why.trim()){setError(t.needReturn);return;}
  setError("");
  if(await post("results/"+back+"/verifications",{decision:"RETURNED",note:why.trim()})){setBack("");setWhy("");after();}
 };
 const release=async()=>{
  if(!await confirm({title:t.release,message:`${t.releaseConfirm} ${patient} · ${testNames(order.tests)}`,confirmLabel:t.release,tone:"primary"}))return;
  if(await post("orders/"+orderId+"/report",{})){announceLabResults();done();task.close();}
 };
 const columns:Column<Row>[]=[...base,
  {key:"entered",label:t.enteredAt,render:r=>when(r.enteredAt)},
  {key:"status",label:t.status,render:r=><StatusBadge code={r.status}/>},
  {key:"action",label:t.action,render:r=>r.status==="ENTERED"?<button type="button" className={css.secondary} disabled={busy} onClick={()=>void verify(r)}><ShieldCheck aria-hidden="true"/>{t.verify}</button>:"—"},
 ];
 return <>
  <LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={stateLabel(order.priority,lang)}/>
  <Panel title={t.results} action={entered.length>1?<button type="button" className={css.secondary} disabled={busy} onClick={()=>void verifyAll()}><CheckCheck aria-hidden="true"/>{t.verifyAll}</button>:undefined}>
   {live.length?<WorklistTable caption={t.results} columns={columns} rows={live} rowKey={r=>s(r.resultId)} clinical/>:<StateMessage kind="empty" message={t.notEntered}/>}
   {missing.length>0&&<StateMessage kind="unavailable" title={t.missing} message={missing.join(" · ")} action={<TaskLink screen="M11-S06" context={{order:orderId}} icon={FlaskConical}>{t.doEnter}</TaskLink>}/>}
  </Panel>
  {entered.length>0&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void sendBack();}}>
   <FormSection legend={t.returnSection} columns={2}>
    <Field label={t.returnWhich} lang={lang} required><select id="lv-which" value={back} onChange={e=>setBack(e.target.value)}><option value="">{t.choose}</option>{entered.map(r=><option key={s(r.resultId)} value={s(r.resultId)}>{describe(r)}</option>)}</select></Field>
    <Field label={t.returnReason} lang={lang} required><input id="lv-note" value={why} maxLength={300} onChange={e=>setWhy(e.target.value)}/></Field>
    <FormError message={error}/>
    <div className="form-actions"><button type="submit" className={css.secondary} disabled={busy}><Undo2 aria-hidden="true"/>{t.returnIt}</button></div>
   </FormSection>
  </form>}
  <div className={css.stack}>
   {!canRelease&&<p className={css.helper}>{t.releaseBlocked}</p>}
   <div className={css.rowActions}><button type="button" className={css.primary} disabled={busy||!canRelease} onClick={()=>void release()}><FileCheck2 aria-hidden="true"/>{t.release}</button></div>
  </div>
 </>;
}

/** Links that take this patient to the next clinical step. The receiving page reads the patient once and clears it from the address. */
function PatientNextSteps({patientId,encounterId}:{patientId:string;encounterId?:string}){
 const {t}=useLab();
 const patient=patientId.trim().toLowerCase();
 if(!uuid.test(patient))return null;
 const encounter=encounterId&&uuid.test(encounterId.trim())?encounterId.trim().toLowerCase():"";
 const href=(target:string)=>{const q=new URLSearchParams({patientId:patient});if(encounter)q.set("encounterId",encounter);return screenPath(target)+"?"+q.toString();};
 const carry=(event:ReactMouseEvent)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  setPatientHandoff(patient);if(encounter)setEncounterContext({patient,encounter});
 };
 const items:[string,string,LabIcon][]=[["M05-S01",t.chart,UserRound],["M08-S03",t.prescribe,Pill],["M11-S02",t.orderLab,FlaskConical],["M12-S02",t.orderImaging,ScanLine],["M05-S02",t.writeNote,NotebookPen],["M02-S02",t.schedule,CalendarPlus]];
 return <Panel title={t.followUp}><div className={css.rowActions}>{items.map(([target,label,Icon])=><Link key={target} className={css.secondary} href={href(target)} onClick={carry}><Icon aria-hidden="true"/>{label}</Link>)}</div></Panel>;
}

/** When the overdue check last ran (server scheduler or a person). Unknown is said as unknown, never as "never". */
function useLastSweep(){
 const {get}=useLab();
 const [last,setLast]=useState<{at:string|null}|null|"failed">(null);
 const load=useCallback(async()=>{
  const r=await get<{lastRunAt:string|null}>("critical/sweep/last",true);
  setLast(r&&("lastRunAt" in r)?{at:r.lastRunAt??null}:"failed");
 },[get]);
 useEffect(()=>{void load();},[load]);
 return {last,load};
}
export function Critical(){
 const {t,lang,post,busy,confirm}=useLab();
 const list=useLabList("critical/open","notifications");
 const sweepRun=useLastSweep();
 const testNames=useTestNames();
 const [openId,setOpenId]=useState("");
 useEffect(()=>{const selected=takeCriticalNotification();if(selected)setOpenId(selected);},[]);
 const all=[...(list.rows??[])].sort((a,b)=>s(a.dueAt).localeCompare(s(b.dueAt)));
 const patientName=usePatientNames(all.map(r=>s(r.patientId)));
 const finding=(r:Row)=>[testNames(r.testCode),plainCode(s(r.analyteCode),lang),s(r.value),s(r.unit)].filter(Boolean).join(" ")||"—";
 const late=(r:Row)=>{const due=Date.parse(s(r.dueAt));return Number.isFinite(due)&&due<Date.now();};
 const open=all.find(r=>s(r.notificationId)===openId);
 const sweep=async()=>{
  if(!await confirm({title:t.sweep,message:t.sweepConfirm,confirmLabel:t.sweep,tone:"primary"}))return;
  if(await post("critical/sweep")){void list.load();void sweepRun.load();}
 };
 const last=sweepRun.last;
 const lastLine=last===null?t.loading:last==="failed"?t.sweepUnknown:last.at?t.lastSweep+": "+when(last.at):t.neverSwept;
 if(!list.rows)return <ListState failed={list.failed} reload={()=>void list.load()}/>;
 if(open)return <div className={css.stack}>
  <TaskHeading>{patientName(open.patientId)+" · "+finding(open)}</TaskHeading>
  <div><button type="button" className={css.quiet} onClick={()=>setOpenId("")}><ArrowLeft aria-hidden="true"/>{t.backToList}</button></div>
  <CriticalForm key={openId} row={open} finding={finding(open)} done={()=>{setOpenId("");void list.load();}} reload={()=>void list.load()}/>
 </div>;
 const columns:Column<Row>[]=[
  {key:"patient",label:t.patient,render:r=>patientName(r.patientId)},
  {key:"finding",label:t.finding,render:r=><span className={css.value}>{finding(r)}</span>},
  {key:"flag",label:t.flag,render:r=><FlagBadge code={r.interpretation}/>},
  {key:"due",label:t.due,render:r=><>{when(r.dueAt)} {late(r)&&<Badge tone="urgent">{t.overdue}</Badge>}</>},
  {key:"attempts",label:t.attempts,numeric:true,render:r=>s(r.attempts)||"0"},
  {key:"escalated",label:t.escalated,render:r=>r.escalatedAt?when(r.escalatedAt):t.notEscalated},
  {key:"action",label:t.action,render:r=><button type="button" className="button-open" onClick={()=>setOpenId(s(r.notificationId))}><PhoneCall aria-hidden="true"/>{t.open}</button>},
 ];
 return <Panel title={t.critical} tone={all.length?"urgent":undefined} description={t.notify}
  action={<button type="button" className={css.secondary} disabled={busy||!all.some(late)} onClick={()=>void sweep()}><BellRing aria-hidden="true"/>{t.sweep}</button>}>
  {list.failed&&<StateMessage kind="unavailable" message={t.refreshFailed} action={<Retry onClick={()=>void list.load()}/>}/>}
  {all.length?<WorklistTable caption={t.critical} columns={columns} rows={all} rowKey={r=>s(r.notificationId)} rowTone={r=>late(r)?"urgent":undefined} clinical/>
   :<StateMessage kind="empty" message={t.nothingWaiting}/>}
  <p className={css.helper}>{t.noTimeout}</p>
  <p className={css.helper} role="status">{t.sweepAuto} {lastLine}</p>
 </Panel>;
}
function CriticalForm({row,finding,done,reload}:{row:Row;finding:string;done:()=>void;reload:()=>void}){
 const {t,lang,post,busy,confirm}=useLab();
 const patient=usePatientLabel(row.patientId),id=s(row.notificationId);
 const [how,setHow]=useState(""),[outcome,setOutcome]=useState(""),[reached,setReached]=useState(""),[readBack,setReadBack]=useState(false),[note,setNote]=useState("");
 // A call that reached someone names the clinician who took the result (AC-05), from the facility's practitioner register.
 const staff=useStaffNames();
 const [errors,setErrors]=useState<{attempt?:string;ack?:string}>({});
 const attempt=async()=>{
  const methodCode=how,outcomeCode=outcome;
  if(!(methodCode in t.attemptMethods)||!(outcomeCode in t.attemptOutcomes)){setErrors({attempt:t.needAttempt});return;}
  if(outcomeCode==="REACHED"&&!reached){setErrors({attempt:t.needReceiver});return;}
  setErrors({});
  if(await post("critical/"+id+"/attempts",{methodCode,outcomeCode,...(outcomeCode==="REACHED"?{reachedStaffId:reached}:{})})){setHow("");setOutcome("");setReached("");reload();}
 };
 const acknowledge=async()=>{
  if(!readBack){setErrors({ack:t.needReadback});return;}
  setErrors({});
  if(!await confirm({title:t.ack,message:`${t.ackConfirm} ${patient} · ${finding}`,confirmLabel:t.ack,tone:"primary"}))return;
  if(await post("critical/"+id+"/acknowledge",{readBackConfirmed:true,...(note.trim()?{note:note.trim()}:{})}))done();
 };
 return <>
  <LabPatient patientId={row.patientId} detail={finding} place={t.due+" "+when(row.dueAt)}/>
  <dl className={css.facts}>
   <div><dt>{t.finding}</dt><dd className={css.value}>{finding}</dd></div>
   <div><dt>{t.flag}</dt><dd><FlagBadge code={row.interpretation}/></dd></div>
   <div><dt>{t.status}</dt><dd><StatusBadge code={row.status}/></dd></div>
   <div><dt>{t.attempts}</dt><dd>{s(row.attempts)||"0"}</dd></div>
  </dl>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void acknowledge();}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={t.ackSection} note={t.noTimeout}>
    <CheckField id="lk-rb" lang={lang} required label={t.readbackOk} checked={readBack} onChange={setReadBack} error={errors.ack}/>
    <Field label={t.ackNote} lang={lang}><input id="lk-n" value={note} maxLength={300} onChange={e=>setNote(e.target.value)}/></Field>
   </FormSection>
   <FormActions primary={t.ack} primaryClassName={css.primary} icon={<CheckCheck aria-hidden="true"/>} busy={busy}/>
  </form>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void attempt();}}>
   <FormSection legend={t.attemptSection} columns={2} note={t.notify}>
    <Field label={t.attemptHow} lang={lang} required><select id="lk-m" value={how} onChange={e=>setHow(e.target.value)}><option value="">{t.choose}</option>{Object.entries(t.attemptMethods).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></Field>
    <Field label={t.attemptOutcome} lang={lang} required><select id="lk-o" value={outcome} onChange={e=>{setOutcome(e.target.value);if(e.target.value!=="REACHED")setReached("");}}><option value="">{t.choose}</option>{Object.entries(t.attemptOutcomes).map(([code,label])=><option key={code} value={code}>{label}</option>)}</select></Field>
    {outcome==="REACHED"&&<Field label={t.receiver} lang={lang} required wide hint={staff.state==="unavailable"?t.receiverUnavailable:undefined}>
     <select id="lk-who" value={reached} disabled={staff.state!=="ok"} onChange={e=>setReached(e.target.value)}><option value="">{staff.state==="loading"?t.loadingStaff:t.choose}</option>
      {staff.people.map(p=><option key={p.practitionerId} value={p.practitionerId.toLowerCase()}>{p.displayName}</option>)}</select></Field>}
    <FormError message={errors.attempt}/>
    <div className="form-actions"><button type="submit" className={css.secondary} disabled={busy}><PhoneCall aria-hidden="true"/>{t.attempt}</button></div>
   </FormSection>
  </form>
  <PatientNextSteps patientId={s(row.patientId)} encounterId={s(row.encounterId)}/>
 </>;
}

export function ReportScreen(){
 const {t}=useLab();
 const orders=useOrders();
 const task=useOrderTask("M11-S09",true);
 const {open}=task;
 const askedRef=useRef("");
 // A report opened from the patient chart arrives with its order in the address. Kept in a ref so a development double mount still opens it.
 useEffect(()=>{
  const query=new URLSearchParams(window.location.search),asked=(query.get("order")??"").trim().toLowerCase()||askedRef.current;
  askedRef.current=asked;
  // The order reference is taken out of the address at once, so it does not stay in history or in a shared link.
  if(query.has("order")){
   query.delete("order");
   const rest=query.toString();
   try{window.history.replaceState(window.history.state,"",window.location.pathname+(rest?"?"+rest:"")+window.location.hash);}catch{/* the address stays as it is */}
  }
  if(uuid.test(asked))void open(asked);
 },[open]);
 const tabs:QueueTab[]=[{key:"verified",label:t.tabs.verified,statuses:["VERIFIED"]}];
 if(!task.orderId)return <OrderList id="lab-reports" tabs={tabs} orders={orders}
  action={order=><button type="button" className={css.secondary} onClick={()=>void task.open(s(order.orderId))}><FileText aria-hidden="true"/>{t.doReport}</button>}/>;
 return <TaskFrame task={task}>{order=><ReportForm key={task.orderId} order={order} task={task}/>}</TaskFrame>;
}
function ReportForm({order,task}:{order:Row;task:OrderTask}){
 const {t,lang,get,post,busy,confirm}=useLab();
 const testNames=useTestNames(),patient=usePatientLabel(order.patientId),base=useResultColumns();
 const orderId=s(order.orderId),verified=task.results.filter(r=>r.status==="VERIFIED");
 const [reports,setReports]=useState<Row[]|null>(null),[reportsFailed,setReportsFailed]=useState(false);
 const loadReports=useCallback(async()=>{
  const r=await get<{reports:Row[]}>("orders/"+orderId+"/reports");
  if(r&&Array.isArray(r.reports)){setReports(r.reports);setReportsFailed(false);}else setReportsFailed(true);
 },[get,orderId]);
 useEffect(()=>{void loadReports();},[loadReports]);
 const latest=reports?.length?reports[reports.length-1]:null;
 const [fixId,setFixId]=useState(""),[value,setValue]=useState(""),[unit,setUnit]=useState(""),[why,setWhy]=useState(""),[fixError,setFixError]=useState("");
 const [amendWhy,setAmendWhy]=useState(""),[amendNote,setAmendNote]=useState(""),[amendError,setAmendError]=useState("");
 const [signNote,setSignNote]=useState("");
 const staffNames=useStaffNames();
 const staffName=(id:unknown)=>staffNames.people.find(p=>p.practitionerId.toLowerCase()===s(id).toLowerCase())?.displayName??"";
 const signedOff=latest&&s(latest.acknowledgedAt)?latest:null;
 const fixing=verified.find(r=>s(r.resultId)===fixId);
 const startFix=(r:Row)=>{setFixId(s(r.resultId));setValue("");setUnit(s(r.unit));setWhy("");setFixError("");};
 const after=()=>{void task.reload();void loadReports();};
 // From inside the correction dialog: its own question bar answers, so no second modal stacks on it.
 const saveFix=async(ask:typeof confirm)=>{
  const code=asCode(why);
  if(!fixing)return;
  if(!value.trim()){setFixError(t.needValue);return;}
  if(fixing.valueKind==="QUANTITY"&&!unit.trim()){setFixError(t.needUnit);return;}
  if(!reason.test(code)){setFixError(t.needReason);return;}
  setFixError("");
  const shown=`${testNames(fixing.testCode)}, ${s(fixing.analyteCode)}: ${withUnit(fixing)} → ${[value.trim(),fixing.valueKind==="QUANTITY"?unit.trim():""].filter(Boolean).join(" ")}`;
  if(!await ask({title:t.correctSection,message:`${t.correctConfirm} ${patient} · ${shown}`,confirmLabel:t.saveCorrection,tone:"primary"}))return;
  // A correction keeps the time and the method of the first measurement.
  if(await post("results/"+fixId+"/amendments",{reasonCode:code,testCode:s(fixing.testCode),analyteCode:s(fixing.analyteCode),valueKind:s(fixing.valueKind),value:value.trim(),
   observedAt:fixing.observedAt?s(fixing.observedAt):new Date().toISOString(),...(fixing.methodCode?{methodCode:s(fixing.methodCode)}:{}),...(fixing.valueKind==="QUANTITY"?{unit:unit.trim()}:{})})){setFixId("");after();}
 };
 const amend=async()=>{
  const code=asCode(amendWhy);
  if(!latest)return;
  if(!reason.test(code)){setAmendError(t.needReason);return;}
  setAmendError("");
  if(!await confirm({title:t.amendSection,message:`${t.amendConfirm} ${patient} · ${testNames(order.tests)} · ${amendWhy.trim()}`,confirmLabel:t.amendReport,tone:"primary"}))return;
  if(await post("reports/"+s(latest.reportId)+"/amendments",{reasonCode:code,...(amendNote.trim()?{note:amendNote.trim()}:{})})){setAmendWhy("");setAmendNote("");after();}
 };
 const patientId=s(order.patientId).trim().toLowerCase();
 const encounterId=s(order.encounterId).trim().toLowerCase();
 const hasPatient=uuid.test(patientId);
 const clinicalHref=(target:string,extra?:Record<string,string>)=>{
  const q=new URLSearchParams();
  if(hasPatient)q.set("patientId",patientId);
  if(uuid.test(encounterId))q.set("encounterId",encounterId);
  if(extra)Object.entries(extra).forEach(([k,v])=>q.set(k,v));
  const qs=q.toString();
  return screenPath(target)+(qs?"?"+qs:"");
 };
 const carryClinical=(event:ReactMouseEvent)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(hasPatient)setPatientHandoff(patientId);
  if(hasPatient&&uuid.test(encounterId))setEncounterContext({patient:patientId,encounter:encounterId});
 };
 // Closed-loop sign-off is saved by the laboratory service against the latest released report version; until the service confirms, nothing says "signed off".
 const signOff=async()=>{
  if(!latest||signedOff)return;
  if(signNote.trim().length>300)return;
  if(!await confirm({title:t.signOff,message:`${t.signOffConfirm} ${patient} · ${testNames(order.tests)} · ${t.version} ${s(latest.reportVersion)}`,confirmLabel:t.signOff,tone:"primary"}))return;
  if(await post("reports/"+s(latest.reportId)+"/acknowledge",signNote.trim()?{note:signNote.trim()}:{})){setSignNote("");void loadReports();}
 };
 const signedLine=signedOff?`${t.signedOff} · ${t.version} ${s(signedOff.reportVersion)} · ${when(signedOff.acknowledgedAt)}${staffName(signedOff.acknowledgedBy)?" · "+t.signedOffBy+" "+staffName(signedOff.acknowledgedBy):""}`:"";
 const printHref=labPrintPath(orderId);
 const resultColumns:Column<Row>[]=[...base,
  {key:"verified",label:t.verifiedAt,render:r=>when(r.verifiedAt)},
  {key:"action",label:t.action,render:r=><button type="button" className={css.secondary} aria-pressed={fixId===s(r.resultId)} onClick={()=>startFix(r)}><Pencil aria-hidden="true"/>{t.correct}</button>},
 ];
 return <>
  <LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={stateLabel(order.priority,lang)}/>
  {/* Owner's "Doctor Closed-Loop Result Actions" panel (7-8 Dec): title, intro, one action row with retest, prescribe, chart, note and print.
      Merged from main: the sign-off is recorded by the laboratory service against the latest released report version (with an optional note);
      "Signed off" shows only after the service confirms, and printing opens the bound hospital form P04. */}
  <Panel title={lang==="fr"?"Décision clinique sur le résultat":"Doctor Closed-Loop Result Actions"}
   description={signedOff?signedLine:(lang==="fr"?"Validez la lecture du résultat puis prescrivez, demandez un contrôle ou ouvrez le dossier du patient en un clic.":"Sign off on this result and act immediately — order a retest, prescribe treatment, or return to the patient chart.")+" "+t.signOffIntro}
   action={signedOff?<Badge tone="good">{t.signedOff} · {when(signedOff.acknowledgedAt)}</Badge>:latest?<Badge tone="warning">{t.notSignedOff}</Badge>:undefined}>
   {signedOff?null
    :!reports?<ListState failed={reportsFailed} reload={()=>void loadReports()}/>
    :!latest?<StateMessage kind="empty" message={t.signOffNeedsReport}/>
    :<form id="lr-sign-form" className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void signOff();}}>
     <Field label={t.signOffNote} lang={lang}><input id="lr-sign-note" value={signNote} maxLength={300} onChange={e=>setSignNote(e.target.value)}/></Field>
    </form>}
   <div className={css.rowActions} data-doctor-result-actions="true">
    {latest&&!signedOff&&<button type="submit" form="lr-sign-form" className={css.primary} disabled={busy}><CheckCheck aria-hidden="true"/>{lang==="fr"?"Acquitter et valider":"Acknowledge & Sign Off"}</button>}
    {hasPatient&&<>
     <Link className={css.secondary} href={clinicalHref("M11-S02",{retest:"1"})} onClick={carryClinical}><FlaskConical aria-hidden="true"/>{t.retest}</Link>
     <Link className={css.secondary} href={clinicalHref("M08-S03")} onClick={carryClinical}><Pill aria-hidden="true"/>{t.prescribeResult}</Link>
     <Link className={css.secondary} href={clinicalHref("M05-S01")} onClick={carryClinical}><UserRound aria-hidden="true"/>{t.openChart}</Link>
     <Link className={css.secondary} href={clinicalHref("M05-S02")} onClick={carryClinical}><NotebookPen aria-hidden="true"/>{lang==="fr"?"Rédiger une note":"Write Note"}</Link>
    </>}
    {printHref&&reports?.length?<a className={css.secondary} href={printHref} target="_blank" rel="noopener" title={t.printOpens}><Printer aria-hidden="true"/>{t.printReport}</a>:null}
   </div>
  </Panel>
  <Panel title={t.reports} description={t.original} action={reports?.length?<a className={css.secondary} href={printHref} target="_blank" rel="noopener" title={t.printOpens}><Printer aria-hidden="true"/>{t.printReport}</a>:undefined}>
   {!reports?<ListState failed={reportsFailed} reload={()=>void loadReports()}/>:!reports.length?<StateMessage kind="empty" message={t.noReports}/>
    :<WorklistTable caption={t.reports} rows={reports} rowKey={r=>s(r.reportId)||s(r.reportVersion)} columns={[
      {key:"version",label:t.version,numeric:true,render:r=>s(r.reportVersion)},
      {key:"released",label:t.released,render:r=>when(r.releasedAt)},
      {key:"reason",label:t.reason,render:r=>plainCode(s(r.amendmentReasonCode),lang)||"—"},
      {key:"note",label:t.note,render:r=>s(r.amendmentNote)||"—"},
      {key:"count",label:t.resultCount,numeric:true,render:r=>Array.isArray(r.resultIds)?String(r.resultIds.length):"—"}]}/>}
  </Panel>
  <Panel title={t.verifiedResults}>
   {verified.length?<WorklistTable caption={t.verifiedResults} columns={resultColumns} rows={verified} rowKey={r=>s(r.resultId)} clinical/>:<StateMessage kind="empty" message={t.nothingWaiting}/>}
  </Panel>
  {/* The correction opens in front of the result list and names the patient, since it covers the page's patient banner. */}
  <InFrontDialog open={Boolean(fixing)} onClose={()=>setFixId("")} lang={lang} busy={busy} icon={FilePen}
   title={fixing?`${t.correctSection}: ${testNames(fixing.testCode)}, ${s(fixing.analyteCode)}`:t.correctSection}
   patient={{name:patient,detail:fixing?withUnit(fixing):undefined}}>
  {fixing&&<WithInFrontConfirm>{inFront=><form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void saveFix(inFront??confirm);}}>
   <RequiredNote lang={lang}/>
   <FormSection legend={`${t.correctSection}: ${testNames(fixing.testCode)}, ${s(fixing.analyteCode)} (${withUnit(fixing)})`} columns={2}>
    <Field label={t.newValue} lang={lang} required><input id="lm-val" value={value} autoComplete="off" spellCheck={false} onChange={e=>setValue(e.target.value)}/></Field>
    {fixing.valueKind==="QUANTITY"&&<Field label={t.unit} lang={lang} required><input id="lm-unit" value={unit} maxLength={64} autoComplete="off" spellCheck={false} onChange={e=>setUnit(e.target.value)}/></Field>}
    <Field label={t.correctionReason} lang={lang} required hint={t.reasonHint}><input id="lm-rs" value={why} maxLength={64} autoComplete="off" onChange={e=>setWhy(e.target.value)}/></Field>
   </FormSection>
   <FormError message={fixError}/>
   <FormActions primary={t.saveCorrection} primaryClassName={css.primary} icon={<FilePen aria-hidden="true"/>} busy={busy}
    secondary={<button type="button" className={css.quiet} onClick={()=>setFixId("")}><X aria-hidden="true"/>{t.cancelCorrection}</button>}/>
  </form>}</WithInFrontConfirm>}
  </InFrontDialog>
  {latest&&<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void amend();}}>
   <FormSection legend={t.amendSection} columns={2}>
    <Field label={t.amendReason} lang={lang} required hint={t.reasonHint}><input id="lm-why" value={amendWhy} maxLength={64} autoComplete="off" onChange={e=>setAmendWhy(e.target.value)}/></Field>
    <Field label={t.amendNote} lang={lang}><input id="lm-note" value={amendNote} maxLength={300} onChange={e=>setAmendNote(e.target.value)}/></Field>
    <FormError message={amendError}/>
    <div className="form-actions"><button type="submit" className={css.secondary} disabled={busy}><FilePen aria-hidden="true"/>{t.amendReport}</button></div>
   </FormSection>
  </form>}
  <PatientNextSteps patientId={s(order.patientId)} encounterId={s(order.encounterId)}/>
 </>;
}
