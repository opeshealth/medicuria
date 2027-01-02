"use client";
/**
 * Appointments, exactly as drawn (2-doctor.html, menu "Appointments", last layer): Book appointment, the four tiles (Booked, Arrived,
 * Completed, Free times), the seven day buttons ("Fri 4 Dec · n booked"), the tabs Day / List, the diary with every booking and every
 * "Free — book this time", the panel "Appointment · name", the booking in four steps, the slip, the other screen and the two charts.
 *
 * Read: the clinic diary of the scheduling service over the seven drawn days (/api/scheduling/proxy/appointments/diary, V568). It is the
 * diary of the clinic the doctor staffs. A doctor who is linked to no clinic sees the hospital's appointments and chooses a clinic to see
 * its free times. Slot length and clinic hours are the published slots; nothing is worked out here.
 * Every button is the service's own command with the appointment's version; the service says which commands this person may use (viewerMay).
 */
import {DateInput} from "../../../ui/DateInput";
import {useMemo,useState} from "react";
import {ArrowLeft,ArrowRight,Bandage,CalendarCheck,CalendarClock,CalendarDays,CalendarPlus,Check,ChevronRight,CircleCheck,Clock,DoorOpen,Eye,FlaskConical,FolderOpen,History,List,Loader,Lock,
 MessageSquare,MousePointerClick,Plus,Printer,Shapes,Stethoscope,User,UserX,X} from "lucide-react";
import {api,serviceName,uuid as uuidRe,type Result} from "../../../../lib/scheduling/client";
import {CLOSURE_REASONS,reasonLabel} from "../../../../lib/scheduling/reason-codes";
import {VISIT_TYPES,addDays,diaryUrl,parseDiary,refusalWords,sameDay,stepOf,visitWord,type Diary,type DiaryItem,type VisitType} from "../../../../lib/scheduling/diary";
import {useClinics,type Clinics} from "../../../../lib/scheduling/hooks";
import {actionTitle,appointmentActions,confirmationText} from "../../../scheduling/appointment-detail.mjs";
import {confirmAccessible} from "../../kit";
import {ResourceSelect,SlotDayPicker,resourceName} from "../../../scheduling/pickers";
import {IdentityProofIssue} from "../../../registry/IdentityProofIssue";
import {printDocument} from "../../../print/PrintPreview";
import {facilityClockIn,facilityDay} from "../../../../lib/facility-format";
import {facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {useStaffDirectory,type StaffDirectory} from "../../../../lib/hr/staff-directory";
import {patientLabel,usePatientIdentities} from "../../../shared-pickers/pickers";
import {recordNumber} from "../../../../lib/registry/patient-search";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {steady,useJsonRead} from "../DrawnMore";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CONSULT_PRESS} from "../../../encounters/consult-press";
import {Acts,Bars,Btn,Card,Chart,Charts,Cols,Detail,Drawer,Field,Head,Ic,Page,Panel,PatientWho,Pill,Steps,Table,Tabs,Tiles,Unread,cx,dayWords,fill,useLang,useToast,type Icon,type Lang,type Tone} from "./Kit";
import {PrintRowsButton} from "../../../drawn-support/PrintRowsButton";
import a from "./appointments.module.css";

const TEXT={
 en:{title:"Appointments",line:"Your clinic diary. Click a patient for details, or a free time to book.",book:"Book appointment",tiles:"Appointments",booked:"Booked",arrived:"Arrived",completed:"Completed",
  free:"Free times",week:"Days",nBooked:"{n} booked",view:"Diary view",day:"Day",list:"List",withDoctor:"With doctor",cancelled:"Cancelled",missed:"Did not come",
  what:"the appointments",noFree:"Choose a clinic to see its free times.",none:"No appointment on this day.",open:"Open",bookFree:"Free — book this time",listOf:"{day} — list",
  clinic:"Clinic",chooseClinic:"Choose your clinic",allClinics:"All clinics of the hospital",clinicsReading:"Reading the clinics…",clinicsUnread:"The clinics could not be read. The appointments below are still correct.",noClinics:"No clinic is registered yet. An administrator adds clinics on Resource availability.",notLinked:"Your account is not linked to a clinic yet. Choose a clinic to see its appointments and its free times. An administrator can link you, so that your own clinic opens by itself.",
  tooMany:"There are more appointments than this page can show. Choose one clinic to see all of its appointments.",
  time:"Time",patient:"Patient",type:"Type",where:"Where they are",action:"Action",detail:"Appointment detail",charts:"Appointment charts",perDay:"Booked per day",whyCome:"Why they come",
  panel:"Appointment · {n}",dateTime:"Date and time",doctor:"Doctor",room:"Room",problem:"Problem on record",phone:"Phone",onRecord:"On the patient record",
  checkIn:"Check in",start:"Start consultation",move:"Reschedule",noShow:"Did not come",slip:"Print slip",record:"Open record",cancelWhy:"Reason, needed to cancel",cancel:"Cancel appointment",again:"Book again",
  noCheckIn:"Reception checks patients in. Your account may not do it.",notToday:"A patient is checked in on the day of the appointment.",noRight:"Your account may not do this. Ask Reception.",
  checkedIn:"Patient checked in",markedMissed:"Marked as did not come",cancelledSaid:"Appointment cancelled. No message was sent: tell the patient.",choose:"Choose",needReason:"Choose the reason first.",
  slipTitle:"Appointment slip",print:"Print",date:"Date"},
 fr:{title:"Rendez-vous",line:"Votre agenda. Cliquez un patient, ou un créneau libre.",book:"Prendre rendez-vous",tiles:"Rendez-vous",booked:"Réservés",arrived:"Arrivés",completed:"Terminés",
  free:"Créneaux libres",week:"Jours",nBooked:"{n} réservés",view:"Vue de l’agenda",day:"Jour",list:"Liste",withDoctor:"Chez le médecin",cancelled:"Annulé",missed:"Absent",
  what:"les rendez-vous",noFree:"Choisissez une consultation pour voir ses créneaux libres.",none:"Aucun rendez-vous ce jour-là.",open:"Ouvrir",bookFree:"Libre — réserver ce créneau",listOf:"{day} — liste",
  clinic:"Consultation",chooseClinic:"Choisissez votre consultation",allClinics:"Toutes les consultations de l’hôpital",clinicsReading:"Lecture des consultations…",clinicsUnread:"Les consultations n’ont pas pu être lues. Les rendez-vous ci-dessous restent exacts.",noClinics:"Aucune consultation n’est encore enregistrée. Un administrateur les ajoute dans Disponibilité des ressources.",notLinked:"Votre compte n’est pas encore relié à une consultation. Choisissez-en une pour voir ses rendez-vous et ses créneaux libres. Un administrateur peut vous y relier : la vôtre s’ouvrira alors d’elle-même.",
  tooMany:"Il y a plus de rendez-vous que cette page ne peut en montrer. Choisissez une consultation pour voir tous les siens.",
  time:"Heure",patient:"Patient",type:"Type",where:"Où en est le patient",action:"Action",detail:"Détail du rendez-vous",charts:"Graphiques des rendez-vous",perDay:"Réservés par jour",whyCome:"Motifs de visite",
  panel:"Rendez-vous · {n}",dateTime:"Date et heure",doctor:"Médecin",room:"Salle",problem:"Problème au dossier",phone:"Téléphone",onRecord:"Dans le dossier du patient",
  checkIn:"Enregistrer l’arrivée",start:"Commencer la consultation",move:"Reporter",noShow:"N’est pas venu",slip:"Imprimer le bon",record:"Ouvrir le dossier",cancelWhy:"Motif, nécessaire pour annuler",cancel:"Annuler le rendez-vous",again:"Réserver de nouveau",
  noCheckIn:"L’accueil enregistre les arrivées. Votre compte ne le permet pas.",notToday:"L’arrivée s’enregistre le jour du rendez-vous.",noRight:"Votre compte ne le permet pas. Demandez à l’accueil.",
  checkedIn:"Arrivée du patient enregistrée",markedMissed:"Noté comme absent",cancelledSaid:"Rendez-vous annulé. Aucun message n’a été envoyé : prévenez le patient.",choose:"Choisir",needReason:"Choisissez d’abord le motif.",
  slipTitle:"Bon de rendez-vous",print:"Imprimer",date:"Date"},
} as const;
type Words=(typeof TEXT)[Lang];
/** Booking and rescheduling: the four drawn steps. */
const BOOK={
 en:{steps:["Patient","Visit","Date and time","Confirm"],title:"Book appointment",moveTitle:"Reschedule",reason:"Reason",back:"Back",next:"Next",confirm:"Confirm booking",confirmMove:"Confirm the new time",booked:"{n} booked for {d}",moved:"{n} moved to {d}",
  needPatient:"Choose a patient and confirm the identity first.",needTime:"Choose a free time.",shortReason:"Write at least two letters for the reason, or leave it empty.",later:"Another date",sooner:"Back to these days",noSlot:"No time is published on this day.",
  patient:"Patient",visit:"Visit",date:"Date",time:"Time",doctor:"Doctor",slot:"Free time",clinic:"Clinic",remind:"Send a reminder to the patient’s phone",remindOff:"Reminders by message are not switched on in this hospital.",reading:"Reading the time…",taken:"taken",times:"Times",days:"Days",types:"Visit"},
 fr:{steps:["Patient","Visite","Date et heure","Confirmer"],title:"Prendre rendez-vous",moveTitle:"Reporter",reason:"Motif",back:"Retour",next:"Suivant",confirm:"Confirmer la réservation",confirmMove:"Confirmer le nouvel horaire",booked:"{n} : rendez-vous le {d}",moved:"{n} : reporté au {d}",
  needPatient:"Choisissez d’abord un patient et confirmez son identité.",needTime:"Choisissez un créneau libre.",shortReason:"Écrivez au moins deux lettres pour le motif, ou laissez-le vide.",later:"Une autre date",sooner:"Revenir à ces jours",noSlot:"Aucun créneau n’est publié ce jour-là.",
  patient:"Patient",visit:"Visite",date:"Date",time:"Heure",doctor:"Médecin",slot:"Créneau libre",clinic:"Consultation",remind:"Envoyer un rappel sur le téléphone du patient",remindOff:"Les rappels par message ne sont pas activés dans cet hôpital.",reading:"Lecture du créneau…",taken:"pris",times:"Heures",days:"Jours",types:"Visite"},
} as const;
const DAYS={en:["Sun","Mon","Tue","Wed","Thu","Fri","Sat"],fr:["dim.","lun.","mar.","mer.","jeu.","ven.","sam."]};
/** "Fri 4 Dec", as the drawing writes a day. */
const dayName=(day:string,lang:Lang)=>DAYS[lang][new Date(day+"T00:00:00Z").getUTCDay()]+" "+dayWords(day,lang,false);
export const APPOINTMENT_SCREENS:readonly GenericScreen[]=[
 {en:"Appointment calendar",fr:"Agenda des rendez-vous",lineEn:"Your clinic today",lineFr:"Votre consultation du jour",icon:CalendarDays},
 {en:"Appointment detail",fr:"Détail du rendez-vous",lineEn:"Change, move or cancel",lineFr:"Modifier, déplacer ou annuler",icon:CalendarDays},// the form is AppointmentDetailDrawn below
];
/** The drawn icon of each visit type; a visit whose type was not recorded has the neutral one. */
const TYPE_ICON:Record<string,Icon>={CONSULTATION:Stethoscope,FOLLOW_UP:History,RESULTS_REVIEW:FlaskConical,PROCEDURE:Bandage};
const typeIcon=(code:string|null):Icon=>TYPE_ICON[code??""]??Shapes;
const steps=(t:Words)=>[{icon:CalendarCheck,label:t.booked},{icon:DoorOpen,label:t.arrived},{icon:Stethoscope,label:t.withDoctor},{icon:CircleCheck,label:t.completed}];
/** The state word and its colour: ended appointments red, as drawn. */
function stateOf(x:DiaryItem,t:Words):{word:string;tone:Tone}{
 if(x.status==="CANCELLED")return {word:t.cancelled,tone:"urg"};
 if(x.status==="NO_SHOW")return {word:t.missed,tone:"urg"};
 const at=stepOf(x);
 return {word:steps(t)[at].label,tone:at===3?"ok":at===2?"warn":"rou"};
}
/** Booked, as the drawing counts it: neither cancelled nor missed. */
const live=(x:DiaryItem)=>stepOf(x)>=0;
/** What the booking opens with: a free time from the diary, a patient to book again, or an appointment to move. */
type Asked={slot?:Chosen;patient?:string;move?:DiaryItem};
type Chosen={slotId:string;startsAt:string};

export function DoctorAppointments({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const hospital=useFacilityProfile();
 const lang=useLang(asked),t=TEXT[lang];
 const zone=hospital.timeZone??null,today=facilityToday();
 const [sub,setSub]=useState(initialSub);
 const days=useMemo(()=>Array.from({length:7},(_,i)=>addDays(today,i)),[today]);
 const [clinic,setClinic]=useState(""),[tick,setTick]=useState(0);
 // zone is a dependency because the first and last instant of a hospital day depend on it.
 // eslint-disable-next-line react-hooks/exhaustive-deps
 const url=useMemo(()=>diaryUrl(today,7,clinic||null),[today,clinic,zone]);
 const read=steady(useJsonRead<Diary>(url,parseDiary,tick));
 const diary=read.data,ready=read.phase==="ready";
 const all=useMemo(()=>diary?.items??[],[diary]);
 const [day,setDay]=useState(""),[view,setView]=useState<"day"|"list">("day");
 const [booking,setBooking]=useState<Asked|null>(null),[openId,setOpenId]=useState<string|null>(null);
 useAutoRefresh(()=>setTick(n=>n+1),!booking&&!openId&&sub===0);
 const [toast,say]=useToast();
 const shownDay=days.includes(day)?day:today;
 const onDay=all.filter(x=>sameDay(x.startsAt,shownDay,zone)),freeOnDay=(diary?.free??[]).filter(x=>sameDay(x.startsAt,shownDay,zone));
 const who=usePatientIdentities(all.map(x=>x.patientId).filter((x):x is string=>!!x));
 const staff=useStaffDirectory();
 // A clinic is chosen by a doctor who is linked to none; the list of clinics is read only then, and for a booking.
 const unlinked=diary?.scope==="FACILITY"||!!clinic;
 const clinics=useClinics(unlinked||booking!==null);
 const n=(f:(x:DiaryItem)=>boolean)=>ready?onDay.filter(f).length:null;
 const reload=()=>setTick(x=>x+1);
 const chosen=all.find(x=>x.id===openId)??null;
 if(sub>0)return <Page data-drawn-doctor="appointments-other"><GenericDrawn item={{en:"Appointments",fr:"Rendez-vous"}} icon={CalendarDays} screens={APPOINTMENT_SCREENS} sub={sub} onSub={setSub} lang={lang}><Unread phase={read.phase} lang={lang} what={t.what}/><AppointmentDetailDrawn lang={lang} zone={zone} appts={all.filter(x=>appointmentActions(x.status).length>0)} who={who} onChanged={reload}/></GenericDrawn><div className={cx.end}/></Page>;
 /** The diary: every booking and every free time of the day, by the clock. */
 const lines=[...onDay.map(x=>({at:x.startsAt,item:x,free:null})),...freeOnDay.map(x=>({at:x.startsAt,item:null,free:x}))].sort((p,q)=>Date.parse(p.at)-Date.parse(q.at));
 return <Page data-drawn-doctor="appointments">
  <Head icon={CalendarCheck} title={t.title} line={t.line} id="ap-title" actions={<><PrintRowsButton lang={lang} className={cx.sm} disabled={!ready||!onDay.length} make={()=>({title:t.title,filters:[dayName(shownDay,lang)],warnings:[diary?.truncated&&t.tooMany],cols:[t.time,t.patient,t.type,t.where],
   rows:onDay.map(x=>{const st=stateOf(x,t);return [showTime(x.startsAt,{part:"time"}),x.patientId?{text:patientLabel(who[x.patientId],lang),strong:true}:null,visitWord(x.visitType,lang),st.tone==="urg"?{text:st.word,tone:"urgent" as const}:st.word];})})}/>
   <Btn icon={CalendarDays} onClick={()=>setSub(1)}>{t.detail}</Btn><Btn primary icon={CalendarPlus} onClick={()=>setBooking({})}>{t.book}</Btn></>}/>
  {toast}
  <Tiles label={t.tiles} items={[
   {key:"booked",icon:CalendarCheck,label:t.booked,value:n(live),why:t.what},{key:"arrived",icon:DoorOpen,label:t.arrived,value:n(x=>stepOf(x)===1),why:t.what},
   {key:"completed",icon:CircleCheck,label:t.completed,value:n(x=>stepOf(x)===3),why:t.what},{key:"free",icon:CalendarDays,label:t.free,value:ready&&diary?.scope!=="FACILITY"?freeOnDay.length:null,why:t.noFree}]}/>
  <ul className={cx.week} aria-label={t.week}>{days.map(d=><li key={d}><button type="button" className={cx.dayBtn} aria-pressed={d===shownDay} onClick={()=>setDay(d)}>
   <b><Ic icon={CalendarDays}/> {dayName(d,lang)}</b><small>{ready?fill(t.nBooked,{n:all.filter(x=>live(x)&&sameDay(x.startsAt,d,zone)).length}):"—"}</small></button></li>)}</ul>
  <Tabs idPrefix="ap" label={t.view} active={view} onChange={setView} tabs={[{key:"day",label:t.day,icon:CalendarDays},{key:"list",label:t.list,icon:List}]}/>
  <Panel idPrefix="ap" active={view}>
   <Card icon={CalendarClock} title={view==="day"?dayName(shownDay,lang):fill(t.listOf,{day:dayName(shownDay,lang)})} id="ap-day-h">
    <Unread phase={read.phase} lang={lang} what={t.what}/>
    {ready&&diary?.truncated&&<p role="status" className={cx.note}>{t.tooMany}</p>}
    {ready&&view==="day"&&(lines.length===0?<p className={cx.empty}>{t.none}</p>:
     <ol className={cx.lines}>{lines.map(l=>{const time=showTime(l.at,{part:"time"});
      if(l.free){const slot=l.free;return <li key={slot.slotId} className={cx.line}><b>{time}</b><button type="button" className={a.free} aria-label={time+" · "+t.bookFree} onClick={()=>setBooking({slot})}><Ic icon={Plus}/> {t.bookFree}</button></li>;}
      const x=l.item,st=stateOf(x,t);
      return <li key={x.id} className={cx.line}><b>{time}</b><button type="button" className={cx.slot} onClick={()=>setOpenId(x.id)}>
       <Ic icon={User}/><span>{x.patientId?<PatientWho who={who[x.patientId]} lang={lang}/>:"—"}</span><span className={a.kind}><Ic icon={typeIcon(x.visitType)}/> {visitWord(x.visitType,lang)}</span><Pill tone={st.tone}>{st.word}</Pill><Ic icon={ChevronRight}/></button></li>;})}</ol>)}
    {ready&&view==="list"&&<Table lang={lang} caption={fill(t.listOf,{day:dayName(shownDay,lang)})} empty={onDay.length===0} cols={[{icon:Clock,label:t.time},{icon:User,label:t.patient},{icon:Shapes,label:t.type},{icon:Loader,label:t.where},{icon:MousePointerClick,label:t.action}]}>
     {onDay.map(x=>{const st=stateOf(x,t);return <tr key={x.id}><td><b>{showTime(x.startsAt,{part:"time"})}</b></td><td>{x.patientId?<PatientWho who={who[x.patientId]} lang={lang}/>:"—"}</td>
      <td><Ic icon={typeIcon(x.visitType)}/> {visitWord(x.visitType,lang)}</td><td>{live(x)?<Steps steps={steps(t)} reached={stepOf(x)} word={st.word}/>:<Pill tone={st.tone}>{st.word}</Pill>}</td>
      <td><span data-row-actions=""><Btn primary icon={Eye} onClick={()=>setOpenId(x.id)}>{t.open}</Btn></span></td></tr>;})}
    </Table>}
   </Card>
  </Panel>
  {/* Not drawn: only a doctor linked to no clinic sees it. It stands under the diary, so the calendar comes first and works without it. */}
  {unlinked&&<Card icon={Stethoscope} title={t.chooseClinic} id="ap-clinic-h"><p className={cx.note}>{t.notLinked}</p>
   {clinics.failure?<p className={cx.note} role="status">{t.clinicsUnread}</p>:!clinics.ready?<p className={cx.note} role="status">{t.clinicsReading}</p>:!clinics.rows.length?<p className={cx.note} role="status">{t.noClinics}</p>
    :<div className={a.clinic}><Field id="ap-clinic" label={t.clinic}><select id="ap-clinic" className={cx.in} value={clinic} onChange={e=>{setClinic(e.target.value);setOpenId(null);}}>
     <option value="">{t.allClinics}</option>{clinics.rows.map(r=><option key={r.id} value={r.id}>{resourceName(r,lang)}</option>)}</select></Field></div>}
  </Card>}
  <Charts label={t.charts}>
   <Chart icon={CalendarDays} title={t.perDay}>{ready?<Cols label={t.perDay} rows={days.map(d=>({key:d,label:dayWords(d,lang,false),value:all.filter(x=>live(x)&&sameDay(x.startsAt,d,zone)).length,tone:"blue" as const}))}/>:<Unread phase={read.phase} lang={lang} what={t.what}/>}</Chart>
   <Chart icon={MessageSquare} title={t.whyCome}>{ready?<Bars label={t.whyCome} rows={[...VISIT_TYPES.map(v=>v.code as string),""].map(code=>({key:code||"none",label:visitWord(code,lang),value:all.filter(x=>live(x)&&(x.visitType??"")===code).length,tone:"blue" as const})).filter(r=>r.key!=="none"||r.value>0)}/>:<Unread phase={read.phase} lang={lang} what={t.what}/>}</Chart>
  </Charts>
  <div className={cx.end}/>
  {chosen&&!booking&&<AppointmentPanel key={chosen.id} x={chosen} t={t} lang={lang} zone={zone} today={today} may={diary?.may??[]} who={who} staff={staff} hospital={hospital.values.hospitalName??""}
   onClose={()=>setOpenId(null)} onDone={m=>{setOpenId(null);say(m);reload();}} onStale={reload} onBook={b=>{setOpenId(null);setBooking(b);}}/>}
  {booking&&<BookAppointment lang={lang} zone={zone} days={days} diary={diary} first={shownDay} asked={booking} clinics={clinics} staff={staff}
   onClose={()=>setBooking(null)} onDone={(m,at)=>{setBooking(null);const d=facilityDay(at,zone);if(days.includes(d))setDay(d);say(m);reload();}} onStale={reload}/>}
 </Page>;
}

/** The doctor of an appointment, from the shift or the staff-clinic link; the clinic's name while no person is known. */
const doctorOf=(x:DiaryItem|undefined,staff:StaffDirectory,lang:Lang):string=>staff.find(x?.practitionerId)?.displayName||(x?serviceName(x,lang):"")||"—";

/**
 * side("Appointment · name"): the steps, the details and the drawn buttons. Did not come and Cancel ask first and name the patient. A booking
 * that was never confirmed is confirmed by the same press, because the service lets only a confirmed one arrive or be missed.
 */
function AppointmentPanel({x,t,lang,zone,today,may,who,staff,hospital,onClose,onDone,onStale,onBook}:{x:DiaryItem;t:Words;lang:Lang;zone:string|null;today:string;may:string[];who:ReturnType<typeof usePatientIdentities>;
 staff:StaffDirectory;hospital:string;onClose:()=>void;onDone:(m:string)=>void;onStale:()=>void;onBook:(b:Asked)=>void}){
 const [busy,setBusy]=useState(""),[error,setError]=useState(""),[reason,setReason]=useState("");
 const at=stepOf(x),open=at>=0&&at<3,st=stateOf(x,t);
 const name=patientLabel(x.patientId&&who[x.patientId]?{...who[x.patientId],age:null}:undefined,lang);
 const when=dayName(facilityDay(x.startsAt,zone),lang)+", "+showTime(x.startsAt,{part:"time"}),room=x.location||serviceName(x,lang)||"—";
 const isToday=sameDay(x.startsAt,today,zone);
 const can=(...names:string[])=>names.every(k=>may.includes(k));
 const needsConfirm=x.status==="REQUESTED";
 /** Sends one command; the confirmation of a new booking goes first when that command needs it. */
 const act=async(action:"arrive"|"no-show"|"cancel",said:string,reasonCode?:string)=>{
  if(action!=="arrive"&&!(await confirmAccessible(confirmationText({action,patient:name,when,reason:reasonCode?reasonLabel(CLOSURE_REASONS,reasonCode,lang):undefined,lang}),lang,{title:actionTitle(action,lang),confirmLabel:action==="cancel"?t.cancel:t.noShow,tone:"danger"})))return;
  setBusy(action);setError("");
  let version=x.version,r:Result<{version?:number}>|null=null;
  if(needsConfirm&&action!=="cancel"){r=await api<{version?:number}>("POST","appointments/"+x.id+"/confirm",{body:{expectedVersion:version}});if(r.ok)version=r.data.version??version+1;}
  if(!r||r.ok)r=await api<{version?:number}>("POST","appointments/"+x.id+"/"+action,{body:{expectedVersion:version,...(reasonCode?{reasonCode}:{})}});
  setBusy("");
  if(r.ok){onDone(said);return;}
  setError(refusalWords(r.error,lang));
  if(r.status===409)onStale();
 };
 const cancel=()=>{if(!reason){setError(t.needReason);return;}void act("cancel",t.cancelledSaid,reason);};
 /** The consultation opens at once. The step "With doctor" is stamped beside it, when this person may write it; it never holds the doctor up. */
 const started=()=>{if(at===1&&can("start"))void api("POST","appointments/"+x.id+"/start",{body:{expectedVersion:x.version}});};
 const record=x.patientId&&<PatientTaskLink screen="M01-S03" patient={x.patientId} className={cx.sm}><Ic icon={FolderOpen}/>{t.record}</PatientTaskLink>;
 const slip=()=>printDocument({kind:"document",title:t.slipTitle,paper:"A5",record:{kind:"APPOINTMENT_SLIP",ref:x.id},subject:[[t.patient,name],...(x.patientId?[[lang==="fr"?"N° de dossier":"Hospital number",recordNumber(x.patientId)] as [string,string]]:[])],
  sections:[{type:"facts",columns:1,rows:[[t.date,{text:dayName(facilityDay(x.startsAt,zone),lang),strong:true}],[t.time,{text:showTime(x.startsAt,{part:"time"}),strong:true}],[t.doctor,doctorOf(x,staff,lang)],[t.room,room]]}]},lang);
 return <Drawer title={fill(t.panel,{n:name})} onClose={onClose} lang={lang}>
  {x.patientId&&<PatientWho who={who[x.patientId]} lang={lang}/>}
  <div className={a.stand}>{at<0?<Pill tone={st.tone}>{st.word}</Pill>:<Steps steps={steps(t)} reached={at} word={st.word}/>}</div>
  <Detail lang={lang} rows={[[t.dateTime,when],[t.type,visitWord(x.visitType,lang)+(x.reason?" · "+x.reason:"")],[t.doctor,doctorOf(x,staff,lang)],[t.room,room],[t.problem,t.onRecord],[t.phone,t.onRecord]]}/>
  {open?<>
   <Acts>
    {at===0?<Btn primary icon={DoorOpen} busy={busy!==""} why={!isToday?t.notToday:can("arrive",...(needsConfirm?["confirm"]:[]))?null:t.noCheckIn} onClick={()=>void act("arrive",t.checkedIn)}>{t.checkIn}</Btn>
     :x.patientId&&<PatientTaskLink query={CONSULT_PRESS} screen="M05-S01" patient={x.patientId} className={cx.sm+" "+cx.p} onNavigate={started}><Ic icon={Stethoscope}/>{t.start}</PatientTaskLink>}
    {at===0&&<Btn icon={CalendarClock} why={can("book")?null:t.noRight} onClick={()=>onBook({move:x})}>{t.move}</Btn>}
    {at===0&&<Btn icon={UserX} busy={busy!==""} why={can("no-show",...(needsConfirm?["confirm"]:[]))?null:t.noRight} onClick={()=>void act("no-show",t.markedMissed)}>{t.noShow}</Btn>}
    <Btn icon={Printer} onClick={()=>slip()}>{t.slip}</Btn>
    {record}
   </Acts>
   {at===0&&isToday&&!can("arrive")&&<p className={cx.note}>{t.noCheckIn}</p>}
   <div className={cx.gap10}/>
   <Field id="ap-why" label={t.cancelWhy}><select id="ap-why" className={cx.in} value={reason} disabled={!can("cancel")} onChange={e=>setReason(e.target.value)}><option value="">{t.choose}</option>
    {CLOSURE_REASONS.filter(r=>r.code!=="PATIENT_DID_NOT_ATTEND"&&r.code!=="RESCHEDULED").map(r=><option key={r.code} value={r.code}>{reasonLabel(CLOSURE_REASONS,r.code,lang)}</option>)}</select></Field>
   <Acts><Btn icon={X} busy={busy!==""} why={can("cancel")?null:t.noRight} onClick={cancel}>{t.cancel}</Btn></Acts>
   {!can("cancel")&&<p className={cx.note}>{t.noRight}</p>}
  </>:<Acts><Btn primary icon={CalendarPlus} onClick={()=>onBook({patient:x.patientId??undefined})}>{t.again}</Btn>{record}</Acts>}
  {error&&<p role="alert">{error}</p>}
 </Drawer>;
}

/**
 * bookPanel(): Patient, Visit, Date and time, Confirm. The proof of identity (M01) sits inside Patient, because no appointment is booked without
 * it. Moving an appointment opens at Date and time: its patient, visit and proof stay as they are. Another date than the seven days, or a
 * doctor linked to no clinic, uses the shared free-time picker (31 days).
 */
function BookAppointment({lang,zone,days,diary,first,asked,clinics,staff,onClose,onDone,onStale}:{lang:Lang;zone:string|null;days:string[];diary:Diary|null;first:string;asked:Asked;clinics:Clinics;staff:StaffDirectory;
 onClose:()=>void;onDone:(m:string,at:string)=>void;onStale:()=>void}){
 const t=BOOK[lang],move=asked.move;
 const [step,setStep]=useState(move?2:0);
 const [patientRef,setPatientRef]=useState(move?.patientId??""),[proofId,setProofId]=useState("");
 const [type,setType]=useState<VisitType>("CONSULTATION"),[reason,setReason]=useState("");
 const [day,setDay]=useState(asked.slot?facilityDay(asked.slot.startsAt,zone):move&&days.includes(facilityDay(move.startsAt,zone))?facilityDay(move.startsAt,zone):first);
 const [slot,setSlot]=useState<Chosen|null>(asked.slot??null);
 const mine=diary&&diary.scope!=="FACILITY"?diary.clinics:[];
 const [resourceId,setResourceId]=useState(move?.resourceId??mine[0]?.id??""),[later,setLater]=useState(mine.length===0);
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const who=usePatientIdentities(patientRef?[patientRef]:[]);
 const name=patientLabel(patientRef&&who[patientRef]?{...who[patientRef],age:null}:undefined,lang);
 /** The time pressed is marked at once: the list already knows when it starts. */
 const pickLater=(id:string,startsAt:string)=>{setError("");setSlot({slotId:id,startsAt});};
 const sorted=[...(diary?.free??[]).filter(x=>sameDay(x.startsAt,day,zone)&&(!move||x.resourceId===move.resourceId)).map(x=>({at:x.startsAt,slotId:x.slotId,free:true})),
  ...(diary?.items??[]).filter(x=>x.status!=="CANCELLED"&&x.status!=="NO_SHOW"&&sameDay(x.startsAt,day,zone)&&(!move||x.resourceId===move.resourceId)).map(x=>({at:x.startsAt,slotId:x.slotId,free:false}))].sort((p,q)=>Date.parse(p.at)-Date.parse(q.at));
 const next=()=>{
  setError("");
  if(step===0&&(!proofId||!uuidRe.test(patientRef))){setError(t.needPatient);return;}
  if(step===1&&reason.trim().length===1){setError(t.shortReason);return;}
  if(step===2&&!slot){setError(t.needTime);return;}
  // A free time pressed in the diary already answers "Date and time"; Back still leads there to change it.
  setStep(step===1&&asked.slot&&slot?3:step+1);
 };
 /** Books the chosen free time, or moves the appointment to it with the version read. On a conflict the diary is read again and another time is asked
  * for, so a time taken by somebody else is not booked twice. */
 const save=async()=>{
  if(!slot)return;
  setBusy(true);setError("");
  const r=move?await api("POST","appointments/"+move.id+"/reschedule",{body:{expectedVersion:move.version,slotId:slot.slotId}})
   :await api("POST","appointments",{body:{patientRef,proofId,slotId:slot.slotId,visitType:type,...(reason.trim()?{reason:reason.trim()}:{})}});
  setBusy(false);
  if(r.ok){onDone(fill(move?t.moved:t.booked,{n:name,d:dayName(facilityDay(slot.startsAt,zone),lang)+", "+showTime(slot.startsAt,{part:"time"})}),slot.startsAt);return;}
  setError(refusalWords(r.error,lang));
  if(r.status===409){onStale();if(/slot|conflict|roster/.test(r.error)){setSlot(null);setStep(2);}}
 };
 const icons:Icon[]=[User,Shapes,CalendarClock,CircleCheck];
 const slotClinic=diary?.free.find(x=>x.slotId===slot?.slotId)?.resourceId??resourceId;
 const doctor=doctorOf(diary?.items.find(x=>x.resourceId===slotClinic&&!!x.practitionerId),staff,lang);
 const clinicRow=mine.find(c=>c.id===slotClinic)??clinics.rows.find(c=>c.id===slotClinic);
 const clinicName=(clinicRow?serviceName(clinicRow,lang):"")||(move?serviceName(move,lang):"")||"—";
 const visit=move?move.visitType:type;
 return <Drawer title={move?t.moveTitle:t.title} onClose={onClose} lang={lang}>
  <ol className={a.steps}>{t.steps.map((s,i)=><li key={s} data-at={i===step?"now":i<step?"done":undefined} aria-current={i===step?"step":undefined}><Ic icon={i<step?Check:icons[i]}/>{s}</li>)}</ol>
  {/* Kept in the page while another step is shown, so that going back does not ask for the identity again. */}
  {!move&&<div hidden={step!==0}><IdentityProofIssue id="ap-proof" lang={lang} purpose="BOOK" initialPatient={asked.patient} onProof={(pid,pref)=>{setProofId(pid);setPatientRef(pref);}}/></div>}
  {step===1&&<>
   <div className={a.types} role="group" aria-label={t.types}>{VISIT_TYPES.map(v=><button key={v.code} type="button" className={a.pick} aria-pressed={type===v.code} onClick={()=>setType(v.code)}><Ic icon={typeIcon(v.code)}/><b>{v[lang]}</b></button>)}</div>
   <Field id="ap-reason" label={t.reason}><input id="ap-reason" className={cx.in} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></Field></>}
  {step===2&&(later?<>
    {!move&&mine.length!==1&&<ResourceSelect label={t.clinic} lang={lang} required list={mine.length?{ready:true,failure:null,rows:clinics.rows.filter(r=>mine.some(c=>c.id===r.id)).concat(mine.filter(c=>!clinics.rows.some(r=>r.id===c.id)).map(asRow))}:clinics} value={resourceId} onChange={v=>{setResourceId(v);setSlot(null);}}/>}
    <SlotDayPicker id="ap-slot" label={t.slot} lang={lang} resource={resourceId} value={slot?.slotId??""} onChange={pickLater} exclude={move?[move.slotId]:[]}
     dayOf={(iso:string)=>facilityDay(iso,zone)} dayLabel={(d:string)=>dayName(d,lang)} hhmm={(iso:string)=>showTime(iso,{part:"time"})} required/>
    {mine.length>0&&<Btn icon={CalendarDays} onClick={()=>{setLater(false);setSlot(null);}}>{t.sooner}</Btn>}
   </>:<>
    <div className={a.days} role="group" aria-label={t.days}>{days.map(d=><button key={d} type="button" className={a.pick} aria-pressed={d===day} onClick={()=>{setDay(d);setSlot(null);}}><Ic icon={CalendarDays}/> {dayName(d,lang)}</button>)}
     <button type="button" className={a.pick} onClick={()=>{setLater(true);setSlot(null);}}><Ic icon={CalendarPlus}/> {t.later}</button></div>
    {sorted.length===0?<p className={cx.empty}>{t.noSlot}</p>:<div className={a.times} role="group" aria-label={t.times}>{sorted.map(x=>{const time=showTime(x.at,{part:"time"});return x.free
     ?<button key={x.slotId} type="button" className={a.pick} aria-pressed={slot?.slotId===x.slotId} onClick={()=>setSlot({slotId:x.slotId,startsAt:x.at})}><Ic icon={Clock}/> {time}</button>
     :<span key={x.slotId+x.at} className={a.taken}><Ic icon={Lock}/> {time}<span className={cx.why}> {t.taken}</span></span>;})}</div>}
   </>)}
  {step===3&&slot&&<>
   <Detail lang={lang} rows={[[t.patient,name],[t.visit,visitWord(visit,lang)],[t.date,dayName(facilityDay(slot.startsAt,zone),lang)],[t.time,showTime(slot.startsAt,{part:"time"})],[t.doctor,doctor==="—"?clinicName:doctor],[t.reason,(move?move.reason:reason.trim())||"—"]]}/>
   {/* Messages to patients are never switched on from here: the drawn choice is shown, off, with its reason. */}
   <label className={a.remind}><input type="checkbox" checked={false} disabled readOnly aria-describedby="ap-remind-off"/>{t.remind}</label><small id="ap-remind-off">{t.remindOff}</small></>}
  {error&&<p role="alert">{error}</p>}
  <div className={a.ends}>{step>(move?2:0)?<Btn icon={ArrowLeft} onClick={()=>{setError("");setStep(step-1);}}>{t.back}</Btn>:<span/>}
   {step<3?<Btn primary icon={ArrowRight} onClick={next}>{t.next}</Btn>:<Btn primary icon={Check} busy={busy} onClick={()=>void save()}>{move?t.confirmMove:t.confirm}</Btn>}</div>
 </Drawer>;
}
/** A clinic of the diary as a row of the shared resource list. */
const asRow=(c:Diary["clinics"][number])=>({id:c.id,status:"ACTIVE",version:1,created_at:"",resource_code:c.resource_code??undefined,name_en:c.name_en,name_fr:c.name_fr});
export default DoctorAppointments;

const DT={
 en:{patient:"Patient",choose:"Choose an appointment",date:"Date",time:"Time",purpose:"Purpose",action:"Action",keep:"Keep",move:"Move",cancel:"Cancel",
  reason:"Reason",save:"Save",kept:"Nothing changed: the appointment is kept.",moved:"The appointment was moved.",cancelled:"The appointment was cancelled.",needAppt:"Choose an appointment first.",
  needReason:"Choose why it is cancelled.",needWhen:"Give the new date and time.",noSlot:"No free time of this clinic at that date and time."},
 fr:{patient:"Patient",choose:"Choisir un rendez-vous",date:"Date",time:"Heure",purpose:"Motif",action:"Action",keep:"Garder",move:"Déplacer",cancel:"Annuler",
  reason:"Motif",save:"Enregistrer",kept:"Rien n’a changé : le rendez-vous est gardé.",moved:"Le rendez-vous a été déplacé.",cancelled:"Le rendez-vous a été annulé.",needAppt:"Choisissez d’abord un rendez-vous.",
  needReason:"Choisissez pourquoi il est annulé.",needWhen:"Donnez la nouvelle date et l’heure.",noSlot:"Aucun créneau libre de cette consultation à cette date et heure."},
} as const;
/** "Appointment detail", as drawn: Patient, Date, Time, Purpose, Action (Keep, Move, Cancel), Reason; Save. Move and Cancel are the scheduling
 *  service's own reschedule and cancel commands with the appointment's version; the cancel reason is the governed closure code. */
function AppointmentDetailDrawn({lang,zone,appts,who,onChanged}:{lang:Lang;zone:string|null;appts:DiaryItem[];who:ReturnType<typeof usePatientIdentities>;onChanged:()=>void}){
 const t=DT[lang];
 const [id,setId]=useState(""),[action,setAction]=useState<"keep"|"move"|"cancel">("keep"),[date,setDate]=useState(""),[time,setTime]=useState(""),[reason,setReason]=useState("");
 const [busy,setBusy]=useState(false),[msg,setMsg]=useState(""),[error,setError]=useState("");
 const x=appts.find(y=>y.id===id);
 const pick=(v:string)=>{setId(v);setMsg("");setError("");const y=appts.find(z=>z.id===v);setDate(y?facilityDay(y.startsAt,zone):"");setTime(y?facilityClockIn(y.startsAt,zone):"");};
 /** The chosen step of the appointment panel: keep, cancel with a reason, or move to a free time of the same doctor or room. A changed appointment is
  * refused by the service and read again. */
 const save=async()=>{
  setMsg("");setError("");
  if(!x){setError(t.needAppt);return;}
  if(action==="keep"){setMsg(t.kept);return;}
  if(action==="cancel"&&!reason){setError(t.needReason);return;}
  if(action==="move"&&(!date||!time)){setError(t.needWhen);return;}
  setBusy(true);
  try{
   if(action==="cancel"){const r=await api("POST","appointments/"+x.id+"/cancel",{body:{expectedVersion:x.version,reasonCode:reason}});
    if(!r.ok){setError(refusalWords(r.error,lang));if(r.status===409)onChanged();return;}setMsg(t.cancelled);onChanged();return;}
   if(!x.resourceId){setError(t.noSlot);return;}
   const base=Date.parse(date+"T00:00:00Z");
   const av=await api<{slots?:{slotId:string;startsAt:string}[]}>("GET","resources/"+x.resourceId+"/availability",{query:{from:new Date(base-86400000).toISOString(),to:new Date(base+2*86400000).toISOString(),limit:100}});
   if(!av.ok){setError(refusalWords(av.error,lang));return;}
   const slot=(av.data?.slots??[]).find(y=>facilityDay(y.startsAt,zone)===date&&facilityClockIn(y.startsAt,zone)===time)?.slotId;
   if(!slot){setError(t.noSlot);return;}
   const r=await api("POST","appointments/"+x.id+"/reschedule",{body:{expectedVersion:x.version,slotId:slot}});
   if(!r.ok){setError(refusalWords(r.error,lang));if(r.status===409)onChanged();return;}setMsg(t.moved);onChanged();
  }finally{setBusy(false);}
 };
 return <form className={cx.card} onSubmit={e=>{e.preventDefault();void save();}} data-drawn-form="appointment-detail">
  <div className={cx.formGrid}>
   <div><label htmlFor="ad-p">{t.patient}</label><select id="ad-p" className={cx.in} value={id} onChange={e=>pick(e.target.value)}><option value="">{t.choose}</option>
    {appts.map(y=><option key={y.id} value={y.id}>{showTime(y.startsAt)+" · "+(y.patientId?(who[y.patientId]?.name??"…"):"—")}</option>)}</select></div>
   <div><label htmlFor="ad-d">{t.date}</label><DateInput id="ad-d" type="date" className={cx.in} value={date} disabled={action!=="move"} onChange={e=>setDate(e.target.value)}/></div>
   <div><label htmlFor="ad-t">{t.time}</label><DateInput id="ad-t" type="time" className={cx.in} value={time} disabled={action!=="move"} onChange={e=>setTime(e.target.value)}/></div>
   <div><label htmlFor="ad-u">{t.purpose}</label><input id="ad-u" className={cx.in} value={x?visitWord(x.visitType,lang)+(x.reason?" · "+x.reason:""):""} readOnly/></div>
   <div><label htmlFor="ad-a">{t.action}</label><select id="ad-a" className={cx.in} value={action} onChange={e=>{setAction(e.target.value as "keep"|"move"|"cancel");setMsg("");setError("");}}>
    <option value="keep">{t.keep}</option><option value="move">{t.move}</option><option value="cancel">{t.cancel}</option></select></div>
   <div className={cx.full}><label htmlFor="ad-r">{t.reason}</label><select id="ad-r" className={cx.in} value={reason} disabled={action!=="cancel"} onChange={e=>setReason(e.target.value)}>
    <option value="">—</option>{CLOSURE_REASONS.filter(r=>r.code!=="PATIENT_DID_NOT_ATTEND"&&r.code!=="RESCHEDULED").map(r=><option key={r.code} value={r.code}>{reasonLabel(CLOSURE_REASONS,r.code,lang)}</option>)}</select></div>
  </div>
  <div className={cx.formActs}><Btn primary icon={Check} type="submit" busy={busy}>{t.save}</Btn></div>
  <p role="status" aria-live="polite">{msg}</p>{error&&<p role="alert">{error}</p>}
 </form>;
}
