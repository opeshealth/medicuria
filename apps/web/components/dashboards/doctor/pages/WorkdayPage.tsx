"use client";
/**
 * My workday as drawn (2-doctor.html, menu "My workday", 13 Dec 2026): the head card with Back, "My workday · <day>" and "Your day in one
 * place"; the On duty and Still open cards; the Today plan; "Ask for leave or a swap"; and the chart "My day so far".
 *
 * Reads: the doctor's own published shifts for today (/api/hr/proxy/me/workday), the tasks given to the doctor (/api/nursing/proxy/my-tasks),
 * the handovers waiting for the doctor (/api/nursing/proxy/my-handovers), the results to review (the Results inbox reads) and the
 * consultation queue. A personal day plan (ward round, clinic, breaks), the on-call colleague and the patients seen today have no read yet.
 */
import {useMemo} from "react";
import Link from "next/link";
import {ArrowLeft,CalendarClock,CalendarDays,CalendarRange,Clock,PieChart} from "lucide-react";
import {SOURCES,resultsToReview,parseQueue,type QueueTicket,type Result} from "../../../../lib/dashboards/doctor.mjs";
import {QUEUE_API} from "../../../../lib/consultation/queue-client";
import {facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {DrawnCard,DrawnHead} from "../DrawnPage";
import {CountRing,DrawnChart,DrawnCharts,NotConnected,drawnMore,useJsonRead} from "../DrawnMore";
import {ReadLines,dayWords,fill,pageKit as k,usePageLang,type Lang} from "./PageKit";

type Shift={startsAt:string;endsAt:string|null};
function parseWorkday(body:unknown):Shift[]|null{
 const shifts=body&&typeof body==="object"&&Array.isArray((body as {shifts?:unknown}).shifts)?(body as {shifts:unknown[]}).shifts:null;
 if(!shifts)return null;
 return shifts.filter((s):s is Record<string,unknown>=>!!s&&typeof s==="object"&&typeof (s as Record<string,unknown>).startsAt==="string").map(s=>({startsAt:String(s.startsAt),endsAt:typeof s.endsAt==="string"?s.endsAt:null}));
}
const listOf=(key:string)=>(body:unknown)=>{const v=body&&typeof body==="object"?(body as Record<string,unknown>)[key]:null;return Array.isArray(v)?v.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]:null;};
const parseTasks=listOf("tasks"),parseHandovers=listOf("handovers");
const source=(id:string)=>{const s=SOURCES.find(x=>x.id===id);if(!s)throw new Error("Unknown doctor read "+id);return s;};
const LAB_CRITICAL=source("labCritical"),LAB_RESULTS=source("labResults"),IMAGING=source("imagingResults");
const asResults=(parse:(b:unknown)=>unknown[]|null)=>(body:unknown)=>parse(body) as Result[]|null;
const pCrit=asResults(LAB_CRITICAL.parse),pLab=asResults(LAB_RESULTS.parse),pImg=asResults(IMAGING.parse);
const WEEKDAY={en:["Sunday","Monday","Tuesday","Wednesday","Thursday","Friday","Saturday"],fr:["dimanche","lundi","mardi","mercredi","jeudi","vendredi","samedi"]};
const TEXT={
 en:{title:"My workday",line:"Your day in one place",back:"Back",onDuty:"On duty",stillOpen:"Still open",today:"Today",noShift:"No shift is published for you today.",
  open:"{tasks} tasks · {results} results · {handovers} handover",unknown:"—",onCallNotYet:"The department and the doctor on call are not connected yet.",
  planNotYet:"A day plan (ward round, clinic, results, discharges, handover) is not connected yet.",leave:"Ask for leave or a swap",
  chart:"My day so far",seen:"Seen",waiting:"Still waiting",patients:"patients",seenNotYet:"Patients seen today are not counted yet.",
  srcShift:"your shifts",srcTasks:"tasks",srcHandovers:"handovers",srcResults:"results",srcQueue:"consultation queue"},
 fr:{title:"Ma journée",line:"Votre journée en un seul endroit",back:"Retour",onDuty:"De garde",stillOpen:"Encore ouvert",today:"Aujourd’hui",noShift:"Aucune garde n’est publiée pour vous aujourd’hui.",
  open:"{tasks} tâches · {results} résultats · {handovers} transmission",unknown:"—",onCallNotYet:"Le service et le médecin de garde ne sont pas encore reliés.",
  planNotYet:"Un programme de la journée (tournée, consultation, résultats, sorties, transmission) n’est pas encore relié.",leave:"Demander un congé ou un échange",
  chart:"Ma journée jusqu’ici",seen:"Vus",waiting:"Encore en attente",patients:"patients",seenNotYet:"Les patients vus aujourd’hui ne sont pas encore comptés.",
  srcShift:"vos gardes",srcTasks:"tâches",srcHandovers:"transmissions",srcResults:"résultats",srcQueue:"file de consultation"},
} as const;

export function WorkdayPage({lang:asked}:{lang?:Lang}){
 useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang];
 const day=facilityToday(),now=useMemo(()=>new Date(),[]);
 const shift=useJsonRead<Shift[]>("/api/hr/proxy/me/workday?date="+encodeURIComponent(day),parseWorkday);
 const tasks=useJsonRead("/api/nursing/proxy/my-tasks?limit=100",parseTasks);
 const handovers=useJsonRead("/api/nursing/proxy/my-handovers",parseHandovers);
 const crit=useJsonRead<Result[]>(LAB_CRITICAL.url(now),pCrit),lab=useJsonRead<Result[]>(LAB_RESULTS.url(now),pLab),img=useJsonRead<Result[]>(IMAGING.url(now),pImg);
 const queue=useJsonRead<QueueTicket[]>(QUEUE_API,parseQueue);
 const results=resultsToReview({labCritical:(crit.data??[]).filter(r=>r.status==="OPEN"||r.status===""),labResults:lab.data??[],imagingResults:img.data??[]});
 const resultsKnown=[crit.phase,lab.phase,img.phase].some(p=>p==="ready");
 const openTasks=(tasks.data??[]).filter(x=>!["PERFORMED","REVIEWED","CHECKED","NOT_DONE","CANCELLED"].includes(String(x.status??"").toUpperCase()));
 const [y,m,d]=day.split("-").map(Number);
 const weekday=WEEKDAY[lang][new Date(y,(m||1)-1,d||1).getDay()];
 const waiting=(queue.data??[]).filter(e=>e.state==="WAITING"||e.state==="CALLED").length;
 return <div className={drawnMore.page} data-drawn-workday="">
  <DrawnHead icon={CalendarClock} title={t.title+" · "+weekday[0].toLocaleUpperCase()+weekday.slice(1)+" "+dayWords(day,lang,false)} line={t.line} id="wd-title"
   actions={<button type="button" className="button-secondary" onClick={()=>window.history.back()}><ArrowLeft aria-hidden="true"/>{t.back}</button>}/>
  <div className={k.two}>
   <DrawnCard icon={Clock} title={t.onDuty} titleId="wd-duty-h">
    <ReadLines reads={[[t.srcShift,shift.phase]]} lang={lang}/>
    {shift.phase==="ready"&&((shift.data??[]).length===0?<p className={drawnMore.none}>{t.noShift}</p>:(shift.data??[]).map(s=>
     <p key={s.startsAt} className={k.big}>{showTime(s.startsAt,{part:"time"})} – {s.endsAt?showTime(s.endsAt,{part:"time"}):t.unknown}</p>))}
    <NotConnected>{t.onCallNotYet}</NotConnected>
   </DrawnCard>
   <DrawnCard icon={CalendarRange} title={t.stillOpen} titleId="wd-open-h">
    <p className={k.big} data-still-open="">{fill(t.open,{tasks:tasks.phase==="ready"?openTasks.length:t.unknown,results:resultsKnown?results.length:t.unknown,handovers:handovers.phase==="ready"?(handovers.data??[]).length:t.unknown})}</p>
    <ReadLines reads={[[t.srcTasks,tasks.phase],[t.srcHandovers,handovers.phase]]} lang={lang}/>
   </DrawnCard>
  </div>
  <DrawnCard icon={CalendarDays} title={t.today} titleId="wd-today-h"><NotConnected>{t.planNotYet}</NotConnected></DrawnCard>
  <p><Link href="/workforce/my-profile" prefetch={false} className="button-secondary"><CalendarDays aria-hidden="true"/>{t.leave}</Link></p>
  <DrawnCharts label={t.chart}>
   <DrawnChart icon={PieChart} title={t.chart} data-chart="day">
    {queue.phase==="ready"?<CountRing label={t.chart} rows={[{key:"waiting",label:t.waiting,value:waiting,tone:"blue"}]}/>:<ReadLines reads={[[t.srcQueue,queue.phase]]} lang={lang}/>}
    <NotConnected>{t.seenNotYet}</NotConnected>
   </DrawnChart>
  </DrawnCharts>
 </div>;
}
export default WorkdayPage;
