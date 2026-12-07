"use client";
import {useEffect,useMemo,useRef,useState,type MouseEvent,type ReactNode} from "react";
import Link from "next/link";
import {Activity,ArrowRight,BedDouble,CheckCircle2,ClipboardCheck,Clock,FileText,Info,LayoutGrid,List,ListOrdered,Lock,MessagesSquare,PauseCircle,RefreshCw,RotateCcw,Search,ShieldAlert,Siren,Stethoscope,TriangleAlert,WifiOff} from "lucide-react";
import {Badge,DistributionBar,Panel,PanelAction,StatTile,TabList,TileList,WorklistTable,type StateProps,type TabItem} from "../kit/index";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {setPatientHandoff} from "../../encounters/patient-handoff";
import {isEncounterNavigation} from "../../encounters/encounter-context";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {
 PANEL_ROWS,QUEUE_ROWS,REFRESH_MS,SCREENS,SOURCES,SOURCE_KEYS,TRIAGE_TEXT,afterRefresh,caseRoute,durationText,edBoard,failedReads,hasRows,isStale,mayRead,
 parseAcuityLabels,queueLabel,queueRowTone,quickActions,readPhase,readinessKey,screenRoute,stageCounts,urgentFigures,urgentView,waitMinutes,
 type AcuityLabel,type EdRow,type Phase,type QueueRow,type Read,type RefreshState,type SourceKey,
} from "../../../lib/dashboards/triage.mjs";
import styles from "./triage.module.css";

export {isTriageArea} from "../../../lib/dashboards/triage.mjs";
type Lang="en"|"fr";
type T=Record<string,string>;
type Loaded=Partial<Record<SourceKey,Read>>;
type QueueFilter="all"|"urgent"|"waiting"|"assessing"|"handoff"|"holds";
type ViewMode="table"|"cards";

/** One bounded GET on the existing BFF; offline and network failures read as unavailable, never as empty. */
async function readQueue(url:string,signal:AbortSignal):Promise<Read>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  return readPhase(res.status,body);
 }catch{return {phase:"unavailable"};}
}
const online=()=>typeof navigator==="undefined"||navigator.onLine!==false;
const visible=()=>typeof document==="undefined"||document.visibilityState!=="hidden";
const navigable=(s?:string)=>s==="available"||s==="check";

/**
 * Every read of the triage home. Refreshes every 30 s while the page is visible and on Refresh; restarts when the session changes.
 * A refresh that fails keeps the last good rows on screen and counts a miss; two misses mark the figures stale.
 */
export function useTriageHome(state:ShellState,enabled:boolean){
 const session=[state.scopeKey,state.user,state.facility,...SOURCE_KEYS.map(k=>k+":"+state.statuses[SOURCES[k].module])].join("|");
 const [loaded,setLoaded]=useState<Loaded>({});
 const [refresh,setRefresh]=useState<RefreshState>({lastOk:null,misses:0});
 const [isOnline,setOnline]=useState(true);
 const [tick,setTick]=useState(0);
 const busy=useRef(false);

 // Clear everything when the session changes: rows never carry over to another user or facility.
 useEffect(()=>{setLoaded({});setRefresh({lastOk:null,misses:0});},[session]);

 useEffect(()=>{
  if(!enabled)return;
  const c=new AbortController();busy.current=true;
  const keys=SOURCE_KEYS;
  void Promise.all(keys.map(async k=>[k,mayRead(state.statuses,k)?await readQueue(SOURCES[k].url,c.signal):{phase:"denied" as Phase}] as const)).then(results=>{
   busy.current=false;
   if(c.signal.aborted)return;
   const fresh=Object.fromEntries(results) as Loaded;
   // A failed read does not wipe rows from the last good read; its phase still shows on the service panel.
   setLoaded(prev=>{const next:Loaded={};for(const k of keys){const r=fresh[k]!;next[k]=hasRows(r)||!hasRows(prev[k])?r:{...prev[k]!,failed:r.phase} as Read;}return next;});
   setRefresh(prev=>afterRefresh(prev,fresh,{online:online(),now:Date.now()}));
  });
  return ()=>{c.abort();busy.current=false;};
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[session,tick,enabled]);

 // 30 s timer while visible; an immediate refresh when the page becomes visible or the device comes back online.
 useEffect(()=>{
  if(!enabled)return;
  setOnline(online());
  const bump=()=>{if(visible()&&!busy.current)setTick(n=>n+1);};
  const id=window.setInterval(bump,REFRESH_MS);
  const onVis=()=>{if(visible())bump();};
  const onOnline=()=>{setOnline(true);bump();};
  const onOffline=()=>setOnline(false);
  document.addEventListener("visibilitychange",onVis);window.addEventListener("online",onOnline);window.addEventListener("offline",onOffline);
  return ()=>{window.clearInterval(id);document.removeEventListener("visibilitychange",onVis);window.removeEventListener("online",onOnline);window.removeEventListener("offline",onOffline);};
 },[enabled]);

 return {loaded,refresh,online:isOnline,stale:isStale(refresh),reload:()=>setTick(n=>n+1)};
}

/** The hospital's own priority names, read once per session. Unavailable (including a role that may not read them) stays null: the board then shows the codes. */
function useAcuityLabels(state:ShellState,enabled:boolean):AcuityLabel[]|null|undefined{
 const [labels,setLabels]=useState<AcuityLabel[]|null|undefined>(undefined);
 const session=[state.scopeKey,state.user,state.facility].join("|");
 useEffect(()=>{
  setLabels(undefined);
  if(!enabled)return;
  const c=new AbortController();
  void (async()=>{
   try{
    const res=await fetch("/api/clinical/triage/acuity-labels",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
    let body:unknown=null;try{body=await res.json();}catch{body=null;}
    if(!c.signal.aborted)setLabels(res.status===200?parseAcuityLabels(body):null);
   }catch{if(!c.signal.aborted)setLabels(null);}
  })();
  return ()=>c.abort();
 },[session,enabled]);
 return labels;
}

const stateOf=(phase:Phase|undefined,t:T):StateProps=>{
 const p=phase??"loading";
 if(p==="loading")return {kind:"loading",message:t.loading};
 if(p==="empty")return {kind:"empty",message:t.empty};
 if(p==="denied")return {kind:"denied",message:t.denied};
 if(p==="login")return {kind:"login",message:t.login};
 if(p==="off")return {kind:"unavailable",message:t.off};
 return {kind:"unavailable",message:t.unavailable};
};
/** Time of day only, in the hospital's format and time zone. */
const clockOnly=(v:string|number)=>{const s=showTime(typeof v==="number"?new Date(v).toISOString():v);const i=s.lastIndexOf(" ");return i>=0?s.slice(i+1):s;};

const caseQuery=(screen:string,caseId:string,patientId:string)=>
 `${screenRoute(screen)}?${new URLSearchParams({patient:patientId,case:caseId}).toString()}`;
const patientQuery=(screen:string,patientId:string)=>
 `${screenRoute(screen)}?${new URLSearchParams({patientId}).toString()}`;

function ActionChip({href,patientId,primary,urgent,children}:{href:string;patientId?:string;primary?:boolean;urgent?:boolean;children:ReactNode}){
 const onClick=(e:MouseEvent<HTMLAnchorElement>)=>{
  if(patientId&&isEncounterNavigation(e))setPatientHandoff(patientId);
  workspaceNavigationIntent(e,href);
 };
 const cls=urgent?styles.chipUrgent:primary?styles.chipPrimary:styles.chipAction;
 return <Link className={cls} href={href} onClick={onClick}>{children}</Link>;
}

const OpenAll=({screen,t}:{screen:string;t:T})=><PanelAction href={screenRoute(screen)}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>;
const rowsOf=(r:Read|undefined)=>(hasRows(r)?r!.rows??[]:[]) as QueueRow[];

function primaryTarget(r:{caseId:string;patientId:string;stage:string;emergency?:boolean},lang:Lang){
 if(r.stage==="ARRIVED"||r.stage==="WAITING"){
  return {href:caseQuery(SCREENS.queue,r.caseId,r.patientId),label:lang==="fr"?"Appeler":"Call / Queue",urgent:Boolean(r.emergency)};
 }
 if(r.stage==="PRIORITIZED"||r.stage==="ASSIGNED"){
  return {href:caseQuery(SCREENS.handover,r.caseId,r.patientId),label:lang==="fr"?"Transmettre":"Handover",urgent:false};
 }
 return {href:caseRoute(r.caseId,r.patientId),label:lang==="fr"?"Évaluer":"Assess",urgent:Boolean(r.emergency)};
}

function WaitCell({arrivedAt,now,lang}:{arrivedAt:string;now:Date;lang:Lang}){
 const mins=waitMinutes(arrivedAt,now);
 const tone=mins!==null&&mins>=60?"urgent":mins!==null&&mins>=30?"warning":undefined;
 return <span className={styles.waitValue} data-tone={tone}>{durationText(mins,lang)}</span>;
}

export function TriageDashboard({state,lang}:{state:ShellState;lang:Lang;workArea?:string}){
 useFacilityProfile();
 const fr=lang==="fr";
 const t=TRIAGE_TEXT[lang] as T;
 const home=useTriageHome(state,state.signedIn&&state.identityReady);
 const {loaded}=home;
 const now=new Date();
 const figures=urgentFigures(loaded);
 const view=urgentView(figures);
 const ICONS:Record<string,typeof Siren>={emergency:Siren,reassess:RotateCcw,holds:ShieldAlert,handovers:MessagesSquare};
 const allowedQuick=quickActions(state.statuses);
 const intake=allowedQuick.find(a=>a.key==="qIntake");
 const intakeHref=intake?screenRoute(intake.screen):"";
 const canM03=navigable(state.statuses.M03);
 const canBeds=navigable(state.statuses.M04);
 const canConsult=navigable(state.statuses.M05);
 const queue=rowsOf(loaded.queue);
 const reassessRows=rowsOf(loaded.reassess);
 const handoverRows=rowsOf(loaded.handovers);
 const stages=stageCounts(loaded.queue);
 const labels=useAcuityLabels(state,state.signedIn&&state.identityReady&&mayRead(state.statuses,"queue"));
 const ed=edBoard(loaded.queue,{labels:labels??null,lang,now,unrankedLabel:t.edUnranked});
 const edState:StateProps|undefined=ed?undefined:stateOf(loaded.queue?.phase,t);

 const priorityNameOf=useMemo(()=>{
  const map=new Map<string,string>();
  for(const l of labels??[])map.set(l.code,fr?l.fr:l.en);
  return (code:string|null)=>code?(map.get(code)??code):null;
 },[labels,fr]);

 // Single batched patient-name read across queue, ED board, reassessments and handovers.
 const visiblePatientIds=useMemo(()=>[
  ...queue.map(r=>r.patientId),
  ...(ed?.next??[]).map(r=>r.patientId),
  ...reassessRows.slice(0,PANEL_ROWS).map(r=>r.patientId),
  ...handoverRows.slice(0,PANEL_ROWS).map(r=>r.patientId),
 ],[queue,ed,reassessRows,handoverRows]);
 const resolvePatientName=usePatientNames(visiblePatientIds);
 const patientDisplay=(id:string)=>resolvePatientName(id)??t.nameUnknown;

 // Side lists name a patient by place in the main queue, so the same patient has the same label everywhere.
 const pos=new Map(queue.map((r,i)=>[r.caseId,i]));
 const sideKeys:{key:string;phase:Phase|undefined}[]=[{key:"reassess",phase:loaded.reassess?.phase},{key:"handovers",phase:loaded.handovers?.phase}];
 const side=new Set(sideKeys.filter(p=>p.phase!=="denied").map(p=>p.key));
 const failed=failedReads(loaded);
 const allLocked=SOURCE_KEYS.every(k=>loaded[k]?.phase==="denied");

 const [queueFilter,setQueueFilter]=useState<QueueFilter>("all");
 const [stageFilter,setStageFilter]=useState<string>("");
 const [queueQuery,setQueueQuery]=useState("");
 const [viewMode,setViewMode]=useState<ViewMode>("table");
 const [showAllRows,setShowAllRows]=useState(false);

 const isUrgentRow=(r:QueueRow)=>Boolean(r.safetyHold||r.manualEscalation||r.emergency||readinessKey(r)==="emergencyNoPayment");
 const isWaitingRow=(r:QueueRow)=>r.stage==="ARRIVED"||r.stage==="WAITING"||r.stage==="CALLED";
 const isAssessingRow=(r:QueueRow)=>r.stage==="ASSESSING"||r.stage==="ASSESSED";
 const isHandoffReadyRow=(r:QueueRow)=>r.stage==="PRIORITIZED"||r.stage==="ASSIGNED";
 const isHoldRow=(r:QueueRow)=>Boolean(r.safetyHold);
 const isFirstLookPending=(r:QueueRow)=>r.firstLook===null&&(r.stage==="ARRIVED"||r.stage==="WAITING");

 const readinessCounts=useMemo(()=>({
  firstLook:queue.filter(isFirstLookPending).length,
  waitingCall:queue.filter(r=>r.stage==="ARRIVED"||r.stage==="WAITING").length,
  inAssess:queue.filter(r=>r.stage==="CALLED"||r.stage==="ASSESSING"||r.stage==="ASSESSED").length,
  readyHandoff:queue.filter(isHandoffReadyRow).length,
  holds:queue.filter(isHoldRow).length,
 }),[queue]);

 const queueTabs:TabItem<QueueFilter>[]=[
  {key:"all",label:fr?"Tous":"All",count:queue.length},
  {key:"urgent",label:fr?"Urgents":"Urgent",count:queue.filter(isUrgentRow).length,urgent:true},
  {key:"waiting",label:fr?"En attente":"Waiting",count:queue.filter(isWaitingRow).length},
  {key:"assessing",label:fr?"Évaluation":"Assessing",count:queue.filter(isAssessingRow).length},
  {key:"handoff",label:fr?"Prêts orientation":"Ready for handoff",count:queue.filter(isHandoffReadyRow).length},
  {key:"holds",label:fr?"Blocages":"Safety holds",count:queue.filter(isHoldRow).length,urgent:queue.some(isHoldRow)},
 ];

 const searchTerm=queueQuery.trim().toLowerCase();
 const filteredQueue=queue.filter(r=>{
  if(queueFilter==="urgent"&&!isUrgentRow(r))return false;
  if(queueFilter==="waiting"&&!isWaitingRow(r))return false;
  if(queueFilter==="assessing"&&!isAssessingRow(r))return false;
  if(queueFilter==="handoff"&&!isHandoffReadyRow(r))return false;
  if(queueFilter==="holds"&&!isHoldRow(r))return false;
  if(stageFilter&&r.stage!==stageFilter)return false;
  if(!searchTerm)return true;
  const hay=[patientDisplay(r.patientId),queueLabel(queue.indexOf(r),lang),r.stage,t["stage_"+r.stage]??"",r.consultationPoint??"",r.priorityCode??"",priorityNameOf(r.priorityCode)??""].join(" ").toLowerCase();
  return hay.includes(searchTerm);
 });

 const visibleQueue=showAllRows?filteredQueue:filteredQueue.slice(0,QUEUE_ROWS);

 const renderRowActions=(r:{caseId:string;patientId:string;stage:string;emergency?:boolean})=>{
  const primary=primaryTarget(r,lang);
  return <div className={styles.rowActions} role="group" aria-label={fr?"Actions directes":"Direct handoff actions"}>
   <ActionChip href={primary.href} patientId={r.patientId} primary={!primary.urgent} urgent={primary.urgent}>{primary.label}<ArrowRight aria-hidden="true"/></ActionChip>
   {r.stage!=="ARRIVED"&&r.stage!=="WAITING"&&(
    <ActionChip href={caseQuery(SCREENS.reassess,r.caseId,r.patientId)} patientId={r.patientId}><RotateCcw aria-hidden="true"/>{fr?"Rééval.":"Reassess"}</ActionChip>
   )}
   {canConsult&&(
    <ActionChip href={patientQuery("M05-S01",r.patientId)} patientId={r.patientId}><Stethoscope aria-hidden="true"/>{fr?"Consult.":"Consult"}</ActionChip>
   )}
   {canBeds&&(
    <ActionChip href={patientQuery("M04-S04",r.patientId)} patientId={r.patientId}><BedDouble aria-hidden="true"/>{fr?"Lit":"Bed"}</ActionChip>
   )}
  </div>;
 };

 const strip=<section className={styles.strip} aria-labelledby="triage-urgent" data-triage-urgent data-hot={view.hot||undefined}>
  <h2 id="triage-urgent"><TriangleAlert aria-hidden="true"/>{t.urgent}</h2>
  {view.allLocked?<p className={styles.note} role="status"><Lock aria-hidden="true"/>{t.deniedAll}</p>
  :<TileList label={t.urgent}>{view.shown.map(f=>{
   const label=t["u_"+f.key],href=screenRoute(f.screen),late=(f.count??0)>0;
   return f.count===undefined
    ?<StatTile key={f.key} label={label} icon={ICONS[f.key]} state={stateOf(f.phase,t)} href={href} linkLabel={t.open}/>
    :<StatTile key={f.key} label={label} icon={ICONS[f.key]} value={(f.more?t.more:"")+f.count} tone={late?"urgent":"good"} badge={late?t.attention:t.clear} href={href} linkLabel={t.open}/>;
  })}</TileList>}
 </section>;

 return <section className={styles.home} aria-labelledby="triage-home" data-triage-home>
  <div className={styles.head}>
   <div><h2 id="triage-home">{t.home}</h2><p className={styles.area}>{t.title}</p><p className={styles.sub}>{t.subtitle}</p></div>
   <div className={styles.controls}>
    {intake&&<Link className={styles.primary} href={intakeHref} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,intakeHref)} data-triage-quick><Siren aria-hidden="true"/>{t.qIntake}</Link>}
    <button type="button" className={styles.refresh} onClick={home.reload}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  <p className={styles.asOf} role="status" data-triage-updated>{home.refresh.lastOk?t.asOf.replace("{t}",clockOnly(home.refresh.lastOk)):t.never}</p>
  {(canM03||canBeds||canConsult)&&(
   <nav className={styles.quickNav} aria-label={t.quick}>
    {canM03&&<Link className={styles.quickBtn} href={screenRoute(SCREENS.queue)} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,screenRoute(SCREENS.queue))}><ListOrdered aria-hidden="true"/>{t.queue}</Link>}
    {allowedQuick.filter(a=>a.key!=="qIntake").map(a=>{
     const href=screenRoute(a.screen);
     const Icon=a.key==="qAssess"?ClipboardCheck:a.key==="qReassess"?RotateCcw:MessagesSquare;
     return <Link key={a.key} className={styles.quickBtn} href={href} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,href)}><Icon aria-hidden="true"/>{t[a.key]}</Link>;
    })}
    {canConsult&&<Link className={styles.quickBtn} href={screenRoute("M05-S01")} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,screenRoute("M05-S01"))}><Stethoscope aria-hidden="true"/>{fr?"Consultations":"Consultations"}</Link>}
    {canBeds&&<Link className={styles.quickBtn} href={screenRoute("M04-S04")} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,screenRoute("M04-S04"))}><BedDouble aria-hidden="true"/>{fr?"Tableau des lits":"Bed board"}</Link>}
   </nav>
  )}
  {!home.online&&<p className={styles.warn} role="alert" data-triage-offline><WifiOff aria-hidden="true"/>{t.offline}</p>}
  {failed.length>0&&!home.stale&&home.online&&<p className={styles.warn} role="alert" data-triage-read-failed><TriangleAlert aria-hidden="true"/>{t.readFailed.replace("{l}",failed.map(k=>t["s_"+k]).join(", "))}</p>}
  {home.stale&&<p className={styles.warn} role="alert" data-triage-stale><TriangleAlert aria-hidden="true"/>{t.stale}</p>}

  {strip}

  {loaded.queue?.phase!=="denied"&&<Panel id="triage-ed-board" title={t.ed} description={t.edHint} icon={Activity} span={12}>
   {hasRows(loaded.queue)&&queue.length>0&&(
    <div className={styles.flowStrip} role="region" aria-label={fr?"Flux urgences en direct":"Live ED flow"}>
     <button type="button" className={styles.flowMetric} data-tone={readinessCounts.firstLook>0?"warning":undefined} onClick={()=>{setStageFilter("");setQueueFilter("waiting");}}>
      <span>{fr?"Premier regard à faire":"First look pending"}</span>
      <strong>{readinessCounts.firstLook}</strong>
     </button>
     <button type="button" className={styles.flowMetric} onClick={()=>{setStageFilter("");setQueueFilter("waiting");}}>
      <span>{fr?"En attente d'appel":"Waiting for call"}</span>
      <strong>{readinessCounts.waitingCall}</strong>
     </button>
     <button type="button" className={styles.flowMetric} onClick={()=>{setStageFilter("");setQueueFilter("assessing");}}>
      <span>{fr?"En évaluation":"In assessment"}</span>
      <strong>{readinessCounts.inAssess}</strong>
     </button>
     <button type="button" className={styles.flowMetric} data-tone={readinessCounts.readyHandoff>0?"good":undefined} onClick={()=>{setStageFilter("");setQueueFilter("handoff");}}>
      <span>{fr?"Prêts consultation / lit":"Ready for consult / bed"}</span>
      <strong>{readinessCounts.readyHandoff}</strong>
     </button>
     <button type="button" className={styles.flowMetric} data-tone={readinessCounts.holds>0?"urgent":undefined} onClick={()=>{setStageFilter("");setQueueFilter("holds");}}>
      <span>{fr?"Blocages sécurité":"Safety holds"}</span>
      <strong>{readinessCounts.holds}</strong>
     </button>
    </div>
   )}
   {stages&&stages.length>0&&(
    <div className={styles.stagePipeline} role="region" aria-label={t.stages}>
     <span className={styles.stageHeading}>{t.stages}</span>
     <div className={styles.stageList}>
      {stages.map(s=>{
       const active=stageFilter===s.stage;
       return <button key={s.stage} type="button" className={active?styles.stageBtnActive:styles.stageBtn} aria-pressed={active} onClick={()=>setStageFilter(active?"":s.stage)}>
        <span>{t["stage_"+s.stage]??s.stage}</span>
        <strong>{(s.more?"+":"")+s.count}</strong>
       </button>;
      })}
      {stageFilter&&<button type="button" className={styles.stageClear} onClick={()=>setStageFilter("")}>{fr?"Tout afficher":"Clear stage"}</button>}
     </div>
    </div>
   )}
   <div className={styles.ed} data-triage-edboard>
    <div className={styles.edSummary}>
     <DistributionBar label={t.edPriority} segments={ed?.segments??[]} empty={t.empty} state={edState}/>
     {ed&&<p className={styles.edFact}><Info aria-hidden="true"/><span>{(ed.more?t.edOnBoardMore:t.edOnBoard).replace("{n}",String(ed.total))}</span></p>}
     {ed&&ed.total>0&&<p className={styles.edFact}><Clock aria-hidden="true"/><span>{t.edLongest}: <strong>{ed.longestWaitMinutes===null?t.edNobodyWaiting:durationText(ed.longestWaitMinutes,lang)}</strong></span></p>}
     {ed&&ed.unnamed&&labels!==undefined&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.edCodes}</p>}
     {ed?.more&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.truncated}</p>}
    </div>
    <div className={styles.edNext}>
     <h3>{t.edNext}</h3>
     <WorklistTable<EdRow> clinical caption={t.edNextCaption} rows={ed?.next??[]} rowKey={r=>r.caseId} rowTone={queueRowTone}
      state={ed?(ed.next.length?undefined:{kind:"empty",message:t.empty}):edState}
      columns={[
       {key:"pos",label:t.patient,render:r=><span className={styles.cellStack}><strong>{patientDisplay(r.patientId)}</strong><span className={styles.ref}>{queueLabel(queue.findIndex(q=>q.caseId===r.caseId),lang)}</span></span>},
       {key:"priority",label:t.edPriorityCol,render:r=><span className={styles.pill}><Badge tone={r.priorityName?"info":"warning"}>{r.priorityName??t.edUnranked}</Badge></span>},
       {key:"wait",label:t.wait,numeric:true,render:r=><WaitCell arrivedAt={r.arrivedAt} now={now} lang={lang}/>},
       {key:"stage",label:t.stage,render:r=>t["stage_"+r.stage]??r.stage},
       {key:"point",label:t.edPoint,render:r=>r.consultationPoint??t.edNoPoint},
       {key:"go",label:fr?"Orientation":"Handoff",render:r=>renderRowActions(r)},
      ]}/>
    </div>
   </div>
  </Panel>}

  <div className={styles.board}>
   <div className={styles.main} data-triage-queue>
    {loaded.queue?.phase==="denied"?<p className={styles.note} role="status"><Lock aria-hidden="true"/>{t.deniedAll}</p>
    :<Panel id="triage-queue" title={t.queue} icon={ListOrdered} span={8} action={<OpenAll screen={SCREENS.queue} t={t}/>}>
     {queue.length>0&&<div className={styles.queueToolbar}>
      <TabList tabs={queueTabs} active={queueFilter} onChange={setQueueFilter} label={fr?"Filtrer la file de triage":"Filter triage queue"} idPrefix="triage-queue"/>
      <div className={styles.toolbarRight}>
       <label className={styles.queueSearch}>
        <Search aria-hidden="true"/>
        <input type="search" value={queueQuery} onChange={e=>setQueueQuery(e.target.value)} placeholder={fr?"Rechercher patient, priorité ou étape…":"Search patient, priority, or stage…"} aria-label={fr?"Rechercher dans la file de triage":"Search triage queue"} autoComplete="off"/>
       </label>
       <div className={styles.viewToggle} role="group" aria-label={fr?"Mode d'affichage":"View mode"}>
        <button type="button" className={viewMode==="table"?styles.viewBtnActive:styles.viewBtn} aria-pressed={viewMode==="table"} onClick={()=>setViewMode("table")}><List aria-hidden="true"/>{fr?"Tableau":"Table"}</button>
        <button type="button" className={viewMode==="cards"?styles.viewBtnActive:styles.viewBtn} aria-pressed={viewMode==="cards"} onClick={()=>setViewMode("cards")}><LayoutGrid aria-hidden="true"/>{fr?"Cartes":"Cards"}</button>
       </div>
      </div>
     </div>}
     {viewMode==="table"||!filteredQueue.length?(
      <WorklistTable<QueueRow> clinical caption={t.queueCaption} rows={visibleQueue} rowKey={r=>r.caseId}
       rowTone={queueRowTone}
       state={hasRows(loaded.queue)&&queue.length?(filteredQueue.length?undefined:{kind:"empty",message:fr?"Aucun patient ne correspond à ce filtre.":"No patients match the active filter."}):stateOf(loaded.queue?.phase,t)}
       columns={[
        {key:"pos",label:t.patient,render:r=><span className={styles.cellStack}><strong>{patientDisplay(r.patientId)}</strong><span className={styles.ref}>{queueLabel(queue.indexOf(r),lang)}</span></span>},
        {key:"priority",label:t.edPriorityCol,render:r=>{const pName=priorityNameOf(r.priorityCode);return <span className={styles.pill}><Badge tone={r.emergency?"urgent":pName?"info":"warning"}>{pName??t.edUnranked}</Badge></span>;}},
        {key:"arrival",label:t.arrival,render:r=><time dateTime={r.arrivedAt}>{clockOnly(r.arrivedAt)}</time>},
        {key:"wait",label:t.wait,numeric:true,render:r=><WaitCell arrivedAt={r.arrivedAt} now={now} lang={lang}/>},
        {key:"stage",label:t.stage,render:r=>t["stage_"+r.stage]??r.stage},
        {key:"status",label:t.status,render:r=><span className={styles.pill}><StatusPill r={r} t={t}/></span>},
        {key:"go",label:fr?"Orientation":"Handoff",render:r=>renderRowActions(r)},
       ]}/>
     ):(
      <ul className={styles.edCardGrid} aria-label={t.queueCaption}>
       {visibleQueue.map(r=>{
        const tone=queueRowTone(r);
        const pName=priorityNameOf(r.priorityCode);
        return <li key={r.caseId} className={styles.edCard} data-tone={tone}>
         <div className={styles.edCardHead}>
          <div className={styles.cellStack}>
           <strong>{patientDisplay(r.patientId)}</strong>
           <span className={styles.ref}>{queueLabel(queue.indexOf(r),lang)}</span>
          </div>
          <span className={styles.pill}><StatusPill r={r} t={t}/></span>
         </div>
         <dl className={styles.edCardMeta}>
          <div><dt>{t.edPriorityCol}</dt><dd>{pName??t.edUnranked}</dd></div>
          <div><dt>{t.wait}</dt><dd><WaitCell arrivedAt={r.arrivedAt} now={now} lang={lang}/></dd></div>
          <div><dt>{t.arrival}</dt><dd><time dateTime={r.arrivedAt}>{clockOnly(r.arrivedAt)}</time></dd></div>
          <div><dt>{t.stage}</dt><dd>{t["stage_"+r.stage]??r.stage}</dd></div>
          {r.consultationPoint&&<div><dt>{t.edPoint}</dt><dd>{r.consultationPoint}</dd></div>}
         </dl>
         {renderRowActions(r)}
        </li>;
       })}
      </ul>
     )}
     {hasRows(loaded.queue)&&loaded.queue!.more&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.truncated}</p>}
     {filteredQueue.length>QUEUE_ROWS&&(
      <div className={styles.expandRow}>
       <p className={styles.muted}>{t.shownOf.replace("{n}",String(visibleQueue.length)).replace("{t}",String(filteredQueue.length))}</p>
       <button type="button" className={styles.expandBtn} onClick={()=>setShowAllRows(v=>!v)}>
        {showAllRows?(fr?`Afficher les ${QUEUE_ROWS} premiers`:`Show top ${QUEUE_ROWS}`):(fr?`Afficher tout (${filteredQueue.length})`:`Show all (${filteredQueue.length})`)}
       </button>
      </div>
     )}
     {queue.length>0&&<p className={styles.note}><Info aria-hidden="true"/>{t.identityNote}</p>}
    </Panel>}
   </div>

   <div className={styles.side}>
    {!side.has("reassess")&&!side.has("handovers")&&!allLocked&&<p className={styles.note} role="status"><Lock aria-hidden="true"/>{t.panelsLocked}</p>}
    {side.has("reassess")&&<Panel id="triage-reassess" title={t.dueReassess} icon={RotateCcw} span={4} tone={reassessRows.length?"urgent":undefined} action={<OpenAll screen={SCREENS.reassess} t={t}/>}>
     <SmallList read={loaded.reassess} caption={t.dueCaption} screen={SCREENS.reassess} primaryLabel={fr?"Réévaluer":"Reassess"} t={t} lang={lang} now={now} pos={pos} patientDisplay={patientDisplay} canConsult={canConsult} canBeds={canBeds}/>
    </Panel>}
    {side.has("handovers")&&<Panel id="triage-handovers" title={t.handovers} icon={MessagesSquare} span={4} action={<OpenAll screen={SCREENS.handover} t={t}/>}>
     <SmallList read={loaded.handovers} caption={t.handoverCaption} screen={SCREENS.handover} primaryLabel={fr?"Transmettre":"Handover"} t={t} lang={lang} now={now} pos={pos} patientDisplay={patientDisplay} canConsult={canConsult} canBeds={canBeds}/>
    </Panel>}
   </div>
  </div>
 </section>;
}

/** One status per row, most serious first: hold, escalation, pause, then first look and payment. Always icon + text. */
function StatusPill({r,t}:{r:QueueRow;t:T}){
 if(r.safetyHold)return <Badge tone="urgent"><span className={styles.pillInner}><ShieldAlert aria-hidden="true"/>{t.hold}</span></Badge>;
 if(r.manualEscalation)return <Badge tone="urgent"><span className={styles.pillInner}><Siren aria-hidden="true"/>{t.escalated}</span></Badge>;
 if(r.paused)return <Badge tone="warning"><span className={styles.pillInner}><PauseCircle aria-hidden="true"/>{t.paused}</span></Badge>;
 const k=readinessKey(r);
 const tone=k==="emergencyNoPayment"?"urgent":k==="firstLookNeeded"||k==="paymentUnchecked"?"warning":"info";
 const Icon=tone==="urgent"?Siren:tone==="warning"?TriangleAlert:CheckCircle2;
 return <Badge tone={tone}><span className={styles.pillInner}><Icon aria-hidden="true"/>{t[k]??k}</span></Badge>;
}

function SmallList({read,caption,screen,primaryLabel,t,lang,now,pos,patientDisplay,canConsult,canBeds}:{
 read:Read|undefined;caption:string;screen:string;primaryLabel:string;t:T;lang:Lang;now:Date;pos:Map<string,number>;
 patientDisplay:(id:string)=>string;canConsult:boolean;canBeds:boolean;
}){
 const rows=rowsOf(read);
 const fr=lang==="fr";
 return <>
  <WorklistTable<QueueRow> clinical caption={caption} rows={rows.slice(0,PANEL_ROWS)} rowKey={r=>r.caseId}
   state={hasRows(read)&&rows.length?undefined:stateOf(read?.phase,t)}
   columns={[
    {key:"pos",label:t.patient,render:r=><span className={styles.cellStack}>
     <strong>{patientDisplay(r.patientId)}</strong>
     <span className={styles.sideMeta}>
      {pos.has(r.caseId)?queueLabel(pos.get(r.caseId)!,lang):""}
      {pos.has(r.caseId)?" · ":""}
      {t["stage_"+r.stage]??r.stage}
     </span>
    </span>},
    {key:"wait",label:t.wait,numeric:true,render:r=><WaitCell arrivedAt={r.arrivedAt} now={now} lang={lang}/>},
    {key:"go",label:t.open,render:r=><div className={styles.rowActions}>
     <ActionChip href={caseQuery(screen,r.caseId,r.patientId)} patientId={r.patientId} primary>{primaryLabel}<ArrowRight aria-hidden="true"/></ActionChip>
     {canConsult&&<ActionChip href={patientQuery("M05-S01",r.patientId)} patientId={r.patientId}><FileText aria-hidden="true"/>{fr?"Dossier":"Chart"}</ActionChip>}
     {canBeds&&screen===SCREENS.handover&&<ActionChip href={patientQuery("M04-S04",r.patientId)} patientId={r.patientId}><BedDouble aria-hidden="true"/>{fr?"Lit":"Bed"}</ActionChip>}
    </div>},
   ]}/>
  {rows.length>PANEL_ROWS&&<p className={styles.muted}>{t.shownOf.replace("{n}",String(PANEL_ROWS)).replace("{t}",(read?.more?t.more:"")+rows.length)}</p>}
 </>;
}
