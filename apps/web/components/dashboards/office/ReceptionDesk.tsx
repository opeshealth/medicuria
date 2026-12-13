"use client";
import {useCallback,useEffect,useRef,useState,type CSSProperties,type ReactNode} from "react";
import Link from "next/link";
import {Banknote,Calendar,Check,ChevronRight,IdCard,QrCode,TriangleAlert,User,UserCheck,UserPlus,Users,X} from "lucide-react";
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

/* Wording of the drawing ("My work", reception), with the French. */
const TEXT={
 en:{welcome:"Welcome back,",receptionist:"Receptionist",reception:"Reception",next:"Next arrival",register:"Register patient",appointments:"Appointments",actions:"Page actions",
  emergency:"Emergency? Send to the emergency room first. Register and pay afterwards.",
  toConfirm:"To confirm",atCashier:"At cashier",waiting:"Waiting",apptsLeft:"Appointments left",counts:"Counts",
  desk:"Waiting at the desk",nobody:"Nobody is waiting.",confirm:"Confirm identity",nextAppts:"Next appointments",noAppts:"No appointment left today.",
  checkIn:"Self check-in",noPoints:"No check-in point has been set up.",open:"Open",closed:"Closed",block:"Block",door:"Door",floor:"Floor",
  SELF:"QR code",GATE:"Desk",TRIAGE:"Triage",loading:"Loading…",denied:"Not available to your role",failed:"Could not be read",retry:"Try again",
  arrivals:"Arrivals",arrivalsNote:"People who scanned a check-in QR code or were given a number at the desk. Give a number to a walk-in, confirm who they are, then they join the queue.",
  identifyTitle:"Confirm who this person is",identifyBody:"Choose the registered patient this ticket belongs to. The ticket keeps its number and joins the queue.",
  patient:"Registered patient *",choose:"Choose the patient.",close:"Close",confirmShort:"Confirm",number:"No.",
  stale:"Someone changed this ticket. The list has been read again.",already:"This patient already holds a ticket at this point today.",inactive:"This point is closed.",
  scope:"This patient is not available to you.",forbidden:"Your role cannot do this.",unknown:"Not confirmed. Try again: nothing is recorded twice.",
  department:"Department",state:"State",place:"Place",notSet:"Not set",staff:"Staff at this point",noStaff:"Nobody assigned"},
 fr:{welcome:"Bon retour,",receptionist:"Réceptionniste",reception:"Accueil",next:"Arrivée suivante",register:"Enregistrer un patient",appointments:"Rendez-vous",actions:"Actions de la page",
  emergency:"Urgence ? Envoyez d’abord aux urgences. Enregistrement et paiement ensuite.",
  toConfirm:"À confirmer",atCashier:"À la caisse",waiting:"En attente",apptsLeft:"Rendez-vous restants",counts:"Compteurs",
  desk:"En attente à l’accueil",nobody:"Personne n’attend.",confirm:"Confirmer l’identité",nextAppts:"Prochains rendez-vous",noAppts:"Plus aucun rendez-vous aujourd’hui.",
  checkIn:"Auto-enregistrement",noPoints:"Aucun point d’enregistrement n’a été créé.",open:"Ouvert",closed:"Fermé",block:"Bloc",door:"Porte",floor:"Étage",
  SELF:"Code QR",GATE:"Accueil",TRIAGE:"Triage",loading:"Chargement…",denied:"Non accessible à votre rôle",failed:"Lecture impossible",retry:"Réessayer",
  arrivals:"Arrivées",arrivalsNote:"Personnes qui ont scanné un code QR d’enregistrement ou reçu un numéro à l’accueil. Donnez un numéro à une personne sans rendez-vous, confirmez son identité, puis elle rejoint la file.",
  identifyTitle:"Confirmer l’identité de cette personne",identifyBody:"Choisissez le patient enregistré à qui appartient ce ticket. Le ticket garde son numéro et rejoint la file.",
  patient:"Patient enregistré *",choose:"Choisissez le patient.",close:"Fermer",confirmShort:"Confirmer",number:"N°",
  stale:"Quelqu’un a modifié ce ticket. La liste a été relue.",already:"Ce patient a déjà un ticket à ce point aujourd’hui.",inactive:"Ce point est fermé.",
  scope:"Ce patient ne vous est pas accessible.",forbidden:"Votre rôle ne permet pas cette action.",unknown:"Non confirmé. Réessayez : rien n’est enregistré deux fois.",
  department:"Service",state:"État",place:"Emplacement",notSet:"Non défini",staff:"Personnel à ce point",noStaff:"Personne n’est affecté"}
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
/** Stages counted as "Waiting": in the queue, or waiting for triage or vital signs. */
const WAITING_STAGES=new Set(["WAITING","AWAITING_TRIAGE","AWAITING_VITALS"]);
/** The reason for the visit the person gave: the first written answer (a yes/no answer is not a reason). */
function reason(a:Arrival,lang:Lang){
 const x=a.answers?.find(v=>v.value&&v.value!=="YES"&&v.value!=="NO");
 return x?(lang==="fr"?x.valueFr:x.valueEn)??x.value:"";
}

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

/**
 * The reception home ("My work") as the owner's drawing: welcome card, three large actions, the emergency rule, four count tiles,
 * the people waiting at the desk with their identity to confirm, the next appointments and the self check-in points.
 * Every figure comes from a real read (arrivals M03, appointment day M02, check-in points M03); a read that is refused or fails says so
 * inside its drawn block, never as zero. The arrivals desk (a number for a walk-in, every ticket of the day) opens from the counts.
 */
export function ReceptionDesk({lang,arrivals,statuses,loaded,now,who,resolvePatientName}:{lang:Lang;arrivals:boolean;statuses?:Statuses;loaded?:Loaded;now?:Date;
 who?:ReceptionWho;resolvePatientName?:(id:string)=>string|null}){
 const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;
 const t=TEXT[lang];
 const {state:day,read}=useArrivals(arrivals);
 const {state:points,load:loadPoints}=usePoints(arrivals);
 const appts=dayAppointments(loaded);
 const [identify,setIdentify]=useState<Arrival|null>(null);
 const [desk,setDesk]=useState(false);
 const [point,setPoint]=useState<Point|null>(null);
 const list=day.kind==="ready"?day.day.arrivals:[];
 const toConfirm=list.filter(a=>a.state==="AWAITING_IDENTITY").sort((a,b)=>a.queueNumber-b.queueNumber);
 const canIdentify=day.kind==="ready"&&day.day.canIdentify;
 const stage=(a:Arrival)=>String(arrivalStage(a));
 const count=(n:number)=>day.kind==="ready"?n:null;
 const why=day.kind==="loading"?t.loading:day.kind==="failed"?t.failed:t.denied;
 const registerHref=navigable(statuses?.M01)?routes.get("M01-S02"):undefined;
 const apptsHref=navigable(statuses?.M02)?routes.get("M02-S01"):undefined;
 const detailHref=navigable(statuses?.M02)?routes.get("M02-S03"):undefined;
 const job=who?.job?(lang==="fr"?frenchRoleTitle(who.job)??who.job:who.job):t.receptionist;
 const line=[[job,who?.department||t.reception].filter(Boolean).join(" | "),dayWords(now??new Date(),lang,profile?.timeZone)].filter(Boolean).join(" · ");
 const apptWhy=appts.phase==="loading"?t.loading:appts.phase==="off"||appts.phase==="denied"?t.denied:t.failed;
 const openDesk=arrivals?()=>setDesk(true):undefined;
 return <div className={styles.rxHome} data-reception-home>
  <div className={styles.rxCanvas}>
   <header className={styles.rxGreet} data-reception-welcome>
    <span className={styles.rxGreetHello}>{t.welcome}</span>
    <b className={styles.rxGreetName}>{who?.name||"—"}</b>
    <span className={styles.rxGreetLine} suppressHydrationWarning>{line}</span>
   </header>

   <nav className={styles.rxActions} aria-label={t.actions} data-home-actions data-reception-actions>
    <button type="button" className={styles.rxBtn+" "+styles.rxP+" "+styles.rxA1} data-reception-next data-primary="true" disabled={!canIdentify||!toConfirm.length}
     onClick={()=>{if(toConfirm[0])setIdentify(toConfirm[0]);}}><UserCheck aria-hidden="true"/>{t.next}</button>
    <ActionLink href={registerHref} className={styles.rxBtn+" "+styles.rxA2} icon={UserPlus} data="register">{t.register}</ActionLink>
    <ActionLink href={apptsHref} className={styles.rxBtn+" "+styles.rxA3} icon={Calendar} data="appointments">{t.appointments}</ActionLink>
   </nav>

   <section className={styles.rxEmergency} aria-label={t.emergency} data-reception-emergency>
    <b className={styles.rxEmergencyText}><TriangleAlert aria-hidden="true"/>{t.emergency}</b>
   </section>

   <ul className={styles.rxTiles} aria-label={t.counts} data-reception-counts>
    <CountTile n={1} icon={UserCheck} label={t.toConfirm} value={count(toConfirm.length)} why={why} onOpen={openDesk}/>
    <CountTile n={2} icon={Banknote} label={t.atCashier} value={count(list.filter(a=>stage(a)==="AWAITING_PAYMENT").length)} why={why} onOpen={openDesk}/>
    <CountTile n={3} icon={Users} label={t.waiting} value={count(list.filter(a=>WAITING_STAGES.has(stage(a))).length)} why={why} onOpen={openDesk}/>
    <CountTile n={4} icon={Calendar} label={t.apptsLeft} value={appts.phase==="ready"?appts.left:null} why={apptWhy} href={apptsHref}/>
   </ul>

   <section className={styles.rxDesk} aria-labelledby="reception-desk-title" data-reception-arrivals={day.kind}>
    <h2 id="reception-desk-title" className={styles.rxH2+" "+styles.rxDeskTitle}><Users aria-hidden="true"/> {t.desk}</h2>
    <div className={styles.rxRows}>
     {day.kind!=="ready"?<p className={styles.rxNote} role="status">{why}{day.kind==="failed"&&<> · <button type="button" className={styles.rxRetry} onClick={()=>void read()}>{t.retry}</button></>}</p>
      :toConfirm.length===0?<p className={styles.rxNote}>{t.nobody}</p>
      :<ul className={styles.rxRowList}>{toConfirm.slice(0,6).map(a=><li key={a.arrivalId} className={styles.rxRow} data-arrival={a.arrivalId}>
       <b className={styles.rxRowNo}>{a.queueNumber}</b>
       <span className={styles.rxRowWho}><b className={styles.rxN}>{a.declaredName||"—"}</b><small className={styles.rxSmall}>{reason(a,lang)}</small></span>
       <span className={styles.rxRowHow}>{t[a.channel]??a.channel} · {showTime(a.recordedAt,{part:"time"})}</span>
       {canIdentify&&<button type="button" className={styles.rxSm+" "+styles.rxP+" "+styles.rxRowBtn} onClick={()=>setIdentify(a)}><IdCard aria-hidden="true"/>{t.confirm}</button>}
      </li>)}</ul>}
    </div>
   </section>

   <section className={styles.rxCard+" "+styles.rxAppts} aria-labelledby="reception-appts-title" data-reception-appointments={appts.phase}>
    <h2 id="reception-appts-title" className={styles.rxH2+" "+styles.rxCardTitle}><Calendar aria-hidden="true"/> {t.nextAppts}</h2>
    {appts.phase!=="ready"?<p className={styles.rxNote+" "+styles.rxCardNote} role="status">{apptWhy}</p>
     :appts.rows.length===0?<p className={styles.rxNote+" "+styles.rxCardNote}>{t.noAppts}</p>
     :<ul className={styles.rxItems}>{appts.rows.slice(0,2).map((r,k)=>{
      const pid=typeof r.patientId==="string"?r.patientId:null;
      const name=(pid&&resolvePatientName?resolvePatientName(pid):null)||"—";
      const href=detailHref&&r.id?`${detailHref}?appointment=${encodeURIComponent(String(r.id))}`:undefined;
      return <li key={String(r.id??k)}><Item tall icon={User} title={name} sub={typeof r.resourceCode==="string"?r.resourceCode:""} right={typeof r.startsAt==="string"?showTime(r.startsAt,{part:"time"}):"—"}
       rightSub={statusText(r.status,lang)} href={href} top={52+k*66}/></li>;})}</ul>}
   </section>

   <section className={styles.rxCard+" "+styles.rxPoints} aria-labelledby="reception-points-title" data-reception-points={points.kind}>
    <h2 id="reception-points-title" className={styles.rxH2+" "+styles.rxCardTitle}><QrCode aria-hidden="true"/> {t.checkIn}</h2>
    {points.kind!=="ready"?<p className={styles.rxNote+" "+styles.rxCardNote} role="status">{points.kind==="loading"?t.loading:points.kind==="failed"?t.failed:t.denied}
      {points.kind==="failed"&&<> · <button type="button" className={styles.rxRetry} onClick={()=>void loadPoints()}>{t.retry}</button></>}</p>
     :points.points.length===0?<p className={styles.rxNote+" "+styles.rxCardNote}>{t.noPoints}</p>
     :<ul className={styles.rxItems+" "+styles.rxPointItems}>{points.points.map((p,k)=><li key={p.pointId}><PointItem point={p} lang={lang} top={52+k*56} onOpen={()=>setPoint(p)}/></li>)}</ul>}
   </section>
  </div>

  {identify&&<IdentifyDialog arrival={identify} lang={lang} onClose={()=>setIdentify(null)} onDone={read}/>}
  <InFrontDialog open={desk} onClose={()=>{setDesk(false);void read();}} title={t.arrivals} description={t.arrivalsNote} size="wide" lang={lang} initialFocus="close">
   {desk&&<div data-reception-desk-dialog><ArrivalDesk lang={lang} titled={false} hideWhenDenied/></div>}
  </InFrontDialog>
  {point&&<PointDialog point={point} lang={lang} onClose={()=>setPoint(null)}/>}
 </div>;
}

function ActionLink({href,className,icon:I,data,children}:{href?:string;className:string;icon:LucideIcon;data:string;children:ReactNode}){
 if(!href)return <button type="button" className={className} disabled data-reception-action={data}><I aria-hidden="true"/>{children}</button>;
 return <Link href={href} className={className} data-reception-action={data} onClick={e=>workspaceNavigationIntent(e,href)}><I aria-hidden="true"/>{children}</Link>;
}

/** One count tile as drawn (stat()): icon tile, label over the number, chevron. An unknown count shows "—" and why, never 0. */
function CountTile({n,icon:I,label,value,why,href,onOpen}:{n:number;icon:LucideIcon;label:string;value:number|null;why:string;href?:string;onOpen?:()=>void}){
 const body=<><span className={styles.rxIco}><I aria-hidden="true"/></span>
  <span className={styles.rxTileText}><span className={styles.rxTileLabel}>{label}</span><b className={styles.rxTileValue}>{value===null?"—":value}</b>
   {value===null&&<span className="visually-hidden">{why}</span>}</span>
  <span className={styles.rxChev} aria-hidden="true"><ChevronRight/></span></>;
 const cls=styles.rxTile+" "+styles["rxT"+n];
 const title=value===null?why:undefined;
 return <li className={styles.rxTileSlot}>{href?<Link href={href} className={cls} title={title} data-reception-count={n} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>
  :onOpen?<button type="button" className={cls} title={title} data-reception-count={n} onClick={onOpen}>{body}</button>
  :<div className={cls} title={title} data-reception-count={n}>{body}</div>}</li>;
}

/** A row of the right-hand cards as drawn (item()): icon, name over detail, two lines on the right, chevron. */
function Item({tall,icon:I,title,sub,right,rightSub,href,onOpen,top}:{tall?:boolean;icon:LucideIcon;title:string;sub:string;right:string;rightSub:string;href?:string;onOpen?:()=>void;top:number}){
 const body=<><span className={styles.rxItemIcon}><I aria-hidden="true"/></span>
  <span className={styles.rxItemMain}><b className={styles.rxN}>{title}</b><small className={styles.rxSmall}>{sub}</small></span>
  <span className={styles.rxItemSide}><span className={styles.rxItemRight}>{right}</span><small className={styles.rxSmall}>{rightSub}</small></span>
  <span className={styles.rxItemChev} aria-hidden="true"><ChevronRight/></span></>;
 const cls=styles.rxItem+" "+(tall?styles.rxItemTall:styles.rxItemShort);
 const style={"--rx-top":top+"px"} as CSSProperties;
 if(href)return <Link href={href} className={cls} style={style} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>;
 if(onOpen)return <button type="button" className={cls} style={style} onClick={onOpen}>{body}</button>;
 return <div className={cls} style={style}>{body}</div>;
}

function PointItem({point:p,lang,top,onOpen}:{point:Point;lang:Lang;top:number;onOpen:()=>void}){
 const t=TEXT[lang];
 const place=usePointPlace(p.pointId,p.revision);
 const where=place?[place.block?t.block+" "+place.block:null,place.door?t.door+" "+place.door:null].filter(Boolean).join(" · "):"";
 return <Item icon={QrCode} title={lang==="fr"?p.nameFr:p.nameEn} sub={where||p.department} right={p.active?t.open:t.closed} rightSub="" onOpen={onOpen} top={top}/>;
}
/** A check-in point's details (the drawing opens its own page): department, place, state and the staff at the point. */
function PointDialog({point:p,lang,onClose}:{point:Point;lang:Lang;onClose:()=>void}){
 const t=TEXT[lang];
 const place=usePointPlace(p.pointId,p.revision);
 const where=[place?.block?t.block+" "+place.block:null,place?.floor?t.floor+" "+place.floor:null,place?.door?t.door+" "+place.door:null].filter(Boolean).join(" · ");
 const rows:[string,string][]=[[t.department,p.department||t.notSet],[t.place,where||t.notSet],[t.state,p.active?t.open:t.closed],
  [t.staff,p.staff?.length?p.staff.map(s=>s.displayName).join(", "):t.noStaff]];
 return <InFrontDialog open onClose={onClose} title={lang==="fr"?p.nameFr:p.nameEn} size="simple" lang={lang} initialFocus="close">
  <dl className={styles.rxFacts}>{rows.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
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
 return <InFrontDialog open onClose={onClose} title={t.identifyTitle+" · "+t.number+" "+a.queueNumber} size="simple" lang={lang} busy={busy} initialFocus={first}
  footer={<><button ref={first} type="button" className="button-secondary" disabled={busy} onClick={onClose}><X className="icon-sm" aria-hidden="true"/>{t.close}</button>
   <button type="button" className="button-primary" disabled={busy} onClick={()=>void run()} data-reception-identify><Check className="icon-sm" aria-hidden="true"/>{t.confirmShort}</button></>}>
  <p>{t.identifyBody}</p><p><strong>{a.declaredName||"—"}</strong></p>
  <PatientPicker id={"reception-identify-"+a.arrivalId} lang={lang} label={t.patient} value={patient} onChange={v=>{setPatient(v);setError("");}}/>
  <FormError message={error}/>
 </InFrontDialog>;
}
