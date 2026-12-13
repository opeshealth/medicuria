"use client";
/**
 * Tasks, exactly as drawn (2-doctor.html, menu "Tasks", 13 Dec 2026): the head with Report incident and New task, the five tiles, the four
 * tabs, the "Urgent — do first" and "Other tasks" cards (I assigned: "Given to", Remind), the two charts; the drawers "Task" (patient,
 * Item/Detail, the late warning, Record what you did, Comments, History, Pass to someone else, Cancel task) and "New task".
 *
 * Reads and commands are the nursing task service's (M10): my-tasks, tasks-assigned-by-me, tasks/{id} (with its events); Mark done is the
 * task's perform with the note, Reassign its assign, Cancel task its cancel with a reason code. One command id per intent, kept while the
 * answer is unknown, and the version sent back. Drawn parts with no service are drawn and disabled with the reason: New task (a doctor's
 * task to a colleague), repeating tasks (How often, First time, Number of times, Remind, Stop repeating) and comments.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {AlertTriangle,ArrowLeftRight,Check,CircleCheck,ClipboardList,Clock,Eye,History,Inbox,ListChecks,MessageSquare,OctagonAlert,Pencil,Plus,Send,User,X,Bell,ClipboardCheck} from "lucide-react";
import {nursingCall} from "../../../../lib/nursing/client";
import {commandIds,priorityLabel,refusal} from "../../../../lib/nursing/task-direction";
import {NURSING_REASONS} from "../../../../lib/nursing/reason-codes";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {uuidV4} from "../../../../lib/uuid";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {Acts,Bars,Btn,Chart,Charts,Detail,Drawer,Field,Head,Ic,Page,Panel,PatientWho,Pill,Ring,Tabs,Tiles,Unread,cx,fill,useLang,useToast,type Lang} from "./Kit";

type Task=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DONE=["PERFORMED","REVIEWED","CHECKED","VERIFIED"],CLOSED=[...DONE,"NOT_DONE","CANCELLED"];
const urgentTask=(x:Task)=>["URGENT","STAT","ASAP"].includes(s(x.priority).toUpperCase());
const isOpen=(x:Task)=>!CLOSED.includes(s(x.status).toUpperCase());
type Tab="mine"|"missed"|"assigned"|"completed";
const TEXT={
 en:{title:"Tasks",line:"What you must do, and what you asked others to do.",incident:"Report incident",newTask:"New task",tiles:"Tasks",forMe:"For me",urgent:"Urgent",missed:"Missed",
  waitingFor:"I am waiting for",completed:"Completed",tabs:"Task lists",mine:"Assigned to me",assigned:"I assigned",doFirst:"Urgent — do first",other:"Other tasks",from:"From",givenTo:"Given to",
  due:"Due",me:"Me",late:"Missed · {t} late",routine:"Routine",done:"Done",details:"Details",remind:"Remind",wardLevel:"Whole ward",what:"your tasks",whatMine:"the tasks you gave",
  charts:"Task charts",byUrgency:"Open tasks by urgency",doneOpen:"Done and open",open:"open",openWord:"Open",doneWord:"Done",task:"Task",openRecord:"Open patient record",item:"Item",
  to:"To",instructions:"Instructions",noInstructions:"No instructions written",lateLine:"This is {t} late. Do it now, give the reason, or report it.",reportIncident:"Report as incident",
  record:"Record what you did",result:"Result",note:"Note, or reason if you skip",markDone:"Mark done",writeFirst:"Write the result or a note first",comments:"Comments",noComments:"No comments yet.",
  add:"Add",history:"History",pass:"Pass to someone else",reassign:"Reassign",cancel:"Cancel task",cancelReason:"Why it is cancelled",choose:"Choose",recorded:"Task completed",
  passed:"Task passed to {n}",cancelled:"Task cancelled",refused:"Not recorded: ",saving:"Saving…",remindNow:"Remind now",stopRepeat:"Stop repeating",what2:"What needs doing",
  patientOpt:"Patient (optional)",noPatient:"No patient",giveTo:"Give it to",howOften:"How often",firstTime:"First time (hour)",times:"Number of times",priority:"Priority",assign:"Assign",
  once:"Once",noTaskService:"Not connected yet: the task service takes a new task from the head of department, with a ward and a task kind; a doctor's task to a colleague has no service.",
  noRepeat:"Not connected yet: the task service has no repeating tasks.",noRemind:"Not connected yet: the task service has no reminder.",noComment:"Not connected yet: the task service keeps no comments.",
  noIncident:"Not connected yet: patient-safety incident reporting has no service.",created:"{n} created the task",assignedEv:"{n} gave it to {m}",accepted:"{n} accepted it",performed:"{n} did it",
  notDone:"{n} recorded it was not done",cancelledEv:"{n} cancelled it",escalated:"It was escalated",verified:"{n} checked it",someone:"Someone",you:"You",none:"No task in this list."},
 fr:{title:"Tâches",line:"Ce que vous devez faire, et ce que vous avez demandé aux autres.",incident:"Signaler un incident",newTask:"Nouvelle tâche",tiles:"Tâches",forMe:"Pour moi",urgent:"Urgentes",missed:"Manquées",
  waitingFor:"J’attends",completed:"Terminées",tabs:"Listes de tâches",mine:"Qui me sont confiées",assigned:"Que j’ai confiées",doFirst:"Urgent — à faire d’abord",other:"Autres tâches",from:"De",givenTo:"Confiée à",
  due:"Échéance",me:"Moi",late:"Manquée · {t} de retard",routine:"Routine",done:"Fait",details:"Détails",remind:"Relancer",wardLevel:"Tout le service",what:"vos tâches",whatMine:"les tâches que vous avez confiées",
  charts:"Graphiques des tâches",byUrgency:"Tâches ouvertes par urgence",doneOpen:"Faites et ouvertes",open:"ouvertes",openWord:"Ouvertes",doneWord:"Faites",task:"Tâche",openRecord:"Ouvrir le dossier du patient",item:"Élément",
  to:"À",instructions:"Consignes",noInstructions:"Aucune consigne écrite",lateLine:"Elle a {t} de retard. Faites-la maintenant, donnez la raison, ou signalez-la.",reportIncident:"Signaler comme incident",
  record:"Noter ce que vous avez fait",result:"Résultat",note:"Note, ou raison si vous ne la faites pas",markDone:"Marquer comme faite",writeFirst:"Écrivez d’abord le résultat ou une note",comments:"Commentaires",noComments:"Pas encore de commentaire.",
  add:"Ajouter",history:"Historique",pass:"Confier à quelqu’un d’autre",reassign:"Réattribuer",cancel:"Annuler la tâche",cancelReason:"Raison de l’annulation",choose:"Choisir",recorded:"Tâche terminée",
  passed:"Tâche confiée à {n}",cancelled:"Tâche annulée",refused:"Non enregistré : ",saving:"Enregistrement…",remindNow:"Relancer maintenant",stopRepeat:"Arrêter la répétition",what2:"Ce qu’il faut faire",
  patientOpt:"Patient (facultatif)",noPatient:"Aucun patient",giveTo:"La confier à",howOften:"Fréquence",firstTime:"Première fois (heure)",times:"Nombre de fois",priority:"Priorité",assign:"Confier",
  once:"Une fois",noTaskService:"Pas encore relié : le service des tâches reçoit une nouvelle tâche du chef de service, avec un service et un type de tâche ; une tâche d’un médecin à un collègue n’a pas de service.",
  noRepeat:"Pas encore relié : le service des tâches n’a pas de tâches répétées.",noRemind:"Pas encore relié : le service des tâches n’a pas de relance.",noComment:"Pas encore relié : le service des tâches ne garde pas de commentaires.",
  noIncident:"Pas encore relié : le signalement des incidents de sécurité des patients n’a pas de service.",created:"{n} a créé la tâche",assignedEv:"{n} l’a confiée à {m}",accepted:"{n} l’a acceptée",performed:"{n} l’a faite",
  notDone:"{n} a noté qu’elle n’a pas été faite",cancelledEv:"{n} l’a annulée",escalated:"Elle a été signalée en retard",verified:"{n} l’a vérifiée",someone:"Quelqu’un",you:"Vous",none:"Aucune tâche dans cette liste."},
} as const;
const lateBy=(sec:number,lang:Lang)=>{const min=Math.floor(sec/60),h=Math.floor(min/60),m=min%60;void lang;return h?h+" h "+(m?m+" min":"").trim():m+" min";};

function useTasks(route:"my-tasks"|"tasks-assigned-by-me",tick:number){
 const [state,setState]=useState<{phase:"reading"|"ready"|"failed"|"denied";rows:Task[]}>({phase:"reading",rows:[]});
 useEffect(()=>{let live=true;
  void nursingCall("GET",route,undefined,"limit=100").then(r=>{if(!live)return;
   const v=r.ok?r.data.tasks:null;
   if(Array.isArray(v))setState({phase:"ready",rows:v.filter(x=>x&&typeof x==="object") as Task[]});
   else setState({phase:!r.ok&&[401,403,404,503].includes(r.status)?"denied":"failed",rows:[]});});
  return()=>{live=false;};},[route,tick]);
 return state;
}

export function DoctorTasks({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const [tick,setTick]=useState(0);
 const mine=useTasks("my-tasks",tick),given=useTasks("tasks-assigned-by-me",tick);
 const staff=useStaffDirectory();
 const all=useMemo(()=>[...mine.rows,...given.rows],[mine.rows,given.rows]);
 const who=usePatientIdentities(all.map(x=>s(x.patientId)).filter(id=>UUID.test(id)).map(id=>id.toLowerCase()));
 const [tab,setTab]=useState<Tab>("mine");
 const [open,setOpen]=useState<{task:Task;mineSide:boolean}|null>(null),[creating,setCreating]=useState(false);
 const [toast,say]=useToast();
 const myOpen=mine.rows.filter(isOpen),givenOpen=given.rows.filter(isOpen);
 const missed=[...myOpen,...givenOpen].filter(x=>x.overdue===true);
 const completed=[...mine.rows,...given.rows].filter(x=>DONE.includes(s(x.status).toUpperCase()));
 const ready=mine.phase==="ready",readyGiven=given.phase==="ready";
 const list=tab==="mine"?myOpen:tab==="missed"?missed:tab==="assigned"?givenOpen:completed;
 const phase=tab==="assigned"?given.phase:tab==="mine"?mine.phase:(ready||readyGiven?"ready":mine.phase);
 const name=(ref:unknown)=>staff.find(s(ref))?.displayName??null;
 const isGiven=(x:Task)=>given.rows.includes(x);
 const card=(x:Task)=>{const id=s(x.taskId),pid=s(x.patientId).toLowerCase(),urgent=urgentTask(x),late=x.overdue===true&&typeof x.overdueSeconds==="number"?x.overdueSeconds:null,side=isGiven(x),closed=!isOpen(x);
  return <div key={id+(side?"g":"m")} className={cx.item}>
   <span className={cx.ico} data-tone={urgent?"urg":undefined} aria-hidden="true"><Ic icon={ClipboardList}/></span>
   <span className={cx.itemMain}><b>{s(x.description)||s(x.categoryDisplay)||"—"}</b><small>{UUID.test(pid)?patientLabel(who[pid]?{...who[pid],age:null}:undefined,lang):t.wardLevel}</small></span>
   <span className={cx.itemFrom}><small>{side?t.givenTo:t.from}</small><span className={cx.f}><b>{side?name(x.assignedTo)??"—":x.assignedBy?name(x.assignedBy)??"—":"—"}</b></span></span>
   <span className={cx.itemDue}><small>{t.due}</small><b><Ic icon={Clock}/> {s(x.dueAt)?showTime(s(x.dueAt)):"—"}</b></span>
   {closed?<Pill tone="ok">{t.done}</Pill>:late!==null?<Pill tone="urg">{fill(t.late,{t:lateBy(late,lang)})}</Pill>:urgent?<Pill tone="urg" icon={AlertTriangle}>{priorityLabel(s(x.priority).toUpperCase(),lang)}</Pill>:<Pill tone="rou" icon={CircleCheck}>{t.routine}</Pill>}
   <span className={cx.f+" "+cx.rowActs} data-row-actions="">
    {!closed&&!side&&<Btn primary icon={Check} onClick={()=>setOpen({task:x,mineSide:true})}>{t.done}</Btn>}
    {!closed&&side&&<Btn icon={Bell} why={t.noRemind}>{t.remind}</Btn>}
    <Btn icon={Eye} onClick={()=>setOpen({task:x,mineSide:!side})}>{t.details}</Btn>
   </span>
  </div>;};
 const urgentRows=list.filter(urgentTask),otherRows=list.filter(x=>!urgentTask(x));
 return <Page data-drawn-doctor="tasks">
  <Head icon={ListChecks} title={t.title} line={t.line} id="tk-title" actions={<>
   <Btn icon={OctagonAlert} href={screenPath("M40-S02")}>{t.incident}</Btn>
   <Btn primary icon={Plus} onClick={()=>setCreating(true)}>{t.newTask}</Btn></>}/>
  <Tiles label={t.tiles} items={[
   {key:"me",icon:Inbox,label:t.forMe,value:ready?myOpen.length:null,why:t.what},
   {key:"urgent",icon:AlertTriangle,label:t.urgent,value:ready&&readyGiven?[...myOpen,...givenOpen].filter(urgentTask).length:null,why:t.what},
   {key:"missed",icon:Clock,label:t.missed,value:ready&&readyGiven?missed.length:null,why:t.what},
   {key:"waiting",icon:Send,label:t.waitingFor,value:readyGiven?givenOpen.length:null,why:t.whatMine},
   {key:"done",icon:CircleCheck,label:t.completed,value:ready&&readyGiven?completed.length:null,why:t.what}]}/>
  <Tabs idPrefix="tk" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.mine,icon:ListChecks,count:ready?myOpen.length:null},{key:"missed",label:t.missed,icon:ListChecks,count:ready&&readyGiven?missed.length:null},
   {key:"assigned",label:t.assigned,icon:ListChecks,count:readyGiven?givenOpen.length:null},{key:"completed",label:t.completed,icon:ListChecks,count:ready&&readyGiven?completed.length:null}]}/>
  <Panel idPrefix="tk" active={tab}>
   <Unread phase={phase} lang={lang} what={tab==="assigned"?t.whatMine:t.what}/>
   {phase==="ready"&&(list.length===0?<p className={cx.empty}>{t.none}</p>:tab==="completed"?<>
    <h3 className={cx.groupTitle}><Ic icon={CircleCheck}/> {t.completed} ({list.length})</h3>{list.map(card)}</>:<>
    {urgentRows.length>0&&<><h3 className={cx.groupTitle}><Ic icon={AlertTriangle}/> {t.doFirst} ({urgentRows.length})</h3>{urgentRows.map(card)}</>}
    {otherRows.length>0&&<><h3 className={cx.groupTitle}><Ic icon={ClipboardCheck}/> {t.other} ({otherRows.length})</h3>{otherRows.map(card)}</>}
   </>)}
  </Panel>
  {ready&&readyGiven&&<Charts label={t.charts}>
   <Chart icon={ClipboardCheck} title={t.byUrgency}><Ring word={t.open} label={t.byUrgency} rows={[{key:"u",label:t.urgent,value:[...myOpen,...givenOpen].filter(urgentTask).length,tone:"navy"},{key:"r",label:t.routine,value:[...myOpen,...givenOpen].filter(x=>!urgentTask(x)).length,tone:"blue"}]}/></Chart>
   <Chart icon={History} title={t.doneOpen}><Bars label={t.doneOpen} rows={[{key:"o",label:t.openWord,value:myOpen.length+givenOpen.length,tone:"navy"},{key:"d",label:t.doneWord,value:completed.length,tone:"blue"}]}/></Chart>
  </Charts>}
  <div className={cx.end}/>
  {open&&<TaskDrawer key={s(open.task.taskId)} task={open.task} mineSide={open.mineSide} lang={lang} who={who} name={name} staff={staff.entries.filter(e=>e.userRef).map(e=>({ref:e.userRef!,name:e.displayName}))}
   onClose={()=>setOpen(null)} onDone={m=>{setOpen(null);say(m);setTick(n=>n+1);}}/>}
  {creating&&<NewTask lang={lang} who={who} people={staff.entries.filter(e=>e.userRef).map(e=>e.displayName)} onClose={()=>setCreating(false)}/>}
  {toast}
 </Page>;
}

function TaskDrawer({task,mineSide,lang,who,name,staff,onClose,onDone}:{task:Task;mineSide:boolean;lang:Lang;who:ReturnType<typeof usePatientIdentities>;name:(r:unknown)=>string|null;
 staff:{ref:string;name:string}[];onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const cmds=useRef(commandIds(uuidV4)).current;
 const [detail,setDetail]=useState<Task>(task),[result,setResult]=useState(""),[note,setNote]=useState(""),[to,setTo]=useState(""),[reason,setReason]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState("");
 const id=s(task.taskId).toLowerCase(),pid=s(task.patientId).toLowerCase(),urgent=urgentTask(task),open=isOpen(detail),late=detail.overdue===true&&typeof detail.overdueSeconds==="number"?detail.overdueSeconds:null;
 useEffect(()=>{let live=true;void nursingCall("GET","tasks/"+id).then(r=>{if(live&&r.ok)setDetail(r.data as Task);});return()=>{live=false;};},[id]);
 const send=async(kind:"perform"|"assign"|"cancel",body:Record<string,unknown>,okWords:string)=>{
  const inputs={task:id,version:detail.version,kind,...body};
  setBusy(kind);setError("");
  const r=await nursingCall("POST","tasks/"+id+"/"+kind,{commandId:cmds.id(kind,inputs),expectedVersion:Number(detail.version),...body});
  setBusy("");
  if(!r.ok){setError(t.refused+refusal(r.error,lang,serverMessage));return;}
  cmds.done(kind,inputs);onDone(okWords);
 };
 const markDone=()=>{const words=[result.trim()&&t.result+": "+result.trim(),note.trim()].filter(Boolean).join(". ");
  if(!words){setError(t.writeFirst);return;}void send("perform",{note:words.slice(0,500)},t.recorded);};
 const events=Array.isArray(detail.events)?(detail.events as Task[]):[];
 const evWords=(e:Task)=>{const n=name(e.actorId)??t.someone,m=name(e.targetActorId)??t.someone;
  switch(s(e.type).toUpperCase()){case "CREATED":return fill(t.created,{n});case "ASSIGNED":return fill(t.assignedEv,{n,m});case "ACCEPTED":return fill(t.accepted,{n});
   case "PERFORMED":return fill(t.performed,{n});case "NOT_DONE":return fill(t.notDone,{n});case "CANCELLED":return fill(t.cancelledEv,{n});case "VERIFIED":return fill(t.verified,{n});case "ESCALATED":return t.escalated;default:return s(e.type);}};
 return <Drawer title={t.task} onClose={onClose} lang={lang}>
  <div className={cx.who}><span className={cx.ico} data-tone={urgent?"urg":undefined} aria-hidden="true"><Ic icon={ClipboardList}/></span>
   <span><b className={cx.n}>{s(task.description)||s(task.categoryDisplay)||"—"}</b>
    <span className={cx.rowActs}>{urgent?<Pill tone="urg" icon={AlertTriangle}>{priorityLabel(s(task.priority).toUpperCase(),lang)}</Pill>:<Pill tone="rou">{t.routine}</Pill>}
     <Pill tone={open?"warn":"ok"}>{open?t.openWord:t.done}</Pill>{late!==null&&<Pill tone="urg">{fill(t.late,{t:lateBy(late,lang)})}</Pill>}</span></span></div>
  <div className={cx.gap10}/>
  {UUID.test(pid)&&<div className={cx.card}><PatientWho who={who[pid]} lang={lang}/><div className={cx.gap10}/>
   <PatientTaskLink screen="M01-S03" patient={pid} encounter={s(task.encounterId)||null} className={cx.sm}><Ic icon={User}/>{t.openRecord}</PatientTaskLink></div>}
  <div className={cx.gap10}/>
  <Detail lang={lang} rows={[[t.from,mineSide?name(detail.assignedBy)??"—":t.me],[t.to,mineSide?t.me:name(detail.assignedTo)??"—"],[t.due,s(detail.dueAt)?showTime(s(detail.dueAt)):"—"],[t.instructions,s(detail.instructions)||t.noInstructions]]}/>
  {late!==null&&open&&<><div className={cx.gap10}/><p className={cx.pill+" "+cx.urg} role="alert"><Ic icon={AlertTriangle}/>{fill(t.lateLine,{t:lateBy(late,lang)})}</p>
   <div className={cx.gap10}/><Btn icon={OctagonAlert} why={t.noIncident}>{t.reportIncident}</Btn></>}
  {open&&mineSide&&<><div className={cx.gap10}/><div className={cx.card}><h3 className={cx.chartTitle}><Ic icon={Pencil}/>{t.record}</h3>
   <Field id="tk-result" label={t.result}><input id="tk-result" className={cx.in} value={result} onChange={e=>setResult(e.target.value)}/></Field>
   <Field id="tk-note" label={t.note}><input id="tk-note" className={cx.in} value={note} onChange={e=>setNote(e.target.value)}/></Field>
   <Btn primary icon={Check} busy={busy==="perform"} onClick={markDone}>{busy==="perform"?t.saving:t.markDone}</Btn></div></>}
  {open&&!mineSide&&<Acts><Btn icon={Bell} why={t.noRemind}>{t.remindNow}</Btn></Acts>}
  {error&&<p className={cx.note} role="alert">{error}</p>}
  <div className={cx.gap10}/>
  <h3 className={cx.chartTitle}><Ic icon={MessageSquare}/>{t.comments}</h3><small>{t.noComments}</small>
  <div className={cx.bar}><input className={cx.in} aria-label={t.comments} disabled/><Btn primary icon={Send} why={t.noComment}>{t.add}</Btn></div>
  <h3 className={cx.chartTitle}><Ic icon={History}/>{t.history}</h3>
  <ol className={cx.lines}>{events.slice().reverse().map(e=><li key={String(e.seq)} className={cx.line}><b>{s(e.at)?showTime(s(e.at),{part:"time"}):"—"}</b><span>{evWords(e)}</span></li>)}</ol>
  {open&&<><div className={cx.gap10}/>
   <Field id="tk-to" label={t.pass}><select id="tk-to" className={cx.in} value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option>
    {staff.filter(p=>p.ref.toLowerCase()!==s(detail.assignedTo).toLowerCase()).map(p=><option key={p.ref} value={p.ref}>{p.name}</option>)}</select></Field>
   <Acts>
    <Btn icon={ArrowLeftRight} busy={busy==="assign"} onClick={()=>{if(to)void send("assign",{assigneeId:to.toLowerCase()},fill(t.passed,{n:staff.find(p=>p.ref===to)?.name??""}));}}>{t.reassign}</Btn>
    {!mineSide&&<Btn icon={Bell} why={t.noRemind}>{t.remind}</Btn>}
    {!mineSide&&<Btn icon={X} why={t.noRepeat}>{t.stopRepeat}</Btn>}
   </Acts>
   <div className={cx.gap10}/>
   <Field id="tk-cancel" label={t.cancelReason}><select id="tk-cancel" className={cx.in} value={reason} onChange={e=>setReason(e.target.value)}><option value="">{t.choose}</option>
    {NURSING_REASONS.task.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>
   <Btn red icon={X} busy={busy==="cancel"} onClick={()=>{if(reason)void send("cancel",{reasonCode:reason},t.cancelled);}}>{t.cancel}</Btn>
  </>}
 </Drawer>;
}

/** "New task", as drawn. The nursing service takes a new task only from the head of department (with a ward and a task kind): Assign is drawn and disabled. */
function NewTask({lang,who,people,onClose}:{lang:Lang;who:ReturnType<typeof usePatientIdentities>;people:string[];onClose:()=>void}){
 const t=TEXT[lang];
 const patients=Object.entries(who).filter(([,w])=>!w.loading&&w.name);
 return <Drawer title={t.newTask} onClose={onClose} lang={lang}>
  <Field id="nt-what" label={t.what2}><input id="nt-what" className={cx.in}/></Field>
  <Field id="nt-ins" label={t.instructions}><textarea id="nt-ins" className={cx.in}/></Field>
  <Field id="nt-pt" label={t.patientOpt}><select id="nt-pt" className={cx.in}><option>{t.noPatient}</option>{patients.map(([id,w])=><option key={id} value={id}>{patientLabel({...w,age:null},lang)}</option>)}</select></Field>
  <Field id="nt-to" label={t.giveTo}><select id="nt-to" className={cx.in}>{people.map(p=><option key={p}>{p}</option>)}</select></Field>
  <Field id="nt-often" label={t.howOften}><select id="nt-often" className={cx.in} disabled aria-describedby="nt-why"><option>{t.once}</option></select></Field>
  <Field id="nt-first" label={t.firstTime}><select id="nt-first" className={cx.in} disabled aria-describedby="nt-why"><option>—</option></select></Field>
  <Field id="nt-times" label={t.times}><select id="nt-times" className={cx.in} disabled aria-describedby="nt-why"><option>1</option></select></Field>
  <Field id="nt-pri" label={t.priority}><select id="nt-pri" className={cx.in}><option>{t.routine}</option><option>{t.urgent}</option></select></Field>
  <span id="nt-why" className={cx.why}>{t.noRepeat}</span>
  <Acts><Btn primary icon={Check} why={t.noTaskService}>{t.assign}</Btn></Acts>
 </Drawer>;
}
export default DoctorTasks;
