"use client";
/**
 * "First dose": for a patient in a bed the prescriber sees when the first dose of a regular medicine will be given, and chooses now or the next round. Before,
 * the priority behind "More details" decided it and nobody saw that a medicine signed at 10:00 waited until 08:00 the next day.
 * The times come from the medicine service, from the hospital's own round times; nothing is worked out here. The choice is the priority of the order: "now" is
 * "as soon as possible" and the next round is "routine", so the pharmacy and the nurses read the same thing.
 */
import {useEffect,useState} from "react";
import {Clock} from "lucide-react";
import {medicationCall} from "../../lib/medication/client";
import {gapMinutes,gapWords} from "../../lib/medication/dose-gap.mjs";
import {showTime} from "../../lib/facility-profile";
import css from "./first-dose.module.css";

const TEXT={
 en:{title:"First dose",now:"Now",round:"Next round",wait:"in {gap}",then:"The next doses then follow at equal intervals.",pick:"Choose the frequency to see the time of the first dose.",reading:"Reading the time of the first dose…",
  unread:"The time of the first dose could not be read. “Next round” can be tomorrow.",none:"This frequency has no round times. After signing, enter the times of the doses yourself."},
 fr:{title:"Première dose",now:"Maintenant",round:"Prochaine tournée",wait:"dans {gap}",then:"Les doses suivantes sont ensuite données à intervalles égaux.",pick:"Choisissez la fréquence pour voir l’heure de la première dose.",reading:"Lecture de l’heure de la première dose…",
  unread:"L’heure de la première dose n’a pas pu être lue. « Prochaine tournée » peut vouloir dire demain.",none:"Cette fréquence n’a pas d’horaires de tournée. Après la signature, saisissez vous-même les heures des doses."},
} as const;
type Times={nextRoundAt:string|null;nowAt:string|null};
type Read={of:string;times:Times|"unread"};

/** Whether this visit is in a bed now, for a form that does not know it yet. An answer that did not come is null: the choice is then shown, never hidden by mistake. */
export function useInBed(encounter:string,on:boolean):boolean|null{
 const [read,setRead]=useState<{of:string;inBed:boolean|null}>({of:"",inBed:false});
 useEffect(()=>{
  if(!on||!encounter)return;
  let live=true;
  void fetch("/api/beds/proxy/placement/"+encodeURIComponent(encounter),{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
   .then(async r=>r.status===404?false:r.ok?Boolean((await r.json() as {bed?:unknown}|null)?.bed):null).catch(()=>null).then(inBed=>{if(live)setRead({of:encounter,inBed});});
  return()=>{live=false;};
 },[encounter,on]);
 return read.of===encounter?read.inBed:false;
}

export function FirstDoseChoice({id,lang,frequency,priority,onPriority}:{id:string;lang:"en"|"fr";frequency:string;priority:string;onPriority:(priority:string)=>void}){
 const t=TEXT[lang],code=frequency.trim().replace(/[^A-Za-z0-9]+/g,"-").slice(0,46);
 const [read,setRead]=useState<Read|null>(null);
 // Read again each minute while the form is open: a round can pass while the prescriber writes.
 useEffect(()=>{
  if(!code)return;
  let live=true;
  const ask=()=>void medicationCall<Times>("GET","firstDose/"+code).then(r=>{if(live)setRead({of:code,times:r.ok?r.data:"unread"});});
  ask();const again=setInterval(ask,60_000);
  return()=>{live=false;clearInterval(again);};
 },[code]);
 const times=read&&read.of===code?read.times:null;
 const known=times&&times!=="unread"?times:null,soon=priority!=="routine";
 const note=!code?t.pick:times===null?t.reading:times==="unread"?t.unread:!known?.nowAt?t.none:"";
 // Ordered once, or at bedtime: both answers are the same moment, so there is nothing to choose.
 const single=known?.nowAt&&known.nowAt===known.nextRoundAt?known.nowAt:"";
 const choice=(value:"asap"|"routine",word:string,at:string|null|undefined,wait:number|null)=>{const on=(value==="asap")===soon;
  return <label className={css.choice} data-on={on||undefined}><input type="radio" name={id} value={value} checked={on} onChange={()=>onPriority(value)}/>
   <span><strong>{word}</strong>{at&&<> · {showTime(at)}</>}{wait!==null&&<> · {t.wait.replace("{gap}",gapWords(wait,lang==="fr"))}</>}</span></label>;};
 return <fieldset className={css.box} data-first-dose="">
  <legend><Clock size={18} aria-hidden="true"/>{t.title}</legend>
  {single?<p role="status">{showTime(single)}</p>
   :note===t.pick||note===t.none?null
   :<div className={css.choices}>{choice("asap",t.now,known?.nowAt,null)}{choice("routine",t.round,known?.nextRoundAt,known?gapMinutes(known.nowAt,known.nextRoundAt):null)}</div>}
  {!single&&known?.nowAt&&soon&&<p>{t.then}</p>}
  {note&&<p role="status">{note}</p>}
 </fieldset>;
}
