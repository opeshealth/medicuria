"use client";
import {CalendarDays,ChevronLeft,ChevronRight} from "lucide-react";
import {useCallback,useEffect,useState} from "react";
import {Panel,StateMessage} from "../dashboards/kit";
import {call,shiftHours,uniqueShifts,weekDates} from "../../lib/hr/client";
import type {Failure} from "../../lib/hr/client";
import {enumLabel} from "../../lib/hr/i18n";
import {facilityToday,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {day as showDay,LoadFailure} from "./profile-ui";
import type {Lang} from "./profile-ui";
import styles from "./profile.module.css";

type Entry={startsAt:string;endsAt:string|null;status:string};
type Workday={date:string;shifts:Entry[];attendance:Entry[]};

const copy={
 en:{title:"My schedule",previous:"Previous week",current:"This week",next:"Next week",week:"Week of",loading:"Loading your week…",
  hours:(h:number,n:number)=>`${h} published hours in ${n} shift${n===1?"":"s"}`,off:"No published shift",today:"Today",open:"Clock-out pending",
  shifts:"Shifts",attendance:"Attendance",denied:"Your account cannot read a schedule here.",onSite:"Entry recorded",
  more:"Places, duty names and swap requests are not available yet."},
 fr:{title:"Mon planning",previous:"Semaine précédente",current:"Cette semaine",next:"Semaine suivante",week:"Semaine du",loading:"Chargement de votre semaine…",
  hours:(h:number,n:number)=>`${String(h).replace(".",",")} heures publiées en ${n} garde${n===1?"":"s"}`,off:"Aucune garde publiée",today:"Aujourd’hui",open:"Heure de sortie en attente",
  shifts:"Gardes",attendance:"Présence",denied:"Votre compte ne peut pas consulter de planning ici.",onSite:"Entrée enregistrée",
  more:"Les lieux, les intitulés de garde et les demandes d’échange ne sont pas encore disponibles."}
};

/** The person's own week, one read per day from the HR service (published shifts and recorded attendance). */
export function MySchedule({lang}:{lang:Lang}){
 const t=copy[lang];
 useFacilityProfile();
 const [offset,setOffset]=useState(0);
 const [tick,setTick]=useState(0);
 const [state,setState]=useState<{ok:true;days:Workday[]}|Failure|null>(null);
 const dates=weekDates(facilityToday(),offset);
 const first=dates[0];
 const reload=useCallback(()=>{setState(null);setTick(n=>n+1);},[]);
 useEffect(()=>{
  const control=new AbortController();
  setState(null);
  void Promise.all(weekDates(first??"",0).map(date=>call<Workday>("GET","me/workday",{query:{date},signal:control.signal}))).then(results=>{
   if(control.signal.aborted)return;
   const failed=results.find(r=>!r.ok);
   setState(failed&&!failed.ok?failed:{ok:true,days:results.map(r=>(r.ok?r.data:{date:"",shifts:[],attendance:[]}))});
  });
  return()=>control.abort();
 },[first,tick]);
 const today=facilityToday();
 const time=(v:string)=>showTime(v,{part:"time"});
 const weekday=(d:string)=>new Date(d+"T12:00:00Z").toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",timeZone:"UTC"});
 const shifts=state?.ok?uniqueShifts(state.days):[];
 return <Panel title={t.title} icon={CalendarDays} description={t.more}>
  <div className={styles.actions} role="group" aria-label={t.title}>
   <button type="button" className="button-secondary" onClick={()=>setOffset(n=>n-1)}><ChevronLeft aria-hidden="true"/>{t.previous}</button>
   <button type="button" className="button-secondary" aria-pressed={offset===0} onClick={()=>setOffset(0)}><CalendarDays aria-hidden="true"/>{t.current}</button>
   <button type="button" className="button-secondary" onClick={()=>setOffset(n=>n+1)}>{t.next}<ChevronRight aria-hidden="true"/></button>
  </div>
  <p><strong>{t.week} {first?showDay(first):"—"}</strong>{state?.ok?" · "+t.hours(shiftHours(shifts),shifts.length):""}</p>
  {!state&&<StateMessage kind="loading" message={t.loading}/>}
  {state&&!state.ok&&(state.kind==="forbidden"?<StateMessage kind="denied" message={t.denied}/>:<LoadFailure failure={state} lang={lang} onRetry={reload}/>)}
  {state?.ok&&<ol className={styles.week}>{state.days.map((d,i)=>{const date=dates[i];return <li key={date} className={styles.weekDay} data-today={date===today||undefined}>
   <h3>{weekday(date)} <span>{showDay(date)}</span>{date===today&&<span className={styles.todayMark}> · {t.today}</span>}</h3>
   {d.shifts.length===0?<p className={styles.quiet}>{t.off}</p>:<ul className={styles.entries} aria-label={t.shifts}>{d.shifts.map(s=><li key={s.startsAt}>
    <strong>{time(s.startsAt)} – {s.endsAt?time(s.endsAt):t.open}</strong> · {enumLabel(lang,"roster",s.status)}</li>)}</ul>}
   {d.attendance.length>0&&<ul className={styles.entries} aria-label={t.attendance}>{d.attendance.map(a=><li key={a.startsAt}>
    {t.attendance}: {time(a.startsAt)} – {a.endsAt?time(a.endsAt):t.open} · {a.status==="ON_SITE"?t.onSite:enumLabel(lang,"att",a.status)}</li>)}</ul>}
  </li>;})}</ol>}
 </Panel>;
}
