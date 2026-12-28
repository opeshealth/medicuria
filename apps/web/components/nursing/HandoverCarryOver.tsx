"use client";
/**
 * Shift handover carry-over (M10, V497), placed INSIDE the existing SBAR handover form (NursingWorkbench M10-S04): lists the sending
 * nurse's own open tasks for this stay and the doses the medication chart shows as due (DUE or CHECKED), all ticked by default. The host
 * receives the ticked ids through onChange and sends them as outstandingTaskIds and dueDoseIds in the handover body. When the receiving
 * nurse acknowledges, the ticked tasks move to her on the server, in the same transaction.
 * A failed read is said, with Retry; it is never shown as "nothing due".
 * HandoverCarryOverSummary is for the receiving nurse's inbox card.
 */
import {useEffect,useMemo,useState} from "react";
import {CalendarClock,ClipboardList,Pill,RefreshCw} from "lucide-react";
import {StateMessage} from "../dashboards/kit";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useFacilityProfile,showTime} from "../../lib/facility-profile";
import {nursingCall} from "../../lib/nursing/client";
import {medicationCall} from "../../lib/dose-administration/client";
import {TEXT,carryOver,fill,isId,type DueDose} from "../../lib/nursing/task-direction";
import styles from "./task-direction.module.css";

type Json=Record<string,unknown>;
const str=(v:unknown)=>typeof v==="string"?v:"";
export type CarryOverSelection={outstandingTaskIds:string[];dueDoseIds:string[]};

/**
 * Open tasks and due doses of one stay, ticked to go into the handover. A list that could not be read is said, so a missing dose is never taken for
 * "nothing due".
 */
export function HandoverCarryOver({encounterId,patientId,onChange}:{encounterId:string;patientId:string;onChange:(selection:CarryOverSelection)=>void}){
 useFacilityProfile();
 const [lang]=useShellLanguage();const t=TEXT[lang];
 const [round,setRound]=useState(0);
 const [tasks,setTasks]=useState<{rows:Json[]|null;failed:boolean}>({rows:null,failed:false});
 const [doses,setDoses]=useState<{rows:DueDose[]|null;failed:boolean}>({rows:null,failed:false});
 const [untickedTasks,setUntickedTasks]=useState<Set<string>>(()=>new Set());
 const [untickedDoses,setUntickedDoses]=useState<Set<string>>(()=>new Set());
 useEffect(()=>{
  let live=true;setTasks({rows:null,failed:false});setDoses({rows:null,failed:false});setUntickedTasks(new Set());setUntickedDoses(new Set());
  if(!isId(encounterId)||!isId(patientId))return;
  void nursingCall("GET","my-tasks",undefined,"limit=100").then(r=>{if(!live)return;const v=r.ok?r.data.tasks:null;setTasks(Array.isArray(v)?{rows:v.filter(x=>x&&typeof x==="object") as Json[],failed:false}:{rows:null,failed:true});});
  void medicationCall<{doses?:unknown}>("GET","mar/"+patientId.toLowerCase()).then(r=>{if(!live)return;const v=r.ok?r.data.doses:null;
   setDoses(Array.isArray(v)?{rows:(v as Json[]).map(d=>({doseId:str(d.doseId),medicationDisplay:str(d.medicationDisplay)||null,scheduledAt:str(d.scheduledAt)||null,status:str(d.status)})),failed:false}:{rows:null,failed:true});});
  return()=>{live=false;};
 },[encounterId,patientId,round]);
 const picked=useMemo(()=>carryOver(tasks.rows??[],encounterId,doses.rows??[]),[tasks.rows,doses.rows,encounterId]);
 const selection=useMemo(()=>({outstandingTaskIds:picked.taskIds.filter(id=>!untickedTasks.has(id)),dueDoseIds:picked.doseIds.filter(id=>!untickedDoses.has(id))}),[picked,untickedTasks,untickedDoses]);
 const key=selection.outstandingTaskIds.join(",")+"|"+selection.dueDoseIds.join(",");
 // eslint-disable-next-line react-hooks/exhaustive-deps -- the joined key is the selection's identity
 useEffect(()=>{onChange(selection);},[key]);
 const toggle=(set:Set<string>,id:string,apply:(s:Set<string>)=>void)=>{const next=new Set(set);if(next.has(id))next.delete(id);else next.add(id);apply(next);};
 if(!isId(encounterId)||!isId(patientId))return null;
 const failed=tasks.failed||doses.failed;
 return <section className={styles.carry} aria-labelledby="co-heading">
  <h3 id="co-heading">{t.carryTitle}</h3>
  <p className={styles.meta}>{t.carryNote}</p>
  {failed&&<div className={styles.actions}><p className={styles.alert} role="alert">{doses.failed?t.dosesDown:t.readFailed}</p><button type="button" className={styles.button} onClick={()=>setRound(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.retry}</button></div>}
  <h4><ClipboardList aria-hidden="true"/> {t.carryTasks}</h4>
  {tasks.rows===null&&!tasks.failed&&<StateMessage kind="loading" message={t.loading}/>}
  {tasks.rows&&!picked.tasks.length&&<p role="status">{t.noCarryTasks}</p>}
  {picked.tasks.map(task=>{const id=str(task.taskId).toLowerCase();return <label key={id} className={styles.check}>
   <input type="checkbox" checked={!untickedTasks.has(id)} onChange={()=>toggle(untickedTasks,id,setUntickedTasks)}/>
   <span>{str(task.categoryDisplay)} — {str(task.description)}{str(task.dueAt)&&<> · <CalendarClock aria-hidden="true"/> {showTime(str(task.dueAt))}</>}</span></label>;})}
  <h4><Pill aria-hidden="true"/> {t.carryDoses}</h4>
  {doses.rows===null&&!doses.failed&&<StateMessage kind="loading" message={t.loading}/>}
  {doses.rows&&!picked.doses.length&&<p role="status">{t.noDueDoses}</p>}
  {picked.doses.map(d=>{const id=d.doseId.toLowerCase();return <label key={id} className={styles.check}>
   <input type="checkbox" checked={!untickedDoses.has(id)} onChange={()=>toggle(untickedDoses,id,setUntickedDoses)}/>
   <span>{d.medicationDisplay??(lang==="fr"?"Médicament":"Medicine")}{d.scheduledAt&&<> · <CalendarClock aria-hidden="true"/> {showTime(d.scheduledAt)}</>}</span></label>;})}
 </section>;
}

/** For the receiving nurse's inbox card: what moves to her on acknowledgement, taken from the stored handover row. */
/** "n tasks and d doses are carried over", for the page and for the printed note. */
export const carryOverWords=(lang:keyof typeof TEXT,n:number,d:number)=>fill(TEXT[lang].inboxCarry,{n,d});
export function HandoverCarryOverSummary({handover}:{handover:Json}){
 const [lang]=useShellLanguage();const t=TEXT[lang];
 const n=Array.isArray(handover.outstandingTaskIds)?handover.outstandingTaskIds.length:0;
 const d=Array.isArray(handover.dueDoseIds)?handover.dueDoseIds.length:0;
 if(!n&&!d)return null;
 return <p className={styles.meta} role="note"><ClipboardList aria-hidden="true"/>{fill(t.inboxCarry,{n,d})}</p>;
}
export default HandoverCarryOver;
