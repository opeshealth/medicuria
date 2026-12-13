"use client";
import {useCallback,useEffect,useMemo,useRef,useState,type CSSProperties,type ReactNode} from "react";
import Link from "next/link";
import {useSearchParams} from "next/navigation";
import {Ambulance,ArrowRight,Banknote,Calendar,Check,CheckCheck,CircleCheck,ExternalLink,History,IdCard,PieChart,Play,QrCode,Search,Smartphone,SquarePen,TriangleAlert,Tv,UserCheck,UserPlus,Users,X} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {ArrivalDesk} from "../../consultation/ArrivalDesk";
import {usePointPlace} from "../../consultation/PointDoor";
import {POINTS_BASE,readPoints,request,type Point} from "../../../lib/consultation/admin";
import {arrivalStage} from "../../../lib/consultation/arrivals.mjs";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {csrfHeader} from "../../../lib/clinical-bff";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {facilityDay} from "../../../lib/facility-format";
import {frenchRoleTitle} from "../../../lib/app-shell/role-titles-fr.mjs";
import {statusText,type Loaded} from "../../../lib/dashboards/office.mjs";
import {PatientPicker} from "../../shared-pickers/pickers";
import {FormError,InFrontDialog} from "../kit/index";
import styles from "./office.module.css";

type Lang="en"|"fr";
type Statuses=Record<string,string|undefined>|undefined;
export type ReceptionWho={name:string|null;job:string|null;department:string|null};

const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const navigable=(s?:string)=>s==="available"||s==="check";
/** The reception pages the drawing draws on their own, opened from the reception menu: /workforce?desk=arrivals and /workforce?desk=points. */
export const RECEPTION_VIEWS=["arrivals","points"] as const;
type View=(typeof RECEPTION_VIEWS)[number];
export const receptionViewHref=(v:View)=>"/workforce?desk="+v;

/* Wording of the drawing (FINAL-reception.html: "My work", Arrivals, Check-in points), with the French. */
const TEXT={
 en:{welcome:"Welcome back,",receptionist:"Receptionist",reception:"Reception",takeNext:"Take next arrival",find:"Find patient",resume:"Resume",actions:"Page actions",
  emergency:"Emergency? Send to the emergency room first. Register and pay afterwards.",alertNurse:"Alert emergency nurse",notYet:"Not available yet",
  toConfirm:"To confirm",atDesk:"at the desk",atCashier:"At cashier",toPay:"waiting to pay",inQueue:"In the queue",called:"called",apptsLeft:"Appointments left",today:"today",
  arrivalsToday:"Arrivals today",seen:"seen",counts:"Counts",
  desk:"Waiting at the desk",viewAll:"View all",number:"Number",person:"Person",cameBy:"Came by",action:"Action",nobody:"Nobody is waiting",
  confirm:"Confirm identity",cashierConfirmed:"Cashier confirmed",register:"Register patient",
  nextAppts:"Next appointments",noAppts:"None left today.",checkIn:"Self check-in",noPoints:"No check-in point has been set up.",open:"Open",closed:"Closed",
  block:"Block",door:"Door",floor:"Floor",SELF:"QR code",GATE:"Desk",TRIAGE:"Triage",
  byHour:"Arrivals by hour",byHourSub:"Today",byHow:"How they came",byHowSub:"Today's arrivals",byPoint:"Queue by service",byPointSub:"Waiting or called now",
  byWeek:"Arrivals, last 7 days",byWeekSub:"Today is the dark column",nothing:"Nothing yet",total:"total",activity:"Latest activity",arrived:"arrived",
  loading:"Loading…",denied:"Not available to your role",failed:"Could not be read",retry:"Try again",
  arrivals:"Arrivals",arrivalsNote:"People who scanned a check-in QR code or were given a number at the desk. Give a number to a walk-in, confirm who they are, then they join the queue.",
  arrivalsSub:"to handle · from QR codes, the desk and appointments",
  identifyTitle:"Confirm who this person is",identifyBody:"Choose the registered patient this ticket belongs to. The ticket keeps its number and joins the queue.",
  patient:"Registered patient *",choose:"Choose the patient.",close:"Close",confirmShort:"Confirm",no:"No.",
  stale:"Someone changed this ticket. The list has been read again.",already:"This patient already holds a ticket at this point today.",inactive:"This point is closed.",
  scope:"This patient is not available to you.",forbidden:"Your role cannot do this.",unknown:"Not confirmed. Try again: nothing is recorded twice.",
  department:"Department",state:"State",place:"Place",notSet:"Not set",staff:"Staff at this point",noStaff:"Nobody assigned",
  points:"Check-in points",pointsSub:"Each point has its own QR code, a poster for the wall and a card for the door.",point:"Point",doctorNurse:"Doctor and nurse",noDoctor:"No doctor",
  screen:"Waiting room screen",phone:"Patient phone",noQr:"No QR code yet",all:"All",search:"Search",searchLabel:"Search this list",of:"of",noMatch:"Nothing matches",changeSearch:"Change the search or the filter."},
 fr:{welcome:"Bon retour,",receptionist:"Réceptionniste",reception:"Accueil",takeNext:"Prendre l’arrivée suivante",find:"Trouver un patient",resume:"Reprendre",actions:"Actions de la page",
  emergency:"Urgence ? Envoyez d’abord aux urgences. Enregistrement et paiement ensuite.",alertNurse:"Alerter l’infirmier des urgences",notYet:"Pas encore disponible",
  toConfirm:"À confirmer",atDesk:"à l’accueil",atCashier:"À la caisse",toPay:"en attente de paiement",inQueue:"Dans la file",called:"appelé(s)",apptsLeft:"Rendez-vous restants",today:"aujourd’hui",
  arrivalsToday:"Arrivées du jour",seen:"vu(s)",counts:"Compteurs",
  desk:"En attente à l’accueil",viewAll:"Tout voir",number:"Numéro",person:"Personne",cameBy:"Venu par",action:"Action",nobody:"Personne n’attend",
  confirm:"Confirmer l’identité",cashierConfirmed:"Caisse confirmée",register:"Enregistrer un patient",
  nextAppts:"Prochains rendez-vous",noAppts:"Plus aucun aujourd’hui.",checkIn:"Auto-enregistrement",noPoints:"Aucun point d’enregistrement n’a été créé.",open:"Ouvert",closed:"Fermé",
  block:"Bloc",door:"Porte",floor:"Étage",SELF:"Code QR",GATE:"Accueil",TRIAGE:"Triage",
  byHour:"Arrivées par heure",byHourSub:"Aujourd’hui",byHow:"Comment ils sont venus",byHowSub:"Arrivées du jour",byPoint:"File par service",byPointSub:"En attente ou appelés maintenant",
  byWeek:"Arrivées, 7 derniers jours",byWeekSub:"Aujourd’hui est la colonne foncée",nothing:"Rien pour l’instant",total:"total",activity:"Dernière activité",arrived:"est arrivé(e)",
  loading:"Chargement…",denied:"Non accessible à votre rôle",failed:"Lecture impossible",retry:"Réessayer",
  arrivals:"Arrivées",arrivalsNote:"Personnes qui ont scanné un code QR d’enregistrement ou reçu un numéro à l’accueil. Donnez un numéro à une personne sans rendez-vous, confirmez son identité, puis elle rejoint la file.",
  arrivalsSub:"à traiter · par code QR, à l’accueil et sur rendez-vous",
  identifyTitle:"Confirmer l’identité de cette personne",identifyBody:"Choisissez le patient enregistré à qui appartient ce ticket. Le ticket garde son numéro et rejoint la file.",
  patient:"Patient enregistré *",choose:"Choisissez le patient.",close:"Fermer",confirmShort:"Confirmer",no:"N°",
  stale:"Quelqu’un a modifié ce ticket. La liste a été relue.",already:"Ce patient a déjà un ticket à ce point aujourd’hui.",inactive:"Ce point est fermé.",
  scope:"Ce patient ne vous est pas accessible.",forbidden:"Votre rôle ne permet pas cette action.",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",
  department:"Service",state:"État",place:"Emplacement",notSet:"Non défini",staff:"Personnel à ce point",noStaff:"Personne n’est affecté",
  points:"Points d’enregistrement",pointsSub:"Chaque point a son code QR, une affiche murale et une carte de porte.",point:"Point",doctorNurse:"Médecin et infirmier",noDoctor:"Pas de médecin",
  screen:"Écran de la salle d’attente",phone:"Téléphone du patient",noQr:"Pas encore de code QR",all:"Tous",search:"Rechercher",searchLabel:"Rechercher dans cette liste",of:"sur",noMatch:"Aucun résultat",changeSearch:"Modifiez la recherche ou le filtre."}
} as const;
type T=(typeof TEXT)[Lang];

/* The day's arrivals (M03): the same read and the same identify command as the arrivals desk. */
type Answer={questionId:string;value:string;valueEn?:string;valueFr?:string};
type Arrival={arrivalId:string;pointId:string;queueNumber:number;channel:"SELF"|"GATE"|"TRIAGE";identified:boolean;patientId:string|null;declaredName:string|null;
 answers:Answer[];state:string;admission:string|null;queueState:string|null;revision:number;recordedAt:string};
type Day={arrivals:Arrival[];canIdentify:boolean;canRegister:boolean};
type Reply<V>={ok:true;status:number;data:V}|{ok:false;status:number;error:string};
const ARRIVALS="/api/clinical/triage/arrivals";
async function call<V>(path:string,body?:unknown):Promise<Reply<V>>{
 try{
  const res=await fetch(ARRIVALS+path,{method:body?"POST":"GET",cache:"no-store",credentials:"same-origin",
   headers:{Accept:"application/json",...(body?{"Content-Type":"application/json",...csrfHeader()}:{})},body:body?JSON.stringify(body):undefined});
  const value=await res.json() as {code?:unknown};
  return res.ok?{ok:true,status:res.status,data:value as V}:{ok:false,status:res.status,error:String(value.code??"")};
 }catch{return {ok:false,status:0,error:""};}
}
type DayState={kind:"off"|"loading"|"denied"|"failed"}|{kind:"ready";day:Day};
function useArrivals(on:boolean){
 const [state,setState]=useState<DayState>({kind:on?"loading":"off"});
 const read=useCallback(async()=>{
  if(!on){setState({kind:"off"});return;}
  const r=await call<Day>("");
  setState(r.ok&&Array.isArray(r.data?.arrivals)?{kind:"ready",day:r.data}:!r.ok&&(r.status===401||r.status===403||r.status===404)?{kind:"denied"}:{kind:"failed"});
 },[on]);
 useEffect(()=>{void read();},[read]);
 useAutoRefresh(()=>void read(),on,15000);
 return {state,read};
}
/** Stages counted as "In the queue": in the queue, or waiting for triage or vital signs. */
const WAITING_STAGES=new Set(["WAITING","AWAITING_TRIAGE","AWAITING_VITALS"]);
/** The reason for the visit the person gave: the first written answer (a yes/no answer is not a reason). */
function reason(a:Arrival,lang:Lang){
 const x=a.answers?.find(v=>v.value&&v.value!=="YES"&&v.value!=="NO");
 return x?(lang==="fr"?x.valueFr:x.valueEn)??x.value:"";
}
const initials=(n:string)=>n.split(/\s+/).filter(w=>/^\p{L}/u.test(w)).map(w=>w[0]).slice(0,2).join("").toUpperCase();

/* The check-in points (M03 consultation points). */
type PointsState={kind:"loading"|"denied"|"failed"}|{kind:"ready";points:Point[]};
function usePoints(on:boolean){
 const [state,setState]=useState<PointsState>({kind:on?"loading":"denied"});
 const load=useCallback(async()=>{
  if(!on){setState({kind:"denied"});return;}
  const r=await request(POINTS_BASE+"/points");
  const read=r.ok?readPoints(r.data):null;
  setState(read?{kind:"ready",points:read.points}:!r.ok&&(r.status===401||r.status===403||r.status===404)?{kind:"denied"}:{kind:"failed"});
 },[on]);
 useEffect(()=>{void load();},[load]);
 useAutoRefresh(()=>void load(),on&&state.kind!=="denied",60000);
 return {state,load};
}

/* The appointment day read by the office board (source "day", M02). */
type Appt={id?:unknown;patientId?:unknown;startsAt?:unknown;status?:unknown;resourceCode?:unknown};
export function dayAppointments(loaded:Loaded|undefined):{phase:string;rows:Appt[];left:number|null}{
 const s=loaded?.day;
 if(!s)return {phase:"off",rows:[],left:null};
 if(s.phase!=="ready")return {phase:s.phase,rows:[],left:null};
 const body=s.body as unknown;
 const items=(Array.isArray(body)?body:body&&typeof body==="object"&&Array.isArray((body as {items?:unknown}).items)?(body as {items:unknown[]}).items:null) as Appt[]|null;
 if(!items)return {phase:"unavailable",rows:[],left:null};
 const open=items.filter(r=>r&&(r.status==="REQUESTED"||r.status==="CONFIRMED"));
 const counts=!Array.isArray(body)&&body&&typeof body==="object"?(body as {statusCounts?:Record<string,unknown>}).statusCounts:undefined;
 const num=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)?v:0;
 const left=counts&&typeof counts==="object"?num(counts.REQUESTED)+num(counts.CONFIRMED):open.length;
 const at=(r:Appt)=>{const v=typeof r.startsAt==="string"?Date.parse(r.startsAt):Number.NaN;return Number.isNaN(v)?Number.MAX_SAFE_INTEGER:v;};
 return {phase:"ready",rows:[...open].sort((a,b)=>at(a)-at(b)),left};
}

/** "Friday, 4 December 2026" (English) or "vendredi 4 décembre 2026" (French): the hospital's day, as drawn. */
function dayWords(now:Date,lang:Lang,timeZone?:string|null){
 const day=facilityDay(now,timeZone);if(!day)return "";
 const d=new Date(day+"T00:00:00Z");
 if(lang==="fr")return new Intl.DateTimeFormat("fr-FR",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(d);
 const p=Object.fromEntries(new Intl.DateTimeFormat("en-GB",{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).formatToParts(d).map(x=>[x.type,x.value]));
 return `${p.weekday}, ${p.day} ${p.month} ${p.year}`;
}
/** The hour (0-23) of a moment at the hospital, or null. */
function hourAt(value:string,timeZone?:string|null):number|null{
 const v=Date.parse(value);if(Number.isNaN(v))return null;
 try{const h=Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hourCycle:"h23",...(timeZone?{timeZone}:{})}).format(new Date(v)));return Number.isInteger(h)?h:null;}catch{return null;}
}
/** Arrivals per hour, as drawn: 07:00 to 12:00 at least, widened to the first and last hour anyone arrived. */
export function arrivalsByHour(times:(number|null)[]):[string,number][]{
 const hs=times.filter((h):h is number=>h!==null);
 const from=Math.min(7,...hs),to=Math.max(12,...hs);
 const out:[string,number][]=[];
 for(let h=from;h<=to;h++)out.push([String(h).padStart(2,"0")+":00",hs.filter(x=>x===h).length]);
 return out;
}

/**
 * Reception "My work" as the owner's final drawing (FINAL-reception.html, 13 December 2026): the welcome card beside three actions, the
 * emergency rule, five count tiles, the people waiting at the desk, the next appointments and the self check-in points, four charts and the
 * latest activity. Every figure comes from a real read (arrivals M03, appointment day M02, check-in points M03); a read that is refused or
 * fails says so inside its drawn block, never as zero. Blocks with no read behind them keep their drawn place and say "Not available yet".
 * The drawn Arrivals and Check-in points pages are views of the same component (?desk=arrivals, ?desk=points), opened from the menu.
 */
export function ReceptionDesk({lang,arrivals,statuses,loaded,now,who,resolvePatientName}:{lang:Lang;arrivals:boolean;statuses?:Statuses;loaded?:Loaded;now?:Date;
 who?:ReceptionWho;resolvePatientName?:(id:string)=>string|null}){
 const params=useSearchParams();
 const asked=params?.get("desk")??"";
 const view:View|null=(RECEPTION_VIEWS as readonly string[]).includes(asked)?asked as View:null;
 const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;
 const timeZone=profile?.timeZone;
 const t=TEXT[lang];
 const {state:day,read}=useArrivals(arrivals);
 const {state:points,load:loadPoints}=usePoints(arrivals);
 const appts=dayAppointments(loaded);
 const [identify,setIdentify]=useState<Arrival|null>(null);
 const [desk,setDesk]=useState(false);
 const [point,setPoint]=useState<Point|null>(null);
 const list=useMemo(()=>day.kind==="ready"?day.day.arrivals:[],[day]);
 const stage=(a:Arrival)=>String(arrivalStage(a));
 const why=day.kind==="loading"?t.loading:day.kind==="failed"?t.failed:t.denied;
 const toConfirm=list.filter(a=>a.state==="AWAITING_IDENTITY").sort((a,b)=>a.queueNumber-b.queueNumber);
 const atDesk=list.filter(a=>a.state==="AWAITING_IDENTITY"||stage(a)==="AWAITING_PAYMENT").sort((a,b)=>a.queueNumber-b.queueNumber);
 const canIdentify=day.kind==="ready"&&day.day.canIdentify;
 const count=(n:number)=>day.kind==="ready"?n:null;
 const registerHref=navigable(statuses?.M01)?routes.get("M01-S02"):undefined;
 const findHref=navigable(statuses?.M01)?routes.get("M01-S01"):undefined;
 const apptsHref=navigable(statuses?.M02)?routes.get("M02-S01"):undefined;
 const detailHref=navigable(statuses?.M02)?routes.get("M02-S03"):undefined;
 const pointsHref=arrivals?receptionViewHref("points"):undefined;
 const job=who?.job?(lang==="fr"?frenchRoleTitle(who.job)??who.job:who.job):t.receptionist;
 const line=[[job,who?.department||t.reception].filter(Boolean).join(" | "),dayWords(now??new Date(),lang,timeZone)].filter(Boolean).join(" · ");
 const apptWhy=appts.phase==="loading"?t.loading:appts.phase==="off"||appts.phase==="denied"?t.denied:t.failed;
 const pointsWhy=points.kind==="loading"?t.loading:points.kind==="failed"?t.failed:t.denied;
 const openDesk=arrivals?()=>setDesk(true):undefined;
 const called=list.filter(a=>stage(a)==="CALLED").length;

 /* The drawing's charts, from today's arrivals and the check-in points. */
 const notRead=<Problem text={why} t={t}/>;
 const how=(["SELF","GATE","TRIAGE"] as const).map(c=>[t[c],list.filter(a=>a.channel===c).length] as [string,number]).filter(x=>x[1]>0);
 const queueByPoint=points.kind==="ready"?points.points.map(p=>[lang==="fr"?p.nameFr:p.nameEn,list.filter(a=>a.pointId===p.pointId&&(stage(a)==="WAITING"||stage(a)==="CALLED")).length] as [string,number]):[];
 const byHour=<Chart title={t.byHour} sub={t.byHourSub}>{day.kind==="ready"?<Columns rows={arrivalsByHour(list.map(a=>hourAt(a.recordedAt,timeZone)))} label={t.byHour}/>:notRead}</Chart>;
 const byHow=<Chart title={t.byHow} sub={t.byHowSub}>{day.kind==="ready"?<Donut rows={how} label={t.byHow} t={t}/>:notRead}</Chart>;
 const byPoint=<Chart title={t.byPoint} sub={t.byPointSub}>{day.kind!=="ready"?notRead:points.kind!=="ready"?<Problem text={pointsWhy} t={t}/>:<HBars rows={queueByPoint} t={t}/>}</Chart>;
 const byWeek=<Chart title={t.byWeek} sub={t.byWeekSub}><div className={styles.rxColsEmpty} data-not-available><Empty icon={PieChart} title={t.notYet}/></div></Chart>;
 const activity=[...list].sort((a,b)=>Date.parse(b.recordedAt)-Date.parse(a.recordedAt)).slice(0,6);

 const dialogs=<>
  {identify&&<IdentifyDialog arrival={identify} lang={lang} onClose={()=>setIdentify(null)} onDone={read}/>}
  <InFrontDialog open={desk} onClose={()=>{setDesk(false);void read();}} title={t.arrivals} description={t.arrivalsNote} size="wide" lang={lang} initialFocus="close">
   {desk&&<div data-reception-desk-dialog><ArrivalDesk lang={lang} titled={false} hideWhenDenied/></div>}
  </InFrontDialog>
  {point&&<PointDialog point={point} lang={lang} onClose={()=>setPoint(null)}/>}
 </>;

 if(view==="arrivals")return <div className={styles.rxHome} data-reception-home data-reception-view="arrivals">
  <Head icon={UserCheck} title={t.arrivals} sub={day.kind==="ready"?`${atDesk.length} ${t.arrivalsSub}`:why}/>
  <section className={styles.rxCard} aria-label={t.arrivals} data-reception-arrivals-page>
   {arrivals?<ArrivalDesk lang={lang} titled={false} hideWhenDenied/>:<Empty icon={UserCheck} title={t.denied}/>}
  </section>
  <div className={styles.rxGrid2}>{byHour}{byHow}</div>
  {dialogs}
 </div>;
 if(view==="points")return <div className={styles.rxHome} data-reception-home data-reception-view="points">
  <Head icon={QrCode} title={t.points} sub={t.pointsSub}/>
  <PointsList state={points} retry={loadPoints} lang={lang} onOpen={setPoint}/>
  <div className={styles.rxGrid2}>{byPoint}{byHow}</div>
  {dialogs}
 </div>;

 return <div className={styles.rxHome} data-reception-home>
  <div className={styles.rxTop}>
   <header className={styles.rxGreet} data-reception-welcome>
    <span>{t.welcome}</span>
    <b>{who?.name||"—"}</b>
    <span className={styles.rxM} suppressHydrationWarning>{line}</span>
   </header>
   <nav className={styles.rxThree} aria-label={t.actions} data-home-actions data-reception-actions>
    <button type="button" className="button-primary" data-reception-next data-primary="true" disabled={!canIdentify||!toConfirm.length}
     onClick={()=>{if(toConfirm[0])setIdentify(toConfirm[0]);}}><Play aria-hidden="true"/><span>{t.takeNext}</span></button>
    <ActionLink href={findHref} icon={Search} data="find">{t.find}</ActionLink>
    <NotYet icon={History} label={t.resume} t={t} data="resume"/>
   </nav>
  </div>

  <div className={styles.rxNote+" "+styles.rxUrg} role="note" data-reception-emergency>
   <TriangleAlert aria-hidden="true"/><span className={styles.rxGrow}>{t.emergency}</span>
   <NotYet icon={Ambulance} label={t.alertNurse} t={t} data="alert-nurse"/>
  </div>

  <ul className={styles.rxKpis} aria-label={t.counts} data-reception-counts>
   <Kpi n={1} tone="warn" icon={UserCheck} label={t.toConfirm} value={count(toConfirm.length)} sub={t.atDesk} why={why} onOpen={openDesk}/>
   <Kpi n={2} icon={Banknote} label={t.atCashier} value={count(list.filter(a=>stage(a)==="AWAITING_PAYMENT").length)} sub={t.toPay} why={why} onOpen={openDesk}/>
   <Kpi n={3} icon={Users} label={t.inQueue} value={count(list.filter(a=>WAITING_STAGES.has(stage(a))).length)} sub={`${called} ${t.called}`} why={why} onOpen={openDesk}/>
   <Kpi n={4} icon={Calendar} label={t.apptsLeft} value={appts.phase==="ready"?appts.left:null} sub={t.today} why={apptWhy} href={apptsHref}/>
   <Kpi n={5} tone="ok" icon={CheckCheck} label={t.arrivalsToday} value={count(list.filter(a=>a.state!=="CANCELLED").length)} sub={`${list.filter(a=>stage(a)==="COMPLETED").length} ${t.seen}`} why={why} onOpen={openDesk}/>
  </ul>

  <div className={styles.rxGrid3}>
   <Box title={t.desk} id="reception-desk-title" min="desk" data={{"data-reception-arrivals":day.kind}}
    acts={<>{registerHref&&<ActionLink href={registerHref} icon={UserPlus} data="register">{t.register}</ActionLink>}
     {openDesk&&<button type="button" className="button-secondary" onClick={openDesk} data-reception-desk-all><ArrowRight aria-hidden="true"/><span>{t.viewAll}</span></button>}</>}>
    {day.kind!=="ready"?<Problem text={why} retry={day.kind==="failed"?()=>void read():undefined} t={t}/>
     :atDesk.length===0?<Empty icon={CircleCheck} title={t.nobody}/>
     :<table className={"list-rows "+styles.rxTb}><thead><tr><th>{t.number}</th><th>{t.person}</th><th>{t.cameBy}</th><th>{t.action}</th></tr></thead>
      <tbody>{atDesk.slice(0,6).map(a=><tr key={a.arrivalId} data-arrival={a.arrivalId}>
       <td data-label={t.number}><b>{a.queueNumber}</b></td>
       <td data-label={t.person}><Who name={a.declaredName||"—"} sub={reason(a,lang)}/></td>
       <td data-label={t.cameBy}>{t[a.channel]??a.channel} · {showTime(a.recordedAt,{part:"time"})}</td>
       <td data-label={t.action}>{a.state==="AWAITING_IDENTITY"
        ?(canIdentify&&<button type="button" className="button-primary" onClick={()=>setIdentify(a)}><IdCard aria-hidden="true"/><span>{t.confirm}</span></button>)
        :<NotYet icon={Banknote} label={t.cashierConfirmed} t={t} data="cashier-confirmed" primary/>}</td>
      </tr>)}</tbody></table>}
   </Box>
   <div className={styles.rxStack}>
    <Box title={t.nextAppts} id="reception-appts-title" min="appts" data={{"data-reception-appointments":appts.phase}}
     acts={apptsHref&&<Link href={apptsHref} className="button-secondary" data-reception-action="appointments" onClick={e=>workspaceNavigationIntent(e,apptsHref)}><ArrowRight aria-hidden="true"/><span>{t.viewAll}</span></Link>}>
     {appts.phase!=="ready"?<Problem text={apptWhy} t={t}/>
      :appts.rows.length===0?<p className={styles.rxG}>{t.noAppts}</p>
      :appts.rows.slice(0,3).map((a,k)=>{
       const pid=typeof a.patientId==="string"?a.patientId:null;
       const name=(pid&&resolvePatientName?resolvePatientName(pid):null)||"—";
       const href=detailHref&&a.id?`${detailHref}?appointment=${encodeURIComponent(String(a.id))}`:undefined;
       const ok=a.status==="CONFIRMED";
       const at=typeof a.startsAt==="string"?showTime(a.startsAt,{part:"time"}):"—";
       return <Line key={String(a.id??k)} href={href} title={at+" · "+name} sub={typeof a.resourceCode==="string"?a.resourceCode:""}
        right={<>{ok?<Check className={styles.rxLineIcon} aria-hidden="true"/>:<SquarePen className={styles.rxLineIcon} aria-hidden="true"/>}<Pill tone={ok?"ok":"warn"}>{statusText(a.status,lang)}</Pill></>}/>;})}
    </Box>
    <Box title={t.checkIn} id="reception-points-title" min="points" data={{"data-reception-points":points.kind}}
     acts={pointsHref&&<Link href={pointsHref} className="button-secondary" data-reception-action="points" onClick={e=>workspaceNavigationIntent(e,pointsHref)}><ArrowRight aria-hidden="true"/><span>{t.viewAll}</span></Link>}>
     {points.kind!=="ready"?<Problem text={pointsWhy} retry={points.kind==="failed"?()=>void loadPoints():undefined} t={t}/>
      :points.points.length===0?<p className={styles.rxG}>{t.noPoints}</p>
      :points.points.map(p=><PointLine key={p.pointId} point={p} lang={lang} onOpen={()=>setPoint(p)}/>)}
    </Box>
   </div>
  </div>

  <div className={styles.rxGrid2}>{byHour}{byHow}{byPoint}{byWeek}</div>
  <Box title={t.activity} id="reception-activity-title" data={{"data-reception-activity":day.kind}}>
   {day.kind!=="ready"?notRead
    :activity.length===0?<p className={styles.rxG}>{t.nothing}</p>
    :activity.map(a=><div key={a.arrivalId} className={styles.rxLine}><span>{`${a.declaredName||t.no+" "+a.queueNumber} ${t.arrived} (${t.no} ${a.queueNumber}, ${t[a.channel]??a.channel})`}</span><b>{showTime(a.recordedAt,{part:"time"})}</b></div>)}
  </Box>
  {dialogs}
 </div>;
}

function Head({icon:I,title,sub}:{icon:LucideIcon;title:string;sub:string}){
 return <div className={styles.rxHead}><div className={styles.rxTitle}><span className={styles.rxMark}><I aria-hidden="true"/></span><div><h1>{title}</h1><p>{sub}</p></div></div></div>;
}
function Box({title,id,acts,data,min,children}:{title:string;id:string;acts?:ReactNode;data?:Record<string,string>;min?:"desk"|"appts"|"points";children:ReactNode}){
 return <section className={styles.rxCard} data-min={min} aria-labelledby={id} {...data}>
  <div className={styles.rxBetween}><h2 id={id}>{title}</h2>{acts&&<div className={styles.rxActs}>{acts}</div>}</div>
  {children}
 </section>;
}
function Chart({title,sub,children}:{title:string;sub:string;children:ReactNode}){
 return <section className={styles.rxCard}><h2>{title}</h2><small>{sub}</small>{children}</section>;
}
function Problem({text,retry,t}:{text:string;retry?:()=>void;t:T}){
 return <p className={styles.rxG} role="status">{text}{retry&&<> · <button type="button" className={styles.rxRetry} onClick={retry}>{t.retry}</button></>}</p>;
}
function Empty({icon:I,title}:{icon:LucideIcon;title:string}){
 return <div className={styles.rxEmpty}><I aria-hidden="true"/><b>{title}</b></div>;
}
/** A drawn action with no service behind it yet: kept in its drawn place, switched off, and it says so. */
function NotYet({icon:I,label,t,data,primary}:{icon:LucideIcon;label:string;t:T;data:string;primary?:boolean}){
 return <button type="button" className={primary?"button-primary":"button-secondary"} disabled title={t.notYet} data-reception-action={data} data-not-available>
  <I aria-hidden="true"/><span>{label}</span><span className="visually-hidden"> ({t.notYet})</span></button>;
}
function Who({name,sub}:{name:string;sub:string}){
 return <div className={styles.rxWho}><span className={styles.rxAv} aria-hidden="true">{initials(name)||"—"}</span><span><b>{name}</b><small>{sub}</small></span></div>;
}
function Pill({tone,children}:{tone:"ok"|"warn"|"urg";children:ReactNode}){
 return <span className={styles.rxPill} data-tone={tone}>{children}</span>;
}
function Line({title,sub,right,href,onOpen}:{title:string;sub:string;right:ReactNode;href?:string;onOpen?:()=>void}){
 const body=<><span>{title}<small>{sub}</small></span><b>{right}</b></>;
 if(href)return <Link href={href} className={styles.rxLine} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>;
 if(onOpen)return <button type="button" className={styles.rxLine} onClick={onOpen}>{body}</button>;
 return <div className={styles.rxLine}>{body}</div>;
}
function ActionLink({href,icon:I,data,children}:{href?:string;icon:LucideIcon;data:string;children:ReactNode}){
 if(!href)return <button type="button" className="button-secondary" disabled data-reception-action={data}><I aria-hidden="true"/><span>{children}</span></button>;
 return <Link href={href} className="button-secondary" data-reception-action={data} onClick={e=>workspaceNavigationIntent(e,href)}><I aria-hidden="true"/><span>{children}</span></Link>;
}
/** One count tile as drawn (kpis()): round icon, label over the number over a note. An unknown count shows "—" and why, never 0. */
function Kpi({n,tone,icon:I,label,value,sub,why,href,onOpen}:{n:number;tone?:"ok"|"warn";icon:LucideIcon;label:string;value:number|null;sub:string;why:string;href?:string;onOpen?:()=>void}){
 const body=<><span className={styles.rxKpiIcon}><I aria-hidden="true"/></span>
  <span className={styles.rxKpiText}><small>{label}</small><b>{value===null?"—":value}</b><small>{value===null?why:sub}</small></span></>;
 const p={className:styles.rxKpi,"data-tone":tone,"data-reception-count":n};
 return <li className={styles.rxKpiSlot}>{href?<Link href={href} {...p} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>
  :onOpen?<button type="button" {...p} onClick={onOpen}>{body}</button>:<div {...p}>{body}</div>}</li>;
}
function Columns({rows,label}:{rows:[string,number][];label:string}){
 const m=Math.max(1,...rows.map(x=>x[1]));
 return <div className={styles.rxCols} role="img" aria-label={label+": "+rows.map(x=>x.join(" ")).join(", ")}>{rows.map(([n,v],k)=><div key={n} data-now={k===rows.length-1||undefined}>
  <em>{v||""}</em><i><b style={{height:Math.round(v/m*100)+"%"} as CSSProperties}/></i><span>{n}</span></div>)}</div>;
}
const PALETTE=["var(--navy)","var(--chart-steel-blue)","var(--chart-sky)","var(--success)","var(--warning)","var(--control-border)"];
function Donut({rows,label,t}:{rows:[string,number][];label:string;t:T}){
 const total=rows.reduce((s,x)=>s+x[1],0);
 if(!total)return <Empty icon={PieChart} title={t.nothing}/>;
 let at=0;const stops=rows.map(([,v],k)=>{const a=at;at+=v/total*100;return `${PALETTE[k%6]} ${a}% ${at}%`;}).join(",");
 return <div className={styles.rxDonut}><div className={styles.rxRing} style={{background:`conic-gradient(${stops})`}} role="img" aria-label={label+": "+rows.map(x=>x.join(" ")).join(", ")}><div><b>{total}</b><small>{t.total}</small></div></div>
  <ul>{rows.map(([n,v],k)=><li key={n}><i style={{background:PALETTE[k%6]}}/><span>{n}</span><b>{v}</b><em>{Math.round(v/total*100)}%</em></li>)}</ul></div>;
}
function HBars({rows,t}:{rows:[string,number][];t:T}){
 const m=Math.max(1,...rows.map(x=>x[1]));
 if(!rows.length)return <p className={styles.rxG}>{t.nothing}</p>;
 return <>{rows.map(([n,v],k)=><div key={n+k} className={styles.rxBar2}><span>{n}</span><i><b style={{width:Math.round(v/m*100)+"%"}}/></i><em>{v}</em></div>)}</>;
}

function placeWords(t:T,place:{block?:string|null;floor?:string|null;door?:string|null}|null|undefined){
 return [place?.block?t.block+" "+place.block:null,place?.floor?t.floor+" "+place.floor:null,place?.door?t.door+" "+place.door:null].filter(Boolean).join(" · ");
}
function PointLine({point:p,lang,onOpen}:{point:Point;lang:Lang;onOpen:()=>void}){
 const t=TEXT[lang];
 const where=placeWords(t,usePointPlace(p.pointId,p.revision));
 return <Line title={lang==="fr"?p.nameFr:p.nameEn} sub={where||p.department} onOpen={onOpen}
  right={<>{p.active&&<ExternalLink className={styles.rxLineIcon} aria-hidden="true"/>}<Pill tone={p.active?"ok":"urg"}>{p.active?t.open:t.closed}</Pill></>}/>;
}
/** The check-in points page as drawn (points()): search, Open/Closed chips, one row per point with its place, staff and state. Reception only
 *  reads: each row opens the point's waiting room screen and its patient phone page. Creating and editing points stay with the administrator. */
function PointsList({state,retry,lang,onOpen}:{state:PointsState;retry:()=>Promise<void>;lang:Lang;onOpen:(p:Point)=>void}){
 const t=TEXT[lang];
 const [q,setQ]=useState(""),[chip,setChip]=useState<"all"|"open"|"closed">("all");
 if(state.kind!=="ready")return <section className={styles.rxCard}><Problem text={state.kind==="loading"?t.loading:state.kind==="failed"?t.failed:t.denied} retry={state.kind==="failed"?()=>void retry():undefined} t={t}/></section>;
 const all=state.points;
 const found=all.filter(p=>!q||[p.nameEn,p.nameFr,p.department,p.code,...(p.staff??[]).map(s=>s.displayName)].join(" ").toLowerCase().includes(q.toLowerCase()));
 const n=(c:typeof chip)=>c==="all"?found.length:found.filter(p=>p.active===(c==="open")).length;
 const shown=chip==="all"?found:found.filter(p=>p.active===(chip==="open"));
 return <div className={styles.rxCard+" "+styles.rxList} data-reception-points-page>
  <div className={styles.rxBar}><label className={styles.rxSearch}><Search aria-hidden="true"/><input value={q} onChange={e=>setQ(e.target.value)} placeholder={t.search} aria-label={t.searchLabel} autoComplete="off"/></label>
   <span className={styles.rxCount}>{shown.length} {t.of} {all.length}</span></div>
  <div className={styles.rxChips}>{(["all","open","closed"] as const).map(c=><button key={c} type="button" aria-pressed={chip===c} onClick={()=>setChip(c)}>{c==="all"?t.all:c==="open"?t.open:t.closed}<em>{n(c)}</em></button>)}</div>
  {shown.length===0?<div className={styles.rxEmpty}><Search aria-hidden="true"/><b>{all.length?t.noMatch:t.noPoints}</b>{all.length>0&&<span>{t.changeSearch}</span>}</div>
   :<div className={styles.rxTbWrap}><table className={"list-rows "+styles.rxTb}><thead><tr><th>{t.point}</th><th>{t.place}</th><th>{t.doctorNurse}</th><th>{t.state}</th><th>{t.action}</th></tr></thead>
    <tbody>{shown.map(p=><PointRow key={p.pointId} point={p} lang={lang} onOpen={()=>onOpen(p)}/>)}</tbody></table></div>}
 </div>;
}
/** The point's waiting room screen (/queue-display?point=<id>) and its patient phone page (/check-in?point=<QR token>). */
export function pointLinks(p:Pick<Point,"pointId"|"qrToken">,lang:Lang){
 const token=p.qrToken&&/^[A-Za-z0-9_-]{43}$/.test(p.qrToken)?p.qrToken:null;
 return {screen:"/queue-display?point="+encodeURIComponent(p.pointId)+"&lang="+lang,phone:token?"/check-in?point="+token+"&lang="+lang:null};
}
function PointRow({point:p,lang,onOpen}:{point:Point;lang:Lang;onOpen:()=>void}){
 const t=TEXT[lang];
 const where=placeWords(t,usePointPlace(p.pointId,p.revision));
 const doctors=(p.staff??[]).filter(s=>s.role==="DOCTOR").map(s=>s.displayName),others=(p.staff??[]).filter(s=>s.role!=="DOCTOR").map(s=>s.displayName);
 const {screen,phone}=pointLinks(p,lang);
 return <tr data-point={p.pointId}>
  <td data-label={t.point}><button type="button" className={styles.rxRowOpen} onClick={onOpen}><b>{lang==="fr"?p.nameFr:p.nameEn}</b></button><small className={styles.rxSmall}>{[lang==="fr"?p.nameEn:p.nameFr,p.department].filter(Boolean).join(" · ")}</small></td>
  <td data-label={t.place}>{where||t.notSet}</td>
  <td data-label={t.doctorNurse}>{doctors.length?<><b>{doctors.join(", ")}</b><small className={styles.rxSmall}>{others.join(", ")||t.noStaff}</small></>:<Pill tone="warn">{t.noDoctor}</Pill>}</td>
  <td data-label={t.state}><Pill tone={p.active?"ok":"urg"}>{p.active?t.open:t.closed}</Pill></td>
  <td data-label={t.action}><div className={styles.rxRowActs}>
   <a className="button-primary" href={screen} target="_blank" rel="noopener" data-point-screen><Tv aria-hidden="true"/><span>{t.screen}</span></a>
   {phone?<a className="button-secondary" href={phone} target="_blank" rel="noopener" data-point-phone><Smartphone aria-hidden="true"/><span>{t.phone}</span></a>
    :<button type="button" className="button-secondary" disabled title={t.noQr}><Smartphone aria-hidden="true"/><span>{t.phone}</span></button>}
  </div></td>
 </tr>;
}
/** A check-in point's details: department, place, state and the staff at the point, with its two screens. */
function PointDialog({point:p,lang,onClose}:{point:Point;lang:Lang;onClose:()=>void}){
 const t=TEXT[lang];
 const where=placeWords(t,usePointPlace(p.pointId,p.revision));
 const {screen,phone}=pointLinks(p,lang);
 const rows:[string,string][]=[[t.department,p.department||t.notSet],[t.place,where||t.notSet],[t.state,p.active?t.open:t.closed],
  [t.staff,p.staff?.length?p.staff.map(s=>s.displayName).join(", "):t.noStaff]];
 return <InFrontDialog open onClose={onClose} title={lang==="fr"?p.nameFr:p.nameEn} size="simple" lang={lang} initialFocus="close">
  <dl className={styles.rxFacts}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
  <div className={styles.rxRowActs}><a className="button-secondary" href={screen} target="_blank" rel="noopener"><Tv aria-hidden="true"/><span>{t.screen}</span></a>
   {phone&&<a className="button-secondary" href={phone} target="_blank" rel="noopener"><Smartphone aria-hidden="true"/><span>{t.phone}</span></a>}</div>
 </InFrontDialog>;
}

function refusal(t:T,r:{status:number;error:string}){
 return r.error==="stale_revision"?t.stale:r.error==="already_arrived"?t.already:r.error==="point_inactive"?t.inactive:r.status===404?t.scope:r.status===403?t.forbidden:t.unknown;
}
/** Confirm identity: the arrivals desk's own command (identify with the ticket's revision); the server checks permission and scope. */
function IdentifyDialog({arrival:a,lang,onClose,onDone}:{arrival:Arrival;lang:Lang;onClose:()=>void;onDone:()=>Promise<void>}){
 const t=TEXT[lang];
 const [patient,setPatient]=useState(""),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const first=useRef<HTMLButtonElement>(null);
 async function run(){
  if(!patient){setError(t.choose);return;}
  setBusy(true);setError("");
  const r=await call("/"+a.arrivalId+"/identify",{expectedRevision:a.revision,patientId:patient});
  setBusy(false);
  if(r.ok){await onDone();onClose();return;}
  if(r.error==="stale_revision"){setError(t.stale);await onDone();return;}
  setError(refusal(t,r));
 }
 return <InFrontDialog open onClose={onClose} title={t.identifyTitle+" · "+t.no+" "+a.queueNumber} size="simple" lang={lang} busy={busy} initialFocus={first}
  footer={<><button ref={first} type="button" className="button-secondary" disabled={busy} onClick={onClose}><X className="icon-sm" aria-hidden="true"/>{t.close}</button>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void run()} data-reception-identify><Check className="icon-sm" aria-hidden="true"/>{t.confirmShort}</button></>}>
  <p>{t.identifyBody}</p><p><strong>{a.declaredName||"—"}</strong></p>
  <PatientPicker id={"reception-identify-"+a.arrivalId} lang={lang} label={t.patient} value={patient} onChange={v=>{setPatient(v);setError("");}}/>
  <FormError message={error}/>
 </InFrontDialog>;
}
