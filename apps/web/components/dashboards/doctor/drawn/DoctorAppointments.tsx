"use client";
/**
 * Appointments, exactly as drawn (2-doctor.html, menu "Appointments", 13 Dec 2026): Book appointment, the four tiles (Booked, Arrived,
 * Completed, Free times), the seven day buttons ("Fri 4 Dec · n booked"), the tabs Day / List and the diary (time, then the patient with
 * the purpose and the state, or "Free — book this time"); a patient opens the appointment detail (drawn generic screen).
 *
 * Read: the scheduling service's appointments over the seven drawn days (/api/scheduling/proxy/appointments/day, at most 100). Free times and
 * the purpose of a visit are not sent by the service: drawn with the reason. Book appointment books through the scheduling service (resource, free slot, checked patient identity; one key per intent).
 */
import {useEffect,useMemo,useRef,useState} from "react";
import {CalendarCheck,CalendarClock,CalendarDays,CalendarPlus,Check,ChevronRight,CircleCheck,DoorOpen,LayoutDashboard,List,MoveRight,User,Ban} from "lucide-react";
import {api,uuid as uuidRe} from "../../../../lib/scheduling/client";
import {CLOSURE_REASONS,reasonLabel} from "../../../../lib/scheduling/reason-codes";
import {actionTitle,appointmentActions,confirmationText} from "../../../scheduling/appointment-detail.mjs";
import {confirmAccessible} from "../../kit";
import {serverMessage} from "../../../../lib/clinical/server-message";
import {ResourceSelect,SlotDayPicker,kindName,type ResourceList} from "../../../scheduling/pickers";
import {IdentityProofIssue} from "../../../registry/IdentityProofIssue";
import {uuidV4} from "../../../../lib/uuid";
import {facilityDay} from "../../../../lib/facility-format";
import {showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {usePatientIdentities} from "../../../shared-pickers/pickers";
import {useJsonRead} from "../DrawnMore";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {Acts,Btn,Card,Drawer,Head,Ic,Page,Panel,PatientWho,Pill,Tabs,Tiles,Unread,cx,dayWords,fill,useLang,type Lang,type Tone} from "./Kit";

type Appt={id:string;patientId:string|null;status:string;startsAt:string;version:number|null};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function parseAppointments(body:unknown):Appt[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return items.filter((r):r is Record<string,unknown>=>!!r&&typeof r==="object").filter(r=>typeof r.appointmentId==="string"&&typeof r.startsAt==="string"&&Number.isFinite(Date.parse(r.startsAt as string)))
  .map(r=>({id:String(r.appointmentId),patientId:typeof r.patientRef==="string"&&UUID.test(r.patientRef)?r.patientRef.toLowerCase():null,status:String(r.status??"").toUpperCase(),startsAt:String(r.startsAt),version:typeof r.version==="number"?r.version:null}));
}
const TEXT={
 en:{title:"Appointments",line:"Your clinic diary. Click a patient for details, or a free time to book.",book:"Book appointment",tiles:"Appointments",booked:"Booked",arrived:"Arrived",completed:"Completed",
  free:"Free times",week:"Days",nBooked:"{n} booked",view:"Diary view",day:"Day",list:"List",requested:"Booked",withDoctor:"With doctor",cancelled:"Cancelled",missed:"Did not come",
  what:"the appointments",noFree:"Free times are the open slots of a resource: choose the resource when you book.",noBook:"Not connected yet: booking from this page has no service.",none:"No appointment on this day.",open:"Open",
  detailTitle:"Appointment detail",patient:"Patient",dateTime:"Date and time",purpose:"Purpose",purposeNone:"The purpose is not sent with the appointment.",resource:"Resource",status:"Where they are",reason:"Reason",noReason:"No reason",
  keep:"Keep",move:"Move",cancelAppt:"Cancel",saved:"Saved.",bookedDone:"Appointment booked.",refused:"Not recorded: ",needSlot:"Choose a free slot first.",needPatient:"Check the patient's identity first.",
  needResource:"Choose a resource first.",noActions:"No further action is possible for this appointment.",slotLabel:"Free slot",bookTitle:"Book appointment",close:"Close",back:"Back to the diary",
  freeRead:"Free times are read for the chosen resource.",openPatient:"Open patient summary"},
 fr:{title:"Rendez-vous",line:"Votre agenda de consultation. Cliquez sur un patient pour le détail, ou sur un créneau libre pour réserver.",book:"Prendre un rendez-vous",tiles:"Rendez-vous",booked:"Réservés",arrived:"Arrivés",completed:"Terminés",
  free:"Créneaux libres",week:"Jours",nBooked:"{n} réservés",view:"Vue de l’agenda",day:"Jour",list:"Liste",requested:"Réservé",withDoctor:"Avec le médecin",cancelled:"Annulé",missed:"Absent",
  what:"les rendez-vous",noFree:"Les créneaux libres sont ceux d’une ressource : choisissez la ressource au moment de réserver.",noBook:"Pas encore relié : réserver depuis cette page n’a pas de service.",none:"Aucun rendez-vous ce jour-là.",open:"Ouvrir",
  detailTitle:"Détail du rendez-vous",patient:"Patient",dateTime:"Date et heure",purpose:"Motif",purposeNone:"Le motif n’est pas envoyé avec le rendez-vous.",resource:"Ressource",status:"Où en est le patient",reason:"Motif",noReason:"Aucun motif",
  keep:"Garder",move:"Déplacer",cancelAppt:"Annuler",saved:"Enregistré.",bookedDone:"Rendez-vous réservé.",refused:"Non enregistré : ",needSlot:"Choisissez d’abord un créneau libre.",needPatient:"Contrôlez d’abord l’identité du patient.",
  needResource:"Choisissez d’abord une ressource.",noActions:"Aucune autre action n’est possible pour ce rendez-vous.",slotLabel:"Créneau libre",bookTitle:"Prendre un rendez-vous",close:"Fermer",back:"Retour à l’agenda",
  freeRead:"Les créneaux libres sont lus pour la ressource choisie.",openPatient:"Ouvrir le résumé du patient"},
} as const;
const DAYS={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};
export const APPOINTMENT_SCREENS:readonly GenericScreen[]=[
 {en:"Appointment calendar",fr:"Agenda des rendez-vous",lineEn:"Your clinic today",lineFr:"Votre consultation du jour",icon:CalendarDays},
 {en:"Appointment detail",fr:"Détail du rendez-vous",lineEn:"Change, move or cancel",lineFr:"Modifier, déplacer ou annuler",icon:CalendarDays},// the form is AppointmentDetailDrawn below
];
function stateOf(status:string,t:(typeof TEXT)[Lang]):{word:string;tone:Tone}{
 if(status==="ARRIVED")return {word:t.arrived,tone:"rou"};
 if(status==="FULFILLED")return {word:t.completed,tone:"ok"};
 if(status==="CANCELLED")return {word:t.cancelled,tone:"grey"};
 if(status==="NO_SHOW")return {word:t.missed,tone:"urg"};
 return {word:t.requested,tone:"rou"};
}
const live=(a:Appt)=>a.status!=="CANCELLED";

export function DoctorAppointments({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const zone=hospital.timeZone??null;
 const [sub,setSub]=useState(initialSub);
 const days=useMemo(()=>{const now=new Date(),out:{key:string;date:Date}[]=[];for(let i=0;i<7;i++){const d=new Date(now.getFullYear(),now.getMonth(),now.getDate()+i,12);out.push({key:facilityDay(d,zone),date:d});}return out;},[zone]);
 const url=useMemo(()=>{const now=new Date(),from=new Date(now.getFullYear(),now.getMonth(),now.getDate()),to=new Date(now.getFullYear(),now.getMonth(),now.getDate()+7);
  return "/api/scheduling/proxy/appointments/day?from="+encodeURIComponent(from.toISOString())+"&to="+encodeURIComponent(to.toISOString())+"&limit=100";},[]);
 const read=useJsonRead<Appt[]>(url,parseAppointments);
 const all=useMemo(()=>(read.data??[]).slice().sort((a,b)=>Date.parse(a.startsAt)-Date.parse(b.startsAt)),[read.data]);
 const [chosen,setChosen]=useState(0),[view,setView]=useState<"day"|"list">("day"),[booking,setBooking]=useState(false),[bookMsg,setBookMsg]=useState("");
 const dayKey=days[chosen]?.key??"";
 const onDay=all.filter(a=>facilityDay(a.startsAt,zone)===dayKey);
 const who=usePatientIdentities(all.map(a=>a.patientId).filter((x):x is string=>!!x));
 const ready=read.phase==="ready";
 const n=(f:(a:Appt)=>boolean)=>ready?onDay.filter(f).length:null;
 const label=(d:{date:Date})=>DAYS[lang][d.date.getDay()]+" "+dayWords(facilityDay(d.date,zone),lang,false);
 const shown=view==="day"?onDay:all;
 if(sub>0)return <Page data-drawn-doctor="appointments-other"><GenericDrawn item={{en:"Appointments",fr:"Rendez-vous"}} icon={CalendarDays} screens={APPOINTMENT_SCREENS} sub={sub} onSub={setSub} lang={lang}><AppointmentDetailDrawn lang={lang} zone={zone} appts={all.filter(a=>appointmentActions(a.status).length>0)} who={who}/></GenericDrawn><div className={cx.end}/></Page>;
 return <Page data-drawn-doctor="appointments">
  <Head icon={LayoutDashboard} title={t.title} line={t.line} id="ap-title" actions={<Btn primary icon={CalendarPlus} onClick={()=>setBooking(true)}>{t.book}</Btn>}/>
  {bookMsg&&<p role="status">{bookMsg}</p>}
  <Tiles label={t.tiles} items={[
   {key:"booked",icon:CalendarCheck,label:t.booked,value:n(a=>live(a)),why:t.what},{key:"arrived",icon:DoorOpen,label:t.arrived,value:n(a=>a.status==="ARRIVED"),why:t.what},
   {key:"completed",icon:CircleCheck,label:t.completed,value:n(a=>a.status==="FULFILLED"),why:t.what},{key:"free",icon:CalendarDays,label:t.free,value:null,why:t.noFree}]}/>
  <ul className={cx.week} aria-label={t.week}>{days.map((d,i)=><li key={d.key}><button type="button" className={cx.dayBtn} aria-pressed={i===chosen} onClick={()=>setChosen(i)}>
   <b><Ic icon={CalendarDays}/> {label(d)}</b><small>{ready?fill(t.nBooked,{n:all.filter(a=>live(a)&&facilityDay(a.startsAt,zone)===d.key).length}):"—"}</small></button></li>)}</ul>
  <Tabs idPrefix="ap" label={t.view} active={view} onChange={setView} tabs={[{key:"day",label:t.day,icon:CalendarDays},{key:"list",label:t.list,icon:LayoutDashboard}]}/>
  <Panel idPrefix="ap" active={view}>
   <Card icon={CalendarClock} title={view==="day"&&days[chosen]?label(days[chosen]):t.list} id="ap-day-h">
    <Unread phase={read.phase} lang={lang} what={t.what}/>
    {ready&&(shown.length===0?<p className={cx.empty}>{t.none}</p>:
     <ol className={cx.lines}>{shown.map(a=>{const st=stateOf(a.status,t),time=showTime(a.startsAt,view==="day"?{part:"time"}:{});
      return <li key={a.id} className={cx.line}><b>{time}</b>
       {a.patientId?<PatientTaskLink screen="M01-S03" patient={a.patientId} className={cx.slot} aria-label={t.openPatient+": "+time}><Ic icon={User}/><span><PatientWho who={who[a.patientId]} lang={lang}/></span><small>{t.status}:</small> <Pill tone={st.tone}>{st.word}</Pill><Ic icon={ChevronRight}/></PatientTaskLink>:<span className={cx.slot}><Ic icon={User}/><span>—</span><small>{t.status}:</small> <Pill tone={st.tone}>{st.word}</Pill></span>}</li>;})}</ol>)}
    <p className={cx.why}>{t.noFree}</p>
   </Card>
  </Panel>
  <div className={cx.end}/>
  {booking&&<BookAppointment lang={lang} zone={zone} onClose={()=>setBooking(false)} onDone={m=>{setBooking(false);setBookMsg(m);}}/>}
  <span hidden><List/></span>
 </Page>;
}

/** "Book appointment", as drawn: the patient's identity proof (M01→M02, the scheduling workbench's own flow), a resource,
 *  then its real free slots (availability route). One idempotency key per booking intent. */
function BookAppointment({lang,zone,onClose,onDone}:{lang:Lang;zone:string|null;onClose:()=>void;onDone:(m:string)=>void}){
 const t=TEXT[lang];
 const [patientRef,setPatientRef]=useState(""),[proofId,setProofId]=useState(""),[resourceId,setResourceId]=useState(""),[slotId,setSlotId]=useState("");
 const [list,setList]=useState<ResourceList>({rows:[],ready:false,failure:null});
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const intent=useRef<{k:string;id:string}|null>(null);
 useEffect(()=>{let live=true;void api<import("../../../../lib/scheduling/client").Row[]>("GET","resources",{query:{limit:100}}).then(r=>{if(live)setList(r.ok?{rows:r.data,ready:true,failure:null}:{rows:[],ready:false,failure:{status:r.status,code:r.error}});});return()=>{live=false;};},[]);
 const book=async()=>{
  if(!proofId||!uuidRe.test(patientRef)){setError(t.needPatient);return;}
  if(!uuidRe.test(resourceId)){setError(t.needResource);return;}
  if(!uuidRe.test(slotId)){setError(t.needSlot);return;}
  const payload={patientRef,proofId,slotId};const ks=JSON.stringify(payload);
  if(intent.current?.k!==ks)intent.current={k:ks,id:uuidV4()};
  setBusy(true);setError("");
  const r=await api<{id?:string}>("POST","appointments",{body:payload,idempotencyKey:intent.current.id});
  setBusy(false);
  if(!r.ok){if(r.status>0&&r.status<500)intent.current=null;setError(t.refused+r.error);return;}
  intent.current=null;onDone(t.bookedDone);};
 return <Drawer title={t.bookTitle} onClose={onClose} lang={lang}>
  <IdentityProofIssue id="ap-proof" lang={lang} purpose="BOOK" onProof={(pid,pref)=>{setProofId(pid);setPatientRef(pref);setSlotId("");}}/>
  <ResourceSelect label={t.resource} lang={lang} list={list} value={resourceId} required error={undefined} onChange={v=>{setResourceId(v);setSlotId("");}}/>
  <p className={cx.why}>{t.freeRead}</p>
  <SlotDayPicker id="ap-slot" label={t.slotLabel} lang={lang} resource={resourceId} value={slotId} onChange={setSlotId}
   dayOf={(iso:string)=>facilityDay(iso,zone)} dayLabel={(d:string)=>dayWords(d,lang)} hhmm={(iso:string)=>showTime(iso,{part:"time"})} required/>
  {error&&<p role="alert">{error}</p>}
  <Acts><Btn icon={Ban} onClick={onClose}>{t.close}</Btn><Btn primary icon={CalendarPlus} busy={busy} onClick={()=>void book()}>{t.book}</Btn></Acts>
 </Drawer>;
}
export default DoctorAppointments;

const DT={
 en:{patient:"Patient",choose:"Choose an appointment",date:"Date",time:"Time",purpose:"Purpose",purposeWhy:"The scheduling service does not keep the purpose of a visit.",action:"Action",keep:"Keep",move:"Move",cancel:"Cancel",
  reason:"Reason",save:"Save",kept:"Nothing changed: the appointment is kept.",moved:"The appointment was moved.",cancelled:"The appointment was cancelled.",needAppt:"Choose an appointment first.",
  needReason:"Choose why it is cancelled.",needWhen:"Give the new date and time.",noSlot:"No free time of this clinic at that date and time.",stale:"Someone changed this appointment: choose it again.",refused:"Refused: ",reading:"Reading the appointment…"},
 fr:{patient:"Patient",choose:"Choisir un rendez-vous",date:"Date",time:"Heure",purpose:"Motif",purposeWhy:"Le service des rendez-vous ne garde pas le motif de la visite.",action:"Action",keep:"Garder",move:"Déplacer",cancel:"Annuler",
  reason:"Motif",save:"Enregistrer",kept:"Rien n’a changé : le rendez-vous est gardé.",moved:"Le rendez-vous a été déplacé.",cancelled:"Le rendez-vous a été annulé.",needAppt:"Choisissez d’abord un rendez-vous.",
  needReason:"Choisissez pourquoi il est annulé.",needWhen:"Donnez la nouvelle date et l’heure.",noSlot:"Aucun créneau libre de cette consultation à cette date et heure.",stale:"Quelqu’un a modifié ce rendez-vous : choisissez-le à nouveau.",refused:"Refusé : ",reading:"Lecture du rendez-vous…"},
} as const;
/** "Appointment detail", as drawn: Patient, Date, Time, Purpose, Action (Keep, Move, Cancel), Reason; Save. Move and Cancel are the scheduling
 *  service's own reschedule and cancel commands (one key per intent, the appointment's version); the cancel reason is the governed closure code. */
function AppointmentDetailDrawn({lang,zone,appts,who}:{lang:Lang;zone:string|null;appts:Appt[];who:ReturnType<typeof usePatientIdentities>}){
 const t=DT[lang];
 const [id,setId]=useState(""),[action,setAction]=useState<"keep"|"move"|"cancel">("keep"),[date,setDate]=useState(""),[time,setTime]=useState(""),[reason,setReason]=useState("");
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[error,setError]=useState("");
 const keys=useRef<Record<string,string>>({});
 const a=appts.find(x=>x.id===id);
 const pick=(v:string)=>{setId(v);setMsg("");setError("");const x=appts.find(y=>y.id===v);setDate(x?facilityDay(x.startsAt,zone):"");setTime(x?showTime(x.startsAt,{part:"time"}):"");};
 const send=async(route:string,body:object)=>{const k=route+"|"+JSON.stringify(body);const key=(keys.current[k]??=uuidV4());
  const r=await api<unknown>("POST",route,{body,idempotencyKey:key});if(r.ok||(r.status>=400&&r.status<500))delete keys.current[k];return r;};
 const save=async()=>{
  setMsg("");setError("");
  if(!a){setError(t.needAppt);return;}
  if(action==="keep"){setMsg(t.kept);return;}
  if(action==="cancel"&&!reason){setError(t.needReason);return;}
  if(action==="move"&&(!date||!time)){setError(t.needWhen);return;}
  setBusy(true);
  try{
   if(action==="cancel"){const r=await send("appointments/"+a.id+"/cancel",{expectedVersion:a.version,reasonCode:reason});
    if(!r.ok){setError(r.status===409||r.status===412?t.stale:t.refused+serverMessage(r.error,lang));return;}setMsg(t.cancelled);return;}
   const one=await api<{resourceId?:string}>("GET","appointments/"+a.id);
   const res=one.ok?one.data?.resourceId:null;if(!res||!uuidRe.test(res)){setError(t.refused+serverMessage(one.ok?"not_found":one.error,lang));return;}
   const base=Date.parse(date+"T00:00:00Z");
   const av=await api<{slots?:{slotId:string;startsAt:string}[]}>("GET","resources/"+res+"/availability",{query:{from:new Date(base-86400000).toISOString(),to:new Date(base+2*86400000).toISOString(),limit:100}});
   const slot=av.ok?(av.data?.slots??[]).find(x=>facilityDay(x.startsAt,zone)===date&&showTime(x.startsAt,{part:"time"})===time)?.slotId:null;
   if(!slot){setError(t.noSlot);return;}
   const r=await send("appointments/"+a.id+"/reschedule",{expectedVersion:a.version,slotId:slot});
   if(!r.ok){setError(r.status===409||r.status===412?t.stale:t.refused+serverMessage(r.error,lang));return;}setMsg(t.moved);
  }finally{setBusy(false);}
 };
 return <form className={cx.card} onSubmit={e=>{e.preventDefault();void save();}} data-drawn-form="appointment-detail">
  <div className={cx.formGrid}>
   <div><label htmlFor="ad-p">{t.patient}</label><select id="ad-p" className={cx.in} value={id} onChange={e=>pick(e.target.value)}><option value="">{t.choose}</option>
    {appts.map(x=><option key={x.id} value={x.id}>{showTime(x.startsAt)+" · "+(x.patientId?(who[x.patientId]?.name??"…"):"—")}</option>)}</select></div>
   <div><label htmlFor="ad-d">{t.date}</label><input id="ad-d" type="date" className={cx.in} value={date} disabled={action!=="move"} onChange={e=>setDate(e.target.value)}/></div>
   <div><label htmlFor="ad-t">{t.time}</label><input id="ad-t" type="time" className={cx.in} value={time} disabled={action!=="move"} onChange={e=>setTime(e.target.value)}/></div>
   <div><label htmlFor="ad-u">{t.purpose}</label><input id="ad-u" className={cx.in} value="" disabled aria-describedby="ad-u-why"/><small id="ad-u-why" className={cx.why}>{t.purposeWhy}</small></div>
   <div><label htmlFor="ad-a">{t.action}</label><select id="ad-a" className={cx.in} value={action} onChange={e=>{setAction(e.target.value as "keep"|"move"|"cancel");setMsg("");setError("");}}>
    <option value="keep">{t.keep}</option><option value="move">{t.move}</option><option value="cancel">{t.cancel}</option></select></div>
   <div className={cx.full}><label htmlFor="ad-r">{t.reason}</label><select id="ad-r" className={cx.in} value={reason} disabled={action!=="cancel"} onChange={e=>setReason(e.target.value)}>
    <option value="">—</option>{CLOSURE_REASONS.filter(x=>x.code!=="PATIENT_DID_NOT_ATTEND"&&x.code!=="RESCHEDULED").map(x=><option key={x.code} value={x.code}>{reasonLabel(CLOSURE_REASONS,x.code,lang)}</option>)}</select></div>
  </div>
  <div className={cx.formActs}><Btn primary icon={Check} type="submit" busy={busy}>{t.save}</Btn></div>
  <p role="status" aria-live="polite">{msg}</p>{error&&<p role="alert" className={cx.why}>{error}</p>}
 </form>;
}
