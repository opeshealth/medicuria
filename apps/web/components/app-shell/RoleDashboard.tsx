"use client";
import {useEffect,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {AlertTriangle,ArrowRight,CircleCheck,CloudOff,LayoutGrid,LoaderCircle,Lock,LogIn,RefreshCw,Search} from "lucide-react";
import {MODULE_ICONS} from "./module-icons.mjs";
import catalog from "../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {cardPhase,cardUrl,selectCards,zoneOf,DASHBOARD_TEXT,type CardPhase,type DashboardCard} from "../../lib/app-shell/role-dashboard.mjs";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import styles from "./workspace-home.module.css";
import {DiagnosticsDashboard} from "../dashboards/diagnostics/DiagnosticsDashboard";
import {diagnosticsRole,type DiagnosticsRole} from "../../lib/dashboards/diagnostics.mjs";

type Lang="en"|"fr";
type Loaded=CardPhase|{phase:"loading"};
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const targetOf=(card:DashboardCard)=>card.target.startsWith("/")?card.target:routes.get(card.target);

/** One bounded GET per card on the existing BFF. Failures never read as "nothing waiting". */
export async function readCard(card:DashboardCard,signal:AbortSignal):Promise<CardPhase>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  let zone:string|null=null;
  if(card.zone){
   // The facility day comes from the M02 time zone setting; without it the count is not shown (never the browser's day).
   const z=await fetch(card.zone,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
   if(!z.ok)return cardPhase(z.status,null,card.list);
   try{zone=zoneOf(await z.json());}catch{return {phase:"unavailable"};}
  }
  const url=cardUrl(card,new Date(),zone);
  if(!url)return {phase:"unavailable"};
  const res=await fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body:unknown=null;
  if(res.ok){try{body=await res.json();}catch{return {phase:"unavailable"};}}
  return cardPhase(res.status,body,card.list);
 }catch{return {phase:"unavailable"};}
}

/** One icon per non-count state, so a state never relies on colour alone. */
const STATE_ICONS:Partial<Record<Loaded["phase"],typeof LayoutGrid>>={loading:LoaderCircle,empty:CircleCheck,unavailable:CloudOff,denied:Lock,login:LogIn};

export function RoleDashboardCards({cards,lang,loaded}:{cards:DashboardCard[];lang:Lang;loaded:Record<string,Loaded>}){
 const t=DASHBOARD_TEXT[lang];
 return <ul className={styles.dashGrid}>{cards.map(card=>{
  const state=loaded[card.id]??{phase:"loading"},target=targetOf(card);
  if(card.module==="probe"&&state.phase!=="ready"&&state.phase!=="empty")return null;
  const alert=!!card.urgent&&state.phase==="ready";
  const Icon=alert?AlertTriangle:(MODULE_ICONS as Record<string,typeof LayoutGrid>)[card.module]??LayoutGrid;
  const StateIcon=STATE_ICONS[state.phase];
  return <li key={card.id} className={styles.dashCard} data-dashboard-card={card.id} data-phase={state.phase} data-alert={alert||undefined}>
   <h3><Icon aria-hidden="true"/>{card[lang]}</h3>
   {state.phase==="ready"?<p className={styles.dashCount}><strong>{state.more?t.more+" ":""}{state.count}</strong>{alert&&<span className={styles.dashAlert}>{t.alert}</span>}</p>
    :<p role="status" className={styles.dashState}>{StateIcon&&<StateIcon aria-hidden="true"/>}<span>{state.phase==="loading"?t.loading:t[state.phase]}</span></p>}
   {target&&state.phase!=="denied"&&<Link className={styles.overviewLink} href={target} onClick={event=>workspaceNavigationIntent(event,target)}>{t.open}<ArrowRight aria-hidden="true"/></Link>}
  </li>;})}</ul>;
}

export type RoleDashboardData={cards:DashboardCard[];loaded:Record<string,Loaded>;refresh:()=>void;diagnostics?:DiagnosticsRole|null;session?:string;closed?:string[]};/** One read per selected card; restarts when the session context (user, facility, grants) or a refresh changes. */
export function useRoleDashboard(state:ShellState,workArea:string|undefined,enabled:boolean):RoleDashboardData{
 const diagnostics=enabled?diagnosticsRole(workArea,state.statuses):null;
 const cards=enabled&&!diagnostics?selectCards(state.statuses,workArea):[];
 const key=[state.scopeKey,state.user,state.facility,...cards.map(c=>c.id)].join("|");
 const [loaded,setLoaded]=useState<Record<string,Loaded>>({});const [tick,setTick]=useState(0);
 useAutoRefresh(()=>setTick(n=>n+1),enabled&&!diagnostics);
 useEffect(()=>{
  const controller=new AbortController();setLoaded({});
  for(const card of cards)void readCard(card,controller.signal).then(result=>{if(!controller.signal.aborted)setLoaded(prev=>({...prev,[card.id]:result}));});
  return ()=>controller.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,tick]);
 const closed=Object.entries(state.statuses).filter(([,status])=>status!=="available"&&status!=="check").map(([id])=>id);
 return {cards,loaded,closed,refresh:()=>setTick(n=>n+1),diagnostics,session:[state.scopeKey,state.user,state.facility].join("|")};
}
const isAlert=(c:DashboardCard)=>!!c.urgent;
/** Urgent actionable exceptions: shown first on the role home, above quick actions (UIUX v1.1 workforce order). */
export function RoleAlerts({data,lang}:{data:RoleDashboardData;lang:Lang}){
 if(data.diagnostics)return <DiagnosticsDashboard role={data.diagnostics} lang={lang} sessionKey={data.session??""} closed={data.closed}/>;
 const t=DASHBOARD_TEXT[lang],cards=data.cards.filter(c=>isAlert(c)&&data.loaded[c.id]?.phase!=="denied");
 const shown=cards.filter(c=>c.module!=="probe"||["ready","empty"].includes(data.loaded[c.id]?.phase??""));
 const down=data.cards.filter(c=>c.module!=="probe"&&data.loaded[c.id]?.phase==="unavailable").length;
 if(!shown.length&&!down)return null;
 // Presentation only: the red banner is kept for lists that returned something; when every urgent list was read and is empty, one quiet line replaces the cards.
 const urgent=cards.filter(c=>data.loaded[c.id]?.phase==="ready").length;
 const calm=shown.length>0&&!down&&shown.every(c=>data.loaded[c.id]?.phase==="empty");
 return <section className={styles.dashboard} aria-labelledby="role-alerts" data-role-alerts data-urgent={urgent||undefined} data-calm={calm||undefined}>
  <div className={styles.overviewHeading}><h2 id="role-alerts">{urgent>0&&<AlertTriangle aria-hidden="true"/>}{t.alerts}</h2><button type="button" onClick={data.refresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button></div>
  {down>0&&<p role="status" className={styles.dashNotice} data-service-status>{t.service.replace("{n}",String(down))}</p>}
  {calm&&<p role="status" className={styles.calm}><CircleCheck aria-hidden="true"/>{t.calm}</p>}
  {shown.length>0&&<RoleDashboardCards cards={cards} lang={lang} loaded={data.loaded}/>}
 </section>;
}
/** Assigned work lists: after quick actions, before secondary statistics. */
export function RoleWorklists({data,lang}:{data:RoleDashboardData;lang:Lang}){
 const [filter,setFilter]=useState("");
 if(data.diagnostics)return null;
 const t=DASHBOARD_TEXT[lang],all=data.cards.filter(c=>!isAlert(c));
 // A list the role may not read is left out.
 const readable=all.filter(c=>data.loaded[c.id]?.phase!=="denied");
 const cards=readable;
 if(all.length&&!cards.length)return null;
 const own=data.cards.some(c=>c.module!=="probe");
 // Presentation only: when every shown list was read and is empty, one quiet line says so; the tiles and their links stay.
 const shown=cards.filter(c=>c.module!=="probe"||["ready","empty"].includes(data.loaded[c.id]?.phase??""));
 const calm=own&&shown.length>0&&shown.every(c=>data.loaded[c.id]?.phase==="empty");
 const q=filter.trim().toLowerCase();
 const visibleCards=q?cards.filter(c=>c[lang].toLowerCase().includes(q)||c.module.toLowerCase().includes(q)):cards;
 return <section className={styles.dashboard} aria-labelledby="role-dashboard" data-role-dashboard data-calm-lists={calm||undefined}>
  <div className={styles.sectionHeading}>
   <div><h2 id="role-dashboard">{t.title}</h2>{own?(calm?<p role="status" className={styles.calm}><CircleCheck aria-hidden="true"/>{t.listsCalm}</p>:<p className={styles.description}>{t.firstPage}</p>):<p role="status" className={styles.dashState}>{t.none}</p>}</div>
   <button type="button" onClick={data.refresh}><RefreshCw aria-hidden="true"/>{t.refresh}</button>
   {cards.length>=4&&<label className={styles.dashFilter}>
    <Search aria-hidden="true"/>
    <input type="search" value={filter} onChange={e=>setFilter(e.target.value)} placeholder={lang==="fr"?"Filtrer les listes…":"Filter worklists…"} aria-label={lang==="fr"?"Filtrer les listes de travail":"Filter worklists"} autoComplete="off"/>
   </label>}
  </div>
  {q&&visibleCards.length===0
   ?<div className={styles.dashEmptyFilter} role="status">
     <span>{lang==="fr"?"Aucune liste ne correspond à votre recherche.":"No worklists match your filter."}</span>
     <button type="button" onClick={()=>setFilter("")}>{lang==="fr"?"Effacer le filtre":"Clear filter"}</button>
    </div>
   :<RoleDashboardCards cards={visibleCards} lang={lang} loaded={data.loaded}/>}
 </section>;
}
/** Both parts together (used where the home has no task column). */
export function RoleDashboard({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
 const data=useRoleDashboard(state,workArea,true);
 return <><RoleAlerts data={data} lang={lang}/><RoleWorklists data={data} lang={lang}/></>;
}
