"use client";
/**
 * Tasks as drawn (2-doctor.html, menu "Tasks", 13 Dec 2026): head card with "Report incident" and "New task", the five tiles (For me, Urgent,
 * Missed, I am waiting for, Completed), the Assigned to me / Missed / I assigned / Completed tabs, the tasks grouped "Urgent — do first" and
 * "Other tasks" (title, patient, From, Due, state, Done and Details), and the two charts.
 *
 * Read: the tasks given to the doctor (/api/nursing/proxy/my-tasks, M10). Done is the task's own "perform" command (one command id per intent,
 * kept while the answer is unknown, the version sent back), exactly as on the nurse's task list; Details opens the task screen. The tasks the
 * doctor gave to others have no read for the doctor yet: "I assigned" and "I am waiting for" say so.
 */
import {useEffect,useMemo,useRef,useState} from "react";
import Link from "next/link";
import {AlertTriangle,CalendarClock,Check,CircleCheck,ClipboardList,Clock,Hourglass,ListChecks,ListTodo,OctagonAlert,PieChart,BarChart3,Plus,Send,TriangleAlert} from "lucide-react";
import {nursingCall} from "../../../../lib/nursing/client";
import {commandIds,nurseActions,priorityLabel,refusal} from "../../../../lib/nursing/task-direction";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {uuidV4} from "../../../../lib/uuid";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import {StateMessage} from "../../kit";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,drawn} from "../DrawnPage";
import {CountRing,CountRows,DrawnChart,DrawnCharts,NotConnected,drawnMore} from "../DrawnMore";
import {NoFigure,Pill,fill,pageKit as k,useOpenable,usePageLang,type Lang} from "./PageKit";

type Task=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const DONE=["PERFORMED","REVIEWED","CHECKED"];
const CLOSED=[...DONE,"NOT_DONE","CANCELLED"];
const urgentTask=(x:Task)=>["URGENT","STAT","ASAP"].includes(s(x.priority).toUpperCase());
type Tab="mine"|"missed"|"assigned"|"completed";
const TEXT={
 en:{title:"Tasks",line:"What you must do, and what you asked others to do.",incident:"Report incident",newTask:"New task",tiles:"Tasks",
  forMe:"For me",urgent:"Urgent",missed:"Missed",waitingFor:"I am waiting for",completed:"Completed",tabs:"Task lists",mine:"Assigned to me",assigned:"I assigned",
  doFirst:"Urgent — do first",other:"Other tasks",from:"From",due:"Due",late:"Missed · {t} late",routine:"Routine",done:"Done",details:"Details",saving:"Saving…",
  wardLevel:"Whole ward",none:"No task in this list.",reading:"Reading your tasks…",failed:"Your tasks could not be read. This does not mean you have none.",
  denied:"Tasks are not open to your role here, or nursing tasks are not switched on.",assignedNotYet:"The tasks you gave to others are not connected to the doctor's pages yet.",
  fromNotYet:"Who gave each task is not sent with the task yet.",recorded:"Recorded as done.",refused:"Not recorded: ",
  charts:"Task charts",byUrgency:"Open tasks by urgency",doneOpen:"Done and open",open:"open",openWord:"Open",doneWord:"Done"},
 fr:{title:"Tâches",line:"Ce que vous devez faire, et ce que vous avez demandé aux autres.",incident:"Signaler un incident",newTask:"Nouvelle tâche",tiles:"Tâches",
  forMe:"Pour moi",urgent:"Urgentes",missed:"Manquées",waitingFor:"J’attends",completed:"Terminées",tabs:"Listes de tâches",mine:"Qui me sont confiées",assigned:"Que j’ai confiées",
  doFirst:"Urgent — à faire d’abord",other:"Autres tâches",from:"De",due:"Échéance",late:"Manquée · {t} de retard",routine:"Routine",done:"Fait",details:"Détails",saving:"Enregistrement…",
  wardLevel:"Tout le service",none:"Aucune tâche dans cette liste.",reading:"Lecture de vos tâches…",failed:"Vos tâches n’ont pas pu être lues. Cela ne signifie pas que vous n’en avez aucune.",
  denied:"Les tâches ne sont pas ouvertes à votre rôle ici, ou les tâches infirmières ne sont pas activées.",assignedNotYet:"Les tâches que vous avez confiées ne sont pas encore reliées aux pages du médecin.",
  fromNotYet:"Qui a confié chaque tâche n’est pas encore envoyé avec la tâche.",recorded:"Enregistrée comme faite.",refused:"Non enregistrée : ",
  charts:"Graphiques des tâches",byUrgency:"Tâches ouvertes par urgence",doneOpen:"Faites et ouvertes",open:"ouvertes",openWord:"Ouvertes",doneWord:"Faites"},
} as const;
/** "3 h 30 min" / "3 h 30" from minutes. */
const lateBy=(min:number,lang:Lang)=>{const h=Math.floor(min/60),m=min%60;return h?h+" h "+(m?m+(lang==="fr"?"":" min"):"").trim():m+" min";};

export function TasksPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const cmds=useRef(commandIds(uuidV4)).current;
 const [tick,setTick]=useState(0),[rows,setRows]=useState<Task[]|null>(null),[phase,setPhase]=useState<"reading"|"ready"|"failed"|"denied">("reading");
 const [busy,setBusy]=useState(""),[notice,setNotice]=useState(""),[error,setError]=useState("");
 useEffect(()=>{let live=true;
  void nursingCall("GET","my-tasks",undefined,"limit=100").then(r=>{if(!live)return;
   const v=r.ok?r.data.tasks:null;
   if(Array.isArray(v)){setRows(v.filter(x=>x&&typeof x==="object") as Task[]);setPhase("ready");}
   else setPhase(!r.ok&&(r.status===401||r.status===403||r.status===404||r.status===503)?"denied":"failed");});
  return()=>{live=false;};},[tick]);
 const all=useMemo(()=>rows??[],[rows]);
 const who=usePatientIdentities(all.map(x=>s(x.patientId)).filter(id=>UUID.test(id)));
 const [tab,setTab]=useState<Tab>("mine");
 const [now]=useState(()=>Date.now());
 const openRows=all.filter(x=>!CLOSED.includes(s(x.status).toUpperCase()));
 const missed=openRows.filter(x=>x.overdue===true);
 const completed=all.filter(x=>DONE.includes(s(x.status).toUpperCase()));
 const list=tab==="mine"?openRows:tab==="missed"?missed:tab==="completed"?completed:null;
 const ready=phase==="ready";
 const fig=(n:number)=>ready?n:<NoFigure lang={lang}/>;
 const perform=async(task:Task)=>{
  const inputs={task:s(task.taskId),version:task.version};
  setBusy(s(task.taskId));setError("");setNotice("");
  const r=await nursingCall("POST","tasks/"+s(task.taskId).toLowerCase()+"/perform",{commandId:cmds.id("perform",inputs),expectedVersion:Number(task.version)});
  setBusy("");
  if(!r.ok){setError(t.refused+refusal(r.error,lang,serverMessage));if(r.error==="version_conflict")setTick(n=>n+1);return;}
  cmds.done("perform",inputs);setNotice(t.recorded);setTick(n=>n+1);
 };
 const detailsHref=open("M10-S03");
 const card=(x:Task)=>{const id=s(x.taskId),pid=s(x.patientId),urgent=urgentTask(x),due=s(x.dueAt),late=x.overdue===true&&due?Math.max(0,Math.floor((now-Date.parse(due))/60000)):null;
  const can=nurseActions(x,null);
  return <li key={id} className={k.item} data-tone={urgent?"urgent":"routine"}>
   <div>
    <b>{[s(x.categoryDisplay),s(x.description)].filter(Boolean).join(" — ")||"—"}</b>
    <p className={k.muted}>{UUID.test(pid)?patientLabel(who[pid]?{...who[pid],age:null}:undefined,lang):t.wardLevel}</p>
    <dl><div><dt>{t.from}</dt><dd>—</dd></div><div><dt>{t.due}</dt><dd><CalendarClock aria-hidden="true" width={14} height={14}/> {due?showTime(due):"—"}</dd></div></dl>
    {late!==null?<Pill tone="urgent"><TriangleAlert aria-hidden="true"/>{fill(t.late,{t:lateBy(late,lang)})}</Pill>:<Pill tone={urgent?"urgent":"info"}>{urgent?priorityLabel(s(x.priority).toUpperCase(),lang):t.routine}</Pill>}
   </div>
   <div className={k.actions}>
    {can.done&&<button type="button" className="button-primary" disabled={!!busy} aria-busy={busy===id||undefined} onClick={()=>void perform(x)}><Check aria-hidden="true"/>{busy===id?t.saving:t.done}</button>}
    {detailsHref&&<Link href={detailsHref} prefetch={false} className="button-secondary"><ClipboardList aria-hidden="true"/>{t.details}</Link>}
   </div>
  </li>;};
 const urgentRows=(list??[]).filter(urgentTask),otherRows=(list??[]).filter(x=>!urgentTask(x));
 const incidentHref=open("M40-S02");
 return <div className={drawnMore.page} data-drawn-tasks="">
  <DrawnHead icon={ListTodo} title={t.title} line={t.line} id="tk-title" actions={<>
   {incidentHref&&<Link href={incidentHref} prefetch={false} className="button-secondary"><OctagonAlert aria-hidden="true"/>{t.incident}</Link>}
   {detailsHref&&<Link href={detailsHref} prefetch={false} className={"button-primary "+drawn.headAction}><Plus aria-hidden="true"/>{t.newTask}</Link>}</>}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"me",icon:ListChecks,label:t.forMe,value:fig(openRows.length)},
   {key:"urgent",icon:AlertTriangle,label:t.urgent,value:fig(openRows.filter(urgentTask).length)},
   {key:"missed",icon:Clock,label:t.missed,value:fig(missed.length)},
   {key:"waiting",icon:Hourglass,label:t.waitingFor,value:<NoFigure lang={lang}/>},
   {key:"done",icon:CircleCheck,label:t.completed,value:fig(completed.length)},
  ]}/>
  <DrawnTabs idPrefix="tk" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"mine",label:t.mine,icon:ListChecks,count:ready?openRows.length:undefined},{key:"missed",label:t.missed,icon:Clock,count:ready?missed.length:undefined},
   {key:"assigned",label:t.assigned,icon:Send},{key:"completed",label:t.completed,icon:CircleCheck,count:ready?completed.length:undefined}]}/>
  <div id={"tk-panel-"+tab} role="tabpanel" aria-labelledby={"tk-tab-"+tab} className={drawnMore.page}>
   <p role="status" aria-live="polite" className={k.muted}>{notice}</p>
   {error&&<StateMessage kind="error" message={error}/>}
   {list===null?<DrawnCard icon={Send} title={t.assigned} titleId="tk-assigned-h"><NotConnected>{t.assignedNotYet}</NotConnected></DrawnCard>:<>
    {phase==="reading"&&<StateMessage kind="loading" message={t.reading}/>}
    {phase==="failed"&&<StateMessage kind="unavailable" message={t.failed} onRetry={()=>setTick(n=>n+1)} lang={lang}/>}
    {phase==="denied"&&<NotConnected>{t.denied}</NotConnected>}
    {ready&&(list.length===0?<p className={drawnMore.none}>{t.none}</p>:<>
     {urgentRows.length>0&&<section className={k.group} aria-labelledby="tk-urgent-h"><h3 id="tk-urgent-h"><AlertTriangle aria-hidden="true"/>{t.doFirst} ({urgentRows.length})</h3><ul className={k.lines}>{urgentRows.map(card)}</ul></section>}
     {otherRows.length>0&&<section className={k.group} aria-labelledby="tk-other-h"><h3 id="tk-other-h"><ListChecks aria-hidden="true"/>{t.other} ({otherRows.length})</h3><ul className={k.lines}>{otherRows.map(card)}</ul></section>}
     <NotConnected>{t.fromNotYet}</NotConnected>
    </>)}
   </>}
  </div>
  {ready&&<DrawnCharts label={t.charts}>
   <DrawnChart icon={PieChart} title={t.byUrgency} data-chart="urgency"><CountRing label={t.byUrgency+" ("+openRows.length+" "+t.open+")"} rows={[{key:"urgent",label:t.urgent,value:openRows.filter(urgentTask).length,tone:"red"},{key:"routine",label:t.routine,value:openRows.filter(x=>!urgentTask(x)).length,tone:"blue"}]}/></DrawnChart>
   <DrawnChart icon={BarChart3} title={t.doneOpen} data-chart="done-open"><CountRows label={t.doneOpen} rows={[{key:"open",label:t.openWord,value:openRows.length,tone:"amber"},{key:"done",label:t.doneWord,value:completed.length,tone:"green"}]}/></DrawnChart>
  </DrawnCharts>}
 </div>;
}
export default TasksPage;
