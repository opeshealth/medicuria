"use client";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {useEffect,useRef,useState} from "react";
import Link from "next/link";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {RefreshCw} from "lucide-react";
import {bff,uuid} from "../../lib/clinical-bff";
import {call,showValue} from "../../lib/analytics/client";
import {enumLabel} from "../../lib/analytics/i18n";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import catalog from "../../lib/app-shell/catalog.json";
import styles from "./workspace-home.module.css";

type Lang="en"|"fr";
type Tile={metricKey:string;nameEn:string;nameFr:string;unit:string;state:string;value:string|number|null;numerator:string|number|null;stale:boolean;periodStart:string;periodEnd:string;computedAt:string};
type Phase="loading"|"ready"|"denied"|"login"|"unavailable";
export type OverviewState={registry:{phase:Phase;count?:number;verified?:number;provisional?:number};analytics:{phase:Phase;tiles?:Tile[]}};
const T={en:{title:"At a glance",refresh:"Refresh overview",registry:"Patient records",page:"Current authorised page · up to 25 records",records:"Records on this page",verified:"Verified identity",provisional:"Provisional identity",open:"Find a patient record",analytics:"Hospital indicators",empty:"No indicators have been returned for this session.",loading:"Loading authorised information…",denied:"Your role cannot view this information.",login:"Your session needs hospital sign-in.",unavailable:"This information is unavailable. No current figures are shown.",stale:"Out of date",period:"Reporting period",computed:"Computed",pageEmpty:"No patient records were returned on this page."},fr:{title:"En un coup d’œil",refresh:"Actualiser l’aperçu",registry:"Dossiers patients",page:"Page autorisée actuelle · 25 dossiers maximum",records:"Dossiers sur cette page",verified:"Identité vérifiée",provisional:"Identité provisoire",open:"Rechercher un dossier patient",analytics:"Indicateurs de l’hôpital",empty:"Aucun indicateur n’a été renvoyé pour cette session.",loading:"Chargement des informations autorisées…",denied:"Votre rôle ne permet pas de consulter ces informations.",login:"Votre session nécessite une connexion hospitalière.",unavailable:"Ces informations sont indisponibles. Aucun chiffre n’est présenté comme actuel.",stale:"Données anciennes",period:"Période du rapport",computed:"Calculé" ,pageEmpty:"Aucun dossier patient n’a été renvoyé sur cette page."}} as const;
const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.length>0&&v.length<=max;
const decimal=(v:unknown)=>v===null||(typeof v==="number"&&Number.isFinite(v))||(typeof v==="string"&&/^-?\d{1,24}(?:\.\d{1,12})?$/.test(v));
export function validDashboard(value:unknown):value is {tiles:Tile[]}{
 if(!value||typeof value!=="object")return false;const tiles=(value as {tiles?:unknown}).tiles;
 return Array.isArray(tiles)&&tiles.length<=500&&tiles.every(r=>r&&typeof r==="object"&&text(r.metricKey,160)&&text(r.nameEn,240)&&text(r.nameFr,240)&&text(r.unit,40)&&["OK","INCOMPLETE","SUPPRESSED","NO_DATA"].includes(r.state)&&decimal(r.value)&&decimal(r.numerator)&&typeof r.stale==="boolean"&&[r.periodStart,r.periodEnd,r.computedAt].every(v=>text(v,80)&&Number.isFinite(Date.parse(v))));
}
export function validRegistryPage(value:unknown):value is {items:{patientId:string;identityStatus:string}[]}{
 if(!value||typeof value!=="object")return false;const items=(value as {items?:unknown}).items;
 return Array.isArray(items)&&items.length<=25&&items.every(row=>row&&typeof row==="object"&&typeof row.patientId==="string"&&uuid.test(row.patientId)&&text(row.identityStatus,40)&&/^[A-Z_]+$/.test(row.identityStatus));
}
const phase=(status:number):Phase=>status===401?"login":[403,404].includes(status)?"denied":"unavailable";
/** Existing authenticated BFF reads only. No patient names, identifiers or underlying metric counts are retained. */
export async function readWorkspaceOverview(registry:boolean,analytics:boolean,signal:AbortSignal):Promise<OverviewState>{
 const [patients,metrics]=await Promise.all([registry?bff<unknown>("registry","GET","page",{query:{limit:25}}):null,analytics?call<unknown>("GET","dashboard",{signal}):null]);
 if((patients&&!patients.ok&&patients.status===401)||(metrics&&!metrics.ok&&metrics.status===401))return {registry:{phase:"login"},analytics:{phase:"login"}};
 const result:OverviewState={registry:{phase:"unavailable"},analytics:{phase:"unavailable"}};
 if(patients){if(!patients.ok)result.registry={phase:phase(patients.status)};else if(validRegistryPage(patients.data)){const rows=patients.data.items;result.registry={phase:"ready",count:rows.length,verified:rows.filter(row=>row.identityStatus==="VERIFIED").length,provisional:rows.filter(row=>row.identityStatus==="PROVISIONAL").length};}}
 if(metrics){if(!metrics.ok)result.analytics={phase:phase(metrics.status)};else if(validDashboard(metrics.data))result.analytics={phase:"ready",tiles:metrics.data.tiles.slice(0,3).map(row=>({metricKey:row.metricKey,nameEn:row.nameEn,nameFr:row.nameFr,unit:row.unit,state:row.state,value:row.state==="SUPPRESSED"||row.state==="NO_DATA"?null:row.value,numerator:row.state==="SUPPRESSED"||row.state==="NO_DATA"?null:row.numerator,stale:row.stale,periodStart:row.periodStart,periodEnd:row.periodEnd,computedAt:row.computedAt}))};}
 return result;
}
export function OverviewContent({lang,registry,analytics,data}:{lang:Lang;registry:boolean;analytics:boolean;data:OverviewState}){
 const t=T[lang],screens=catalog.groups.flatMap(g=>g.modules).flatMap(m=>m.screens);
 const patientRoute=screens.find(s=>s.id==="M01-S01")?.route;
 const analyticsRoute=screens.find(s=>s.id==="M28-S01")?.route;
 const status=(p:Phase)=>p==="ready"?null:<p role="status">{t[p]}</p>;
 return <div className={styles.overviewGrid}>
  {registry&&<section className={styles.overviewPanel} aria-labelledby="overview-patients"><h3 id="overview-patients">{t.registry}</h3><p className={styles.description}>{t.page}</p>{data.registry.phase!=="ready"?status(data.registry.phase):<><dl className={styles.pageCounts}><div><dt>{t.records}</dt><dd>{data.registry.count}</dd></div><div><dt>{t.verified}</dt><dd>{data.registry.verified}</dd></div><div><dt>{t.provisional}</dt><dd>{data.registry.provisional}</dd></div></dl>{data.registry.count===0&&<p>{t.pageEmpty}</p>}{patientRoute&&<Link className={styles.overviewLink} href={patientRoute} onClick={event=>workspaceNavigationIntent(event,patientRoute)}>{t.open}</Link>}</>}</section>}
  {analytics&&<section className={styles.overviewPanel} aria-labelledby="overview-indicators"><h3 id="overview-indicators">{t.analytics}</h3>{data.analytics.phase!=="ready"?status(data.analytics.phase):!data.analytics.tiles?.length?<p role="status">{t.empty}</p>:<><ul className={styles.indicatorList}>{data.analytics.tiles.map(row=><li key={row.metricKey}><h4>{lang==="fr"?row.nameFr:row.nameEn}</h4><strong className={styles.figure}>{showValue(row,lang)}</strong><p>{enumLabel(lang,"state",row.state)}{row.stale?" · "+t.stale:""}</p><p className={styles.description}>{t.period}: {showTime(row.periodStart,{utc:true})} → {showTime(row.periodEnd,{utc:true})}</p><p className={styles.description}>{t.computed}: {showTime(row.computedAt)}</p></li>)}</ul>{analyticsRoute&&<Link className={styles.overviewLink} href={analyticsRoute} onClick={event=>workspaceNavigationIntent(event,analyticsRoute)}>{lang==="fr"?"Ouvrir le tableau de bord analytique":"Open analytics dashboard"}</Link>}</>}</section>}
 </div>;
}
const loadingOverview=():OverviewState=>({registry:{phase:"loading"},analytics:{phase:"loading"}});
/** An opaque server-state object marks a render context, not an identity credential.
 * The read endpoints remain the authentication/scope authority. */
export function visibleOverviewData(snapshot:{context:ShellState|null;value:OverviewState},context:ShellState):OverviewState{
 return snapshot.context===context?snapshot.value:loadingOverview();
}
export function WorkspaceOverview({lang,registry,analytics,context}:{lang:Lang;registry:boolean;analytics:boolean;context:ShellState}){
 useFacilityProfile();
 const [snapshot,setSnapshot]=useState<{context:ShellState|null;value:OverviewState}>({context:null,value:loadingOverview()}),[refresh,setRefresh]=useState(0);const epoch=useRef(0);
 useEffect(()=>{const current=++epoch.current,controller=new AbortController();setSnapshot({context,value:loadingOverview()});void readWorkspaceOverview(registry,analytics,controller.signal).then(value=>{if(epoch.current===current&&!controller.signal.aborted)setSnapshot({context,value});}).catch(()=>{if(epoch.current===current&&!controller.signal.aborted)setSnapshot({context,value:{registry:{phase:"unavailable"},analytics:{phase:"unavailable"}}});});return()=>{epoch.current++;controller.abort();};},[context,registry,analytics,refresh]);
 if(!registry&&!analytics)return null;
 const data=visibleOverviewData(snapshot,context);
 return <section className={styles.overview} aria-labelledby="workspace-overview"><div className={styles.overviewHeading}><h2 id="workspace-overview">{T[lang].title}</h2><button type="button" onClick={()=>setRefresh(n=>n+1)}><RefreshCw aria-hidden="true"/>{T[lang].refresh}</button></div><OverviewContent lang={lang} registry={registry} analytics={analytics} data={data}/></section>;
}
