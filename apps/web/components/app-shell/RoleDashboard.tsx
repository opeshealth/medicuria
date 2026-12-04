"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {AlertTriangle,ArrowRight,RefreshCw} from "lucide-react";
import catalog from "../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {cardPhase,selectCards,DASHBOARD_TEXT,type CardPhase,type DashboardCard} from "../../lib/app-shell/role-dashboard.mjs";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import styles from "./workspace-home.module.css";

type Lang="en"|"fr";
type Loaded=CardPhase|{phase:"loading"};
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const targetOf=(card:DashboardCard)=>card.target.startsWith("/")?card.target:routes.get(card.target);

/** One bounded GET per card on the existing BFF. Failures never read as "nothing waiting". */
export async function readCard(card:DashboardCard,signal:AbortSignal):Promise<CardPhase>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetch(card.api,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body:unknown=null;
  if(res.ok){try{body=await res.json();}catch{return {phase:"unavailable"};}}
  return cardPhase(res.status,body,card.list);
 }catch{return {phase:"unavailable"};}
}

export function RoleDashboardCards({cards,lang,loaded}:{cards:DashboardCard[];lang:Lang;loaded:Record<string,Loaded>}){
 const t=DASHBOARD_TEXT[lang];
 return <ul className={styles.dashGrid}>{cards.map(card=>{
  const state=loaded[card.id]??{phase:"loading"},target=targetOf(card);
  if(card.module==="probe"&&state.phase!=="ready"&&state.phase!=="empty")return null;
  const alert=!!card.urgent&&state.phase==="ready";
  return <li key={card.id} className={styles.dashCard} data-dashboard-card={card.id} data-phase={state.phase} data-alert={alert||undefined}>
   <h3>{alert&&<AlertTriangle aria-hidden="true"/>}{card[lang]}</h3>
   {state.phase==="ready"?<p className={styles.dashCount}><strong>{state.more?t.more+" ":""}{state.count}</strong>{alert&&<span className={styles.dashAlert}>{t.alert}</span>}</p>
    :<p role="status" className={styles.dashState}>{state.phase==="loading"?t.loading:t[state.phase]}</p>}
   {target&&state.phase!=="denied"&&<Link className={styles.overviewLink} href={target} onClick={event=>workspaceNavigationIntent(event,target)}>{t.open}<ArrowRight aria-hidden="true"/></Link>}
  </li>;})}</ul>;
}

/** Role home (G-S04): assigned work and urgent exceptions first, quick actions follow in ModuleHome. */
export function RoleDashboard({state,lang,workArea}:{state:ShellState;lang:Lang;workArea?:string}){
 const cards=selectCards(state.statuses,workArea);
 const key=cards.map(c=>c.id).join(",");
 const [loaded,setLoaded]=useState<Record<string,Loaded>>({});const [tick,setTick]=useState(0);
 useEffect(()=>{
  const controller=new AbortController();setLoaded({});
  for(const card of cards)void readCard(card,controller.signal).then(result=>{if(!controller.signal.aborted)setLoaded(prev=>({...prev,[card.id]:result}));});
  return ()=>controller.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,tick]);
 const t=DASHBOARD_TEXT[lang];
 return <section className={styles.dashboard} aria-labelledby="role-dashboard" data-role-dashboard>
  <div className={styles.overviewHeading}><h2 id="role-dashboard">{t.title}</h2>{cards.length>0&&<button type="button" onClick={()=>setTick(n=>n+1)}><RefreshCw aria-hidden="true"/>{t.refresh}</button>}</div>
  {cards.some(c=>c.module!=="probe")?<p className={styles.description}>{t.firstPage}</p>:<p role="status" className={styles.dashState}>{t.none}</p>}
  <RoleDashboardCards cards={cards} lang={lang} loaded={loaded}/>
 </section>;
}
