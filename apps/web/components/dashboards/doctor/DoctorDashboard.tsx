"use client";
import {useEffect,useState,type ReactNode} from "react";
import Link from "next/link";
import {Activity,BedDouble,CalendarClock,ChevronsDownUp,ChevronsUpDown,ClipboardList,FilePen,FlaskConical,HeartPulse,Pill,RefreshCw,Scissors,Search,Send,Siren,TriangleAlert,Users,ArrowLeftRight,ArrowRight,X} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {moduleLabel} from "../../../lib/app-shell/workforce-routes.mjs";
import {useFacilityProfile,showTime} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {DOCTOR_TEXT,LIMITS,NEEDS,assignedPatients,codeLabel,myPatients,panelOrder,patientNeeds,quickActions,resultsToReview,shortRef,urgentItems,
 type MyPatient,type Need,type NeedRow,type PanelId,type Result,type SourceId,type Stay} from "../../../lib/dashboards/doctor.mjs";
import {Badge,Panel,PanelAction,StatTile,StateMessage,TileList,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
import {TabList,TabPanel,type TabItem} from "../kit/Controls";
import {HomeFailed,HomeRetry,HomeSkeleton,RoleHome,type HomeAction} from "../../app-shell/RoleDashboard";
import {useDoctorData,type DoctorData,type Loaded} from "./useDoctorData";
import {ConsultationQueue} from "../../triage/ConsultationQueue";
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

/**
 * Doctor / clinician role home on the shared template (RoleHome): needs attention, the consultation queue, then the patient lists as tabs with results and notes beside them.
 * Rows come only from authorised BFF reads (see lib/dashboards/doctor.mjs); each service re-authorises and scopes them to the clinician's care.
 */
export function DoctorDashboard({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
 useFacilityProfile();
 const data=useDoctorData(state);
 return <DoctorDashboardView data={data} state={state} lang={lang} workArea={workArea}/>;
}

/** The rendering, separate from the reads so it can be checked with fixed data. */
export function DoctorDashboardView({data,state,lang,workArea,now=new Date()}:{data:DoctorData;state:ShellState;lang:Lang;workArea?:string;now?:Date}){
 const t=DOCTOR_TEXT[lang] as T;
 const ph=(id:SourceId)=>data.phases[id]??"off";
 const d=data.data;
 const anyLoading=Object.values(data.phases).includes("loading");
 const urgent=urgentItems(d);
 // A list behind the strip that failed to load: the strip says so (rule 2.4) and never reads as "nothing urgent".
 const urgentDown=(["labCritical","imagingResults","alerts","triage","referrals","medication"] as SourceId[]).some(id=>ph(id)==="unavailable");
 // Page actions: RoleHome leaves out what the role menu already offers and keeps at most three.
 const actions:HomeAction[]=quickActions(state.statuses,workArea).flatMap(a=>{const href=routes.get(a.screen);return href?[{key:a.id,href,label:t["qa_"+a.id],icon:ACTION_ICON[a.id]}]:[];});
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
  results:<ListPanel key="results" id="results" span={span("results")} title={t.results} hint={t.resultsHint} icon={FlaskConical} screen={results[0]?.source==="imaging"?"M12-S01":"M11-S08"} t={t} onRetry={data.refresh}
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

 return <RoleHome lang={lang} now={now} role={workArea?moduleLabel(workArea,lang):undefined} note={data.updatedAt?t.updated.replace("{t}",clock(data.updatedAt.toISOString())):undefined}
  actions={actions} onRefresh={data.refresh} busy={anyLoading} attributes={{"data-doctor-dashboard":true,"data-work-area":workArea}}>
  {urgent.length>0?<Panel id="doctor-urgent" title={t.urgent} icon={TriangleAlert} tone="urgent">
   <div data-doctor-urgent>{urgentDown&&<HomeFailed lang={lang} onRetry={data.refresh}/>}<TileList label={t.urgent}>{urgent.map(u=><StatTile key={u.id} label={t[u.id]} value={u.count} icon={URGENT_ICON[u.id]} tone="urgent" badge={t.act} href={routes.get(u.target)} linkLabel={t.open}/>)}</TileList></div>
  </Panel>:<div data-doctor-urgent>{anyLoading?<HomeSkeleton lang={lang} rows={1}/>:urgentDown?<HomeFailed lang={lang} onRetry={data.refresh}/>:<StateMessage kind="empty" message={t.urgentNone}/>}</div>}

  {/* The consultation queue on the left, results to review on the right; one column on a narrow screen or when the queue is not shown. */}
  <div className={styles.pair} data-doctor-pair><ConsultationQueue lang={lang}/>{panels.results}</div>

  <div className={styles.board} data-lead={lead??"patients"}>
   <div className={styles.queue} data-doctor-queue>
    {tabs.length>1&&tab&&<TabList tabs={tabs} active={tab} onChange={setPicked} label={t.lists} idPrefix="doctor"/>}
    {tabs.length>0&&<div className={styles.panelToolbar}>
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
    </div>}
    {tabs.length>1?tabIds.map(p=><TabPanel key={p} idPrefix="doctor" tabKey={p} active={p===tab}>{panels[p]}</TabPanel>):tab?panels[tab]:null}
   </div>
   <div className={styles.side}>{SIDE.filter(p=>p!=="results").map(p=>panels[p])}</div>
  </div>

  {data.namesConnected&&<p className={styles.note}>{t.mrn}</p>}
 </RoleHome>;
}
