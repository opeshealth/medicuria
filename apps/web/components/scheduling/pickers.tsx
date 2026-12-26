"use client";
/** M02 list pickers: staff choose resources and open slots by name and time, never by typing identifiers. Reads only through the M02 proxy. */
import {useEffect,useState} from "react";
import {Field} from "../dashboards/kit";
import {UnreadList,type ReadFailure} from "../app-shell/ListRead";
import {api,serviceName,uuid,type Row} from "../../lib/scheduling/client";
import {slotsByDay} from "./appointment-detail.mjs";
import styles from "../../app/workforce/scheduling/scheduling.module.css";

type Lang="en"|"fr";
const KINDS:Record<string,[string,string]>={CLINIC:["Clinic","Consultation"],ROOM:["Room","Salle"],PROVIDER:["Care provider","Soignant"],EQUIPMENT:["Equipment","Équipement"],IMAGING:["Imaging","Imagerie"]};
export const kindName=(kind:string|undefined,lang:Lang)=>kind&&Object.hasOwn(KINDS,kind)?KINDS[kind][lang==="fr"?1:0]:"—";
/** The resource by name in the page language (its code while it has none), then its kind. */
export const resourceName=(r:Row|undefined,lang:Lang)=>r?.resource_code?serviceName(r,lang)+" · "+kindName(r.resource_type,lang):"—";
export type ResourceList={rows:Row[];ready:boolean;failure:ReadFailure|null};

/** Chooses a doctor, room or device. A chosen value that is not in the list stays visible. */
export function ResourceSelect({label,lang,list,value,onChange,required,error}:{label:string;lang:Lang;list:ResourceList;value:string;onChange:(v:string)=>void;required?:boolean;error?:string|null}){
 const known=!value||list.rows.some(r=>r.id===value);
 return <div>
  <Field label={label} lang={lang} required={required} error={error}
   hint={list.ready&&!list.rows.length?(lang==="fr"?"Aucune ressource enregistrée.":"No resource is registered yet."):undefined}>
   <select value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">{lang==="fr"?"Choisir la consultation ou la personne":"Choose the clinic or person"}</option>
    {!known&&<option value={value}>{lang==="fr"?"Ressource sélectionnée":"Selected resource"}</option>}
    {list.rows.map(r=><option key={r.id} value={r.id}>{resourceName(r,lang)}</option>)}
   </select></Field>
  {list.failure&&<UnreadList failure={list.failure} reading={false}/>}
 </div>;
}

type OpenSlot={slotId:string;startsAt:string;endsAt:string};
/** Open slots of one resource over the next 31 days, from the availability route (booked and blocked slots are not offered). */
export function SlotSelect({label,lang,resource,value,onChange,when,required,error,version,exclude=[]}:{label:string;lang:Lang;resource:string;value:string;
 onChange:(v:string)=>void;when:(iso:string)=>string;required?:boolean;error?:string|null;version?:unknown;exclude?:string[]}){
 const [read,setRead]=useState<{resource:string;slots:OpenSlot[];failure:ReadFailure|null}|null>(null);
 useEffect(()=>{
  let live=true;
  if(!uuid.test(resource)){setRead(null);return;}
  const from=new Date(),to=new Date(from.getTime()+31*86400000);
  void api<{slots:OpenSlot[]}>("GET","resources/"+resource+"/availability",{query:{from:from.toISOString(),to:to.toISOString(),limit:100}}).then(r=>{
   if(live)setRead(r.ok&&Array.isArray(r.data.slots)?{resource,slots:r.data.slots,failure:null}:{resource,slots:[],failure:{status:r.status,code:r.ok?"invalid_response":r.error}});
  });
  return ()=>{live=false;};
 },[resource,version]);
 const current=read&&read.resource===resource?read:null;
 const slots=(current?.slots??[]).filter(s=>!exclude.includes(s.slotId));
 const known=!value||slots.some(s=>s.slotId===value);
 const hint=!resource?(lang==="fr"?"Choisissez d'abord la consultation ou la personne.":"Choose the clinic or person first."):
  current&&!current.failure&&!slots.length?(lang==="fr"?"Aucun créneau ouvert dans les 31 prochains jours.":"No open slot in the next 31 days."):undefined;
 return <div>
  <Field label={label} lang={lang} required={required} error={error} hint={hint}>
   <select value={value} onChange={e=>onChange(e.target.value)}>
    <option value="">{lang==="fr"?"Choisir un créneau":"Select a slot"}</option>
    {!known&&<option value={value}>{lang==="fr"?"Créneau sélectionné":"Selected slot"}</option>}
    {slots.map(s=><option key={s.slotId} value={s.slotId}>{when(s.startsAt)} – {when(s.endsAt)}</option>)}
   </select></Field>
  {current?.failure&&<UnreadList failure={current.failure} reading={false}/>}
 </div>;
}

/**
 * Booking slot chooser: the open slots of one resource over the next 31 days (availability route), shown as a day list with
 * the number of open slots per day, then the open times of the chosen day as a radio group. Booked and blocked slots are never offered.
 */
export function SlotDayPicker({id,label,lang,resource,value,onChange,dayOf,dayLabel,hhmm,required,error,version,exclude=[]}:{id:string;label:string;lang:Lang;resource:string;
 value:string;onChange:(v:string,startsAt:string)=>void;dayOf:(iso:string)=>string;dayLabel:(day:string)=>string;hhmm:(iso:string)=>string;required?:boolean;error?:string|null;version?:unknown;exclude?:string[]}){
 const fr=lang==="fr";
 const [read,setRead]=useState<{resource:string;slots:OpenSlot[];failure:ReadFailure|null}|null>(null);
 const [day,setDay]=useState("");
 useEffect(()=>{
  let live=true;
  if(!uuid.test(resource)){setRead(null);return;}
  const from=new Date(),to=new Date(from.getTime()+31*86400000);
  void api<{slots:OpenSlot[]}>("GET","resources/"+resource+"/availability",{query:{from:from.toISOString(),to:to.toISOString(),limit:100}}).then(r=>{
   if(live)setRead(r.ok&&Array.isArray(r.data.slots)?{resource,slots:r.data.slots,failure:null}:{resource,slots:[],failure:{status:r.status,code:r.ok?"invalid_response":r.error}});
  });
  return ()=>{live=false;};
 },[resource,version]);
 const current=read&&read.resource===resource?read:null;
 const days=slotsByDay((current?.slots??[]).filter(s=>!exclude.includes(s.slotId)),dayOf);
 const chosen=days.find(d=>d.slots.some(s=>s.slotId===value));
 const shownDay=days.find(d=>d.day===day)??chosen??days[0];
 const errorId=error?id+"-error":undefined;
 if(!uuid.test(resource))return <p className="field-hint" id={id}>{fr?"Choisissez d'abord la consultation ou la personne.":"Choose the clinic or person first."}</p>;
 if(!current)return <p role="status" id={id}>{fr?"Lecture des créneaux ouverts…":"Reading open slots…"}</p>;
 if(current.failure)return <UnreadList failure={current.failure} reading={false}/>;
 return <div className={styles.slotPicker} id={id}>
  {!days.length?<p role="status">{fr?"Aucun créneau ouvert dans les 31 prochains jours.":"No open slot in the next 31 days."}</p>:<>
   <Field label={fr?"Jour":"Day"} lang={lang} required={required}>
    <select value={shownDay?.day??""} onChange={e=>setDay(e.target.value)}>
     {days.map(d=><option key={d.day} value={d.day}>{dayLabel(d.day)} · {d.slots.length} {fr?(d.slots.length>1?"créneaux ouverts":"créneau ouvert"):(d.slots.length>1?"open slots":"open slot")}</option>)}
    </select></Field>
   <fieldset className={styles.slotTimes} aria-describedby={errorId} aria-invalid={error?true:undefined}>
    <legend>{label}{required&&<span className="form-required" aria-hidden="true"> *</span>}</legend>
    <div className={styles.slotGrid}>
     {shownDay?.slots.map(s=><label key={s.slotId} className={styles.slotChoice} data-checked={s.slotId===value||undefined}>
      <input type="radio" name={id+"-slot"} value={s.slotId} checked={s.slotId===value} onChange={()=>onChange(s.slotId,s.startsAt)}/>
      <span>{hhmm(s.startsAt)} – {hhmm(s.endsAt)}</span>
     </label>)}
    </div>
   </fieldset>
  </>}
  {value&&!days.some(d=>d.slots.some(s=>s.slotId===value))&&<p className="field-hint">{fr?"Le créneau choisi n'est plus listé comme ouvert ; choisissez-en un autre.":"The chosen slot is no longer listed as open; choose another one."}</p>}
  {error&&<span className="field-error" id={errorId} role="alert">{error}</span>}
 </div>;
}
