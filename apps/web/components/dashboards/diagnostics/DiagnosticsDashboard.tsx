"use client";
import {createContext,useContext,useEffect,useMemo,useRef,useState,type MouseEvent,type ReactNode} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {plainCode} from "../../../lib/dashboards/plain-code";
import {AlertTriangle,ArrowRight,CheckCircle2,ChevronsDownUp,ChevronsUpDown,ClipboardCheck,Clock,Droplet,FileCheck2,FlaskConical,Microscope,PackageX,Pill,ScanLine,Search,ShieldAlert,Siren,TestTubes,Warehouse,X} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {handoffLabTask,handoffCriticalNotification} from "../../lab/lab-workflow";
import {stashOrder,stashDispense} from "../../pharmacy/task-context";
import {setPatientHandoff} from "../../encounters/patient-handoff";
import {isEncounterNavigation} from "../../encounters/encounter-context";
import {PatientTaskLink} from "../../encounters/PatientTaskLink";
import {labPrintPath} from "../../../lib/lab/events";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {DIAGNOSTICS_TEXT,ROW_LIMIT,SOURCES,TARGETS,bloodView,combinedPhase,failedReads,imagingView,labView,pharmacyView,priorityRank,readPhase,urgentItems,
 type DiagnosticsRole,type Read,type Reads,type Row,type Source} from "../../../lib/dashboards/diagnostics.mjs";
import {CriticalAlert,CriticalAlerts,Badge,DashboardGrid,Panel,StatTile,StateMessage,TileList,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
import styles from "./diagnostics.module.css";
import {PatientBanner} from "../kit";
import {HomeFailed,HomeRetry,HomeSkeleton,RoleHome,type HomeAction} from "../../app-shell/RoleDashboard";

type Lang="en"|"fr";
type T=typeof DIAGNOSTICS_TEXT.en;
const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const href=(screen:string)=>routes.get(screen);
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const screenWithQuery=(screen:string,params?:Record<string,string|null|undefined>)=>{
 const base=href(screen);if(!base)return undefined;
 if(!params)return base;
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(params))if(v!==null&&v!==undefined&&String(v).trim()!=="")q.set(k,String(v));
 const qs=q.toString();
 return qs?`${base}?${qs}`:base;
};

/** One bounded GET on the existing BFF. Failures never read as "nothing waiting". */
export async function readSource(source:Source,signal:AbortSignal):Promise<Read>{
 if(typeof navigator!=="undefined"&&!navigator.onLine)return {phase:"unavailable"};
 try{
  const res=await fetch(source.api,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal});
  let body:unknown=null;
  try{body=await res.json();}catch{if(res.ok)return {phase:"unavailable"};}
  return readPhase(res.status,body,source);
 }catch{return {phase:"unavailable"};}
}

/** All reads of one home; restarts when the session (user, facility) changes or on refresh. */
export function useDiagnosticsReads(role:DiagnosticsRole,sessionKey:string,closed:readonly string[]=[]){
 const [reads,setReads]=useState<Reads>({});const [tick,setTick]=useState(0);const [readAt,setReadAt]=useState<number|null>(null);
 const shown=useRef("");
 useAutoRefresh(()=>setTick(n=>n+1));
 useEffect(()=>{
  const controller=new AbortController(),session=role+"|"+sessionKey;
  if(shown.current!==session){shown.current=session;setReads({});setReadAt(null);}
  // A module this role cannot open is never requested; its reads stay "denied", which shows nothing.
  setReads(prev=>({...prev,...Object.fromEntries(SOURCES[role].filter(s=>closed.includes(s.module)).map(s=>[s.id,{phase:"denied"} as Read]))}));
  const sources=SOURCES[role].filter(s=>!closed.includes(s.module));let left=sources.length;
  for(const source of sources)void readSource(source,controller.signal).then(result=>{
   if(controller.signal.aborted)return;
   setReads(prev=>({...prev,[source.id]:result}));
   if(--left===0)setReadAt(Date.now());
  });
  return ()=>controller.abort();
 },[role,sessionKey,tick,closed.join(",")]);
 return {reads,readAt,refresh:()=>setTick(n=>n+1)};
}

const show=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
/** Names for the formulary entry identifiers that pharmacy rows carry. One read of the approved formulary under the pharmacist's own sign-in;
 * if it cannot be read the identifier is not shown to staff, the row says the name is unavailable instead. */
function useMedicineNames(lang:Lang):(id:unknown)=>string{
 const [names,setNames]=useState<Record<string,string>|null>(null);
 useEffect(()=>{
  const c=new AbortController();
  void (async()=>{try{
   const r=await fetch("/api/content/proxy/formulary?status=APPROVED&size=100",{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:c.signal});
   const v=r.ok?await r.json() as {items?:{id:string;productCode?:string;productDisplayEn?:string;formulation?:string}[]}:null;
   if(c.signal.aborted)return;
   setNames(v&&Array.isArray(v.items)?Object.fromEntries(v.items.map(e=>[e.id.toLowerCase(),(e.productDisplayEn??e.productCode??"")+(e.formulation?" · "+e.formulation:"")])):{});
  }catch{if(!c.signal.aborted)setNames({});}})();
  return()=>c.abort();
 },[]);
 const unavailable=lang==="fr"?"Nom du médicament indisponible":"Medicine name unavailable";
 return id=>{const k=show(id);if(k==="—")return k;const n=names?.[k.toLowerCase()];if(n)return n;return /^[0-9a-f]{8}-[0-9a-f]{4}-/i.test(k)?(names===null?"…":unavailable):k;};
}
function when(lang:Lang,v:unknown,dateOnly=false){
 if(v===null||v===undefined||v==="")return "—";
 const s=String(v),day=/^\d{4}-\d{2}-\d{2}$/.test(s);
 const ts=typeof v==="number"?new Date(v<1e11?v*1000:v).toISOString():s;
 if(day){
  const t=Date.parse(s+"T00:00:00Z");
  if(!Number.isFinite(t))return s;
  return new Intl.DateTimeFormat(lang==="fr"?"fr":"en-GB",{dateStyle:"medium",timeZone:"UTC"}).format(t);
 }
 const formatted=showTime(ts);
 return dateOnly&&formatted.includes(" ")?formatted.slice(0,formatted.indexOf(" ")):formatted;
}
function parseMs(v:unknown):number|null{
 if(typeof v==="number"&&Number.isFinite(v))return v<1e11?v*1000:v;
 if(typeof v==="string"&&v.trim()){const t=Date.parse(v);return Number.isFinite(t)?t:null;}
 return null;
}
function elapsedMinutes(v:unknown,now:number):number|null{
 const ms=parseMs(v);return ms===null?null:Math.max(0,Math.round((now-ms)/60000));
}
function daysUntil(v:unknown,now:number):number|null{
 const ms=parseMs(v);return ms===null?null:Math.ceil((ms-now)/86400000);
}
function formatDuration(mins:number,lang:Lang){
 const m=Math.abs(Math.round(mins)),h=Math.floor(m/60),r=m%60;
 return h>0?(lang==="fr"?`${h} h ${String(r).padStart(2,"0")}`:`${h} h ${r} min`):`${r} min`;
}
/** Refresh of the home, for the "Try again" of a list that failed to load. */
const Retry=createContext<{refresh:()=>void;lang:Lang}>({refresh:()=>{},lang:"en"});
function stateFor(phase:string|undefined,t:T,action?:ReactNode):StateProps|undefined{
 switch(phase??"loading"){
  case "loading":return {kind:"loading",message:t.loading};
  case "empty":return {kind:"empty",message:t.empty};
  case "denied":return {kind:"denied",message:t.denied};
  case "login":return {kind:"login",message:t.login};
  case "off":return {kind:"unavailable",message:t.off};
  case "unavailable":return {kind:"unavailable",message:t.unavailable,action};
  default:return undefined;
 }
}
const fill=(s:string,v:Record<string,string|number>)=>s.replace(/\{(\w+)\}/g,(_,k)=>String(v[k]??""));
const priorityTone=(p:unknown):Tone|undefined=>{const r=priorityRank(p);return r<=1?"urgent":r===2?"warning":undefined;};
function Priority({value,t}:{value:unknown;t:T}){
 const code=String(value??"").toUpperCase(),label=(t.priority as Record<string,string>)[code]??show(value);
 return <Badge tone={priorityTone(value)}>{label}</Badge>;
}
function Open({screen,t,label}:{screen:string;t:T;label?:string}){
 const target=href(screen);if(!target)return null;
 return <Link className="button-open" href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,target)}>{label??t.open}<ArrowRight aria-hidden="true"/></Link>;
}
function RowChip({screen,params,patientId,onNavigate,variant="secondary",children}:{
 screen:string;params?:Record<string,string|null|undefined>;patientId?:unknown;onNavigate?:()=>void;variant?:"primary"|"urgent"|"secondary";children:ReactNode;
}){
 const target=screenWithQuery(screen,params);
 if(!target)return null;
 const cls=variant==="urgent"?styles.chipUrgent:variant==="primary"?styles.chipPrimary:styles.chipAction;
 const pid=typeof patientId==="string"&&UUID_RE.test(patientId)?patientId:null;
 return <Link className={cls} href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>{
  if(isEncounterNavigation(e)){if(pid)setPatientHandoff(pid);onNavigate?.();}
  workspaceNavigationIntent(e,target);
 }}>{children}</Link>;
}

/** Interactive toolbar for client-side search & segmented toggles above any diagnostics worklist. */
function WorklistToolbar({query,onQuery,placeholder,lang,children}:{
 query:string;onQuery:(v:string)=>void;placeholder:string;lang:Lang;children?:ReactNode;
}){
 const fr=lang==="fr";
 return <div className={styles.toolbar}>
  <label className={styles.searchBox}>
   <Search aria-hidden="true"/>
   <input type="search" value={query} onChange={e=>onQuery(e.target.value)} placeholder={placeholder} aria-label={placeholder} autoComplete="off"/>
   {query&&<button type="button" className={styles.searchClear} onClick={()=>onQuery("")} aria-label={fr?"Effacer la recherche":"Clear search"}><X aria-hidden="true"/></button>}
  </label>
  {children&&<div className={styles.toolbarFilters}>{children}</div>}
 </div>;
}

/** Interactive filter chips (replaces dead static count tags): clicking filters the worklist below. */
function FilterChips({label,items,active,onSelect,lang,lowThreshold}:{
 label:string;items:{value:string;label?:string;count:number}[];active:string;onSelect:(value:string)=>void;lang:Lang;lowThreshold?:number;
}){
 if(!items.length)return null;
 const fr=lang==="fr";
 return <div className={styles.counts}>
  <h4>{label}</h4>
  <div className={styles.chipRow} role="group" aria-label={label}>
   {items.map(i=>{
    const selected=active===i.value;
    const low=lowThreshold!==undefined&&i.count<=lowThreshold;
    return <button key={i.value} type="button" className={selected?styles.filterChipActive:styles.filterChip} data-low={low||undefined} aria-pressed={selected} onClick={()=>onSelect(selected?"":i.value)}>
     <span>{i.label??i.value}</span>
     <strong>{i.count}</strong>
    </button>;
   })}
   {active&&<button type="button" className={styles.clearChip} onClick={()=>onSelect("")}>{fr?"Tout afficher":"Clear filter"}</button>}
  </div>
 </div>;
}

/** A panel's list: rows when the reads succeeded, otherwise an explicit state. Supports expandable view when more than ROW_LIMIT rows match. */
function Rows({caption,columns,rows,rowKey,rowTone,phase,capped,t,screen,lang,filteredEmpty}:{
 caption:string;columns:Column<Row>[];rows:Row[];rowKey:(r:Row)=>string;rowTone?:(r:Row)=>Tone|undefined;
 phase:string;capped?:boolean;t:T;screen:string;lang:Lang;filteredEmpty?:boolean;
}){
 const [expanded,setExpanded]=useState(false);
 const fr=lang==="fr";
 const retry=useContext(Retry);
 if((phase??"loading")==="loading")return <HomeSkeleton lang={lang}/>;
 if(phase!=="ready"&&phase!=="empty")return <StateMessage {...stateFor(phase,t,<HomeRetry lang={lang} onRetry={retry.refresh}/>)!}/>;
 if(!rows.length)return <StateMessage kind="empty" message={filteredEmpty?(fr?"Aucun élément ne correspond au filtre actif.":"No records match the active filter."):t.empty}/>;
 const shown=expanded?rows:rows.slice(0,ROW_LIMIT);
 const total=capped?fill(t.atLeast,{n:rows.length}):String(rows.length);
 return <>
  <WorklistTable clinical caption={caption} columns={columns} rows={shown} rowKey={rowKey} rowTone={rowTone}/>
  <div className={styles.more}>
   <span>{fill(t.showing,{n:shown.length,m:total})}</span>
   <div className={styles.moreActions}>
    {rows.length>ROW_LIMIT&&(
     <button type="button" className={styles.expandBtn} onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>
      {expanded?<ChevronsDownUp aria-hidden="true"/>:<ChevronsUpDown aria-hidden="true"/>}{expanded?(fr?`Réduire (${ROW_LIMIT})`:`Show top ${ROW_LIMIT}`):(fr?`Afficher tout (${rows.length})`:`Show all (${rows.length})`)}
     </button>
    )}
    <Open screen={screen} t={t}/>
   </div>
  </div>
 </>;
}

const countText=(t:T,count:number|null,capped:boolean)=>count===null?"—":capped?fill(t.atLeast,{n:count}):String(count);

type StatusRow={key:string;label:string;phase:string|undefined;count:number|null;capped?:boolean;tone?:Tone;badge?:string;target?:string|null};
/** Counts by status as one compact list: quiet at zero, one placeholder while reading, "Try again" when a read failed. Never a tile per status. */
function StatusRows({label,rows,t}:{label:string;rows:StatusRow[];t:T}){
 const retry=useContext(Retry);
 const shown=rows.filter(r=>r.phase!=="denied"&&r.phase!=="off");
 if(shown.some(r=>(r.phase??"loading")==="loading"))return <HomeSkeleton lang={retry.lang}/>;
 if(shown.some(r=>r.phase!=="ready"&&r.phase!=="empty"))return <HomeFailed lang={retry.lang} onRetry={retry.refresh}/>;
 return <ul className={styles.statusRows} aria-label={label} data-status-rows>{shown.map(r=><li key={r.key} data-zero={!r.count||undefined}>
  <span>{r.label}</span>
  {r.count?<><strong>{countText(t,r.count,!!r.capped)}</strong>{r.badge&&<Badge tone={r.tone}>{r.badge}</Badge>}
   {r.target&&<Link className="button-open" href={r.target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,r.target!)}>{t.open}<ArrowRight aria-hidden="true"/></Link>}</>
   :<span className={styles.statusQuiet}>{t.empty}</span>}
 </li>)}</ul>;
}

// ---------------- main card and the column beside it ----------------
type Tab={id:string;label:string;phase:string;count?:number;capped?:boolean;node:ReactNode};
/** One card holds the work lists as tabs; every list stays in the page and the unselected ones are hidden. A count shows only after a successful read. */
function Board({tabs,side,t}:{tabs:Tab[];side:ReactNode;t:T}){
 const [picked,setPicked]=useState<string|null>(null);
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 const tab=tabs.some(x=>x.id===picked)?picked:tabs[0]?.id;
 const moveTab=(idx:number)=>{const next=tabs[idx];if(!next)return;setPicked(next.id);tabRefs.current[idx]?.focus();};
 return <div className={styles.board} data-span={12}>
  <div className={styles.queue} data-diagnostics-queue>
   <div className={styles.tabs} role="tablist" aria-label={t.lists}>{tabs.map((x,i)=>{
    const selected=x.id===tab;
    return <button key={x.id} ref={el=>{tabRefs.current[i]=el;}} type="button" role="tab" id={`diag-tab-${x.id}`} aria-selected={selected} aria-controls={`diag-panel-${x.id}`} tabIndex={selected?0:-1} onClick={()=>setPicked(x.id)} onKeyDown={e=>{
     if(e.key==="ArrowRight"){e.preventDefault();moveTab((i+1)%tabs.length);}
     else if(e.key==="ArrowLeft"){e.preventDefault();moveTab((i-1+tabs.length)%tabs.length);}
     else if(e.key==="Home"){e.preventDefault();moveTab(0);}
     else if(e.key==="End"){e.preventDefault();moveTab(tabs.length-1);}
    }}>
    {x.label}{x.count!==undefined&&(x.phase==="ready"||x.phase==="empty")&&<span> ({x.count}{x.capped?"+":""})</span>}</button>;})}</div>
   {tabs.map(x=><div key={x.id} role="tabpanel" id={`diag-panel-${x.id}`} aria-labelledby={`diag-tab-${x.id}`} hidden={x.id!==tab}>{x.node}</div>)}
  </div>
  <div className={styles.side}>{side}</div>
 </div>;
}

// ---------------- urgent strip ----------------
function UrgentStrip({role,reads,t,now}:{role:DiagnosticsRole;reads:Reads;t:T;now:number}){
 const retry=useContext(Retry);
 const items=urgentItems(role,reads,now),down=failedReads(role,reads);
 const loading=SOURCES[role].some(s=>!reads[s.id]);
 // Nothing urgent is one quiet line above the worklist, not a card.
 if(!items.length&&!down)return <div data-span={12} data-calm className={styles.calm}>{loading?<HomeSkeleton lang={retry.lang} rows={1}/>:<StateMessage kind="empty" message={t.noUrgent}/>}</div>;
 return <div className={styles.banner} data-span={12} data-alert={items.length>0||undefined}><Panel id="diag-urgent" title={t.urgentTitle} icon={Siren} tone={items.length?"urgent":undefined}>
  {down>0&&<HomeFailed lang={retry.lang} onRetry={retry.refresh}/>}
  {items.length>0?<div data-urgent-strip><CriticalAlerts label={t.urgentTitle}>{items.map(item=>{const target=href(item.target);
   return <CriticalAlert key={item.id} id={item.id} title={(item.capped?fill(t.atLeast,{n:item.count}):item.count)+" "+(t.urgent as Record<string,string>)[item.id]} href={target} actionLabel={t.open} onNavigate={target?(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,target):undefined}/>;})}</CriticalAlerts></div>
   :loading?<HomeSkeleton lang={retry.lang} rows={1}/>:down===0?<StateMessage kind="empty" message={t.noUrgent}/>:null}
 </Panel></div>;
}

// ---------------- pharmacist ----------------
function PharmacyPanels({reads,t,lang,now}:{reads:Reads;t:T;lang:Lang;now:number}){
 const fr=lang==="fr";
 const p=t.pharmacy,c=p.cols,v=pharmacyView(reads,now),g=TARGETS.pharmacy,medicine=useMedicineNames(lang);
 const qPhase=combinedPhase(reads,["queue"]);
 const stage=(s:string)=>(p.stage as Record<string,string>)[s]??s;

 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState<""|"urgent"|"routine">("");
 const [picked,setPicked]=useState("");
 const [regSearch,setRegSearch]=useState("");
 const filteredRegister=useMemo(()=>{
  const term=regSearch.trim().toLowerCase();
  if(!term)return v.registerChecks;
  return v.registerChecks.filter(r=>[show(r.movementType),show(r.locationCode),show(r.reasonCode)].join(" ").toLowerCase().includes(term));
 },[v.registerChecks,regSearch]);
 const isUrgent=(r:Row)=>priorityRank(r.priority)<=1;
 const rows=useMemo(()=>{
  const term=search.trim().toLowerCase();
  return v.queue.filter(r=>{
   if(filter&&isUrgent(r)!==(filter==="urgent"))return false;
   return !term||[show(r.patientLabel),medicine(r.productCode),stage(r.stage),show(r.priority)].join(" ").toLowerCase().includes(term);
  });
 },[v.queue,filter,search,medicine]);
 const chosen=rows.find(r=>show(r.orderRef)===picked)??rows[0];
 const allergy=usePatientAllergyStatus(typeof chosen?.patientRef==="string"?chosen.patientRef:null,lang);
 const stageBadge=(r:Row)=><Badge tone={r.stage==="denied"?"urgent":r.stage==="handover"?"good":r.stage==="release"?"warning":"info"}>{stage(r.stage)}</Badge>;
 const quantity=(r:Row)=>show(r.quantity)+(r.unit?" "+r.unit:"");

 const stockTile=(label:string,list:Row[],src:string,screen:string,tone:Tone)=>{const ph=combinedPhase(reads,[src]);
  return ph==="ready"||ph==="empty"?<StatTile label={label} value={countText(t,list.length,!!(reads[src] as Read)?.capped)} tone={list.length?tone:undefined}
   badge={list.length?(tone==="urgent"?t.attention:t.check):undefined} href={href(screen)} linkLabel={t.open}/>:ph==="denied"?null:<StatTile label={label} state={stateFor(ph,t)}/>;};

 const pharmacyAction=(r:Row)=>{
  if(!UUID_RE.test(String(r.orderRef??"")))return <span>—</span>;
  const dispense=String(r.latestDispenseId??"");
  if(UUID_RE.test(dispense)&&["release","denied","handover"].includes(r.stage)){
   const target=r.stage==="handover"?g.handover:g.release;
   const label=r.stage==="handover"?(fr?"Remettre":"Hand over"):r.stage==="denied"?(fr?"Revoir refus":"Review denial"):(fr?"Revoir la libération":"Review release");
   return <RowChip screen={target} onNavigate={()=>stashDispense(dispense)} variant={r.stage==="denied"?"urgent":"primary"}>{label}<ArrowRight aria-hidden="true"/></RowChip>;
  }
  return <RowChip screen={g.workbench} onNavigate={()=>stashOrder(r)} variant={priorityRank(r.priority)<=1?"urgent":"primary"}>{fr?"Ouvrir l’ordonnance":"Open prescription"}<ArrowRight aria-hidden="true"/></RowChip>;
 };

 const figure=(label:string,src:string,count:number,screen:string,tone:Tone)=>{const ph=combinedPhase(reads,[src]);
  if(ph==="denied")return null;
  return ph==="ready"||ph==="empty"?<StatTile label={label} value={countText(t,count,!!(reads[src] as Read)?.capped)} tone={count?tone:undefined} href={href(screen)} linkLabel={t.open}/>:<StatTile label={label} state={stateFor(ph,t)}/>;};

 return <>
  <div data-span={12} data-kpi-row><TileList label={p.kpis}>
   {figure(p.inQueue,"queue",v.queue.length,g.queue,"info" as Tone)}
   {figure(stage("handover"),"queue",v.toHandOver.length,g.queue,"good" as Tone)}
   {figure(p.low,"reorder",v.lowStock.length,g.stock,"warning")}
   {figure(p.interventions,"exceptions",v.exceptions.length,g.exceptions,"urgent")}
  </TileList></div>
  <div className={styles.pharmacy} data-span={12}>
   <Panel id="diag-queue" icon={Pill} title={p.queue} description={p.queueDesc} action={<Open screen={g.queue} t={t}/>}>
    {qPhase==="ready"&&v.queue.length>0&&<>
     <FilterChips label={p.stageCounts} lang={lang} active={filter} onSelect={x=>setFilter(x as typeof filter)} items={[
      {value:"urgent",label:fr?"Urgent":"Urgent",count:v.queue.filter(isUrgent).length},
      {value:"routine",label:fr?"Normal":"Normal",count:v.queue.filter(r=>!isUrgent(r)).length}].filter(x=>x.count>0)}/>
     <WorklistToolbar query={search} onQuery={setSearch} lang={lang} placeholder={fr?"Rechercher patient, médicament ou étape…":"Search patient, medicine, or stage…"}/>
    </>}
    {qPhase!=="ready"||!rows.length?<Rows t={t} lang={lang} screen={g.queue} phase={qPhase} caption={p.queue} rows={[]} filteredEmpty={qPhase==="ready"&&v.queue.length>0} rowKey={r=>show(r.orderRef)} columns={[]}/>
    :<div className="list-rows-wrap"><table className="list-rows" aria-label={p.queue}>
      <thead><tr><th scope="col">{c.patient}</th><th scope="col">{c.product}</th><th scope="col">{c.priority}</th><th scope="col">{c.stage}</th></tr></thead>
      <tbody>{rows.map(r=>{const key=show(r.orderRef),on=r===chosen;return <tr key={key} data-handed={on||undefined}>
       <td data-primary="" data-label={c.patient}><button type="button" className={styles.pick} aria-pressed={on} data-pick="" onClick={()=>setPicked(key)}>{show(r.patientLabel)}</button></td>
       <td data-label={c.product}>{medicine(r.productCode)} · {quantity(r)}</td>
       <td data-label={c.priority}><Priority value={r.priority} t={t}/></td>
       <td data-label={c.stage}>{stageBadge(r)}</td></tr>;})}</tbody></table></div>}
   </Panel>
   <Panel id="diag-detail" icon={ClipboardCheck} title={fr?"Patient et ordonnance":"Patient and prescription"}>
    {!chosen?<StateMessage kind={qPhase==="ready"||qPhase==="empty"?"empty":"unavailable"} message={fr?"Aucune ordonnance à afficher.":"No prescription to show."}/>
    :<div className={styles.detail}>
      <PatientBanner name={show(chosen.patientLabel)} demographics={medicine(chosen.productCode)+" · "+quantity(chosen)} location={stage(chosen.stage)} allergy={allergy} lang={lang}/>
      <dl><div><dt>{c.product}</dt><dd>{medicine(chosen.productCode)}</dd></div><div><dt>{c.qty}</dt><dd>{quantity(chosen)}</dd></div>
       <div><dt>{c.priority}</dt><dd><Priority value={chosen.priority} t={t}/></dd></div><div><dt>{c.stage}</dt><dd>{stageBadge(chosen)}</dd></div></dl>
      <div className={styles.moreActions}>{pharmacyAction(chosen)}</div>
     </div>}
   </Panel>
  </div>
  <div className={styles.pharmacy} data-span={12}>
    <Panel id="diag-stock" icon={PackageX} title={p.stockAlerts} description={p.stockDesc} action={<Open screen={g.stock} t={t}/>}>
     <TileList label={p.stockAlerts}>
      {stockTile(p.expired,v.expired,"stock",g.stock,"urgent")}
      {stockTile(p.blocked,v.blocked,"stock",g.stock,"warning")}
      {stockTile(p.outOfStock,v.outOfStock,"stock",g.stock,"warning")}
      {stockTile(p.low,v.lowStock,"reorder",g.stores,"warning")}
      {stockTile(p.near,v.nearExpiry,"expiry",g.stores,"warning")}
     </TileList>
     {v.lowStock.length>0&&<div className={styles.sub}><Rows t={t} lang={lang} screen={g.stores} phase="ready" caption={p.lowTable} rows={v.lowStock} rowKey={r=>show(r.itemId)} columns={[
      {key:"item",label:c.item,render:r=>show(r.title??r.sku)},
      {key:"usable",label:c.usable,numeric:true,render:r=>show(r.usableAvailable)},
      {key:"reorder",label:c.reorderPoint,numeric:true,render:r=>show(r.reorderPoint)},
      {key:"act",label:fr?"Action":"Action",render:()=><RowChip screen={g.stores} variant="secondary">{fr?"Réappro.":"Reorder"}<ArrowRight aria-hidden="true"/></RowChip>}]}/></div>}
     {v.nearExpiry.length>0&&<div className={styles.sub}><Rows t={t} lang={lang} screen={g.stores} phase="ready" capped={(reads.expiry as Read)?.capped} caption={p.nearTable} rows={v.nearExpiry}
      rowKey={r=>[r.itemId,r.lot,r.bin].map(show).join("|")} rowTone={r=>r.status==="EXPIRED"?"urgent":undefined} columns={[
      {key:"item",label:c.item,render:r=>show(r.title??r.sku)},
      {key:"lot",label:c.lot,render:r=>show(r.lot)},
      {key:"expiry",label:c.expiry,render:r=>when(lang,r.expiryDate,true)},
      {key:"days",label:c.days,numeric:true,render:r=>show(r.daysToExpiry)}]}/></div>}
     {v.expired.length>0&&<div className={styles.sub}><Rows t={t} lang={lang} screen={g.stock} phase="ready" caption={p.expiredTable} rows={v.expired}
      rowKey={r=>show(r.batchId)+"|"+show(r.locationCode)} rowTone={()=>"urgent"} columns={[
      {key:"product",label:c.product,render:r=>medicine(r.productCode)},
      {key:"batch",label:c.batch,render:r=>show(r.batchNo)},
      {key:"expiry",label:c.expiry,render:r=>when(lang,r.expiryDate,true)},
      {key:"onHand",label:c.onHand,numeric:true,render:r=>show(r.onHand)},
      {key:"act",label:fr?"Action":"Action",render:()=><RowChip screen={g.stock} variant="urgent">{fr?"Quarantaine":"Quarantine"}<ArrowRight aria-hidden="true"/></RowChip>}]}/></div>}
    </Panel>
   <Panel id="diag-interventions" icon={ShieldAlert} title={p.interventions} description={p.interventionsDesc} action={<Open screen={g.exceptions} t={t}/>}>
    <Rows t={t} lang={lang} screen={g.exceptions} phase={combinedPhase(reads,["exceptions"])} capped={(reads.exceptions as Read)?.capped} caption={p.interventions} rows={v.exceptions}
     rowKey={r=>show(r.exceptionId)} rowTone={r=>r.kind==="STOP_REQUESTED"?"urgent":undefined} columns={[
     {key:"kind",label:c.kind,render:r=><Badge tone={r.kind==="STOP_REQUESTED"?"urgent":"warning"}>{(p.kind as Record<string,string>)[r.kind]??show(r.kind)}</Badge>},
     {key:"opened",label:c.opened,render:r=>when(lang,r.openedAt)},
     {key:"act",label:fr?"Action":"Action",render:r=><RowChip screen={g.exceptions} params={{exception:r.exceptionId?String(r.exceptionId):undefined}} variant={r.kind==="STOP_REQUESTED"?"urgent":"primary"}>{r.kind==="STOP_REQUESTED"?(fr?"Confirmer arrêt":"Confirm stop"):(fr?"Traiter":"Resolve")}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
   </Panel>
  </div>
  <div data-span={12}>
    <Panel id="diag-register" icon={ClipboardCheck} title={p.register} description={p.registerDesc} action={<Open screen={g.register} t={t}/>}>
     {v.registerChecks.length>0&&<WorklistToolbar query={regSearch} onQuery={setRegSearch} lang={lang} placeholder={fr?"Rechercher mouvement, emplacement ou motif…":"Search movement, location, or reason…"}/>}
     <Rows t={t} lang={lang} screen={g.register} phase={combinedPhase(reads,["movements"])} capped={(reads.movements as Read)?.capped} caption={p.register} rows={filteredRegister}
      filteredEmpty={v.registerChecks.length>0&&filteredRegister.length===0} rowKey={r=>show(r.movementId)} columns={[
      {key:"type",label:c.type,render:r=>show(r.movementType)},
      {key:"location",label:c.location,render:r=>show(r.locationCode)},
      {key:"qty",label:c.qty,numeric:true,render:r=>show(r.quantity)},
      {key:"reason",label:c.reason,render:r=>show(r.reasonCode)},
      {key:"proposed",label:c.proposed,render:r=>when(lang,r.proposedAt)},
      {key:"act",label:fr?"Contrôle":"Sign-off",render:r=><RowChip screen={g.register} params={{movement:r.movementId?String(r.movementId):undefined}} variant="primary">{fr?"Contre-signer":"Witness"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
     {/* These movements do not say which products are controlled, so they are not presented as a controlled-drug register. */}
     <Gap t={t}>{p.registerGap}</Gap>
    </Panel>
  </div>
 </>;
}

// ---------------- laboratory ----------------
/** Every laboratory order of one patient, each with its preview and, once results exist, the existing correction screen. */
function PatientTests({patient,name,t,lang,onClose}:{patient:string;name:string;t:T;lang:Lang;onClose:()=>void}){
 const fr=lang==="fr",l=t.laboratory,c=l.cols;
 const [orders,setOrders]=useState<Row[]|null>(null);const [failed,setFailed]=useState(false);
 useEffect(()=>{
  const controller=new AbortController();setOrders(null);setFailed(false);
  fetch("/api/lab/proxy/patients/"+patient+"/orders",{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",signal:controller.signal})
   .then(async res=>{const body=await res.json() as {orders?:Row[]};if(!res.ok||!Array.isArray(body.orders))throw new Error();setOrders(body.orders);})
   .catch(()=>{if(!controller.signal.aborted)setFailed(true);});
  return ()=>controller.abort();
 },[patient]);
 const actions=(r:Row)=>{
  const order=String(r.orderId??"");
  if(!UUID_RE.test(order))return <span>—</span>;
  const fix=r.status==="PROCESSED"?"M11-S07":r.status==="VERIFIED"?"M11-S09":null;
  return <span className={styles.moreActions}>
   {r.status==="VERIFIED"?<a className={styles.chipPrimary} href={labPrintPath(order)} target="_blank" rel="noopener">{fr?"Aperçu":"Preview"}</a>
    :<Link className={styles.chipPrimary} href={"/workforce/laboratory/orders/"+order}>{fr?"Aperçu":"Preview"}</Link>}
   {fix&&<RowChip screen={fix} onNavigate={()=>handoffLabTask(fix,{order})} variant="secondary">{fr?"Proposer une correction":"Suggest correction"}</RowChip>}
  </span>;
 };
 return <Panel id="diag-lab-patient" span={12} icon={TestTubes} title={(fr?"Examens de ":"Tests of ")+name}
  action={<button type="button" className={styles.chipAction} onClick={onClose}><X aria-hidden="true"/>{fr?"Fermer":"Close"}</button>}>
  {failed?<StateMessage kind="unavailable" message={fr?"La liste des examens n’a pas pu être lue.":"The patient’s tests could not be read."}/>
  :orders===null?<p role="status">{fr?"Chargement…":"Loading…"}</p>
  :<Rows t={t} lang={lang} screen="M11-S01" phase={orders.length?"ready":"empty"} caption={(fr?"Examens de ":"Tests of ")+name} rows={orders} rowKey={r=>show(r.orderId)} columns={[
    {key:"requested",label:c.raised,render:r=>when(lang,r.requestedAt)},
    {key:"tests",label:l.tests,render:r=><strong>{(Array.isArray(r.testCodes)?r.testCodes:[]).map(x=>plainCode(x,lang)).join(", ")||"—"}</strong>},
    {key:"priority",label:c.priority,render:r=><Priority value={r.priority} t={t}/>},
    {key:"status",label:c.state,render:r=>(l.status as Record<string,string>)[String(r.status)]??plainCode(r.status,lang)},
    {key:"act",label:"Action",render:actions}]}/>}
 </Panel>;
}

function LabPanels({reads,t,lang,now}:{reads:Reads;t:T;lang:Lang;now:number}){
 const fr=lang==="fr";
 const l=t.laboratory,c=l.cols,v=labView(reads,now),g=TARGETS.laboratory;

 const [critSearch,setCritSearch]=useState("");
 const [overdueOnly,setOverdueOnly]=useState(false);
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState<""|"urgent"|"routine"|"verify">("");
 const [opened,setOpened]=useState("");
 const patientName=usePatientNames([...v.toCollect,...v.bench].map(r=>typeof r.patientId==="string"?r.patientId:null));
 const filteredCritical=useMemo(()=>{
  const term=critSearch.trim().toLowerCase();
  return v.critical.filter(r=>{
   if(overdueOnly&&!r.overdue)return false;
   if(!term)return true;
   return [plainCode(r.interpretation,lang),plainCode(r.status,lang),show(r.accessionNo)].join(" ").toLowerCase().includes(term);
  });
 },[v.critical,critSearch,overdueOnly]);
 const verifyPendingCount=useMemo(()=>v.bench.filter(r=>Number(r.enteredResults??0)>0).length,[v.bench]);
 // One sample queue (approved layout): samples to collect and samples on the bench, urgent first, each row with its one next step.
 const collectPhase=combinedPhase(reads,["orders-ACCEPTED","orders-RECOLLECT_REQUIRED"]);
 const queuePhase=combinedPhase(reads,["orders-ACCEPTED","orders-RECOLLECT_REQUIRED","bench"]);
 const queue=useMemo(()=>[...v.toCollect,...v.bench].sort((a,b)=>priorityRank(a.priority)-priorityRank(b.priority)),[v.toCollect,v.bench]);
 const onBench=(r:Row)=>r.specimenId!==undefined&&r.specimenId!==null;
 const toVerify=(r:Row)=>onBench(r)&&Number(r.enteredResults??0)>0;
 const isUrgent=(r:Row)=>priorityRank(r.priority)<=1;
 const tests=(r:Row)=>(Array.isArray(r.testCodes)?r.testCodes:[]).map(x=>plainCode(x,lang)).join(", ")||"—";
 const stageOf=(r:Row)=>toVerify(r)?(fr?"À valider":"Awaiting verification"):onBench(r)?l.bench:(l.status as Record<string,string>)[String(r.status)]??plainCode(r.status,lang);
 const term=search.trim().toLowerCase();
 const shownRows=queue.filter(r=>{
  if(filter==="verify"&&!toVerify(r))return false;
  if((filter==="urgent"||filter==="routine")&&isUrgent(r)!==(filter==="urgent"))return false;
  return !term||[show(r.accessionNo),patientName(r.patientId),show(r.specimenTypeCode),tests(r),show(r.priority)].join(" ").toLowerCase().includes(term);
 });
 const nextStep=(r:Row)=>{
  const order=String(r.orderId??"");
  if(!UUID_RE.test(order))return <span>—</span>;
  const variant=isUrgent(r)?"urgent" as const:"primary" as const;
  if(onBench(r)){
   const screen=toVerify(r)?"M11-S07":"M11-S06",specimen=String(r.specimenId);
   if(!UUID_RE.test(specimen))return <span>—</span>;
   return <RowChip screen={screen} onNavigate={()=>handoffLabTask(screen,{order,specimen})} variant={variant}>{toVerify(r)?(fr?"Valider":"Verify"):(fr?"Saisir":"Enter")}<ArrowRight aria-hidden="true"/></RowChip>;
  }
  const patient=String(r.patientId??"");
  if(!UUID_RE.test(patient))return <span>—</span>;
  // The patient and the order travel in memory only; the collection page opens on this patient, ready to call and collect.
  return <PatientTaskLink screen="M11-S03" patient={patient} order={order} className={isUrgent(r)?styles.chipUrgent:styles.chipPrimary}>{l.collect}<ArrowRight aria-hidden="true"/></PatientTaskLink>;
 };
 const figure=(label:string,ph:string,count:number,screen:string,tone:Tone,capped?:boolean)=>ph==="denied"?null
  :ph==="ready"||ph==="empty"?<StatTile label={label} value={countText(t,count,!!capped)} tone={count?tone:undefined} href={href(screen)} linkLabel={t.open}/>:<StatTile label={label} state={stateFor(ph,t)}/>;

 return <>
  <div data-span={12} data-kpi-row><TileList label={fr?"Chiffres du laboratoire":"Laboratory figures"}>
   {figure(l.toCollect,collectPhase,v.toCollect.length,"M11-S03","info" as Tone)}
   {figure(l.bench,combinedPhase(reads,["bench"]),v.bench.length,g.bench,"info" as Tone,!!(reads.bench as Read)?.capped)}
   {figure(fr?"À valider":"Awaiting verification",combinedPhase(reads,["bench"]),verifyPendingCount,"M11-S07","warning" as Tone,!!(reads.bench as Read)?.capped)}
   {figure(l.critical,combinedPhase(reads,["critical"]),v.critical.length,g.critical,"urgent" as Tone,!!(reads.critical as Read)?.capped)}
  </TileList></div>
   <div className={styles.lab} data-span={12}>
    <Panel id="diag-lab-critical" span={12} icon={AlertTriangle} tone={v.critical.length?"urgent":undefined} title={l.critical} description={l.criticalDesc} action={<Open screen={g.critical} t={t}/>}>
     {v.critical.length>0&&<WorklistToolbar query={critSearch} onQuery={setCritSearch} lang={lang} placeholder={fr?"Rechercher résultat critique ou statut…":"Search critical finding or state…"}>
      <button type="button" className={overdueOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={overdueOnly} onClick={()=>setOverdueOnly(o=>!o)}>
       <Clock aria-hidden="true"/>{fr?`En retard (${v.overdue.length})`:`Overdue (${v.overdue.length})`}
      </button>
     </WorklistToolbar>}
     <Rows t={t} lang={lang} screen={g.critical} phase={combinedPhase(reads,["critical"])} capped={(reads.critical as Read)?.capped} caption={l.critical} rows={filteredCritical}
      filteredEmpty={v.critical.length>0&&filteredCritical.length===0} rowKey={r=>show(r.notificationId)} rowTone={r=>r.overdue?"urgent":undefined} columns={[
      {key:"interpretation",label:c.interpretation,render:r=><strong>{plainCode(r.interpretation,lang)}</strong>},
      {key:"raised",label:c.raised,render:r=>when(lang,r.createdAt)},
      {key:"due",label:c.due,render:r=>{
       const dueMs=parseMs(r.dueAt);
       const diffMins=dueMs===null?null:Math.round((dueMs-now)/60000);
       return <span className={styles.cell}>
        <span>{when(lang,r.dueAt)}</span>
        {r.overdue?<Badge tone="urgent">{diffMins!==null?(fr?`Retard ${formatDuration(diffMins,lang)}`:`Overdue ${formatDuration(diffMins,lang)}`):l.overdue}</Badge>
         :diffMins!==null&&diffMins<=15?<Badge tone="warning">{fr?`Dans ${formatDuration(diffMins,lang)}`:`Due in ${formatDuration(diffMins,lang)}`}</Badge>:null}
       </span>;
      }},
      {key:"state",label:c.state,render:r=>r.escalatedAt?<Badge tone="warning">{l.escalated}</Badge>:plainCode(r.status,lang)},
      {key:"act",label:fr?"Action":"Action",render:r=><RowChip screen={g.critical} onNavigate={()=>handoffCriticalNotification(String(r.notificationId??""))} variant="urgent">{fr?"Acquitter":"Acknowledge"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>
   </div>
   <div className={styles.lab} data-span={8}>
    <Panel id="diag-lab-bench" span={8} icon={Microscope} title={fr?"File des échantillons":"Sample queue"} action={<Open screen={g.bench} t={t}/>}>
     {queue.length>0&&<>
      <FilterChips label={fr?"Filtrer la file":"Filter the queue"} lang={lang} active={filter} onSelect={x=>setFilter(x as typeof filter)} items={[
       {value:"urgent",label:fr?"Urgent":"Urgent",count:queue.filter(isUrgent).length},
       {value:"routine",label:fr?"Normal":"Routine",count:queue.filter(r=>!isUrgent(r)).length},
       {value:"verify",label:fr?"À valider":"Awaiting verification",count:verifyPendingCount}].filter(x=>x.count>0)}/>
      <WorklistToolbar query={search} onQuery={setSearch} lang={lang} placeholder={fr?"Rechercher patient, n° d'échantillon ou examen…":"Search patient, specimen number, or test…"}/>
     </>}
     <Rows t={t} lang={lang} screen={g.bench} phase={queuePhase} capped={(reads.bench as Read)?.capped} caption={fr?"File des échantillons":"Sample queue"} rows={shownRows}
      filteredEmpty={queue.length>0&&shownRows.length===0} rowKey={r=>show(r.specimenId??r.orderId)} rowTone={r=>isUrgent(r)?"urgent":undefined} columns={[
      {key:"priority",label:c.priority,render:r=><Priority value={r.priority} t={t}/>},
      {key:"patient",label:l.patient,render:r=>{const id=String(r.patientId??"");return UUID_RE.test(id)
       ?<button type="button" className={styles.pick} aria-pressed={opened===id} onClick={()=>setOpened(opened===id?"":id)}>{patientName(id)}</button>:<strong>{patientName(r.patientId)}</strong>;}},
      {key:"tests",label:l.tests,render:r=>onBench(r)?<span className={styles.cell}><span className={styles.mono}>{show(r.accessionNo)}</span><span>{show(r.specimenTypeCode)}</span></span>:tests(r)},
      {key:"status",label:c.state,render:stageOf},
      {key:"waiting",label:l.waiting,numeric:true,render:r=>{const mins=elapsedMinutes(onBench(r)?r.receivedAt:r.requestedAt,now);return <span className={styles.waitValue}>{mins===null?"—":formatDuration(mins,lang)}</span>;}},
      {key:"act",label:fr?"Prochaine étape":"Next step",render:nextStep}]}/>
    </Panel>
   </div>
   {opened&&<div className={styles.lab} data-span={12}><PatientTests patient={opened} name={patientName(opened)} t={t} lang={lang} onClose={()=>setOpened("")}/></div>}
   <Panel id="diag-lab-status" span={4} icon={TestTubes} title={l.statusTitle} description={l.statusDesc} action={<Open screen={g.orders} t={t}/>}>
    <StatusRows label={l.statusTitle} t={t} rows={v.statuses.map(x=>({key:x.status,label:(l.status as Record<string,string>)[x.status]??x.status,phase:x.phase,count:x.count,capped:x.capped,
     tone:x.stat?"urgent" as const:x.status==="RECOLLECT_REQUIRED"?"warning" as const:undefined,badge:x.stat?fill(l.statCount,{n:x.stat}):x.status==="RECOLLECT_REQUIRED"?t.check:undefined,
     target:href(x.status==="RECEIVED"||x.status==="PROCESSED"?g.bench:x.status==="ACCEPTED"||x.status==="RECOLLECT_REQUIRED"?"M11-S03":x.status==="COLLECTED"?g.specimen:g.orders)}))}/>
   </Panel>
  {/* No turnaround target or QC schedule is configured in the laboratory service: say so instead of inventing targets or a browser-only QC sign-off. */}
  <LabTatPanel bench={v.bench} critical={v.critical} benchPhase={combinedPhase(reads,["bench"])} criticalPhase={combinedPhase(reads,["critical"])} now={now} lang={lang} title={l.tat} gap={l.tatGap} t={t}/>
  <LabQcPanel lang={lang} title={l.qc} gap={l.qcGap} screen={g.bench} t={t}/>
 </>;
}

/** A source that is not connected: stated in words, never shown as zero or as a made-up value. */
/**
 * Owner's live turnaround tiles (7-8 Dec design): elapsed bench time measured from specimen receipt. Merged with main's safety rule: no
 * turnaround target is configured in the laboratory service, so no tile is coloured against a target and no "over target" count is invented.
 */
function LabTatPanel({bench,critical,benchPhase,criticalPhase,now,lang,title,gap,t}:{bench:Row[];critical:Row[];benchPhase:string;criticalPhase:string;now:number;lang:Lang;title:string;gap:string;t:T}){
 // A read that is still loading, refused or failed is stated, never shown as zero.
 const known=(ph:string)=>ph==="ready"||ph==="empty";
 const tile=(ph:string,label:string,value:string,tone?:Tone)=>known(ph)?<StatTile label={label} value={value} tone={tone}/>:ph==="denied"?null:<StatTile label={label} state={stateFor(ph,t)}/>;
 const elapsedMins=bench.map(r=>elapsedMinutes(r.receivedAt,now)).filter((x):x is number=>x!==null).sort((a,b)=>a-b);
 const median=elapsedMins.length?elapsedMins[Math.floor(elapsedMins.length/2)]:null;
 const oldest=elapsedMins.length?elapsedMins[elapsedMins.length-1]:null;
 const statOnBench=bench.filter(r=>priorityRank(r.priority)<=1).length;
 return <Panel id="diag-lab-tat" span={6} icon={Clock} title={title} description={lang==="fr"?"Délais en cours calculés depuis la réception des échantillons.":"Live elapsed turnaround from specimen receipt."}>
  <TileList label={title}>
   {tile(benchPhase,lang==="fr"?"Temps médian sur paillasse":"Median bench wait",median===null?"—":formatDuration(median,lang))}
   {tile(benchPhase,lang==="fr"?"Échantillon le plus ancien":"Oldest active specimen",oldest===null?"—":formatDuration(oldest,lang))}
   {tile(benchPhase,lang==="fr"?"STAT sur paillasse":"STAT on the bench",String(statOnBench),statOnBench>0?"urgent":undefined)}
   {tile(criticalPhase,lang==="fr"?"Alertes critiques actives":"Active critical alerts",String(critical.length),critical.length>0?"urgent":undefined)}
  </TileList>
  <Gap t={t}>{gap}</Gap>
 </Panel>;
}
/**
 * Owner's daily QC panel (ac03920fc). Merged with main's safety rule: QC is not configured in the laboratory service, so no analyser list is
 * invented and no browser-only sign-off is offered (it would look like a QC record without being one). The panel says so and opens the bench.
 */
function LabQcPanel({lang,title,gap,screen,t}:{lang:Lang;title:string;gap:string;screen:string;t:T}){
 return <Panel id="diag-lab-qc" span={6} icon={FlaskConical} title={title} description={lang==="fr"?"Contrôle qualité quotidien des analyseurs.":"Daily bench analyser quality control."} action={<Open screen={screen} t={t}/>}>
  <Gap t={t}>{gap}</Gap>
 </Panel>;
}
function Gap({children,t}:{children:ReactNode;t:T}){
 return <div className={styles.gap} data-gap><p><Badge tone="info">{t.notConnected}</Badge> {children}</p></div>;
}

// ---------------- imaging ----------------
function ImagingPanels({reads,t,lang}:{reads:Reads;t:T;lang:Lang}){
 const fr=lang==="fr";
 const m=t.imaging,c=m.cols,v=imagingView(reads),g=TARGETS.imaging;
 const rPhase=combinedPhase(reads,["requests"]),vPhase=combinedPhase(reads,["verification"]);
 const state=(s:unknown)=>(m.state as Record<string,string>)[String(s)]??show(s);

 const [imgSearch,setImgSearch]=useState("");
 const [modalityFilter,setModalityFilter]=useState("");
 const [priorityFilter,setPriorityFilter]=useState("");

 const filteredOpen=useMemo(()=>{
  const term=imgSearch.trim().toLowerCase();
  return v.open.filter(r=>{
   if(modalityFilter&&String(r.modalityCode??"—")!==modalityFilter)return false;
   if(priorityFilter&&String(r.priority??"—")!==priorityFilter)return false;
   if(!term)return true;
   return [show(r.accessionNumber),show(r.procedureDisplay),show(r.modalityCode),state(r.lifecycleState)].join(" ").toLowerCase().includes(term);
  });
 },[v.open,modalityFilter,priorityFilter,imgSearch]);

 const imagingRowAction=(r:Row)=>{
  const params={request:r.requestId?String(r.requestId):undefined,accession:r.accessionNumber?String(r.accessionNumber):undefined};
  const ls=String(r.lifecycleState??"").toUpperCase();
  const urgent=priorityRank(r.priority)<=1;
  if(ls==="ACQUIRED"){
   return <div className={styles.rowActions}>
    <RowChip screen={g.report} params={params} variant={urgent?"urgent":"primary"}>{fr?"Rédiger CR":"Write report"}<ArrowRight aria-hidden="true"/></RowChip>
    <RowChip screen={g.study} params={params}>{fr?"Étude":"Study"}</RowChip>
   </div>;
  }
  if(ls==="REPORTED"){
   return <RowChip screen={g.verify} params={params} variant="primary">{fr?"Valider CR":"Verify"}<ArrowRight aria-hidden="true"/></RowChip>;
  }
  if(ls==="SCHEDULED"){
   return <RowChip screen={g.acquisition} params={params} variant={urgent?"urgent":"primary"}>{fr?"Réaliser":"Acquire"}<ArrowRight aria-hidden="true"/></RowChip>;
  }
  return <RowChip screen={g.screening} params={params} variant={urgent?"urgent":"primary"}>{fr?"Dépister & planifier":"Screen & schedule"}<ArrowRight aria-hidden="true"/></RowChip>;
 };

 const requestCols:Column<Row>[]=[
  {key:"priority",label:c.priority,render:r=><Priority value={r.priority} t={t}/>},
  {key:"accession",label:c.accession,render:r=><span className={styles.mono}>{show(r.accessionNumber)}</span>},
  {key:"procedure",label:c.procedure,render:r=><strong>{show(r.procedureDisplay)}</strong>},
  {key:"modality",label:c.modality,render:r=>show(r.modalityCode)},
  {key:"state",label:c.state,render:r=>state(r.lifecycleState)},
  {key:"requested",label:c.requested,render:r=>when(lang,r.createdAt)},
  {key:"act",label:fr?"Action":"Workflow",render:imagingRowAction}];
 const reportCols:Column<Row>[]=[
  {key:"accession",label:c.accession,render:r=><span className={styles.mono}>{show(r.accessionNumber)}</span>},
  {key:"version",label:c.version,render:r=>show(r.versionNo)+" · "+(r.kind==="AMENDMENT"?m.amendment:m.original)},
  {key:"submitted",label:c.submitted,render:r=>when(lang,r.submittedAt)},
  {key:"critical",label:c.critical,render:r=>r.criticalFinding?<Badge tone="urgent">{m.yes}</Badge>:"—"},
  {key:"act",label:fr?"Validation":"Action",render:r=><RowChip screen={g.verify} params={{version:r.versionId?String(r.versionId):undefined,accession:r.accessionNumber?String(r.accessionNumber):undefined}} variant={r.criticalFinding?"urgent":"primary"}>{fr?"Valider & signer":"Verify & sign"}<ArrowRight aria-hidden="true"/></RowChip>}];
 const urgentRow=(r:Row)=>priorityRank(r.priority)<=1?"urgent" as const:undefined;

 return <>
  <Board t={t} tabs={[
   {id:"worklist",label:m.worklist,phase:rPhase,count:v.open.length,capped:v.requestsCapped,node:
    <Panel id="diag-img-worklist" span={8} icon={ScanLine} title={m.worklist} description={fill(m.worklistDesc,{n:200})} action={<Open screen={g.requests} t={t}/>}>
     {rPhase==="ready"&&v.open.length>0&&<>
      <div className={styles.countRow}>
       <FilterChips label={m.byModality} items={v.byModality} active={modalityFilter} onSelect={setModalityFilter} lang={lang}/>
       <FilterChips label={m.byPriority} items={v.byPriority.map(x=>({...x,label:(t.priority as Record<string,string>)[x.value]??x.value}))} active={priorityFilter} onSelect={setPriorityFilter} lang={lang}/>
      </div>
      <WorklistToolbar query={imgSearch} onQuery={setImgSearch} lang={lang} placeholder={fr?"Rechercher examen, modalité ou n° d'accès…":"Search procedure, modality, or accession #…"}/>
     </>}
     <Rows t={t} lang={lang} screen={g.requests} phase={rPhase} capped={v.requestsCapped} caption={m.worklist} rows={filteredOpen}
      filteredEmpty={v.open.length>0&&filteredOpen.length===0} rowKey={r=>show(r.requestId)} rowTone={urgentRow} columns={requestCols}/>
    </Panel>},
   {id:"report",label:m.toReport,phase:rPhase,count:v.toReport.length,capped:v.requestsCapped,node:
    <Panel id="diag-img-report" span={6} icon={ClipboardCheck} title={m.toReport} description={m.toReportDesc} action={<Open screen={g.report} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.report} phase={rPhase} capped={v.requestsCapped} caption={m.toReport} rows={v.toReport} rowKey={r=>show(r.requestId)} rowTone={urgentRow}
      columns={requestCols.filter(x=>x.key!=="state")}/>
    </Panel>},
   {id:"verify",label:m.toVerify,phase:vPhase,count:v.verification.length,capped:!!(reads.verification as Read)?.capped,node:
    <Panel id="diag-img-verify" span={6} icon={ShieldAlert} title={m.toVerify} description={m.toVerifyDesc} action={<Open screen={g.verify} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.verify} phase={vPhase} capped={(reads.verification as Read)?.capped} caption={m.toVerify} rows={v.verification} rowKey={r=>show(r.versionId)}
      rowTone={r=>r.criticalFinding?"urgent":undefined} columns={reportCols}/>
    </Panel>},
   {id:"acquisition",label:m.acquisition,phase:combinedPhase(reads,["acquisition"]),count:v.acquisition.length,capped:!!(reads.acquisition as Read)?.capped,node:
    <Panel id="diag-img-acquisition" icon={Clock} title={m.acquisition} description={m.acquisitionDesc} action={<Open screen={g.acquisition} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.acquisition} phase={combinedPhase(reads,["acquisition"])} capped={(reads.acquisition as Read)?.capped} caption={m.acquisition} rows={v.acquisition}
      rowKey={r=>show(r.requestId)} rowTone={urgentRow} columns={requestCols.filter(x=>x.key!=="state")}/>
    </Panel>},
  ]} side={
   <Panel id="diag-img-critical" span={4} icon={AlertTriangle} tone={v.critical.length?"urgent":undefined} title={m.critical} description={m.criticalDesc} action={<Open screen={g.verify} t={t}/>}>
    <Rows t={t} lang={lang} screen={g.verify} phase={vPhase} caption={m.critical} rows={v.critical} rowKey={r=>show(r.versionId)} rowTone={()=>"urgent"} columns={[
     reportCols[0]!,reportCols[1]!,reportCols[4]!,
    ]}/>
   </Panel>}/>
 </>;
}

// ---------------- blood bank ----------------
function BloodPanels({reads,t,lang,now}:{reads:Reads;t:T;lang:Lang;now:number}){
 const fr=lang==="fr";
 const b=t.bloodbank,c=b.cols,v=bloodView(reads),g=TARGETS.bloodbank;
 const state=(s:unknown)=>(b.state as Record<string,string>)[String(s)]??show(s);

 const [groupFilter,setGroupFilter]=useState("");
 const [expiringSoonOnly,setExpiringSoonOnly]=useState(false);
 const [bloodSearch,setBloodSearch]=useState("");

 const filteredAvailable=useMemo(()=>{
  const term=bloodSearch.trim().toLowerCase();
  return v.available.filter(r=>{
   if(groupFilter&&String(r.groupCode??"—")!==groupFilter)return false;
   if(expiringSoonOnly){
    const d=daysUntil(r.expiresAt,now);
    if(r.expired!==true&&(d===null||d>7))return false;
   }
   if(!term)return true;
   return [show(r.unitRef),show(r.productCode),show(r.groupCode),show(r.storageCode)].join(" ").toLowerCase().includes(term);
  });
 },[v.available,groupFilter,expiringSoonOnly,bloodSearch,now]);

 const expiringCount=useMemo(()=>v.available.filter(r=>{
  if(r.expired===true)return true;
  const d=daysUntil(r.expiresAt,now);
  return d!==null&&d<=7;
 }).length,[v.available,now]);

 const expires=(r:Row)=>{
  const d=daysUntil(r.expiresAt,now);
  return <span className={styles.cell}>
   <span>{when(lang,r.expiresAt)}</span>
   {r.expired===true?<Badge tone="urgent">{b.expired}</Badge>
    :d!==null&&d<=7?<Badge tone="warning">{fr?`J-${Math.max(0,d)}`:`${Math.max(0,d)}d left`}</Badge>:null}
  </span>;
 };

 return <>
  <Board t={t} tabs={[
   {id:"expiry",label:b.expiry,phase:combinedPhase(reads,["units-AVAILABLE"]),count:v.available.length,capped:!!(reads["units-AVAILABLE"] as Read)?.capped,node:
    <Panel id="diag-blood-expiry" icon={Clock} title={b.expiry} description={b.expiryDesc} action={<Open screen={g.inventory} t={t}/>}>
     {combinedPhase(reads,["units-AVAILABLE"])==="ready"&&v.available.length>0&&<>
      <FilterChips label={b.byGroup} items={v.byGroup} active={groupFilter} onSelect={setGroupFilter} lang={lang} lowThreshold={2}/>
      <WorklistToolbar query={bloodSearch} onQuery={setBloodSearch} lang={lang} placeholder={fr?"Rechercher n° d'unité, produit, groupe ou stockage…":"Search unit ref, product, blood group, or storage…"}>
       <button type="button" className={expiringSoonOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={expiringSoonOnly} onClick={()=>setExpiringSoonOnly(e=>!e)}>
        <Clock aria-hidden="true"/>{fr?`Péremption ≤ 7 j (${expiringCount})`:`Expiring ≤ 7d (${expiringCount})`}
       </button>
      </WorklistToolbar>
     </>}
     <Rows t={t} lang={lang} screen={g.inventory} phase={combinedPhase(reads,["units-AVAILABLE"])} capped={(reads["units-AVAILABLE"] as Read)?.capped} caption={b.expiry} rows={filteredAvailable}
      filteredEmpty={v.available.length>0&&filteredAvailable.length===0} rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"product",label:c.product,render:r=>show(r.productCode)},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"storage",label:c.storage,render:r=>show(r.storageCode)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Action":"Action",render:r=>r.expired===true
       ?<RowChip screen={g.inventory} params={{unit:r.unitId?String(r.unitId):undefined}} variant="urgent">{fr?"Retirer":"Quarantine"}<ArrowRight aria-hidden="true"/></RowChip>
       :<RowChip screen={g.reservation} params={{unit:r.unitId?String(r.unitId):undefined}} variant="primary">{fr?"Réserver / Épreuve de compatibilité":"Reserve / Crossmatch"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>},
   {id:"reserved",label:b.reserved,phase:combinedPhase(reads,["units-RESERVED"]),count:v.reserved.length,capped:!!(reads["units-RESERVED"] as Read)?.capped,node:
    <Panel id="diag-blood-reserved" span={6} icon={ClipboardCheck} title={b.reserved} description={b.reservedDesc} action={<Open screen={g.reservation} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.reservation} phase={combinedPhase(reads,["units-RESERVED"])} capped={(reads["units-RESERVED"] as Read)?.capped} caption={b.reserved} rows={v.reserved}
      rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"request",label:c.request,render:r=>show(r.reservation?.requestRef)},
      {key:"reservation",label:c.reservation,render:r=>show(r.reservation?.status)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Délivrance":"Issue / Match",render:r=><div className={styles.rowActions}>
       <RowChip screen={g.issue} params={{unit:r.unitId?String(r.unitId):undefined}} variant="primary">{fr?"Délivrer":"Issue unit"}<ArrowRight aria-hidden="true"/></RowChip>
       <RowChip screen={g.reservation} params={{unit:r.unitId?String(r.unitId):undefined}}>{fr?"Épreuve de compatibilité":"Crossmatch"}</RowChip>
      </div>}]}/>
     {/* A reservation is not a crossmatch: verified results live on the reservation screen, so this home says it does not list them. */}
     <Gap t={t}>{b.crossmatchGap}</Gap>
    </Panel>},
   {id:"quarantine",label:b.quarantine,phase:combinedPhase(reads,["units-QUARANTINED","units-RECEIVED"]),count:v.quarantine.length,node:
    <Panel id="diag-blood-quarantine" span={6} icon={Warehouse} title={b.quarantine} description={b.quarantineDesc} action={<Open screen={g.intake} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.intake} phase={combinedPhase(reads,["units-QUARANTINED","units-RECEIVED"])} caption={b.quarantine} rows={v.quarantine}
      rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"state",label:c.state,render:r=>state(r.state)},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"received",label:c.received,render:r=>when(lang,r.receivedAt)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Dépistage":"Screening",render:r=><RowChip screen={g.intake} params={{unit:r.unitId?String(r.unitId):undefined}} variant="primary">{fr?"Contrôler":"Screen"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>},
  ]} side={
   <Panel id="diag-blood-states" icon={Droplet} title={b.states} description={fill(b.statesDesc,{n:200})} action={<Open screen={g.inventory} t={t}/>}>
    <StatusRows label={b.states} t={t} rows={v.counts.map(x=>({key:x.state,label:state(x.state),phase:x.phase,count:x.count,capped:x.capped,
     tone:x.state==="QUARANTINED"?"warning" as const:undefined,badge:x.state==="QUARANTINED"?t.check:undefined,
     target:href(x.state==="RESERVED"?g.reservation:x.state==="ISSUED"?g.issue:x.state==="AVAILABLE"?g.inventory:g.intake)}))}/>
   </Panel>}/>
  <div data-span={12} data-kpi-row>
   <TileList label={fr?"Sécurité transfusionnelle et hémovigilance":"Transfusion safety and haemovigilance"}>
    <StatTile label={fr?"Unités délivrées (en cours)":"Issued / active transfusions"} icon={Droplet} value={String(v.issued.length)} href={href(g.issue)} linkLabel={t.open}/>
    <StatTile label={fr?"Réactions transfusionnelles ouvertes":"Open transfusion reactions"} icon={AlertTriangle} value={String(v.reactions.length)} tone={v.reactions.length>0?"urgent":"good"} badge={v.reactions.length>0?t.attention:(fr?"Aucune":"Clear")} href={href(g.monitoring)} linkLabel={t.open}/>
    <StatTile label={fr?"Réservations crossmatch actives":"Active crossmatch reservations"} icon={CheckCircle2} value={String(v.reserved.length)} href={href(g.reservation)} linkLabel={t.open}/>
    <StatTile label={fr?"Unités périmées détenues":"Expired units still held"} icon={Clock} value={String(v.expiredHeld.length)} tone={v.expiredHeld.length>0?"urgent":"good"} badge={v.expiredHeld.length>0?t.attention:undefined} href={href(g.inventory)} linkLabel={t.open}/>
   </TileList>
  </div>
 </>;
}

/** Presentational home for one diagnostics role: title, urgent banner, quick actions, one tabbed card of work lists with a second panel beside it; reads are passed in so the page and tests share one renderer. */
const ROLE_ICON:Record<DiagnosticsRole,typeof Pill>={pharmacy:Pill,laboratory:FlaskConical,imaging:ScanLine,bloodbank:Droplet};
export function DiagnosticsView({role,lang,reads,readAt,refresh,now=Date.now()}:{role:DiagnosticsRole;lang:Lang;reads:Reads;readAt:number|null;refresh:()=>void;now?:number}){
 useFacilityProfile();
 const t=DIAGNOSTICS_TEXT[lang] as T,head=t[role];
 // Page actions: RoleHome leaves out what the role menu already offers and keeps at most three.
 const actions:HomeAction[]=Object.entries((head.actions??{}) as Record<string,string>).flatMap(([key,label])=>{const target=href(TARGETS[role][key]);return target?[{key,label,href:target,icon:ROLE_ICON[role]}]:[];});
 return <RoleHome lang={lang} now={new Date(now)} role={`${head.title} · ${head.subtitle}`} note={readAt!==null?fill(t.updated,{t:when(lang,readAt)}):undefined} actions={actions} onRefresh={refresh}
  attributes={{"data-diagnostics-home":role}}>
  <Retry.Provider value={{refresh,lang}}><DashboardGrid>
   <UrgentStrip role={role} reads={reads} t={t} now={now}/>
   {role==="pharmacy"?<PharmacyPanels reads={reads} t={t} lang={lang} now={now}/>
    :role==="laboratory"?<LabPanels reads={reads} t={t} lang={lang} now={now}/>
    :role==="imaging"?<ImagingPanels reads={reads} t={t} lang={lang}/>
    :<BloodPanels reads={reads} t={t} lang={lang} now={now}/>}
  </DashboardGrid></Retry.Provider>
 </RoleHome>;
}

export function DiagnosticsDashboard({role,lang,sessionKey,closed}:{role:DiagnosticsRole;lang:Lang;sessionKey:string;closed?:readonly string[]}){
 const {reads,readAt,refresh}=useDiagnosticsReads(role,sessionKey,closed);
 return <DiagnosticsView role={role} lang={lang} reads={reads} readAt={readAt} refresh={refresh}/>;
}
