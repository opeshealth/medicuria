"use client";
/**
 * The doctor profile's Staff ID card, Schedule, Leave, My pay and Licence & qualifications tabs, in the drawing's markup and CSS
 * (2-doctor.html doctorPage(): face() front and back, timetable(), the Leave record sec, payTab(), the Licence sec), styled by
 * profile.module.css only. The reads and commands are the ones the profile already used, unchanged:
 *  - card: the staff record (me/profile) and the hospital profile (name, seal, address); the QR holds the staff ID only;
 *  - schedule: GET me/workday per day of the week (published shifts, attendance);
 *  - leave: GET me/leave, POST me/leave-requests with one idempotency key per request (a second person decides; nobody decides their own leave);
 *  - pay: the contract and masked pay account sent with me/profile, hidden until shown;
 *  - licence: the credentials sent with me/profile, POST me/credentials (pending until a second person verifies), POST me/credentials/{id}/withdraw.
 * What no service sends (blood group, card validity, duty names and places, payslips) is "—" with the reason; nothing is invented.
 */
import {DateInput} from "../../../ui/DateInput";
import {leaveFigure} from "../../../../lib/hr/hire-date";
import {leaveWords} from "../../../../lib/hr/leave-words";
import {leaveNotice} from "../../../../lib/hr/leave-notice";
import {screenPath} from "../../../../lib/app-shell/workforce-routes.mjs";
import {useCallback,useEffect,useRef,useState,type ReactNode} from "react";
import {BadgeCheck,CalendarClock,CalendarDays,ChevronLeft,ChevronRight,Clock,Eye,EyeOff,FileText,Lock,MapPin,Plus,Printer,Send,Trash2,User,Wallet} from "lucide-react";
import {call,HIDDEN_AMOUNT,newKey,shiftHours,shownAmount,uniqueShifts,weekDates,type Failure,type Result} from "../../../../lib/hr/client";
import {enumLabel} from "../../../../lib/hr/i18n";
import {facilityDayOf,facilityToday,showTime,useFacilityProfile} from "../../../../lib/facility-profile";
import {day,errorText,expired,KIND_LABEL,label,noOriginal,type Contacts,type Credential,type Employment} from "../../../profile/profile-ui";
import type {Pay} from "../../../profile/MyPay";
import {useSubmit} from "../../../profile/use-submit";
import {Acts,Btn,Drawer,Field,Ic,Pill,Table,cx,type Lang,type Tone} from "./Kit";
import p from "./profile.module.css";
import type {MyPayslip,MyPayslips} from "../../../../lib/hr/my-payslips";
import {StaffIdCardFaces,printStaffCard} from "../../../profile/StaffIdCard";
import {StaffPhotoEditor} from "../../../profile/StaffPhoto";
import {printDocument} from "../../../print/PrintPreview";
import {confirmEnding} from "../../../ui/confirm-ending";

const T={
 en:{cardTitle:"Staff identity card — front and back",print:"Print card",card:"Staff identity card",staffId:"Staff ID",blood:"Blood",validTo:"Valid to",
  verify:"Scan to verify",qrOnly:"The code holds the staff ID only; checking a card is still active is not available yet.",council:"Medical council",department:"Department",
  issued:"Date issued",emergency:"Emergency contact",onFile:"On file",notRecorded:"Not recorded",holder:"Holder's signature",director:"Hospital Director",
  belongs:"This card belongs to {h}. Wear it visibly on duty. If found, please return it to the hospital.",theHospital:"the hospital",noHospital:"Hospital name not set in hospital settings",
  photo:"No staff photo is stored yet",qr:"QR code with the staff ID",notSent:"Not sent by the staff record service.",
  prevWeek:"Previous week",thisWeek:"This week",nextWeek:"Next week",printBtn:"Print",hours:"Hours this week",shiftsN:"Shifts",attendanceN:"Attendance entries",nextDuty:"Next duty",
  noShift:"No published shift",clockOut:"Clock-out pending",onSite:"Entry recorded",readingWeek:"Reading your week…",weekWhat:"your schedule",
  scheduleWhy:"Places and duty names are not sent with published shifts.",swap:"Swap a duty",swapWhy:"Not available yet: duty swaps have no service for the doctor.",
  leaveTitle:"Leave record",requestLeave:"Request leave",type:"Type",from:"From",to:"To",days:"Working days",state:"State",note:"Reviewer note",daysLeft:"{t} days remaining: {n}",
  unpaid:"unpaid",leaveWhat:"your leave",unlinked:"Your account is not linked to a staff record yet.",leaveNote:"A second authorised person decides; nobody decides their own leave.",
  leaveType:"Leave type",firstDay:"First day",lastDay:"Last day",send:"Send request",needs:"Choose a leave type and both dates.",sent:"Leave request sent for approval.",
  payTitle:"My pay",hidden:"Only you can see your pay. Amounts are hidden.",shown:"Amounts are showing. Hide them before you leave the screen.",show:"Show amounts",hide:"Hide amounts",
  base:"Base amount",basis:"Pay basis",paidTo:"Paid to",employer:"Employer",effective:"Effective from",until:"Effective to",noContract:"No active contract is recorded.",noAccount:"No approved pay account.",
  payslips:"Payslips",period:"Period",gross:"Gross",deductions:"Deductions",net:"Net pay",reading:"Reading…",slipsFailed:"Your payslips could not be read. Try again later.",
  licTitle:"Licence and qualifications",add:"Add an entry",kind:"Type",title:"Title",number:"Number",issuer:"Issued by",issuedOn:"Issue date",expiresOn:"Expiry date",docRef:"Where the original is filed",
  withdraw:"Withdraw",expiredW:"Expired",noCreds:"No entry recorded yet.",credNote:"A new entry stays pending until a second authorised person verifies it. It never grants a clinical privilege by itself.",
  required:"Required",added:"Entry added. It is pending verification.",training:"Training and experience",trainingWhy:"Not available yet: the training and posts history has no read.",
  pqTitle:"Ask HR about my pay",pqReason:"What is the question? *",pqPeriod:"Pay month (if it is about one month)",pqSend:"Send to HR",pqSent:"Your pay question was sent to HR. Payroll answers it.",pqNeed:"Write the question in at least 3 characters.",
  trReading:"Reading your training history…",trFailed:"Your training history could not be read.",trNone:"No training is recorded for you yet.",
  addTitle:"Add a licence or qualification",cancel:"Cancel",save:"Add",askHr:"Ask HR about my pay",viewPayslip:"View payslip",askHrWhy:"Not available: there is no pay-query service for staff yet. Ask human resources in person.",trainingPost:"Training or post",where:"Where",when:"When",
  docs:"Documents",docsReading:"Reading your documents…",docsFailed:"Your documents could not be read. Try again later.",docsNone:"No signed document of this type is recorded for you.",docDate:"Date",docOther:"Other",docsNote:"Only your own documents, once signed or verified by HR. Each time you open this list, HR records that you read it.",docAll:"All",docContract:"Contract",docPay:"Pay",docAgreements:"Agreements",docLicences:"Licences",docTraining:"Training",docReviews:"Reviews",docKinds:"Document types"},
 fr:{cardTitle:"Carte d’identité professionnelle — recto et verso",print:"Imprimer la carte",card:"Carte d’identité professionnelle",staffId:"Matricule",blood:"Groupe sanguin",validTo:"Valable jusqu’au",
  verify:"Scanner pour vérifier",qrOnly:"Le code contient uniquement le matricule ; la vérification qu’une carte est encore valide n’est pas encore disponible.",council:"Ordre des médecins",department:"Service",
  issued:"Date de délivrance",emergency:"Personne à prévenir",onFile:"Enregistré",notRecorded:"Non renseigné",holder:"Signature du titulaire",director:"Directeur de l’hôpital",
  belongs:"Cette carte appartient à {h}. Portez-la de façon visible en service. Si vous la trouvez, merci de la rapporter à l’hôpital.",theHospital:"l’hôpital",noHospital:"Nom de l’hôpital non défini dans les paramètres",
  photo:"Aucune photo du personnel n’est encore enregistrée",qr:"Code QR contenant le matricule",notSent:"Non envoyé par le service du dossier du personnel.",
  prevWeek:"Semaine précédente",thisWeek:"Cette semaine",nextWeek:"Semaine suivante",printBtn:"Imprimer",hours:"Heures cette semaine",shiftsN:"Gardes",attendanceN:"Présences enregistrées",nextDuty:"Prochaine garde",
  noShift:"Aucune garde publiée",clockOut:"Heure de sortie en attente",onSite:"Entrée enregistrée",readingWeek:"Lecture de votre semaine…",weekWhat:"votre planning",
  scheduleWhy:"Les lieux et intitulés de garde ne sont pas envoyés avec les gardes publiées.",swap:"Échanger une garde",swapWhy:"Pas encore disponible : l’échange de garde n’a pas de service pour le médecin.",
  leaveTitle:"Mes congés",requestLeave:"Demander un congé",type:"Type",from:"Du",to:"Au",days:"Jours ouvrés",state:"État",note:"Note du décideur",daysLeft:"{t} : {n} jours restants",
  unpaid:"non payé",leaveWhat:"vos congés",unlinked:"Votre compte n’est pas encore associé à un dossier du personnel.",leaveNote:"Une autre personne habilitée décide ; personne ne décide de son propre congé.",
  leaveType:"Type de congé",firstDay:"Premier jour",lastDay:"Dernier jour",send:"Envoyer la demande",needs:"Choisissez un type de congé et les deux dates.",sent:"Demande de congé envoyée pour approbation.",
  payTitle:"Ma paie",hidden:"Vous seul voyez votre paie. Les montants sont masqués.",shown:"Les montants sont affichés. Masquez-les avant de quitter l’écran.",show:"Afficher les montants",hide:"Masquer les montants",
  base:"Montant de base",basis:"Base de paie",paidTo:"Payé sur",employer:"Employeur",effective:"En vigueur depuis",until:"En vigueur jusqu’au",noContract:"Aucun contrat actif n’est enregistré.",noAccount:"Aucun compte de paie approuvé.",
  payslips:"Bulletins de paie",period:"Période",gross:"Brut",deductions:"Retenues",net:"Net à payer",reading:"Lecture…",slipsFailed:"Vos bulletins n’ont pas pu être lus. Réessayez plus tard.",
  licTitle:"Autorisation et diplômes",add:"Ajouter une entrée",kind:"Type",title:"Intitulé",number:"Numéro",issuer:"Délivré par",issuedOn:"Date de délivrance",expiresOn:"Date d’expiration",docRef:"Classement de l’original",
  withdraw:"Retirer",expiredW:"Expiré",noCreds:"Aucune entrée enregistrée.",credNote:"Une nouvelle entrée reste en attente jusqu’à sa vérification par une seconde personne autorisée. Elle n’accorde jamais à elle seule un privilège clinique.",
  required:"Obligatoire",added:"Entrée ajoutée. Elle attend sa vérification.",training:"Formation et expérience",trainingWhy:"Pas encore disponible : l’historique des formations et postes n’a pas de lecture.",
  pqTitle:"Interroger les RH sur ma paie",pqReason:"Quelle est la question ? *",pqPeriod:"Mois de paie (si la question porte sur un mois)",pqSend:"Envoyer aux RH",pqSent:"Votre question sur la paie a été envoyée aux RH. La paie y répond.",pqNeed:"Écrivez la question en au moins 3 caractères.",
  trReading:"Lecture de votre historique de formation…",trFailed:"Votre historique de formation n’a pas pu être lu.",trNone:"Aucune formation n’est encore enregistrée pour vous.",
  addTitle:"Ajouter une autorisation ou un diplôme",cancel:"Annuler",save:"Ajouter",askHr:"Interroger les RH sur ma paie",viewPayslip:"Voir le bulletin",askHrWhy:"Non disponible : il n’existe pas encore de service de questions sur la paie pour le personnel. Adressez-vous aux ressources humaines.",trainingPost:"Formation ou poste",where:"Lieu",when:"Date",
  docs:"Documents",docsReading:"Lecture de vos documents…",docsFailed:"Vos documents n’ont pas pu être lus. Réessayez plus tard.",docsNone:"Aucun document signé de ce type n’est enregistré pour vous.",docDate:"Date",docOther:"Autre",docsNote:"Uniquement vos propres documents, une fois signés ou vérifiés par les RH. Chaque ouverture de cette liste est enregistrée par les RH.",docAll:"Tous",docContract:"Contrat",docPay:"Paie",docAgreements:"Accords",docLicences:"Autorisations",docTraining:"Formation",docReviews:"Évaluations",docKinds:"Types de documents"}
} as const;
type W=(typeof T)[keyof typeof T];
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
function Sheet({icon,title,id,actions,children}:{icon:typeof User;title:string;id:string;actions?:ReactNode;children:ReactNode}){
 return <section className={p.sheet} aria-labelledby={id}><div className={p.sheetHead}><h2 className={p.sheetTitle} id={id}><Ic icon={icon}/>{title}</h2>{actions}</div>{children}</section>;
}
function Facts({rows}:{rows:[string,ReactNode][]}){
 return <dl className={p.facts}>{rows.map(([k,v])=><div key={k} className={p.pair}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>;
}
function FailLine({failure,lang,what,onRetry}:{failure:Failure;lang:Lang;what:string;onRetry:()=>void}){
 return <p role="alert" className={p.note}>{errorText(failure,lang)} ({what}) <Btn icon={Clock} onClick={onRetry}>{lang==="fr"?"Réessayer":"Try again"}</Btn></p>;
}

/* ---------- Staff ID card ---------- */
export function DrawnIdCard({lang,employment,profile,credentials}:{lang:Lang;employment:Employment;profile:Contacts|null;credentials:Credential[]}){
 const t:W=T[lang],card=useRef<HTMLDivElement>(null);
 // Both faces in their real size, side by side on one sheet to cut out.
 const print=()=>printStaffCard(card.current,employment.staffId??employment.staffNumber,lang);
 return <Sheet icon={BadgeCheck} title={t.cardTitle} id="dp-card" actions={<Btn primary icon={Printer} onClick={print}>{t.print}</Btn>}>
  <div ref={card}><StaffIdCardFaces lang={lang} employment={employment} profile={profile} credentials={credentials}/></div>
  <StaffPhotoEditor staffId={null} lang={lang} given={employment.givenName} family={employment.familyName}/>
 </Sheet>;
}

/* ---------- Schedule ---------- */
type Entry={startsAt:string;endsAt:string|null;status:string};
type Workday={date:string;shifts:Entry[];attendance:Entry[]};
export function DrawnSchedule({lang,onLeave}:{lang:Lang;onLeave:()=>void}){
 const t:W=T[lang];
 useFacilityProfile();
 const [offset,setOffset]=useState(0),[tick,setTick]=useState(0);
 const [state,setState]=useState<{ok:true;days:Workday[]}|Failure|null>(null);
 const dates=weekDates(facilityToday(),offset),first=dates[0];
 useEffect(()=>{const control=new AbortController();setState(null);
  void Promise.all(weekDates(first??"",0).map(date=>call<Workday>("GET","me/workday",{query:{date},signal:control.signal}))).then(rs=>{
   if(control.signal.aborted)return;const bad=rs.find(r=>!r.ok);
   setState(bad&&!bad.ok?bad:{ok:true,days:rs.map(r=>r.ok?r.data:{date:"",shifts:[],attendance:[]})});});
  return()=>control.abort();},[first,tick]);
 const today=facilityToday(),now=Date.now();
 const time=(v:string)=>showTime(v,{part:"time"});
 const wd=(d:string)=>new Date(d+"T12:00:00Z").toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"short",timeZone:"UTC"});
 const shifts=state?.ok?uniqueShifts(state.days):[];
 const next=shifts.filter(s=>Date.parse(s.startsAt)>now).sort((a,b)=>a.startsAt.localeCompare(b.startsAt))[0];
 const att=state?.ok?state.days.reduce((n,d)=>n+d.attendance.length,0):0;
 const clock=(a:Entry)=>time(a.startsAt)+" – "+(a.endsAt?time(a.endsAt):t.clockOut);
 const print=()=>{if(!state?.ok)return;printDocument({kind:"list",title:t.weekWhat.replace(/^./,c=>c.toUpperCase()),period:(first?day(first):"—")+" – "+(dates[6]?day(dates[6]):"—"),record:{kind:"DUTY_WEEK",ref:"DUTY-WEEK-"+first},
  sections:[{type:"figures",items:[{label:t.hours,value:shiftHours(shifts)},{label:t.shiftsN,value:shifts.length},{label:t.attendanceN,value:att},{label:t.nextDuty,value:next?wd(facilityDayOf(next.startsAt)??next.startsAt.slice(0,10))+" "+time(next.startsAt):"—"}]},
   {type:"table",columns:["Date",t.shiftsN,t.attendanceN],note:t.scheduleWhy,rows:state.days.map((d,i)=>[{text:wd(dates[i]??"")+" "+day(dates[i]??""),strong:true},d.shifts.map(s=>clock(s)+" ("+enumLabel(lang,"roster",s.status)+")").join("; ")||t.noShift,
    d.attendance.map(a=>clock(a)+" ("+(a.status==="ON_SITE"?t.onSite:enumLabel(lang,"att",a.status))+")").join("; ")||"—"])}]},lang);};
 return <section className={p.sheet} aria-labelledby="dp-schedule">
  <h2 className={cx.why} id="dp-schedule">{T[lang].thisWeek}</h2>
  <div className={p.weekBar}>
   <Btn icon={ChevronLeft} label={t.prevWeek} onClick={()=>setOffset(n=>n-1)}>{""}</Btn>
   <Btn icon={CalendarDays} onClick={()=>setOffset(0)}>{t.thisWeek}</Btn>
   <Btn icon={ChevronRight} label={t.nextWeek} onClick={()=>setOffset(n=>n+1)}>{""}</Btn>
   <b>{first?day(first):"—"} – {dates[6]?day(dates[6]):"—"}</b><span className={p.spring}/>
   <Btn icon={CalendarClock} onClick={onLeave}>{t.requestLeave}</Btn><Btn icon={CalendarClock} href={screenPath("M24-S04")}>{t.swap}</Btn>
   <Btn primary icon={Printer} why={state?.ok?null:t.readingWeek} onClick={print}>{t.printBtn}</Btn>
  </div>
  {!state&&<p role="status" className={p.note}>{t.readingWeek}</p>}
  {state&&!state.ok&&<FailLine failure={state} lang={lang} what={t.weekWhat} onRetry={()=>setTick(n=>n+1)}/>}
  {state?.ok&&<>
   <div className={p.figs}>
    <div><small>{t.hours}</small><b>{shiftHours(shifts)}</b></div><div><small>{t.shiftsN}</small><b>{shifts.length}</b></div>
    <div><small>{t.attendanceN}</small><b>{att}</b></div><div><small>{t.nextDuty}</small><b>{next?wd(facilityDayOf(next.startsAt)??next.startsAt.slice(0,10))+" "+time(next.startsAt):"—"}</b></div>
   </div>
   <div className={p.days}>{state.days.map((d,i)=>{const date=dates[i]??"";return <div key={date} className={p.dayCol} data-today={date===today?"":undefined}>
    <h3>{wd(date)} <span>{day(date)}</span></h3>
    <div className={p.dayBody}>
     {d.shifts.length===0?<p className={p.off}>{t.noShift}</p>:d.shifts.map(s=><div key={s.startsAt} className={p.block}>
      <small>{time(s.startsAt)} – {s.endsAt?time(s.endsAt):t.clockOut}</small><div>{enumLabel(lang,"roster",s.status)}</div></div>)}
     {d.attendance.map(a=><p key={a.startsAt} className={p.off}>{time(a.startsAt)} – {a.endsAt?time(a.endsAt):t.clockOut} · {a.status==="ON_SITE"?t.onSite:enumLabel(lang,"att",a.status)}</p>)}
    </div></div>;})}</div>
   <small className={p.small}>{t.scheduleWhy}</small>
  </>}
 </section>;
}

/* ---------- Leave ---------- */
type LeaveReq={id:string;leaveType:string;fromDate:string;toDate:string;days:string|number;status:string;decisionNote?:string|null};
type Own={linked:boolean;noticeDays?:number;leaveTypes?:{id:string;code:string;paid:boolean}[];balances?:{leaveType:string;paid:boolean;balance:string|null}[];requests?:LeaveReq[]};
const LEAVE_TONE:Record<string,Tone>={APPROVED:"ok",REJECTED:"urg",SUBMITTED:"warn"};
const LEAVE_CODES:Record<Lang,Record<string,string>>={
 en:{insufficient_leave:"Your balance is too low for these days.",duplicate_record:"You already have a leave request covering these dates.",invalid_leave:"These dates cannot be requested. Check the dates and that they include a working day.",
  staff_record_not_linked:"Your account is not linked to a staff record yet.",invalid_transition:"Your staff record is not active, so leave cannot be requested."},
 fr:{insufficient_leave:"Votre solde est insuffisant pour ces jours.",duplicate_record:"Une demande de congé couvre déjà ces dates.",invalid_leave:"Ces dates ne peuvent pas être demandées. Vérifiez-les et qu’elles incluent un jour ouvré.",
  staff_record_not_linked:"Votre compte n’est pas encore associé à un dossier du personnel.",invalid_transition:"Votre dossier du personnel n’est pas actif : un congé ne peut pas être demandé."}};
export function DrawnLeave({lang,asking,onAsk}:{lang:Lang;asking:boolean;onAsk:(open:boolean)=>void}){
 const t:W=T[lang];
 const [state,setState]=useState<Result<Own>|null>(null),[tick,setTick]=useState(0);
 const reload=useCallback(()=>{setState(null);setTick(n=>n+1);},[]);
 useEffect(()=>{const c=new AbortController();void call<Own>("GET","me/leave",{signal:c.signal}).then(r=>{if(!c.signal.aborted)setState(r);});return()=>c.abort();},[tick]);
 const data=state?.ok?state.data:null;
 const [form,setForm]=useState({type:"",from:"",to:""}),[busy,setBusy]=useState(false),[msg,setMsg]=useState<{ok:boolean;text:string}|null>(null);
 const key=useRef(newKey());
 const set=(k:"type"|"from"|"to")=>(e:{target:{value:string}})=>{setForm(f=>({...f,[k]:e.target.value}));key.current=newKey();};
 /** Sends the leave request. Each edit gets a new key and a retry of the same request keeps it, so one request is recorded once. */
 async function send(){
  if(!form.type||!form.from||!form.to||form.to<form.from){setMsg({ok:false,text:t.needs});return;}
  setBusy(true);setMsg(null);
  const r=await call("POST","me/leave-requests",{key:key.current,body:{leaveTypeId:form.type,fromDate:form.from,toDate:form.to}});
  setBusy(false);
  if(r.ok){key.current=newKey();setForm({type:"",from:"",to:""});setMsg({ok:true,text:t.sent});onAsk(false);reload();}
  else setMsg({ok:false,text:LEAVE_CODES[lang][r.code]??(lang==="fr"?"La demande de congé n’a pas été envoyée. Réessayez.":"The leave request was not sent. Try again.")});
 }
 return <Sheet icon={CalendarClock} title={t.leaveTitle} id="dp-leave" actions={<Btn primary icon={Send} onClick={()=>onAsk(true)} why={data&&!data.linked?t.unlinked:null}>{t.requestLeave}</Btn>}>
  {msg?.ok&&<p role="status" className={p.note}>{msg.text}</p>}
  {!state&&<p role="status" className={p.note}>…</p>}
  {state&&!state.ok&&<FailLine failure={state} lang={lang} what={t.leaveWhat} onRetry={reload}/>}
  {data&&!data.linked&&<p className={p.note}>{t.unlinked}</p>}
  {data?.linked&&<>
   <Table lang={lang} caption={t.leaveTitle} empty={(data.requests??[]).length===0} cols={[{icon:FileText,label:t.type},{icon:CalendarDays,label:t.from},{icon:CalendarDays,label:t.to},{icon:Clock,label:t.days},{icon:BadgeCheck,label:t.state}]}>
    {(data.requests??[]).map(r=><tr key={r.id}><td>{leaveWords(r.leaveType,lang)}{r.decisionNote?<small className={p.small}>{t.note}: {r.decisionNote}</small>:null}</td><td>{day(r.fromDate)}</td><td>{day(r.toDate)}</td><td>{String(r.days)}</td>
     <td><Pill tone={LEAVE_TONE[r.status]??"grey"}>{enumLabel(lang,"leave",r.status)}</Pill></td></tr>)}
   </Table>
   {(data.balances??[]).map(b=><small key={b.leaveType} className={p.small}>{b.paid&&b.balance===null?`${leaveWords(b.leaveType,lang)}: ${leaveFigure(null,lang==="fr")}`:fill(t.daysLeft,{t:leaveWords(b.leaveType,lang),n:b.paid?b.balance??"—":t.unpaid})}</small>)}
   <small className={p.small}>{t.leaveNote}</small>
  </>}
  {asking&&data?.linked&&<Drawer title={t.requestLeave} onClose={()=>onAsk(false)} lang={lang}>
   <form className={cx.formGrid} noValidate onSubmit={e=>{e.preventDefault();void send();}}>
    {leaveNotice(data.noticeDays,lang==="fr")&&<p className={cx.full}>{leaveNotice(data.noticeDays,lang==="fr")}</p>}
    <div className={cx.full}><Field label={t.leaveType} id="dp-lv-type"><select id="dp-lv-type" className={cx.in} value={form.type} onChange={set("type")} required>
     <option value="">—</option>{(data.leaveTypes??[]).map(x=><option key={x.id} value={x.id}>{leaveWords(x.code,lang)}</option>)}</select></Field></div>
    <Field label={t.firstDay} id="dp-lv-from"><DateInput id="dp-lv-from" type="date" className={cx.in} value={form.from} onChange={set("from")} required/></Field>
    <Field label={t.lastDay} id="dp-lv-to"><DateInput id="dp-lv-to" type="date" className={cx.in} value={form.to} min={form.from||undefined} onChange={set("to")} required/></Field>
    {msg&&!msg.ok&&<p role="alert" className={cx.full}>{msg.text}</p>}
    <div className={cx.full}><Acts><Btn icon={ChevronLeft} onClick={()=>onAsk(false)}>{t.cancel}</Btn><Btn primary type="submit" icon={Send} busy={busy}>{t.send}</Btn></Acts></div>
   </form>
  </Drawer>}
 </Sheet>;
}

/* ---------- My pay ---------- */
export function DrawnPay({lang,pay}:{lang:Lang;pay:Pay|undefined}){
 const t:W=T[lang];
 const [on,setOn]=useState(false);
 const c=pay?.contract;
 // The signed-in doctor's own approved payslips (GET /api/v1/hr/me/payslips); amounts stay hidden until "Show" like the contract above.
 const [slips,setSlips]=useState<MyPayslip[]|"failed"|null>(null);
 // Ask HR about my pay: a pay question (POST /api/v1/hr/pay-questions), the list payroll answers. Without a month it is about the present one.
 const [asking,setAsking]=useState(false),[pq,setPq]=useState({reason:"",period:""}),[pqChecked,setPqChecked]=useState(false),[pqDone,setPqDone]=useState("");
 const ask=useSubmit();
 const sendPq=()=>{setPqChecked(true);if(pq.reason.trim().length<3)return;
  void ask.send("pay-questions",{month:`${pq.period||facilityToday().slice(0,7)}-01`,question:pq.reason.trim()},()=>{setAsking(false);setPq({reason:"",period:""});setPqChecked(false);setPqDone(t.pqSent);});};
 useEffect(()=>{let live=true;void call<MyPayslips>("GET","me/payslips").then(r=>{if(live)setSlips(r.ok?(r.data.items??[]):"failed");});return()=>{live=false;};},[]);
 return <div className={p.stack}>
  <Sheet icon={Wallet} title={t.payTitle} id="dp-pay">
   <div className={p.payBar} data-on={on?"":undefined} role="status">{on?<Eye aria-hidden="true"/>:<Lock aria-hidden="true"/>}<span>{on?t.shown:t.hidden}</span>
    <Btn primary={!on} icon={on?EyeOff:Eye} onClick={()=>setOn(v=>!v)}>{on?t.hide:t.show}</Btn></div>
   {c?<>
    <div className={p.payTiles}>
     <div><small>{t.base}</small><b>{shownAmount(c.baseAmount,lang,on)} {c.currency}</b></div>
     <div><small>{t.basis}</small><b>{label(c.payBasis,lang)}</b></div>
     <div><small>{t.paidTo}</small><b>{pay?.accountMask?(on?pay.accountMask:HIDDEN_AMOUNT):t.noAccount}</b></div>
    </div>
    <Facts rows={[[t.employer,c.employerCode],[t.effective,day(c.effectiveFrom)],[t.until,c.effectiveTo?day(c.effectiveTo):"—"]]}/>
   </>:<p>{t.noContract}</p>}
  </Sheet>
  <Sheet icon={FileText} title={t.payslips} id="dp-payslips" actions={<Btn icon={Send} onClick={()=>{setPqDone("");setAsking(true);}}>{t.askHr}</Btn>}>
   {pqDone&&<p role="status" className={p.note}>{pqDone}</p>}
   {slips===null?<p className={p.note}>{t.reading}</p>:slips==="failed"?<p className={p.note} role="alert">{t.slipsFailed}</p>:
    <Table lang={lang} caption={t.payslips} empty={slips.length===0} cols={[{icon:CalendarDays,label:t.period},{icon:Wallet,label:t.gross},{icon:Wallet,label:t.deductions},{icon:Wallet,label:t.net}]}>
     {slips.map(x=><tr key={x.id}><td>{day(x.periodStart)} – {day(x.periodEnd)}</td><td>{shownAmount(x.gross,lang,on)} {x.currency}</td><td>{shownAmount(x.totalDeductions,lang,on)} {x.currency}</td><td><b>{shownAmount(x.net,lang,on)} {x.currency}</b></td></tr>)}
    </Table>}
  </Sheet>
  {asking&&<Drawer title={t.pqTitle} onClose={()=>setAsking(false)} lang={lang}>
   <form className={cx.formGrid} noValidate onSubmit={e=>{e.preventDefault();sendPq();}}>
    <div className={cx.full}><Field label={t.pqReason} id="dp-pq-reason"><textarea id="dp-pq-reason" className={cx.in} maxLength={300} value={pq.reason} onChange={e=>setPq(v=>({...v,reason:e.target.value}))}/>
     {pqChecked&&pq.reason.trim().length<3&&<span role="alert" className={p.small}>{t.pqNeed}</span>}</Field></div>
    <Field label={t.pqPeriod} id="dp-pq-period"><input id="dp-pq-period" type="month" className={cx.in} value={pq.period} onChange={e=>setPq(v=>({...v,period:e.target.value}))}/></Field>
    {ask.failure&&<p role="alert" className={cx.full}>{errorText(ask.failure,lang)}</p>}
    <div className={cx.full}><Acts><Btn icon={ChevronLeft} onClick={()=>setAsking(false)}>{t.cancel}</Btn><Btn primary type="submit" icon={Send} busy={ask.busy}>{t.pqSend}</Btn></Acts></div>
   </form>
  </Drawer>}
 </div>;
}

/* ---------- Licence & qualifications ---------- */
const EMPTY={kind:"LICENCE",title:"",number:"",issuer:"",issuedOn:"",expiresOn:"",documentRef:""};
const CRED_TONE:Record<string,Tone>={VERIFIED:"ok",PENDING:"warn",REJECTED:"urg",WITHDRAWN:"grey"};
export function DrawnLicence({lang,items,onDone}:{lang:Lang;items:Credential[];onDone:(message:string)=>()=>void}){
 const t:W=T[lang];
 const [adding,setAdding]=useState(false),[draft,setDraft]=useState(EMPTY),[checked,setChecked]=useState(false);
 const add=useSubmit(),withdraw=useSubmit();
 const needsNumber=draft.kind==="LICENCE"||draft.kind==="REGISTRATION",needsIssuer=draft.kind!=="SPECIALITY";
 const set=(k:keyof typeof EMPTY)=>(e:{target:{value:string}})=>setDraft(d=>({...d,[k]:e.target.value}));
 const err=(req:boolean,v:string)=>checked&&req&&!v.trim()?<span role="alert" className={p.small}>{t.required}</span>:null;
 /** Adds a licence, registration or qualification to the person's own file. The number and the issuer are asked where that kind needs them. */
 const submit=()=>{setChecked(true);
  if(!draft.title.trim()||needsNumber&&!draft.number.trim()||needsIssuer&&!draft.issuer.trim())return;
  void add.send("me/credentials",{...draft,issuedOn:draft.issuedOn||null,expiresOn:draft.expiresOn||null},()=>{setDraft(EMPTY);setChecked(false);setAdding(false);onDone(T[lang].added)();});};
 const shown=items.filter(c=>c.status!=="WITHDRAWN");
 return <div className={p.stack}>
  <Sheet icon={BadgeCheck} title={t.licTitle} id="dp-licence" actions={<Btn icon={Plus} onClick={()=>setAdding(true)}>{t.add}</Btn>}>
   {shown.length===0?<p>{t.noCreds}</p>:<Facts rows={shown.map(c=>[(KIND_LABEL[c.kind]?.[lang]??c.kind)+" · "+c.title,<>
    {[c.number,c.issuer].filter(Boolean).join(" · ")}{c.expiresOn?" · "+t.expiresOn+" "+day(c.expiresOn):""}{" "}
    {noOriginal(c)?<Pill tone="warn">{lang==="fr"?"Accepté, aucun original enregistré":"Accepted, no original on file"}</Pill>:<Pill tone={CRED_TONE[c.status]??"grey"}>{label(c.status,lang)}</Pill>}{expired(c)&&<> <Pill tone="urg">{t.expiredW}</Pill></>}
    {c.decisionNote&&<small className={p.small}>{c.decisionNote}</small>}
    {" "}<Btn icon={Trash2} busy={withdraw.busy} onClick={()=>void confirmEnding(lang,t.withdraw,c.title+(c.number?" · "+c.number:""),lang==="fr"?"Elle quitte votre dossier. L’ajouter de nouveau demande un nouveau contrôle.":"It leaves your file. Adding it again needs a new check.").then(yes=>{if(yes)void withdraw.send("me/credentials/"+c.id+"/withdraw",{expectedVersion:c.version},onDone(""));})}>{t.withdraw}</Btn>
   </>] as [string,ReactNode])}/>}
   {withdraw.failure&&<p role="alert" className={p.note}>{errorText(withdraw.failure,lang)}</p>}
   <small className={p.small}>{t.credNote}</small>
  </Sheet>
  {adding&&<Drawer title={t.addTitle} onClose={()=>setAdding(false)} lang={lang}>
   <form className={cx.formGrid} noValidate onSubmit={e=>{e.preventDefault();submit();}}>
    <Field label={t.kind+" *"} id="dp-cr-kind"><select id="dp-cr-kind" className={cx.in} value={draft.kind} onChange={set("kind")}>{Object.entries(KIND_LABEL).map(([k,v])=><option key={k} value={k}>{v[lang]}</option>)}</select></Field>
    <Field label={t.title+" *"} id="dp-cr-title"><input id="dp-cr-title" className={cx.in} maxLength={160} value={draft.title} onChange={set("title")}/>{err(true,draft.title)}</Field>
    <Field label={t.number+(needsNumber?" *":"")} id="dp-cr-num"><input id="dp-cr-num" className={cx.in} maxLength={80} value={draft.number} onChange={set("number")}/>{err(needsNumber,draft.number)}</Field>
    <Field label={t.issuer+(needsIssuer?" *":"")} id="dp-cr-iss"><input id="dp-cr-iss" className={cx.in} maxLength={160} value={draft.issuer} onChange={set("issuer")}/>{err(needsIssuer,draft.issuer)}</Field>
    <Field label={t.issuedOn} id="dp-cr-on"><DateInput id="dp-cr-on" type="date" className={cx.in} value={draft.issuedOn} onChange={set("issuedOn")}/></Field>
    <Field label={t.expiresOn} id="dp-cr-exp"><DateInput id="dp-cr-exp" type="date" className={cx.in} min={draft.issuedOn||undefined} value={draft.expiresOn} onChange={set("expiresOn")}/></Field>
    <div className={cx.full}><Field label={t.docRef} id="dp-cr-doc"><input id="dp-cr-doc" className={cx.in} maxLength={120} value={draft.documentRef} onChange={set("documentRef")}/></Field></div>
    {add.failure&&<p role="alert" className={cx.full}>{errorText(add.failure,lang)}</p>}
    <div className={cx.full}><Acts><Btn icon={ChevronLeft} onClick={()=>setAdding(false)}>{t.cancel}</Btn><Btn primary type="submit" icon={Plus} busy={add.busy}>{t.save}</Btn></Acts></div>
   </form>
  </Drawer>}
 </div>;
}

/* ---------- Training: its own tab since the drawing of the shared profile (13 tabs) ---------- */
export function DrawnTraining({lang}:{lang:Lang}){
 const t:W=T[lang];
 // Training history: the person's own training records (GET /api/v1/hr/me/staff-records, kind "training", kept by HR).
 const [training,setTraining]=useState<{id:string;course:string;kind:string;provider:string;date:string;status:string}[]|"failed"|null>(null);
 useEffect(()=>{let live=true;void call<{items?:Record<string,unknown>[]}>("GET","me/staff-records").then(r=>{if(!live)return;
  if(!r.ok){setTraining("failed");return;}
  const f=(x:Record<string,unknown>)=>(x.fields&&typeof x.fields==="object"?x.fields:{}) as Record<string,unknown>,s=(v:unknown)=>typeof v==="string"?v:"";
  setTraining((r.data.items??[]).filter(x=>x.kind==="training").map(x=>({id:s(x.id),course:s(f(x).course),kind:s(f(x).kind),provider:s(f(x).provider),date:s(f(x).date),status:s(x.status)})));});
  return()=>{live=false;};},[]);
 return <Sheet icon={MapPin} title={t.training} id="dp-training">
   {training===null?<p className={p.note}>{t.trReading}</p>:training==="failed"?<p className={p.note} role="alert">{t.trFailed}</p>:
   <table className={"list-rows"}><caption className={p.note}>{t.training}</caption>
    <thead><tr><th scope="col">{t.trainingPost}</th><th scope="col">{t.where}</th><th scope="col">{t.when}</th></tr></thead>
    <tbody>{training.length===0?<tr><td colSpan={3}>{t.trNone}</td></tr>:training.map(x=><tr key={x.id}>
     <td>{x.course||"—"}{x.kind?" · "+(x.kind==="MAND"?(lang==="fr"?"Obligatoire":"Mandatory"):x.kind==="CPD"?(lang==="fr"?"Formation continue":"CPD"):x.kind):""}</td>
     <td>{x.provider||"—"}</td><td>{x.date?day(x.date):"—"} <Pill tone={x.status==="COMPLETED"?"ok":"grey"}>{label(x.status,lang)}</Pill></td></tr>)}</tbody></table>}
  </Sheet>;
}

/* ---------- Attendance: its own tab (Date, In, Out, State), one week at a time, from the same workday read as the timetable ---------- */
export function DrawnAttendance({lang}:{lang:Lang}){
 const t:W=T[lang],w=lang==="fr"?{title:"Ma présence",date:"Date",came:"Entrée",left:"Sortie",state:"État",days:"Jours de présence",none:"Aucune présence n’est enregistrée cette semaine.",
   note:"Une erreur sur une heure d’entrée ou de sortie se corrige auprès des ressources humaines."}
  :{title:"My attendance",date:"Date",came:"In",left:"Out",state:"State",days:"Days present",none:"No attendance is recorded this week.",note:"Human resources correct a wrong time in or out."};
 const [offset,setOffset]=useState(0),[tick,setTick]=useState(0);
 const [state,setState]=useState<{ok:true;days:Workday[]}|Failure|null>(null);
 const dates=weekDates(facilityToday(),offset),first=dates[0];
 useEffect(()=>{const control=new AbortController();setState(null);
  void Promise.all(weekDates(first??"",0).map(date=>call<Workday>("GET","me/workday",{query:{date},signal:control.signal}))).then(rs=>{
   if(control.signal.aborted)return;const bad=rs.find(r=>!r.ok);
   setState(bad&&!bad.ok?bad:{ok:true,days:rs.map(r=>r.ok?r.data:{date:"",shifts:[],attendance:[]})});});
  return()=>control.abort();},[first,tick]);
 const time=(v:string)=>showTime(v,{part:"time"});
 const rows=state?.ok?state.days.flatMap((d,i)=>d.attendance.map(a=>({date:dates[i]??"",a}))):[];
 const print=()=>printDocument({kind:"list",title:w.title,period:(first?day(first):"—")+" – "+(dates[6]?day(dates[6]):"—"),record:{kind:"OWN_ATTENDANCE",ref:"ATTENDANCE-"+first},
  sections:[{type:"facts",rows:[[w.days,String(new Set(rows.map(r=>r.date)).size)]]},{type:"table",columns:[w.date,w.came,w.left,w.state],empty:w.none,note:w.note,
   rows:rows.map(({date,a})=>[day(date),time(a.startsAt),a.endsAt?time(a.endsAt):t.clockOut,a.status==="ON_SITE"?t.onSite:enumLabel(lang,"att",a.status)])}]},lang);
 return <Sheet icon={Clock} title={w.title} id="dp-attendance">
  <div className={p.weekBar}>
   <Btn icon={ChevronLeft} label={t.prevWeek} onClick={()=>setOffset(n=>n-1)}>{""}</Btn>
   <Btn icon={CalendarDays} onClick={()=>setOffset(0)}>{t.thisWeek}</Btn>
   <Btn icon={ChevronRight} label={t.nextWeek} onClick={()=>setOffset(n=>n+1)}>{""}</Btn>
   <b>{first?day(first):"—"} – {dates[6]?day(dates[6]):"—"}</b><span className={p.spring}/>
   <Btn icon={Printer} why={state?.ok?null:t.readingWeek} onClick={print}>{t.printBtn}</Btn>
  </div>
  {!state&&<p role="status" className={p.note}>{t.readingWeek}</p>}
  {state&&!state.ok&&<FailLine failure={state} lang={lang} what={t.weekWhat} onRetry={()=>setTick(n=>n+1)}/>}
  {state?.ok&&<>
   <Facts rows={[[w.days,String(new Set(rows.map(r=>r.date)).size)]]}/>
   <table className="list-rows"><caption className={p.note}>{w.title}</caption>
    <thead><tr><th scope="col">{w.date}</th><th scope="col">{w.came}</th><th scope="col">{w.left}</th><th scope="col">{w.state}</th></tr></thead>
    <tbody>{rows.length===0?<tr><td colSpan={4}>{w.none}</td></tr>:rows.map(({date,a})=><tr key={date+a.startsAt}>
     <td>{day(date)}</td><td>{time(a.startsAt)}</td><td>{a.endsAt?time(a.endsAt):t.clockOut}</td><td>{a.status==="ON_SITE"?t.onSite:enumLabel(lang,"att",a.status)}</td></tr>)}</tbody></table>
  </>}
  <small className={p.small}>{w.note}</small>
 </Sheet>;
}

/* ---------- Documents tab: the drawn document list (All, Contract, Pay, Agreements, Licences, Training, Reviews) ---------- */
export function DrawnDocuments({lang}:{lang:Lang}){
 const t:W=T[lang];
 const kinds=[t.docAll,t.docContract,t.docPay,t.docAgreements,t.docLicences,t.docTraining,t.docReviews];
 const CATS=["","CONTRACT","PAY","AGREEMENT","LICENCE","TRAINING","REVIEW"];
 const [kind,setKind]=useState(0);
 // 2-X028: GET /api/v1/hr/me/documents: the caller's own signed documents HR already keeps (read only; the read is audited by HR).
 const [docs,setDocs]=useState<{items:{id:string;category:string;title:string;dated:string;status:string}[];linked:boolean}|"failed"|null>(null);
 useEffect(()=>{let live=true;void call<{items?:Record<string,unknown>[];linked?:unknown}>("GET","me/documents").then(r=>{if(!live)return;
  if(!r.ok){setDocs("failed");return;}
  const s=(v:unknown)=>typeof v==="string"?v:"";
  setDocs({linked:r.data.linked!==false,items:(r.data.items??[]).map(x=>({id:s(x.id),category:s(x.category),title:s(x.title),dated:s(x.dated),status:s(x.status)})).filter(x=>x.id)});});
  return()=>{live=false;};},[]);
 const catWord=(c:string)=>{const i=CATS.indexOf(c);return i>0?kinds[i]:t.docOther;};
 const shown=docs&&docs!=="failed"?docs.items.filter(d=>kind===0||d.category===CATS[kind]):[];
 return <Sheet icon={FileText} title={t.docs} id="dp-docs">
  <div className={p.links} role="group" aria-label={t.docKinds}>{kinds.map((k,i)=><button key={k} type="button" aria-pressed={kind===i} onClick={()=>setKind(i)}>{k}</button>)}</div>
  {docs===null?<p className={p.note}>{t.docsReading}</p>:docs==="failed"?<p className={p.note} role="alert">{t.docsFailed}</p>:!docs.linked?<p className={p.note}>{t.unlinked}</p>:
  <table className="list-rows"><caption className={p.note}>{t.docs}</caption>
   <thead><tr><th scope="col">{t.title}</th><th scope="col">{t.kind}</th><th scope="col">{t.docDate}</th><th scope="col">{t.state}</th></tr></thead>
   <tbody>{shown.length===0?<tr><td colSpan={4}>{t.docsNone}</td></tr>:shown.map(d=><tr key={d.id}>
    <td>{d.title||"—"}</td><td>{catWord(d.category)}</td><td>{d.dated?day(d.dated):"—"}</td><td><Pill tone="ok">{label(d.status,lang)}</Pill></td></tr>)}</tbody></table>}
  <small className={p.small}>{t.docsNote}</small>
 </Sheet>;
}
