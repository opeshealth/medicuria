"use client";
import {useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import Link from "next/link";
import {ArrowLeftRight,ArrowRight,BedDouble,BellRing,CalendarDays,ClipboardCheck,ClipboardList,HeartPulse,Info,ListChecks,Lock,MessagesSquare,Pill,RefreshCw,TriangleAlert,Users} from "lucide-react";
import {Badge,Panel,PanelAction,StatTile,StateMessage,TileList,WorklistTable,type Column,type StateProps} from "../kit/index";
import {calculateNews2} from "../kit/clinical-scores";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {setPatientHandoff} from "../../encounters/patient-handoff";
import {csrfHeader} from "../../../lib/clinical-bff";
import {handoffToObservationCapture} from "../../../lib/m05/observation-handoff";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {
 MAX_ALLERGY_READS,NURSE_TEXT,PANEL_ROWS,SCREENS,SOURCES,adtToday,allergyUrl,boardUrl,buildBoard,dueText,hasRows,isChargeView,isToday,
 mayRead,mergeTasks,needsAttention,openDutyAlerts,openObservationAlerts,parserFor,patientRef,readPhase,rosterUrl,rostersToday,screenRoute,
 quickActionKeys,readableParts,shiftsToday,sortDoses,sourcesFor,urgentFigures,urgentView,validId,wardFigures,wardTasksUrl,
 type Allergy,type BoardRow,type Dose,type DutyAlert,type Encounter,type Handover,type ObservationAlert,type Phase,type Read,
 type Roster,type Shift,type Task,type Throughput,type Ward,
} from "../../../lib/dashboards/nurse.mjs";
import styles from "./nurse.module.css";
import {useSidebarRoutes} from "../../app-shell/ShellControls";

export {isNursingArea} from "../../../lib/dashboards/nurse.mjs";
type Lang="en"|"fr";
type T=Record<string,string>;
type Loaded=Record<string,Read<any>|undefined>;
type Staffing={phase:Phase;on?:(Shift&{department:string})[];later?:(Shift&{department:string})[]};
const WARD_KEY="medicuria.nurse.ward";
const ALLERGY_PARALLEL=6;
/** The lists that share the main card, in page order. */
const TABS=["board","doses","obs","tasks","verify"] as const;
type Tab=typeof TABS[number];
/** A count for a tab only after a successful read; "+" when the service has more than it sent. */
const tally=(read:Read<any>|undefined,shown:number,useTotal=false)=>{
 if(!read||!hasRows(read))return null;
 const n=useTotal?Math.max(read.total??shown,shown):shown;
 return String(n)+(read.more&&n<=shown?"+":"");
};

/** One bounded GET on the existing BFF; offline and network failures read as unavailable, never as empty. */
async function readList(key:string,url:string,signal:AbortSignal):Promise<Read<any>>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body:unknown=null;try{body=await res.json();}catch{body=null;}
  return readPhase(res.status,body,parserFor(key));
 }catch{return {phase:"unavailable"};}
}
const storedWard=()=>{try{return window.localStorage.getItem(WARD_KEY);}catch{return null;}};
const storeWard=(id:string)=>{try{window.localStorage.setItem(WARD_KEY,id);}catch{/* private mode: the choice lasts for this page only */}};

/** Every read of the nursing home. Restarts when the session (user, facility, grants) changes or on Refresh. */
export function useNurseHome(state:ShellState,workArea:string|undefined,enabled:boolean){
 const keys=sourcesFor(workArea);
 const session=[state.scopeKey,state.user,state.facility,workArea,...keys.map(k=>k+":"+state.statuses[SOURCES[k].module])].join("|");
 const [loaded,setLoaded]=useState<Loaded>({});
 const [ward,setWard]=useState<string|null>(null);
 const [board,setBoard]=useState<Read<any>|undefined>();
 const [wardTasks,setWardTasks]=useState<Read<any>|undefined>();
 const [allergies,setAllergies]=useState<Map<string,Read<Allergy>>>(new Map());
 const [staffing,setStaffing]=useState<Staffing>({phase:"loading"});
 const [tick,setTick]=useState(0);
 const [asOf,setAsOf]=useState<number|null>(null);
 const shown=useRef(""),shownWard=useRef("");
 useAutoRefresh(()=>setTick(n=>n+1),enabled);

 useEffect(()=>{
  if(!enabled)return;
  const c=new AbortController();
  if(shown.current!==session){shown.current=session;setLoaded({});}
  setAsOf(Date.now());
  for(const k of keys){
   if(!mayRead(state.statuses,k)){setLoaded(p=>({...p,[k]:{phase:"denied"}}));continue;}
   void readList(k,SOURCES[k].url,c.signal).then(r=>{if(!c.signal.aborted)setLoaded(p=>({...p,[k]:r}));});
  }
  return ()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[session,tick,enabled]);

 // The ward: the one chosen before on this device if it is still listed, else the first ward with patients.
 const wards=(hasRows(loaded.occupancy)?loaded.occupancy!.rows:[]) as Ward[];
 const wardIds=wards.map(w=>w.wardId).join(",");
 useEffect(()=>{
  if(!wards.length||(ward&&wards.some(w=>w.wardId===ward)))return;
  const kept=storedWard();
  setWard(wards.find(w=>w.wardId===kept)?.wardId??wards.find(w=>w.occupied>0)?.wardId??wards[0].wardId);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[wardIds]);

 useEffect(()=>{
  const view=session+"|"+ward;
  if(shownWard.current!==view){shownWard.current=view;setBoard(undefined);setWardTasks(undefined);setAllergies(new Map());}
  if(!enabled||!ward||!validId(ward))return;
  const c=new AbortController();
  void readList("board",boardUrl(ward)!,c.signal).then(async r=>{
   if(c.signal.aborted)return;setBoard(r);
   if(!hasRows(r))return;
   const patients=[...new Set((r.rows as {patientId:string|null}[]).map(b=>b.patientId).filter((p):p is string=>!!p))].slice(0,MAX_ALLERGY_READS);
   // Allergy status is read per occupied bed, only when the server lets this session open M07; otherwise each row says not available.
   if(!(state.statuses.M07==="available"||state.statuses.M07==="check")){setAllergies(new Map(patients.map(p=>[p,{phase:"denied"}])));return;}
   const queue=[...patients];
   const worker=async()=>{for(let p=queue.shift();p;p=queue.shift()){const a=await readList("allergy",allergyUrl(p)!,c.signal);if(c.signal.aborted)return;const id=p;setAllergies(m=>new Map(m).set(id,a));}};
   await Promise.all(Array.from({length:Math.min(ALLERGY_PARALLEL,queue.length)},worker));
  });
  if(state.statuses.M10==="available"||state.statuses.M10==="check")void readList("wardTasks",wardTasksUrl(ward)!,c.signal).then(r=>{if(!c.signal.aborted)setWardTasks(r);});
  else setWardTasks({phase:"denied"});
  return ()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[ward,tick,session,enabled]);

 // Staffing: shifts of the published rosters that cover today (charge view only).
 const rosters=loaded.rosters;
 useEffect(()=>{
  if(!rosters){setStaffing({phase:"loading"});return;}
  if(!hasRows(rosters)){setStaffing({phase:rosters.phase});return;}
  const today=rostersToday(rosters.rows as Roster[]).slice(0,4);
  if(!today.length){setStaffing({phase:"empty"});return;}
  const c=new AbortController();setStaffing({phase:"loading"});
  void Promise.all(today.map(r=>readList("roster",rosterUrl(r.id)!,c.signal).then(x=>({x,department:r.department})))).then(all=>{
   if(c.signal.aborted)return;
   if(!all.every(a=>hasRows(a.x))){setStaffing({phase:all.find(a=>!hasRows(a.x))!.x.phase});return;}
   const shifts=all.flatMap(a=>(a.x.rows as Shift[]).map(s=>({...s,department:a.department})));
   const split=shiftsToday(shifts) as {on:(Shift&{department:string})[];later:(Shift&{department:string})[]};
   setStaffing({phase:split.on.length+split.later.length?"ready":"empty",...split});
  });
  return ()=>c.abort();
 },[rosters]);

 const choose=(id:string)=>{if(validId(id)){storeWard(id);setWard(id);}};
 return {loaded:{...loaded,wardTasks} as Loaded,ward,wards,choose,board,allergies,staffing,asOf,refresh:()=>setTick(n=>n+1)};
}

// ---------------------------------------------------------------- presentation helpers
const stateOf=(phase:Phase|undefined,t:T):StateProps=>{
 const p=phase??"loading";
 if(p==="loading")return {kind:"loading",message:t.loading};
 if(p==="empty")return {kind:"empty",message:t.empty};
 if(p==="denied")return {kind:"denied",message:t.denied};
 if(p==="login")return {kind:"login",message:t.login};
 if(p==="off")return {kind:"unavailable",message:t.off};
 return {kind:"unavailable",message:t.unavailable};
};
function Go({screen,patientId,children}:{screen:string;patientId?:string|null;children:ReactNode}){
 const base=screenRoute(screen);
 return <Link className={styles.rowLink} href={base} onClick={e=>{if(patientId)setPatientHandoff(patientId);workspaceNavigationIntent(e,base);}}>{children}<ArrowRight aria-hidden="true"/></Link>;
}
function OpenAll({screen,t}:{screen:string;t:T}){
 const href=screenRoute(screen);
 return <PanelAction href={href}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>;
}
/** Time of day for today, the full date otherwise; in the hospital's format and time zone. */
const clock=(iso:string|null)=>{if(!iso)return "—";const s=showTime(iso);return isToday(iso)?s.slice(s.indexOf(" ")+1):s;};
function Ref({id}:{id:string|null}){
 const label=usePatientNames([id])(id),at=label.lastIndexOf(" · ");
 return <span className={styles.ref}>{at>0?label.slice(0,at+3):""}{patientRef(id)}</span>;
}
function Shown({read,shown,t}:{read:Read<any>|undefined;shown:number;t:T}){
 if(!read||!hasRows(read)||!read.rows?.length)return null;
 const total=Math.max(read.total??read.rows.length,read.rows.length);
 if(total<=shown&&!read.more)return null;
 return <p className={styles.muted}>{(t.shownOf??"").replace("{n}",String(shown)).replace("{t}",(read.more?t.more:"")+total)}</p>;
}

// ---------------------------------------------------------------- the home
export function NurseDashboard({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
 useFacilityProfile();
 const t=NURSE_TEXT[lang] as T;
 const charge=isChargeView(workArea);
 const [tab,setTab]=useState<Tab>("board");
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 const home=useNurseHome(state,workArea,state.signedIn&&state.identityReady);
 const sidebar=useSidebarRoutes();
 const {loaded}=home;
 const rows=<R,>(key:string)=>(hasRows(loaded[key])?loaded[key]!.rows:[]) as R[];
 const wardRead=hasRows(loaded.wardTasks)?loaded.wardTasks:undefined;
 const tasks=mergeTasks(rows<Task>("myTasks"),wardRead?wardRead.rows as Task[]:[]);
 const taskRead:Read<Task>|undefined=hasRows(loaded.myTasks)||wardRead?{phase:tasks.length?"ready":"empty",rows:tasks,more:!!(loaded.myTasks?.more||wardRead?.more)}:loaded.myTasks;
 const doses=sortDoses(rows<Dose>("doses"));
 const obs=openObservationAlerts(rows<ObservationAlert>("observations"));
 const duty=openDutyAlerts(rows<DutyAlert>("duty"));
 const currentWard=home.wards.find(w=>w.wardId===home.ward);
 const boardRows=useMemo(()=>hasRows(home.board)?buildBoard(home.board!.rows as never,{
  tasks:taskRead&&hasRows(taskRead)?tasks:null,doses:hasRows(loaded.doses)?doses:null,observations:hasRows(loaded.observations)?rows<ObservationAlert>("observations"):null,allergies:home.allergies,
 }):[],
 // eslint-disable-next-line react-hooks/exhaustive-deps
 [home.board,loaded,home.allergies]);
 const notRead=[["myTasks",t.tasks],["doses",t.doses],["observations",t.alerts]].filter(([k])=>!hasRows(loaded[k])&&loaded[k]?.phase!=="loading"&&loaded[k]!==undefined).map(([,label])=>label);

 const figures=urgentFigures(loaded);
 const ICONS:Record<string,typeof Pill>={doses:Pill,myTasks:ClipboardList,observations:HeartPulse,duty:BellRing,handovers:MessagesSquare};

 // v2.4 role quick actions (R06 ward nurse, R07 supervisor in the charge view), each to an existing catalogue screen, shown only when its module is available.
 const QUICK:Record<string,{screen:string;Icon:typeof Pill}>={board:{screen:SCREENS.board,Icon:BedDouble},qVitals:{screen:SCREENS.capture,Icon:HeartPulse},qDose:{screen:SCREENS.doses,Icon:Pill},
  qRecordTask:{screen:SCREENS.recordTask,Icon:ClipboardList},qHandover:{screen:SCREENS.handovers,Icon:MessagesSquare},qOverdue:{screen:SCREENS.tasks,Icon:ClipboardList},
  qCarePlan:{screen:SCREENS.carePlan,Icon:ClipboardCheck},qReviewHandover:{screen:SCREENS.handovers,Icon:MessagesSquare}};
 const quickTasks=quickActionKeys(charge).map(k=>({...QUICK[k],key:k,label:k==="board"?t.board:t[k]})).filter(task=>state.statuses[task.screen.split("-")[0]]==="available"&&!sidebar.includes(screenRoute(task.screen)));
 // A list this role may not read is left out of the top row; a failed, loading or switched-off list always stays in it.
 const view=urgentView(figures);
 const needsUrgentAttention=view.shown.some(f=>f.count===undefined||(f.count??0)>0);
 const wardTiles=charge?wardFigures(currentWard):null;
 const hot=figures.some(f=>(f.count??0)>0);
 const verifyRows=rows<Task>("verify");
 const tabs:Record<Tab,{label:string;count:string|null;late:boolean}>={
  board:{label:t.board,count:tally(home.board,boardRows.filter(r=>r.occupied).length),late:boardRows.some(needsAttention)},
  doses:{label:t.medRound,count:tally(loaded.doses,doses.length,true),late:hasRows(loaded.doses)&&doses.some(d=>d.overdue)},
  obs:{label:t.obs,count:tally(loaded.observations,obs.length),late:obs.some(a=>a.kind==="CRITICAL")},
  tasks:{label:t.myTasks,count:tally(taskRead,tasks.length),late:tasks.some(x=>x.overdue)},
  verify:{label:t.verify,count:tally(loaded.verify,verifyRows.length,true),late:false},
 };
 // A tab or side list this role may not read is left out, as in the top row; failed or loading reads stay visible.
 const tabParts=readableParts([{key:"board",phase:loaded.occupancy?.phase},{key:"doses",phase:loaded.doses?.phase},{key:"obs",phase:loaded.observations?.phase},{key:"tasks",phase:taskRead?.phase},{key:"verify",phase:loaded.verify?.phase}]);
 const shownTabs=TABS.filter(k=>tabParts.shown.includes(k));
 const active:Tab|undefined=shownTabs.includes(tab)?tab:shownTabs[0];
 const adtPhase=loaded.encounters?.phase==="denied"&&loaded.throughput?.phase==="denied"?"denied":loaded.encounters?.phase;
 const sideParts=readableParts([{key:"handovers",phase:loaded.handovers?.phase},{key:"duty",phase:loaded.duty?.phase},{key:"adt",phase:adtPhase},
  ...(charge?[{key:"staffing",phase:home.staffing.phase as Phase},{key:"capacity",phase:loaded.census?.phase}]:[])]);
 const side=(k:string)=>sideParts.shown.includes(k);
 const today=home.asOf?new Date(home.asOf).toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"}):null;
 const urgentStrip=(
  <section className={styles.strip} aria-labelledby="nurse-urgent" data-nurse-urgent data-hot={hot||undefined} data-locked={view.allLocked||undefined}>
   <h2 id="nurse-urgent"><TriangleAlert aria-hidden="true"/>{t.urgent}</h2>
   {view.allLocked?<p className={styles.note} role="status" data-nurse-locked><Lock aria-hidden="true"/>{t.deniedAll}</p>
   :<TileList label={t.urgent}>
    {view.shown.map(f=>{
     const label=t["u_"+f.key],href=screenRoute(f.screen),late=(f.count??0)>0;
     return f.count===undefined
      ?<StatTile key={f.key} label={label} icon={ICONS[f.key]} state={stateOf(f.phase,t)} href={href} linkLabel={t.open}/>
      :<StatTile key={f.key} label={label} icon={ICONS[f.key]} value={(f.more?t.more:"")+f.count} tone={late?"urgent":"good"} badge={late?t.attention:t.clear} href={href} linkLabel={t.open}/>;
    })}
   </TileList>}
  </section>
 );
 return <section className={styles.home} aria-labelledby="nurse-home" data-nurse-home={charge?"charge":"ward"}>
  <div className={styles.head}>
   <div><h2 id="nurse-home">{t.home}</h2><p className={styles.area}>{t.title}</p><p className={styles.sub}>{charge?t.chargeSubtitle:t.subtitle}</p></div>
   <div className={styles.controls}>
    {home.wards.length>0&&<div className={styles.wardPick}><label htmlFor="nurse-ward">{t.ward}</label>
     <select id="nurse-ward" value={home.ward??""} onChange={e=>home.choose(e.target.value)}>
      {home.wards.map(w=><option key={w.wardId} value={w.wardId}>{w.ward}{w.name?" — "+w.name:""}</option>)}
     </select></div>}
    {today&&<p className={styles.date}><CalendarDays aria-hidden="true"/>{today}</p>}
    <button type="button" className={styles.refresh} onClick={home.refresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  {home.asOf&&<p className={styles.asOf} role="status">{t.asOf.replace("{t}",clock(new Date(home.asOf).toISOString()))}</p>}

  {needsUrgentAttention&&urgentStrip}
  {wardTiles&&currentWard&&<section className={styles.strip} aria-labelledby="nurse-ward-figures" data-nurse-ward-figures>
   <h2 id="nurse-ward-figures">{t.wardFigures}</h2>
   <TileList label={t.wardFigures}>
    {wardTiles.map(f=><StatTile key={f.key} label={t[f.key]} icon={BedDouble} hint={currentWard.ward+(currentWard.name?" — "+currentWard.name:"")}
     value={f.of===undefined?f.value:t.ofBeds.replace("{n}",String(f.value)).replace("{t}",String(f.of))} meter={f.of!==undefined&&f.of>0?{now:f.value,max:f.of}:undefined} href={screenRoute(SCREENS.board)} linkLabel={t.open}/>)}
   </TileList>
  </section>}
  {quickTasks.length>0&&<nav className={styles.quickTasks} aria-label={lang==="fr"?"Actions rapides":"Quick actions"}><ul>{quickTasks.map(({key,screen,label,Icon})=><li key={key}><Link href={screenRoute(screen)} onClick={e=>workspaceNavigationIntent(e,screenRoute(screen))}><Icon aria-hidden="true"/>{label}</Link></li>)}</ul></nav>}
  <div className={styles.board}>
   <div className={styles.queue} data-nurse-queue>
   {tabParts.allLocked?<p className={styles.note} role="status" data-nurse-lists-locked><Lock aria-hidden="true"/>{t.listsLocked}</p>
   :<div className={styles.tabs} role="tablist" aria-label={t.lists}>{shownTabs.map((k,i)=>{
    const selected=k===active;
    const move=(idx:number)=>{const next=shownTabs[idx];if(!next)return;setTab(next);tabRefs.current[idx]?.focus();};
    return <button key={k} ref={el=>{tabRefs.current[i]=el;}} type="button" role="tab" id={`nurse-tab-${k}`} aria-selected={selected} aria-controls={`nurse-panel-${k}`} tabIndex={selected?0:-1} data-late={tabs[k].late||undefined} onClick={()=>setTab(k)} onKeyDown={e=>{
     if(e.key==="ArrowRight"){e.preventDefault();move((i+1)%shownTabs.length);}
     else if(e.key==="ArrowLeft"){e.preventDefault();move((i-1+shownTabs.length)%shownTabs.length);}
     else if(e.key==="Home"){e.preventDefault();move(0);}
     else if(e.key==="End"){e.preventDefault();move(shownTabs.length-1);}
    }}>{tabs[k].label}{tabs[k].count!==null&&<span> ({tabs[k].count})</span>}</button>;})}</div>}
   {tabParts.shown.includes("board")&&<div role="tabpanel" id="nurse-panel-board" aria-labelledby="nurse-tab-board" hidden={active!=="board"}>
   <Panel id="nurse-board" title={t.board} icon={BedDouble} span={8} action={<OpenAll screen={SCREENS.board} t={t}/>}
    description={currentWard?`${currentWard.ward}${currentWard.name?" — "+currentWard.name:""}: ${currentWard.occupied} ${t.occupied.toLowerCase()}, ${currentWard.free} ${t.freeBeds.toLowerCase()}`:undefined}>
    {!hasRows(loaded.occupancy)?<StateMessage {...stateOf(loaded.occupancy?.phase,t)}/>
     :!home.wards.length?<StateMessage kind="empty" message={t.noWards}/>
     :!home.board||!hasRows(home.board)?<StateMessage {...stateOf(home.board?.phase,t)}/>
     :<WorklistTable<BoardRow> clinical caption={t.boardCaption.replace("{w}",currentWard?.ward??"")} rows={boardRows} rowKey={r=>r.bedId}
       rowTone={r=>needsAttention(r)?"urgent":undefined} columns={boardColumns(t)}/>}
    {notRead.length>0&&hasRows(home.board)&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.notJoined.replace("{l}",notRead.join(", "))}</p>}
    <p className={styles.note}><Info aria-hidden="true"/>{t.boardNotConnected} {t.refNote}</p>
   </Panel>
   </div>}

   {tabParts.shown.includes("doses")&&<div role="tabpanel" id="nurse-panel-doses" aria-labelledby="nurse-tab-doses" hidden={active!=="doses"}>
   <Panel id="nurse-doses" title={t.medRound} icon={Pill} span={4} tone={hasRows(loaded.doses)&&doses.some(d=>d.overdue)?"urgent":undefined} action={<OpenAll screen={SCREENS.doses} t={t}/>}>
    <WorklistTable<Dose> clinical caption={t.medCaption} rows={doses.slice(0,PANEL_ROWS)} rowKey={d=>d.doseId} rowTone={d=>d.overdue?"urgent":undefined}
     state={hasRows(loaded.doses)&&doses.length?undefined:stateOf(loaded.doses?.phase,t)}
     columns={[
      {key:"time",label:t.time,render:d=><span className={styles.cellStack}>{clock(d.scheduledAt)}<span className={styles.muted}>{dueText(d.scheduledAt,lang,new Date(),d.overdue)}</span></span>},
      {key:"patient",label:t.patient,render:d=><Ref id={d.patientId}/>},
      {key:"med",label:t.medication,render:d=>d.medication||"—"},
      {key:"status",label:t.status,render:d=><Badge tone={d.overdue?"urgent":"info"}>{d.overdue?t.overdue:t.due}</Badge>},
      {key:"go",label:t.open,render:d=><Go screen={SCREENS.doses} patientId={d.patientId}>{t.open}</Go>},
     ]}/>
    <Shown read={loaded.doses} shown={Math.min(doses.length,PANEL_ROWS)} t={t}/>
   </Panel>
   </div>}

   {tabParts.shown.includes("obs")&&<div role="tabpanel" id="nurse-panel-obs" aria-labelledby="nurse-tab-obs" hidden={active!=="obs"}>
   <Panel id="nurse-obs" title={t.obs} icon={HeartPulse} span={4} tone={obs.some(a=>a.kind==="CRITICAL")?"urgent":undefined} action={<OpenAll screen={SCREENS.observations} t={t}/>}>
    <WorklistTable<ObservationAlert> clinical caption={t.obsCaption} rows={obs.slice(0,PANEL_ROWS)} rowKey={a=>a.alertId} rowTone={a=>a.kind==="CRITICAL"?"urgent":"warning"}
     state={hasRows(loaded.observations)&&obs.length?undefined:hasRows(loaded.observations)?{kind:"empty",message:t.empty}:stateOf(loaded.observations?.phase,t)}
     columns={[
      {key:"kind",label:t.kind,render:a=><span className={styles.cellStack}><Badge tone={a.kind==="CRITICAL"?"urgent":"warning"}>{a.kind==="CRITICAL"?t.critical:t.uninterpretable}</Badge>{a.direction&&<span>{a.direction==="HIGH"?t.high:t.low}</span>}</span>},
      {key:"patient",label:t.patient,render:a=><Ref id={a.patientId}/>},
      {key:"raised",label:t.raised,render:a=>clock(a.raisedAt)},
      {key:"ack",label:t.status,render:a=>a.acknowledged?t.ack:<strong>{t.notAck}</strong>},
      {key:"go",label:t.open,render:a=><Go screen={SCREENS.observations} patientId={a.patientId}>{t.open}</Go>},
     ]}/>
    <News2QuickCard lang={lang} recordLabel={t.recordObs} occupiedBeds={boardRows.filter((r):r is BoardRow&{patientId:string;encounterId:string}=>r.occupied&&!!r.patientId&&!!r.encounterId)}/>
   </Panel>
   </div>}

   {tabParts.shown.includes("tasks")&&<div role="tabpanel" id="nurse-panel-tasks" aria-labelledby="nurse-tab-tasks" hidden={active!=="tasks"}>
   <Panel id="nurse-tasks" title={t.myTasks} icon={ClipboardList} span={4} tone={tasks.some(x=>x.overdue)?"urgent":undefined} action={<OpenAll screen={SCREENS.tasks} t={t}/>}>
    <WorklistTable<Task> clinical caption={t.tasksCaption} rows={tasks.slice(0,PANEL_ROWS)} rowKey={x=>x.taskId} rowTone={x=>x.overdue?"urgent":undefined}
     state={taskRead&&hasRows(taskRead)&&tasks.length?undefined:stateOf(taskRead?.phase,t)} columns={taskColumns(t,lang,SCREENS.tasks)}/>
    <Shown read={taskRead} shown={Math.min(tasks.length,PANEL_ROWS)} t={t}/>
   </Panel>
   </div>}

   {tabParts.shown.includes("verify")&&<div role="tabpanel" id="nurse-panel-verify" aria-labelledby="nurse-tab-verify" hidden={active!=="verify"}>
   <Panel id="nurse-verify" title={t.verify} icon={ClipboardCheck} span={4} action={<OpenAll screen={SCREENS.verify} t={t}/>}>
    <WorklistTable<Task> clinical caption={t.verifyCaption} rows={verifyRows.slice(0,PANEL_ROWS)} rowKey={x=>x.taskId}
     state={hasRows(loaded.verify)&&verifyRows.length?undefined:stateOf(loaded.verify?.phase,t)} columns={taskColumns(t,lang,SCREENS.verify)}/>
    <Shown read={loaded.verify} shown={Math.min(verifyRows.length,PANEL_ROWS)} t={t}/>
   </Panel>
   </div>}
   </div>

   <div className={styles.side}>
   {sideParts.allLocked&&<p className={styles.note} role="status" data-nurse-panels-locked><Lock aria-hidden="true"/>{t.panelsLocked}</p>}
   {side("handovers")&&<Panel id="nurse-handovers" title={t.handovers} icon={MessagesSquare} span={4} action={<OpenAll screen={SCREENS.handovers} t={t}/>}>
    <WorklistTable<Handover> clinical caption={t.handoverCaption} rows={rows<Handover>("handovers").slice(0,PANEL_ROWS)} rowKey={h=>h.handoverId}
     state={hasRows(loaded.handovers)&&rows<Handover>("handovers").length?undefined:stateOf(loaded.handovers?.phase,t)}
     columns={[
      {key:"patient",label:t.patient,render:h=><Ref id={h.patientId}/>},
      {key:"sent",label:t.received,render:h=>clock(h.submittedAt)},
      {key:"out",label:t.outstanding,numeric:true,render:h=>h.outstanding},
      {key:"go",label:t.open,render:h=><Go screen={SCREENS.handovers} patientId={h.patientId}>{t.acknowledge}</Go>},
     ]}/>
   </Panel>}

   {side("duty")&&<Panel id="nurse-duty" title={t.duty} icon={BellRing} span={4} tone={duty.length?"urgent":undefined} action={<OpenAll screen={SCREENS.duty} t={t}/>}>
    <WorklistTable<DutyAlert> clinical caption={t.dutyCaption} rows={duty.slice(0,PANEL_ROWS)} rowKey={a=>a.id} rowTone={a=>a.escalated?"urgent":"warning"}
     state={hasRows(loaded.duty)&&duty.length?undefined:hasRows(loaded.duty)?{kind:"empty",message:t.empty}:stateOf(loaded.duty?.phase,t)}
     columns={[
      {key:"title",label:t.alert,render:a=>a.title||"—"},
      {key:"sev",label:t.severity,render:a=>a.severity??"—"},
      {key:"state",label:t.status,render:a=><Badge tone={a.escalated?"urgent":"warning"}>{a.escalated?t.escalated:t.waiting}</Badge>},
      {key:"by",label:t.ackBy,render:a=>clock(a.ackDeadline)},
      {key:"go",label:t.open,render:()=><Go screen={SCREENS.duty}>{t.open}</Go>},
     ]}/>
   </Panel>}

   {side("adt")&&<Panel id="nurse-adt" title={t.adt} icon={ArrowLeftRight} span={4} action={<OpenAll screen={SCREENS.encounters} t={t}/>}>
    <Adt loaded={loaded} t={t}/>
   </Panel>}

   {charge&&side("staffing")&&<Panel id="nurse-staffing" title={t.staffing} icon={Users} span={4} action={<OpenAll screen={SCREENS.roster} t={t}/>}>
    <Staff staffing={home.staffing} t={t}/>
   </Panel>}

   {charge&&side("capacity")&&<Panel id="nurse-capacity" title={t.capacity} icon={ListChecks} span={4} action={<OpenAll screen={SCREENS.capacity} t={t}/>}>
    <WorklistTable<Ward> clinical caption={t.capCaption} rows={rows<Ward>("census")} rowKey={w=>w.wardId??w.ward}
     rowTone={w=>w.bedsInService>0&&w.free===0?"warning":undefined}
     state={hasRows(loaded.census)&&rows<Ward>("census").length?undefined:stateOf(loaded.census?.phase,t)}
     columns={[
      {key:"ward",label:t.ward,render:w=><span className={styles.cellStack}><strong>{w.ward}</strong>{w.name&&<span className={styles.muted}>{w.name}</span>}</span>},
      {key:"in",label:t.inService,numeric:true,render:w=>w.bedsInService},
      {key:"occ",label:t.occupied,numeric:true,render:w=>w.occupied},
      {key:"free",label:t.freeBeds,numeric:true,render:w=>w.bedsInService>0&&w.free===0?<Badge tone="warning">{t.full}</Badge>:w.free},
      {key:"oos",label:t.oos,numeric:true,render:w=>w.bedsOutOfService},
      {key:"pct",label:t.occupancy,numeric:true,render:w=>w.occupancyPercent==null?"—":Math.round(w.occupancyPercent)+" %"},
     ]}/>
   </Panel>}
   </div>
  </div>
  {!needsUrgentAttention&&urgentStrip}
 </section>;
}

function boardColumns(t:T):Column<BoardRow>[]{
 const count=(n:number|null,late:number|null,unit:{late:string;open:string})=>n===null?<span className={styles.muted}>—</span>
  :late?<span className={styles.nowrap}><Badge tone="urgent">{unit.late.replace("{n}",String(late))}</Badge></span>:n?unit.open.replace("{n}",String(n)):<span className={styles.muted}>0</span>;
 return [
  {key:"bed",label:t.bed,render:r=><span className={styles.cellStack}><strong>{r.bed}</strong>{!r.occupied&&<Badge tone={r.status==="IN_SERVICE"?"good":"warning"}>{r.status==="IN_SERVICE"?t.free:t.outOfService}</Badge>}</span>},
  {key:"patient",label:t.patient,render:r=>r.occupied?<Ref id={r.patientId}/>:<span className={styles.muted}>—</span>},
  {key:"since",label:t.since,render:r=>r.occupied?clock(r.assignedAt):"—"},
  {key:"allergy",label:t.allergies,render:r=>{
   const a=r.allergy;if(!a)return "—";
   if(a.phase!=="ready")return <Badge tone="warning">{a.phase==="unread"||a.phase==="loading"?t.allergyUnread:t.allergyOff}</Badge>;
   const x=a as {state:string;substances:string[];high:boolean};
   if(x.state==="HAS_ALLERGIES")return <span className={styles.cellStack}><Badge tone="urgent">{x.high?t.allergyHigh:t.allergyHas}</Badge>{x.substances.slice(0,3).join(", ")}</span>;
   return x.state==="NO_KNOWN_ALLERGIES"?<Badge tone="info">{t.allergyNka}</Badge>:<Badge tone="warning">{t.allergyNot}</Badge>;
  }},
  {key:"tasks",label:t.tasks,render:r=>r.occupied?count(r.tasksOpen,r.tasksOverdue,{late:t.overdueN,open:t.noOverdue}):"—"},
  {key:"doses",label:t.doses,render:r=>r.occupied?count(r.dosesDue,r.dosesOverdue,{late:t.overdueN,open:t.dueN}):"—"},
  {key:"alerts",label:t.alerts,render:r=>r.occupied?(r.alerts===null?<span className={styles.muted}>—</span>:r.alerts?<span className={styles.nowrap}><Badge tone="urgent">{t.alertN.replace("{n}",String(r.alerts))}</Badge></span>:<span className={styles.muted}>0</span>):"—"},
 ];
}
function taskColumns(t:T,lang:Lang,screen:string):Column<Task>[]{
 return [
  {key:"task",label:t.task,render:x=><span className={styles.cellStack}><strong>{x.description||x.category||"—"}</strong>{x.critical&&<Badge tone="urgent">{t.critFlag}</Badge>}</span>},
  {key:"patient",label:t.patient,render:x=><Ref id={x.patientId}/>},
  {key:"due",label:t.time,render:x=><span className={styles.cellStack}>{clock(x.dueAt)}<span className={styles.muted}>{dueText(x.dueAt,lang,new Date(),x.overdue)}</span></span>},
  {key:"priority",label:t.priority,render:x=>t["p_"+x.priority]??x.priority},
  {key:"go",label:t.open,render:x=><Go screen={screen} patientId={x.patientId}>{t.open}</Go>},
 ];
}
function News2QuickCard({lang,recordLabel,occupiedBeds}:{lang:Lang;recordLabel:string;occupiedBeds:(BoardRow&{patientId:string;encounterId:string})[]}){
 const [selectedBedKey,setSelectedBedKey]=useState("");
 const [rr,setRr]=useState("");
 const [spo2,setSpo2]=useState("");
 const [sbp,setSbp]=useState("");
 const [hr,setHr]=useState("");
 const [temp,setTemp]=useState("");
 const [o2,setO2]=useState(false);
 const [avpu,setAvpu]=useState<"A"|"C"|"V"|"P"|"U">("A");
 const [saving,setSaving]=useState(false);
 const [saveMsg,setSaveMsg]=useState<{kind:"ok"|"err";text:string}|null>(null);
 const target=occupiedBeds.find(b=>`${b.patientId}:${b.encounterId}`===selectedBedKey)??null;
 // Every measurement must be typed in. A blank field is never scored as normal.
 const reading=(v:string)=>v.trim()!==""&&Number.isFinite(Number(v))?Number(v):undefined;
 const complete=[rr,spo2,sbp,hr,temp].every(v=>reading(v)!==undefined);
 const res=calculateNews2({
  respiratoryRate:reading(rr),
  spo2:reading(spo2),
  onSupplementalOxygen:o2,
  systolicBp:reading(sbp),
  heartRate:reading(hr),
  temperatureC:reading(temp),
  avpu,
 });
 const tone=res.band==="high"?"urgent":res.band==="medium"||res.band==="low-medium"?"warning":"good";
 const bandLabel=res.band==="high"?(lang==="fr"?"Risque élevé":"High risk"):res.band==="medium"?(lang==="fr"?"Risque moyen":"Medium risk"):res.band==="low-medium"?(lang==="fr"?"Alerte paramètre":"Single extreme"):(lang==="fr"?"Risque faible":"Low risk");

 const saveToObservations=async()=>{
  if(!target||saving||!complete)return;
  const entries:[string,string,string][]=[];
  if(rr.trim())entries.push(["RESPIRATORY_RATE",rr.trim(),"/min"]);
  if(spo2.trim())entries.push([o2?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",spo2.trim(),"%"]);
  if(sbp.trim())entries.push(["BP_SYSTOLIC",sbp.trim(),"mmHg"]);
  if(hr.trim())entries.push(["HEART_RATE",hr.trim(),"/min"]);
  if(temp.trim())entries.push(["BODY_TEMPERATURE",temp.trim(),"°C"]);
  if(!entries.length)return;
  setSaving(true);setSaveMsg(null);
  try{
   const base=`/api/clinical/longitudinal/${encodeURIComponent(target.patientId)}/${encodeURIComponent(target.encounterId)}`;
   const sumRes=await fetch(`${base}/summary`,{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(!sumRes.ok){setSaveMsg({kind:"err",text:lang==="fr"?"Impossible de lire le dossier de consultation (statut "+sumRes.status+").":"Unable to load encounter summary (HTTP "+sumRes.status+")."});return;}
   const sumJson=await sumRes.json();
   let rev=sumJson?.data?.revision;
   if(!Number.isSafeInteger(rev)){setSaveMsg({kind:"err",text:lang==="fr"?"Révision de consultation invalide.":"Invalid encounter revision."});return;}
   const measuredAt=new Date().toISOString();
   let savedCount=0;
   for(const [code,value,unit] of entries){
    const observationId=crypto.randomUUID();
    const steps=[
     {operation:"observation.capture_numeric",inputs:{observationId,code,unit,value,measuredAt}},
     {operation:"observation.attach_source",inputs:{observationId,source:`MANUAL_ENTRY:NEWS2=${res.total}`}},
     {operation:"observation.request_verification",inputs:{observationId}},
    ];
    for(const st of steps){
     const r=await fetch(`${base}/observation-commands`,{
      method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
      headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
      body:JSON.stringify({...st,commandId:crypto.randomUUID(),expectedRevision:rev}),
     });
     if(!r.ok){setSaveMsg({kind:"err",text:lang==="fr"?`Échec d’enregistrement après ${savedCount} constante(s) (HTTP ${r.status}).`:`Save refused after ${savedCount} vital(s) (HTTP ${r.status}).`});return;}
     const j=await r.json();
     if(!Number.isSafeInteger(j?.revision)){setSaveMsg({kind:"err",text:lang==="fr"?"Réponse serveur inattendue.":"Unexpected server revision response."});return;}
     rev=j.revision;
    }
    savedCount++;
   }
   setSaveMsg({kind:"ok",text:lang==="fr"?`${savedCount} constantes NEWS2 (${res.total}) enregistrées (rév. ${rev}).`:`Saved ${savedCount} NEWS2 vitals (score ${res.total}) at rev. ${rev}.`});
  }catch{
   setSaveMsg({kind:"err",text:lang==="fr"?"Service d’observations indisponible.":"Observations service unavailable."});
  }finally{setSaving(false);}
 };

 return <div className={styles.news2Card} style={{marginTop:"0.75rem",padding:"0.75rem",border:"1px solid var(--divider,#D9E0E7)",borderRadius:"var(--radius-card,8px)",background:"var(--surface-subtle,#F3F5F7)"}}>
  <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center",gap:"0.5rem",marginBottom:"0.5rem"}}>
   <strong style={{fontSize:"0.875rem"}}>{lang==="fr"?"Calculateur rapide NEWS2 (Score d'alerte précoce)":"Bedside NEWS2 Quick-Score"}</strong>
   <div style={{display:"flex",alignItems:"center",gap:"0.5rem",flexWrap:"wrap"}}>
    <Badge tone={complete?tone:"info"}>{complete?`NEWS2: ${res.total} · ${bandLabel}`:(lang==="fr"?"NEWS2 : saisie incomplète":"NEWS2: enter all readings")}</Badge>
    <Link href={screenRoute(SCREENS.capture)} className={styles.go} onClick={e=>{if(target)handoffToObservationCapture({patient:target.patientId,encounter:target.encounterId});workspaceNavigationIntent(e,screenRoute(SCREENS.capture));}}>{recordLabel}<ArrowRight aria-hidden="true"/></Link>
   </div>
  </div>
  <div style={{display:"flex",flexWrap:"wrap",alignItems:"end",gap:"0.5rem",marginBottom:"0.5rem"}}>
   <label style={{display:"flex",flexDirection:"column",gap:"2px",fontSize:"0.8125rem",minWidth:"220px",flex:"1 1 220px"}}>
    <span>{lang==="fr"?"Patient / Lit (pour enregistrement)":"Ward patient / bed (to record)"}</span>
    <select value={selectedBedKey} onChange={e=>{setSelectedBedKey(e.target.value);setSaveMsg(null);}} style={{padding:"6px 8px",border:"1px solid var(--control-border,#64748B)",borderRadius:"var(--radius-sm,6px)",background:"var(--surface,#fff)"}}>
     <option value="">{occupiedBeds.length?(lang==="fr"?"Choisir un patient hospitalisé…":"Select occupied bed…"):(lang==="fr"?"Aucun lit occupé chargé":"No occupied beds loaded")}</option>
     {occupiedBeds.map(b=><option key={`${b.patientId}:${b.encounterId}`} value={`${b.patientId}:${b.encounterId}`}>{b.bed} · {b.patientId.slice(0,8)}</option>)}
    </select>
   </label>
   <button type="button" className="button" disabled={!target||saving||!complete} onClick={()=>void saveToObservations()}>{saving?(lang==="fr"?"Enregistrement…":"Saving…"):(lang==="fr"?"Enregistrer dans M06":"Save NEWS2 to Chart")}</button>
  </div>
  <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(88px,1fr))",gap:"0.5rem",fontSize:"0.8125rem"}}>
   <label style={{display:"flex",flexDirection:"column",gap:"2px"}}><span>{lang==="fr"?"FR /min":"RR /min"}</span><input type="number" value={rr} onChange={e=>setRr(e.target.value)} style={{padding:"4px 6px",border:"1px solid var(--border-strong,#CBD2D5)",borderRadius:"var(--radius-status,4px)",background:"var(--surface,#fff)"}}/></label>
   <label style={{display:"flex",flexDirection:"column",gap:"2px"}}><span>SpO₂ %</span><input type="number" value={spo2} onChange={e=>setSpo2(e.target.value)} style={{padding:"4px 6px",border:"1px solid var(--border-strong,#CBD2D5)",borderRadius:"var(--radius-status,4px)",background:"var(--surface,#fff)"}}/></label>
   <label style={{display:"flex",flexDirection:"column",gap:"2px"}}><span>{lang==="fr"?"PAS mmHg":"SBP mmHg"}</span><input type="number" value={sbp} onChange={e=>setSbp(e.target.value)} style={{padding:"4px 6px",border:"1px solid var(--border-strong,#CBD2D5)",borderRadius:"var(--radius-status,4px)",background:"var(--surface,#fff)"}}/></label>
   <label style={{display:"flex",flexDirection:"column",gap:"2px"}}><span>{lang==="fr"?"FC bpm":"HR bpm"}</span><input type="number" value={hr} onChange={e=>setHr(e.target.value)} style={{padding:"4px 6px",border:"1px solid var(--border-strong,#CBD2D5)",borderRadius:"var(--radius-status,4px)",background:"var(--surface,#fff)"}}/></label>
   <label style={{display:"flex",flexDirection:"column",gap:"2px"}}><span>{lang==="fr"?"Temp °C":"Temp °C"}</span><input type="number" step="0.1" value={temp} onChange={e=>setTemp(e.target.value)} style={{padding:"4px 6px",border:"1px solid var(--border-strong,#CBD2D5)",borderRadius:"var(--radius-status,4px)",background:"var(--surface,#fff)"}}/></label>
   <label style={{display:"flex",flexDirection:"column",gap:"2px"}}><span>AVPU</span><select value={avpu} onChange={e=>setAvpu(e.target.value as "A"|"C"|"V"|"P"|"U")} style={{padding:"4px 6px",border:"1px solid var(--border-strong,#CBD2D5)",borderRadius:"var(--radius-status,4px)",background:"var(--surface,#fff)"}}><option value="A">A</option><option value="C">C</option><option value="V">V</option><option value="P">P</option><option value="U">U</option></select></label>
   <label style={{display:"flex",alignItems:"center",gap:"4px",paddingTop:"16px"}}><input type="checkbox" checked={o2} onChange={e=>setO2(e.target.checked)}/><span>{lang==="fr"?"Sous O₂":"On O₂"}</span></label>
  </div>
  {complete&&res.total>=5&&<p role="alert" style={{margin:"0.5rem 0 0",padding:"0.45rem 0.65rem",borderRadius:"var(--radius-sm,6px)",border:"1px solid var(--danger-border,#C47B7B)",background:"var(--danger-bg-v3,#FDECEC)",color:"var(--danger-fg,#991B1B)",fontSize:"0.8125rem",fontWeight:600}}>{res.total>=7?(lang==="fr"?"Alerte critique NEWS2 ≥ 7 : évaluation médicale d'urgence immédiate et surveillance continue requises.":"Critical NEWS2 ≥ 7: Immediate emergency clinical review & continuous monitoring required."):(lang==="fr"?"Alerte NEWS2 ≥ 5 : revue médicale urgente recommandée.":"Elevated NEWS2 ≥ 5: Urgent clinician review recommended.")}</p>}
  {saveMsg&&<p role="status" aria-live="polite" style={{margin:"0.45rem 0 0",fontSize:"0.8125rem",fontWeight:600,color:saveMsg.kind==="ok"?"var(--success-fg,#166534)":"var(--danger-fg,#991B1B)"}}>{saveMsg.text}</p>}
  {complete&&<p style={{margin:"0.5rem 0 0",fontSize:"0.8125rem",color:"var(--text-muted,#526174)"}}>{res.clinicalResponse[lang]}</p>}
 </div>;
}
function Adt({loaded,t}:{loaded:Loaded;t:T}){
 const enc=loaded.encounters,thr=loaded.throughput;
 const day=adtToday(hasRows(enc)?enc!.rows as Encounter[]:[]);
 const list=[...day.admitted,...day.dischargePlanned,...day.discharged,...day.expected];
 const seen=new Set<string>(),rows=list.filter(e=>!seen.has(e.encounterId)&&!!seen.add(e.encounterId));
 const total=(hasRows(thr)?thr!.rows![0]:null) as Throughput|null;
 return <>
  <h3 className={styles.subhead}>{t.last24}</h3>
  {total?<dl className={styles.figures}>
   <div><dt>{t.admissions}</dt><dd>{total.admissions??"—"}</dd></div>
   <div><dt>{t.discharges}</dt><dd>{total.discharged??"—"}</dd></div>
   <div><dt>{t.transfersOut}</dt><dd>{total.transfersOut??"—"}</dd></div>
  </dl>:<StateMessage {...stateOf(thr?.phase,t)}/>}
  <WorklistTable<Encounter> clinical caption={t.adtCaption} rows={rows.slice(0,PANEL_ROWS)} rowKey={e=>e.encounterId}
   state={hasRows(enc)&&rows.length?undefined:hasRows(enc)?{kind:"empty",message:t.empty}:stateOf(enc?.phase,t)}
   columns={[
    {key:"stage",label:t.stage,render:e=><Badge tone={e.stage==="DISCHARGE_PLANNED"?"warning":"info"}>{t["stage_"+e.stage]??e.stage}</Badge>},
    {key:"patient",label:t.patient,render:e=><Ref id={e.patientId}/>},
    {key:"started",label:t.started,render:e=>clock(e.stage==="DISCHARGED"?e.updatedAt:e.startedAt)},
    {key:"go",label:t.open,render:e=><Go screen={e.stage==="DISCHARGE_PLANNED"?"M04-S06":SCREENS.encounters} patientId={e.patientId}>{t.open}</Go>},
   ]}/>
  {hasRows(enc)&&enc!.more&&<p className={styles.muted}>{t.firstPage}</p>}
 </>;
}
function Staff({staffing,t}:{staffing:Staffing;t:T}){
 if(staffing.phase!=="ready")return staffing.phase==="empty"?<StateMessage kind="empty" message={t.noRoster}/>:<StateMessage {...stateOf(staffing.phase,t)}/>;
 type Row=Shift&{department:string};
 const cols=(when:"ends"|"starts"):Column<Row>[]=>[
  {key:"staff",label:t.staff,render:s=><span className={styles.cellStack}><strong>{s.familyName??"—"}</strong>{s.staffNumber&&<span className={styles.muted}>{s.staffNumber}</span>}</span>},
  {key:"dept",label:t.dept,render:s=>s.department||"—"},
  {key:"shift",label:t.shift,render:s=><span className={styles.cellStack}>{s.template||"—"}{s.overtime&&<Badge tone="warning">{t.overtime}</Badge>}</span>},
  {key:when,label:when==="ends"?t.ends:t.starts,render:s=>clock(when==="ends"?s.endsAt:s.startsAt)},
 ];
 return <>
  <h3 className={styles.subhead}>{t.onNow} ({staffing.on!.length})</h3>
  <WorklistTable<Row> clinical caption={t.onNow} rows={staffing.on!} rowKey={s=>s.id} columns={cols("ends")} state={staffing.on!.length?undefined:{kind:"empty",message:t.empty}}/>
  <h3 className={styles.subhead}>{t.later} ({staffing.later!.length})</h3>
  <WorklistTable<Row> clinical caption={t.later} rows={staffing.later!} rowKey={s=>s.id} columns={cols("starts")} state={staffing.later!.length?undefined:{kind:"empty",message:t.empty}}/>
 </>;
}

