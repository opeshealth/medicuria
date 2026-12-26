"use client";
/**
 * Books a free time of an imaging room inside the form that schedules the examination, so nobody has to leave it for the appointments of the reception.
 * The appointment service keeps every rule: the patient's identity is checked first, and a time taken by somebody else is refused.
 * Shown only to a person who may book (m02:book); the others see the appointment made at the reception.
 */
import {useEffect,useRef,useState} from "react";
import {CalendarPlus} from "lucide-react";
import {imaging,uuid} from "../../lib/imaging/client";
import {api,serviceName,type Row as Resource} from "../../lib/scheduling/client";
import {facilityDay} from "../../lib/facility-format";
import {serverMessage} from "../../lib/clinical/server-message";
import {roomsFor,type RoomConfig} from "../../lib/imaging/booking-rooms";
import {IdentityProofIssue} from "../registry/IdentityProofIssue";
import {SlotDayPicker} from "../scheduling/pickers";
import {Field,StateMessage} from "../dashboards/kit";
import {facilityZone,showTime} from "../../lib/facility-profile";

type Lang="en"|"fr";
const T={
 en:{title:"Book a time here",loading:"Loading…",unread:"The rooms could not be read. Nothing was changed.",again:"Try again",
  none:"No room is set up for this examination. The head of the department adds it under Approvals.",room:"Room",slot:"Free time",
  book:"Book this time",need:"Check the patient's identity and choose a time first.",kept:"The time is booked, but the last step did not go through: ",retry:"Press again to finish; no second appointment is made."},
 fr:{title:"Réserver un créneau ici",loading:"Chargement…",unread:"Les salles n’ont pas pu être lues. Rien n’a été modifié.",again:"Réessayer",
  none:"Aucune salle n’est configurée pour cet examen. Le chef du service l’ajoute dans Approbations.",room:"Salle",slot:"Créneau libre",
  book:"Réserver ce créneau",need:"Vérifiez d’abord l’identité du patient et choisissez un créneau.",kept:"Le créneau est réservé, mais la dernière étape n’a pas abouti : ",retry:"Appuyez de nouveau pour terminer ; aucun second rendez-vous n’est pris."}};

/** "Fri 25/12" for a hospital day (YYYY-MM-DD); the day is already the hospital's, so no zone moves it. */
const dayLabel=(day:string,lang:Lang)=>new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{weekday:"short",day:"2-digit",month:"2-digit",timeZone:"UTC"}).format(new Date(day+"T12:00:00Z"));

export function BookSlot({lang,patientId,modality,system,code,disabled,onBooked}:{lang:Lang;patientId:string;modality:string;system?:string;code:string;disabled:boolean;
 /** Links the confirmed appointment to the examination. */
 onBooked:(appointmentId:string)=>Promise<void>}){
 const t=T[lang];
 const [rooms,setRooms]=useState<Resource[]|null|"failed">(null),[turn,setTurn]=useState(0);
 const [room,setRoom]=useState(""),[slot,setSlot]=useState(""),[proofId,setProofId]=useState("");
 const [busy,setBusy]=useState(false),[say,setSay]=useState("");
 // The appointment made by an earlier press whose later step failed: the next press goes on from it.
 const made=useRef<{id:string;version:number;status:string;slot:string}|null>(null);
 useEffect(()=>{let live=true;setRooms(null);
  void Promise.all([imaging<{items:RoomConfig[]}>("GET","config/scheduling-resources"),api<Resource[]>("GET","resources",{query:{limit:100}})]).then(([config,list])=>{
   if(!live)return;
   if(!config.ok||!list.ok||!Array.isArray(config.data?.items)||!Array.isArray(list.data)){setRooms("failed");return;}
   const allowed=roomsFor(config.data.items,modality,system,code),found=list.data.filter(r=>allowed.has(r.id.toLowerCase()));
   setRooms(found);if(found.length===1)setRoom(found[0]!.id);
  });
  return()=>{live=false;};
 },[modality,system,code,turn]);
 const book=async()=>{
  if(busy)return;
  if(!made.current&&(!uuid.test(proofId)||!uuid.test(slot))){setSay(t.need);return;}
  setBusy(true);setSay("");
  try{
   if(!made.current){
    const r=await api<{id:string;status:string;version:number}>("POST","appointments",{body:{patientRef:patientId,proofId,slotId:slot}});
    if(!r.ok){setSay(serverMessage(r.error,lang));if(r.status===409){setSlot("");setTurn(n=>n+1);}return;}
    made.current={id:r.data.id,version:r.data.version,status:r.data.status,slot};
   }
   const x=made.current;
   if(x.status==="REQUESTED"){
    const r=await api<{version?:number}>("POST","appointments/"+x.id+"/confirm",{body:{expectedVersion:x.version}});
    if(!r.ok){setSay(t.kept+serverMessage(r.error,lang)+" "+t.retry);return;}
    x.status="CONFIRMED";x.version=r.data.version??x.version+1;
   }
   // The form says itself whether the examination took the appointment; the appointment then stands in its list for another try.
   await onBooked(x.id);
  }finally{setBusy(false);}
 };
 return <fieldset className="form-section" data-book-slot=""><legend>{t.title}</legend>
  {rooms===null?<StateMessage kind="loading" message={t.loading}/>
   :rooms==="failed"?<StateMessage kind="unavailable" message={t.unread} action={<button type="button" className="button-secondary" onClick={()=>setTurn(n=>n+1)}>{t.again}</button>}/>
   :!rooms.length?<StateMessage kind="empty" message={t.none}/>
   :<>
    {rooms.length>1&&<Field label={t.room} lang={lang} required><select id="im-room" value={room} onChange={e=>{setRoom(e.target.value);setSlot("");}}><option value="">—</option>
     {rooms.map(r=><option key={r.id} value={r.id}>{serviceName(r,lang)}</option>)}</select></Field>}
    {room&&<SlotDayPicker id="im-free" label={t.slot} lang={lang} resource={room} value={slot} onChange={setSlot} version={turn}
     dayOf={iso=>facilityDay(iso,facilityZone())} dayLabel={d=>dayLabel(d,lang)} hhmm={iso=>showTime(iso,{part:"time"})} required/>}
    <IdentityProofIssue id="im-proof" lang={lang} purpose="BOOK" initialPatient={patientId} onProof={(id,of)=>setProofId(of===patientId?id:"")}/>
    <div className="row"><button type="button" className="button-primary" disabled={busy||disabled} onClick={()=>void book()}><CalendarPlus size={20} aria-hidden="true"/>{t.book}</button></div>
   </>}
  {say&&<p role="alert">{say}</p>}
 </fieldset>;
}
