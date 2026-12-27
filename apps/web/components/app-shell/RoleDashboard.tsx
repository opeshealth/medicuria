"use client";
/** Building blocks of every role home (docs/ui/UI_RULES.md section 2): the page head with at most three actions, status rows, urgent alerts and work
 * lists. Each card is one read through the existing proxies. A list that failed to load says so and is never counted as zero. */
import {useEffect,useRef,useState,type MouseEvent,type ReactNode} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {AlertTriangle,ArrowRight,CalendarDays,CircleCheck,CloudOff,LayoutGrid,RefreshCw,RotateCw} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {useFacilityProfile} from "../../lib/facility-profile";
import {MODULE_ICONS} from "./module-icons.mjs";
import catalog from "../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {cardPhase,cardUrl,selectCards,zoneOf,DASHBOARD_TEXT,type CardPhase,type DashboardCard} from "../../lib/app-shell/role-dashboard.mjs";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {useSidebarRoutes} from "./ShellControls";
import styles from "./workspace-home.module.css";

type Lang="en"|"fr";
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const targetOf=(card:DashboardCard)=>card.target.startsWith("/")?card.target:routes.get(card.target);

/* ---- The one home template (docs/ui/UI_RULES.md section 2). Every role home is built from these parts. ---- */

export const HOME_TEXT={
 en:{title:"My work",refresh:"Refresh",actions:"Page actions",loading:"Loading…",failed:"Could not be loaded.",retry:"Try again",noLists:"No work lists are available for your role yet."},
 fr:{title:"Mon travail",refresh:"Actualiser",actions:"Actions de la page",loading:"Chargement…",failed:"Chargement impossible.",retry:"Réessayer",noLists:"Aucune liste de travail n’est encore disponible pour votre rôle."},
} as const;
/** At most three page actions on a home; the first one is the primary (rule 2.3). */
export const HOME_ACTION_LIMIT=3;
export type HomeAction={key:string;href:string;label:string;icon:LucideIcon};
const pathOf=(href:string)=>href.split(/[?#]/)[0];

/**
 * Role home frame: the one visible h1 ("My work"), the role line, the date and Refresh, then up to three page actions
 * that the role menu does not already offer. The children follow in the fixed order: needs attention, main worklist, secondary lists.
 */
export function RoleHome({lang,role,note,controls,actions=[],onRefresh,busy,attributes,now=new Date(),children}:{
 lang:Lang;role?:string;note?:ReactNode;controls?:ReactNode;actions?:readonly HomeAction[];onRefresh?:()=>void;busy?:boolean;
 attributes?:Record<`data-${string}`,string|boolean|undefined>;now?:Date;children:ReactNode;
}){
 const t=HOME_TEXT[lang],sidebar=useSidebarRoutes();
 const shown=actions.filter(a=>!sidebar.includes(pathOf(a.href))).slice(0,HOME_ACTION_LIMIT);
 const timeZone=useFacilityProfile().timeZone||undefined;
 const today=now.toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{timeZone,weekday:"long",day:"numeric",month:"long",year:"numeric"});
 return <section className={styles.home} aria-labelledby="my-work" lang={lang} data-role-home {...attributes}>
  <header className={styles.homeHead}>
   <div className={styles.homeTitle}>
    <h1 id="my-work">{t.title}</h1>
    {role&&<p className={styles.homeRole}>{role}</p>}
    {note&&<p className={styles.homeNote} aria-live="polite">{note}</p>}
   </div>
   <div className={styles.homeTools}>
    {controls}
    <p className={styles.homeDate} suppressHydrationWarning><CalendarDays aria-hidden="true"/>{today}</p>
    {onRefresh&&<button type="button" className={styles.homeButton} onClick={onRefresh} aria-busy={busy||undefined} data-home-refresh><RefreshCw aria-hidden="true"/>{t.refresh}</button>}
   </div>
  </header>
  {shown.length>0&&<nav aria-label={t.actions} data-home-actions><ul className={styles.homeActions}>{shown.map((a,i)=>{const I=a.icon;
   return <li key={a.key}><Link href={a.href} className={styles.homeButton} data-primary={i===0||undefined} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,pathOf(a.href))}><I aria-hidden="true"/>{a.label}</Link></li>;})}</ul></nav>}
  {children}
 </section>;
}

/** "Try again" for a list that failed to load. Also fits the kit's StateMessage action slot. */
export function HomeRetry({lang,onRetry}:{lang:Lang;onRetry:()=>void}){
 return <button type="button" className={styles.homeRetry} onClick={onRetry} data-home-retry><RotateCw aria-hidden="true"/>{HOME_TEXT[lang].retry}</button>;
}
/** Inline state of a list that failed to load: says so and offers "Try again"; never zero, never an alarm box. */
export function HomeFailed({lang,onRetry}:{lang:Lang;onRetry:()=>void}){
 return <p className={styles.homeFailed} role="status" data-home-failed><CloudOff aria-hidden="true"/><span>{HOME_TEXT[lang].failed}</span><HomeRetry lang={lang} onRetry={onRetry}/></p>;
}
/** One loading placeholder for a whole panel, in place of a spinner per card. */
export function HomeSkeleton({lang,rows=3}:{lang:Lang;rows?:number}){
 return <div className={styles.homeSkeleton} role="status" aria-busy="true" data-home-skeleton>
  <span className={styles.srOnly}>{HOME_TEXT[lang].loading}</span>
  {Array.from({length:rows},(_,i)=><span key={i} aria-hidden="true"/>)}
 </div>;
}

/* ---- Generic role home: status rows read from the role's own list routes. ---- */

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

export type RoleDashboardData={cards:DashboardCard[];loaded:Record<string,CardPhase>;refresh:()=>void;tick:number};
/** One read per selected card; restarts when the session context (user, facility, grants) or a refresh changes. */
export function useRoleDashboard(state:ShellState,workArea:string|undefined,enabled:boolean):RoleDashboardData{
 const cards=enabled?selectCards(state.statuses,workArea):[];
 const key=[state.scopeKey,state.user,state.facility,...cards.map(c=>c.id)].join("|");
 const [loaded,setLoaded]=useState<Record<string,CardPhase>>({});const [tick,setTick]=useState(0);
 const shown=useRef("");
 useAutoRefresh(()=>setTick(n=>n+1),enabled);
 useEffect(()=>{
  const controller=new AbortController();
  // A refresh of the same session keeps what is on screen until each new answer arrives; a new session starts empty.
  if(shown.current!==key){shown.current=key;setLoaded({});}
  for(const card of cards)void readCard(card,controller.signal).then(result=>{if(!controller.signal.aborted)setLoaded(prev=>({...prev,[card.id]:result}));});
  return ()=>controller.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,tick]);
 return {cards,loaded,refresh:()=>setTick(n=>n+1),tick};
}

/** A compact status row per list: the count, a quiet "nothing waiting" at zero, or "could not be loaded" with Try again. */
export function RoleStatusRows({cards,lang,loaded,onRetry}:{cards:DashboardCard[];lang:Lang;loaded:Record<string,CardPhase>;onRetry:()=>void}){
 const t=DASHBOARD_TEXT[lang];
 return <ul className={styles.rows}>{cards.map(card=>{
  const state=loaded[card.id],target=targetOf(card);
  if(!state||(card.module==="probe"&&state.phase!=="ready"&&state.phase!=="empty"))return null;
  const alert=!!card.urgent&&state.phase==="ready";
  const Icon=alert?AlertTriangle:(MODULE_ICONS as Record<string,LucideIcon>)[card.module]??LayoutGrid;
  return <li key={card.id} data-dashboard-card={card.id} data-phase={state.phase} data-alert={alert||undefined}>
   <Icon aria-hidden="true"/>
   <span className={styles.rowLabel}>{card[lang]}</span>
   {state.phase==="ready"?<><strong>{state.more?t.more+" ":""}{state.count}</strong>{alert&&<span className={styles.rowBadge}>{t.alert}</span>}</>
    :state.phase==="unavailable"?<HomeFailed lang={lang} onRetry={onRetry}/>
    :<span className={styles.rowQuiet}>{t[state.phase]}</span>}
   {target&&state.phase!=="denied"&&<Link className="button-open" href={target} onClick={event=>workspaceNavigationIntent(event,target)}>{t.open}<ArrowRight aria-hidden="true"/></Link>}
  </li>;})}</ul>;
}

const settled=(data:RoleDashboardData,cards:DashboardCard[])=>cards.every(c=>data.loaded[c.id]);
/** What needs attention now: only urgent lists that returned something or failed. Quiet when every urgent list is empty. */
export function RoleAlerts({data,lang}:{data:RoleDashboardData;lang:Lang}){
 const t=DASHBOARD_TEXT[lang],cards=data.cards.filter(c=>!!c.urgent&&data.loaded[c.id]?.phase!=="denied"&&(c.module!=="probe"||["ready","empty"].includes(data.loaded[c.id]?.phase??"")));
 if(!cards.length)return null;
 const hot=cards.filter(c=>["ready","unavailable","login"].includes(data.loaded[c.id]?.phase??""));
 const urgent=hot.filter(c=>data.loaded[c.id]?.phase==="ready").length;
 return <section className={styles.attention} aria-labelledby="role-alerts" data-role-alerts data-urgent={urgent||undefined}>
  <h2 id="role-alerts">{urgent>0&&<AlertTriangle aria-hidden="true"/>}{t.alerts}</h2>
  {!settled(data,cards)&&!hot.length?<HomeSkeleton lang={lang} rows={1}/>
   :hot.length?<RoleStatusRows cards={hot} lang={lang} loaded={data.loaded} onRetry={data.refresh}/>
   :<p role="status" className={styles.calm}><CircleCheck aria-hidden="true"/>{t.calm}</p>}
 </section>;
}
/** The role's work lists, each shown once: one row per list. */
export function RoleWorklists({data,lang}:{data:RoleDashboardData;lang:Lang}){
 const t=DASHBOARD_TEXT[lang];
 // Urgent lists are in the attention strip; a list the role may not read is left out.
 const cards=data.cards.filter(c=>!c.urgent&&data.loaded[c.id]?.phase!=="denied");
 const own=data.cards.some(c=>c.module!=="probe");
 if(own&&!cards.length)return null;
 return <section className={styles.panel} aria-labelledby="role-dashboard" data-role-dashboard>
  <h2 id="role-dashboard">{t.title}</h2>
  {!own?<p role="status" className={styles.calm}>{HOME_TEXT[lang].noLists}</p>
   :!settled(data,cards)?<HomeSkeleton lang={lang} rows={Math.min(cards.length,4)}/>
   :<RoleStatusRows cards={cards} lang={lang} loaded={data.loaded} onRetry={data.refresh}/>}
 </section>;
}
