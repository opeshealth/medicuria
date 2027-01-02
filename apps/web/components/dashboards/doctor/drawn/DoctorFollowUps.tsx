"use client";
/**
 * Follow-ups, exactly as drawn (2-doctor.html, menu "Follow-ups", last layer): Book follow-up, the four tiles (Due today, Coming up,
 * Missed — call them, Done), the tabs Today / Upcoming / Missed / Done, the "<tab> follow-ups" list (Patient, Why, Due, Where it stands,
 * Action: Start, Call, Details), the panel "Follow-up · name" (the call, the new date, Mark done), the head actions (Discharge
 * planning, Discharge authorisation) and "Where follow-ups stand".
 *
 * Read: the doctor's follow-ups (/api/scheduling/proxy/follow-ups, V100 and V569) and the scheduling waitlist (/api/scheduling/proxy/waitlist/page),
 * both to the end of the list. "Book follow-up" writes a waiting-list entry, which Reception answers with a time, and the follow-up with its reason
 * and phone; the follow-up names its entry, so the pair is one row. A follow-up asked at discharge has no entry and is a row of its own; so is an
 * entry Reception wrote without a follow-up. Where it stands (Asked, Booked, Came, Closed) comes from the linked appointment.
 */
import {DateInput} from "../../../ui/DateInput";
import {PhoneInput} from "../../../ui/PhoneInput";
import {useEffect,useMemo,useRef,useState} from "react";
import {CalendarCheck,CalendarClock,CalendarDays,CalendarPlus,Check,CircleCheck,Clock,DoorOpen,Eye,FolderOpen,LogOut,MessageSquare,MousePointerClick,Loader,Phone,Stethoscope,TriangleAlert,User,X} from "lucide-react";
import {GenericDrawn,type GenericScreen} from "./GenericDrawn";
import {DischargeAuthorisationDrawn,DischargePlanningDrawn} from "./DoctorAdtForms";
import {confirmAccessible} from "../../kit";
import {useAutoRefresh} from "../../../../lib/app-shell/auto-refresh";
import {steady,useJsonRead} from "../DrawnMore";
import {PatientTaskLink} from "../../../encounters/PatientTaskLink";
import {CONSULT_PRESS} from "../../../encounters/consult-press";
import {usePatientIdentities,patientLabel} from "../../../shared-pickers/pickers";
import {facilityDay} from "../../../../lib/facility-format";
import {takeActivePatient} from "../../../../lib/patient-context/active-patient";
import {useHomeRules} from "../../../../lib/consultation/home-rules";
import {facilityInstant,facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {Acts,Btn,Card,Chart,Charts,Detail,Drawer,Field,Head,Ic,ListBar,Page,Panel,PatientWho,Ring,Steps,Table,Tabs,Tiles,Unread,cx,dayWords,fill,matches,useLang,useToast,type Lang} from "./Kit";
import {PrintRowsButton,searchedFor} from "../../../drawn-support/PrintRowsButton";
import {api as schedulingApi,uuid as uuidRe} from "../../../../lib/scheduling/client";
import {CALL_OUTCOMES,addDays,callWord,dayBegins,parseDiary,refusalWords,todayDiaryUrl} from "../../../../lib/scheduling/diary";
import {useClinics,useWholeList} from "../../../../lib/scheduling/hooks";
import {ResourceSelect} from "../../../scheduling/pickers";
import {IdentityProofIssue} from "../../../registry/IdentityProofIssue";

export type Wait={id:string;patientId:string|null;status:string;from:string|null;until:string|null;createdAt:string|null;followUp?:FollowUp};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const str=(v:unknown)=>typeof v==="string"&&v?v:null;
export function parseWaitlist(body:unknown):Wait[]|null{
 const items=body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null;
 if(!items)return null;
 return (items.filter(x=>!!x&&typeof x==="object") as Record<string,unknown>[]).filter(x=>UUID.test(String(x.id))).map(x=>{const p=str(x.patient_ref)??str(x.patientRef);
  return {id:String(x.id).toLowerCase(),patientId:p&&UUID.test(p)?p.toLowerCase():null,status:String(x.status??"").toUpperCase(),from:str(x.preferred_from)??str(x.preferredFrom),until:str(x.preferred_until)??str(x.preferredUntil),createdAt:str(x.created_at)??str(x.createdAt)};});
}
export type FollowUp={followUpId:string;patientRef:string;dueOn:string;reason:string;contactPhone:string|null;status:string;stands:string;createdAt:string;version:number;
 appointmentId?:string|null;appointmentAt?:string|null;came?:boolean;originalDueOn?:string;waitlistId?:string|null;waitlistStatus?:string|null;lastCallOutcome?:string|null;lastCallAt?:string|null;viewerMayClose?:boolean;viewerMayCall?:boolean};
/** GET /api/scheduling/proxy/follow-ups (scheduling-core V100, V569). */
export function parseFollowUps(body:unknown):FollowUp[]|null{
 if(!Array.isArray(body))return null;
 return body.filter((x):x is FollowUp=>!!x&&typeof x==="object"&&typeof (x as FollowUp).followUpId==="string"&&typeof (x as FollowUp).reason==="string")
  .map(x=>({...x,patientRef:String(x.patientRef).toLowerCase(),waitlistId:x.waitlistId?String(x.waitlistId).toLowerCase():null}));
}
/** The next page of each list; stable functions, as useWholeList asks. The follow-ups come by due date, so the next page starts at the last date read. */
const WAITLIST="/api/scheduling/proxy/waitlist/page?limit=100",FOLLOW_UPS="/api/scheduling/proxy/follow-ups?limit=100&from=";
const nextWaits=(body:unknown)=>{const c=str((body as {nextCursor?:unknown}|null)?.nextCursor);return c?WAITLIST+"&after="+encodeURIComponent(c):null;};
const nextFollowUps=(_:unknown,rows:FollowUp[])=>rows.length>=100?FOLLOW_UPS+rows[rows.length-1].dueOn:null;
const waitKey=(w:Wait)=>w.id,followUpKey=(f:FollowUp)=>f.followUpId;

type Tab="today"|"upcoming"|"missed"|"done";
const TEXT={
 en:{title:"Follow-ups",line:"Patients you asked to see again, and what happens to each.",book:"Book follow-up",tiles:"Follow-ups",dueToday:"Due today",comingUp:"Coming up",missedCall:"Missed — call them",
  done:"Done",tabs:"Follow-up lists",today:"Today",upcoming:"Upcoming",missed:"Missed",listToday:"Today follow-ups",listUpcoming:"Upcoming follow-ups",listMissed:"Missed follow-ups",listDone:"Done follow-ups",
  patient:"Patient",why:"Why",due:"Due",stands:"Where it stands",action:"Action",planning:"Discharge planning",authorisation:"Discharge authorisation",
  chart:"Where follow-ups stand",word:"follow-ups",date:"Date",reason:"Reason",bookBtn:"Book",asked:"Asked",booked:"Booked",came:"Came",closed:"Closed",notCome:"Did not come",offered:"Time offered",expired:"Offer expired",
  start:"Start",startLong:"Start consultation",details:"Details",call:"Call",phone:"Phone to call if missed",needWhy:"Write why the patient should come back.",needDate:"Choose the date.",needNewDate:"Choose the new date.",
  fuFailed:"The patient is on the waiting list, but the reason was not saved. Press Book again. ",what:"the follow-up list",waitWhat:"the waiting list",asked2:"Asked on",state:"State",title2:"Follow-up · {n}",
  problem:"Problem on record",onRecord:"On the patient record",lastCall:"Last call",callQ:"If you call the patient, what happened?",notCalled:"Not called",saveCall:"Save the call",newDate:"New date, to move it",
  move:"Move to new date",markDone:"Mark done",record:"Open record",callSaid:"Call recorded",moveSaid:"Follow-up moved",moveBook:"Follow-up moved. It is not on Reception’s waiting list: book the time on Appointments.",doneSaid:"Follow-up closed",bookSaid:"Follow-up booked",
  doneAsk:"Close the follow-up of {n}? It cannot be opened again.",noOwner:"Only the doctor who asked for this follow-up, or Reception, can change it.",noCall:"Your account may not record this call.",
  noFollow:"This patient is on Reception’s waiting list, without a doctor’s follow-up. Reception gives the time.",pickCall:"Choose what happened first.",
  since:"Follow-ups due since {d}.",tooMany:"The list is longer than this page can read. Not every follow-up is shown.",
  more:"More details",clinic:"Clinic",priority:"Priority (1–9)",fromT:"Not before (time)",untilW:"Until (last day)",needPatient:"Check the patient's identity first.",needClinic:"Choose the clinic first.",badWindow:"The last day must not be before the date."},
 fr:{title:"Suivis",line:"Patients à revoir, et ce qu’il advient de chacun.",book:"Prévoir un suivi",tiles:"Suivis",dueToday:"Prévus aujourd’hui",comingUp:"À venir",missedCall:"Manqués — à appeler",
  done:"Faits",tabs:"Listes de suivis",today:"Aujourd’hui",upcoming:"À venir",missed:"Manqués",listToday:"Suivis du jour",listUpcoming:"Suivis à venir",listMissed:"Suivis manqués",listDone:"Suivis faits",
  patient:"Patient",why:"Motif",due:"Prévu",stands:"Où en est-on",action:"Action",planning:"Planification de sortie",authorisation:"Autorisation de sortie",
  chart:"Où en sont les suivis",word:"suivis",date:"Date",reason:"Motif",bookBtn:"Réserver",asked:"Demandé",booked:"Réservé",came:"Venu",closed:"Clôturé",notCome:"N’est pas venu",offered:"Créneau proposé",expired:"Proposition expirée",
  start:"Commencer",startLong:"Commencer la consultation",details:"Détails",call:"Appeler",phone:"Téléphone à appeler en cas d’absence",needWhy:"Indiquez pourquoi le patient doit revenir.",needDate:"Choisissez la date.",needNewDate:"Choisissez la nouvelle date.",
  fuFailed:"Le patient est sur la liste d’attente, mais le motif n’a pas été enregistré. Appuyez de nouveau sur Réserver. ",what:"la liste des suivis",waitWhat:"la liste d’attente",asked2:"Demandé le",state:"État",title2:"Suivi · {n}",
  problem:"Problème au dossier",onRecord:"Dans le dossier du patient",lastCall:"Dernier appel",callQ:"Si vous appelez le patient, que s’est-il passé ?",notCalled:"Pas appelé",saveCall:"Enregistrer l’appel",newDate:"Nouvelle date, pour le déplacer",
  move:"Déplacer à la nouvelle date",markDone:"Marquer comme fait",record:"Ouvrir le dossier",callSaid:"Appel enregistré",moveSaid:"Suivi déplacé",moveBook:"Suivi déplacé. Il n’est pas sur la liste d’attente de l’accueil : réservez l’heure dans Rendez-vous.",doneSaid:"Suivi clôturé",bookSaid:"Suivi prévu",
  doneAsk:"Clôturer le suivi de {n} ? Il ne pourra pas être rouvert.",noOwner:"Seuls le médecin qui a demandé ce suivi et l’accueil peuvent le modifier.",noCall:"Votre compte ne permet pas d’enregistrer cet appel.",
  noFollow:"Ce patient est sur la liste d’attente de l’accueil, sans suivi demandé par un médecin. L’accueil donne l’heure.",pickCall:"Choisissez d’abord ce qui s’est passé.",
  since:"Suivis prévus depuis le {d}.",tooMany:"La liste est plus longue que ce que cette page peut lire. Tous les suivis ne sont pas affichés.",
  more:"Plus de détails",clinic:"Consultation",priority:"Priorité (1–9)",fromT:"Pas avant (heure)",untilW:"Jusqu’au (dernier jour)",needPatient:"Contrôlez d’abord l’identité du patient.",needClinic:"Choisissez d’abord la consultation.",badWindow:"Le dernier jour ne peut pas précéder la date."},
} as const;
type Words=(typeof TEXT)[Lang];

/** The drawing's Follow-ups screens (G["Follow-ups"]): the list, Discharge planning, Discharge authorisation. */
export const FOLLOW_UP_SCREENS:readonly GenericScreen[]=[
 {en:"Follow-ups today",fr:"Suivis du jour",lineEn:"Patients you asked to see again",lineFr:"Les patients que vous avez demandé à revoir",icon:CalendarDays},
 {en:"Discharge planning",fr:"Planification de sortie",lineEn:"Plan the way home",lineFr:"Préparer le retour à la maison",icon:LogOut},
 {en:"Discharge authorisation",fr:"Autorisation de sortie",lineEn:"Sign the discharge",lineFr:"Signer la sortie",icon:LogOut},
];
/** The four drawn steps: Asked, Booked, Came, Closed. */
const steps=(t:Words)=>[{icon:CalendarPlus,label:t.asked},{icon:CalendarCheck,label:t.booked},{icon:DoorOpen,label:t.came},{icon:CircleCheck,label:t.closed}];
/** Booked through the waiting list before the follow-up kept its entry (V569): the appointment itself is not known here. */
const bookedOnly=(w:Wait)=>w.status==="BOOKED"&&!w.followUp?.appointmentId;
const stepAt=(w:Wait):number=>w.followUp?.status==="DONE"?3:w.followUp?.came||w.followUp?.stands==="DONE"?2:w.followUp?.stands==="BOOKED"||bookedOnly(w)?1:0;
const missedRow=(w:Wait,now:number)=>stepAt(w)===0&&(w.followUp?w.followUp.stands==="MISSED":w.status==="EXPIRED"||(w.status==="WAITING"&&!!w.until&&Date.parse(w.until)<now));
const wordOf=(w:Wait,t:Words,now:number):string=>{const at=stepAt(w);
 return at>0?steps(t)[at].label:w.status==="OFFERED"?t.offered:missedRow(w,now)?(w.followUp?t.notCome:w.status==="EXPIRED"?t.expired:t.notCome):t.asked;};

export function DoctorFollowUps({lang:asked,initialSub=0}:{lang?:Lang;initialSub?:number}){
 const lang=useLang(asked),t=TEXT[lang];
 const [sub,setSub]=useState(initialSub);
 const [tab,setTab]=useState<Tab>("today"),[q,setQ]=useState(""),[booking,setBooking]=useState(false),[bookFor,setBookFor]=useState("");
 // Opened from a line of the home: that patient's follow-up opens once the lists are read. "Follow-up" pressed on a result: the booking form opens for that patient.
 // The press travels in the address (view=due, view=book), never who. A patient another screen left behind is read away here and opens nothing.
 const [dueFor,setDueFor]=useState("");
 useEffect(()=>{
  const handed=initialSub===0?takeActivePatient():null,url=new URL(window.location.href),view=url.searchParams.get("view"),due=view==="due",book=view==="book";
  if(due||book){url.searchParams.delete("view");window.history.replaceState(window.history.state,"",url.pathname+url.search+url.hash);}
  if(handed&&due)setDueFor(handed.patient);
  else if(handed&&book){setBookFor(handed.patient);setBooking(true);}
 },[initialSub]);
 const hospital=useFacilityProfile();
 const zone=hospital.timeZone??null,today=facilityToday();
 const [tick,setTick]=useState(0),[toast,say]=useToast();
 const read=steady(useWholeList<Wait>(WAITLIST,parseWaitlist,nextWaits,waitKey,tick));
 // The follow-ups of the last days the hospital chose (a year by default) and every later one; the Missed and Done lists say from which day.
 const {followUpLookbackDays}=useHomeRules(),[openedOn]=useState(()=>facilityToday()),since=addDays(openedOn,-followUpLookbackDays);
 const fus=steady(useWholeList<FollowUp>(FOLLOW_UPS+since,parseFollowUps,nextFollowUps,followUpKey,tick));
 // One row per follow-up. An entry of the waiting list joins the follow-up that names it; an older pair, written before V569, is known by its
 // patient and the day first asked for. An entry that was taken off the list leaves the follow-up as a row of its own.
 const all=useMemo(()=>{
  const open=(fus.data??[]).filter(f=>f.status!=="CANCELLED"),named=new Map(open.filter(f=>f.waitlistId).map(f=>[f.waitlistId as string,f])),taken=new Set<string>();
  const waits=(read.data??[]).filter(w=>w.status!=="CANCELLED").map((w):Wait=>{
   const at=w.from??w.createdAt,day=at?facilityDay(at,zone):"";
   const f=named.get(w.id)??open.find(x=>!x.waitlistId&&!taken.has(x.followUpId)&&x.patientRef===w.patientId&&(x.originalDueOn??x.dueOn)===day);
   if(f)taken.add(f.followUpId);
   return f?{...w,followUp:f}:w;});
  const own=open.filter(f=>!taken.has(f.followUpId)).map((f):Wait=>({id:f.followUpId,patientId:UUID.test(f.patientRef)?f.patientRef:null,status:"FOLLOW_UP",from:null,until:null,createdAt:f.createdAt,followUp:f}));
  return [...waits,...own];
 },[read.data,fus.data,zone]);
 const who=usePatientIdentities(all.map(w=>w.patientId).filter((x):x is string=>!!x));
 const [now]=useState(()=>Date.now());
 const [openId,setOpenId]=useState<string|null>(null);
 useAutoRefresh(()=>setTick(n=>n+1),!booking&&!openId&&sub===0);
 /** The day a row is due: its appointment's day once booked, else the follow-up's date, else the first day of the wished window. */
 const due=(w:Wait)=>stepAt(w)>0&&w.followUp?.appointmentAt?facilityDay(w.followUp.appointmentAt,zone):w.followUp?.dueOn??(w.from?facilityDay(w.from,zone):null);
 const tabOf=(w:Wait):Tab=>{const at=stepAt(w),d=due(w);
  if(at>=2||(at===1&&bookedOnly(w)&&!!d&&d<today))return "done";
  if(missedRow(w,now))return "missed";
  return d!==null&&d<=today?"today":"upcoming";};
 const groups:Record<Tab,Wait[]>={today:[],upcoming:[],missed:[],done:[]};
 for(const w of all)groups[tabOf(w)].push(w);
 for(const k of Object.keys(groups) as Tab[])groups[k].sort((x,y)=>(k==="done"?-1:1)*(due(x)??"9999").localeCompare(due(y)??"9999"));
 const ready=read.phase==="ready"&&fus.phase==="ready";
 const dueRow=dueFor&&ready?(["today","missed","upcoming"] as const).flatMap(k=>groups[k].filter(w=>w.patientId===dueFor).map(w=>({k,id:w.id})))[0]??null:null;
 useEffect(()=>{if(!dueFor||!ready)return;if(dueRow){setTab(dueRow.k);setOpenId(dueRow.id);}setDueFor("");
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[dueFor,ready]);
 if(sub>0)return <Page data-drawn-doctor="follow-ups-other"><GenericDrawn item={{en:"Follow-ups",fr:"Suivis"}} icon={CalendarDays} screens={FOLLOW_UP_SCREENS} sub={sub} onSub={setSub} lang={lang}>{sub===1?<DischargePlanningDrawn lang={lang}/>:<DischargeAuthorisationDrawn lang={lang}/>}</GenericDrawn><div className={cx.end}/></Page>;
 const titles:Record<Tab,string>={today:t.listToday,upcoming:t.listUpcoming,missed:t.listMissed,done:t.listDone};
 const list=groups[tab].filter(w=>matches(q,w.patientId?who[w.patientId]?.name:null,w.followUp?.reason));
 const name=(w:Wait)=>patientLabel(w.patientId&&who[w.patientId]?{...who[w.patientId],age:null}:undefined,lang);
 const dueWords=(w:Wait)=>{const at=stepAt(w)>0?w.followUp?.appointmentAt:null,d=due(w);return at?showTime(at):d?dayWords(d,lang):"—";};
 const chosen=all.find(w=>w.id===openId)??null;
 return <Page data-drawn-doctor="follow-ups">
  <Head icon={CalendarDays} title={t.title} line={t.line} id="fu-title" actions={<><PrintRowsButton lang={lang} className={cx.sm} disabled={!ready||!list.length} make={()=>({title:titles[tab],filters:[searchedFor(q,lang)],warnings:[(read.more||fus.more)&&t.tooMany],
    cols:[t.patient,t.why,t.due,t.stands],rows:list.map(w=>[{text:name(w),strong:true},w.followUp?.reason??null,dueWords(w),wordOf(w,t,now)])})}/>
   <Btn icon={LogOut} onClick={()=>setSub(1)}>{t.planning}</Btn><Btn icon={LogOut} onClick={()=>setSub(2)}>{t.authorisation}</Btn>
   <Btn primary icon={CalendarPlus} onClick={()=>setBooking(true)}>{t.book}</Btn></>}/>
  {toast}
  <Tiles label={t.tiles} items={[
   {key:"today",icon:CalendarDays,label:t.dueToday,value:ready?groups.today.length:null,why:t.what},{key:"up",icon:CalendarClock,label:t.comingUp,value:ready?groups.upcoming.length:null,why:t.what},
   {key:"missed",icon:TriangleAlert,label:t.missedCall,value:ready?groups.missed.length:null,why:t.what},{key:"done",icon:CircleCheck,label:t.done,value:ready?groups.done.length:null,why:t.what}]}/>
  <Tabs idPrefix="fu" label={t.tabs} active={tab} onChange={setTab} tabs={[
   {key:"today",label:t.today,icon:CalendarDays,count:ready?groups.today.length:null},{key:"upcoming",label:t.upcoming,icon:CalendarDays,count:ready?groups.upcoming.length:null},
   {key:"missed",label:t.missed,icon:CalendarDays,/* amber only when somebody was missed: an empty list is not a warning */tone:ready&&groups.missed.length>0?"amber":undefined,count:ready?groups.missed.length:null},{key:"done",label:t.done,icon:CalendarDays,count:ready?groups.done.length:null}]}/>
  <Panel idPrefix="fu" active={tab}>
   <Card icon={CalendarDays} title={titles[tab]} id="fu-list-h">
    <ListBar q={q} onQ={setQ} shown={list.length} total={groups[tab].length} lang={lang}/>
    <Unread phase={fus.phase} lang={lang} what={t.what}/>
    {read.phase!==fus.phase&&<Unread phase={read.phase} lang={lang} what={t.waitWhat}/>}
    {ready&&(read.more||fus.more)&&<p role="status" className={cx.note}>{t.tooMany}</p>}
    {ready&&<Table lang={lang} caption={titles[tab]} empty={list.length===0} cols={[{icon:User,label:t.patient},{icon:MessageSquare,label:t.why},{icon:Clock,label:t.due},{icon:Loader,label:t.stands},{icon:MousePointerClick,label:t.action}]}>
     {list.map(w=><tr key={w.id}><td>{w.patientId?<PatientWho who={who[w.patientId]} lang={lang}/>:"—"}</td>
      <td>{w.followUp?.reason??"—"}</td><td>{dueWords(w)}</td>
      <td><Steps steps={steps(t)} reached={stepAt(w)} word={wordOf(w,t,now)}/></td>
      <td><span data-row-actions="">{tab!=="done"&&<>
       {w.patientId&&<PatientTaskLink query={CONSULT_PRESS} screen="M05-S01" patient={w.patientId} className={cx.sm+" "+cx.consult} aria-label={t.start+": "+name(w)}><Ic icon={Stethoscope}/>{t.start}</PatientTaskLink>}
       {w.followUp?.contactPhone&&<Btn icon={Phone} href={tel(w.followUp.contactPhone)} label={t.call+": "+name(w)}>{t.call}</Btn>}</>}
       <Btn icon={Eye} onClick={()=>setOpenId(w.id)}>{t.details}</Btn></span></td></tr>)}
    </Table>}
    {ready&&(tab==="missed"||tab==="done")&&<p className={cx.note}>{fill(t.since,{d:dayWords(since,lang)})}</p>}
   </Card>
  </Panel>
  <Charts label={t.chart}><Chart icon={Loader} title={t.chart}>{ready?<Ring word={t.word} label={t.chart} rows={[
   {key:"today",label:t.today,value:groups.today.length,tone:"navy"},{key:"up",label:t.upcoming,value:groups.upcoming.length,tone:"blue"},
   {key:"missed",label:t.missed,value:groups.missed.length,tone:"green"},{key:"done",label:t.done,value:groups.done.length,tone:"amber"}]}/>:<Unread phase={fus.phase==="ready"?read.phase:fus.phase} lang={lang} what={t.what}/>}</Chart></Charts>
  <div className={cx.end}/>
  {booking&&<BookFollowUp lang={lang} zone={zone} patient={bookFor} onClose={()=>{setBooking(false);setBookFor("");}} onListed={()=>setTick(n=>n+1)} onDone={()=>{setBooking(false);setBookFor("");setTab("upcoming");say(t.bookSaid);setTick(n=>n+1);}}/>}
  {chosen&&<FollowUpPanel key={chosen.id} w={chosen} t={t} lang={lang} name={name(chosen)} due={dueWords(chosen)} word={wordOf(chosen,t,now)} today={today} done={tabOf(chosen)==="done"} who={who}
   onClose={()=>setOpenId(null)} onDone={m=>{setOpenId(null);say(m);setTick(n=>n+1);}} onStale={()=>setTick(n=>n+1)}/>}
 </Page>;
}
/** The dialling address of a phone as it was typed. */
const tel=(phone:string)=>"tel:"+phone.replace(/[^+0-9]/g,"");

/**
 * side("Follow-up · name"): the facts, what happened on the call, the new date and the drawn buttons. A call result chosen before Move or Mark done
 * is recorded with it; "Save the call" records it alone, because a call often changes nothing else. Every button is the service's own command.
 */
function FollowUpPanel({w,t,lang,name,due,word,today,done,who,onClose,onDone,onStale}:{w:Wait;t:Words;lang:Lang;name:string;due:string;word:string;today:string;done:boolean;who:ReturnType<typeof usePatientIdentities>;
 onClose:()=>void;onDone:(m:string)=>void;onStale:()=>void}){
 const f=w.followUp;
 const [outcome,setOutcome]=useState(""),[date,setDate]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 /** Records a call, a new date or "done" for the open follow-up. A chosen call result is saved first and gives the next version, so a call already
  * recorded is not repeated when only the second step failed. */
 const run=async(action:"CALL"|"MOVE"|"DONE")=>{
  if(!f||busy)return;
  setError("");
  if(action==="CALL"&&!outcome){setError(t.pickCall);return;}
  if(action==="MOVE"&&!date){setError(t.needNewDate);return;}
  if(action==="DONE"&&!(await confirmAccessible(fill(t.doneAsk,{n:name}),lang,{title:t.markDone,confirmLabel:t.markDone})))return;
  setBusy(true);
  let version=f.version;
  const send=(body:object)=>schedulingApi<FollowUp>("POST","follow-ups/"+f.followUpId+"/actions",{body:{...body,expectedVersion:version}});
  let r=outcome?await send({action:"CALL",outcome}):null;
  if(r?.ok){version=r.data.version;if(action!=="CALL")setOutcome("");}
  if(action!=="CALL"&&(!r||r.ok))r=await send(action==="MOVE"?{action,dueOn:date}:{action});
  setBusy(false);
  if(r?.ok){onDone(action==="CALL"?t.callSaid:action==="DONE"?t.doneSaid:r.data.waitlistStatus==="WAITING"?t.moveSaid:t.moveBook);return;}
  setError(refusalWords(r&&!r.ok?r.error:"request_failed",lang));
  // Read again: someone else changed it, or the call was recorded and only the second command was refused.
  if((r&&!r.ok&&r.status===409)||version!==f.version)onStale();
 };
 const mayClose=f?.viewerMayClose===true,mayCall=f?.viewerMayCall===true;
 return <Drawer title={fill(t.title2,{n:name})} onClose={onClose} lang={lang}>
  {w.patientId&&<PatientWho who={who[w.patientId]} lang={lang}/>}<div className={cx.gap10}/>
  <Detail lang={lang} rows={[[t.reason,f?.reason??"—"],[t.due,due],[t.problem,t.onRecord],[t.state,word],[t.asked2,w.createdAt?showTime(w.createdAt):"—"],[t.phone,f?.contactPhone??"—"],
   ...(f?.lastCallAt?[[t.lastCall,callWord(f.lastCallOutcome,lang)+" · "+showTime(f.lastCallAt)] as const]:[])]}/>
  <div className={cx.gap10}/>
  <Steps steps={steps(t)} reached={stepAt(w)} word={word}/>
  <div className={cx.gap10}/>
  {!done&&f&&<>
   <Field id="fu-call" label={t.callQ}><select id="fu-call" className={cx.in} value={outcome} disabled={!mayCall} onChange={e=>setOutcome(e.target.value)}><option value="">{t.notCalled}</option>
    {CALL_OUTCOMES.map(c=><option key={c.code} value={c.code}>{c[lang]}</option>)}</select></Field>
   <Field id="fu-new" label={t.newDate}><DateInput id="fu-new" type="date" className={cx.in} min={today} value={date} disabled={!mayClose} onChange={e=>setDate(e.target.value)}/></Field>
   {!mayClose&&<p className={cx.note}>{t.noOwner}</p>}</>}
  {!done&&!f&&<p className={cx.note}>{t.noFollow}</p>}
  {error&&<p role="alert">{error}</p>}
  <Acts>
   {!done&&w.patientId&&<PatientTaskLink query={CONSULT_PRESS} screen="M05-S01" patient={w.patientId} className={cx.sm+" "+cx.p}><Ic icon={Stethoscope}/>{t.startLong}</PatientTaskLink>}
   {!done&&f&&<>
    <Btn icon={CalendarDays} busy={busy} why={mayClose?null:t.noOwner} onClick={()=>void run("MOVE")}>{t.move}</Btn>
    <Btn icon={Check} busy={busy} why={mayClose?null:t.noOwner} onClick={()=>void run("DONE")}>{t.markDone}</Btn>
    <Btn icon={Phone} busy={busy} why={mayCall?null:t.noCall} onClick={()=>void run("CALL")}>{t.saveCall}</Btn></>}
   {w.patientId&&<PatientTaskLink screen="M01-S03" patient={w.patientId} className={cx.sm}><Ic icon={FolderOpen}/>{t.record}</PatientTaskLink>}
  </Acts>
 </Drawer>;
}

/**
 * "Book follow-up", as drawn: Patient (with the proof of identity inside it, because the waiting list takes nobody without one), Date and
 * Reason. The rest is under More details with its default: the doctor's own clinic, priority 5, the whole chosen day. A doctor linked to no
 * clinic is asked for it. First the waiting-list entry, then the follow-up that names it; when only the second fails, Book sends that one alone.
 */
function BookFollowUp({lang,zone,patient,onClose,onListed,onDone}:{lang:Lang;zone:string|null;/** Handed over by another page, or "". */patient:string;onClose:()=>void;onListed:()=>void;onDone:()=>void}){
 const t=TEXT[lang],today=facilityToday();
 const [patientRef,setPatientRef]=useState(""),[proofId,setProofId]=useState(""),[date,setDate]=useState(""),[reason,setReason]=useState("");
 const [clinic,setClinic]=useState(""),[priority,setPriority]=useState("5"),[fromTime,setFromTime]=useState(""),[until,setUntil]=useState(""),[phone,setPhone]=useState("");
 const [busy,setBusy]=useState(false),[error,setError]=useState("");
 const [diaryAt]=useState(todayDiaryUrl);
 const diary=useJsonRead(diaryAt,parseDiary),clinics=useClinics();
 const mine=diary.data?.scope==="OWN"?diary.data.clinics[0]?.id??"":"",resourceId=clinic||mine;
 /** The waiting-list entry already written for exactly these answers. */
 const listed=useRef<{what:string;id:string}|null>(null);
 const book=async()=>{
  const pri=Number(priority),why=reason.trim(),last=until||date;
  if(!proofId||!uuidRe.test(patientRef)){setError(t.needPatient);return;}
  if(!date){setError(t.needDate);return;}
  if(why.length<2){setError(t.needWhy);return;}
  if(!uuidRe.test(resourceId)){setError(t.needClinic);return;}
  if(last<date){setError(t.badWindow);return;}
  const begins=fromTime?facilityInstant(date,fromTime)??new Date(date+"T"+fromTime+":00").toISOString():dayBegins(date);
  const entry={patientRef,proofId,resourceId,priority:pri,preferredFrom:begins,preferredUntil:dayBegins(addDays(last,1))},what=JSON.stringify(entry);
  setBusy(true);setError("");
  if(listed.current?.what!==what){
   const r=await schedulingApi<{id:string}>("POST","waitlist",{body:entry});
   if(!r.ok){setBusy(false);setError(refusalWords(r.error,lang));return;}
   listed.current={what,id:r.data.id};
  }
  const f=await schedulingApi("POST","follow-ups",{body:{patientRef,dueOn:date,reason:why,contactPhone:phone.trim()||null,waitlistId:listed.current?.id??null}});
  setBusy(false);
  if(!f.ok){onListed();setError(t.fuFailed+refusalWords(f.error,lang));return;}
  onDone();
 };
 const clinicField=<ResourceSelect label={t.clinic} lang={lang} list={clinics} value={resourceId} required onChange={setClinic}/>;
 const askClinic=diary.phase!=="reading"&&!mine;
 return <Drawer title={t.book} onClose={onClose} lang={lang}>
  <IdentityProofIssue id="bf-proof" lang={lang} purpose="WAITLIST" initialPatient={patient||undefined} onProof={(pid,pref)=>{setProofId(pid);setPatientRef(pref);}}/>
  <Field id="bf-date" label={t.date}><DateInput id="bf-date" type="date" className={cx.in} min={today} value={date} onChange={e=>setDate(e.target.value)}/></Field>
  <Field id="bf-r" label={t.reason}><input id="bf-r" className={cx.in} maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></Field>
  {askClinic&&clinicField}
  <details><summary>{t.more}</summary><div className={cx.gap10}/>
   {!askClinic&&clinicField}
   <Field id="bf-pri" label={t.priority}><select id="bf-pri" className={cx.in} value={priority} onChange={e=>setPriority(e.target.value)}>
    {[1,2,3,4,5,6,7,8,9].map(n=><option key={n} value={n}>{n}</option>)}</select></Field>
   <Field id="bf-from" label={t.fromT}><DateInput id="bf-from" type="time" className={cx.in} value={fromTime} onChange={e=>setFromTime(e.target.value)}/></Field>
   <Field id="bf-until" label={t.untilW}><DateInput id="bf-until" type="date" className={cx.in} min={date||today} value={until} onChange={e=>setUntil(e.target.value)}/></Field>
   <Field id="bf-ph" label={t.phone}><PhoneInput id="bf-ph" className={cx.in} maxLength={32} value={phone} onValueChange={setPhone}/></Field>
  </details>
  {error&&<p role="alert">{error}</p>}
  <Acts><Btn icon={X} onClick={onClose}>{lang==="fr"?"Fermer":"Close"}</Btn><Btn primary icon={Check} busy={busy} onClick={()=>void book()}>{t.bookBtn}</Btn></Acts>
 </Drawer>;
}
export default DoctorFollowUps;
