"use client";
/**
 * My workday, exactly as drawn (2-doctor.html, menu "My workday", 13 Dec 2026): Back, the head "My workday · <day>" with "Your day in one
 * place", the cards On duty and Still open, the Today timeline (time, activity, where, Open), Ask for leave or a swap, and My day so far.
 *
 * Reads: the doctor's published shifts today (/api/hr/proxy/me/workday), the tasks given to the doctor, the handovers waiting, the results to
 * review, the consultation queue and the doctor's own recent actions (V614 my-activity: "Seen" counts the patients acted on today). The plan of the day is the shift (me/workday), the day's appointments and the tasks due today, in time order. Who is on call
 * comes with the same workday read (confirmed on-call duties of human resources). Every task page is read, so "Still open" counts them all.
 */
import {useMemo} from "react";
import {ArrowLeft,CalendarClock,CalendarDays,Clock,ListChecks,Plane,UserCheck,Users} from "lucide-react";
import {useRouter} from "next/navigation";
import {SOURCES,resultsToReview,parseQueue,type QueueTicket,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {facilityToday,facilityZone,showTime} from "../../../../lib/facility-profile";
import {facilityDay} from "../../../../lib/facility-format";
import {dayStart} from "../../../../lib/dashboards/my-work-totals";
import {useJsonRead} from "../DrawnMore";
import {useAllPages} from "./read-all";
import {Btn,Card,Head,Page,PatientWho,Ring,Unread,cx,dayWords,fill,useLang,type Lang} from "./Kit";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useModuleOn} from "../../../../lib/app-shell/viewer-access";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {OWN_ACTIVITY_URL,parseOwnActivity,patientsActedOnToday,type ActivityItem} from "../../../../lib/clinical/own-activity";
import {departmentName} from "../../../../lib/service-names";

type Shift={startsAt:string;endsAt:string|null};
type OnCall={name:string;department:string;hours:string};
type Workday={shifts:Shift[];onCall:OnCall[]};
function parseWorkday(body:unknown):Workday|null{
 const shifts=body&&typeof body==="object"&&Array.isArray((body as {shifts?:unknown}).shifts)?(body as {shifts:unknown[]}).shifts:null;
 if(!shifts)return null;
 const calls=(body as {onCall?:unknown}).onCall,w=(v:unknown)=>typeof v==="string"?v.trim():"";
 return {onCall:(Array.isArray(calls)?calls:[]).filter((x):x is Record<string,unknown>=>!!x&&typeof x==="object").map(x=>({name:[w(x.givenName),w(x.familyName)].filter(Boolean).join(" "),department:w(x.department),hours:w(x.hours)})).filter(x=>x.name),
  shifts:shifts.filter((s):s is Record<string,unknown>=>!!s&&typeof s==="object"&&typeof (s as Record<string,unknown>).startsAt==="string").map(s=>({startsAt:String(s.startsAt),endsAt:typeof s.endsAt==="string"?s.endsAt:null}))};
}
const listOf=(key:string)=>(body:unknown)=>{const v=body&&typeof body==="object"?(body as Record<string,unknown>)[key]:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
const UUIDX=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
type ApptDay={id:string;patientId:string|null;status:string;startsAt:string};
/** total: every appointment of the day, also beyond the 100 one read returns. */
type ApptPage={rows:ApptDay[];total:number};
function parseAppts(body:unknown):ApptPage|null{const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 const rows=items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object"&&typeof (r as Record<string,unknown>).appointmentId==="string"&&typeof (r as Record<string,unknown>).startsAt==="string")
  .map(r=>({id:String(r.appointmentId),patientId:typeof r.patientRef==="string"&&UUIDX.test(r.patientRef)?r.patientRef.toLowerCase():null,status:String(r.status??"").toUpperCase(),startsAt:String(r.startsAt)}));
 const total=(body as {total?:unknown}).total;
 return {rows,total:typeof total==="number"?total:rows.length};}
const parseHandovers=listOf("handovers");
const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults"),IMAGING_CRITICAL=source("imagingCritical");
const asResults=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body) as Result[]|null;
const pCrit=asResults(LAB_CRITICAL.parse),pLab=asResults(LAB_RESULTS.parse),pImg=asResults(IMAGING.parse),pImgCrit=asResults(IMAGING_CRITICAL.parse);
const WEEKDAY={en:["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],fr:["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"]};
const TEXT={
 en:{back:"Back",title:"My workday",line:"Your day in one place",duty:"On duty",open:"Still open",openLine:"{t} tasks · {r} results · {h} handover",today:"Today",leave:"Ask for leave or a swap",
  soFar:"My day so far",seen:"Seen",waiting:"Still waiting",patients:"patients",notOnDuty:"No published shift today.",onCall:"on call:",noOnCall:"No on-call duty is confirmed for today.",moreAppts:"{n} more appointments today are not listed here. Open Appointments to see them all.",what:"your shifts",
  noPlan:"Nothing is planned for you today: no shift, appointment or task due.",noLeave:"Not available yet: leave and swap requests have no service for the doctor.",noSeen:"Your recent actions could not be read.",seenWhy:"Patients you recorded an action for today.",
  timelineNote:"Your day from today's reads: published shifts, today's appointments and tasks due today.",openAction:"Open",taskWord:"Task",apptWord:"Appointment",shiftWord:"Shift"},
 fr:{back:"Retour",title:"Ma journée",line:"Votre journée en un seul endroit",duty:"En service",open:"Toujours ouvert",openLine:"{t} tâches · {r} résultats · {h} transmission",today:"Aujourd’hui",leave:"Demander un congé ou un échange",
  soFar:"Ma journée",seen:"Vus",waiting:"Encore en attente",patients:"patients",notOnDuty:"Aucune garde publiée aujourd’hui.",onCall:"d’astreinte :",noOnCall:"Aucune astreinte n’est confirmée pour aujourd’hui.",moreAppts:"{n} autres rendez-vous du jour ne figurent pas ici. Ouvrez Rendez-vous pour tous les voir.",what:"vos gardes",
  noPlan:"Rien n’est prévu pour vous aujourd’hui : ni garde, ni rendez-vous, ni tâche à faire.",noLeave:"Pas encore disponible : les demandes de congé et d’échange n’ont pas de service pour le médecin.",noSeen:"Vos actions récentes n’ont pas pu être lues.",seenWhy:"Patients pour lesquels vous avez enregistré une action aujourd’hui.",
  timelineNote:"Votre journée d’après les lectures du jour : gardes publiées, rendez-vous du jour et tâches dues aujourd’hui.",openAction:"Ouvrir",taskWord:"Tâche",apptWord:"Rendez-vous",shiftWord:"Poste"},
} as const;

export function DoctorWorkday({lang:asked}:{lang?:Lang}){
 const lang=useLang(asked),t=TEXT[lang];
 const router=useRouter(),booking=useModuleOn("M02");
 const day=facilityToday();
 const now=useMemo(()=>new Date(),[]);
 const workday=useJsonRead<Workday>("/api/hr/proxy/me/workday?date="+encodeURIComponent(day),parseWorkday);
 const shift={phase:workday.phase,data:workday.data?.shifts??null},onCall=workday.data?.onCall??[];
 const tasks=useAllPages("/api/nursing/proxy/my-tasks?limit=100","tasks","nextAfter","after");
 const handovers=useJsonRead("/api/nursing/proxy/my-handovers",parseHandovers);
 const crit=useJsonRead<Result[]>(LAB_CRITICAL.url(now),pCrit),lab=useJsonRead<Result[]>(LAB_RESULTS.url(now),pLab),img=useJsonRead<Result[]>(IMAGING.url(now),pImg),imgCrit=useJsonRead<Result[]>(IMAGING_CRITICAL.url(now),pImgCrit);
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const activity=useJsonRead<ActivityItem[]>(OWN_ACTIVITY_URL+"?limit=100",parseOwnActivity);
 const apptUrl=useMemo(()=>{const zone=facilityZone(),from=zone?dayStart(day,zone):new Date(day+"T00:00:00"),to=new Date(from.getTime()+86_400_000);
  return "/api/scheduling/proxy/appointments/day?from="+encodeURIComponent(from.toISOString())+"&to="+encodeURIComponent(to.toISOString())+"&limit=100";},[day]);
 const appts=useJsonRead<ApptPage>(booking?apptUrl:null,parseAppts);
 const apptRows=appts.data?.rows??[],apptMissing=Math.max(0,(appts.data?.total??0)-apptRows.length);
 const apptWho=usePatientIdentities(apptRows.map(a=>a.patientId).filter((x):x is string=>!!x));
 const results=resultsToReview({labCritical:(crit.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:lab.data??[],imagingResults:img.data??[],imagingCritical:imgCrit.data??[]});
 const resultsKnown=[crit.phase,lab.phase,img.phase].some(p=>p==="ready");
 const openTasks=tasks.rows.filter(x=>!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(String(x.status??"").toUpperCase()));
 const [y,m,d]=day.split("-").map(Number);
 const weekday=WEEKDAY[lang][new Date(y,(m||1)-1,d||1).getDay()];
 const waiting=(queue.data??[]).filter(e=>e.state==="WAITING"||e.state==="CALLED").length;
 const n=(ok:boolean,v:number)=>ok?String(v):"—";
 return <Page data-drawn-doctor="workday">
  <Head back={<Btn icon={ArrowLeft} onClick={()=>router.back()}>{t.back}</Btn>} icon={CalendarClock} title={t.title+" · "+weekday[0].toLocaleUpperCase()+weekday.slice(1)+" "+dayWords(day,lang,false)} line={t.line} id="wd-title"/>
  <div className={cx.grid2}>
   <Card icon={UserCheck} title={t.duty} id="wd-duty">
    <Unread phase={shift.phase} lang={lang} what={t.what}/>
    {shift.phase==="ready"&&((shift.data??[]).length?(shift.data??[]).map(x=><p key={x.startsAt}><b className={cx.n}>{showTime(x.startsAt,{part:"time"})+(x.endsAt?" – "+showTime(x.endsAt,{part:"time"}):"")}</b></p>):<p className={cx.empty}>{t.notOnDuty}</p>)}
    {workday.phase==="ready"&&(onCall.length?onCall.map((x,i)=><div key={i}><small>{(x.department?departmentName(x.department,lang)+" · ":"")+t.onCall+" "+x.name+(x.hours?" · "+x.hours:"")}</small></div>):<small>{t.noOnCall}</small>)}
   </Card>
   <Card icon={ListChecks} title={t.open} id="wd-open">
    <p><b className={cx.n}>{fill(t.openLine,{t:n(tasks.phase==="ready",openTasks.length)+(tasks.phase==="ready"&&!tasks.complete?"+":""),r:n(resultsKnown,results.length),h:n(handovers.phase==="ready",(handovers.data??[]).length)})}</b></p>
   </Card>
  </div>
  <div className={cx.gap10}/>
  <Card icon={CalendarDays} title={t.today} id="wd-today">
   <p className={cx.why}>{t.timelineNote}</p>
   {apptMissing>0&&<p className={cx.showing}>{fill(t.moreAppts,{n:apptMissing})}</p>}
   {(()=>{const dueToday=openTasks.filter(x=>typeof x.dueAt==="string"&&facilityDay(String(x.dueAt),facilityZone())===day);
    const rows=[
     ...(shift.data??[]).map(x=>({at:x.startsAt,label:t.shiftWord+" "+showTime(x.startsAt,{part:"time"})+(x.endsAt?" – "+showTime(x.endsAt,{part:"time"}):""),href:null as string|null,patient:null as string|null})),
     ...apptRows.filter(a=>a.status!=="CANCELLED").map(a=>({at:a.startsAt,label:t.apptWord,href:null as string|null,patient:a.patientId})),
     ...dueToday.map(x=>({at:String(x.dueAt),label:t.taskWord+": "+String(x.description??x.categoryDisplay??""),href:screenPath("M10-S03"),patient:typeof x.patientId==="string"&&UUIDX.test(String(x.patientId))?String(x.patientId).toLowerCase():null})),
    ].sort((a,b)=>Date.parse(a.at)-Date.parse(b.at));
    const anyReady=shift.phase==="ready"||appts.phase==="ready"||tasks.phase==="ready";
    if(!anyReady)return <Unread phase={shift.phase} lang={lang} what={t.what}/>;
    return rows.length===0?<p className={cx.empty}>{t.noPlan}</p>:<ol className={cx.lines}>{rows.map((r,i)=><li key={i} className={cx.line}>
     <b>{showTime(r.at,{part:"time"})}</b><span>{r.patient?<PatientWho who={apptWho[r.patient]} lang={lang}/>:r.label}</span>
     {r.href?<Btn primary icon={ListChecks} href={r.href}>{t.openAction}</Btn>:r.patient&&<span data-row-actions=""><PatientTaskLink screen="M01-S03" patient={r.patient} className={cx.sm+" "+cx.p}>{t.openAction}</PatientTaskLink></span>}
    </li>)}</ol>;})()}
  </Card>
  <div className={cx.acts}><Btn icon={Plane} href="/workforce/my-profile?tab=leave">{t.leave}</Btn></div>
  <div className={cx.gap10}/>
  <Card icon={Users} title={t.soFar} id="wd-sofar">
   {/* As drawn: two lines and their total. A figure that was not read has no line of its own: it is named under the table, never counted as zero. */}
   {(activity.phase==="ready"||queue.phase==="ready")&&<Ring word={t.patients} label={t.soFar} rows={[
    ...(activity.phase==="ready"?[{key:"seen",label:t.seen,value:patientsActedOnToday(activity.data??[],now),tone:"navy" as const}]:[]),
    ...(queue.phase==="ready"?[{key:"waiting",label:t.waiting,value:waiting,tone:"blue" as const}]:[])]}/>}
   {activity.phase==="ready"&&<p className={cx.why}>{t.seenWhy}</p>}
   {activity.phase!=="ready"&&<Unread phase={activity.phase} lang={lang} what={t.seen}/>}
   {queue.phase!=="ready"&&<Unread phase={queue.phase} lang={lang} what={t.waiting}/>}
  </Card>
  <div className={cx.end}/>
  <span hidden><Clock/></span>
 </Page>;
}
export default DoctorWorkday;
