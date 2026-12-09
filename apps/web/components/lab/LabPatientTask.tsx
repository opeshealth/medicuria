"use client";
/**
 * The patient's laboratory page (owner request 2026-12-09: "click on any patient to collect sample and call them, that page should auto open ... not
 * that anytime they will be looking for a patient"). A queue row opens the order in place; this frame shows the patient, the call, the steps, and the
 * form of the step the order is at. After each saved step the order is read again and the next step appears here, with no search.
 * Nothing is decided here: the laboratory service keeps every rule, including the second person for receipt and for verification.
 */
import {ArrowLeft,Check,ClipboardCheck,FlaskConical,PackageCheck,PhoneCall,PhoneMissed,TestTube} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {stateLabel} from "../../lib/clinical/server-message";
import {canCallPatient,labStepFor,type LabStep,type LabTask} from "./lab-workflow";
import {plainCode} from "./lab-text";
import {LabPatient,Retry,TaskHeading,rows,s,useLab,usePatientLabel,useTestNames,when,type LabIcon,type OrderTask,type Row} from "./lab-kit";
import {CollectionForm,EntryForm,ReceiptForm} from "./LabSpecimenSteps";
import {VerificationForm} from "./LabResultSteps";
import css from "./lab-workspace.module.css";

const STEPS:[string,LabIcon,"stepCollect"|"stepReceive"|"stepEnter"|"stepVerify"][]=[["collect",TestTube,"stepCollect"],["receive",PackageCheck,"stepReceive"],["enter",FlaskConical,"stepEnter"],["verify",ClipboardCheck,"stepVerify"]];
const RANK:Record<LabStep,number>={accept:-1,collect:0,awaitReceipt:1,receive:1,enter:2,awaitVerify:3,verify:3,release:4,closed:4};

/** Where the order stands among collect, receive, results and verify. Words and a tick, never colour alone. */
function StepBar({step}:{step:LabStep}){
 const {t}=useLab();
 const here=RANK[step];
 return <ol className={css.stepBar} aria-label={t.steps}>{STEPS.map(([key,Icon,label],i)=>
  <li key={key} aria-current={i===here?"step":undefined} data-done={i<here||undefined}>{i<here?<Check aria-hidden="true"/>:<Icon aria-hidden="true"/>}{t[label]}</li>)}</ol>;
}

/** Call the patient to the collection point and record whether they answered. Shown only while a specimen is awaited and the service records calls. */
function CallPatient({order,reload}:{order:Row;reload:()=>void}){
 const {t,lang,post,busy}=useLab();
 if(!canCallPatient(order))return null;
 const outcome=s(order.lastCallOutcome),by=s(order.lastCalledByName);
 const last=order.lastCalledAt?[t.lastCall+": "+when(order.lastCalledAt),outcome==="NO_ANSWER"?t.callNoAnswerDone:outcome==="CALLED"?t.callCalled:stateLabel(outcome,lang),by].filter(Boolean).join(" · "):t.neverCalled;
 const call=async(callOutcome:"CALLED"|"NO_ANSWER")=>{
  if(await post("orders/"+s(order.orderId)+"/call",{callOutcome,...(Number.isSafeInteger(order.version)?{expectedVersion:order.version as number}:{})}))reload();
 };
 return <div className={css.callBar}>
  <p role="status">{last}<span className={css.waited}>{t.callNote}</span></p>
  <button type="button" className={css.secondary} disabled={busy} onClick={()=>void call("CALLED")}><PhoneCall aria-hidden="true"/>{t.callPatient}</button>
  {!!order.lastCalledAt&&<button type="button" className={css.quiet} disabled={busy} onClick={()=>void call("NO_ANSWER")}><PhoneMissed aria-hidden="true"/>{t.callNoAnswer}</button>}
 </div>;
}

/** Specimens the reader collected, by the order's own sample type and the time, while they wait for a second person's receipt. */
function AwaitingReceipt({order}:{order:Row}){
 const {t,lang}=useLab();
 const mine=rows(order.specimens).filter(x=>x.status==="COLLECTED");
 return <StateMessage kind="empty" title={t.awaitReceiptTitle} message={[t.awaitReceipt,...mine.map(x=>[plainCode(s(x.specimenTypeCode),lang),s(x.accessionNo),t.collectedAtLabel+" "+when(x.collectedAt)].filter(Boolean).join(" · "))].join(" ")}/>;
}

function AcceptOrder({order,reload}:{order:Row;reload:()=>void}){
 const {t,post,busy}=useLab();
 const accept=async()=>{if(await post("orders/"+s(order.orderId)+"/accept",{...(Number.isSafeInteger(order.version)?{expectedVersion:order.version as number}:{})}))reload();};
 return <StateMessage kind="empty" message={t.orderRequested} action={<button type="button" className={css.secondary} disabled={busy} onClick={()=>void accept()}><Check aria-hidden="true"/>{t.accept}</button>}/>;
}

/**
 * `screen`: the step screen that opened the order. The result screens keep their own form for the steps around them (entry on M11-S06,
 * verification and release on M11-S07); every other step, and every step on the other screens, follows the order.
 */
export function PatientLabTask({task,done,screen}:{task:OrderTask;done:()=>void;screen?:LabTask}){
 const {t,lang}=useLab();
 const staff=useCurrentStaff();
 const testNames=useTestNames();
 const order=task.order;
 const step=order?labStepFor(order,task.results,staff):"closed";
 const reload=()=>{done();void task.reload();};
 const patient=usePatientLabel(order?.patientId);
 const banner=order?<LabPatient patientId={order.patientId} detail={testNames(order.tests)} place={stateLabel(order.priority,lang)}/>:null;
 const form=(()=>{
  if(!order)return null;
  const key=task.orderId+"|"+step;
  const entry=<EntryForm key={key} order={order} task={task} done={done}/>,verification=<VerificationForm key={key} order={order} task={task} done={done}/>;
  const verifyNote=step==="awaitVerify"?<StateMessage kind="empty" title={t.awaitVerifyTitle} message={t.awaitVerify}/>:null;
  if(screen==="M11-S06"&&(step==="enter"||step==="verify"||step==="awaitVerify"))return <>{verifyNote}{entry}</>;
  if(screen==="M11-S07"&&(step==="enter"||step==="verify"||step==="awaitVerify"||step==="release"))return <>{verifyNote}{verification}</>;
  switch(step){
   case "accept":return <>{banner}<AcceptOrder order={order} reload={reload}/></>;
   case "collect":return <CollectionForm key={key} order={order} task={task} done={done}/>;
   case "awaitReceipt":return <>{banner}<AwaitingReceipt order={order}/></>;
   case "receive":return <ReceiptForm key={key} order={order} task={task} done={done}/>;
   case "enter":return entry;
   case "awaitVerify":return <>{verifyNote}{entry}</>;
   case "verify":case "release":return verification;
   default:return <>{banner}<StateMessage kind="empty" message={t.orderClosed}/></>;
  }
 })();
 return <div className={css.stack} data-lab-step={step}>
  <TaskHeading>{order?patient+" · "+testNames(order.tests):t.loading}</TaskHeading>
  <div><button type="button" className={css.quiet} onClick={task.close}><ArrowLeft aria-hidden="true"/>{t.backToQueue}</button></div>
  {task.failed?<StateMessage kind="error" message={t.orderFailed} action={<Retry onClick={()=>void task.reload()}/>}/>
   :!order?<StateMessage kind="loading" message={t.loading}/>:<>
    <StepBar step={step}/>
    <CallPatient order={order} reload={reload}/>
    {form}
   </>}
 </div>;
}
