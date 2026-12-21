"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {dashboardProfile} from "../../../lib/app-shell/role-nav.mjs";
import {Activity,Calendar,CalendarClock,ChartColumn,ChevronDown,ChevronRight,ChevronsDownUp,ChevronsUpDown,CircleDashed,ClipboardList,Clock,FilePen,FileText,FlaskConical,History,MousePointerClick,NotebookText,Pill,Play,RefreshCw,Scissors,Search,Send,Siren,Stethoscope,TriangleAlert,User,Users,ArrowLeftRight,ArrowRight,X,Bell,type LucideIcon} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {moduleLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile,showTime} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {DOCTOR_TEXT,LIMITS,parseQueue,attentionItems,consultationToResume,criticalResults,navigable,nextToAttend,queueCounts,resultsToReview,shortRef,acuityCounts,
 type Acuity,type MyPatient,type QueueTicket,type Result,type SourceId,type Stay} from "../../../lib/dashboards/doctor.mjs";
import {CriticalAlert,CriticalAlerts,Badge,StateMessage,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
import {HOME_TEXT,HomeFailed,HomeRetry,HomeSkeleton} from "../../app-shell/RoleDashboard";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {frenchRoleTitle} from "../../../lib/app-shell/role-titles-fr.mjs";
import {facilityDay} from "../../../lib/facility-format";
import {CLINICAL_WORKSPACE_ROUTE,clinicalWorkspaceSessionBoundary,handoffQueueWorkspace} from "../../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {newIntentKey} from "../../../lib/clinical-bff";
import {postQueueAction} from "../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand} from "../../../lib/consultation/queue-commands.mjs";
import {queueNumberText,rowIdentified} from "../../../lib/consultation/patient-summary.mjs";
import {returnedWords,useReturnedWork} from "./ReturnedWork";
import {useDoctorData,type DoctorData,type Loaded} from "./useDoctorData";
import {ConsultationQueue,type QueueRead} from "../../triage/ConsultationQueue";
import {Dw2} from "../../drawn/Dw2";
import styles from "./doctor.module.css";
import {Card as DrawnCard,Btn as DrawnBtn} from "./drawn/Kit";
import {setAllergyContext} from "../../allergies/allergy-context";
import type {EncounterContext} from "../../encounters/encounter-context";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {plainCode} from "../../../lib/dashboards/plain-code";
// total-doctor-pages (home re-copy): the follow-ups of today (scheduling waitlist, the same read as the drawn Follow-ups page) and the names.
import {useJsonRead} from "./DrawnMore";
import {OWN_ACTIVITY_URL,activityWords,parseOwnActivity,type ActivityItem} from "../../../lib/clinical/own-activity";
import {parseWaitlist,type Wait} from "./drawn/DoctorFollowUps";
import {usePatientIdentities,patientLabel} from "../../shared-pickers/pickers";

export type Lang="en"|"fr";
export type T=Record<string,string>;
export const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
export const fill=(text:string,n:number|string)=>text.replace("{n}",String(n));
export const clock=(iso:string|null)=>{if(!iso)return "—";const s=showTime(iso);return s.slice(s.indexOf(" ")+1)||s;};
export const stayText=(t:T,stay:Stay|null)=>stay?fill(stay.unit==="h"?t.h:t.d,stay.value):"—";
/** Waiting time from an instant, for result and note rows. */
export const waited=(t:T,iso:string|null,now:Date)=>{if(!iso)return "—";const ms=now.getTime()-Date.parse(iso);if(!(ms>=0))return "—";const h=Math.floor(ms/3600000);return h<24?fill(t.h,h):fill(t.d,Math.floor(h/24));};

/** A link to another screen. With a patient it is a PatientTaskLink: the patient, visit, order or triage case travel in memory and the
 * destination opens on that patient without asking again; only non-identifying keys (ward, tab) stay in the address. */
export function ScreenLink({screen,children,className,context,patientId,caseId,orderId,wardId,tab}:{screen:string;children:ReactNode;className?:string;context?:EncounterContext;patientId?:string;caseId?:string;orderId?:string;wardId?:string;tab?:string}){
 const base=routes.get(screen);
 if(!base)return <>{children}</>;
 const pid=context?.patient??patientId;
 const query={...(wardId?{ward:wardId}:{}),...(tab?{tab}:{})};
 if(pid)return <PatientTaskLink screen={screen} className={className} patient={pid} encounter={context?.encounter} order={orderId} triageCase={caseId} query={query}>{children}</PatientTaskLink>;
 const params=new URLSearchParams(query);
 const href=params.size?`${base}?${params.toString()}`:base;
 return <Link className={className} href={href} onClick={e=>workspaceNavigationIntent(e,base)}>{children}</Link>;
}

/** Panel state for one or more reads: loading until any answers; ready when any read has rows. */
export function combined(phases:Loaded[]):Loaded{
 const on=phases.filter(p=>p!=="off");
 if(!on.length)return "off";
 if(on.includes("ready"))return "ready";
 if(on.includes("loading"))return "loading";
 if(on.every(p=>p==="empty"))return "empty";
 return on.includes("unavailable")?"unavailable":on.includes("login")?"login":on.includes("empty")?"empty":"denied";
}
/** A list that is not showing rows: a failed read says so and offers "Try again" in its own panel; it never reads as empty. */
export function stateOf(phase:Loaded,t:T,retry?:ReactNode):StateProps|undefined{
 if(phase==="ready"||phase==="off")return undefined;
 return phase==="unavailable"?{kind:phase,message:t.unavailable,action:retry}:{kind:phase,message:t[phase]};
}

export function PatientCell({id,data,t,screen,encounter,caseId,orderId,wardId,tab}:{id:string|null;data:DoctorData;t:T;screen:string;encounter?:string;caseId?:string;orderId?:string;wardId?:string;tab?:string}){
 if(!id)return <span className={styles.muted}>{t.nameUnavailable}</span>;
 const n=data.names[id],name=typeof n==="object"?n.name:null;
 return <span className={styles.patient}>
  <ScreenLink screen={screen} className={styles.patientName} context={encounter?{patient:id,encounter}:undefined} patientId={id} caseId={caseId} orderId={orderId} wardId={wardId} tab={tab}>{name??t.ref+" "+shortRef(id)}</ScreenLink>
  {name&&<span className={styles.ref}>{t.ref} {shortRef(id)}</span>}
  {/* A refused or failed name read is said plainly; the reference alone must not look like a patient without a name. */}
  {(n==="denied"||n==="unavailable")&&<span className={styles.muted}>{t.nameUnavailable}</span>}
  {typeof n==="object"&&n.provisional&&<Badge tone="warning">{t.provisional}</Badge>}
 </span>;
}

/** The allergy status of a patient is also the way in to the allergy screens: the doctor who finds an allergy opens the patient's list and records it there. */
function AllergyLink({patient,t,children}:{patient:string;t:T;children:ReactNode}){
 const href=routes.get("M07-S01");
 if(!href)return <>{children}</>;
 return <Link href={href} title={t.allergyOpen} aria-label={t.allergyOpen} onClick={e=>{setAllergyContext({patient});workspaceNavigationIntent(e,href);}}>{children}</Link>;
}

export function Flags({p,data,t}:{p:MyPatient;data:DoctorData;t:T}){
 const a=data.allergies[p.patientId];
 const alerts=(data.data.alerts??[]).filter(x=>x.patientId===p.patientId&&!x.acknowledged);
 const crit=alerts.some(x=>x.kind==="CRITICAL");
 return <span className={styles.flags}>
  <AllergyLink patient={p.patientId} t={t}>{data.allergiesConnected?(a===undefined?<span className={styles.muted}>{data.settled?t.allergyUnknown:t.loading}</span>
   :typeof a==="object"?(a.state==="present"?<Badge tone={a.high?"urgent":"warning"}>{a.high?t.allergyHigh:t.allergy}{a.count>1?" ×"+a.count:""}</Badge>
    :a.state==="not-assessed"?<Badge tone="warning">{t.notAssessed}</Badge>:<Badge tone="good">{t.nka}</Badge>)
   :<span className={styles.muted}>{t.allergyUnknown}</span>):<span className={styles.muted}>{t.allergy}: {t.notConnected}</span>}</AllergyLink>
  {alerts.length>0&&<Badge tone={crit?"urgent":"warning"}>{crit?t.critical+" · ":""}{t.alert}</Badge>}
 </span>;
}

function More({count,shown,t,screen}:{count:number;shown:number;t:T;screen:string}){
 if(count<=shown)return null;
 return <p className={styles.more}><ScreenLink screen={screen}>{fill(t.more,count-shown)}</ScreenLink></p>;
}

export function ListPanel<Row>({id,title,hint,icon,screen,phase,rows,columns,rowKey,rowTone,t,span=4,caption,expanded=false,onToggleExpand,lang="en",filterActive=false,onClearFilter,onRetry}:{
 id:string;title:string;hint:string;icon:typeof Users;screen:string;phase:Loaded;rows:Row[];columns:Column<Row>[];rowKey:(r:Row)=>string;rowTone?:(r:Row)=>Tone|undefined;t:T;span?:4|8;caption?:string;
 expanded?:boolean;onToggleExpand?:()=>void;lang?:Lang;filterActive?:boolean;onClearFilter?:()=>void;onRetry:()=>void;
}){
 if(phase==="off")return null;
 const href=routes.get(screen),shown=expanded?rows:rows.slice(0,LIMITS.rows);
 const tableState=phase==="ready"&&rows.length===0&&filterActive
  ?{kind:"empty" as const,message:lang==="fr"?"Aucun élément ne correspond au filtre actif.":"No items match the active filter.",
    action:onClearFilter?<button type="button" className="sm" onClick={onClearFilter}><X aria-hidden="true"/>{lang==="fr"?"Effacer les filtres":"Clear filters"}</button>:undefined}
  :stateOf(phase,t,<HomeRetry lang={lang} onRetry={onRetry}/>);
 // 18 Dec: a drawing-2 list card (card() with the g4 title, "Open list" as its action, the hint in grey), same states and functions.
 return <div id={"doctor-"+id} className={styles.drawnList} data-span={span}><DrawnCard icon={icon} title={title} id={"doctor-"+id+"-h"}
  actions={href?<DrawnBtn icon={ArrowRight} href={href}>{t.openList}</DrawnBtn>:undefined}>
  <p className="g">{hint}</p>
  <div data-doctor-panel={id} data-phase={phase}>
   {phase==="loading"?<HomeSkeleton lang={lang}/>:<WorklistTable clinical caption={caption??title} columns={columns} rows={shown} rowKey={rowKey} rowTone={rowTone} state={tableState}/>}
   {phase==="ready"&&(onToggleExpand&&(rows.length>LIMITS.rows||expanded)?<div className={styles.expandRow}>
    <button type="button" className="sm" onClick={onToggleExpand} aria-expanded={expanded}>
     {expanded?<ChevronsDownUp aria-hidden="true"/>:<ChevronsUpDown aria-hidden="true"/>}{lang==="fr"?(expanded?`Réduire (${LIMITS.rows})`:`Tout afficher (${rows.length})`):(expanded?`Show top ${LIMITS.rows}`:`Show all (${rows.length})`)}
    </button>
    <More count={rows.length} shown={shown.length} t={t} screen={screen}/>
   </div>:<More count={rows.length} shown={shown.length} t={t} screen={screen}/>)}
  </div>
 </DrawnCard></div>;
}

export const ACTION_ICON={note:FilePen,order:ClipboardList,find:Search,handover:ArrowLeftRight,allergy:TriangleAlert,intake:Siren,assess:Activity,reassess:RefreshCw,surgicalCase:Scissors,readiness:CalendarClock,operation:FilePen,
 referral:Send,prepareReferral:FilePen,handoverReview:ArrowLeftRight,result:FlaskConical} as const;

/** Who is signed in, for the welcome card: the name and, when the staff directory knows them, the job and department. */
export type DoctorWho={name:string|null;job:string|null;department:string|null};
type Attend={kind:"idle"}|{kind:"busy"}|{kind:"said";words:string};

/** The patient in a sentence: the name read from the registry, else the day's queue number, else a neutral phrase. */
function ticketName(ticket:QueueTicket,data:DoctorData,t:T){
 const n=data.names[ticket.patientId],name=data.queueNames?.[ticket.patientId]?.name??(typeof n==="object"?n.name:null),number=queueNumberText(ticket);
 return name??(number?fill(t.queueNumber,number):t.thisPatient);
}

/**
 * The three large actions of the drawing. "Attend next patient" sends the queue's own START command for the first waiting ticket
 * (server order: emergency, acuity, longest wait), with a new command id, exactly as the queue row's "Start consultation" does, then
 * hands the ticket to the chart in memory. "Resume consultation" opens the consultation this clinician started. Nothing is decided here:
 * clinical-core checks the permission, the consultation point and the ticket revision on every command.
 */
function LargeActions({data,lang,t,statuses}:{data:DoctorData;lang:Lang;t:T;statuses:ShellState["statuses"]}){
 const me=useCurrentStaff();
 const queuePhase=data.phases.queue??"off",rows=data.data.queue??[];
 const next=nextToAttend(rows),resume=consultationToResume(rows,me);
 // As on the queue row, Start waits until the patient can be named: the name has been read (or refused), or the day's queue number is there.
 const identified=next?rowIdentified(next,data.queueNames?.[next.patientId]?.loading===true):false;
 const [attend,setAttend]=useState<Attend>({kind:"idle"});
 const sending=useRef(false);
 const [go,setGo]=useState(""),goRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(go){goRef.current?.click();setGo("");}},[go]);
 const findHref=navigable(statuses.M01)?routes.get("M01-S01"):undefined;
 const queueOn=queuePhase!=="off"&&queuePhase!=="denied";
 async function attendNext(){
  if(!next||sending.current)return;
  sending.current=true;setAttend({kind:"busy"});
  const command=queueCommand(next,"START",newIntentKey());
  const outcome=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
  sending.current=false;
  if(outcome.kind==="done"){
   const allowed=handoffQueueWorkspace({patient:next.patientId,encounter:outcome.receipt.encounterId??next.encounterId??"",...(next.triageCaseId?{triageEntryId:next.entryId}:{}),ticketId:next.entryId},clinicalWorkspaceSessionBoundary());
   if(allowed){setAttend({kind:"idle"});setGo(CLINICAL_WORKSPACE_ROUTE);}else setAttend({kind:"said",words:t.handoffFailed});
   data.refresh();return;
  }
  setAttend({kind:"said",words:outcome.kind==="stale"?t.attendStale:outcome.kind==="unreachable"?t.attendNoReply:t.attendRefused});
  data.refresh();
 }
 const nextWords=queuePhase==="loading"?t.queueLoading:queuePhase==="unavailable"||queuePhase==="login"?t.queueFailed:next?t.nextIs.replace("{name}",ticketName(next,data,t)):t.noneWaiting;
 const read=queuePhase==="ready"||queuePhase==="empty";
 const resumeWords=!read?nextWords:resume?ticketName(resume,data,t):t.noneInProgress;
 return <nav aria-label={t.pageActions} data-home-actions data-doctor-actions>
  {go&&<Link ref={goRef} href={go} hidden tabIndex={-1} aria-hidden="true"/>}
  {/* Drawn: three 53px buttons, the play sign, the magnifier and the history clock. Who is next, and whose consultation resumes, is said to
      assistive technology through aria-describedby; the drawing shows no line under the buttons. */}
  <ul className={styles.bigActions}>
   {queueOn&&<li data-slot="attend"><button type="button" className={"btn p "+styles.bigAction} data-primary="true" data-doctor-attend disabled={!next||!identified||queuePhase!=="ready"}
    aria-busy={attend.kind==="busy"||undefined} aria-describedby="doctor-attend-next" onClick={()=>void attendNext()}><Play aria-hidden="true" fill="currentColor"/>{t.attendNext}</button>
    <span id="doctor-attend-next" className="visually-hidden">{nextWords}</span></li>}
   {findHref&&<li data-slot="find"><Link href={findHref} className={"btn "+styles.bigAction} onClick={e=>workspaceNavigationIntent(e,findHref)}><Search aria-hidden="true"/>{t.findPatient}</Link></li>}
   {queueOn&&<li data-slot="resume">{resume?<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={"btn "+styles.bigAction} data-doctor-resume aria-describedby="doctor-resume-who"
     onClick={e=>{const ok=handoffQueueWorkspace({patient:resume.patientId,encounter:resume.encounterId??"",...(resume.triageCaseId?{triageEntryId:resume.entryId}:{}),ticketId:resume.entryId},clinicalWorkspaceSessionBoundary());
      if(!ok){e.preventDefault();setAttend({kind:"said",words:t.handoffFailed});}}}><History aria-hidden="true"/>{t.resume}</Link>
    :<button type="button" className={"btn "+styles.bigAction} data-doctor-resume disabled aria-describedby="doctor-resume-who"><History aria-hidden="true"/>{t.resume}</button>}
    <span id="doctor-resume-who" className="visually-hidden">{resumeWords}</span></li>}
  </ul>
  {/* What the last press did: said once, kept until the next press. */}
  <p className={styles.attendStatus} role="status" data-doctor-attend-status>{attend.kind==="busy"?t.attending:attend.kind==="said"?attend.words:""}</p>
 </nav>;
}

/** The welcome card as drawn (380px): "Welcome back,", the doctor's name, job | department · the day at the hospital. */
function Welcome({who,t,lang,now,timeZone,role,note}:{who?:DoctorWho;t:T;lang:Lang;now:Date;timeZone?:string|null;role?:string;note?:string}){
 const today=facilityDay(now,timeZone);
 const locale=lang==="fr"?"fr-FR":"en-GB";
 const words=today?new Intl.DateTimeFormat(locale,{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date(today+"T00:00:00Z")):"";
 const job=who?.job?(lang==="fr"?frenchRoleTitle(who.job)??who.job:who.job):role;
 const line=[[job,who?.department].filter(Boolean).join(" | "),words].filter(Boolean).join(" · ");
 return <header className={styles.welcome} data-doctor-welcome>
  <span>{t.welcome}</span><strong>{who?.name??"—"}</strong><span className={styles.welcomeLine} suppressHydrationWarning>{line}</span>
  {note&&<span className="visually-hidden" aria-live="polite">{note}</span>}
 </header>;
}

/** The day button of the queue's head as drawn ("Today, 4 Dec 2026", the calendar and the chevron): the native date input laid over the drawn
 * face, so the browser's own picker opens. It moves the day lists (clinic, theatre); the queue itself is always "now" and says so on another day. */
function DayButton({t,lang,now,timeZone,day,onDay}:{t:T;lang:Lang;now:Date;timeZone?:string|null;day?:string|null;onDay:(day:string|null)=>void}){
 const today=facilityDay(now,timeZone);
 if(!today)return null;
 const shown=day??today;
 const short=new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{timeZone:"UTC",day:"numeric",month:"short",year:"numeric"}).format(new Date(shown+"T00:00:00Z"));
 return <label className={styles.dayControl}><Calendar aria-hidden="true"/><small>{t.dayLabel}</small>
  <span aria-hidden="true" suppressHydrationWarning>{shown===today?t.today+", "+short:short}</span><ChevronDown aria-hidden="true"/>
  <input type="date" value={shown} onClick={e=>{try{e.currentTarget.showPicker?.();}catch{/* the browser opens its own picker */}}}
   onChange={e=>{const v=e.target.value;onDay(/^\d{4}-\d{2}-\d{2}$/.test(v)&&v!==today?v:null);}} data-doctor-day/></label>;
}

/** One drawn count tile (button.card): the icon on its pale square, the label above the figure, the chevron at the right. The figure is shown
 * only when the read succeeded; otherwise the tile keeps its size and says why there is no figure. The whole tile opens its list. */
/** The number of expected laboratory results in one read (the service returns {items:[…]}); anything else is not a count. */
export function parseExpectedCount(body:unknown):number|null{
 const items=body&&typeof body==="object"?(body as {items?:unknown}).items:null;
 return Array.isArray(items)?items.length:null;
}
function CountTile({icon:I,label,value,state,none,href,linkLabel}:{icon:LucideIcon;label:string;value?:number;state?:StateProps;none?:string;href?:string;linkLabel:string}){
 return <li className={styles.tile}>
  <span className={styles.tileIcon}><I aria-hidden="true"/></span>
  <span className={styles.tileText}><h3 className={styles.tileLabel}>{label}</h3>{none?<p className={styles.tileNone} data-not-connected="">{none}</p>:state?<StateMessage {...state}/>:<p className={styles.tileValue}>{value}</p>}</span>
  <ChevronRight className={styles.tileChevron} aria-hidden="true"/>
  {href&&<Link className={styles.tileGo} href={href} onClick={e=>{if(!href.startsWith("#"))workspaceNavigationIntent(e,href);}}><span className="visually-hidden">{label}: {linkLabel}</span></Link>}
 </li>;
}

/** A drawn line of the right-hand cards: the patient (the person sign, the name, the reference under it), what it is with its state under it,
 * the chevron. Red when it needs attention now. */
function SideItem({main,sub,side,sideSub,patient}:{main:ReactNode;sub?:ReactNode;side?:ReactNode;sideSub?:ReactNode;patient?:boolean}){
 return <>
  <span className={styles.itemMain}><b>{patient&&<><User className={styles.itemWho} aria-hidden="true"/> </>}{main}</b>{sub&&<small>{sub}</small>}</span>
  <span className={styles.itemSide}>{side}{sideSub&&<small>{sideSub}</small>}</span>
  <ChevronRight className={styles.itemGo} aria-hidden="true"/>
 </>;
}

/** The head of a right-hand card or a chart as drawn: the icon and the title (16px bold navy) and, for the cards, "View all" at the right. */
function CardHead({id,icon:I,title,action}:{id:string;icon:LucideIcon;title:ReactNode;action?:ReactNode}){
 return <div className={styles.cardHead}><h2 id={id}><I aria-hidden="true"/>{title}</h2>{action}</div>;
}
function ViewAll({href,t,onClick,disabledReason}:{href?:string;t:T;onClick?:()=>void;disabledReason?:string}){
 if(href)return <Link href={href} className={"sm "+styles.viewAll} onClick={e=>{if(href.startsWith("#")){onClick?.();}else workspaceNavigationIntent(e,href);}}><ArrowRight aria-hidden="true"/>{t.viewAll}</Link>;
 if(onClick)return <button type="button" className={"sm "+styles.viewAll} onClick={onClick}><ArrowRight aria-hidden="true"/>{t.viewAll}</button>;
 return <button type="button" className={"sm "+styles.viewAll} disabled aria-describedby={disabledReason}><ArrowRight aria-hidden="true"/>{t.viewAll}</button>;
}

/** "Acuity of those waiting" as drawn: the ring (130px, 6-wide strokes from the top) with the number waiting, and the legend beside it. */
function AcuityRing({counts,t}:{counts:Record<Acuity,number>;t:T}){
 const parts:[Acuity,string][]=[["urgent",t.acuityUrgent],["routine",t.acuityRoutine],["unset",t.acuityUnset]];
 const shown=parts.filter(([k])=>k!=="unset"||counts.unset>0),total=counts.urgent+counts.routine+counts.unset;
 if(!total)return <p className={styles.chartNone}>{t.acuityNone}</p>;
 let offset=25;
 return <div className={styles.ring}>
  <svg viewBox="0 0 42 42" width="130" height="130" role="img" aria-label={t.acuityLabel.replace("{list}",shown.map(([k,w])=>w+" "+counts[k]).join(", "))}>
   {shown.map(([k])=>{const v=counts[k]/total*100,c=<circle key={k} className={styles.ringPart} data-acuity={k} r="15.9" cx="21" cy="21" fill="none" strokeWidth="6" strokeDasharray={v+" "+(100-v)} strokeDashoffset={offset}/>;offset-=v;return c;})}
   <text x="21" y="22" textAnchor="middle" fontSize="8" fontWeight="700" className={styles.ringTotal}>{total}</text>
   <text x="21" y="28" textAnchor="middle" fontSize="3.6" className={styles.ringWord}>{t.acuityWaiting}</text>
  </svg>
  <div className={styles.legend}>{shown.map(([k,w])=><div key={k} className={styles.legendRow}><span className={styles.swatch} data-acuity={k}/><span>{w}</span><b>{counts[k]}</b></div>)}</div>
 </div>;
}

/** Words of the drawn home that are not in DOCTOR_TEXT: the short, honest lines a card shows where the drawing has data no API sends yet. */
const HOME_WORDS={
 en:{noCount:"No count yet",followUpsNone:"No follow-up list is connected yet.",hoursNone:"No count of today's patients by hour yet.",
  ordersNone:"No count of today's orders by kind yet.",activityNone:"No activity history is connected yet.",
  activityEmpty:"Nothing recorded by you yet.",activityUnread:"Your recent actions could not be read. This does not mean there are none.",openRecord:"Open record"},
 fr:{noCount:"Pas encore de chiffre",followUpsNone:"Aucune liste de suivis n’est encore connectée.",hoursNone:"Pas encore de compte des patients du jour par heure.",
  ordersNone:"Pas encore de compte des demandes du jour par type.",activityNone:"Aucun historique d’activité n’est encore connecté.",
  activityEmpty:"Rien n’a encore été enregistré par vous.",activityUnread:"Vos actions récentes n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",openRecord:"Ouvrir le dossier"},
} as const;

/** The drawn card's place for data no API sends yet: one short muted line with an open circle, inside the card, never a banner. */
function NotConnected({children}:{children:ReactNode}){
 return <p className={styles.none} data-not-connected=""><CircleDashed aria-hidden="true"/><span>{children}</span></p>;
}

/**
 * Doctor / clinician home ("My work"), exactly as the approved drawing (2-doctor.html, 13 December 2026): the welcome card and the three large
 * actions, the one critical alert, the four count tiles, the patient queue with Needs attention, Results ready and Follow-ups (Today) beside it,
 * the three charts, then Latest activity. Nothing else: the patient lists, the further page actions and the notes to sign the home used to show
 * under the drawing now live on their own pages (My patients on the encounter worklist, Notes to sign on clinical documents; see DoctorWorklists).
 * Rows come only from authorised BFF reads (see lib/dashboards/doctor.mjs); each service re-authorises and scopes them to the clinician's care.
 */
export function DoctorDashboard({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
  const router=useRouter();
  // The emergency physician's My work is the drawn emergency home (10-emergency.html, /workforce/emergency), not the ward doctor's.
  const emergency=dashboardProfile(state.roleProfile)==="R04"&&(!workArea||workArea==="M03");
  useEffect(()=>{if(emergency)router.replace("/workforce/emergency");},[emergency,router]);
  if(emergency)return <section role="status" data-own-home="/workforce/emergency"><p>{lang==="fr"?"Ouverture de votre travail…":"Opening your work…"}</p></section>;
  return <DoctorDashboardDesk state={state} lang={lang} workArea={workArea}/>;
}

function DoctorDashboardDesk({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
 const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;
 const [day,setDay]=useState<string|null>(null);
 const read=useDoctorData(state,day);
 // The queue is read once, by the queue panel; its answer feeds the counts and the large actions (QueueRead -> rows and a phase).
 const [queue,setQueue]=useState<QueueRead|null>(null),[reload,setReload]=useState(0);
 const queuePhase:Loaded=!queue?"loading":queue.state==="ready"?(queue.entries.length?"ready":"empty"):queue.state==="failed"?"unavailable":queue.state==="hidden"?"off":queue.state;
 const data:DoctorData={...read,phases:{...read.phases,queue:queuePhase},data:{...read.data,queue:queue?parseQueue({entries:queue.entries})??[]:undefined},queueNames:queue?.names,queueEntries:queue?.entries,
  refresh:()=>{read.refresh();setReload(n=>n+1);}};
 const directory=useStaffDirectory(),entry=directory.find(state.staffId);
 const who:DoctorWho={name:entry?.displayName?.trim()||state.user,job:entry?.role?.trim()||null,department:entry?.department?.trim()||null};
 return <DoctorDashboardView data={data} state={state} lang={lang} workArea={workArea} who={who} timeZone={profile?.timeZone} day={day} onDay={setDay} onQueueRead={setQueue} queueReload={reload}/>;
}

/** The rendering, separate from the reads so it can be checked with fixed data. */
export function DoctorDashboardView({data,state,lang,workArea,now=new Date(),who,timeZone,day,onDay,onQueueRead,queueReload}:{data:DoctorData;state:ShellState;lang:Lang;workArea?:string;now?:Date;
 who?:DoctorWho;timeZone?:string|null;day?:string|null;onDay?:(day:string|null)=>void;onQueueRead?:(read:QueueRead)=>void;queueReload?:number}){
 const t=DOCTOR_TEXT[lang] as T;
 const w=HOME_WORDS[lang];
 const ph=(id:SourceId)=>data.phases[id]??"off";
 const d=data.data;
 const anyLoading=Object.values(data.phases).includes("loading");
 const critical=criticalResults(d);
 const criticalDown=(["labCritical","imagingResults"] as SourceId[]).some(id=>ph(id)==="unavailable");
 const attention=attentionItems(d);
 const attentionSources:SourceId[]=["alerts","triage","referrals","medication"];
 // A list behind "Needs attention" that failed to load: the panel says so (rule 2.4) and never reads as "nothing urgent".
 // Work another department sent back (pharmacist question, returned or declined order, refused blood): one line here, answered on Orders & prescriptions.
 const returned=useReturnedWork(d.medication);
 const attentionDown=attentionSources.some(id=>ph(id)==="unavailable")||returned.failed;
 const attentionOn=attentionSources.some(id=>ph(id)!=="off")||returned.items.length>0;
 const results=resultsToReview(d);
 const queuePhase=ph("queue"),counts_=queueCounts(d.queue),resultsPhase=combined([ph("labCritical"),ph("labResults"),ph("imagingResults")]);
 const firstCritical=critical[0];
 const nameOf=(id:string)=>{const n=data.names[id];return typeof n==="object"&&n.name?n.name:t.ref+" "+shortRef(id);};
 const criticalName=firstCritical?nameOf(firstCritical.patientId):"";
 const tileState=(phase:Loaded)=>phase==="loading"?{kind:"loading" as const,message:t.loading}:stateOf(phase,t,<HomeRetry lang={lang} onRetry={data.refresh}/>);
 const queueHref="#doctor-queue";
 const resultsScreen=results[0]?.source==="imaging"?"M12-S01":"M11-S08";
 const resultsHref=routes.get(resultsScreen),ordersHref=routes.get("M08-S01");
 // "Awaiting investigations": the laboratory's expected results this doctor ordered or was offered (GET expected-results, lab:order; first page of 50).
 const investigations=useJsonRead<number>("/api/lab/proxy/expected-results",parseExpectedCount);
 // "View all" of Needs attention opens the full list of patients to attend (the encounter worklist's My patients, ?list=needs);
 // "View all" of Follow-ups opens the follow-ups page of the drawn menu. Each only when this session may open it.
 const worklist=navigable(state.statuses.M04)?routes.get("M04-S01"):undefined;
 const needsHref=worklist?worklist+"?list=needs":undefined;
 const followUpsHref=navigable(state.statuses.M02)?routes.get("M02-S04"):undefined;
 // The drawn "Results ready" card shows two lines: the results that are not already the critical alert, else the critical ones.
 const plain=results.filter(r=>!r.critical),readyResults=(plain.length?plain:results).slice(0,2);
 const resultWhat=(r:Result)=>r.critical?(r.source==="imaging"?t.criticalImagingWhat:t.criticalLabWhat)
  :t.verifiedWhat.replace("{what}",r.source==="imaging"?(r.procedure??t.imaging):t.labResult+(r.interpretation?" · "+plainCode(r.interpretation,lang):""));
 // A critical imaging finding is acknowledged by the doctor on M12-S01; M12-S07 is the radiologist's verification queue.
 const resultScreen=(r:Result)=>r.source==="imaging"?"M12-S01":r.critical?"M11-S08":"M11-S09";
 const acuity=acuityCounts(data.queueEntries??d.queue);
 return <Dw2 className={styles.root}><section className={"doc_home "+styles.home} aria-labelledby="my-work" lang={lang} data-role-home data-doctor-dashboard data-work-area={workArea}>
  {/* The drawing has no visible page title: the one h1 still names the page "My work", like its tab and menu entry (UI rules 1.5, 2.1). */}
  <h1 id="my-work" className="visually-hidden">{HOME_TEXT[lang].title}</h1>
  {/* Drawn: the 380px welcome card and, beside it, the three large actions, centred on one line. */}
  <div className={styles.top} data-doctor-top>
   <Welcome who={who??{name:state.user,job:null,department:null}} t={t} lang={lang} now={now} timeZone={timeZone} role={workArea?moduleLabel(workArea,lang):undefined}
    note={data.updatedAt?t.updated.replace("{t}",clock(data.updatedAt.toISOString())):undefined}/>
   <LargeActions data={data} lang={lang} t={t} statuses={state.statuses}/>
  </div>

  {/* One critical alert: unacknowledged critical results. A failed read behind it says so; it never reads as "nothing critical". */}
  {(critical.length>0||criticalDown)&&<div id="doctor-urgent" className={styles.urgent} data-doctor-urgent>
   {criticalDown&&<HomeFailed lang={lang} onRetry={data.refresh}/>}
   {firstCritical&&<CriticalAlerts label={t.urgent}><CriticalAlert id="criticalResults" title={critical.length===1?t.criticalOne:fill(t.criticalMany,critical.length)}
    detail={t.criticalDetail.replace("{name}",criticalName).replace("{what}",firstCritical.source==="imaging"?t.criticalImagingWhat:t.criticalLabWhat)}
    href={routes.get(firstCritical.source==="imaging"?"M12-S01":"M11-S08")} actionLabel={t.reviewResult}/></CriticalAlerts>}
  </div>}

  {/* The four drawn count tiles. "Awaiting investigations" counts the expected laboratory results read from the lab service. */}
  <div id="doctor-counts" data-doctor-counts><ul className={styles.tiles} aria-label={t.counts}>
   {queuePhase!=="off"&&queuePhase!=="denied"&&<CountTile icon={Users} label={t.countWaiting} value={counts_.waiting} state={queuePhase==="ready"||queuePhase==="empty"?undefined:tileState(queuePhase)} href={queueHref} linkLabel={t.openCount}/>}
   {queuePhase!=="off"&&queuePhase!=="denied"&&<CountTile icon={Stethoscope} label={t.countConsulting} value={counts_.inConsultation} state={queuePhase==="ready"||queuePhase==="empty"?undefined:tileState(queuePhase)} href={queueHref} linkLabel={t.openCount}/>}
   {investigations.phase!=="denied"&&<CountTile icon={FlaskConical} label={t.countInvestigations} value={investigations.data??undefined}
    state={investigations.phase==="ready"?undefined:investigations.phase==="reading"?{kind:"loading",message:t.loading}:{kind:"error",message:t.unavailable}} href={ordersHref} linkLabel={t.openCount}/>}
   {resultsPhase!=="off"&&<CountTile icon={FileText} label={t.countResults} value={results.length}
    state={resultsPhase==="ready"||resultsPhase==="empty"?undefined:tileState(resultsPhase)} href={resultsHref} linkLabel={t.openCount}/>}
  </ul></div>

  {/* The queue (two thirds) and, beside it, Needs attention, Results ready and Follow-ups (Today), as drawn. */}
  <div className={styles.main}>
   <div id="doctor-queue" className={styles.queueSlot}><ConsultationQueue lang={lang} onRead={onQueueRead} reload={queueReload} otherDay={Boolean(day)}
    headerAction={onDay?<DayButton t={t} lang={lang} now={now} timeZone={timeZone} day={day} onDay={onDay}/>:undefined}/></div>
   <div className={styles.side}>
    {attentionOn&&<section id="doctor-attention" className={styles.sideCard} data-card="attention" aria-labelledby="doctor-attention-title">
     <CardHead id="doctor-attention-title" icon={Bell} title={t.attention} action={<ViewAll t={t} href={needsHref}/>}/>
     <div className={styles.items} data-doctor-attention>
      {attentionDown&&<HomeFailed lang={lang} onRetry={data.refresh}/>}
      {critical.length+attention.length+returned.items.length>0?<ul>
        {critical.slice(0,2).map(r=><li key={"c"+(r.source??"")+r.id}><ScreenLink screen={resultScreen(r)} className={styles.item+" "+styles.itemUrgent} patientId={r.patientId}>
         <SideItem patient main={nameOf(r.patientId)} sub={t.ref+" "+shortRef(r.patientId)} side={resultWhat(r)} sideSub={t.reviewRequired}/></ScreenLink></li>)}
        {returned.items.length>0&&<li key="returned" data-doctor-returned="">{ordersHref?<Link href={ordersHref} className={styles.item+" "+styles.itemUrgent} onClick={e=>workspaceNavigationIntent(e,ordersHref)}>
         <SideItem main={returnedWords(lang)} side={t.attentionCount.replace("{n}",String(returned.items.length))}/></Link>
         :<span className={styles.item+" "+styles.itemUrgent}><SideItem main={returnedWords(lang)} side={t.attentionCount.replace("{n}",String(returned.items.length))}/></span>}</li>}
        {attention.map(u=>{const href=routes.get(u.target);const body=<SideItem main={t[u.id]} side={t.attentionCount.replace("{n}",String(u.count))}/>;
        return <li key={u.id}>{href?<Link href={href} className={styles.item+" "+styles.itemUrgent} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>:<span className={styles.item+" "+styles.itemUrgent}>{body}</span>}</li>;})}</ul>
       :anyLoading?<HomeSkeleton lang={lang} rows={1}/>:!attentionDown&&<StateMessage kind="empty" message={t.attentionNone}/>}
     </div>
    </section>}
    {resultsPhase!=="off"&&<section id="doctor-results" className={styles.sideCard} data-card="results" aria-labelledby="doctor-results-title">
     <CardHead id="doctor-results-title" icon={FlaskConical} title={t.resultsReady} action={resultsHref?<ViewAll t={t} href={resultsHref}/>:undefined}/>
     <div className={styles.items} data-doctor-panel="results" data-phase={resultsPhase}>
      {resultsPhase==="loading"?<HomeSkeleton lang={lang} rows={1}/>:readyResults.length?<ul>{readyResults.map(r=><li key={(r.source??"")+r.id}>
        <ScreenLink screen={resultScreen(r)} className={styles.item} patientId={r.patientId} orderId={r.source==="lab"&&!r.critical?r.id:undefined}>
         <SideItem patient main={nameOf(r.patientId)} sub={t.ref+" "+shortRef(r.patientId)} side={resultWhat(r)} sideSub={t.waitingFor.replace("{t}",waited(t,r.at,now))}/>
        </ScreenLink></li>)}</ul>
       :<StateMessage {...(stateOf(resultsPhase,t,<HomeRetry lang={lang} onRetry={data.refresh}/>)??{kind:"empty" as const,message:t.empty})}/>}
     </div>
    </section>}
    <section id="doctor-followups" className={styles.sideCard} data-card="followups" aria-labelledby="doctor-followups-title">
     <CardHead id="doctor-followups-title" icon={Calendar} title={<span className={styles.titleText}>{t.followUpsTitle} <span className={styles.titleWhen}>{t.followUpsWhen}</span></span>} action={<ViewAll t={t} href={followUpsHref}/>}/>
     <FollowUpsToday lang={lang} t={t} timeZone={timeZone} now={now}/>
    </section>
   </div>
  </div>

  {/* The three drawn charts under the queue. Only the acuity of those waiting has a read behind it (the queue); the other two say so in one line. */}
  <div className={styles.charts} data-doctor-charts>
   <section className={styles.chartCard} aria-labelledby="doctor-chart-hours" data-chart="hours" data-phase={ph("clinic")}>
    <CardHead id="doctor-chart-hours" icon={ChartColumn} title={t.chartHours}/>
    {ph("clinic")==="ready"||ph("clinic")==="empty"?<HourColumns lang={lang} starts={(d.clinic??[]).filter(a=>a.status!=="CANCELLED").map(a=>a.startsAt)} timeZone={timeZone}/>
     :ph("clinic")==="loading"?<HomeSkeleton lang={lang} rows={1}/>:<NotConnected>{w.hoursNone}</NotConnected>}
   </section>
   {queuePhase!=="off"&&queuePhase!=="denied"&&<section className={styles.chartCard} aria-labelledby="doctor-chart-acuity" data-chart="acuity" data-phase={queuePhase}>
    <CardHead id="doctor-chart-acuity" icon={TriangleAlert} title={t.chartAcuity}/>
    {queuePhase==="ready"||queuePhase==="empty"?<AcuityRing counts={acuity} t={t}/>:queuePhase==="loading"?<HomeSkeleton lang={lang} rows={1}/>:<StateMessage {...(tileState(queuePhase)??{kind:"unavailable" as const,message:t.unavailable})}/>}
   </section>}
   <section className={styles.chartCard} aria-labelledby="doctor-chart-orders" data-chart="orders" data-phase="not-connected">
    <CardHead id="doctor-chart-orders" icon={Pill} title={t.chartOrders}/>
    {/* The drawn rows (Prescriptions, Laboratory, Imaging, Blood) with an empty bar and "—": no service counts today's orders by kind yet. */}
    {ORDER_KINDS[lang].map(k=><div key={k} className={styles.hbar}><span>{k}</span><span className={styles.hbarTrack}/><b aria-hidden="true">—</b></div>)}
    <NotConnected>{w.ordersNone}</NotConnected>
   </section>
  </div>

  {/* Latest activity, as drawn: the time, what happened, the patient and "Open record", from the doctor's own audited actions (V614). */}
  <LatestActivity lang={lang} t={t} w={w}/>
  {/* The drawing's closing line, without its "Design concept · Synthetic data" note (not true of a hospital system). */}
  {routes.get("G-S05")&&<a className={styles.allFlows} href={routes.get("G-S05")} data-doctor-all-workflows>{lang==="fr"?"Tous les parcours":"All workflows"}</a>}
  <p className={styles.footer}>MEDICURIA · {lang==="fr"?"Système d’information hospitalier intégré (IHIS)":"Integrated Hospital Information System (IHIS)"}</p>
 </section></Dw2>;
}

const ORDER_KINDS={en:["Prescriptions","Laboratory","Imaging","Blood"],fr:["Prescriptions","Laboratoire","Imagerie","Sang"]} as const;

/** "Patients by hour today" as drawn: one column per hour with patients booked (today's clinic appointments, the home's own M02 read),
 * the figure over a bar up to 110px, the hour under it; the tallest bar navy, the others chart blue. Heights are SVG sizes, not styles. */
function HourColumns({lang,starts,timeZone}:{lang:Lang;starts:readonly string[];timeZone?:string|null}){
 const hourOf=(iso:string)=>Number(new Intl.DateTimeFormat("en-GB",{hour:"2-digit",hourCycle:"h23",timeZone:timeZone??undefined}).format(new Date(iso)));
 const counts=new Map<number,number>();
 for(const s of starts){const h=hourOf(s);if(Number.isInteger(h))counts.set(h,(counts.get(h)??0)+1);}
 const hours=[...counts.keys()].sort((a,b)=>a-b);
 if(!hours.length)return <p className={styles.chartNone}>{lang==="fr"?"Aucun patient prévu aujourd’hui.":"No patient booked today."}</p>;
 const max=Math.max(...counts.values());
 const label=(lang==="fr"?"Patients par heure : ":"Patients by hour: ")+hours.map(h=>String(h).padStart(2,"0")+"h "+counts.get(h)).join(", ");
 return <div className={styles.hours} role="img" aria-label={label}>{hours.map(h=>{const n=counts.get(h)??0;return <div key={h} className={styles.hourCol} aria-hidden="true">
  <b>{n}</b><span className={styles.hourBar} data-top={n===max||undefined}><svg width="100%" height={Math.max(2,Math.round(n/max*110))} focusable="false"/></span>
  <span className={styles.hourWord}>{String(h).padStart(2,"0")}h</span></div>;})}</div>;
}

/** "Follow-ups (Today)" as drawn: today's follow-ups from the scheduling waitlist (window starting today, still waiting or offered), each a
 * line with the patient, the reason ("—": the waitlist keeps none) and the time, opening the drawn Follow-ups page. */
/** "Latest activity": the caller's own recent actions (server reads only the caller's own audit rows). The drawn table keeps its header and frame. */
function LatestActivity({lang,t,w}:{lang:Lang;t:T;w:(typeof HOME_WORDS)[Lang]}){
 const read=useJsonRead<ActivityItem[]>(OWN_ACTIVITY_URL+"?limit=8",parseOwnActivity);
 const rows=(read.data??[]).slice(0,8);
 const who=usePatientIdentities(rows.map(r=>r.patientId).filter((x):x is string=>!!x));
 return <section className={styles.activity} aria-labelledby="doctor-activity-title" data-doctor-activity data-phase={read.phase==="ready"?(rows.length?"ready":"empty"):read.phase}>
  <CardHead id="doctor-activity-title" icon={History} title={t.activity}/>
  <div className={styles.activityTable}><table className="tb list-rows">
   <thead><tr><th scope="col"><Clock className={styles.thIconBig} aria-hidden="true"/>{t.time}</th><th scope="col"><NotebookText className={styles.thIcon} aria-hidden="true"/>{t.colWhat}</th>
    <th scope="col"><User className={styles.thIconBig} aria-hidden="true"/>{t.patient}</th><th scope="col"><MousePointerClick className={styles.thIcon} aria-hidden="true"/>{t.colAction}</th></tr></thead>
   {rows.length>0&&<tbody>{rows.map((r,i)=><tr key={r.id||i}>
    <td className="tabular">{clock(r.at)}</td><td>{activityWords(r,lang)}</td>
    <td>{r.patientId?patientLabel(who[r.patientId]?{...who[r.patientId],age:null}:undefined,lang):"—"}</td>
    <td data-row-actions="">{r.patientId?<PatientTaskLink screen="M01-S03" patient={r.patientId}>{w.openRecord}</PatientTaskLink>:"—"}</td>
   </tr>)}</tbody>}
  </table></div>
  {read.phase==="reading"&&<HomeSkeleton lang={lang} rows={1}/>}
  {read.phase==="ready"&&rows.length===0&&<StateMessage kind="empty" message={w.activityEmpty}/>}
  {read.phase!=="ready"&&read.phase!=="reading"&&<NotConnected>{w.activityUnread}</NotConnected>}
 </section>;
}

function FollowUpsToday({lang,t,timeZone,now}:{lang:Lang;t:T;timeZone?:string|null;now:Date}){
 const read=useJsonRead<Wait[]>("/api/scheduling/proxy/waitlist/page?limit=100",parseWaitlist);
 const today=facilityDay(now,timeZone);
 const rows=(read.data??[]).filter(x=>(x.status==="WAITING"||x.status==="OFFERED")&&!!x.from&&facilityDay(x.from,timeZone)===today).slice(0,2);
 const who=usePatientIdentities(rows.map(r=>r.patientId).filter((x):x is string=>!!x));
 const href=routes.get("M02-S04");
 const noWhy=lang==="fr"?"Motif non envoyé par la liste d’attente.":"Reason not sent by the waitlist.";
 if(read.phase==="reading")return <div className={styles.items} data-doctor-followups data-phase="loading"><HomeSkeleton lang={lang} rows={1}/></div>;
 if(read.phase!=="ready")return <div className={styles.items} data-doctor-followups data-phase={read.phase}><NotConnected>{lang==="fr"?"Les suivis n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a aucun.":"Follow-ups could not be read. This does not mean there are none."}</NotConnected></div>;
 return <div className={styles.items} data-doctor-followups data-phase="ready">{rows.length?<ul>{rows.map(r=><li key={r.id}>
  {href?<Link href={href} className={styles.item} onClick={e=>workspaceNavigationIntent(e,href)}>
   <SideItem patient main={r.patientId?patientLabel(who[r.patientId]?{...who[r.patientId],age:null}:undefined,lang):"—"} sub={r.patientId?t.ref+" "+shortRef(r.patientId):undefined}
    side={<><span aria-hidden="true">—</span><span className="visually-hidden">{noWhy}</span></>} sideSub={r.from?clock(r.from):undefined}/></Link>:null}</li>)}</ul>
  :<StateMessage kind="empty" message={lang==="fr"?"Aucun suivi aujourd’hui.":"No follow-up today."}/>}</div>;
}
