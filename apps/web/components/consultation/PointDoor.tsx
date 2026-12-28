"use client";
/** Door, block and floor of a consultation point, as called on the waiting room screen. Read and saved through /api/clinical/triage/queue-calls/points;
 * used by the point settings and by reception. */
import {useEffect,useState,type FormEvent} from "react";
import {DoorOpen,MonitorPlay,Save} from "lucide-react";
import {Field} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import styles from "./consultation.module.css";

type Lang="en"|"fr";
type Send=(path:string,body:unknown)=>Promise<string|null>;
const TEXT={
 en:{door:"Room or door",block:"Block (optional)",floor:"Floor (optional)",placeHint:"Printed on the poster and door card so patients find the room. Up to 24 characters each.",doorHint:"What a called patient is told: \"Queue number 12, please go to door 3B\". Up to 24 characters.",save:"Save place",notSet:"No door set: patients are asked to come forward.",
  current:"Door",bad:"Use 1 to 24 characters without < or >.",unknown:"The door could not be read. Saving sets it again.",display:"Waiting-room display",displayHint:"Open on the waiting-room screen, signed in with the display account. Numbers and doors only, never names.",
  saved:"Saved."},
 fr:{door:"Salle ou porte",block:"Bloc (facultatif)",floor:"Étage (facultatif)",placeHint:"Imprimés sur l’affiche et la carte de porte pour que les patients trouvent la salle. 24 caractères au plus chacun.",doorHint:"Ce qui est dit au patient appelé : « Numéro 12, veuillez vous rendre à la porte 3B ». 24 caractères au plus.",save:"Enregistrer l’emplacement",notSet:"Aucune porte définie : les patients sont invités à se présenter.",
  current:"Porte",bad:"Utilisez 1 à 24 caractères sans < ni >.",unknown:"La porte n’a pas pu être lue. L’enregistrement la redéfinit.",display:"Affichage de la salle d’attente",displayHint:"À ouvrir sur l’écran de la salle d’attente, connecté avec le compte d’affichage. Numéros et portes seulement, jamais de noms.",
  saved:"Enregistré."}
} as const;

/** Where a point is (the calling service, V490 door and V506 block and floor). */
export type PointPlace={door:string|null;block:string|null;floor:string|null};
const label=(v:unknown)=>typeof v==="string"&&v.trim()?v:null;
/** One read of every point's place per page load; a save reloads it. */
let places:Promise<Map<string,PointPlace>|null>|null=null;
/* total-reception: exported so the drawn check-in point steps read and refresh the same door cache. */
export function readPlaces(fresh:boolean){
 if(!places||fresh)places=fetch("/api/clinical/triage/queue-calls/points",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
  .then(async r=>{
   if(r.status!==200)return null;
   const v=await r.json() as {points?:unknown};
   if(!Array.isArray(v.points))return null;
   return new Map(v.points.filter((p):p is {pointId:string;door?:unknown;block?:unknown;floor?:unknown}=>!!p&&typeof (p as {pointId?:unknown}).pointId==="string")
    .map(p=>[p.pointId,{door:label(p.door),block:label(p.block),floor:label(p.floor)}]));
  }).catch(()=>null).then(read=>{if(!read)places=null;return read;});   // a read that failed is not kept: the next question asks again
 return places;
}
const NONE:PointPlace={door:null,block:null,floor:null};
/** The place of one point for the printouts: undefined while unknown or unreadable. Read again after a revision change. */
export function usePointPlace(pointId:string,revision:number):PointPlace|undefined{
 const [place,setPlace]=useState<PointPlace|undefined>(undefined);
 useEffect(()=>{let live=true;void readPlaces(false).then(m=>{if(live)setPlace(m?m.get(pointId)??NONE:undefined);});return()=>{live=false;};},[pointId,revision]);
 return place;
}
/** The door of one point: undefined while unknown or unreadable, null when none is set. */
export function usePointDoor(pointId:string,revision:number):string|null|undefined{
 const place=usePointPlace(pointId,revision);
 return place===undefined?undefined:place.door;
}
/** The words for a door the service would refuse (QueueCalls.door: 24 characters, no < or >), or "" when it is accepted. */
export const doorRefusal=(v:string,lang:Lang)=>valid(v)?"":TEXT[lang].bad;
const valid=(v:string)=>v.trim()===""||(v.trim().length<=24&&!/[<>\u0000-\u001f\u007f]/.test(v));

/**
 * The room or door of a consultation point (administrator only) and the link to its waiting-room display. The door is the only place a patient
 * is told to go; it is never assumed. Saved through the point's own change path, so the revision rule and the list refresh are the usual ones.
 */
export function PointDoor({pointId,revision,lang,send}:{pointId:string;revision:number;lang:Lang;send:Send}){
 const t=TEXT[lang];
 const [place,setPlace]=useState<PointPlace|undefined>(undefined),[error,setError]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
 const [draft,setDraft]=useState({door:"",block:"",floor:""});
 useEffect(()=>{let live=true;void readPlaces(false).then(m=>{if(!live)return;const d=m?m.get(pointId)??NONE:undefined;setPlace(d);setDraft({door:d?.door??"",block:d?.block??"",floor:d?.floor??""});});return()=>{live=false;};},[pointId,revision]);
 const door=place===undefined?undefined:place.door;
 const edit=(key:keyof typeof draft)=>(e:{target:{value:string}})=>{setDraft(d=>({...d,[key]:e.target.value}));setError("");setNote("");};
 const value=(v:string)=>v.trim()===""?null:v.trim();
 /** Saves the place with the revision read; an empty field clears it. The places are read again also after a refusal, so the form shows what is really
  * stored. */
 async function save(e:FormEvent){
  e.preventDefault();
  if(busy)return;
  if(!valid(draft.door)||!valid(draft.block)||!valid(draft.floor)){setError(t.bad);return;}
  setBusy(true);setError("");setNote("");
  const refused=await send("/points/"+pointId+"/door",{expectedRevision:revision,door:value(draft.door),block:value(draft.block),floor:value(draft.floor)});
  await readPlaces(true);
  setBusy(false);
  if(refused)setError(refused);else setNote(t.saved);
 }
 const display="/queue-display?"+new URLSearchParams({point:pointId,lang}).toString();
 return <div className={styles.door}>
  <p><DoorOpen aria-hidden="true"/>{door===undefined?t.unknown:door?[place?.block&&t.block.replace(/ \(.*\)$/,"")+" "+place.block,place?.floor&&t.floor.replace(/ \(.*\)$/,"")+" "+place.floor,t.current+" "+door].filter(Boolean).join(" · "):t.notSet}</p>
  <form noValidate onSubmit={e=>void save(e)} className={styles.assign}>
   <Field label={t.door} hint={t.doorHint} lang={lang} error={error||undefined}>
    <input value={draft.door} maxLength={24} autoComplete="off" onChange={edit("door")}/>
   </Field>
   <Field label={t.block} hint={t.placeHint} lang={lang}>
    <input value={draft.block} maxLength={24} autoComplete="off" onChange={edit("block")}/>
   </Field>
   <Field label={t.floor} lang={lang}>
    <input value={draft.floor} maxLength={24} autoComplete="off" onChange={edit("floor")}/>
   </Field>
   <button type="submit" className={actions.secondary+" secondary"} disabled={busy}><Save aria-hidden="true"/>{t.save}</button>
  </form>
  {note&&<p role="status">{note}</p>}
  <p><a href={display} target="_blank" rel="noopener"><MonitorPlay aria-hidden="true"/>{t.display}</a> · {t.displayHint}</p>
 </div>;
}
