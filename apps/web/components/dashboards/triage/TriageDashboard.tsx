"use client";
import {useEffect,useRef,useState,type ReactNode} from "react";
import Link from "next/link";
import {Activity,ArrowRight,ClipboardList,Info,ListOrdered,Lock,MessagesSquare,RefreshCw,RotateCcw,ShieldAlert,Siren,TriangleAlert,WifiOff} from "lucide-react";
import {Badge,Panel,PanelAction,StatTile,StateMessage,TileList,WorklistTable,type StateProps} from "../kit/index";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {
 PANEL_ROWS,QUEUE_ROWS,REFRESH_MS,SCREENS,SOURCES,SOURCE_KEYS,TRIAGE_TEXT,afterRefresh,caseRoute,durationText,failedReads,hasRows,isStale,mayRead,
 queueLabel,quickActions,readPhase,readinessKey,screenRoute,stageCounts,urgentFigures,urgentView,waitMinutes,
 type Phase,type QueueRow,type Read,type RefreshState,type SourceKey,
} from "../../../lib/dashboards/triage.mjs";
import styles from "./triage.module.css";

export {isTriageArea} from "../../../lib/dashboards/triage.mjs";
type Lang="en"|"fr";
type T=Record<string,string>;
type Loaded=Partial<Record<SourceKey,Read>>;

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
function Go({screen,href:to,children}:{screen?:string;href?:string;children:ReactNode}){
 const href=to??screenRoute(screen!);
 return <Link className={styles.rowLink} href={href} onClick={e=>workspaceNavigationIntent(e,href)}>{children}<ArrowRight aria-hidden="true"/></Link>;
}
const OpenAll=({screen,t}:{screen:string;t:T})=><PanelAction href={screenRoute(screen)}>{t.openList}</PanelAction>;
const rowsOf=(r:Read|undefined)=>(hasRows(r)?r!.rows??[]:[]) as QueueRow[];

export function TriageDashboard({state,lang}:{state:ShellState;lang:Lang;workArea?:string}){
 useFacilityProfile();
 const t=TRIAGE_TEXT[lang] as T;
 const home=useTriageHome(state,state.signedIn&&state.identityReady);
 const {loaded}=home;
 const now=new Date();
 const figures=urgentFigures(loaded);
 const view=urgentView(figures);
 const ICONS:Record<string,typeof Siren>={emergency:Siren,reassess:RotateCcw,holds:ShieldAlert,handovers:MessagesSquare};
 const QUICK_ICONS:Record<string,typeof Siren>={qIntake:Siren,qAssess:ClipboardList,qReassess:RotateCcw,qHandover:MessagesSquare};
 const quick=quickActions(state.statuses);
 const queue=rowsOf(loaded.queue);
 const [names,setNames]=useState<Record<string,string|null>>({});
 const nameKey=queue.slice(0,QUEUE_ROWS).map(r=>r.patientId).join(",");
 useEffect(()=>{
  const ids=[...new Set(nameKey.split(",").filter(Boolean))].filter(id=>!(id in names));if(!ids.length)return;
  const c=new AbortController();
  void Promise.all(ids.map(async id=>{try{
   const r=await fetch("/api/registry/proxy/read/"+encodeURIComponent(id),{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:c.signal});
   const v=r.status===200?await r.json() as {patientId?:unknown;legalName?:unknown}:null;
   const n=v&&v.patientId===id&&typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null;
   if(!c.signal.aborted)setNames(m=>({...m,[id]:n}));
  }catch{/* name stays unknown */}}));
  return ()=>c.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[nameKey]);
 // Side lists name a patient by place in the main queue, so the same patient has the same label everywhere.
 const pos=new Map(queue.map((r,i)=>[r.caseId,i]));
 const dueSet=new Set(rowsOf(loaded.reassess).map(r=>r.caseId));
 const stages=stageCounts(loaded.queue);
 const sideKeys:{key:string;phase:Phase|undefined}[]=[{key:"stages",phase:loaded.queue?.phase},{key:"reassess",phase:loaded.reassess?.phase},{key:"handovers",phase:loaded.handovers?.phase}];
 const side=new Set(sideKeys.filter(p=>p.phase!=="denied").map(p=>p.key));
 const failed=failedReads(loaded);
 const allLocked=SOURCE_KEYS.every(k=>loaded[k]?.phase==="denied");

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
    <button type="button" className={styles.refresh} onClick={home.reload}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   </div>
  </div>
  <p className={styles.asOf} role="status" data-triage-updated>{home.refresh.lastOk?t.asOf.replace("{t}",clockOnly(home.refresh.lastOk)):t.never}</p>
  {!home.online&&<p className={styles.warn} role="alert" data-triage-offline><WifiOff aria-hidden="true"/>{t.offline}</p>}
  {failed.length>0&&!home.stale&&home.online&&<p className={styles.warn} role="alert" data-triage-read-failed><TriangleAlert aria-hidden="true"/>{t.readFailed.replace("{l}",failed.map(k=>t["s_"+k]).join(", "))}</p>}
  {home.stale&&<p className={styles.warn} role="alert" data-triage-stale><TriangleAlert aria-hidden="true"/>{t.stale}</p>}

  {quick.length>0&&<nav className={styles.quickTasks} aria-label={t.quick} data-triage-quick><ul>{quick.map(a=>{const Icon=QUICK_ICONS[a.key];const href=screenRoute(a.screen);
   return <li key={a.key}><Link href={href} onClick={e=>workspaceNavigationIntent(e,href)}><Icon aria-hidden="true"/>{t[a.key]}</Link></li>;})}</ul></nav>}

  {strip}


  <div className={styles.board}>
   <div className={styles.main} data-triage-queue>
    {loaded.queue?.phase==="denied"?<p className={styles.note} role="status"><Lock aria-hidden="true"/>{t.deniedAll}</p>
    :<Panel id="triage-queue" title={t.queue} icon={ListOrdered} span={8} action={<OpenAll screen={SCREENS.queue} t={t}/>}>
     <WorklistTable<QueueRow> clinical caption={t.queueCaption} rows={queue.slice(0,QUEUE_ROWS)} rowKey={r=>r.caseId}
      rowTone={r=>r.emergency&&["ARRIVED","WAITING"].includes(r.stage)?"urgent":r.safetyHold?"warning":undefined}
      state={hasRows(loaded.queue)&&queue.length?undefined:stateOf(loaded.queue?.phase,t)}
      columns={[
       {key:"pos",label:t.patient,render:r=><span className={styles.cellStack}><strong>{names[r.patientId]??t.nameUnknown}</strong><span className={styles.ref}>{queueLabel(queue.indexOf(r),lang)}</span></span>},
       {key:"arrival",label:t.arrival,render:r=><time dateTime={r.arrivedAt}>{clockOnly(r.arrivedAt)}</time>},
       {key:"wait",label:t.wait,numeric:true,render:r=>durationText(waitMinutes(r.arrivedAt,now),lang)},
       {key:"stage",label:t.stage,render:r=>t["stage_"+r.stage]??r.stage},
       {key:"ready",label:t.readiness,render:r=>{const k=readinessKey(r);return <Badge tone={k==="emergencyNoPayment"?"urgent":k==="firstLookNeeded"||k==="paymentUnchecked"?"warning":"info"}>{t[k]??k}</Badge>;}},
       {key:"reassess",label:t.reassessDue,render:r=>hasRows(loaded.reassess)?(dueSet.has(r.caseId)?<Badge tone="warning">{t.dueYes}</Badge>:t.none):<span className={styles.muted}>—</span>},
       {key:"flags",label:t.flags,render:r=><span className={styles.cellStack}>{r.safetyHold&&<Badge tone="urgent">{t.hold}</Badge>}{r.paused&&<Badge tone="warning">{t.paused}</Badge>}{r.manualEscalation&&<Badge tone="urgent">{t.escalated}</Badge>}{!r.safetyHold&&!r.paused&&!r.manualEscalation&&t.none}</span>},
       {key:"go",label:t.open,render:r=><Go href={caseRoute(r.caseId,r.patientId)}>{t.open}</Go>},
      ]}/>
     {hasRows(loaded.queue)&&loaded.queue!.more&&<p className={styles.note} role="status"><Info aria-hidden="true"/>{t.truncated}</p>}
     {queue.length>QUEUE_ROWS&&<p className={styles.muted}>{t.shownOf.replace("{n}",String(QUEUE_ROWS)).replace("{t}",String(queue.length))}</p>}
     {queue.length>0&&<p className={styles.note}><Info aria-hidden="true"/>{t.identityNote}</p>}
    </Panel>}
   </div>

   <div className={styles.side}>
    {!side.has("stages")&&!side.has("reassess")&&!side.has("handovers")&&!allLocked&&<p className={styles.note} role="status"><Lock aria-hidden="true"/>{t.panelsLocked}</p>}
    {side.has("stages")&&<Panel id="triage-stages" title={t.stages} icon={Activity} span={4} action={<OpenAll screen={SCREENS.queue} t={t}/>}>
     <WorklistTable<{stage:string;count:number;more:boolean}> caption={t.stagesCaption} rows={stages??[]} rowKey={s=>s.stage}
      state={stages&&stages.length?undefined:stateOf(loaded.queue?.phase,t)}
      columns={[{key:"stage",label:t.stage,render:s=>t["stage_"+s.stage]??s.stage},{key:"n",label:t.count,numeric:true,render:s=>(s.more?t.more:"")+s.count}]}/>
    </Panel>}
    {side.has("reassess")&&<Panel id="triage-reassess" title={t.dueReassess} icon={RotateCcw} span={4} tone={rowsOf(loaded.reassess).length?"urgent":undefined} action={<OpenAll screen={SCREENS.reassess} t={t}/>}>
     <SmallList read={loaded.reassess} caption={t.dueCaption} screen={SCREENS.reassess} t={t} lang={lang} now={now} pos={pos}/>
    </Panel>}
    {side.has("handovers")&&<Panel id="triage-handovers" title={t.handovers} icon={MessagesSquare} span={4} action={<OpenAll screen={SCREENS.handover} t={t}/>}>
     <SmallList read={loaded.handovers} caption={t.handoverCaption} screen={SCREENS.handover} t={t} lang={lang} now={now} pos={pos}/>
    </Panel>}
   </div>
  </div>
 </section>;
}

function SmallList({read,caption,screen,t,lang,now,pos}:{read:Read|undefined;caption:string;screen:string;t:T;lang:Lang;now:Date;pos:Map<string,number>}){
 const rows=rowsOf(read);
 return <>
  <WorklistTable<QueueRow> clinical caption={caption} rows={rows.slice(0,PANEL_ROWS)} rowKey={r=>r.caseId}
   state={hasRows(read)&&rows.length?undefined:stateOf(read?.phase,t)}
   columns={[
    {key:"pos",label:t.pos,render:r=>pos.has(r.caseId)?<span className={styles.ref}>{queueLabel(pos.get(r.caseId)!,lang)}</span>:<span className={styles.muted}>—</span>},
    {key:"stage",label:t.stage,render:r=>t["stage_"+r.stage]??r.stage},
    {key:"wait",label:t.wait,numeric:true,render:r=>durationText(waitMinutes(r.arrivedAt,now),lang)},
    {key:"go",label:t.open,render:()=><Go screen={screen}>{t.open}</Go>},
   ]}/>
  {rows.length>PANEL_ROWS&&<p className={styles.muted}>{t.shownOf.replace("{n}",String(PANEL_ROWS)).replace("{t}",(read?.more?t.more:"")+rows.length)}</p>}
 </>;
}
