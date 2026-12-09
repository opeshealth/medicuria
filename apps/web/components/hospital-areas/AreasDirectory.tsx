"use client";
import Link from "next/link";
import {ChevronRight,MapPin,UserCheck} from "lucide-react";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {KINDS,areaHref,areaName,isMine,kindLabel,sortAreas,type Area} from "../../lib/hospital-areas/areas.mjs";
import {Badge,StateMessage} from "../dashboards/kit";
import {useHospitalAreas,useMyPlaces} from "./data";
import {KIND_ICONS,TEXT,type Lang,type Text} from "./text";
import styles from "./hospital-areas.module.css";

function AreaCard({area,lang,t,mine}:{area:Area;lang:Lang;t:Text;mine:boolean}){
 const Icon=KIND_ICONS[area.kind];
 return <li><Link className={styles.card} href={areaHref(area.code)}>
  <Icon aria-hidden="true"/>
  <div><strong>{areaName(area,lang)}</strong><span>{kindLabel(area.kind,lang)}</span></div>
  <div className={styles.cardEnd}>{mine&&<Badge tone="info" icon={UserCheck}>{t.mineHint}</Badge>}<ChevronRight aria-hidden="true"/></div>
 </Link></li>;
}

/** Every active area of the hospital, grouped by kind; the person's own areas first. */
export function AreasDirectory({reads}:{reads?:{points:boolean;shifts:boolean}}={}){
 const [lang]=useShellLanguage();
 const l:Lang=lang==="fr"?"fr":"en",t=TEXT[l];
 const {state,reload}=useHospitalAreas();
 const places=useMyPlaces(reads);
 const areas=state.phase==="ready"?sortAreas(state.areas,l):[];
 const mine=areas.filter(a=>isMine(a,places));
 return <div className={styles.page}>
  <header className={styles.head}><div><h1><MapPin aria-hidden="true"/>{t.title}</h1><p className={styles.lead}>{t.lead}</p></div></header>
  {state.phase==="loading"&&<StateMessage kind="loading" lang={l} message={t.loading}/>}
  {state.phase==="failed"&&<StateMessage kind="unavailable" lang={l} message={t.failed} onRetry={reload} retryLabel={t.retry}/>}
  {state.phase==="ready"&&areas.length===0&&<StateMessage kind="empty" lang={l} message={t.notConfigured}/>}
  {mine.length>0&&<section className={styles.kind} aria-labelledby="areas-mine">
   <h2 id="areas-mine"><UserCheck aria-hidden="true"/>{t.mine}</h2>
   <ul className={styles.cards}>{mine.map(a=><AreaCard key={a.code} area={a} lang={l} t={t} mine/>)}</ul>
  </section>}
  {KINDS.map(k=>{
   const list=areas.filter(a=>a.kind===k.kind);
   if(!list.length)return null;
   const Icon=KIND_ICONS[k.kind];
   return <section key={k.kind} className={styles.kind} aria-labelledby={"areas-"+k.kind}>
    <h2 id={"areas-"+k.kind}><Icon aria-hidden="true"/>{l==="fr"?k.fr:k.en}</h2>
    <ul className={styles.cards}>{list.map(a=><AreaCard key={a.code} area={a} lang={l} t={t} mine={isMine(a,places)}/>)}</ul>
   </section>;
  })}
 </div>;
}
