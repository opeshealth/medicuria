"use client";
import {useEffect,useState,type FormEvent} from "react";
import {DoorOpen,MonitorPlay,Save} from "lucide-react";
import {Field} from "../dashboards/kit";
import actions from "../shared-pickers/actions.module.css";
import styles from "./consultation.module.css";

type Lang="en"|"fr";
type Send=(path:string,body:unknown)=>Promise<string|null>;
const TEXT={
 en:{door:"Room or door",doorHint:"What a called patient is told: \"Queue number 12, please go to door 3B\". Up to 24 characters.",save:"Save door",notSet:"No door set: patients are asked to come forward.",
  current:"Door",bad:"Use 1 to 24 characters without < or >.",unknown:"The door could not be read. Saving sets it again.",display:"Waiting-room display",displayHint:"Open on the waiting-room screen, signed in with the display account. Numbers and doors only, never names.",
  saved:"Saved."},
 fr:{door:"Salle ou porte",doorHint:"Ce qui est dit au patient appelé : « Numéro 12, veuillez vous rendre à la porte 3B ». 24 caractères au plus.",save:"Enregistrer la porte",notSet:"Aucune porte définie : les patients sont invités à se présenter.",
  current:"Porte",bad:"Utilisez 1 à 24 caractères sans < ni >.",unknown:"La porte n’a pas pu être lue. L’enregistrement la redéfinit.",display:"Affichage de la salle d’attente",displayHint:"À ouvrir sur l’écran de la salle d’attente, connecté avec le compte d’affichage. Numéros et portes seulement, jamais de noms.",
  saved:"Enregistré."}
} as const;

/** One read of every point's door per page load (the calling service, V490); a save reloads it. */
let doors:Promise<Map<string,string|null>|null>|null=null;
function readDoors(fresh:boolean){
 if(!doors||fresh)doors=fetch("/api/clinical/triage/queue-calls/points",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"}})
  .then(async r=>{
   if(r.status!==200)return null;
   const v=await r.json() as {points?:unknown};
   if(!Array.isArray(v.points))return null;
   return new Map(v.points.filter((p):p is {pointId:string;door:string|null}=>!!p&&typeof (p as {pointId?:unknown}).pointId==="string").map(p=>[p.pointId,typeof p.door==="string"?p.door:null]));
  }).catch(()=>null);
 return doors;
}
const valid=(v:string)=>v.trim()===""||(v.trim().length<=24&&!/[<>\u0000-\u001f\u007f]/.test(v));

/**
 * The room or door of a consultation point (administrator only) and the link to its waiting-room display. The door is the only place a patient
 * is told to go; it is never assumed. Saved through the point's own change path, so the revision rule and the list refresh are the usual ones.
 */
export function PointDoor({pointId,revision,lang,send}:{pointId:string;revision:number;lang:Lang;send:Send}){
 const t=TEXT[lang];
 const [door,setDoor]=useState<string|null|undefined>(undefined),[draft,setDraft]=useState(""),[error,setError]=useState(""),[note,setNote]=useState(""),[busy,setBusy]=useState(false);
 useEffect(()=>{let live=true;void readDoors(false).then(m=>{if(!live)return;const d=m?m.has(pointId)?m.get(pointId)??null:null:undefined;setDoor(d);setDraft(d??"");});return()=>{live=false;};},[pointId,revision]);
 async function save(e:FormEvent){
  e.preventDefault();
  if(busy)return;
  if(!valid(draft)){setError(t.bad);return;}
  setBusy(true);setError("");setNote("");
  const refused=await send("/points/"+pointId+"/door",{expectedRevision:revision,door:draft.trim()===""?null:draft.trim()});
  await readDoors(true);
  setBusy(false);
  if(refused)setError(refused);else setNote(t.saved);
 }
 const display="/queue-display?"+new URLSearchParams({point:pointId,lang}).toString();
 return <div className={styles.door}>
  <p><DoorOpen aria-hidden="true"/>{door===undefined?t.unknown:door?t.current+" "+door:t.notSet}</p>
  <form noValidate onSubmit={e=>void save(e)} className={styles.assign}>
   <Field label={t.door} hint={t.doorHint} lang={lang} error={error||undefined}>
    <input value={draft} maxLength={24} autoComplete="off" onChange={e=>{setDraft(e.target.value);setError("");setNote("");}}/>
   </Field>
   <button type="submit" className={actions.secondary+" secondary"} disabled={busy}><Save aria-hidden="true"/>{t.save}</button>
  </form>
  {note&&<p role="status">{note}</p>}
  <p><a href={display} target="_blank" rel="noopener"><MonitorPlay aria-hidden="true"/>{t.display}</a> · {t.displayHint}</p>
 </div>;
}
