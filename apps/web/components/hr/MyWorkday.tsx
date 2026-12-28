"use client";
/** A person's own shifts and attendance for one day. */

import {DateInput} from "../ui/DateInput";
import {useEffect,useState} from "react";
import {call, type Result} from "../../lib/hr/client";
import {showTime} from "../../lib/facility-profile";
import {enumLabel, type Lang} from "../../lib/hr/i18n";
import {witness} from "../../lib/hr/gate-witness";
import {GateAttendance} from "./GateAttendance";
import {MyLeave} from "./MyLeave";
import {Field,InFrontDisclosure,StateMessage} from "../dashboards/kit";
import {CalendarDays} from "lucide-react";
import styles from "./gate.module.css";
import {numberName,shownNumber} from "../../lib/hr/staff-number";

type Entry = {startsAt:string; endsAt:string|null; status:string};
type Workday = {date:string; timeZone:string; staffNumber?:string; shifts:Entry[]; attendance:Entry[];
 lastGate?:{enteredAt:string;exitedAt:string|null}|null;witnessOrigin?:string|null};

const copy = {
 en:{title:"My shifts and attendance",day:"Work date",shifts:"Published shifts",attendance:"Recorded attendance",
  emptyShifts:"No published shifts for this date.",emptyAttendance:"No attendance recorded for this date.",
  loading:"Loading your workday…",denied:"Your shifts cannot be shown yet. Human Resources links your account to your staff file; if it is linked, the administrator checks your access.",
  error:"Your workday could not be loaded.",retry:"Try again",open:"Clock-out pending",zone:"Facility time zone"},
 fr:{title:"Mes horaires et ma présence",day:"Date de travail",shifts:"Gardes publiées",attendance:"Pointages enregistrés",
  emptyShifts:"Aucune garde publiée pour cette date.",emptyAttendance:"Aucun pointage enregistré pour cette date.",
  loading:"Chargement de votre journée…",denied:"Vos gardes ne peuvent pas encore être affichées. Les ressources humaines associent votre compte à votre dossier ; s’il l’est déjà, l’administrateur vérifie votre accès.",
  error:"Votre journée de travail n’a pas pu être chargée.",retry:"Réessayer",open:"Heure de sortie en attente",zone:"Fuseau horaire de l’établissement"}
};

const presence={
 en:{on:"Hospital network verified",unknown:"Hospital network could not be verified",unset:"Hospital network verification is not configured",
  entry:"Last gate entry",exit:"Last gate exit",onSite:"Entry recorded"},
 fr:{on:"Réseau de l’établissement vérifié",unknown:"Réseau de l’établissement non vérifié",unset:"Vérification du réseau non configurée",
  entry:"Dernière entrée au poste de garde",exit:"Dernière sortie au poste de garde",onSite:"Entrée enregistrée"}
};

/** Says whether this device is on the hospital's network. It asks the hospital's own witness with a fresh random value, so an old answer cannot be
 * replayed. */
function NetworkState({origin,lang}:{origin?:string|null;lang:Lang}){
 const [verified,setVerified]=useState(false);
 useEffect(()=>{
  if(!origin)return;
  let generation=0;
  async function check(){
   const sequence=++generation;
   if(!navigator.onLine){setVerified(false);return;}
   const bytes=crypto.getRandomValues(new Uint8Array(32));
   const nonce=Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
   const answer=await witness(origin!,"network",nonce).catch(()=>"");
   if(sequence===generation)setVerified(answer===nonce);
  }
  void check();
  const timer=window.setInterval(check,30000);
  window.addEventListener("online",check);window.addEventListener("offline",check);
  return ()=>{++generation;window.clearInterval(timer);window.removeEventListener("online",check);window.removeEventListener("offline",check);};
 },[origin]);
 return <p role="status">{presence[lang][!origin?"unset":verified?"on":"unknown"]}</p>;
}

function Day({lang,date,selectDate,selfScan}:{lang:Lang;date:string;selectDate:(v:string)=>void;selfScan:boolean}){
 const t=copy[lang];
 const [result,setResult]=useState<Result<Workday>|null>(null);
 const [attempt,setAttempt]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();
  void call<Workday>("GET","me/workday",{query:{date},signal:controller.signal}).then(response=>{
   if(!controller.signal.aborted)setResult(response);
  });
  return ()=>controller.abort();
 },[date,attempt]);
 const day=result?.ok?result.data:null;
 function records(entries:Entry[],kind:"roster"|"att"){
  const time={format:(d:Date)=>showTime(d)}; // hospital date/time format (M29 profile)
  return entries.length?<ul className={styles.list}>{entries.map((entry,index)=><li key={index}>
   <time dateTime={entry.startsAt}>{time.format(new Date(entry.startsAt))}</time>
   {" – "}{entry.endsAt?<time dateTime={entry.endsAt}>{time.format(new Date(entry.endsAt))}</time>:t.open}
   {" · "}{entry.status==="ON_SITE"?presence[lang].onSite:enumLabel(lang,kind,entry.status)}
  </li>)}</ul>:<p>{kind==="roster"?t.emptyShifts:t.emptyAttendance}</p>;
 }
 return <div className={styles.stack}>
  <Field label={t.day} lang={lang}><DateInput type="date" value={date||day?.date||""} onChange={event=>selectDate(event.target.value)}/></Field>
  {!result&&<StateMessage kind="loading" message={t.loading}/>}
  {result&&!result.ok&&(["unauthorized","forbidden"].includes(result.kind)?<StateMessage kind="denied" message={t.denied}/>
   :<StateMessage kind="error" lang={lang} message={t.error} onRetry={()=>{setResult(null);setAttempt(n=>n+1);}} retryLabel={t.retry}/>)}
  {day&&<>{day.staffNumber&&<p>{numberName(day,lang)} · {shownNumber(day)}</p>}
   <p>{t.zone} · {day.timeZone}</p><NetworkState key={day.witnessOrigin} origin={day.witnessOrigin} lang={lang}/>
   {selfScan&&<GateAttendance embedded kind="GATE" lang={lang} next={day.lastGate&&!day.lastGate.exitedAt?"OUT":"IN"} onRecorded={()=>setAttempt(n=>n+1)}/>}
   {day.lastGate&&<p>{day.lastGate.exitedAt?presence[lang].exit:presence[lang].entry} · {
    showTime(day.lastGate.exitedAt??day.lastGate.enteredAt)}</p>}
   <h3>{t.shifts}</h3>{records(day.shifts,"roster")}
   <h3>{t.attendance}</h3>{records(day.attendance,"att")}</>}
 </div>;
}

export function MyWorkday({lang,selfScan=false}:{lang:Lang;selfScan?:boolean}){
 const [open,setOpen]=useState(false);
 const [date,setDate]=useState("");
 return <>
 <InFrontDisclosure label={copy[lang].title} icon={CalendarDays} title={copy[lang].title} lang={lang} initialFocus="close" onOpenChange={setOpen}>
  {open&&<Day key={date} date={date} selectDate={setDate} lang={lang} selfScan={selfScan}/>}
 </InFrontDisclosure>
 <MyLeave lang={lang}/>
 </>;
}
