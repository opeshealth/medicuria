"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {Activity,BedDouble,Calendar,CalendarClock,ChartColumn,ChevronDown,ChevronRight,ChevronsDownUp,ChevronsUpDown,ClipboardList,Clock,FilePen,FileText,FlaskConical,HeartPulse,History,MousePointerClick,NotebookText,Pill,Play,RefreshCw,Scissors,Search,Send,Siren,Stethoscope,TriangleAlert,User,Users,ArrowLeftRight,ArrowRight,X,Bell,type LucideIcon} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {moduleLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile,showTime} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {DOCTOR_TEXT,LIMITS,NEEDS,assignedPatients,parseQueue,attentionItems,codeLabel,consultationToResume,criticalResults,myPatients,navigable,nextToAttend,panelOrder,patientNeeds,queueCounts,quickActions,resultsToReview,shortRef,acuityCounts,
 type Acuity,type MyPatient,type Need,type NeedRow,type PanelId,type QueueTicket,type Result,type SourceId,type Stay} from "../../../lib/dashboards/doctor.mjs";
import {CriticalAlert,CriticalAlerts,Badge,Panel,PanelAction,StateMessage,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
import {TabList,TabPanel,type TabItem} from "../kit/Controls";
import {HOME_TEXT,HomeFailed,HomeRetry,HomeSkeleton} from "../../app-shell/RoleDashboard";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {useCurrentStaff} from "../../app-shell/CurrentStaff";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
import {frenchRoleTitle} from "../../../lib/app-shell/role-titles-fr.mjs";
import {facilityDay} from "../../../lib/facility-format";
import {CLINICAL_WORKSPACE_ROUTE,clinicalWorkspaceSessionBoundary,handoffQueueWorkspace} from "../../../lib/clinical-notes-and-diagnoses/clinical-workspace-entry";
import {newIntentKey} from "../../../lib/clinical-bff";
import {postQueueAction} from "../../../lib/consultation/queue-client";
import {queueCommand,sendQueueCommand} from "../../../lib/consultation/queue-commands.mjs";
import {queueNumberText,rowIdentified} from "../../../lib/consultation/patient-summary.mjs";
import {useDoctorData,type DoctorData,type Loaded} from "./useDoctorData";
import {ConsultationQueue,type QueueRead} from "../../triage/ConsultationQueue";
import styles from "./doctor.module.css";
import {setAllergyContext} from "../../allergies/allergy-context";
import type {EncounterContext} from "../../encounters/encounter-context";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {plainCode} from "../../../lib/dashboards/plain-code";

type Lang="en"|"fr";
type T=Record<string,string>;
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const fill=(text:string,n:number|string)=>text.replace("{n}",String(n));
const clock=(iso:string|null)=>{if(!iso)return "—";const s=showTime(iso);return s.slice(s.indexOf(" ")+1)||s;};
const stayText=(t:T,stay:Stay|null)=>stay?fill(stay.unit==="h"?t.h:t.d,stay.value):"—";
/** Waiting time from an instant, for result and note rows. */
const waited=(t:T,iso:string|null,now:Date)=>{if(!iso)return "—";const ms=now.getTime()-Date.parse(iso);if(!(ms>=0))return "—";const h=Math.floor(ms/3600000);return h<24?fill(t.h,h):fill(t.d,Math.floor(h/24));};

/** A link to another screen. With a patient it is a PatientTaskLink: the patient, visit, order or triage case travel in memory and the
 * destination opens on that patient without asking again; only non-identifying keys (ward, tab) stay in the address. */
function ScreenLink({screen,children,className,context,patientId,caseId,orderId,wardId,tab}:{screen:string;children:ReactNode;className?:string;context?:EncounterContext;patientId?:string;caseId?:string;orderId?:string;wardId?:string;tab?:string}){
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
function combined(phases:Loaded[]):Loaded{
 const on=phases.filter(p=>p!=="off");
 if(!on.length)return "off";
 if(on.includes("ready"))return "ready";
 if(on.includes("loading"))return "loading";
 if(on.every(p=>p==="empty"))return "empty";
 return on.includes("unavailable")?"unavailable":on.includes("login")?"login":on.includes("empty")?"empty":"denied";
}
/** A list that is not showing rows: a failed read says so and offers "Try again" in its own panel; it never reads as empty. */
function stateOf(phase:Loaded,t:T,retry?:ReactNode):StateProps|undefined{
 if(phase==="ready"||phase==="off")return undefined;
 return phase==="unavailable"?{kind:phase,message:t.unavailable,action:retry}:{kind:phase,message:t[phase]};
}

function PatientCell({id,data,t,screen,encounter,caseId,orderId,wardId,tab}:{id:string|null;data:DoctorData;t:T;screen:string;encounter?:string;caseId?:string;orderId?:string;wardId?:string;tab?:string}){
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

function Flags({p,data,t}:{p:MyPatient;data:DoctorData;t:T}){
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

function ListPanel<Row>({id,title,hint,icon,screen,phase,rows,columns,rowKey,rowTone,t,span=4,caption,expanded=false,onToggleExpand,lang="en",filterActive=false,onClearFilter,onRetry}:{
 id:string;title:string;hint:string;icon:typeof Users;screen:string;phase:Loaded;rows:Row[];columns:Column<Row>[];rowKey:(r:Row)=>string;rowTone?:(r:Row)=>Tone|undefined;t:T;span?:4|8;caption?:string;
 expanded?:boolean;onToggleExpand?:()=>void;lang?:Lang;filterActive?:boolean;onClearFilter?:()=>void;onRetry:()=>void;
}){
 if(phase==="off")return null;
 const href=routes.get(screen),shown=expanded?rows:rows.slice(0,LIMITS.rows);
 const tableState=phase==="ready"&&rows.length===0&&filterActive
  ?{kind:"empty" as const,message:lang==="fr"?"Aucun élément ne correspond au filtre actif.":"No items match the active filter.",
    action:onClearFilter?<button type="button" className={styles.expandBtn} onClick={onClearFilter}><X aria-hidden="true"/>{lang==="fr"?"Effacer les filtres":"Clear filters"}</button>:undefined}
  :stateOf(phase,t,<HomeRetry lang={lang} onRetry={onRetry}/>);
 return <Panel id={"doctor-"+id} title={title} description={hint} icon={icon} span={span}
  action={href?<PanelAction open href={href}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>:undefined}>
  <div data-doctor-panel={id} data-phase={phase}>
   {phase==="loading"?<HomeSkeleton lang={lang}/>:<WorklistTable clinical caption={caption??title} columns={columns} rows={shown} rowKey={rowKey} rowTone={rowTone} state={tableState}/>}
   {phase==="ready"&&(onToggleExpand&&(rows.length>LIMITS.rows||expanded)?<div className={styles.expandRow}>
    <button type="button" className={styles.expandBtn} onClick={onToggleExpand} aria-expanded={expanded}>
     {expanded?<ChevronsDownUp aria-hidden="true"/>:<ChevronsUpDown aria-hidden="true"/>}{lang==="fr"?(expanded?`Réduire (${LIMITS.rows})`:`Tout afficher (${rows.length})`):(expanded?`Show top ${LIMITS.rows}`:`Show all (${rows.length})`)}
    </button>
    <More count={rows.length} shown={shown.length} t={t} screen={screen}/>
   </div>:<More count={rows.length} shown={shown.length} t={t} screen={screen}/>)}
  </div>
 </Panel>;
}

const URGENT_ICON={labCritical:FlaskConical,imagingCritical:Activity,obsCritical:HeartPulse,triageEscalated:Siren,referralsUrgent:Send,medicationStop:Pill} as const;
const ACTION_ICON={note:FilePen,order:ClipboardList,find:Search,handover:ArrowLeftRight,allergy:TriangleAlert,intake:Siren,assess:Activity,reassess:RefreshCw,surgicalCase:Scissors,readiness:CalendarClock,operation:FilePen,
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
   {queueOn&&<li data-slot="attend"><button type="button" className={"button-primary "+styles.bigAction} data-primary="true" data-doctor-attend disabled={!next||!identified||queuePhase!=="ready"}
    aria-busy={attend.kind==="busy"||undefined} aria-describedby="doctor-attend-next" onClick={()=>void attendNext()}><Play aria-hidden="true" fill="currentColor"/>{t.attendNext}</button>
    <span id="doctor-attend-next" className="visually-hidden">{nextWords}</span></li>}
   {findHref&&<li data-slot="find"><Link href={findHref} className={"button-secondary "+styles.bigAction} onClick={e=>workspaceNavigationIntent(e,findHref)}><Search aria-hidden="true"/>{t.findPatient}</Link></li>}
   {queueOn&&<li data-slot="resume">{resume?<Link href={CLINICAL_WORKSPACE_ROUTE} prefetch={false} className={"button-secondary "+styles.bigAction} data-doctor-resume aria-describedby="doctor-resume-who"
     onClick={e=>{const ok=handoffQueueWorkspace({patient:resume.patientId,encounter:resume.encounterId??"",...(resume.triageCaseId?{triageEntryId:resume.entryId}:{}),ticketId:resume.entryId},clinicalWorkspaceSessionBoundary());
      if(!ok){e.preventDefault();setAttend({kind:"said",words:t.handoffFailed});}}}><History aria-hidden="true"/>{t.resume}</Link>
    :<button type="button" className={"button-secondary "+styles.bigAction} data-doctor-resume disabled aria-describedby="doctor-resume-who"><History aria-hidden="true"/>{t.resume}</button>}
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
 return <label className={styles.dayControl}><Calendar aria-hidden="true"/><span className="visually-hidden">{t.dayLabel}</span>
  <span aria-hidden="true" suppressHydrationWarning>{shown===today?t.today+", "+short:short}</span><ChevronDown aria-hidden="true"/>
  <input type="date" value={shown} onClick={e=>{try{e.currentTarget.showPicker?.();}catch{/* the browser opens its own picker */}}}
   onChange={e=>{const v=e.target.value;onDay(/^\d{4}-\d{2}-\d{2}$/.test(v)&&v!==today?v:null);}} data-doctor-day/></label>;
}

/** One drawn count tile (button.card): the icon on its pale square, the label above the figure, the chevron at the right. The figure is shown
 * only when the read succeeded; otherwise the tile keeps its size and says why there is no figure. The whole tile opens its list. */
function CountTile({icon:I,label,value,state,href,linkLabel}:{icon:LucideIcon;label:string;value?:number;state?:StateProps;href?:string;linkLabel:string}){
 return <li className={styles.tile}>
  <span className={styles.tileIcon}><I aria-hidden="true"/></span>
  <span className={styles.tileText}><h3 className={styles.tileLabel}>{label}</h3>{state?<StateMessage {...state}/>:<p className={styles.tileValue}>{value}</p>}</span>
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
 if(href)return <Link href={href} className={styles.viewAll} onClick={e=>{if(href.startsWith("#")){onClick?.();}else workspaceNavigationIntent(e,href);}}><ArrowRight aria-hidden="true"/>{t.viewAll}</Link>;
 if(onClick)return <button type="button" className={styles.viewAll} onClick={onClick}><ArrowRight aria-hidden="true"/>{t.viewAll}</button>;
 return <button type="button" className={styles.viewAll} disabled aria-describedby={disabledReason}><ArrowRight aria-hidden="true"/>{t.viewAll}</button>;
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


/**
 * Doctor / clinician home ("My work"), laid out as the approved drawing: welcome card, three large actions, one critical alert, the count tiles,
 * then the consultation queue and the patient lists with needs attention, results ready, follow-ups and notes beside them.
 * Rows come only from authorised BFF reads (see lib/dashboards/doctor.mjs); each service re-authorises and scopes them to the clinician's care.
 */
export function DoctorDashboard({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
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
 const ph=(id:SourceId)=>data.phases[id]??"off";
 const d=data.data;
 const anyLoading=Object.values(data.phases).includes("loading");
 const critical=criticalResults(d);
 const criticalDown=(["labCritical","imagingResults"] as SourceId[]).some(id=>ph(id)==="unavailable");
 const attention=attentionItems(d);
 const attentionSources:SourceId[]=["alerts","triage","referrals","medication"];
 // A list behind "Needs attention" that failed to load: the panel says so (rule 2.4) and never reads as "nothing urgent".
 const attentionDown=attentionSources.some(id=>ph(id)==="unavailable");
 const attentionOn=attentionSources.some(id=>ph(id)!=="off");
 // Further page actions of the work area (surgeon, emergency, referrals...): what the role menu already offers is left out, at most three.
 const sidebar=useSidebarRoutes();
 const moreActions=quickActions(state.statuses,workArea).filter(a=>a.id!=="find").flatMap(a=>{const href=routes.get(a.screen);return href&&!sidebar.includes(href)?[{key:a.id,href,label:t["qa_"+a.id],icon:ACTION_ICON[a.id]}]:[];}).slice(0,3);
 // "My patients": the visits assigned to this clinician (V492). "Everyone in my care" keeps the earlier care-scope list.
 const [scope,setScope]=useState<"mine"|"all">("mine");
 const assignedOn=ph("assigned")!=="off";
 const mine=assignedOn&&scope==="mine";
 const everyone=myPatients(d.encounters,data.placements,now);
 const patients=mine?assignedPatients(d.assigned,data.placements,now):everyone;
 const patientsPhase=mine?ph("assigned"):ph("encounters");
 const needs=patientNeeds(d,everyone);
 const [needFilter,setNeedFilter]=useState<Need|"all">("all");
 const results=resultsToReview(d);
 const orders=[...(d.reassessment??[]).map(r=>({...r,reassess:true})),...(d.medication??[]).filter(m=>!(d.reassessment??[]).some(r=>r.id===m.id)).map(r=>({...r,reassess:false}))]
  .sort((a,b)=>Number(b.openStop)-Number(a.openStop)||Number(b.reassess)-Number(a.reassess)||Number(b.priority==="stat")-Number(a.priority==="stat"));
 const referrals=(d.referrals??[]).filter(r=>!["CLOSED","CANCELLED","WITHDRAWN"].includes(r.status))
  .sort((a,b)=>Number(b.urgency==="EMERGENCY")-Number(a.urgency==="EMERGENCY")||Number(b.urgency==="URGENT")-Number(a.urgency==="URGENT"));
 const triage=(d.triage??[]).filter(r=>r.stage!=="CLOSED")
  .sort((a,b)=>Number(b.emergency||b.escalated||b.safetyHold)-Number(a.emergency||a.escalated||a.safetyHold)||(Date.parse(a.arrivedAt??"")||0)-(Date.parse(b.arrivedAt??"")||0));
 const theatre=(d.theatre??[]).filter(c=>c.state!=="CANCELLED");
 const clinic=(d.clinic??[]).filter(a=>a.status!=="CANCELLED");

 const [query,setQuery]=useState("");
 const [urgentOnly,setUrgentOnly]=useState(false);
 const [expandedPanels,setExpandedPanels]=useState<Partial<Record<PanelId,boolean>>>({});
 const normQ=query.trim().toLowerCase();
 const filterActive=Boolean(normQ)||urgentOnly;
 const toggleExpand=(id:PanelId)=>setExpandedPanels(prev=>({...prev,[id]:!prev[id]}));
 const clearFilter=()=>{setQuery("");setUrgentOnly(false);};
 const matchRow=(patientId:string|null|undefined,extras:(string|null|undefined)[])=>{
  if(!normQ)return true;
  const pName=patientId&&typeof data.names[patientId]==="object"?data.names[patientId].name:null;
  const ref=patientId?shortRef(patientId):"";
  return [pName,ref,...extras].some(v=>typeof v==="string"&&v.toLowerCase().includes(normQ));
 };
 const fPatients=patients.filter(p=>{
  const al=data.allergies[p.patientId];
  const hasHighAllergy=typeof al==="object"&&al!==null&&al.state==="present"&&al.high;
  return (!urgentOnly||(d.alerts??[]).some(a=>a.patientId===p.patientId&&!a.acknowledged)||hasHighAllergy||p.stage==="DISCHARGE_PLANNED")&&matchRow(p.patientId,[p.ward,p.bed,p.stage,codeLabel(p.stage,lang)]);
 });
 const fClinic=clinic.filter(a=>(!urgentOnly||a.status==="ARRIVED"||a.status==="NO_SHOW")&&matchRow(a.patientId,[a.resource,a.status,codeLabel(a.status,lang)]));
 const fOrders=orders.filter(o=>(!urgentOnly||o.openStop||o.reassess||o.reviewRequired||o.priority==="stat")&&matchRow(o.patientId,[o.medication,o.status,codeLabel(o.status,lang),o.priority]));
 const fReferrals=referrals.filter(r=>(!urgentOnly||r.urgency==="EMERGENCY"||r.urgency==="URGENT")&&matchRow(r.patientId,[r.urgency,r.status,codeLabel(r.status,lang),r.side]));
 const fTheatre=theatre.filter(c=>(!urgentOnly||c.priority==="EMERGENCY"||(!c.ready&&c.state!=="COMPLETED"))&&matchRow(c.patientId,[c.procedure,c.laterality,c.room,c.state,codeLabel(c.state,lang),c.priority]));
 const fNeeds=needs.filter(r=>(needFilter==="all"||r.need===needFilter)&&(!urgentOnly||r.urgent)&&matchRow(r.patientId,[t["need_"+r.need],r.detail,codeLabel(r.detail,lang)]));
 const needsPhase=combined([ph("clinic"),ph("triage"),ph("labCritical"),ph("labResults"),ph("imagingResults"),ph("notes"),ph("medication"),ph("reassessment"),ph("encounters"),ph("referrals")]);
 const fTriage=triage.filter(c=>(!urgentOnly||c.emergency||c.safetyHold||c.escalated||c.paused)&&matchRow(c.patientId,[c.stage,codeLabel(c.stage,lang)]));

 const order=panelOrder(workArea);
 // Patients stay full width at the top unless the persona's own list leads (surgeon: theatre, ED: triage); the lead then spans both columns.
 const lead=order[0]!=="patients"?order[0]:null;
 // One screen: the main list takes two thirds, the other lists stack in the right-hand third.
 const span=(id:PanelId):4|8=>id===(lead??"patients")?8:4;
 const panels:Record<PanelId,ReactNode>={
  patients:<ListPanel key="patients" id="patients" span={span("patients")} title={t.patients} hint={mine?t.assignedHint+" "+t.assignedNote:t.patientsHint} icon={BedDouble} screen="M04-S01" t={t} onRetry={data.refresh} phase={patientsPhase} rows={fPatients}
   expanded={Boolean(expandedPanels.patients)} onToggleExpand={()=>toggleExpand("patients")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={p=>p.encounterId} rowTone={p=>(d.alerts??[]).some(a=>a.patientId===p.patientId&&a.kind==="CRITICAL"&&!a.acknowledged)?"urgent":undefined}
   columns={[
    {key:"patient",label:t.patient,render:p=><PatientCell id={p.patientId} encounter={p.encounterId} data={data} t={t} screen="M05-S01"/>},
    {key:"location",label:t.location,render:p=>p.location==="bed"?<span>{p.ward}{p.bed?" · "+t.bed+" "+p.bed:""}</span>:p.location==="none"?<span className={styles.muted}>{t.outpatient}</span>:<span className={styles.muted}>{p.location==="pending"&&!data.settled?t.loading:t.notConnected}</span>},
    {key:"stay",label:t.stay,numeric:true,render:p=>stayText(t,p.stay)},
    {key:"status",label:t.status,render:p=><span className={styles.flags}><Badge tone={p.stage==="DISCHARGE_PLANNED"?"info":undefined}>{codeLabel(p.stage,lang)}</Badge>
     {p.responsibleIsMe?<Badge tone="good">{t.responsible}</Badge>:p.onMyCareTeam?<Badge>{t.careTeam}</Badge>:null}</span>},
    {key:"flags",label:t.flags,render:p=><Flags p={p} data={data} t={t}/>},
    {key:"act",label:t.open,render:p=><span className={styles.rowActions}>
     <ScreenLink screen="M05-S02" className={styles.rowActionLink} context={{patient:p.patientId,encounter:p.encounterId}}>{lang==="fr"?"Note":"Note"}</ScreenLink>
     <ScreenLink screen="M08-S03" className={styles.rowActionLink} context={{patient:p.patientId,encounter:p.encounterId}}>{lang==="fr"?"Prescrire":"Rx"}</ScreenLink>
     {p.inpatient&&<ScreenLink screen="M04-S04" className={styles.rowActionLink} patientId={p.patientId} wardId={p.wardId??undefined} tab="rounds">{lang==="fr"?"Visite":"Rounds"}</ScreenLink>}
    </span>},
   ]}/>,
  needs:<ListPanel key="needs" id="needs" span={span("needs")} title={t.needs} hint={t.needsHint+" "+t.needsNotYet} icon={ClipboardList} screen="M04-S01" t={t} onRetry={data.refresh} phase={needsPhase} rows={fNeeds}
   expanded={Boolean(expandedPanels.needs)} onToggleExpand={()=>toggleExpand("needs")} lang={lang} filterActive={filterActive||needFilter!=="all"} onClearFilter={()=>{clearFilter();setNeedFilter("all");}}
   rowKey={(r:NeedRow)=>r.key} rowTone={(r:NeedRow)=>r.urgent?"urgent":undefined}
   columns={[
    {key:"patient",label:t.patient,render:(r:NeedRow)=><PatientCell id={r.patientId} data={data} t={t} screen={r.screen} encounter={r.encounterId} caseId={r.caseId} orderId={r.orderId} wardId={r.wardId} tab={r.need==="round"?"rounds":undefined}/>},
    {key:"need",label:t.need,render:(r:NeedRow)=><span className={styles.flags}><Badge tone={r.urgent?"urgent":r.need==="results"||r.need==="sign"?"warning":undefined}>{t["need_"+r.need]}</Badge>{r.detail&&<span className={styles.muted}>{t[r.detail]??codeLabel(r.detail,lang)}</span>}</span>},
    {key:"waiting",label:t.waiting,numeric:true,render:(r:NeedRow)=>waited(t,r.at,now)},
   ]}/>,
  clinic:<ListPanel key="clinic" id="clinic" span={span("clinic")} title={t.clinic} hint={t.clinicHint} icon={CalendarClock} screen="M02-S01" t={t} onRetry={data.refresh} phase={ph("clinic")} rows={fClinic}
   expanded={Boolean(expandedPanels.clinic)} onToggleExpand={()=>toggleExpand("clinic")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={a=>a.id}
   columns={[
    {key:"time",label:t.time,render:a=><ScreenLink screen="M02-S03">{clock(a.startsAt)}</ScreenLink>},
    {key:"patient",label:t.patient,render:a=><PatientCell id={a.patientId} data={data} t={t} screen="M02-S03"/>},
    {key:"resource",label:t.clinicResource,render:a=>a.resource??"—"},
    {key:"status",label:t.status,render:a=><Badge tone={a.status==="ARRIVED"?"good":a.status==="NO_SHOW"?"warning":undefined}>{codeLabel(a.status,lang)}</Badge>},
   ]}/>,
  results:<ListPanel key="results" id="results" span={span("results")} title={t.resultsReady} hint={t.resultsHint} icon={FlaskConical} screen={results[0]?.source==="imaging"?"M12-S01":"M11-S08"} t={t} onRetry={data.refresh}
   phase={combined([ph("labCritical"),ph("labResults"),ph("imagingResults")])} rows={results} expanded={Boolean(expandedPanels.results)} onToggleExpand={()=>toggleExpand("results")} lang={lang}
   rowKey={r=>(r.source??"")+r.id} rowTone={r=>r.critical?"urgent":undefined}
   columns={[
    {key:"patient",label:t.patient,render:(r:Result)=><PatientCell id={r.patientId} data={data} t={t} screen={r.source==="imaging"?"M12-S01":r.critical?"M11-S08":"M11-S09"} orderId={r.source==="lab"&&!r.critical?r.id:undefined}/>},
    {key:"result",label:t.result,render:(r:Result)=><span className={styles.flags}><span>{r.source==="imaging"?t.imaging+(r.procedure?" · "+r.procedure:""):t.lab+(r.interpretation?" · "+plainCode(r.interpretation,lang):"")}</span>
     {r.critical?<Badge tone="urgent">{r.source==="imaging"?t.critical:t.criticalLab}</Badge>:<Badge tone="info">{t.verified}</Badge>}{r.escalated&&<Badge tone="warning">{t.escalated}</Badge>}</span>},
    {key:"waiting",label:t.waiting,numeric:true,render:(r:Result)=>waited(t,r.at,now)},
   ]}/>,
  notes:<ListPanel key="notes" id="notes" span={span("notes")} title={t.notes} hint={t.notesHint} icon={FilePen} screen="M05-S04" t={t} onRetry={data.refresh} phase={ph("notes")} rows={d.notes??[]}
   expanded={Boolean(expandedPanels.notes)} onToggleExpand={()=>toggleExpand("notes")} lang={lang} rowKey={n=>n.id}
   columns={[
    {key:"patient",label:t.patient,render:n=><PatientCell id={n.patientId} data={data} t={t} screen="M05-S04"/>},
    {key:"kind",label:t.kind,render:n=><Badge tone={n.kind==="COSIGN"?"info":undefined}>{t[n.kind]}</Badge>},
    {key:"waiting",label:t.waiting,numeric:true,render:n=>waited(t,n.since,now)},
   ]}/>,
  orders:<ListPanel key="orders" id="orders" span={span("orders")} title={t.orders} hint={t.ordersHint} icon={Pill} screen="M08-S01" t={t} onRetry={data.refresh} phase={combined([ph("medication"),ph("reassessment")])} rows={fOrders}
   expanded={Boolean(expandedPanels.orders)} onToggleExpand={()=>toggleExpand("orders")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={o=>o.id}
   rowTone={o=>o.openStop?"urgent":o.reassess?"warning":undefined}
   columns={[
    {key:"patient",label:t.patient,render:o=><PatientCell id={o.patientId} data={data} t={t} screen={o.reassess?"M08-S07":"M08-S05"} orderId={o.id}/>},
    {key:"order",label:t.order,render:o=>o.medication??"—"},
    {key:"status",label:t.status,render:o=><span className={styles.flags}><Badge>{codeLabel(o.status,lang)}</Badge>{o.openStop&&<Badge tone="urgent">{t.stop}</Badge>}{o.reassess&&<Badge tone="warning">{t.reassess}</Badge>}{o.reviewRequired&&<Badge tone="warning">{t.review}</Badge>}</span>},
   ]}/>,
  referrals:<ListPanel key="referrals" id="referrals" span={span("referrals")} title={t.referrals} hint={t.referralsHint} icon={Send} screen="M16-S01" t={t} onRetry={data.refresh} phase={ph("referrals")} rows={fReferrals}
   expanded={Boolean(expandedPanels.referrals)} onToggleExpand={()=>toggleExpand("referrals")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={r=>r.id}
   rowTone={r=>r.urgency==="EMERGENCY"?"urgent":r.urgency==="URGENT"?"warning":undefined}
   columns={[
    {key:"patient",label:t.patient,render:r=><PatientCell id={r.patientId} data={data} t={t} screen={r.side==="RECEIVING"?"M16-S03":"M16-S02"}/>},
    {key:"urgency",label:t.urgency,render:r=>r.urgency?<Badge tone={r.urgency==="EMERGENCY"?"urgent":r.urgency==="URGENT"?"warning":undefined}>{codeLabel(r.urgency,lang)}</Badge>:"—"},
    {key:"status",label:t.status,render:r=><Badge>{codeLabel(r.status,lang)}</Badge>},
    {key:"side",label:t.side,render:r=>r.side?t[r.side]??r.side:"—"},
   ]}/>,
  theatre:<ListPanel key="theatre" id="theatre" span={span("theatre")} title={t.theatre} hint={t.theatreHint} icon={Scissors} screen="M14-S01" t={t} onRetry={data.refresh} phase={ph("theatre")} rows={fTheatre}
   expanded={Boolean(expandedPanels.theatre)} onToggleExpand={()=>toggleExpand("theatre")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={c=>c.id}
   rowTone={c=>c.priority==="EMERGENCY"?"urgent":undefined}
   columns={[
    {key:"time",label:t.time,render:c=><ScreenLink screen="M14-S03">{clock(c.startsAt)}</ScreenLink>},
    {key:"patient",label:t.patient,render:c=><PatientCell id={c.patientId} data={data} t={t} screen="M14-S03"/>},
    {key:"procedure",label:t.procedure,render:c=>[c.procedure,c.laterality].filter(Boolean).join(" · ")||"—"},
    {key:"room",label:t.room,render:c=>c.room??"—"},
    {key:"status",label:t.status,render:c=><span className={styles.flags}><Badge>{codeLabel(c.state,lang)}</Badge>{!c.ready&&c.state!=="COMPLETED"&&<Badge tone="warning">{t.notReady}</Badge>}</span>},
   ]}/>,
  triage:<ListPanel key="triage" id="triage" span={span("triage")} title={t.triage} hint={t.triageHint} icon={Siren} screen="M03-S01" t={t} onRetry={data.refresh} phase={ph("triage")} rows={fTriage}
   expanded={Boolean(expandedPanels.triage)} onToggleExpand={()=>toggleExpand("triage")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={c=>c.id}
   rowTone={c=>c.emergency||c.safetyHold||c.escalated?"urgent":undefined}
   columns={[
    {key:"arrived",label:t.arrived,render:c=><ScreenLink screen="M03-S03" patientId={c.patientId??undefined} caseId={c.id}>{clock(c.arrivedAt)}</ScreenLink>},
    {key:"patient",label:t.patient,render:c=><PatientCell id={c.patientId} data={data} t={t} screen="M03-S03" caseId={c.id}/>},
    {key:"stage",label:t.stage,render:c=><span className={styles.flags}><Badge>{codeLabel(c.stage,lang)}</Badge>{c.emergency&&<Badge tone="urgent">{t.emergency}</Badge>}{c.safetyHold&&<Badge tone="urgent">{t.safetyHold}</Badge>}{c.escalated&&<Badge tone="urgent">{t.escalated}</Badge>}{c.paused&&<Badge tone="warning">{t.paused}</Badge>}</span>},
    {key:"waiting",label:t.waiting,numeric:true,render:c=>waited(t,c.arrivedAt,now)},
   ]}/>,
 };
 // One card holds the patient lists as tabs; notes to sign stay beside it. Results sit beside the consultation queue above.
 const SIDE:PanelId[]=["results","notes"];
 const counts:Record<PanelId,[Loaded,number]>={patients:[patientsPhase,patients.length],needs:[needsPhase,needs.length],clinic:[ph("clinic"),clinic.length],results:[combined([ph("labCritical"),ph("labResults"),ph("imagingResults")]),results.length],
  notes:[ph("notes"),(d.notes??[]).length],orders:[combined([ph("medication"),ph("reassessment")]),orders.length],referrals:[ph("referrals"),referrals.length],theatre:[ph("theatre"),theatre.length],triage:[ph("triage"),triage.length]};
 // The triage queue has its own page in the menu and the consultation queue above already lists who is waiting for the doctor:
 // it is a tab here only where it is the lead list (emergency department).
 const tabIds=order.filter(p=>!SIDE.includes(p)&&counts[p][0]!=="off"&&(p!=="triage"||lead==="triage"));
 const tabs:TabItem<PanelId>[]=tabIds.map(p=>{const [phase,n]=counts[p];return {key:p,label:t[p],count:phase==="ready"||phase==="empty"?n:undefined};});
 const [picked,setPicked]=useState<PanelId|null>(null);
 const tab=picked&&tabIds.includes(picked)?picked:tabIds[0];
 // A menu entry may open a list directly: ?list=mine (My patients) or ?list=needs (Patients to attend). Nothing identifying is read from the address.
 useEffect(()=>{const list=new URLSearchParams(window.location.search).get("list");if(list==="mine"){setPicked("patients");setScope("mine");}else if(list==="needs")setPicked("needs");},[]);

 const queuePhase=ph("queue"),counts_=queueCounts(d.queue),resultsPhase=combined([ph("labCritical"),ph("labResults"),ph("imagingResults")]);
 const firstCritical=critical[0];
 const nameOf=(id:string)=>{const n=data.names[id];return typeof n==="object"&&n.name?n.name:t.ref+" "+shortRef(id);};
 const criticalName=firstCritical?nameOf(firstCritical.patientId):"";
 const tileState=(phase:Loaded)=>phase==="loading"?{kind:"loading" as const,message:t.loading}:stateOf(phase,t,<HomeRetry lang={lang} onRetry={data.refresh}/>);
 const queueHref="#doctor-queue";
 const resultsScreen=results[0]?.source==="imaging"?"M12-S01":"M11-S08";
 const resultsHref=routes.get(resultsScreen),ordersHref=routes.get("M08-S01");
 // The drawn "Results ready" card shows two lines: the results that are not already the critical alert, else the critical ones.
 const plain=results.filter(r=>!r.critical),readyResults=(plain.length?plain:results).slice(0,2);
 const resultWhat=(r:Result)=>r.critical?(r.source==="imaging"?t.criticalImagingWhat:t.criticalLabWhat)
  :t.verifiedWhat.replace("{what}",r.source==="imaging"?(r.procedure??t.imaging):t.labResult+(r.interpretation?" · "+plainCode(r.interpretation,lang):""));
 const resultScreen=(r:Result)=>r.source==="imaging"?(r.critical?"M12-S07":"M12-S01"):r.critical?"M11-S08":"M11-S09";
 const acuity=acuityCounts(data.queueEntries??d.queue);
 // "View all" of Needs attention opens the home's own list of patients to attend.
 const openNeeds=()=>{setPicked("needs");document.getElementById("doctor-lists")?.scrollIntoView({block:"start"});};
 return <section className={styles.home} aria-labelledby="my-work" lang={lang} data-role-home data-doctor-dashboard data-work-area={workArea}>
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
    href={routes.get(firstCritical.source==="imaging"?"M12-S07":"M11-S08")} actionLabel={t.reviewResult}/></CriticalAlerts>}
  </div>}

  {/* The four drawn count tiles. */}
  <div id="doctor-counts" data-doctor-counts><ul className={styles.tiles} aria-label={t.counts}>
   {queuePhase!=="off"&&queuePhase!=="denied"&&<CountTile icon={Users} label={t.countWaiting} value={counts_.waiting} state={queuePhase==="ready"||queuePhase==="empty"?undefined:tileState(queuePhase)} href={queueHref} linkLabel={t.openCount}/>}
   {queuePhase!=="off"&&queuePhase!=="denied"&&<CountTile icon={Stethoscope} label={t.countConsulting} value={counts_.inConsultation} state={queuePhase==="ready"||queuePhase==="empty"?undefined:tileState(queuePhase)} href={queueHref} linkLabel={t.openCount}/>}
   <CountTile icon={FlaskConical} label={t.countInvestigations} state={{kind:"unavailable",message:t.notYet}} href={ordersHref} linkLabel={t.openCount}/>
   {resultsPhase!=="off"&&<CountTile icon={FileText} label={t.countResults} value={results.length}
    state={resultsPhase==="ready"||resultsPhase==="empty"?undefined:tileState(resultsPhase)} href={resultsHref} linkLabel={t.openCount}/>}
  </ul><p className="visually-hidden">{t.investigationsNotYet}</p></div>

  {/* The queue (two thirds) and, beside it, Needs attention, Results ready and Follow-ups (Today), as drawn. */}
  <div className={styles.main} data-lead={lead??"patients"}>
   <div id="doctor-queue" className={styles.queueSlot}><ConsultationQueue lang={lang} onRead={onQueueRead} reload={queueReload} otherDay={Boolean(day)}
    headerAction={onDay?<DayButton t={t} lang={lang} now={now} timeZone={timeZone} day={day} onDay={onDay}/>:undefined}/></div>
   <div className={styles.side}>
    {attentionOn&&<section id="doctor-attention" className={styles.sideCard} data-card="attention" aria-labelledby="doctor-attention-title">
     <CardHead id="doctor-attention-title" icon={Bell} title={t.attention} action={<ViewAll t={t} onClick={openNeeds}/>}/>
     <div className={styles.items} data-doctor-attention>
      {attentionDown&&<HomeFailed lang={lang} onRetry={data.refresh}/>}
      {critical.length+attention.length>0?<ul>
        {critical.slice(0,2).map(r=><li key={"c"+(r.source??"")+r.id}><ScreenLink screen={resultScreen(r)} className={styles.item+" "+styles.itemUrgent} patientId={r.patientId}>
         <SideItem patient main={nameOf(r.patientId)} sub={t.ref+" "+shortRef(r.patientId)} side={resultWhat(r)} sideSub={t.reviewRequired}/></ScreenLink></li>)}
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
     <CardHead id="doctor-followups-title" icon={Calendar} title={<>{t.followUpsTitle} {t.followUpsWhen}</>} action={<ViewAll t={t} disabledReason="doctor-followups-why"/>}/>
     <div className={styles.items} data-doctor-followups data-phase="not-connected"><StateMessage kind="unavailable" message={t.followUpsNotYet}/><span id="doctor-followups-why" className="visually-hidden">{t.viewAllNotYet}</span></div>
    </section>
   </div>
  </div>

  {/* The three drawn charts under the queue. Only the acuity of those waiting has a read behind it (the queue); the other two say so. */}
  <div className={styles.charts} data-doctor-charts>
   <section className={styles.chartCard} aria-labelledby="doctor-chart-hours" data-chart="hours" data-phase="not-connected">
    <CardHead id="doctor-chart-hours" icon={ChartColumn} title={t.chartHours}/>
    <div className={styles.chartBody}><StateMessage kind="unavailable" message={t.hoursNotYet}/></div>
   </section>
   {queuePhase!=="off"&&queuePhase!=="denied"&&<section className={styles.chartCard} aria-labelledby="doctor-chart-acuity" data-chart="acuity" data-phase={queuePhase}>
    <CardHead id="doctor-chart-acuity" icon={TriangleAlert} title={t.chartAcuity}/>
    {queuePhase==="ready"||queuePhase==="empty"?<AcuityRing counts={acuity} t={t}/>:queuePhase==="loading"?<HomeSkeleton lang={lang} rows={1}/>:<StateMessage {...(tileState(queuePhase)??{kind:"unavailable" as const,message:t.unavailable})}/>}
   </section>}
   <section className={styles.chartCard} aria-labelledby="doctor-chart-orders" data-chart="orders" data-phase="not-connected">
    <CardHead id="doctor-chart-orders" icon={Pill} title={t.chartOrders}/>
    <StateMessage kind="unavailable" message={t.ordersNotYet}/>
   </section>
  </div>

  {/* Latest activity, as drawn: the time, what happened, the patient and "Open record". No activity history is connected yet. */}
  <section className={styles.activity} aria-labelledby="doctor-activity-title" data-doctor-activity data-phase="not-connected">
   <CardHead id="doctor-activity-title" icon={History} title={t.activity}/>
   <div className={styles.activityTable}><table className="list-rows">
    <thead><tr><th scope="col"><Clock className={styles.thIconBig} aria-hidden="true"/>{t.time}</th><th scope="col"><NotebookText className={styles.thIcon} aria-hidden="true"/>{t.colWhat}</th>
     <th scope="col"><User className={styles.thIconBig} aria-hidden="true"/>{t.patient}</th><th scope="col"><MousePointerClick className={styles.thIcon} aria-hidden="true"/>{t.colAction}</th></tr></thead>
   </table></div>
   <StateMessage kind="unavailable" message={t.activityNotYet}/>
  </section>

  {/* Below the drawn screen: what this home already offered and the drawing has no place for (further page actions, the patient lists, notes to sign). */}
  <div className={styles.extras}>
   {moreActions.length>0&&<ul className={styles.moreActions} aria-label={t.pageActions} data-doctor-more-actions>{moreActions.map(a=>{const I=a.icon;
    return <li key={a.key}><Link href={a.href} className="button-quiet" onClick={e=>workspaceNavigationIntent(e,a.href)}><I aria-hidden="true"/>{a.label}</Link></li>;})}</ul>}
   {tabs.length>0&&<div id="doctor-lists" className={styles.queue} data-doctor-queue>
    {tabs.length>1&&tab&&<TabList tabs={tabs} active={tab} onChange={setPicked} label={t.lists} idPrefix="doctor"/>}
    <div className={styles.panelToolbar}>
     <div className={styles.searchBox}>
      <Search aria-hidden="true"/>
      <input type="search" value={query} onChange={e=>setQuery(e.target.value)}
       placeholder={lang==="fr"?"Filtrer par patient, service, acte ou statut…":"Filter by patient, ward, order, or status…"}
       aria-label={lang==="fr"?"Filtrer les listes cliniques":"Filter clinical worklists"}/>
      {query&&<button type="button" className={styles.searchClear} onClick={()=>setQuery("")} aria-label={lang==="fr"?"Effacer le filtre":"Clear filter"}><X aria-hidden="true"/></button>}
     </div>
     {tab==="patients"&&assignedOn&&<label className={styles.searchBox} data-doctor-scope={scope}>{t.scope}
      <select value={scope} onChange={e=>setScope(e.target.value==="all"?"all":"mine")}><option value="mine">{t.scopeMine}</option><option value="all">{t.scopeAll}</option></select></label>}
     {tab==="needs"&&<label className={styles.searchBox} data-doctor-need={needFilter}>{t.needFilter}
      <select value={needFilter} onChange={e=>{const v=e.target.value;setNeedFilter((NEEDS as readonly string[]).includes(v)?v as Need:"all");}}>
       <option value="all">{t.allNeeds}{" ("+needs.length+")"}</option>{NEEDS.map(n=><option key={n} value={n}>{t["need_"+n]+" ("+needs.filter(r=>r.need===n).length+")"}</option>)}</select></label>}
     <button type="button" className={styles.expandBtn} aria-pressed={urgentOnly} onClick={()=>setUrgentOnly(v=>!v)}>
      <TriangleAlert aria-hidden="true"/>{lang==="fr"?"Urgents / à surveiller uniquement":"Urgent / attention only"}
     </button>
    </div>
    {tabs.length>1?tabIds.map(p=><TabPanel key={p} idPrefix="doctor" tabKey={p} active={p===tab}>{panels[p]}</TabPanel>):tab?panels[tab]:null}
   </div>}
   {SIDE.filter(p=>p!=="results").map(p=>panels[p])}
   {data.namesConnected&&<p className={styles.note}>{t.mrn}</p>}
  </div>
 </section>;
}
