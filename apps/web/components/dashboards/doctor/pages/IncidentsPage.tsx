"use client";
/**
 * Incidents as drawn (2-doctor.html, menu "Incidents", 13 Dec 2026): head card with "Report incident", the four tiles (Open, Reported by me,
 * With harm, Missed tasks now), the "Missed tasks, not yet dealt with" list (Task, Patient, Given to, Late by, Action), the Open / Reported by
 * me / Closed tabs and the "Open reports" list (Number, What, Patient, Where and when, Harm, Review, Action).
 *
 * Read: the doctor's own tasks (/api/nursing/proxy/my-tasks, M10); the missed ones are those the service marks overdue. Patient-safety incident
 * reports have no service yet (the existing incident workspace, M40, is for system incidents and stays beside this page): "Report incident" is
 * shown but cannot be used, and every report list says so. Nothing is counted that was not read.
 */
import {useMemo,useState} from "react";
import Link from "next/link";
import {AlertOctagon,Archive,CalendarClock,ClipboardList,Clock,FileWarning,Hash,HeartCrack,ListChecks,MapPin,MousePointerClick,OctagonAlert,TriangleAlert,User,UserRound,ArrowRight} from "lucide-react";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,ThIcon,drawn} from "../DrawnPage";
import {NotConnected,drawnMore,useJsonRead} from "../DrawnMore";
import {NoFigure,ReadLines,WhoCell,useOpenable,usePageLang,type Lang} from "./PageKit";

type Task=Record<string,unknown>;
const s=(v:unknown)=>typeof v==="string"?v:"";
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const pTasks=(body:unknown)=>{const v=body&&typeof body==="object"?(body as {tasks?:unknown}).tasks:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Task[]:null;};
type Tab="open"|"mine"|"closed";
const TEXT={
 en:{title:"Incidents",line:"Report anything that harmed or could have harmed a patient or staff. Reporting is for learning, not blame.",report:"Report incident",tiles:"Incidents",
  open:"Open",reportedByMe:"Reported by me",withHarm:"With harm",missedNow:"Missed tasks now",missedList:"Missed tasks, not yet dealt with",
  task:"Task",patient:"Patient",givenTo:"Given to",lateBy:"Late by",action:"Action",openTask:"Open task",me:"Me",wardLevel:"Whole ward",noneMissed:"No missed task.",
  tabs:"Incident report lists",closed:"Closed",openReports:"Open reports",myReports:"Reported by me",closedReports:"Closed reports",number:"Number",what:"What",where:"Where and when",harm:"Harm",review:"Review",
  reportNotYet:"Patient-safety incident reporting is not connected yet, so a report cannot be made or listed here.",src:"tasks"},
 fr:{title:"Incidents",line:"Signalez tout ce qui a nui ou aurait pu nuire à un patient ou au personnel. Signaler sert à apprendre, pas à blâmer.",report:"Signaler un incident",tiles:"Incidents",
  open:"Ouverts",reportedByMe:"Signalés par moi",withHarm:"Avec dommage",missedNow:"Tâches manquées",missedList:"Tâches manquées, pas encore traitées",
  task:"Tâche",patient:"Patient",givenTo:"Confiée à",lateBy:"Retard",action:"Action",openTask:"Ouvrir la tâche",me:"Moi",wardLevel:"Tout le service",noneMissed:"Aucune tâche manquée.",
  tabs:"Listes des signalements",closed:"Clôturés",openReports:"Signalements ouverts",myReports:"Signalés par moi",closedReports:"Signalements clôturés",number:"Numéro",what:"Quoi",where:"Où et quand",harm:"Dommage",review:"Revue",
  reportNotYet:"Le signalement des incidents liés à la sécurité des patients n’est pas encore relié : aucun signalement ne peut être fait ni listé ici.",src:"tâches"},
} as const;
const lateBy=(min:number)=>{const h=Math.floor(min/60),m=min%60;return h?h+" h "+(m?m+" min":"").trim():m+" min";};

export function IncidentsPage({lang:asked}:{lang?:Lang}){
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const read=useJsonRead<Task[]>("/api/nursing/proxy/my-tasks?limit=100",pTasks);
 const missed=useMemo(()=>(read.data??[]).filter(x=>x.overdue===true&&!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(s(x.status).toUpperCase())),[read.data]);
 const who=usePatientIdentities(missed.map(x=>s(x.patientId)).filter(id=>UUID.test(id)));
 const [tab,setTab]=useState<Tab>("open"),[now]=useState(()=>Date.now());
 const taskHref=open("M10-S03");
 return <div className={drawnMore.page} data-drawn-incidents="">
  <DrawnHead icon={OctagonAlert} title={t.title} line={t.line} id="in-title" actions={<button type="button" className={"button-primary "+drawn.headAction} disabled aria-describedby="in-report-not-yet"><FileWarning aria-hidden="true"/>{t.report}</button>}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"open",icon:AlertOctagon,label:t.open,value:<NoFigure lang={lang}/>},
   {key:"mine",icon:UserRound,label:t.reportedByMe,value:<NoFigure lang={lang}/>},
   {key:"harm",icon:HeartCrack,label:t.withHarm,value:<NoFigure lang={lang}/>},
   {key:"missed",icon:Clock,label:t.missedNow,value:read.phase==="ready"?missed.length:<NoFigure lang={lang}/>},
  ]}/>
  <DrawnCard icon={Clock} title={t.missedList} titleId="in-missed-h">
   <ReadLines reads={[[t.src,read.phase]]} lang={lang}/>
   {read.phase==="ready"&&(missed.length===0?<p className={drawnMore.none}>{t.noneMissed}</p>:
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.missedList}</caption>
     <thead><tr><th scope="col"><ThIcon icon={ClipboardList}/>{t.task}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th><th scope="col"><ThIcon icon={UserRound}/>{t.givenTo}</th>
      <th scope="col"><ThIcon icon={CalendarClock}/>{t.lateBy}</th><th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody>{missed.map(x=>{const pid=s(x.patientId),due=Date.parse(s(x.dueAt));return <tr key={s(x.taskId)}>
      <td data-label={t.task}>{[s(x.categoryDisplay),s(x.description)].filter(Boolean).join(" — ")||"—"}</td>
      <td data-primary="" data-label={t.patient}>{UUID.test(pid)?<WhoCell who={who[pid]} lang={lang}/>:t.wardLevel}</td>
      <td data-label={t.givenTo}>{t.me}</td>
      <td data-label={t.lateBy}>{Number.isFinite(due)&&due<now?lateBy(Math.floor((now-due)/60000)):"—"}</td>
      <td data-action="">{taskHref?<Link href={taskHref} prefetch={false} className={"button-primary "+drawn.rowAction}><ArrowRight aria-hidden="true"/>{t.openTask}</Link>:"—"}</td>
     </tr>;})}</tbody>
    </table></div>)}
  </DrawnCard>
  <DrawnTabs idPrefix="in" label={t.tabs} active={tab} onChange={setTab} tabs={[{key:"open",label:t.open,icon:AlertOctagon},{key:"mine",label:t.reportedByMe,icon:UserRound},{key:"closed",label:t.closed,icon:Archive}]}/>
  <div id={"in-panel-"+tab} role="tabpanel" aria-labelledby={"in-tab-"+tab}>
   <DrawnCard icon={TriangleAlert} title={{open:t.openReports,mine:t.myReports,closed:t.closedReports}[tab]} titleId="in-list-h">
    <div className="list-rows-wrap"><table className={"list-rows "+drawn.list}>
     <caption className="visually-hidden">{t.openReports}</caption>
     <thead><tr><th scope="col"><ThIcon icon={Hash}/>{t.number}</th><th scope="col"><ThIcon icon={ListChecks}/>{t.what}</th><th scope="col"><ThIcon icon={User}/>{t.patient}</th>
      <th scope="col"><ThIcon icon={MapPin}/>{t.where}</th><th scope="col"><ThIcon icon={HeartCrack}/>{t.harm}</th><th scope="col"><ThIcon icon={ClipboardList}/>{t.review}</th>
      <th scope="col"><ThIcon icon={MousePointerClick}/>{t.action}</th></tr></thead>
     <tbody/>
    </table></div>
    <div id="in-report-not-yet"><NotConnected>{t.reportNotYet}</NotConnected></div>
   </DrawnCard>
  </div>
 </div>;
}
export default IncidentsPage;
