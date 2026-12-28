"use client";
/**
 * The nurse's assigned tasks (M10, V496) for the nurse home and the "My tasks" list: each open task shows who it is for (a patient or
 * the whole ward), the instructions, the due time and the priority, with Accept, Done and Not done (reason from the governed nursing
 * reason list, optional note). 48px bedside buttons. "Saved" is shown only after the server confirms; one command id per intent.
 * The server checks that the nurse is the assignee and, where the hospital asks for it (V1455), on a published shift; a refusal is shown in plain words.
 */
import {useEffect,useRef,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {Ban,Building2,CalendarClock,Check,CircleCheck,RefreshCw,TriangleAlert,UserRound} from "lucide-react";
import {InFrontDialog,Field,StateMessage} from "../dashboards/kit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile,showTime} from "../../lib/facility-profile";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {NURSING_REASONS} from "../../lib/nursing/reason-codes";
import {TEXT,commandIds,isId,nurseActions,priorityLabel,refusal,taskProgress} from "../../lib/nursing/task-direction";
import {patientLabel,usePatientIdentities} from "../shared-pickers/pickers";
import styles from "./task-direction.module.css";

type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";

/** The signed-in nurse's own tasks: accept, record as done, or not done with a reason. Each step keeps its command id until the service confirms. */
export function MyNursingTasks({heading=true,limit=50,onChanged}:{
 heading?:boolean;
 /** How many tasks to read (1..100); the list is ordered by due time. */
 limit?:number;
 /** Called after any confirmed save, so a host (nurse home counts) can refresh. */
 onChanged?:()=>void;
}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const t=TEXT[lang];
 const cmds=useRef(commandIds(uuidV4)).current;
 const [tick,setTick]=useState(0);
 const [list,setList]=useState<{rows:Json[]|null;error:string}>({rows:null,error:""});
 const rowsNow=useRef<Json[]|null>(null);rowsNow.current=list.rows; // a failed read keeps the tasks shown
 const [busy,setBusy]=useState("");
 const [notice,setNotice]=useState("");
 const [error,setError]=useState("");
 const [notDone,setNotDone]=useState<{task:Json;reason:string;note:string;error:string;busy:boolean}|null>(null);
 const say=(code:string)=>refusal(code,lang,serverMessage);
 useEffect(()=>{let live=true;
  void nursingCall("GET","my-tasks",undefined,"limit="+Math.min(100,Math.max(1,limit))).then(r=>{if(!live)return;const v=r.ok?r.data.tasks:null;
   setList(Array.isArray(v)?{rows:v.filter(x=>x&&typeof x==="object") as Json[],error:""}:{rows:rowsNow.current,error:r.ok?"invalid_response":r.error});});
  return()=>{live=false;};},[tick,limit]);
 useAutoRefresh(()=>setTick(n=>n+1),!busy&&!notDone);
 const who=usePatientIdentities((list.rows??[]).map(x=>str(x.patientId)).filter(isId));

 const act=async(kind:"accept"|"perform",task:Json)=>{
  const inputs={task:str(task.taskId),version:task.version};
  setBusy(kind+str(task.taskId));setError("");setNotice("");
  const r=await nursingCall("POST","tasks/"+str(task.taskId).toLowerCase()+"/"+kind,{commandId:cmds.id(kind,inputs),expectedVersion:Number(task.version)});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,say(r.error)));if(r.error==="version_conflict")setTick(n=>n+1);return;}
  cmds.done(kind,inputs);setNotice(kind==="accept"?t.accepted:t.recordedDone);setTick(n=>n+1);onChanged?.();
 };
 const recordNotDone=async()=>{
  if(!notDone)return;
  if(!NURSING_REASONS.task.some(r=>r.code===notDone.reason)){setNotDone({...notDone,error:t.reasonFirst});return;}
  const task=notDone.task;const note=notDone.note.trim();
  const inputs={task:str(task.taskId),version:task.version,reason:notDone.reason,note};
  setNotDone({...notDone,busy:true,error:""});
  const r=await nursingCall("POST","tasks/"+str(task.taskId).toLowerCase()+"/not-done",{commandId:cmds.id("not-done",inputs),expectedVersion:Number(task.version),reasonCode:notDone.reason,...(note?{note}:{})});
  if(!r.ok){setNotDone(x=>x&&{...x,busy:false,error:refusedWith(t.refused,r.error,say(r.error))});if(r.error==="version_conflict")setTick(n=>n+1);return;}
  cmds.done("not-done",inputs);setNotDone(null);setNotice(t.recordedNotDone);setTick(n=>n+1);onChanged?.();
 };

 return <section className={styles.section} aria-labelledby="mt-heading">
  <div className={styles.head}>
   {heading?<h2 id="mt-heading">{t.myTasks}</h2>:<span id="mt-heading" hidden>{t.myTasks}</span>}
   <button type="button" className={styles.button} onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button>
  </div>
  <p className={styles.notice} role="status" aria-live="polite">{notice}</p>
  {error&&<p className={styles.alert} role="alert">{error}</p>}
  {list.rows===null&&!list.error&&<StateMessage kind="loading" message={t.loading}/>}
  {list.error&&<div className={styles.actions}><StateMessage kind={list.error==="permission_denied"?"denied":"unavailable"} message={t.readFailed+" "+say(list.error)}/><button type="button" className={styles.button} onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}
  {list.rows&&!list.rows.length&&<StateMessage kind="empty" message={t.noMyTasks}/>}
  {list.rows&&list.rows.length>0&&<ul className={styles.list}>{list.rows.map(task=>{
   const can=nurseActions(task,null);const p=taskProgress(task);const overdue=task.overdue===true;const id=str(task.taskId);
   return <li key={id} className={styles.card} data-overdue={overdue||undefined}>
    <div className={styles.title}>{str(task.categoryDisplay)} — {str(task.description)}
     <span className={styles.badge} data-tone={p==="accepted"?undefined:"warning"}>{t.progress[p]}</span>
     {overdue&&<span className={styles.badge} data-tone="danger"><TriangleAlert aria-hidden="true"/>{t.overdue}</span>}</div>
    <p className={styles.meta}>
     <span>{isId(task.patientId)?<><UserRound aria-hidden="true"/>{patientLabel(who[str(task.patientId)],lang)}</>:<><Building2 aria-hidden="true"/>{t.wardLevel}</>}</span>
     <span><CalendarClock aria-hidden="true"/>{t.due}: {str(task.dueAt)?showTime(str(task.dueAt)):"—"}</span>
     <span>{t.priority}: {priorityLabel(str(task.priority),lang)}</span>
    </p>
    {str(task.instructions)&&<p className={styles.instructions}><strong>{t.instructionsShown}: </strong>{str(task.instructions)}</p>}
    <div className={styles.actions}>
     {can.accept&&<button type="button" className={`${styles.button} ${styles.bedside} ${styles.primary}`} disabled={!!busy} aria-busy={busy==="accept"+id||undefined} onClick={()=>void act("accept",task)}><Check aria-hidden="true"/>{busy==="accept"+id?t.saving:t.accept}</button>}
     {can.done&&<button type="button" className={`${styles.button} ${styles.bedside}${can.accept?"":" "+styles.primary}`} disabled={!!busy} aria-busy={busy==="perform"+id||undefined} onClick={()=>void act("perform",task)}><CircleCheck aria-hidden="true"/>{busy==="perform"+id?t.saving:t.done}</button>}
     {can.notDone&&<button type="button" className={`${styles.button} ${styles.bedside}`} disabled={!!busy} onClick={()=>setNotDone({task,reason:"",note:"",error:"",busy:false})}><Ban aria-hidden="true"/>{t.notDone}</button>}
    </div>
   </li>;})}</ul>}

  <InFrontDialog open={notDone!==null} onClose={()=>setNotDone(null)} title={t.notDoneTitle} icon={Ban} lang={lang} busy={notDone?.busy} size="simple"
   patient={notDone&&isId(notDone.task.patientId)?{name:patientLabel(who[str(notDone.task.patientId)],lang)}:undefined}>
   {notDone&&<form className={styles.form} noValidate onSubmit={e=>{e.preventDefault();void recordNotDone();}}>
    <p className={styles.meta}>{str(notDone.task.categoryDisplay)} — {str(notDone.task.description)}</p>
    <Field lang={lang} label={t.reason} required><select id="mt-reason" value={notDone.reason} required onChange={e=>setNotDone(x=>x&&{...x,reason:e.target.value,error:""})}><option value="">{t.select}</option>{NURSING_REASONS.task.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>
    <Field lang={lang} label={t.note} optional><textarea id="mt-note" rows={3} maxLength={500} value={notDone.note} onChange={e=>setNotDone(x=>x&&{...x,note:e.target.value})}/></Field>
    {notDone.error&&<p className={styles.alert} role="alert">{notDone.error}</p>}
    <div className={styles.actions}><button type="submit" className={`${styles.button} ${styles.bedside} ${styles.primary}`} disabled={notDone.busy} aria-busy={notDone.busy||undefined}><Ban aria-hidden="true"/>{notDone.busy?t.saving:t.record}</button></div>
   </form>}
  </InFrontDialog>
 </section>;
}
export default MyNursingTasks;
