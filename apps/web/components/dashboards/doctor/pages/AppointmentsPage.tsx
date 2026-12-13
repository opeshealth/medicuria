"use client";
/**
 * Appointments as drawn (2-doctor.html, menu "Appointments", 13 Dec 2026): head card with "Book appointment", the four tiles (Booked, Arrived,
 * Completed, Free times), the seven-day strip, Day / List, the day's diary, "Other appointments screens" and the two charts.
 *
 * Read: the scheduling service's day list over the seven drawn days (/api/scheduling/proxy/appointments/day, one read of at most 100 rows;
 * the service limits it to what this person may see). The purpose of a visit and the free times have no read yet: their drawn places say so.
 * A patient line opens the existing appointment detail with that patient; "Book appointment" opens the existing calendar, where booking is.
 */
import {useMemo,useState} from "react";
import Link from "next/link";
import {CalendarCheck,CalendarDays,CalendarPlus,ChevronRight,CircleCheck,DoorOpen,LayoutGrid,List,BarChart3,PieChart,User} from "lucide-react";
import {facilityDay} from "../../../../lib/facility-format";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,drawn} from "../DrawnPage";
import {CountRows,DrawnChart,DrawnCharts,NotConnected,OtherScreens,drawnMore,useJsonRead} from "../DrawnMore";
import {NoFigure,Pill,ReadLines,WhoCell,dayWords,fill,pageKit as k,useOpenable,usePageLang,type Lang,type Tone} from "./PageKit";

type Appt={id:string;patientId:string|null;status:string;startsAt:string};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export function parseAppointments(body:unknown):Appt[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object").filter(r=>typeof r.appointmentId==="string"&&typeof r.startsAt==="string"&&Number.isFinite(Date.parse(r.startsAt as string)))
  .map(r=>({id:String(r.appointmentId),patientId:typeof r.patientRef==="string"&&UUID.test(r.patientRef)?r.patientRef.toLowerCase():null,status:String(r.status??"").toUpperCase(),startsAt:String(r.startsAt)}));
}
const TEXT={
 en:{title:"Appointments",line:"Your clinic diary. Click a patient for details, or a free time to book.",book:"Book appointment",tiles:"Appointments on the chosen day",
  booked:"Booked",arrived:"Arrived",completed:"Completed",free:"Free times",week:"Days",nBooked:"{n} booked",view:"Diary view",day:"Day",list:"List",
  noneDay:"No appointment on this day.",freeNotYet:"Free times are not connected yet, so a free time cannot be booked from here: use Book appointment.",
  purposeNotYet:"The purpose of each visit is not connected yet.",other:"Other appointments screens",charts:"Appointment charts",perDay:"Booked per day",why:"Why they come",
  time:"Time",patient:"Patient",state:"State",action:"Action",open:"Open",src:"appointments",cancelled:"Cancelled",missed:"Missed",requested:"Booked",withDoctor:"With doctor"},
 fr:{title:"Rendez-vous",line:"Votre agenda de consultation. Cliquez sur un patient pour le détail, ou sur un créneau libre pour réserver.",book:"Prendre un rendez-vous",tiles:"Rendez-vous du jour choisi",
  booked:"Réservés",arrived:"Arrivés",completed:"Terminés",free:"Créneaux libres",week:"Jours",nBooked:"{n} réservé(s)",view:"Vue de l’agenda",day:"Jour",list:"Liste",
  noneDay:"Aucun rendez-vous ce jour.",freeNotYet:"Les créneaux libres ne sont pas encore reliés : utilisez Prendre un rendez-vous.",
  purposeNotYet:"Le motif de chaque visite n’est pas encore relié.",other:"Autres écrans des rendez-vous",charts:"Graphiques des rendez-vous",perDay:"Réservés par jour",why:"Motifs de venue",
  time:"Heure",patient:"Patient",state:"État",action:"Action",open:"Ouvrir",src:"rendez-vous",cancelled:"Annulé",missed:"Absent",requested:"Réservé",withDoctor:"Avec le médecin"},
} as const;
const DAYS={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};
/** The drawn state word and its colour. */
function stateOf(status:string,t:(typeof TEXT)[Lang]):{word:string;tone:Tone}{
 if(status==="ARRIVED")return {word:t.arrived,tone:"info"};
 if(status==="FULFILLED")return {word:t.completed,tone:"good"};
 if(status==="CANCELLED")return {word:t.cancelled,tone:"neutral"};
 if(status==="NO_SHOW")return {word:t.missed,tone:"urgent"};
 return {word:t.requested,tone:"info"};
}
const live=(a:Appt)=>a.status!=="CANCELLED";

export function AppointmentsPage({lang:asked}:{lang?:Lang}){
 const hospital=useFacilityProfile();
 const lang=usePageLang(asked),t=TEXT[lang],open=useOpenable();
 const zone=hospital.timeZone??null;
 const days=useMemo(()=>{const now=new Date(),out:{key:string;date:Date}[]=[];for(let i=0;i<7;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i,12);out.push({key:facilityDay(d,zone),date:d});}return out;},[zone]);
 const url=useMemo(()=>{const now=new Date(),from=new Date(now.getFullYear(),now.getMonth(),now.getDate()),to=new Date(now.getFullYear(),now.getMonth(),now.getDate()+7);
  return "/api/scheduling/proxy/appointments/day?from="+encodeURIComponent(from.toISOString())+"&to="+encodeURIComponent(to.toISOString())+"&limit=100";},[]);
 const read=useJsonRead<Appt[]>(url,parseAppointments);
 const all=useMemo(()=>(read.data??[]).slice().sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)),[read.data]);
 const [chosen,setChosen]=useState(0),[view,setView]=useState<"day"|"list">("day");
 const dayKey=days[chosen]?.key??"";
 const onDay=all.filter(a=>facilityDay(a.startsAt,zone)===dayKey);
 const who=usePatientIdentities(all.map(a=>a.patientId).filter((x):x is string=>!!x));
 const ready=read.phase==="ready";
 const n=(f:(a:Appt)=>boolean)=>ready?onDay.filter(f).length:<NoFigure lang={lang}/>;
 const label=(d:{date:Date})=>DAYS[lang][d.date.getDay()]+" "+dayWords(facilityDay(d.date,zone),lang,false);
 const bookHref=open("M02-S01");
 const rowsShown=view==="day"?onDay:all;
 return <div className={drawnMore.page} data-drawn-appointments="">
  <DrawnHead icon={LayoutGrid} title={t.title} line={t.line} id="ap-title" actions={bookHref&&<Link href={bookHref+"?book=1"} prefetch={false} className={"button-primary "+drawn.headAction}><CalendarPlus aria-hidden="true"/>{t.book}</Link>}/>
  <DrawnStrip label={t.tiles} tiles={[
   {key:"booked",icon:CalendarCheck,label:t.booked,value:n(a=>a.status==="REQUESTED"||a.status==="CONFIRMED"||a.status==="ARRIVED"||a.status==="FULFILLED")},
   {key:"arrived",icon:DoorOpen,label:t.arrived,value:n(a=>a.status==="ARRIVED")},
   {key:"completed",icon:CircleCheck,label:t.completed,value:n(a=>a.status==="FULFILLED")},
   {key:"free",icon:CalendarDays,label:t.free,value:<NoFigure lang={lang}/>},
  ]}/>
  <ul className={k.week} aria-label={t.week}>{days.map((d,i)=><li key={d.key}><button type="button" aria-pressed={i===chosen} onClick={()=>setChosen(i)}>
   <b><CalendarDays aria-hidden="true"/>{label(d)}</b><small>{ready?fill(t.nBooked,{n:all.filter(a=>live(a)&&facilityDay(a.startsAt,zone)===d.key).length}):"—"}</small></button></li>)}</ul>
  <DrawnTabs idPrefix="ap-view" label={t.view} active={view} onChange={setView} tabs={[{key:"day",label:t.day,icon:CalendarDays},{key:"list",label:t.list,icon:List}]}/>
  <div id={"ap-view-panel-"+view} role="tabpanel" aria-labelledby={"ap-view-tab-"+view}>
   <DrawnCard icon={CalendarDays} title={view==="day"&&days[chosen]?label(days[chosen]):t.list} titleId="ap-day-h">
    <ReadLines reads={[[t.src,read.phase]]} lang={lang}/>
    {ready&&(rowsShown.length===0?<p className={drawnMore.none}>{t.noneDay}</p>:
     <ol className={k.diary}>{rowsShown.map(a=>{const s=stateOf(a.status,t),time=showTime(a.startsAt,{part:"time"});
      const body=<><User aria-hidden="true"/><span>{a.patientId?<WhoCell who={who[a.patientId]} lang={lang}/>:"—"}</span><Pill tone={s.tone}>{s.word}</Pill><ChevronRight aria-hidden="true"/></>;
      return <li key={a.id}><b>{view==="list"?showTime(a.startsAt):time}</b>
       {a.patientId?<PatientTaskLink screen="M02-S03" patient={a.patientId} className={k.slot} aria-label={t.open+": "+time}>{body}</PatientTaskLink>:<span className={k.slot}>{body}</span>}</li>;})}</ol>)}
    <NotConnected>{t.purposeNotYet}</NotConnected>
    <NotConnected>{t.freeNotYet}</NotConnected>
   </DrawnCard>
  </div>
  <OtherScreens label={t.other} ids={["M02-S03"]} lang={lang}/>
  <DrawnCharts label={t.charts}>
   <DrawnChart icon={BarChart3} title={t.perDay} data-chart="per-day">
    {ready?<CountRows label={t.perDay} rows={days.map(d=>({key:d.key,label:dayWords(d.key,lang,false),value:all.filter(a=>live(a)&&facilityDay(a.startsAt,zone)===d.key).length,tone:"blue" as const}))}/>:<ReadLines reads={[[t.src,read.phase]]} lang={lang}/>}
   </DrawnChart>
   <DrawnChart icon={PieChart} title={t.why} data-chart="why"><NotConnected>{t.purposeNotYet}</NotConnected></DrawnChart>
  </DrawnCharts>
 </div>;
}
export default AppointmentsPage;
