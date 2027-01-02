"use client";
/**
 * Tasks, exactly as drawn (2-doctor.html, menu "Tasks", 13 Dec 2026): the head with Report incident and New task, the five tiles, the four
 * tabs, the "Urgent — do first" and "Other tasks" cards (I assigned: "Given to", Remind), the two charts; the drawers "Task" (patient,
 * Item/Detail, the late warning, Record what you did, Comments, History, Pass to someone else, Cancel task) and "New task".
 *
 * Reads and commands are the nursing task service's (M10): my-tasks, tasks-assigned-by-me, tasks/{id} (with its events); Mark done is the
 * task's perform with the note, Reassign its assign, Cancel task its cancel with a reason code. One command id per intent, kept while the
 * answer is unknown, and the version sent back. New task (a doctor's task to a doctor or nurse colleague), repeating tasks and comments use
 * the same service (V496/V519/V600). The assignee is reminded automatically before the due time (V613, facility setting m10.tasks.reminderLeadMinutes,
 * delivered to the M37 inbox); the drawer shows when. "Remind" still sends an extra message at once (M37 compose).
 */
import {LOST_CODE,sendSave} from "../../../../lib/answer-lost";
import {DateInput} from "../../../ui/DateInput";
import {useEffect,useMemo,useRef,useState} from "react";
import {AlertTriangle,ArrowLeftRight,Check,CircleCheck,Clock,Eye,FlaskConical,HeartPulse,History,Inbox,ListChecks,MessageSquare,OctagonAlert,Pencil,Phone,Pill as PillIcon,Plus,Send,Signature,User,X,Bell,ClipboardCheck} from "lucide-react";
import {nursingCall} from "../../../../lib/nursing/client";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {commandIds,directedTaskRequest,priorityLabel,refusal} from "../../../../lib/nursing/task-direction";
import {facilityInputToIso} from "../../kit";
import {NURSING_REASONS} from "../../../../lib/nursing/reason-codes";
import {answerLostText,serverMessage,stateLabel,refusedWith} from "../../../../lib/clinical/server-message";
import {intentIds,uuidV4} from "../../../../lib/uuid";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory} from "../../../../lib/hr/staff-directory";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {EncounterPicker,PatientPicker,WardPicker} from "../../../shared-pickers/pickers";
import {tooLong} from "../../../../lib/clinical/kept-text.mjs";
import {Acts,Bars,Btn,Chart,Charts,Detail,Drawer,Field,Head,Ic,Page,Panel,PatientWho,Pill,Ring,Tabs,Tiles,Unread,cx,fill,useLang,useToast,type Lang} from "./Kit";
import {PrintRowsButton} from "../../../drawn-support/PrintRowsButton";

type Task=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DONE=["PERFORMED","REVIEWED","CHECKED","VERIFIED"],CLOSED=[...DONE,"NOT_DONE","CANCELLED"];
const urgentTask=(x:Task)=>["URGENT","STAT","ASAP"].includes(s(x.priority).toUpperCase());
const isOpen=(x:Task)=>!CLOSED.includes(s(x.status).toUpperCase());
/** The drawn icon of each kind of task (2-doctor.html tIcon), read from the task's kind and its words, in English or French. */
const taskIcon=(x:Task)=>{const w=[x.categoryCode,x.categoryDisplay,x.description].map(s).join(" ");
 return /result|review|r[ée]sultat|revoir/i.test(w)?FlaskConical:/\bsign\b|\bsigne[rz]\b|signature|summary|r[ée]sum[ée]|compte rendu/i.test(w)?Signature:/pressure|vital|temperature|tension|constante|temp[ée]rature/i.test(w)?HeartPulse
  :/dose|medic|m[ée]dic|antimalarial|antipalud/i.test(w)?PillIcon:/\bcall|phone|appel|t[ée]l[ée]phon/i.test(w)?Phone:ListChecks;};
type Tab="mine"|"missed"|"assigned"|"completed";
const TEXT={
 en:{title:"Tasks",line:"What you must do, and what you asked others to do.",incident:"Report incident",newTask:"New task",tiles:"Tasks",forMe:"For me",urgent:"Urgent",missed:"Missed",
  waitingFor:"I am waiting for",completed:"Completed",tabs:"Task lists",mine:"Assigned to me",assigned:"I assigned",doFirst:"Urgent — do first",other:"Other tasks",from:"From",givenTo:"Given to",
  due:"Due",me:"Me",late:"Missed · {t} late",routine:"Routine",done:"Done",details:"Details",remind:"Remind",wardLevel:"Whole ward",what:"your tasks",whatMine:"the tasks you gave",
  charts:"Task charts",byUrgency:"Open tasks by urgency",doneOpen:"Done and open",open:"open",openWord:"Open",doneWord:"Done",task:"Task",openRecord:"Open patient record",item:"Item",
  to:"To",instructions:"Instructions",noInstructions:"No instructions written",lateLine:"This is {t} late. Do it now, give the reason, or report it.",reportIncident:"Report as incident",
  record:"Record what you did",result:"Result",note:"Note, or reason if you skip",markDone:"Mark done",writeFirst:"Write the result or a note first",comments:"Comments",noComments:"No comments yet.",
  add:"Add",history:"History",pass:"Pass to someone else",reassign:"Reassign",cancel:"Cancel task",cancelReason:"Why it is cancelled",choose:"Choose",recorded:"Task completed",
  passed:"Task passed to {n}",cancelled:"Task cancelled",refused:"Not recorded: ",saving:"Saving…",remindNow:"Remind now",stopRepeat:"Stop repeating",stopDone:"Repeating stopped.",repeatBad:"Choose how often and how many times (2 to 366).",repeatNote:"Each time it is done, the next occurrence is created.",what2:"What needs doing",
  patientOpt:"Patient (optional)",noPatient:"No patient",giveTo:"Give it to",howOften:"How often",firstTime:"First time (hour)",times:"Number of times",priority:"Priority",assign:"Assign",
  once:"Once",daily:"Every day",weekly:"Every week",noTaskService:"Not available yet: the task service takes a new task from the head of department, with a ward and a task kind; a doctor's task to a colleague has no service.",
  remindSent:"Reminder sent to {n}.",remindFailed:"The reminder could not be sent. Try again.",scopePatient:"For a patient",scopeWard:"Whole ward",dueAt:"Due",category:"Task kind",
  noPolicy:"No active task kind is set up, so a task cannot be given yet. An administrator sets this up.",policyDown:"The task kinds could not be read.",needFull:"Write what to do, choose who does it, a task kind and when it is due.",taskGiven:"Task given to {n}.",refused2:"Not recorded: ",
  noRepeat:"Not available yet: the task service has no repeating tasks.",noRemind:"Not available yet: the task service has no reminder.",reminded:"Reminder sent",noComment:"Not available yet: the task service keeps no comments.",
  noIncident:"Not available yet: patient-safety incident reporting has no service.",created:"{n} created the task",assignedEv:"{n} gave it to {m}",accepted:"{n} accepted it",performed:"{n} did it",
  notDone:"{n} recorded it was not done",cancelledEv:"{n} cancelled it",escalated:"It was escalated",verified:"{n} checked it",someone:"Someone",you:"You",none:"No task in this list."},
 fr:{title:"Tâches",line:"Ce que vous devez faire et ce que vous avez demandé.",incident:"Signaler un incident",newTask:"Nouvelle tâche",tiles:"Tâches",forMe:"Pour moi",urgent:"Urgentes",missed:"Manquées",
  waitingFor:"J’attends",completed:"Terminées",tabs:"Listes de tâches",mine:"Attribuées à moi",assigned:"Que j’ai confiées",doFirst:"Urgent — à faire d’abord",other:"Autres tâches",from:"De",givenTo:"Confiée à",
  due:"Échéance",me:"Moi",late:"Manquée · {t} de retard",routine:"Normal",done:"Fait",details:"Détails",remind:"Rappeler",wardLevel:"Tout le service",what:"vos tâches",whatMine:"les tâches que vous avez confiées",
  charts:"Graphiques des tâches",byUrgency:"Tâches ouvertes par urgence",doneOpen:"Faites et ouvertes",open:"ouvertes",openWord:"Ouvertes",doneWord:"Faites",task:"Tâche",openRecord:"Ouvrir le dossier patient",item:"Élément",
  to:"À",instructions:"Instructions",noInstructions:"Aucune consigne écrite",lateLine:"Elle a {t} de retard. Faites-la maintenant, donnez la raison, ou signalez-la.",reportIncident:"Signaler comme incident",
  record:"Noter ce que vous avez fait",result:"Résultat",note:"Note, ou motif si vous ignorez",markDone:"Marquer comme faite",writeFirst:"Écrivez d’abord le résultat ou une note",comments:"Commentaires",noComments:"Aucun commentaire.",
  add:"Ajouter",history:"Historique",pass:"Passer à quelqu’un d’autre",reassign:"Réattribuer",cancel:"Annuler la tâche",cancelReason:"Raison de l’annulation",choose:"Choisir",recorded:"Tâche terminée",
  passed:"Tâche confiée à {n}",cancelled:"Tâche annulée",refused:"Non enregistré : ",saving:"Enregistrement…",remindNow:"Relancer maintenant",stopRepeat:"Arrêter la répétition",stopDone:"Répétition arrêtée.",repeatBad:"Choisissez la fréquence et le nombre de fois (2 à 366).",repeatNote:"À chaque fois qu’elle est faite, la prochaine occurrence est créée.",what2:"Ce qu’il faut faire",
  patientOpt:"Patient (facultatif)",noPatient:"Aucun patient",giveTo:"La confier à",howOften:"Fréquence",firstTime:"Première heure",times:"Nombre de fois",priority:"Priorité",assign:"Attribuer",
  once:"Une fois",daily:"Tous les jours",weekly:"Toutes les semaines",noTaskService:"Pas encore disponible : le service des tâches reçoit une nouvelle tâche du chef de service, avec un service et un type de tâche ; une tâche d’un médecin à un collègue n’a pas de service.",
  remindSent:"Rappel envoyé à {n}.",remindFailed:"Le rappel n’a pas pu être envoyé. Réessayez.",scopePatient:"Pour un patient",scopeWard:"Tout le service",dueAt:"Échéance",category:"Type de tâche",
  noPolicy:"Aucun type de tâche actif n’est configuré : une tâche ne peut pas encore être confiée. Un administrateur le configure.",policyDown:"Les types de tâche n’ont pas pu être lus.",needFull:"Écrivez quoi faire, choisissez qui le fait, un type de tâche et l’échéance.",taskGiven:"Tâche confiée à {n}.",refused2:"Non enregistré : ",
  noRepeat:"Pas encore disponible : le service des tâches n’a pas de tâches répétées.",noRemind:"Pas encore disponible : le service des tâches n’a pas de relance.",reminded:"Rappel envoyé",noComment:"Pas encore disponible : le service des tâches ne garde pas de commentaires.",
  noIncident:"Pas encore disponible : le signalement des incidents de sécurité des patients n’a pas de service.",created:"{n} a créé la tâche",assignedEv:"{n} l’a confiée à {m}",accepted:"{n} l’a acceptée",performed:"{n} l’a faite",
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
 /** A reminder is a message: without the messages module there is no such button. */
 const messages=useModuleOn("M37");
 const lang=useLang(asked),t=TEXT[lang];
 const [tick,setTick]=useState(0);
 const mine=useTasks("my-tasks",tick),given=useTasks("tasks-assigned-by-me",tick);
 const staff=useStaffDirectory();
 const all=useMemo(()=>[...mine.rows,...given.rows],[mine.rows,given.rows]);
 const who=usePatientIdentities(all.map(x=>s(x.patientId)).filter(id=>UUID.test(id)).map(id=>id.toLowerCase()));
 const [tab,setTab]=useState<Tab>("mine");
 const [open,setOpen]=useState<{task:Task;mineSide:boolean}|null>(null),[creating,setCreating]=useState(false);
 useAutoRefresh(()=>setTick(n=>n+1),!open&&!creating);
 const [toast,say,sayFailed]=useToast();
 const myOpen=mine.rows.filter(isOpen),givenOpen=given.rows.filter(isOpen);
 const missed=[...myOpen,...givenOpen].filter(x=>x.overdue===true);
 const completed=[...mine.rows,...given.rows].filter(x=>DONE.includes(s(x.status).toUpperCase()));
 const ready=mine.phase==="ready",readyGiven=given.phase==="ready";
 const [urgentOnly,setUrgentOnly]=useState(false);
 const byTab=tab==="mine"?myOpen:tab==="missed"?missed:tab==="assigned"?givenOpen:completed;
 const list=urgentOnly?byTab.filter(urgentTask):byTab;
 const pick=(next:Tab)=>{setTab(next);setUrgentOnly(false);};
 const phase=tab==="assigned"?given.phase:tab==="mine"?mine.phase:(ready||readyGiven?"ready":mine.phase);
 const name=(ref:unknown)=>staff.find(s(ref))?.displayName??null;
 const isGiven=(x:Task)=>given.rows.includes(x);
 /** Remind: the task service has no reminder command, so the reminder is sent to the assignee as an internal message
  *  (M37 compose, the reception Messages pattern). One command id per reminder attempt set of words. */
 const reminderIds=useRef(intentIds()).current;
 const remindTask=async(x:Task)=>{const to=s(x.assignedTo);if(!UUID.test(to)){sayFailed(t.remindFailed);return;}
  const words=(s(x.description)||s(x.categoryDisplay)||t.task)+(s(x.dueAt)?" — "+showTime(s(x.dueAt)):"");
  const intent=to+"|"+lang+"|"+words,key=reminderIds.id(intent);
  try{const r=await sendSave("operations","/api/operations/proxy/connectors/M37/compose",{body:{recipientRef:"staff:"+to.toLowerCase(),title:t.remind+": "+words.slice(0,120),body:words.slice(0,500),severity:"MEDIUM",locale:lang,commandId:key},key});reminderIds.settle(intent,r.status);
   if(r.ok)say(fill(t.remindSent,{n:name(x.assignedTo)??"—"}));else sayFailed(LOST_CODE.test(r.code)?answerLostText(lang):t.remindFailed);}catch{sayFailed(t.remindFailed);}};
 /** One task as drawn, with its patient, due time and the late warning in words. */
 const card=(x:Task)=>{const id=s(x.taskId),pid=s(x.patientId).toLowerCase(),urgent=urgentTask(x),late=x.overdue===true&&typeof x.overdueSeconds==="number"?x.overdueSeconds:null,side=isGiven(x),closed=!isOpen(x);
  return <div key={id+(side?"g":"m")} className={cx.item}>
   <span className={cx.ico} data-tone={urgent?"urg":undefined} aria-hidden="true"><Ic icon={taskIcon(x)}/></span>
   <span className={cx.itemMain}><b>{s(x.description)||s(x.categoryDisplay)||"—"}</b><small>{UUID.test(pid)?patientLabel(who[pid]?{...who[pid],age:null}:undefined,lang):t.wardLevel}</small></span>
   <span className={cx.itemFrom}><small>{side?t.givenTo:t.from}</small><span className={cx.f}><b>{side?name(x.assignedTo)??"—":x.assignedBy?name(x.assignedBy)??"—":"—"}</b></span></span>
   <span className={cx.itemDue}><small>{t.due}</small><b><Ic icon={Clock}/> {s(x.dueAt)?showTime(s(x.dueAt)):"—"}</b></span>
   {closed?<Pill tone="ok">{t.done}</Pill>:late!==null?<Pill tone="urg">{fill(t.late,{t:lateBy(late,lang)})}</Pill>:urgent?<Pill tone="urg" icon={AlertTriangle}>{priorityLabel(s(x.priority).toUpperCase(),lang)}</Pill>:<Pill tone="rou" icon={CircleCheck}>{t.routine}</Pill>}
   <span className={cx.f+" "+cx.rowActs} data-row-actions="">
    {!closed&&!side&&<Btn primary icon={Check} onClick={()=>setOpen({task:x,mineSide:true})}>{t.done}</Btn>}
    {!closed&&side&&messages&&<Btn icon={Bell} onClick={()=>void remindTask(x)}>{t.remind}</Btn>}
    <Btn icon={Eye} onClick={()=>setOpen({task:x,mineSide:!side})}>{t.details}</Btn>
   </span>
  </div>;};
 const urgentRows=list.filter(urgentTask),otherRows=list.filter(x=>!urgentTask(x));
 return <Page data-drawn-doctor="tasks">
  <Head icon={ListChecks} title={t.title} line={t.line} id="tk-title" actions={<>
   <PrintRowsButton lang={lang} className={cx.sm} disabled={phase!=="ready"||!list.length} make={()=>({title:t.title,filters:[{mine:t.mine,missed:t.missed,assigned:t.assigned,completed:t.completed}[tab],urgentOnly&&t.urgent],
    cols:[t.task,"Patient",t.from,t.givenTo,t.due,lang==="fr"?"État":"State"],
    rows:list.map(x=>{const pid=s(x.patientId).toLowerCase(),side=isGiven(x);return [{text:s(x.description)||s(x.categoryDisplay)||null,strong:true},UUID.test(pid)?patientLabel(who[pid]?{...who[pid],age:null}:undefined,lang):t.wardLevel,
     x.assignedBy?name(x.assignedBy):null,side||x.assignedTo?name(x.assignedTo):null,s(x.dueAt)?showTime(s(x.dueAt)):null,
     !isOpen(x)?t.done:x.overdue===true?{text:t.missed,tone:"urgent" as const}:urgentTask(x)?{text:priorityLabel(s(x.priority).toUpperCase(),lang),tone:"urgent" as const}:t.routine];})})}/>
   <Btn icon={OctagonAlert} href={screenPath("M40-S02")}>{t.incident}</Btn>
   <Btn primary icon={Plus} onClick={()=>setCreating(true)}>{t.newTask}</Btn></>}/>
  <Tiles label={t.tiles} items={[
   {key:"me",icon:Inbox,label:t.forMe,value:ready?myOpen.length:null,why:t.what,onSelect:()=>pick("mine"),selected:tab==="mine"&&!urgentOnly},
   {key:"urgent",icon:AlertTriangle,label:t.urgent,value:ready&&readyGiven?[...myOpen,...givenOpen].filter(urgentTask).length:null,why:t.what,onSelect:()=>setUrgentOnly(v=>!v),selected:urgentOnly},
   {key:"missed",icon:Clock,label:t.missed,value:ready&&readyGiven?missed.length:null,why:t.what,onSelect:()=>pick("missed"),selected:tab==="missed"&&!urgentOnly},
   {key:"waiting",icon:Send,label:t.waitingFor,value:readyGiven?givenOpen.length:null,why:t.whatMine,onSelect:()=>pick("assigned"),selected:tab==="assigned"&&!urgentOnly},
   {key:"done",icon:CircleCheck,label:t.completed,value:ready&&readyGiven?completed.length:null,why:t.what,onSelect:()=>pick("completed"),selected:tab==="completed"&&!urgentOnly}]}/>
  <Tabs idPrefix="tk" label={t.tabs} active={tab} onChange={pick} tabs={[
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
  {creating&&<NewTask lang={lang} people={staff.entries.filter(e=>e.userRef).map(e=>({ref:e.userRef!,name:e.displayName}))} onClose={()=>setCreating(false)} onDone={m=>{setCreating(false);say(m);setTick(n=>n+1);}}/>}
  {toast}
 </Page>;
}

function TaskDrawer({task,mineSide,lang,who,name,staff,onClose,onDone}:{task:Task;mineSide:boolean;lang:Lang;who:ReturnType<typeof usePatientIdentities>;name:(r:unknown)=>string|null;
 staff:{ref:string;name:string}[];onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang],messages=useModuleOn("M37");
 const cmds=useRef(commandIds(uuidV4)).current;
 const [detail,setDetail]=useState<Task>(task),[result,setResult]=useState(""),[note,setNote]=useState(""),[to,setTo]=useState(""),[reason,setReason]=useState(""),[error,setError]=useState(""),[busy,setBusy]=useState("");
  const [commentText,setCommentText]=useState(""),[comments,setComments]=useState<Record<string,unknown>[]|null>(null);
 const id=s(task.taskId).toLowerCase(),pid=s(task.patientId).toLowerCase(),urgent=urgentTask(task),open=isOpen(detail),late=detail.overdue===true&&typeof detail.overdueSeconds==="number"?detail.overdueSeconds:null;
 useEffect(()=>{let live=true;void nursingCall("GET","tasks/"+id).then(r=>{if(live&&r.ok)setDetail(r.data as Task);});return()=>{live=false;};},[id]);
  useEffect(()=>{let live=true;void nursingCall("GET","tasks/"+id+"/comments").then(r=>{if(live&&r.ok)setComments(Array.isArray(r.data.items)?r.data.items as Record<string,unknown>[]:[]);});return()=>{live=false;};},[id]);
  const loadComments=async()=>{const r=await nursingCall("GET","tasks/"+id+"/comments");if(r.ok&&Array.isArray(r.data.items))setComments(r.data.items as Record<string,unknown>[]);};
  const postComment=async()=>{const words=commentText.trim();if(!words)return;const inputs={task:id,body:words};setBusy("comment");setError("");
   const r=await nursingCall("POST","tasks/"+id+"/comments",{commandId:cmds.id("comment",inputs),body:words});setBusy("");
   if(!r.ok){setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
   cmds.done("comment",inputs);setCommentText("");await loadComments();};
  const stopRepeating=async()=>{const inputs={task:id,version:Number(detail.version)};setBusy("stopRepeat");setError("");
   const r=await nursingCall("POST","tasks/"+id+"/stop-repeating",{commandId:cmds.id("stopRepeat",inputs),expectedVersion:Number(detail.version)});setBusy("");
   if(!r.ok){setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
   cmds.done("stopRepeat",inputs);onDone(t.stopDone);};
 /** Sends one step of the task with the version read. Its command id is kept until the service confirms, so a retry records the step once. */
 const send=async(kind:"perform"|"assign"|"cancel",body:Record<string,unknown>,okWords:string)=>{
  const inputs={task:id,version:detail.version,kind,...body};
  setBusy(kind);setError("");
  const r=await nursingCall("POST","tasks/"+id+"/"+kind,{commandId:cmds.id(kind,inputs),expectedVersion:Number(detail.version),...body});
  setBusy("");
  if(!r.ok){setError(refusedWith(t.refused,r.error,refusal(r.error,lang,serverMessage)));return;}
  cmds.done(kind,inputs);onDone(okWords);
 };
 const reminderIds=useRef(intentIds()).current;
 const remindNow=async()=>{const to=s(detail.assignedTo);if(!UUID.test(to)){setError(t.remindFailed);return;}
   const words=(s(detail.description)||s(detail.categoryDisplay)||t.task)+(s(detail.dueAt)?" — "+showTime(s(detail.dueAt)):"");
   const intent=to+"|"+lang+"|"+words,key=reminderIds.id(intent);
   try{const r=await sendSave("operations","/api/operations/proxy/connectors/M37/compose",{body:{recipientRef:"staff:"+to.toLowerCase(),title:t.remind+": "+words.slice(0,120),body:words.slice(0,500),severity:"MEDIUM",locale:lang,commandId:key},key});reminderIds.settle(intent,r.status);
    if(r.ok)onDone(fill(t.remindSent,{n:name(detail.assignedTo)??"—"}));else setError(LOST_CODE.test(r.code)?answerLostText(lang):t.remindFailed);}catch{setError(t.remindFailed);}};
  const markDone=()=>{const words=[result.trim()&&t.result+": "+result.trim(),note.trim()].filter(Boolean).join(". ");
  if(!words){setError(t.writeFirst);return;}const long=tooLong(lang,t.result+" + "+t.note,words,500);if(long){setError(long);return;}void send("perform",{note:words},t.recorded);};
 const events=Array.isArray(detail.events)?(detail.events as Task[]):[];
 const evWords=(e:Task)=>{const n=name(e.actorId)??t.someone,m=name(e.targetActorId)??t.someone;
  switch(s(e.type).toUpperCase()){case "CREATED":return fill(t.created,{n});case "ASSIGNED":return fill(t.assignedEv,{n,m});case "ACCEPTED":return fill(t.accepted,{n});
   case "PERFORMED":return fill(t.performed,{n});case "NOT_DONE":return fill(t.notDone,{n});case "CANCELLED":return fill(t.cancelledEv,{n});case "VERIFIED":return fill(t.verified,{n});case "ESCALATED":return t.escalated;default:return s(e.type);}};
 return <Drawer title={t.task} onClose={onClose} lang={lang}>
  <div className={cx.who}><span className={cx.ico} data-tone={urgent?"urg":undefined} aria-hidden="true"><Ic icon={taskIcon(task)}/></span>
   <span><b className={cx.n}>{s(task.description)||s(task.categoryDisplay)||"—"}</b>
    <span className={cx.rowActs}>{urgent?<Pill tone="urg" icon={AlertTriangle}>{priorityLabel(s(task.priority).toUpperCase(),lang)}</Pill>:<Pill tone="rou">{t.routine}</Pill>}
     <Pill tone={open?"warn":"ok"}>{open?t.openWord:t.done}</Pill>{late!==null&&<Pill tone="urg">{fill(t.late,{t:lateBy(late,lang)})}</Pill>}</span></span></div>
  <div className={cx.gap10}/>
  {UUID.test(pid)&&<div className={cx.card}><PatientWho who={who[pid]} lang={lang}/><div className={cx.gap10}/>
   <PatientTaskLink screen="M01-S03" patient={pid} encounter={s(task.encounterId)||null} className={cx.sm}><Ic icon={User}/>{t.openRecord}</PatientTaskLink></div>}
  <div className={cx.gap10}/>
  <Detail lang={lang} rows={[[t.from,mineSide?name(detail.assignedBy)??"—":t.me],[t.to,mineSide?t.me:name(detail.assignedTo)??"—"],[t.due,s(detail.dueAt)?showTime(s(detail.dueAt)):"—"],[t.instructions,s(detail.instructions)||t.noInstructions],...(s(detail.remindedAt)?[[t.reminded,showTime(s(detail.remindedAt))] as [string,string]]:[])]}/>
  {late!==null&&open&&<><div className={cx.gap10}/><p className={cx.pill+" "+cx.urg} role="alert"><Ic icon={AlertTriangle}/>{fill(t.lateLine,{t:lateBy(late,lang)})}</p>
   <div className={cx.gap10}/><Btn icon={OctagonAlert} href={screenPath("M40-S02")}>{t.reportIncident}</Btn></>}
  {open&&mineSide&&<><div className={cx.gap10}/><div className={cx.card}><h3 className={cx.chartTitle}><Ic icon={Pencil}/>{t.record}</h3>
   <Field id="tk-result" label={t.result}><input id="tk-result" className={cx.in} value={result} onChange={e=>setResult(e.target.value)}/></Field>
   <Field id="tk-note" label={t.note}><input id="tk-note" className={cx.in} value={note} onChange={e=>setNote(e.target.value)}/></Field>
   <Btn primary icon={Check} busy={busy==="perform"} onClick={markDone}>{busy==="perform"?t.saving:t.markDone}</Btn></div></>}
  {open&&!mineSide&&messages&&<Acts><Btn icon={Bell} onClick={()=>void remindNow()}>{t.remindNow}</Btn></Acts>}
  {error&&<p className={cx.note} role="alert">{error}</p>}
  <div className={cx.gap10}/>
  <h3 className={cx.chartTitle}><Ic icon={MessageSquare}/>{t.comments}</h3>
  {comments&&comments.length?<ol className={cx.lines}>{comments.map(c=><li key={String(c.seq)} className={cx.line}><b>{s(c.at)?showTime(s(c.at),{part:"time"}):"—"}</b><span>{s(c.body)}</span></li>)}</ol>:<small>{t.noComments}</small>}
  <div className={cx.bar}><input className={cx.in} aria-label={t.comments} value={commentText} onChange={e=>setCommentText(e.target.value)}/><Btn primary icon={Send} busy={busy==="comment"} onClick={()=>void postComment()}>{t.add}</Btn></div>
  <h3 className={cx.chartTitle}><Ic icon={History}/>{t.history}</h3>
  <ol className={cx.lines}>{events.slice().reverse().map(e=><li key={String(e.seq)} className={cx.line}><b>{s(e.at)?showTime(s(e.at),{part:"time"}):"—"}</b><span>{evWords(e)}</span></li>)}</ol>
  {open&&<><div className={cx.gap10}/>
   <Field id="tk-to" label={t.pass}><select id="tk-to" className={cx.in} value={to} onChange={e=>setTo(e.target.value)}><option value="">{t.choose}</option>
    {staff.filter(p=>p.ref.toLowerCase()!==s(detail.assignedTo).toLowerCase()).map(p=><option key={p.ref} value={p.ref}>{p.name}</option>)}</select></Field>
   <Acts>
    <Btn icon={ArrowLeftRight} busy={busy==="assign"} onClick={()=>{if(to)void send("assign",{assigneeId:to.toLowerCase()},fill(t.passed,{n:staff.find(p=>p.ref===to)?.name??""}));}}>{t.reassign}</Btn>
    {!mineSide&&messages&&<Btn icon={Bell} onClick={()=>void remindNow()}>{t.remind}</Btn>}
    {!mineSide&&(detail.repeatInterval&&!detail.repeatStopped?<Btn icon={X} busy={busy==="stopRepeat"} onClick={()=>void stopRepeating()}>{t.stopRepeat}</Btn>:<Btn icon={X} why={t.noRepeat}>{t.stopRepeat}</Btn>)}
   </Acts>
   <div className={cx.gap10}/>
   <Field id="tk-cancel" label={t.cancelReason}><select id="tk-cancel" className={cx.in} value={reason} onChange={e=>setReason(e.target.value)}><option value="">{t.choose}</option>
    {NURSING_REASONS.task.map(r=><option key={r.code} value={r.code}>{r[lang]}</option>)}</select></Field>
   <Btn red icon={X} busy={busy==="cancel"} onClick={()=>{if(reason)void send("cancel",{reasonCode:reason},t.cancelled);}}>{t.cancel}</Btn>
  </>}
 </Drawer>;
}

/** "New task", as drawn, wired to the nursing task service's directed-task commands (the same path the inpatient drawer uses):
 *  a patient task (patient + visit) or a whole-ward task, an ACTIVE governed task kind, one command id per intent. Repeating
 *  tasks ("How often / First time / Number of times") have no service field: drawn, disabled, with the reason. */
export function NewTask({lang,people,prefill,onClose,onDone}:{lang:Lang;people:{ref:string;name:string}[];prefill?:{assignee?:string;patient?:string;encounter?:string;what?:string;urgent?:boolean};onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const facility=useFacilityProfile();
 const [scope,setScope]=useState<"patient"|"ward">(prefill?.patient?"patient":"ward");
 const [patient,setPatient]=useState(prefill?.patient??""),[encounter,setEncounter]=useState(prefill?.encounter??""),[ward,setWard]=useState("");
 const [what,setWhat]=useState((prefill?.what??"").slice(0,500)),[ins,setIns]=useState(""),[to,setTo]=useState(prefill?.assignee??""),[due,setDue]=useState(""),[pri,setPri]=useState(prefill?.urgent?"URGENT":"ROUTINE");
  const [often,setOften]=useState("ONCE"),[firstHour,setFirstHour]=useState("08"),[times,setTimes]=useState("3");
 const [policies,setPolicies]=useState<{rows:Record<string,unknown>[];failed:boolean}|null>(null),[policy,setPolicy]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const cmds=useRef(commandIds(uuidV4)).current;
 useEffect(()=>{let live=true;void nursingCall("GET","policies").then(r=>{if(!live)return;const p=r.ok?r.data.policies:null;
  setPolicies(Array.isArray(p)?{rows:p.filter(x=>x&&typeof x==="object"&&(x as Record<string,unknown>).status==="ACTIVE") as Record<string,unknown>[],failed:false}:{rows:[],failed:true});});
  return()=>{live=false;};},[]);
 const active=policies?.rows??[];
 /** Creates a task for a member of staff, once or repeated (2 to 366 times). Times are the hospital's, not the device's. Needs an active task rule of
  * the hospital. */
 const assign=async()=>{
  const pol=active.length===1?active[0]:active.find(p=>String(p.policyId)===policy);
  let dueAt=due?facilityInputToIso(due,facility.timeZone||undefined):"";let repeatInterval:string|undefined,repeatTotal:number|undefined;
  if(often!=="ONCE"){const total=Number(times);if(!due||!Number.isInteger(total)||total<2||total>366){setError(t.repeatBad);return;}
   repeatInterval=often;repeatTotal=total;const withHour=facilityInputToIso(due.slice(0,10)+"T"+firstHour+":00",facility.timeZone||undefined);if(withHour)dueAt=withHour;}
  const req=directedTaskRequest({scope,ward,encounter,patient,policy:pol?{categorySystem:String(pol.categorySystem??""),categoryCode:String(pol.categoryCode??"")}:null,
   categoryDisplay:what.trim().slice(0,200),description:what,instructions:ins,priority:pri,
   dueAt,assignee:to,repeatInterval,repeatTotal});
  if(!req.ok){setError(policies?.failed?t.policyDown:!active.length?t.noPolicy:t.needFull);return;}
  setBusy(true);setError("");
  const r=await nursingCall("POST",req.route,{commandId:cmds.id("create",req),...req.body});
  setBusy(false);
  if(!r.ok){setError(t.refused2+refusal(r.error,lang,serverMessage));return;}
  cmds.done("create",req);
  onDone(fill(t.taskGiven,{n:people.find(p=>p.ref===to)?.name??"—"}));};
 return <Drawer title={t.newTask} onClose={onClose} lang={lang}>
  <Field id="nt-scope" label={t.scopePatient}><select id="nt-scope" className={cx.in} value={scope} onChange={e=>setScope(e.target.value as typeof scope)}>
   <option value="patient">{t.scopePatient}</option><option value="ward">{t.scopeWard}</option></select></Field>
  {scope==="patient"?<>
   <PatientPicker id="nt-pt" lang={lang} label={t.patientOpt} value={patient} onChange={v=>{setPatient(v);setEncounter("");}}/>
   {patient&&<EncounterPicker id="nt-enc" lang={lang} patient={patient} value={encounter} onChange={setEncounter}/>}
  </>:<WardPicker id="nt-ward" lang={lang} value={ward} onChange={setWard}/>}
  <Field id="nt-what" label={t.what2}><input id="nt-what" className={cx.in} maxLength={500} value={what} onChange={e=>setWhat(e.target.value)}/></Field>
  <Field id="nt-ins" label={t.instructions}><textarea id="nt-ins" className={cx.in} maxLength={2000} value={ins} onChange={e=>setIns(e.target.value)}/></Field>
  <Field id="nt-to" label={t.giveTo}><select id="nt-to" className={cx.in} value={to} onChange={e=>setTo(e.target.value)}>
   <option value="">—</option>{people.map(p=><option key={p.ref} value={p.ref}>{p.name}</option>)}</select></Field>
  {active.length>1&&<Field id="nt-kind" label={t.category}><select id="nt-kind" className={cx.in} value={policy} onChange={e=>setPolicy(e.target.value)}>
   <option value="">—</option>{active.map(p=><option key={String(p.policyId)} value={String(p.policyId)}>{p.categoryDisplay?String(p.categoryDisplay):stateLabel(p.categoryCode,lang)}</option>)}</select></Field>}
  {policies&&!active.length&&<span className={cx.why}>{policies.failed?t.policyDown:t.noPolicy}</span>}
  <Field id="nt-due" label={t.dueAt}><DateInput id="nt-due" type="datetime-local" className={cx.in} value={due} onChange={e=>setDue(e.target.value)}/></Field>
  <Field id="nt-pri" label={t.priority}><select id="nt-pri" className={cx.in} value={pri} onChange={e=>setPri(e.target.value)}>
   {["ROUTINE","URGENT","ASAP","STAT"].map(c=><option key={c} value={c}>{priorityLabel(c,lang)}</option>)}</select></Field>
  <Field id="nt-often" label={t.howOften}><select id="nt-often" className={cx.in} value={often} onChange={e=>setOften(e.target.value)}><option value="ONCE">{t.once}</option><option value="DAILY">{t.daily}</option><option value="WEEKLY">{t.weekly}</option></select></Field>
  <Field id="nt-first" label={t.firstTime}><select id="nt-first" className={cx.in} value={firstHour} onChange={e=>setFirstHour(e.target.value)} disabled={often==="ONCE"}>{Array.from({length:24},(_,h)=><option key={h} value={String(h).padStart(2,"0")}>{String(h).padStart(2,"0")}:00</option>)}</select></Field>
  <Field id="nt-times" label={t.times}><input id="nt-times" type="number" min={2} max={366} className={cx.in} value={times} onChange={e=>setTimes(e.target.value)} disabled={often==="ONCE"}/></Field>
  {often!=="ONCE"&&<span className={cx.why}>{t.repeatNote}</span>}
  {error&&<p role="alert">{error}</p>}
  <Acts><Btn primary icon={Check} busy={busy} onClick={()=>void assign()}>{t.assign}</Btn></Acts>
 </Drawer>;
}
export default DoctorTasks;
