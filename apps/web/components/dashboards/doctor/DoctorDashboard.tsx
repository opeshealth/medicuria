"use client";
/** The doctor's "My work" (2-doctor.html), opened by the role home at /workforce. Draws what useDoctorData read from the queue, results, orders, beds
 * and scheduling. A list that could not be read says so; it is never shown as empty, because an unseen critical result would be missed. */
import {useEffect,useRef,useState,type ReactNode,type Ref} from "react";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {dashboardProfile} from "../../../lib/app-shell/role-nav.mjs";
import {Activity,Calendar,CalendarClock,ChartColumn,ChevronDown,ChevronRight,ChevronsDownUp,ChevronsUpDown,CircleDashed,ClipboardList,Clock,FilePen,FileText,FlaskConical,History,MousePointerClick,NotebookText,Pill,RefreshCw,Scissors,Search,Send,Siren,Stethoscope,TriangleAlert,User,Users,ArrowLeftRight,ArrowRight,X,Bell,type LucideIcon} from "lucide-react";
import {RulesInForceLink} from "../../facility-configuration/FirstDayLink";
import {HomeUrgentAlerts} from "../../notifications/HomeUrgentAlerts";
import catalog from "../../../lib/app-shell/catalog.json";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {moduleLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile,homeTime} from "../../../lib/facility-profile";
import {ofEarlierDay} from "../../../lib/consultation/earlier-day";
import {useHomeRules} from "../../../lib/consultation/home-rules";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {DOCTOR_TEXT,LIMITS,parseQueue,attentionItems,consultationToResume,criticalResults,HOME_LINES,readyOnHome,navigable,nextToAttend,queueCounts,resultsToReview,nameState,shortRef,acuityCounts,parseBloodAsked,
 reportNote,type Acuity,type MyPatient,type QueueTicket,type Result,type SourceId,type Stay} from "../../../lib/dashboards/doctor.mjs";
import {CriticalAlert,CriticalAlerts,Badge,StateMessage,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
import {HOME_TEXT,HomeFailed,HomeRetry,HomeSkeleton} from "../../app-shell/RoleDashboard";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {departmentName,jobTitle} from "../../../lib/service-names";
import {facilityDay} from "../../../lib/facility-format";
import {CLINICAL_WORKSPACE_ROUTE,clinicalWorkspaceSessionBoundary,handoffQueueWorkspace} from "../../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {newIntentKey} from "../../../lib/clinical-bff";
import {isLastConsultPress,newConsultPress,postQueueAction,QUEUE_API,QUEUE_SEND_TIMEOUT_MS} from "../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand,type QueueCommand} from "../../../lib/consultation/queue-commands.mjs";
import {queueNumberText,rowIdentified} from "../../../lib/consultation/patient-summary.mjs";
import {returnedWords,useReturnedWork} from "./ReturnedWork";
import {useDoctorData,type DoctorData,type Loaded} from "./useDoctorData";
import {ConsultationQueue,type Investigations,type QueueRead,type StagePhase} from "../../triage/ConsultationQueue";
import {Dw2} from "../../drawn/Dw2";
import styles from "./doctor.module.css";
import {Card as DrawnCard,Btn as DrawnBtn} from "./drawn/Kit";
import {setAllergyContext} from "../../allergies/allergy-context";
import type {EncounterContext} from "../../encounters/encounter-context";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {useLinkOn} from "../../../lib/app-shell/link-on";
import {plainCode} from "../../../lib/dashboards/plain-code";
// total-doctor-pages (home re-copy): the follow-ups of today (scheduling waitlist, the same read as the drawn Follow-ups page) and the names.
import {useJsonRead} from "./DrawnMore";
import {OWN_ACTIVITY_URL,activityWords,isReading,parseOwnActivity,type ActivityItem} from "../../../lib/clinical/own-activity";
import {parseFollowUps,parseWaitlist,type FollowUp,type Wait} from "./drawn/DoctorFollowUps";
import {myWorkTotalsUrl,parseMyWorkTotals,type MyWorkTotals} from "../../../lib/dashboards/my-work-totals";
import {recordNumber} from "../../../lib/registry/patient-search";
import {handOffResult} from "../../../lib/dashboards/open-result";
import {usePatientIdentities,patientLabel} from "../../shared-pickers/pickers";

export type Lang="en"|"fr";
export type T=Record<string,string>;
export const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
/** "MRN: X" as drawn: the short record number printed on the patient's card (M01). */
const mrn=(id:string,lang:Lang)=>(lang==="fr"?"N° de dossier : ":"MRN: ")+recordNumber(id);
export const fill=(text:string,n:number|string)=>text.replace("{n}",String(n));
export const clock=(iso:string|null)=>{if(!iso)return "—";const s=homeTime(iso);return s.slice(s.indexOf(" ")+1)||s;};
export const stayText=(t:T,stay:Stay|null)=>stay?fill(stay.unit==="h"?t.h:t.d,stay.value):"—";
/** Waiting time from an instant, for result and note rows. */
export const waited=(t:T,iso:string|null,now:Date)=>{if(!iso)return "—";const ms=now.getTime()-Date.parse(iso);if(!(ms>=0))return "—";const h=Math.floor(ms/3600000);return h<24?fill(t.h,h):fill(t.d,Math.floor(h/24));};

/** A link to another screen. With a patient it is a PatientTaskLink: the patient, visit, order or triage case travel in memory and the
 * destination opens on that patient without asking again; only non-identifying keys (ward, tab) stay in the address. */
export function ScreenLink({screen:asked,children,className,context,patientId,caseId,orderId,wardId,tab,resultId}:{screen:string;/** Opens exactly this result (order or request) in the Results inbox. */resultId?:string|null;children:ReactNode;className?:string;context?:EncounterContext;patientId?:string;caseId?:string;orderId?:string;wardId?:string;tab?:string}){
 const on=useLinkOn(asked),inbox=resultId?routes.get("M11-S08"):undefined;
 if(resultId&&inbox)return <Link className={className} href={inbox} data-open-result="" onClick={e=>{workspaceNavigationIntent(e,inbox);handOffResult(resultId);}}>{children}</Link>;
 const screen=asked,base=routes.get(screen);
 if(!base)return <>{children}</>;
 const pid=context?.patient??patientId;
 if(!on)return className?null:<>{children}</>;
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

export function PatientCell({id,data,t,screen,encounter,caseId,orderId,wardId,tab,resultId}:{resultId?:string|null;id:string|null;data:DoctorData;t:T;screen:string;encounter?:string;caseId?:string;orderId?:string;wardId?:string;tab?:string}){
 if(!id)return <span className={styles.muted}>{t.nameUnavailable}</span>;
 const n=data.names[id],name=typeof n==="object"?n.name:null;
 return <span className={styles.patient}>
  <ScreenLink screen={screen} className={styles.patientName} context={encounter?{patient:id,encounter}:undefined} patientId={id} caseId={caseId} orderId={orderId} wardId={wardId} tab={tab} resultId={resultId}>{name??t.ref+" "+shortRef(id)}</ScreenLink>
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
  <AllergyLink patient={p.patientId} t={t}>{data.allergiesConnected?(a===undefined?(data.settled?<Badge tone="warning">{t.allergyUnknown}</Badge>:<span className={styles.muted}>{t.loading}</span>)
   :typeof a==="object"?(a.state==="present"?<Badge tone={a.high?"urgent":"warning"}>{a.high?t.allergyHigh:t.allergy}{a.count>1?" ×"+a.count:""}</Badge>
    :a.state==="not-assessed"?<Badge tone="warning">{t.notAssessed}</Badge>:<Badge tone="good">{t.nka}</Badge>)
   :<Badge tone="warning">{t.allergyUnknown}</Badge>):<Badge tone="warning">{t.allergy}: {t.notConnected}</Badge>}</AllergyLink>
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

/** The ticket as the queue holds it now; null when it is not listed or the queue could not be read. */
async function ticketNow(entryId:string):Promise<QueueTicket|null>{
 try{
  const r=await fetch(QUEUE_API,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:AbortSignal.timeout(QUEUE_SEND_TIMEOUT_MS)});
  return r.status===200?parseQueue(await r.json())?.find(e=>e.entryId===entryId)??null:null;
 }catch{return null;}
}
/**
 * The three large actions of the drawing. "Attend next patient" sends the queue's own START command for the first waiting ticket
 * (server order: emergency, acuity, longest wait), with a new command id, exactly as the queue row's "Start consultation" does, then
 * hands the ticket to the chart in memory. "Resume consultation" opens the consultation this clinician started. Nothing is decided here:
 * clinical-core checks the permission, the consultation point and the ticket revision on every command.
 */
export function LargeActions({data,lang,t,statuses}:{data:DoctorData;lang:Lang;t:T;statuses:ShellState["statuses"]}){
 const me=useCurrentStaff();
 useHomeRules(); // from how many hours on a ticket of an earlier day is passed over
 const queuePhase=data.phases.queue??"off",rows=data.data.queue??[];
 /** A press whose answer was lost. Until it is known, this button stays with that patient and repeats that very command: it never starts the next one. */
 const [lost,setLost]=useState<{command:QueueCommand;ticket:QueueTicket}|null>(null);
 const next=lost?.ticket??nextToAttend(rows,ofEarlierDay),resume=consultationToResume(rows,me);
 // As on the queue row, Start waits until the patient can be named: the name has been read (or refused), or the day's queue number is there.
 const identified=next?rowIdentified(next,data.queueNames?.[next.patientId]?.loading===true):false;
 const [attend,setAttend]=useState<Attend>({kind:"idle"});
 const sending=useRef(false);
 const [go,setGo]=useState(""),goRef=useRef<HTMLAnchorElement>(null);
 useEffect(()=>{if(go){goRef.current?.click();setGo("");}},[go]);
 const live=useRef(true);
 useEffect(()=>{live.current=true;window.addEventListener("medicuria:navigation-intent",newConsultPress);return()=>{live.current=false;window.removeEventListener("medicuria:navigation-intent",newConsultPress);};},[]);
 const findHref=navigable(statuses.M01)?routes.get("M01-S01"):undefined;
 const consultations=routes.get("M05-S01")??CLINICAL_WORKSPACE_ROUTE,queueHref=routes.get("M03-S01")??"#doctor-queue";
 const queueOn=queuePhase!=="off"&&queuePhase!=="denied";
 async function attendNext(){
  if(!next||sending.current)return;
  sending.current=true;setAttend({kind:"busy"});const press=newConsultPress();
  const command=lost?.command??queueCommand(next,"START",newIntentKey());
  const outcome=await sendQueueCommand(command,body=>postQueueAction(command.entryId,body));
  let started=outcome.kind==="done"?{encounterId:outcome.receipt.encounterId}:null;
  // The answer was lost: the queue says whether this very doctor has the patient. On a slow minute it is asked up to four times.
  for(let n=0;n<4&&!started&&outcome.kind==="unreachable"&&me&&live.current;n++){
   if(n)await new Promise(done=>setTimeout(done,2000));
   const now=await ticketNow(next.entryId);
   if(now?.state==="IN_CONSULTATION"&&now.startedBy?.toLowerCase()===me.toLowerCase())started={encounterId:now.encounterId};
  }
  sending.current=false;
  if(!live.current)return; // the doctor went elsewhere meanwhile: nobody is handed to the next page
  setLost(!started&&outcome.kind==="unreachable"?{command,ticket:next}:null);
  if(started){
   // The doctor pressed something else meanwhile: that press wins. This consultation stands under "In consultation" and "Resume" finds it.
   if(!isLastConsultPress(press)){setAttend({kind:"idle"});data.refresh();return;}
   const allowed=handoffQueueWorkspace({patient:next.patientId,encounter:started.encounterId??next.encounterId??"",...(next.triageCaseId?{triageEntryId:next.entryId}:{}),ticketId:next.entryId},clinicalWorkspaceSessionBoundary());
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
   {/* Drawn: with nobody to call, the same navy button opens the Patient queue. It is grey only while the queue is read, and says so. */}
   {queueOn&&!next&&queuePhase!=="loading"&&<li data-slot="attend"><Link href={queueHref} className={"btn p "+styles.bigAction} data-primary="true" data-doctor-attend="queue" aria-describedby="doctor-attend-next" onClick={e=>workspaceNavigationIntent(e,queueHref)}><Stethoscope aria-hidden="true"/>{t.attendNext}</Link>
    <span id="doctor-attend-next" className="visually-hidden">{nextWords}</span></li>}
   {queueOn&&(next||queuePhase==="loading")&&<li data-slot="attend"><button type="button" className={"btn p "+styles.bigAction} data-primary="true" data-doctor-attend disabled={!next||!identified||queuePhase!=="ready"&&!lost}
    aria-busy={attend.kind==="busy"||undefined} aria-describedby="doctor-attend-next" onClick={()=>void attendNext()}><Stethoscope aria-hidden="true"/>{t.attendNext}</button>
    <span id="doctor-attend-next" className="visually-hidden">{nextWords}</span></li>}
   {findHref&&<li data-slot="find"><Link href={findHref} className={"btn "+styles.bigAction} onClick={e=>workspaceNavigationIntent(e,findHref)}><Search aria-hidden="true"/>{t.findPatient}</Link></li>}
   {queueOn&&<li data-slot="resume">{resume?<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={"btn "+styles.bigAction} data-doctor-resume aria-describedby="doctor-resume-who"
     onClick={e=>{newConsultPress();const ok=handoffQueueWorkspace({patient:resume.patientId,encounter:resume.encounterId??"",...(resume.triageCaseId?{triageEntryId:resume.entryId}:{}),ticketId:resume.entryId},clinicalWorkspaceSessionBoundary());
      if(!ok){e.preventDefault();setAttend({kind:"said",words:t.handoffFailed});}}}><History aria-hidden="true"/>{t.resume}</Link>
    /* While the queue is read it is not known whether one is in progress: the button waits, as "Consult next patient" does. */
    :queuePhase==="loading"?<button type="button" className={"btn "+styles.bigAction} data-doctor-resume disabled aria-busy="true" aria-describedby="doctor-resume-who"><History aria-hidden="true"/>{t.resume}</button>
    /* Nothing in progress: the button still opens the Consultations page, where paused and unfinished ones are listed (drawn: never disabled). */
    :<Link href={consultations} className={"btn "+styles.bigAction} data-doctor-resume aria-describedby="doctor-resume-who" onClick={e=>workspaceNavigationIntent(e,consultations)}><History aria-hidden="true"/>{t.resume}</Link>}
    <span id="doctor-resume-who" className="visually-hidden">{resumeWords}</span></li>}
  </ul>
  {/* Consult next patient is off: the reason in plain sight, not only for a screen reader. */}
  {queueOn&&(!next||!identified||queuePhase!=="ready")&&attend.kind==="idle"&&<p className={styles.attendStatus} aria-hidden="true" data-doctor-attend-why>{nextWords}</p>}
  {/* What the last press did: said once, kept until the next press. */}
  <p className={styles.attendStatus} role="status" data-doctor-attend-status>{attend.kind==="busy"?t.attending:attend.kind==="said"?attend.words:""}</p>
 </nav>;
}

/** The welcome card as drawn (380px): "Welcome back,", the doctor's name, job | department · the day at the hospital. */
function Welcome({who,t,lang,now,timeZone,role,note}:{who?:DoctorWho;t:T;lang:Lang;now:Date;timeZone?:string|null;role?:string;note?:string}){
 const today=facilityDay(now,timeZone);
 const locale=lang==="fr"?"fr-FR":"en-GB";
 const words=today?new Intl.DateTimeFormat(locale,{timeZone:"UTC",weekday:"long",day:"numeric",month:"long",year:"numeric"}).format(new Date(today+"T00:00:00Z")):"";
 const job=who?.job?jobTitle(who.job,lang):role;
 const line=[[job,departmentName(who?.department,lang)].filter(Boolean).join(" | "),words].filter(Boolean).join(" · ");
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
 return <label className={styles.dayControl}><Calendar aria-hidden="true"/><span className="visually-hidden">{t.dayLabel}</span>
  <span aria-hidden="true" suppressHydrationWarning>{shown===today?t.today+", "+short:short}</span><ChevronDown aria-hidden="true"/>
  <input type="date" value={shown} onClick={e=>{try{e.currentTarget.showPicker?.();}catch{/* the browser opens its own picker */}}}
   onChange={e=>{const v=e.target.value;onDay(/^\d{4}-\d{2}-\d{2}$/.test(v)&&v!==today?v:null);}} data-doctor-day/></label>;
}

/** One drawn count tile (button.card): the icon on its pale square, the label above the figure, the chevron at the right. The figure is shown
 * only when the read succeeded; otherwise the tile keeps its size and says why there is no figure. The whole tile opens its list. */
function CountTile({icon:I,label,value,state,none,href,linkLabel}:{icon:LucideIcon;label:string;value?:number|string;state?:StateProps;none?:string;href?:string;linkLabel:string}){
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
 en:{noCount:"No count yet",followUpsNone:"No follow-up list is available yet.",hoursNone:"No count of today's patients by hour yet.",
  ordersNone:"Today's orders could not be read. This does not mean there are none.",ordersPart:"Not read: {list}.",ordersEmpty:"Nothing to show yet.",unreviewed:"Unreviewed by you",activityNone:"No activity history is available yet.",
  activityEmpty:"Nothing recorded by you yet.",activityUnread:"Your recent actions could not be read. This does not mean there are none.",openRecord:"Open record"},
 fr:{noCount:"Pas encore de chiffre",followUpsNone:"Aucune liste de suivis n’est encore disponible.",hoursNone:"Pas encore de compte des patients du jour par heure.",
  ordersNone:"Les demandes du jour n’ont pas pu être lues. Cela ne signifie pas qu’il n’y en a aucune.",ordersPart:"Non lu : {list}.",ordersEmpty:"Rien à afficher pour l’instant.",unreviewed:"Non lu par vous",activityNone:"Aucun historique d’activité n’est encore disponible.",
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
  // With the emergency module switched off that page sends back here, so the general desk is shown.
  const emergency=dashboardProfile(state.roleProfile)==="R04"&&state.statuses.M03!=="off"&&(!workArea||workArea==="M03");
  useEffect(()=>{if(emergency)router.replace("/workforce/emergency");},[emergency,router]);
  if(emergency)return <section role="status" data-own-home="/workforce/emergency"><p>{lang==="fr"?"Ouverture de votre travail…":"Opening your work…"}</p></section>;
  return <DoctorDashboardDesk state={state} lang={lang} workArea={workArea}/>;
}

function DoctorDashboardDesk({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
 const profile=useFacilityProfile() as {timeZone?:string|null}|undefined;
 const [day,setDay]=useState<string|null>(null);
 // Opened by the queue's first answer (rows, none, refused or failed): the slow lists wait for it, the queue never waits for them.
 const [first]=useState(()=>{let open=()=>{};const promise=new Promise<void>(go=>{open=go;});return {promise,open};});
 const read=useDoctorData(state,day,"home",first.promise);
 // The queue is read once, by the queue panel; its answer feeds the counts and the large actions (QueueRead -> rows and a phase).
 const [queue,setQueue]=useState<QueueRead|null>(null),[reload,setReload]=useState(0);
 useEffect(()=>{if(queue&&queue.state!=="loading")first.open();},[queue,first]);
 const queuePhase:Loaded=!queue?"loading":queue.state==="ready"?(queue.entries.length?"ready":"empty"):queue.state==="failed"?"unavailable":queue.state==="hidden"?"off":queue.state;
 const data:DoctorData={...read,phases:{...read.phases,queue:queuePhase},data:{...read.data,queue:queue?parseQueue({entries:queue.entries})??[]:undefined},queueNames:queue?.names,queueEntries:queue?.entries,
  refresh:()=>{read.refresh();setReload(n=>n+1);}};
 // Hospital setting m03.doctorHome.showAllWorkflows (off by default, as drawn): until it is read as on, the link is not shown.
 const home=useJsonRead<boolean>("/api/clinical/triage/consultation/queue/home-settings",parseShowAllWorkflows);
 const directory=useStaffDirectory(),entry=directory.find(state.staffId);
 const own=state.person;
 // The same name, job and department as the top bar, read by the server with the session; the staff directory only when that read had no answer.
 const who:DoctorWho={name:own?.name||entry?.displayName?.trim()||state.user,job:own?.title||entry?.role?.trim()||null,department:own?.department||entry?.department?.trim()||null};
 return <DoctorDashboardView data={data} state={state} lang={lang} workArea={workArea} who={who} timeZone={profile?.timeZone} day={day} onDay={setDay} onQueueRead={setQueue} queueReload={reload} investigations={queue?.investigations} showAllWorkflows={home.data===true}/>;
}

function parseShowAllWorkflows(body:unknown):boolean|null{
 const on=body&&typeof body==="object"?(body as {showAllWorkflows?:unknown}).showAllWorkflows:null;
 return typeof on==="boolean"?on:null;
}

/** True when the last visit to the home ended with a critical result on it: its bar then keeps its place while the results are read again. */
let barWasShown=false;
if(typeof window!=="undefined"&&typeof window.addEventListener==="function")window.addEventListener("medicuria:session-reset",()=>{barWasShown=false;});
/** The rendering, separate from the reads so it can be checked with fixed data. */
export function DoctorDashboardView({data,state,lang,workArea,now=new Date(),who,timeZone,day,onDay,onQueueRead,queueReload,investigations={phase:"reading",count:null,partial:false},showAllWorkflows=false}:{data:DoctorData;state:ShellState;lang:Lang;workArea?:string;now?:Date;
 who?:DoctorWho;timeZone?:string|null;day?:string|null;onDay?:(day:string|null)=>void;onQueueRead?:(read:QueueRead)=>void;queueReload?:number;
 /** The patients waiting for a result, counted by the queue panel (the same list as its tab, every page). */investigations?:Investigations;showAllWorkflows?:boolean}){
 const t=DOCTOR_TEXT[lang] as T;
 const w=HOME_WORDS[lang];
 const ph=(id:SourceId)=>data.phases[id]??"off";
 const d=data.data;
 const anyLoading=Object.values(data.phases).includes("loading");
 const critical=criticalResults(d);
 const criticalDown=(["labCritical","imagingResults","imagingCritical"] as SourceId[]).some(id=>ph(id)==="unavailable");
 const criticalReading=(["labCritical","imagingResults","imagingCritical"] as SourceId[]).some(id=>ph(id)==="loading"),hasCritical=critical.length>0;
 useEffect(()=>{if(!criticalReading)barWasShown=hasCritical;},[criticalReading,hasCritical]);
 const attention=attentionItems(d);
 const attentionSources:SourceId[]=["alerts","triage","referrals","medication"];
 // A list behind "Needs attention" that failed to load: the panel says so (rule 2.4) and never reads as "nothing urgent".
 // Work another department sent back (pharmacist question, returned or declined order, refused blood): one line here, answered on Orders & prescriptions.
 // Read once the queue has answered; until then the card says it is still reading.
 const returned=useReturnedWork(d.medication,ph("queue")!=="loading",60_000);
 const attentionDown=attentionSources.some(id=>ph(id)==="unavailable")||returned.failed;
 // Nothing may be called "nothing urgent" while a list is still on its way, or when every list was refused.
 const attentionReading=anyLoading||returned.reading;
 const attentionRefused=attentionSources.every(id=>["off","denied","login"].includes(ph(id)));
 const attentionOn=attentionSources.some(id=>ph(id)!=="off")||returned.items.length>0;
 const results=resultsToReview(d);
 const queuePhase=ph("queue"),counts_=queueCounts(d.queue),resultsPhase=combined([ph("labCritical"),ph("labResults"),ph("imagingResults"),ph("imagingCritical")]);
 const firstCritical=critical[0];
 // A critical result is never headed by a code: the name, or the words that say why there is none yet. The record number stands beside it.
 const nameOf=(id:string)=>{const n=nameState(data.names[id],data.namesConnected);return n.name??(n.state==="reading"?t.nameReading:n.state==="unrecorded"?t.nameUnrecorded:t.nameUnread);};
 // Drawn: "Name (MRN: X) – …".
 const criticalName=firstCritical?nameOf(firstCritical.patientId)+" ("+mrn(firstCritical.patientId,lang)+")":"";
 const tileState=(phase:Loaded)=>phase==="loading"?{kind:"loading" as const,message:t.loading}:stateOf(phase,t,<HomeRetry lang={lang} onRetry={data.refresh}/>);
 const queueHref=routes.get("M03-S01")??"#doctor-queue",consultingHref=routes.get("M05-S01")??"#doctor-queue";
 /* The Results inbox holds laboratory and imaging results together; the imaging list is only for a session that has no inbox. */
 const resultsScreen=!routes.has("M11-S08")&&results[0]?.source==="imaging"?"M12-S01":"M11-S08";
 const resultsHref=routes.get(resultsScreen),ordersHref=routes.get("M08-S01");
 // "View all" of Needs attention opens the full list of patients to attend (the encounter worklist's My patients, ?list=needs);
 // "View all" of Follow-ups opens the follow-ups page of the drawn menu. Each only when this session may open it.
 const worklist=navigable(state.statuses.M04)?routes.get("M04-S01"):undefined;
 const needsHref=resultsHref??(worklist?worklist+"?list=needs":undefined);
 const booking=state.statuses.M02!=="off"; // appointments switched off: no follow-ups card and no chart of booked patients
 const followUpsHref=navigable(state.statuses.M02)?routes.get("M02-S04"):undefined;
 // The drawn "Results ready" card shows two lines: the results that are not already the critical alert, else the critical ones.
 const readyResults=readyOnHome(d);
 // A critical finding is told to the doctor before a second person verified the report, and the line says so.
 const criticalWhat=(r:Result)=>r.source==="imaging"?t.criticalImagingWhat+(reportNote(r,lang)?" · "+reportNote(r,lang):""):t.criticalLabWhat;
 const resultWhat=(r:Result)=>r.critical?criticalWhat(r)
  :t.verifiedWhat.replace("{what}",r.source==="imaging"?(r.procedure??t.imaging):t.labResult+(r.interpretation?" · "+plainCode(r.interpretation,lang):""));
 // A critical imaging finding is acknowledged by the doctor on M12-S01; M12-S07 is the radiologist's verification queue.
 const resultScreen=(r:Result)=>r.source==="imaging"&&!r.notVerified?"M12-S01":r.critical?"M11-S08":"M11-S09";
 /** The rows of the queue's tab "Results ready": every result this home has read. */
 const readyPhase:StagePhase=resultsPhase==="ready"||resultsPhase==="empty"?"ready":resultsPhase==="loading"?"reading":resultsPhase==="login"?"login":resultsPhase==="unavailable"?"failed":"denied";
 const readyRows=results.map(r=>({key:(r.source??"")+r.id,patientId:r.patientId,screen:r.sourceId&&routes.has("M11-S08")?"M11-S08":resultScreen(r),result:routes.has("M11-S08")?r.sourceId:undefined,orderId:r.source==="lab"&&!r.critical?r.id:undefined,what:resultWhat(r),critical:Boolean(r.critical)}));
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
  <RulesInForceLink lang={lang}/>
  {/* Calls for this doctor: a nurse's worry, a critical observation. Critical laboratory results have their own alert below. */}
  <HomeUrgentAlerts lang={lang} href={screenPath("M37-S02")} shownElsewhere={ref=>!!ref&&ref.startsWith("M11_CRITICAL")}/>

  {/* One critical alert: unacknowledged critical results. A failed read behind it says so; it never reads as "nothing critical". */}
  {(critical.length>0||criticalDown)&&<div id="doctor-urgent" className={styles.urgent} data-doctor-urgent>
   {criticalDown&&<HomeFailed lang={lang} onRetry={data.refresh}/>}
   {firstCritical&&<CriticalAlerts label={t.urgent}><CriticalAlert id="criticalResults" title={critical.length===1?t.criticalOne:fill(t.criticalMany,critical.length)}
    detail={t.criticalDetail.replace("{name}",criticalName).replace("{what}",criticalWhat(firstCritical))}
    href={routes.has("M11-S08")?routes.get("M11-S08")+(firstCritical.sourceId?"?result="+encodeURIComponent(firstCritical.sourceId):""):routes.get(firstCritical.source==="imaging"?"M12-S01":"M11-S08")} actionLabel={t.reviewResult}/></CriticalAlerts>}
  </div>}

  {criticalReading&&barWasShown&&!hasCritical&&!criticalDown&&<div className={styles.urgent} data-doctor-urgent-reading><HomeSkeleton lang={lang} rows={1}/></div>}

  {/* The four drawn count tiles. "Awaiting investigations" counts the patients of the queue's tab of the same name ("+": there may be more). */}
  <div id="doctor-counts" data-doctor-counts><ul className={styles.tiles} aria-label={t.counts}>
   {queuePhase!=="off"&&queuePhase!=="denied"&&<CountTile icon={Users} label={t.countWaiting} value={counts_.waiting} state={queuePhase==="ready"||queuePhase==="empty"?undefined:tileState(queuePhase)} href={queueHref} linkLabel={t.openCount}/>}
   {queuePhase!=="off"&&queuePhase!=="denied"&&<CountTile icon={Stethoscope} label={t.countConsulting} value={counts_.inConsultation} state={queuePhase==="ready"||queuePhase==="empty"?undefined:tileState(queuePhase)} href={consultingHref} linkLabel={t.openCount}/>}
   {investigations.phase!=="denied"&&<CountTile icon={FlaskConical} label={t.countInvestigations} value={investigations.count===null?undefined:investigations.partial?investigations.count+"+":investigations.count}
    state={investigations.phase==="ready"?undefined:investigations.phase==="reading"?{kind:"loading",message:t.loading}:{kind:"error",message:t.unavailable}} href={ordersHref} linkLabel={t.openCount}/>}
   {resultsPhase!=="off"&&<CountTile icon={FileText} label={t.countResults} value={results.length}
    state={resultsPhase==="ready"||resultsPhase==="empty"?undefined:tileState(resultsPhase)} href={resultsHref} linkLabel={t.openCount}/>}
  </ul></div>

  {/* The queue (two thirds) and, beside it, Needs attention, Results ready and Follow-ups (Today), as drawn. */}
  <div className={styles.main}>
   <div id="doctor-queue" className={styles.queueSlot}><ConsultationQueue lang={lang} onRead={onQueueRead} reload={queueReload} otherDay={Boolean(day)}
    results={{phase:readyPhase,rows:readyRows}}
    headerAction={onDay?<DayButton t={t} lang={lang} now={now} timeZone={timeZone} day={day} onDay={onDay}/>:undefined}/></div>
   <div className={styles.side}>
    {attentionOn&&<section id="doctor-attention" className={styles.sideCard} data-card="attention" aria-labelledby="doctor-attention-title">
     <CardHead id="doctor-attention-title" icon={Bell} title={t.attention} action={<ViewAll t={t} href={needsHref}/>}/>
     <div className={styles.items} data-doctor-attention>
      {attentionDown&&<HomeFailed lang={lang} onRetry={data.refresh}/>}
      {critical.length+attention.length+returned.items.length>0?<ul>
        {critical.slice(0,HOME_LINES).map(r=><li key={"c"+(r.source??"")+r.id}><ScreenLink screen={resultScreen(r)} resultId={r.sourceId} className={styles.item+" "+styles.itemUrgent} patientId={r.patientId}>
         <SideItem patient main={nameOf(r.patientId)} sub={mrn(r.patientId,lang)} side={resultWhat(r)} sideSub={t.reviewRequired}/></ScreenLink></li>)}
        {returned.items.length>0&&<li key="returned" data-doctor-returned="">{ordersHref?<Link href={ordersHref} className={styles.item+" "+styles.itemUrgent} onClick={e=>workspaceNavigationIntent(e,ordersHref)}>
         <SideItem main={returnedWords(lang)} side={t.attentionCount.replace("{n}",String(returned.items.length))}/></Link>
         :<span className={styles.item+" "+styles.itemUrgent}><SideItem main={returnedWords(lang)} side={t.attentionCount.replace("{n}",String(returned.items.length))}/></span>}</li>}
        {attention.map(u=>{const href=routes.get(u.target);const body=<SideItem main={t[u.id]} side={t.attentionCount.replace("{n}",String(u.count))}/>;
        return <li key={u.id}>{href?<Link href={href} className={styles.item+" "+styles.itemUrgent} onClick={e=>workspaceNavigationIntent(e,href)}>{body}</Link>:<span className={styles.item+" "+styles.itemUrgent}>{body}</span>}</li>;})}</ul>
       :attentionReading?<HomeSkeleton lang={lang} rows={1}/>:!attentionDown&&(attentionRefused?<StateMessage kind="denied" message={t.denied}/>:<StateMessage kind="empty" message={t.attentionNone}/>)}
     </div>
    </section>}
    {resultsPhase!=="off"&&<section id="doctor-results" className={styles.sideCard} data-card="results" aria-labelledby="doctor-results-title">
     <CardHead id="doctor-results-title" icon={FlaskConical} title={t.resultsReady} action={resultsHref?<ViewAll t={t} href={resultsHref}/>:undefined}/>
     <div className={styles.items} data-doctor-panel="results" data-phase={resultsPhase}>
      {resultsPhase==="loading"?<HomeSkeleton lang={lang} rows={1}/>:readyResults.length?<ul>{readyResults.map(r=><li key={(r.source??"")+r.id} title={t.waitingFor.replace("{t}",waited(t,r.at,now))}>
        <ScreenLink screen={resultScreen(r)} resultId={r.sourceId} className={styles.item} patientId={r.patientId} orderId={r.source==="lab"&&!r.critical?r.id:undefined}>
         <SideItem patient main={nameOf(r.patientId)} sub={mrn(r.patientId,lang)} side={resultWhat(r)} sideSub={w.unreviewed}/>
        </ScreenLink></li>)}</ul>
       :<StateMessage {...(stateOf(resultsPhase,t,<HomeRetry lang={lang} onRetry={data.refresh}/>)??{kind:"empty" as const,message:t.empty})}/>}
     </div>
    </section>}
    {booking&&<section id="doctor-followups" className={styles.sideCard} data-card="followups" aria-labelledby="doctor-followups-title">
     <CardHead id="doctor-followups-title" icon={Calendar} title={<span className={styles.titleText}>{t.followUpsTitle} <span className={styles.titleWhen}>{t.followUpsWhen}</span></span>} action={<ViewAll t={t} href={followUpsHref}/>}/>
     <FollowUpsToday lang={lang} timeZone={timeZone} now={now} again={queueReload}/>
    </section>}
   </div>
  </div>

  {/* The three drawn charts under the queue. A chart whose read did not answer says so in one line. */}
  <div className={styles.charts} data-doctor-charts>
   {booking&&<section className={styles.chartCard} aria-labelledby="doctor-chart-hours" data-chart="hours" data-phase={ph("clinic")}>
    <CardHead id="doctor-chart-hours" icon={ChartColumn} title={t.chartHours}/>
    {ph("clinic")==="ready"||ph("clinic")==="empty"?<HourColumns lang={lang} starts={(d.clinic??[]).filter(a=>a.status!=="CANCELLED").map(a=>a.startsAt)} timeZone={timeZone}/>
     :ph("clinic")==="loading"?<HomeSkeleton lang={lang} rows={1}/>:<NotConnected>{w.hoursNone}</NotConnected>}
   </section>}
   {queuePhase!=="off"&&queuePhase!=="denied"&&<section className={styles.chartCard} aria-labelledby="doctor-chart-acuity" data-chart="acuity" data-phase={queuePhase}>
    <CardHead id="doctor-chart-acuity" icon={TriangleAlert} title={t.chartAcuity}/>
    {queuePhase==="ready"||queuePhase==="empty"?<AcuityRing counts={acuity} t={t}/>:queuePhase==="loading"?<HomeSkeleton lang={lang} rows={1}/>:<StateMessage {...(tileState(queuePhase)??{kind:"unavailable" as const,message:t.unavailable})}/>}
   </section>}
   <OrdersToday lang={lang} t={t} w={w} timeZone={timeZone} now={now} again={queueReload}/>
  </div>

  {/* Latest activity, as drawn: the time, what happened, the patient and "Open record", from the doctor's own audited actions (V614). */}
  <LatestActivity lang={lang} t={t} w={w}/>
  {/* The drawing's closing line, without its "Design concept · Synthetic data" note (not true of a hospital system). */}
  {/* Not in the drawing: shown only when the hospital switches it on (m03.doctorHome.showAllWorkflows). The page stays reachable. */}
  {showAllWorkflows&&<a className={styles.allFlows} href={screenPath("G-S05")} data-doctor-all-workflows>{lang==="fr"?"Tous les parcours":"All workflows"}</a>}
  <p className={styles.footer}>MEDICURIA – {lang==="fr"?"Système d’information hospitalier intégré (IHIS)":"Integrated Hospital Information System (IHIS)"}</p>
 </section></Dw2>;
}

const ORDER_KINDS={en:{rx:"Prescriptions",lab:"Laboratory",imaging:"Imaging",blood:"Blood"},fr:{rx:"Prescriptions",lab:"Laboratoire",imaging:"Imagerie",blood:"Sang"}} as const;
/** The most blood requests one read gives (newest first). */
const BLOOD_READ=200;
/** "Today's orders" as drawn: what this doctor asked for today (the hospital's day), by kind. Prescriptions, tests and scans are counted by the service
 * (my-work-totals); blood requests are the doctor's own rows of the blood bank's list. A kind that was not read shows "—", never a zero. */
function OrdersToday({lang,t,w,timeZone,now,again=0}:{lang:Lang;t:T;w:(typeof HOME_WORDS)[Lang];timeZone?:string|null;now:Date;again?:number}){
 // Under the queue: read when it is about to be seen, so it does not compete with the queue and the alerts.
 const {ref,near}=useNearScreen();
 const me=useCurrentStaff(),today=facilityDay(now,timeZone);
 const totals=useJsonRead<MyWorkTotals>(near&&today?myWorkTotalsUrl("today",today,timeZone):null,parseMyWorkTotals,again);
 const blood=useJsonRead<NonNullable<ReturnType<typeof parseBloodAsked>>>(near?"/api/blood-bank/proxy/requests?limit="+BLOOD_READ:null,parseBloodAsked,again);
 const bloodToday=(blood.data??[]).filter(r=>r.createdAt&&facilityDay(r.createdAt,timeZone)===today);
 // A full read that is all of today may hide older ones of today: then there is no figure.
 const bloodCount=blood.data&&me&&bloodToday.length<BLOOD_READ?bloodToday.filter(r=>r.owner===me).length:null;
 const sum=totals.data?.totals,words=ORDER_KINDS[lang];
 const rows:{kind:keyof typeof words;n:number|null}[]=[{kind:"rx",n:sum?.prescriptions??null},{kind:"lab",n:sum?.labRequests??null},{kind:"imaging",n:sum?.imagingRequests??null},{kind:"blood",n:bloodCount}];
 const reading=!near||(totals.phase==="reading"&&!totals.data)||(blood.phase==="reading"&&!blood.data);
 const missing=rows.filter(r=>r.n===null),max=Math.max(...rows.map(r=>r.n??0));
 const phase=reading?"loading":missing.length===rows.length?"unavailable":missing.length||max>0?"ready":"empty";
 return <section ref={ref} className={styles.chartCard} aria-labelledby="doctor-chart-orders" data-chart="orders" data-phase={phase}>
  <CardHead id="doctor-chart-orders" icon={Pill} title={t.chartOrders}/>
  {phase==="loading"?<HomeSkeleton lang={lang} rows={1}/>:phase==="empty"?<p className={styles.chartNone}>{w.ordersEmpty}</p>
   :rows.map(({kind,n})=><div key={kind} className={styles.hbar} data-kind={kind}><span>{words[kind]}</span>
    {/* The bar is relative to the largest kind; its length is an SVG size, not a style. */}
    <span className={styles.hbarTrack}>{n?<svg className={styles.hbarFill} width={Math.max(2,Math.round(n/max*100))+"%"} height="10" aria-hidden="true" focusable="false"/>:null}</span><b>{n??"—"}</b></div>)}
  {phase==="unavailable"?<NotConnected>{w.ordersNone}</NotConnected>:phase==="ready"&&missing.length>0&&<NotConnected>{w.ordersPart.replace("{list}",missing.map(r=>words[r.kind]).join(", "))}</NotConnected>}
 </section>;
}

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

/** The longest a card below the screen waits before it is read anyway (for printing and screen readers). */
const BELOW_WAIT_MS=4000;
/** True once the card is about to be scrolled into view, or after a short wait: a card nobody sees yet does not compete with the queue and the alerts. */
function useNearScreen(){
 const ref=useRef<HTMLElement>(null),[near,setNear]=useState(false);
 useEffect(()=>{
  const el=ref.current;
  if(!el||typeof IntersectionObserver==="undefined"){setNear(true);return;}
  const show=()=>{setNear(true);stop();};
  const seen=new IntersectionObserver(all=>{if(all.some(x=>x.isIntersecting))show();},{rootMargin:"200px"});
  const timer=setTimeout(show,BELOW_WAIT_MS);
  const stop=()=>{seen.disconnect();clearTimeout(timer);window.removeEventListener("beforeprint",show);};
  seen.observe(el);window.addEventListener("beforeprint",show);
  return stop;
 },[]);
 return {ref,near};
}

/** "Latest activity": the caller's own recent actions (server reads only the caller's own audit rows). The drawn table keeps its header and frame. */
function LatestActivity(p:ActivityWords){
 const {ref,near}=useNearScreen();
 // Not asked yet is drawn as "reading": it must never look like a list that could not be read, or like an empty one.
 return near?<ActivityRead {...p}/>:<ActivityCard {...p} read={{phase:"reading",data:null}} cardRef={ref}/>;
}
type ActivityWords={lang:Lang;t:T;w:(typeof HOME_WORDS)[Lang]};
function ActivityRead(p:ActivityWords){
 // More than the eight lines drawn are asked for, because lists that were only opened are not shown.
 return <ActivityCard {...p} read={useJsonRead<ActivityItem[]>(OWN_ACTIVITY_URL+"?limit=100",parseOwnActivity)}/>;
}
function ActivityCard({lang,t,w,read,cardRef}:ActivityWords&{read:ReturnType<typeof useJsonRead<ActivityItem[]>>;cardRef?:Ref<HTMLElement>}){
 const rows=(read.data??[]).filter(x=>!isReading(x)).slice(0,8);
 const who=usePatientIdentities(rows.map(r=>r.patientId).filter((x):x is string=>!!x));
 return <section ref={cardRef} className={styles.activity} aria-labelledby="doctor-activity-title" data-doctor-activity data-phase={read.phase==="ready"?(rows.length?"ready":"empty"):read.phase}>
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

/** "Follow-ups (Today)" as drawn: today's follow-ups from the scheduling waitlist (window starting today, still waiting or offered) and those asked at
 * discharge that are due today. Each is a line with the patient, the reason (kept by the follow-up, joined as on the Follow-ups page) and the time. */
function FollowUpsToday({lang,timeZone,now,again=0}:{lang:Lang;timeZone?:string|null;now:Date;again?:number}){
 const read=useJsonRead<Wait[]>("/api/scheduling/proxy/waitlist/page?limit=100",parseWaitlist,again);
 // How far back is a hospital setting. The start is fixed once, so the read is not repeated at every render.
 const {reasonLookbackDays}=useHomeRules(),[start]=useState(()=>now.getTime()),from=facilityDay(start-reasonLookbackDays*86400000,timeZone);
 const reasons=useJsonRead<FollowUp[]>("/api/scheduling/proxy/follow-ups?limit=100&from="+from,parseFollowUps,again);
 const today=facilityDay(now,timeZone),open=(reasons.data??[]).filter(f=>f.status==="OPEN");
 const waits=(read.data??[]).filter(x=>(x.status==="WAITING"||x.status==="OFFERED")&&!!x.from&&facilityDay(x.from,timeZone)===today);
 // The newest open follow-up of the same patient holds the reason of a waitlist line.
 const reasonOf=(patient:string|null)=>patient?open.filter(f=>f.patientRef===patient).sort((a,b)=>b.createdAt.localeCompare(a.createdAt))[0]?.reason??null:null;
 const listed=new Set(waits.map(x=>x.patientId));
 const lines:{id:string;patientId:string|null;reason:string|null;at:string|null}[]=[
  ...waits.map(x=>({id:x.id,patientId:x.patientId,reason:reasonOf(x.patientId),at:x.from})),
  ...open.filter(f=>f.dueOn===today&&!listed.has(f.patientRef)).map(f=>({id:f.followUpId,patientId:f.patientRef,reason:f.reason,at:null}))];
 const rows=lines.slice(0,2);
 const who=usePatientIdentities(rows.map(r=>r.patientId).filter((x):x is string=>!!x));
 const href=routes.get("M02-S04");
 const noWhy=reasons.phase==="ready"?(lang==="fr"?"Aucun motif enregistré.":"No reason recorded."):reasons.phase==="reading"?(lang==="fr"?"Lecture du motif…":"Reading the reason…"):(lang==="fr"?"Le motif n’a pas pu être lu.":"The reason could not be read.");
 if(read.phase==="reading"&&!read.data)return <div className={styles.items} data-doctor-followups data-phase="loading"><HomeSkeleton lang={lang} rows={1}/></div>;
 if(read.phase!=="ready"&&read.phase!=="reading")return <div className={styles.items} data-doctor-followups data-phase={read.phase}><NotConnected>{lang==="fr"?"Les suivis n’ont pas pu être lus. Cela ne signifie pas qu’il n’y en a aucun.":"Follow-ups could not be read. This does not mean there are none."}</NotConnected></div>;
 return <div className={styles.items} data-doctor-followups data-phase="ready">{rows.length?<ul>{rows.map(r=><li key={r.id}>
  {href&&!r.patientId?<Link href={href} className={styles.item} onClick={e=>workspaceNavigationIntent(e,href)}><SideItem patient main="—" side={r.reason??noWhy} sideSub={r.at?clock(r.at):undefined}/></Link>
   :href&&r.patientId?<PatientTaskLink screen="M02-S04" patient={r.patientId} query={{view:"due"}} className={styles.item}>
   <SideItem patient main={r.patientId?patientLabel(who[r.patientId]?{...who[r.patientId],age:null}:undefined,lang):"—"} sub={r.patientId?mrn(r.patientId,lang):undefined}
    side={r.reason??<><span aria-hidden="true">—</span><span className="visually-hidden">{noWhy}</span></>} sideSub={r.at?clock(r.at):undefined}/></PatientTaskLink>:null}</li>)}</ul>
  :<StateMessage kind="empty" message={lang==="fr"?"Aucun suivi aujourd’hui.":"No follow-up today."}/>}</div>;
}
