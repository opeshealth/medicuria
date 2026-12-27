"use client";
/**
 * The drawn "Task" panel of the nurse's Tasks page (3-nurse.html, openTask(), 17 Dec 2026): the task and its pills (priority, state, Repeating,
 * Missed · late), the patient with "Open patient record", the Item / Detail table (From, To, Due or Next due, Instructions), the late warning
 * with "Report as incident", "Record what you did" (the nurse it is given to), Comments, History, "Pass to someone else" with Reassign,
 * Remind and Stop repeating (the person who gave it), and Cancel task.
 *
 * Reads and commands are the M10 task service's, through /api/nursing/proxy: tasks/{id} (with its events), tasks/{id}/comments (GET and
 * POST), perform (with the note), assign, cancel (with a reason code) and stop-repeating (V519). Each carries the task's version, and one
 * command id per intent is kept while the answer is unknown, so a retry after a lost answer is a replay and records nothing twice.
 * Remind sends a notification to the person it is given to through the M37 compose connector, as the doctor's Tasks page does.
 * Not drawn here because the service keeps no such list: the table of every round of a repeating task (the pills and the round number
 * show where the series is).
 */
import {useEffect,useRef,useState} from "react";
import {AlertTriangle,ArrowLeftRight,Bell,Check,Clock,History,ListChecks,MessageSquare,OctagonAlert,Pencil,Repeat,Send,User,X} from "lucide-react";
import {WordIcon} from "../ui/WordIcon";
import Link from "next/link";
import {InFrontDialog} from "../dashboards/kit";
import {csrfHeader} from "../../lib/clinical-bff";
import {useModuleOn} from "../../lib/app-shell/viewer-access";
import {showTime} from "../../lib/facility-profile";
import {serverMessage,refusedWith} from "../../lib/clinical/server-message";
import {intentIds,uuidV4} from "../../lib/uuid";
import {nursingCall} from "../../lib/nursing/client";
import {NURSING_REASONS} from "../../lib/nursing/reason-codes";
import {commandIds,isId,priorityLabel,refusal} from "../../lib/nursing/task-direction";
import {useStaffDirectory} from "../../lib/hr/staff-directory";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {tooLong} from "../../lib/clinical/kept-text.mjs";
import d2 from "./nurse-drawn-2.module.css";

type Json=Record<string,unknown>;
type Lang="en"|"fr";
const str=(v:unknown)=>typeof v==="string"?v:"";
const CLOSED=["PERFORMED","REVIEWED","NOT_DONE","CANCELLED"];
const fill=(t:string,v:Record<string,string|number>)=>t.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const lateWords=(sec:number)=>{const min=Math.floor(sec/60),h=Math.floor(min/60),m=min%60;return h?h+" h"+(m?" "+m+" min":""):m+" min";};

/** Words for every V519/V600 repeat code. */
const OFTEN:Record<Lang,Record<string,string>>={
 en:{EVERY_2H:"every 2 hours",EVERY_4H:"every 4 hours",EVERY_8H:"every 8 hours",TWICE_DAILY:"twice a day",DAILY:"every day",WEEKLY:"every week"},
 fr:{EVERY_2H:"toutes les 2 heures",EVERY_4H:"toutes les 4 heures",EVERY_8H:"toutes les 8 heures",TWICE_DAILY:"deux fois par jour",DAILY:"chaque jour",WEEKLY:"chaque semaine"},
};
const STATUS_WORDS:Record<string,string>={PERFORMED:"✓",REVIEWED:"✓",NOT_DONE:"—",CANCELLED:"×"};
const statusWord=(s:string)=>STATUS_WORDS[s]??s;

export const TASK_PANEL_TEXT={
 en:{title:"Task",routine:"Routine",open:"Open",done:"Completed",repeating:"Repeating",late:"Missed · {t} late",openRecord:"Open patient record",
  item:"Item",detail:"Detail",from:"From",to:"To",due:"Due",nextDue:"Next due",instructions:"Instructions",noInstructions:"No instructions written",me:"Me",
  repeatLine:"Repeats {often} · round {i} of {n}",daily:"every day",weekly:"every week",repeatStopped:"Repeating stopped",
  lateLine:"This is {t} late. Do it now, give the reason, or report it.",reportIncident:"Report as incident",
  record:"Record what you did",result:"Result",note:"Note, or reason if you skip",markDone:"Mark done",writeFirst:"Write the result or a note first",lateNote:"It is late: write why in the note",
  skip:"Skip this round",skipNeedsNote:"Write the reason in the note first",skipped:"Round skipped",
  rounds:"Every round",roundWord:"Round {i}",roundSkipped:"skipped",roundOpen:"to do",roundsFailed:"The rounds could not be read. Try again later.",
  comments:"Comments",noComments:"No comments yet.",add:"Add",history:"History",pass:"Pass to someone else",choose:"Choose",reassign:"Reassign",remind:"Remind",
  stopRepeat:"Stop repeating",cancel:"Cancel task",cancelReason:"Why it is cancelled",saving:"Saving…",
  recorded:"Task completed",passed:"Task passed to {n}",cancelled:"Task cancelled",stopDone:"Repeating stopped",remindSent:"Reminder sent to {n}.",
  remindFailed:"The reminder could not be sent. Try again.",refused:"Not saved: ",loadFailed:"The task could not be read again. What is shown is from the list.",
  created:"{n} created the task",assignedEv:"{n} gave it to {m}",accepted:"{n} accepted it",performed:"{n} did it",notDone:"{n} recorded it was not done",
  cancelledEv:"{n} cancelled it",verified:"{n} checked it",escalated:"It was escalated",skippedEv:"{n} skipped this round",someone:"Someone",close:"Close"},
 fr:{title:"Tâche",routine:"Normal",open:"Ouverte",done:"Terminée",repeating:"Répétée",late:"Manquée · {t} de retard",openRecord:"Ouvrir le dossier du patient",
  item:"Élément",detail:"Détail",from:"De",to:"À",due:"À faire",nextDue:"Prochaine échéance",instructions:"Consignes",noInstructions:"Aucune consigne écrite",me:"Moi",
  repeatLine:"Répétée {often} · passage {i} sur {n}",daily:"chaque jour",weekly:"chaque semaine",repeatStopped:"Répétition arrêtée",
  lateLine:"Elle a {t} de retard. Faites-la maintenant, donnez la raison, ou signalez-la.",reportIncident:"Signaler comme incident",
  record:"Noter ce que vous avez fait",result:"Résultat",note:"Note, ou raison si vous la sautez",markDone:"Marquer comme faite",writeFirst:"Écrivez d’abord le résultat ou une note",lateNote:"Elle est en retard : écrivez pourquoi dans la note",
  skip:"Sauter ce passage",skipNeedsNote:"Écrivez d’abord la raison dans la note",skipped:"Passage sauté",
  rounds:"Chaque passage",roundWord:"Passage {i}",roundSkipped:"sauté",roundOpen:"à faire",roundsFailed:"Les passages n’ont pas pu être lus. Réessayez plus tard.",
  comments:"Commentaires",noComments:"Pas encore de commentaire.",add:"Ajouter",history:"Historique",pass:"Confier à quelqu’un d’autre",choose:"Choisir",reassign:"Réattribuer",remind:"Relancer",
  stopRepeat:"Arrêter la répétition",cancel:"Annuler la tâche",cancelReason:"Raison de l’annulation",saving:"Enregistrement…",
  recorded:"Tâche terminée",passed:"Tâche confiée à {n}",cancelled:"Tâche annulée",stopDone:"Répétition arrêtée",remindSent:"Rappel envoyé à {n}.",
  remindFailed:"Le rappel n’a pas pu être envoyé. Réessayez.",refused:"Non enregistré : ",loadFailed:"La tâche n’a pas pu être relue. Ce qui est affiché vient de la liste.",
  created:"{n} a créé la tâche",assignedEv:"{n} l’a confiée à {m}",accepted:"{n} l’a acceptée",performed:"{n} l’a faite",notDone:"{n} a noté qu’elle n’a pas été faite",
  cancelledEv:"{n} l’a annulée",verified:"{n} l’a vérifiée",escalated:"Elle a été escaladée",skippedEv:"{n} a sauté ce passage",someone:"Quelqu’un",close:"Fermer"},
} as const;

/** One task opened beside the list: do it, skip this round, stop repeating it, comment, or remind the colleague who holds it. */
export function NurseTaskPanel({task,mine,lang,onClose,onChanged}:{task:Json;mine:boolean;lang:Lang;onClose:()=>void;onChanged:(message:string)=>void}){
 const t=TASK_PANEL_TEXT[lang],messages=useModuleOn("M37");// a reminder is a message
 const staff=useStaffDirectory();
 const cmds=useRef(commandIds(uuidV4)).current;
 const id=str(task.taskId).toLowerCase(),pid=str(task.patientId).toLowerCase();
 const who=usePatientIdentities(isId(pid)?[pid]:[])[pid];
 const [detail,setDetail]=useState<Json>(task),[readFailed,setReadFailed]=useState(false);
 const [comments,setComments]=useState<Json[]|null>(null),[commentText,setCommentText]=useState("");
 const [result,setResult]=useState(""),[note,setNote]=useState(""),[to,setTo]=useState(""),[reason,setReason]=useState("");
 const [error,setError]=useState(""),[busy,setBusy]=useState("");
 const name=(ref:unknown)=>staff.find(str(ref))?.displayName??t.someone;
 const open=!CLOSED.includes(str(detail.status).toUpperCase());
 const urgent=["URGENT","STAT","ASAP"].includes(str(detail.priority).toUpperCase());
 const late=open&&detail.overdue===true?(typeof detail.overdueSeconds==="number"?detail.overdueSeconds:Math.max(0,Math.round((Date.now()-Date.parse(str(detail.dueAt)))/1000))):null;
 const repeating=!!str(detail.repeatInterval),stopped=detail.repeatStopped===true;
 useEffect(()=>{let live=true;
  void nursingCall("GET","tasks/"+id).then(r=>{if(!live)return;if(r.ok)setDetail(r.data as Json);else setReadFailed(true);});
  void nursingCall("GET","tasks/"+id+"/comments").then(r=>{if(live&&r.ok)setComments(Array.isArray(r.data.items)?r.data.items as Json[]:[]);});
  return()=>{live=false;};},[id]);
 // V600 "Every round": every occurrence of the series with who recorded it and the result.
 const [rounds,setRounds]=useState<Json[]|null|"failed">(null);
 useEffect(()=>{if(!repeating)return;let live=true;
  void nursingCall("GET","tasks/"+id+"/rounds").then(r=>{if(!live)return;setRounds(r.ok&&Array.isArray(r.data.rounds)?r.data.rounds as Json[]:"failed");});
  return()=>{live=false;};},[id,repeating]);
 const fail=(code:string)=>setError(refusedWith(t.refused,code,refusal(code,lang,serverMessage)));
 const loadComments=async()=>{const r=await nursingCall("GET","tasks/"+id+"/comments");if(r.ok&&Array.isArray(r.data.items))setComments(r.data.items as Json[]);};
 const send=async(kind:"perform"|"assign"|"cancel",body:Json,ok:string)=>{
  const inputs={task:id,version:detail.version,kind,...body};
  setBusy(kind);setError("");
  const r=await nursingCall("POST","tasks/"+id+"/"+kind,{commandId:cmds.id(kind,inputs),expectedVersion:Number(detail.version),...body});
  setBusy("");
  if(!r.ok){fail(r.error);return;}
  cmds.done(kind,inputs);onChanged(ok);
 };
 const markDone=()=>{
  const words=[result.trim()&&t.result+": "+result.trim(),note.trim()].filter(Boolean).join(". ");
  if(!words){setError(t.writeFirst);return;}
  if(late!==null&&!note.trim()){setError(t.lateNote);return;}
  const long=tooLong(lang,t.result+" + "+t.note,words,500);if(long){setError(long);return;}
  void send("perform",{note:words},t.recorded);
 };
 // V600 "Skip this round": the written note is the reason; the next round is still created.
 const skipRound=async()=>{
  const words=note.trim();if(!words){setError(t.skipNeedsNote);return;}
  const inputs={task:id,version:Number(detail.version),note:words};setBusy("skip");setError("");
  const r=await nursingCall("POST","tasks/"+id+"/skip-round",{commandId:cmds.id("skip",inputs),expectedVersion:Number(detail.version),reasonCode:"NURSE_SKIPPED_ROUND",note:words.slice(0,500)});
  setBusy("");
  if(!r.ok){fail(r.error);return;}
  cmds.done("skip",inputs);onChanged(t.skipped);
 };
 const postComment=async()=>{
  const words=commentText.trim();if(!words)return;
  const inputs={task:id,body:words};setBusy("comment");setError("");
  const r=await nursingCall("POST","tasks/"+id+"/comments",{commandId:cmds.id("comment",inputs),body:words});
  setBusy("");
  if(!r.ok){fail(r.error);return;}
  cmds.done("comment",inputs);setCommentText("");await loadComments();
 };
 const stopRepeating=async()=>{
  const inputs={task:id,version:Number(detail.version)};setBusy("stopRepeat");setError("");
  const r=await nursingCall("POST","tasks/"+id+"/stop-repeating",{commandId:cmds.id("stopRepeat",inputs),expectedVersion:Number(detail.version)});
  setBusy("");
  if(!r.ok){fail(r.error);return;}
  cmds.done("stopRepeat",inputs);onChanged(t.stopDone);
 };
 const reminderIds=useRef(intentIds()).current;
 const remind=async()=>{
  const target=str(detail.assignedTo);if(!isId(target)){setError(t.remindFailed);return;}
  const words=(str(detail.description)||str(detail.categoryDisplay)||t.title)+(str(detail.dueAt)?" — "+showTime(str(detail.dueAt)):"");
  const intent=target+"|"+lang+"|"+words,key=reminderIds.id(intent);setBusy("remind");setError("");
  try{
   const r=await fetch("/api/operations/proxy/connectors/M37/compose",{method:"POST",headers:{Accept:"application/json","Content-Type":"application/json","Idempotency-Key":key,...csrfHeader()},credentials:"same-origin",
    body:JSON.stringify({recipientRef:"staff:"+target.toLowerCase(),title:t.remind+": "+words.slice(0,120),body:words.slice(0,500),severity:"MEDIUM",locale:lang,commandId:key})});reminderIds.settle(intent,r.status);
   if(r.ok)onChanged(fill(t.remindSent,{n:name(detail.assignedTo)}));else setError(t.remindFailed);
  }catch{setError(t.remindFailed);}
  setBusy("");
 };
 const events=Array.isArray(detail.events)?(detail.events as Json[]):[];
 const evWords=(e:Json)=>{const n=name(e.actorId),m=name(e.targetActorId);
  switch(str(e.type).toUpperCase()){
   case "CREATED":return fill(t.created,{n});case "ASSIGNED":return fill(t.assignedEv,{n,m});case "ACCEPTED":return fill(t.accepted,{n});
   case "PERFORMED":return fill(t.performed,{n});case "NOT_DONE":return fill(t.notDone,{n});case "CANCELLED":return fill(t.cancelledEv,{n});
   case "VERIFIED":return fill(t.verified,{n});case "ESCALATED":return t.escalated;case "ROUND_SKIPPED":return fill(t.skippedEv,{n});default:return str(e.type);}};
 const idx=typeof detail.repeatIndex==="number"?detail.repeatIndex:null,total=typeof detail.repeatTotal==="number"?detail.repeatTotal:null;
 const often=OFTEN[lang][str(detail.repeatInterval)]??t.daily;
 const kv:[string,typeof User,string][]=[[t.from,User,mine?name(detail.assignedBy):t.me],[t.to,Send,mine?t.me:name(detail.assignedTo)],
  [repeating&&open?t.nextDue:t.due,Clock,open&&str(detail.dueAt)?showTime(str(detail.dueAt)):"—"],[t.instructions,Pencil,str(detail.instructions)||t.noInstructions]];
 const title=str(detail.description)||str(detail.categoryDisplay)||t.title;
 return <InFrontDialog open onClose={onClose} title={t.title} icon={ListChecks} lang={lang} size="form" placement="side" busy={!!busy}
  patient={isId(pid)&&who?.name?{name:who.name}:undefined}>
  <div className={d2.tp} data-nurse-task-panel="">
   <div className={d2.tpHead}>
    <span className={d2.tpIco} data-tone={urgent&&open?"urg":undefined} aria-hidden="true"><ListChecks/></span>
    <div className={d2.tpMain}><b className={d2.tpTitle}>{title}</b>
     <div className={d2.tpPills}>
      <span className={d2.pill} data-tone={urgent?"urg":undefined}>{urgent?priorityLabel(str(detail.priority).toUpperCase(),lang):t.routine}</span>
      <span className={d2.pill} data-tone={open?"warn":"ok"}>{open?t.open:t.done}</span>
      {late!==null&&<span className={d2.pill} data-tone="warn">{fill(t.late,{t:lateWords(late)})}</span>}
      {repeating&&<span className={d2.pill}><Repeat aria-hidden="true"/>{stopped?t.repeatStopped:t.repeating}</span>}
     </div></div>
   </div>
   {repeating&&!stopped&&<p className={d2.tpNote}>{fill(t.repeatLine,{often,i:idx??"—",n:total??"—"})}</p>}
   {isId(pid)&&<div className={d2.tpBox}>
    <b>{who?.name??"…"}</b>
    <div className={d2.tpGap}><PatientTaskLink screen="M01-S03" patient={pid} encounter={str(detail.encounterId)||null} className="button-secondary"><User aria-hidden="true"/>{t.openRecord}</PatientTaskLink></div>
   </div>}
   <dl className={d2.tpKv} aria-label={t.detail}>
    {kv.map(([label,Icon,value])=><div key={label} className={d2.tpKvRow}><dt><Icon aria-hidden="true"/>{label}</dt><dd>{value}</dd></div>)}
   </dl>
   {repeating&&<section className={d2.tpBox} aria-labelledby="ntp-rounds" data-nurse-task-rounds="">
    <h3 id="ntp-rounds" className={d2.tpH}><ListChecks aria-hidden="true"/>{t.rounds}</h3>
    {rounds==="failed"?<p className={d2.quiet} role="status">{t.roundsFailed}</p>:rounds===null?<small>…</small>:
     <ol className={d2.tpLines}>{rounds.map(r=>{const st=str(r.status).toUpperCase(),when=str(r.doneAt)||str(r.dueAt);
      const what=r.skipped===true?t.roundSkipped+(str(r.note)?" · "+str(r.note):""):CLOSED.includes(st)?(isId(r.doneBy)?name(r.doneBy):statusWord(st))+(str(r.note)?" · "+str(r.note):""):t.roundOpen;
      return <li key={str(r.taskId)}><b>{fill(t.roundWord,{i:typeof r.round==="number"?r.round:"—"})} · {when?showTime(when):"—"}</b><span>{what}</span></li>;})}</ol>}
   </section>}
   {late!==null&&<div className={d2.tpLate} role="alert"><AlertTriangle aria-hidden="true"/><span>{fill(t.lateLine,{t:lateWords(late)})}</span></div>}
   {late!==null&&<div className={d2.acts}><Link className="button-secondary" href="/workforce/nurse?view=incidents"><OctagonAlert aria-hidden="true"/>{t.reportIncident}</Link></div>}
   {open&&mine&&<div className={d2.tpBox+" "+d2.tpDo}>
    <h3 className={d2.tpH}><Pencil aria-hidden="true"/>{t.record}</h3>
    <label className={d2.tpLabel}><WordIcon words={t.result}/>{t.result}<input className={d2.tpIn} value={result} maxLength={200} onChange={e=>{setError("");setResult(e.target.value);}}/></label>
    <label className={d2.tpLabel}><WordIcon words={t.note}/>{t.note}<input className={d2.tpIn} value={note} maxLength={300} onChange={e=>{setError("");setNote(e.target.value);}}/></label>
    <div className={d2.acts}><button type="button" className="button-primary" disabled={!!busy} aria-busy={busy==="perform"||undefined} onClick={markDone}><Check aria-hidden="true"/>{busy==="perform"?t.saving:t.markDone}</button>
     {repeating&&!stopped&&<button type="button" className="button-secondary" disabled={!!busy} aria-busy={busy==="skip"||undefined} onClick={()=>void skipRound()}>{t.skip}</button>}</div>
   </div>}
   {open&&!mine&&messages&&<div className={d2.acts}><button type="button" className="button-secondary" disabled={!!busy} onClick={()=>void remind()}><Bell aria-hidden="true"/>{t.remind}</button></div>}
   {error&&<p className={d2.alert} role="alert" data-nurse-task-panel-error="">{error}</p>}
   {readFailed&&<p className={d2.quiet} role="status">{t.loadFailed}</p>}
   <section aria-labelledby="ntp-comments">
    <h3 id="ntp-comments" className={d2.tpH}><MessageSquare aria-hidden="true"/>{t.comments}</h3>
    {comments&&comments.length?<ol className={d2.tpLines}>{comments.map(c=><li key={String(c.seq)} className={d2.tpComment}><small>{str(c.at)?showTime(str(c.at),{part:"time"}):"—"}{isId(c.authorId)?" · "+name(c.authorId):""}</small><span>{str(c.body)}</span></li>)}</ol>:<small>{comments===null?"…":t.noComments}</small>}
    <div className={d2.tpBar}><input className={d2.tpIn} aria-label={t.comments} value={commentText} maxLength={500} onChange={e=>setCommentText(e.target.value)}/>
     <button type="button" className="button-primary" disabled={!!busy||!commentText.trim()} aria-busy={busy==="comment"||undefined} onClick={()=>void postComment()}><Send aria-hidden="true"/>{t.add}</button></div>
   </section>
   <section aria-labelledby="ntp-history">
    <h3 id="ntp-history" className={d2.tpH}><History aria-hidden="true"/>{t.history}</h3>
    <ol className={d2.tpLines}>{events.slice().reverse().map(e=><li key={String(e.seq)}><b>{str(e.at)?showTime(str(e.at),{part:"time"}):"—"}</b><span>{evWords(e)}</span></li>)}</ol>
   </section>
   {open&&<div className={d2.tpBox}>
    <label className={d2.tpLabel}><WordIcon words={t.pass}/>{t.pass}<select className={d2.tpIn} value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option>
     {staff.entries.filter(e=>e.userRef&&e.userRef.toLowerCase()!==str(detail.assignedTo).toLowerCase()).map(e=><option key={e.userRef!} value={e.userRef!}>{e.displayName}</option>)}</select></label>
    <div className={d2.acts}>
     <button type="button" className="button-secondary" disabled={!!busy||!to} aria-busy={busy==="assign"||undefined} onClick={()=>void send("assign",{assigneeId:to.toLowerCase()},fill(t.passed,{n:name(to)}))}><ArrowLeftRight aria-hidden="true"/>{t.reassign}</button>
     {!mine&&messages&&<button type="button" className="button-secondary" disabled={!!busy} onClick={()=>void remind()}><Bell aria-hidden="true"/>{t.remind}</button>}
     {!mine&&repeating&&!stopped&&<button type="button" className="button-secondary" disabled={!!busy} aria-busy={busy==="stopRepeat"||undefined} onClick={()=>void stopRepeating()}><X aria-hidden="true"/>{t.stopRepeat}</button>}
    </div>
    <label className={d2.tpLabel}><WordIcon words={t.cancelReason}/>{t.cancelReason}<select className={d2.tpIn} value={reason} onChange={e=>setReason(e.target.value)}><option value="">{t.choose}</option>
     {NURSING_REASONS.task.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></label>
    <div className={d2.acts}><button type="button" className="button-danger" disabled={!!busy||!reason} aria-busy={busy==="cancel"||undefined} onClick={()=>void send("cancel",{reasonCode:reason},t.cancelled)}><X aria-hidden="true"/>{t.cancel}</button></div>
   </div>}
  </div>
 </InFrontDialog>;
}
