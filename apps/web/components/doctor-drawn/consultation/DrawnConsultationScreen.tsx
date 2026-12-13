"use client";
/**
 * The doctor's clinical workspace route (M05-S01) as drawn: the only UI on this route for physicians (R01, R03, R04).
 * - A patient handed over by Attend, Resume or a row opens the drawn consultation at once (one-use hand-overs, as before).
 * - Opened from the menu: exactly one consultation in progress opens directly; otherwise the drawn Consultations page lists them.
 * - After a reload the server's list of own consultations in progress restores the visit; nothing is kept in the browser.
 * The queue's START and COMPLETE commands, the consultation point and the ticket revision are decided by clinical-core.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {roleHomes} from "../../../lib/app-shell/workforce-routes.mjs";
import {takeClinicalWorkspaceEntry} from "../../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {takeContext as takeTaskContext} from "../../../lib/clinical-notes-and-diagnoses/task-context";
import {QUEUE_API,postQueueAction} from "../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand,ticketForVisit,type OwnConsultation} from "../../../lib/consultation/queue-commands.mjs";
import {nextToAttend,parseQueue,queueAcuity,type QueueTicket} from "../../../lib/dashboards/doctor.mjs";
import {newIntentKey,uuid} from "../../../lib/clinical-bff";
import {takeHandedPatient} from "../../encounters/PatientContext";
import {useOwnConsultations} from "../../encounters/OwnConsultations";
import {DrawnPatientRecord} from "../record/DrawnPatientRecord";
import {handOffActivePatient} from "../../../lib/patient-context/active-patient";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {DrawnConsultation} from "./DrawnConsultation";
import {ResumeDialog,requestResumeList} from "./ResumeDialog";
import {WORDS} from "./consultation-words";
import type {Visit} from "./use-consultation";

type QueueRow=QueueTicket&{priorityCode?:string;priorityLabelEn?:string};
const HOME=roleHomes.M05;

export function DrawnConsultationScreen(){
 const [lang]=useShellLanguage(),t=WORDS[lang],router=useRouter();
 const [view,setView]=useState<"consult"|"record"|"record-vitals">("consult");
 const [visit,setVisit]=useState<Visit|null>(null),[seeded,setSeeded]=useState(false),[queue,setQueue]=useState<QueueRow[]|null>(null);
 const own=useOwnConsultations(true);
 const restore=useRef(true);
 useEffect(()=>{
  // Every one-use hand-over is consumed here, so an older one can never reach a later screen.
  const entry=takeClinicalWorkspaceEntry(),task=takeTaskContext(),handed=takeHandedPatient(),chosen=entry??task??handed;
  if(chosen&&uuid.test(chosen.patient)&&uuid.test(chosen.encounter)){restore.current=false;
   setVisit({patient:chosen.patient,encounter:chosen.encounter,ticketId:entry?.ticketId??null,triageEntryId:entry?.triageEntryId??null});}
  setSeeded(true);
 },[]);
 const readQueue=useCallback(async():Promise<QueueRow[]|null>=>{
  try{const r=await fetch(QUEUE_API,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}});
   const rows=r.status===200?parseQueue(await r.json()) as QueueRow[]|null:null;setQueue(rows);return rows;}catch{setQueue(null);return null;}
 },[]);
 useEffect(()=>{void readQueue();},[readQueue,visit?.encounter]);
 const open=useCallback((c:OwnConsultation)=>{restore.current=false;
  setVisit(c.encounterId?{patient:c.patientId,encounter:c.encounterId,ticketId:c.entryId,triageEntryId:c.hasTriage?c.entryId:null}:null);},[]);
 useEffect(()=>{if(!seeded||own.phase!=="ready"||!restore.current)return;restore.current=false;if(own.own?.length===1)open(own.own[0]);},[seeded,own.phase,own.own,open]);
 // The ticket of this visit: the hand-over's, else the one the server lists for it (after a reload or from a list).
 const ticketId=visit?(visit.ticketId??ticketForVisit(own.own,visit.patient,visit.encounter)?.entryId??null):null;
 const row=visit&&queue?queue.find(q=>q.entryId===ticketId||(q.patientId===visit.patient&&q.encounterId===visit.encounter))??null:null;
 const attendNext=useCallback(async():Promise<string|null>=>{
  const rows=await readQueue();const next=rows?nextToAttend(rows):null;
  if(!next)return t.whyNoNext;
  const command=queueCommand(next,"START",newIntentKey());
  const outcome=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
  if(outcome.kind!=="done")return t.whyNoNext;
  const encounter=outcome.receipt.encounterId??next.encounterId??"";
  if(!uuid.test(encounter))return t.whyNoNext;
  setVisit({patient:next.patientId,encounter,ticketId:next.entryId,triageEntryId:next.triageCaseId?next.entryId:null});own.retry();return null;
 },[readQueue,own,t.whyNoNext]);
 if(!seeded)return null;
 // Opened from the menu with no patient: the drawn "Resume a consultation (n)" list; closing it returns to My work, as in the drawing.
 if(!visit)return <ResumeDialog open lang={lang} own={own.own} phase={own.phase} onRetry={own.retry} onClose={()=>router.push(HOME)} onResume={open}/>;
 const go=(id:string)=>{handOffActivePatient({patient:visit.patient,encounter:visit.encounter,target:screenPath(id)});router.push(screenPath(id));};
 if(view!=="consult")return <section data-real-screen-id="M05-S01" data-drawn-screen="patient-record">
  <DrawnPatientRecord patient={visit.patient} encounter={visit.encounter} lang={lang} startPanel={view==="record-vitals"?"vitals":undefined} onConsult={()=>setView("consult")} onBack={()=>setView("consult")}
   onRefer={()=>go("M16-S01")} onIssueDocument={()=>go("M31-S04")}/>
 </section>;
 return <section data-real-screen-id="M05-S01" data-drawn-screen="consultation">
  <DrawnConsultation key={visit.patient+"/"+visit.encounter} visit={{...visit,ticketId}} lang={lang} urgent={row?queueAcuity(row)==="urgent":false}
   onPause={()=>{requestResumeList();router.push(HOME);}} onAttendNext={attendNext} onFinished={()=>{if(ticketId)own.forget(ticketId);}}
   onRecord={()=>setView("record")} onRefer={()=>go("M16-S01")}
   onDocument={()=>go("M31-S04")} onRecordVitals={()=>setView("record-vitals")}/>
 </section>;
}
