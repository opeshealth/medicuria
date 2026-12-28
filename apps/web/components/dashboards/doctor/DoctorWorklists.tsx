"use client";
/** The doctor's longer lists (patients, notes to sign) shown on their own clinical pages instead of the home. Uses the same reads as the home
 * (useDoctorData). Patients are handed to the next screen in memory, never in the address. */
import {badgeTone} from "../../../lib/status-colours";
import {patientNumber} from "../../../lib/registry/patient-number.mjs";
import {useEffect,useState,type ReactNode} from "react";
import {BedMark} from "../../ui/BedMark";
import Link from "next/link";
import {FilePen,FlaskConical,Pill as Pill2,Scissors,Search,Send,Siren,TriangleAlert,X,BedDouble,CalendarClock,ClipboardList} from "lucide-react";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {DOCTOR_TEXT,NEEDS,assignedPatients,codeLabel,myPatients,panelOrder,patientNeeds,quickActions,resultsToReview,
 reportNote,type Need,type NeedRow,type PanelId,type Result,type SourceId} from "../../../lib/dashboards/doctor.mjs";
import {Page,Pill,Tabs,Panel,Ic,type TabItem,type Tone} from "./drawn/Kit";
import {useSidebarRoutes} from "../../app-shell/ShellControls";
import {plainCode} from "../../../lib/dashboards/plain-code";
import {useDoctorData,type DoctorData,type Loaded} from "./useDoctorData";
import {ACTION_ICON,Flags,ListPanel,PatientCell,ScreenLink,clock,combined,routes,stayText,waited,type Lang,type T} from "./DoctorDashboard";
import styles from "./doctor.module.css";
/** The kit badge as the drawing's .pill (2-doctor.html): urgent red, warning amber, info blue, good green, otherwise grey. */
const PILL:Record<string,Tone>={critical:"crit",urgent:"urg",warning:"warn",info:"rou",good:"ok"};
function Badge({tone,children}:{tone?:string;children:ReactNode}){return <Pill tone={tone?PILL[tone]??"grey":"grey"}>{children}</Pill>;}
const PANEL_ICON:Record<PanelId,typeof Search>={patients:BedDouble,needs:TriangleAlert,clinic:CalendarClock,results:FlaskConical,notes:FilePen,orders:Pill2,referrals:Send,theatre:Scissors,triage:Siren};

/**
 * The doctor's patient lists, moved off the home so the home is exactly the owner's drawing (2-doctor.html, 13 December 2026) and nothing that
 * existed disappears. `only="lists"` (encounter worklist, M04-S01): the further page actions of the work area, then one card with the lists as
 * tabs (My patients, Patients to attend, Today's clinic, Results to review, Orders and prescriptions, Referrals, Theatre list, Triage queue) and
 * Notes to sign. `only="notes"` (clinical documents, M31-S04): Notes to sign alone.
 * Same reads as before (lib/dashboards/doctor.mjs through useDoctorData): each service re-authorises and scopes the rows; a list the session
 * cannot open is not shown, and a failed read says so (never an empty list).
 */
export function DoctorWorklists({state,workArea,only="lists",lang:asked}:{state:ShellState;workArea?:string;only?:"lists"|"notes";lang?:Lang}){
 const [shellLang]=useShellLanguage();
 const lang:Lang=asked??(shellLang==="fr"?"fr":"en");
 const data=useDoctorData(state,null,only);
 return <DoctorWorklistsView data={data} state={state} lang={lang} workArea={workArea} only={only}/>;
}

/** The rendering, separate from the reads so it can be checked with fixed data. */
export function DoctorWorklistsView({data,state,lang,workArea,only="lists",now=new Date()}:{data:DoctorData;state:ShellState;lang:Lang;workArea?:string;only?:"lists"|"notes";now?:Date}){
 const t=DOCTOR_TEXT[lang] as T;
 const ph=(id:SourceId)=>data.phases[id]??"off";
 const d=data.data;
 // Further page actions of the work area (surgeon, emergency, referrals...): what the menu already offers is left out, at most three.
 const sidebar=useSidebarRoutes();
 const moreActions=only!=="lists"?[]:quickActions(state.statuses,workArea).filter(a=>a.id!=="find").flatMap(a=>{const href=routes.get(a.screen);return href&&!sidebar.includes(href)?[{key:a.id,href,label:t["qa_"+a.id],icon:ACTION_ICON[a.id as keyof typeof ACTION_ICON]}]:[];}).slice(0,3);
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
  const n=patientId?data.names[patientId]:undefined;
  const pName=typeof n==="object"?n.name:null;
  const ref=patientId?patientNumber(patientId):"";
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
 const needsPhase=combined([ph("clinic"),ph("triage"),ph("labCritical"),ph("labResults"),ph("imagingResults"),ph("imagingCritical"),ph("notes"),ph("medication"),ph("reassessment"),ph("encounters"),ph("referrals")]);
 const fTriage=triage.filter(c=>(!urgentOnly||c.emergency||c.safetyHold||c.escalated||c.paused)&&matchRow(c.patientId,[c.stage,codeLabel(c.stage,lang)]));
 const resultsPhase=combined([ph("labCritical"),ph("labResults"),ph("imagingResults"),ph("imagingCritical")]);

 const order=panelOrder(workArea);
 // Patients stay first unless the persona's own list leads (surgeon: theatre, ED: triage).
 const lead=order[0]!=="patients"?order[0]:null;
 const span=(id:PanelId):4|8=>id===(lead??"patients")?8:4;
 const panels:Record<PanelId,ReactNode>={
  patients:<ListPanel key="patients" id="patients" span={span("patients")} title={t.patients} hint={mine?t.assignedHint+" "+t.assignedNote:t.patientsHint} icon={BedDouble} screen="M04-S01" t={t} onRetry={data.refresh} phase={patientsPhase} rows={fPatients}
   expanded={Boolean(expandedPanels.patients)} onToggleExpand={()=>toggleExpand("patients")} lang={lang} filterActive={filterActive} onClearFilter={clearFilter}
   rowKey={p=>p.encounterId} rowTone={p=>(d.alerts??[]).some(a=>a.patientId===p.patientId&&a.kind==="CRITICAL"&&!a.acknowledged)?"urgent":undefined}
   columns={[
    {key:"patient",label:t.patient,render:p=><PatientCell id={p.patientId} encounter={p.encounterId} data={data} t={t} screen="M05-S01"/>},
    {key:"location",label:t.location,render:p=>p.location==="bed"?<span><BedMark/>{p.ward}{p.bed?" · "+t.bed+" "+p.bed:""}</span>:p.location==="none"?<span className={styles.muted}>{t.outpatient}</span>:<span className={styles.muted}>{p.location==="pending"&&!data.settled?t.loading:t.notConnected}</span>},
    {key:"stay",label:t.stay,numeric:true,render:p=>stayText(t,p.stay)},
    {key:"status",label:t.status,render:p=><span className={styles.flags}><Badge tone={p.stage==="DISCHARGE_PLANNED"?"info":undefined}>{codeLabel(p.stage,lang)}</Badge>
     {p.responsibleIsMe?<Badge tone="good">{t.responsible}</Badge>:p.onMyCareTeam?<Badge>{t.careTeam}</Badge>:null}</span>},
    {key:"flags",label:t.flags,render:p=><Flags p={p} data={data} t={t}/>},
    {key:"act",label:t.open,render:p=><span className={styles.rowActions}>
     <ScreenLink screen="M05-S02" className={"sm "+styles.rowActionLink} context={{patient:p.patientId,encounter:p.encounterId}}>{lang==="fr"?"Note":"Note"}</ScreenLink>
     <ScreenLink screen="M08-S03" className={"sm "+styles.rowActionLink} context={{patient:p.patientId,encounter:p.encounterId}}>{lang==="fr"?"Prescrire":"Rx"}</ScreenLink>
     {p.inpatient&&<ScreenLink screen="M04-S04" className={"sm "+styles.rowActionLink} patientId={p.patientId} wardId={p.wardId??undefined} tab="rounds">{lang==="fr"?"Visite":"Rounds"}</ScreenLink>}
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
   phase={resultsPhase} rows={results} expanded={Boolean(expandedPanels.results)} onToggleExpand={()=>toggleExpand("results")} lang={lang}
   rowKey={r=>(r.source??"")+r.id} rowTone={r=>r.critical?"urgent":undefined}
   columns={[
    {key:"patient",label:t.patient,render:(r:Result)=><PatientCell id={r.patientId} data={data} t={t} screen={r.source==="imaging"&&!r.notVerified?"M12-S01":r.critical?"M11-S08":"M11-S09"} orderId={r.source==="lab"&&!r.critical?r.id:undefined} resultId={r.notVerified?r.sourceId:undefined}/>},
    {key:"result",label:t.result,render:(r:Result)=><span className={styles.flags}><span>{r.source==="imaging"?t.imaging+(r.procedure?" · "+r.procedure:""):t.lab+(r.interpretation?" · "+plainCode(r.interpretation,lang):"")}</span>
     {r.critical?<Badge tone="critical">{r.source==="imaging"?t.critical:t.criticalLab}</Badge>:<Badge tone="info">{t.verified}</Badge>}{reportNote(r,lang)&&<Badge tone="warning">{reportNote(r,lang)}</Badge>}{r.escalated&&<Badge tone="warning">{t.escalated}</Badge>}</span>},
    {key:"waiting",label:t.waiting,numeric:true,render:(r:Result)=>waited(t,r.at,now)},
   ]}/>,
  notes:<ListPanel key="notes" id="notes" span={span("notes")} title={t.notes} hint={t.notesHint} icon={FilePen} screen="M05-S04" t={t} onRetry={data.refresh} phase={ph("notes")} rows={d.notes??[]}
   expanded={Boolean(expandedPanels.notes)} onToggleExpand={()=>toggleExpand("notes")} lang={lang} rowKey={n=>n.id}
   columns={[
    {key:"patient",label:t.patient,render:n=><PatientCell id={n.patientId} data={data} t={t} screen="M05-S04"/>},
    {key:"kind",label:t.kind,render:n=><Badge tone={n.kind==="COSIGN"?"info":undefined}>{t[n.kind]}</Badge>},
    {key:"waiting",label:t.waiting,numeric:true,render:n=>waited(t,n.since,now)},
   ]}/>,
  orders:<ListPanel key="orders" id="orders" span={span("orders")} title={t.orders} hint={t.ordersHint} icon={Pill2} screen="M08-S01" t={t} onRetry={data.refresh} phase={combined([ph("medication"),ph("reassessment")])} rows={fOrders}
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
   rowTone={r=>r.urgency==="EMERGENCY"||r.urgency==="URGENT"?"urgent":undefined}
   columns={[
    {key:"patient",label:t.patient,render:r=><PatientCell id={r.patientId} data={data} t={t} screen={r.side==="RECEIVING"?"M16-S03":"M16-S02"}/>},
    {key:"urgency",label:t.urgency,render:r=>r.urgency?<Badge tone={badgeTone(r.urgency)}>{codeLabel(r.urgency,lang)}</Badge>:"—"},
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
    // Drawn column "Safety checklist" with its "Checklist" action: the doctor's list carries only the sign-in time; the three steps are kept and ticked in the case's WHO checklist.
    {key:"safety",label:lang==="fr"?"Liste de sécurité":"Safety checklist",render:c=><span className={styles.flags}><Badge tone={c.signIn?undefined:"warning"}>{c.signIn?(lang==="fr"?"Accueil fait":"Sign in done"):(lang==="fr"?"Accueil à faire":"Sign in not done")}</Badge><ScreenLink screen="M14-S03">{lang==="fr"?"Liste":"Checklist"}</ScreenLink></span>},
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
 // One card holds the patient lists as tabs; notes to sign follow it. Results to review are not a tab, as before: they are on the home beside the
 // queue and in the results inbox. The triage queue has its own page in the menu: it is a tab here only where it is the lead list (emergency department).
 const counts:Record<PanelId,[Loaded,number]>={patients:[patientsPhase,patients.length],needs:[needsPhase,needs.length],clinic:[ph("clinic"),clinic.length],results:[resultsPhase,results.length],
  notes:[ph("notes"),(d.notes??[]).length],orders:[combined([ph("medication"),ph("reassessment")]),orders.length],referrals:[ph("referrals"),referrals.length],theatre:[ph("theatre"),theatre.length],triage:[ph("triage"),triage.length]};
 const tabIds=order.filter(p=>p!=="notes"&&p!=="results"&&counts[p][0]!=="off"&&(p!=="triage"||lead==="triage"));
 const tabs:TabItem<PanelId>[]=tabIds.map(p=>{const [phase,n]=counts[p];return {key:p,label:t[p],icon:PANEL_ICON[p],count:phase==="ready"||phase==="empty"?n:undefined};});
 const [picked,setPicked]=useState<PanelId|null>(null);
 const tab=picked&&tabIds.includes(picked)?picked:tabIds[0];
 // The home's "View all" of Needs attention opens ?list=needs; ?list=mine opens My patients. Nothing identifying is read from the address.
 useEffect(()=>{const list=new URLSearchParams(window.location.search).get("list");if(list==="mine"){setPicked("patients");setScope("mine");}else if(list==="needs")setPicked("needs");},[]);

 if(only==="notes")return <Page data-drawn-doctor="worklists"><div className={styles.extras} lang={lang} data-doctor-worklists="notes">{panels.notes}</div></Page>;
 return <Page data-drawn-doctor="worklists"><div className={styles.extras} lang={lang} data-doctor-worklists="lists" data-lead={lead??"patients"}>
  {moreActions.length>0&&<ul className={styles.moreActions} aria-label={t.pageActions} data-doctor-more-actions>{moreActions.map(a=>{const I=a.icon;
   return <li key={a.key}><Link href={a.href} className="sm" onClick={e=>workspaceNavigationIntent(e,a.href)}>{I&&<Ic icon={I}/>}{a.label}</Link></li>;})}</ul>}
  {tabs.length>0&&<div id="doctor-lists" className={styles.queue} data-doctor-queue>
   {tabs.length>1&&tab&&<Tabs variant="screens" tabs={tabs} active={tab} onChange={setPicked} label={t.lists} idPrefix="doctor"/>}
   <div className="f" style={{gap:10,flexWrap:"wrap",alignItems:"center",margin:"0 0 10px"}}>
    <div className="f" style={{gap:6,alignItems:"center"}}>
     <Ic icon={Search}/>
     <input className="in" type="search" value={query} onChange={e=>setQuery(e.target.value)}
      placeholder={lang==="fr"?"Filtrer par patient, service, acte ou statut…":"Filter by patient, ward, order, or status…"}
      aria-label={lang==="fr"?"Filtrer les listes cliniques":"Filter clinical worklists"}/>
     {query&&<button type="button" className="sm" onClick={()=>setQuery("")} aria-label={lang==="fr"?"Effacer le filtre":"Clear filter"}><X aria-hidden="true"/></button>}
    </div>
    {tab==="patients"&&assignedOn&&<label className="f" style={{gap:6,alignItems:"center"}} data-doctor-scope={scope}>{t.scope}
     <select className="in" value={scope} onChange={e=>setScope(e.target.value==="all"?"all":"mine")}><option value="mine">{t.scopeMine}</option><option value="all">{t.scopeAll}</option></select></label>}
    {tab==="needs"&&<label className="f" style={{gap:6,alignItems:"center"}} data-doctor-need={needFilter}>{t.needFilter}
     <select className="in" value={needFilter} onChange={e=>{const v=e.target.value;setNeedFilter((NEEDS as readonly string[]).includes(v)?v as Need:"all");}}>
      <option value="all">{t.allNeeds}{" ("+needs.length+")"}</option>{NEEDS.map(n=><option key={n} value={n}>{t["need_"+n]+" ("+needs.filter(r=>r.need===n).length+")"}</option>)}</select></label>}
    <button type="button" className="sm" aria-pressed={urgentOnly} onClick={()=>setUrgentOnly(v=>!v)}>
     <Ic icon={TriangleAlert}/>{lang==="fr"?"Urgents / à surveiller uniquement":"Urgent / attention only"}
    </button>
   </div>
   {tabs.length>1?tab?<Panel idPrefix="doctor" active={tab}>{panels[tab]}</Panel>:null:tab?panels[tab]:null}
  </div>}
  {panels.notes}
  {data.namesConnected&&<p className={styles.note}>{t.mrn}</p>}
 </div></Page>;
}
export default DoctorWorklists;
