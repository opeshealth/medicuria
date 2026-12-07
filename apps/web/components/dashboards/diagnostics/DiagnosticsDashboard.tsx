"use client";
import {useEffect,useMemo,useRef,useState,type MouseEvent,type ReactNode} from "react";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {AlertTriangle,ArrowRight,CalendarDays,CheckCircle2,ClipboardCheck,Clock,Droplet,FileCheck2,FlaskConical,Microscope,PackageX,Pill,RefreshCw,ScanLine,Search,ShieldAlert,Siren,TestTubes,Warehouse,X} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {setPatientHandoff} from "../../encounters/patient-handoff";
import {isEncounterNavigation} from "../../encounters/encounter-context";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {ACTION_LIMIT,DIAGNOSTICS_TEXT,ROW_LIMIT,SOURCES,TARGETS,bloodView,combinedPhase,failedReads,imagingView,labView,pharmacyView,priorityRank,readPhase,urgentItems,
 type DiagnosticsRole,type Read,type Reads,type Row,type Source} from "../../../lib/dashboards/diagnostics.mjs";
import {Badge,DashboardGrid,Panel,PanelAction,StatTile,StateMessage,TileList,WorklistTable,type Column,type StateProps,type Tone} from "../kit/Kit";
import styles from "./diagnostics.module.css";
import {useSidebarRoutes} from "../../app-shell/ShellControls";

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
function stateFor(phase:string|undefined,t:T):StateProps|undefined{
 switch(phase??"loading"){
  case "loading":return {kind:"loading",message:t.loading};
  case "empty":return {kind:"empty",message:t.empty};
  case "denied":return {kind:"denied",message:t.denied};
  case "login":return {kind:"login",message:t.login};
  case "off":return {kind:"unavailable",message:t.off};
  case "unavailable":return {kind:"unavailable",message:t.unavailable};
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
 return <Link className={styles.open} href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,target)}>{label??t.open}<ArrowRight aria-hidden="true"/></Link>;
}
function RowChip({screen,params,patientId,variant="secondary",children}:{
 screen:string;params?:Record<string,string|null|undefined>;patientId?:unknown;variant?:"primary"|"urgent"|"secondary";children:ReactNode;
}){
 const target=screenWithQuery(screen,params);
 if(!target)return null;
 const cls=variant==="urgent"?styles.chipUrgent:variant==="primary"?styles.chipPrimary:styles.chipAction;
 const pid=typeof patientId==="string"&&UUID_RE.test(patientId)?patientId:null;
 return <Link className={cls} href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>{
  if(pid&&isEncounterNavigation(e))setPatientHandoff(pid);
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
 if(phase!=="ready"&&phase!=="empty")return <StateMessage {...stateFor(phase,t)!}/>;
 if(!rows.length)return <StateMessage kind="empty" message={filteredEmpty?(fr?"Aucun élément ne correspond au filtre actif.":"No records match the active filter."):t.empty}/>;
 const shown=expanded?rows:rows.slice(0,ROW_LIMIT);
 const total=capped?fill(t.atLeast,{n:rows.length}):String(rows.length);
 return <>
  <WorklistTable clinical caption={caption} columns={columns} rows={shown} rowKey={rowKey} rowTone={rowTone}/>
  <div className={styles.more}>
   <span>{fill(t.showing,{n:shown.length,m:total})}</span>
   <div className={styles.moreActions}>
    {rows.length>ROW_LIMIT&&(
     <button type="button" className={styles.expandBtn} onClick={()=>setExpanded(v=>!v)}>
      {expanded?(fr?`Réduire (${ROW_LIMIT})`:`Show top ${ROW_LIMIT}`):(fr?`Afficher tout (${rows.length})`:`Show all (${rows.length})`)}
     </button>
    )}
    <Open screen={screen} t={t}/>
   </div>
  </div>
 </>;
}

const countText=(t:T,count:number|null,capped:boolean)=>count===null?"—":capped?fill(t.atLeast,{n:count}):String(count);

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
 const items=urgentItems(role,reads,now),down=failedReads(role,reads);
 const loading=SOURCES[role].some(s=>!reads[s.id]);
 // Nothing urgent is one quiet line above the worklist, not a card.
 if(!items.length&&!down)return <div data-span={12} data-calm className={styles.calm}><StateMessage kind={loading?"loading":"empty"} message={loading?t.loading:t.noUrgent}/></div>;
 return <div className={styles.banner} data-span={12} data-alert={items.length>0||undefined}><Panel id="diag-urgent" headingLevel={3} title={t.urgentTitle} icon={Siren} tone={items.length?"urgent":undefined}>
  {down>0&&<StateMessage kind="unavailable" message={fill(t.service,{n:down})}/>}
  {items.length>0?<ul className={styles.urgent} data-urgent-strip>{items.map(item=>{const target=href(item.target);
   return <li key={item.id} data-tone={item.tone} data-urgent={item.id}>
    {target?<Link href={target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,target)}>
     <AlertTriangle aria-hidden="true"/><strong>{item.capped?fill(t.atLeast,{n:item.count}):item.count}</strong><span>{(t.urgent as Record<string,string>)[item.id]}</span><ArrowRight aria-hidden="true"/>
    </Link>:<span>{item.count} {(t.urgent as Record<string,string>)[item.id]}</span>}
   </li>;})}</ul>
   :loading?<StateMessage kind="loading" message={t.loading}/>:down===0?<StateMessage kind="empty" message={t.noUrgent}/>:null}
 </Panel></div>;
}

// ---------------- pharmacist ----------------
function PharmacyPanels({reads,t,lang,now}:{reads:Reads;t:T;lang:Lang;now:number}){
 const fr=lang==="fr";
 const p=t.pharmacy,c=p.cols,v=pharmacyView(reads,now),g=TARGETS.pharmacy,medicine=useMedicineNames(lang);
 const qPhase=combinedPhase(reads,["queue"]);
 const stage=(s:string)=>(p.stage as Record<string,string>)[s]??s;

 const [qSearch,setQSearch]=useState("");
 const [stageFilter,setStageFilter]=useState("");
 const [statOnly,setStatOnly]=useState(false);
 const [regSearch,setRegSearch]=useState("");

 const stageItems=(["verify","release","handover","denied"] as const)
  .map(s=>({value:s,label:stage(s),count:v.queue.filter(r=>r.stage===s).length}))
  .filter(x=>x.count>0);

 const filteredQueue=useMemo(()=>{
  const term=qSearch.trim().toLowerCase();
  return v.queue.filter(r=>{
   if(stageFilter&&r.stage!==stageFilter)return false;
   if(statOnly&&priorityRank(r.priority)>1)return false;
   if(!term)return true;
   const hay=[show(r.patientLabel),medicine(r.productCode),show(r.orderRef),stage(r.stage),show(r.priority)].join(" ").toLowerCase();
   return hay.includes(term);
  });
 },[v.queue,stageFilter,statOnly,qSearch,medicine]);

 const filteredRegister=useMemo(()=>{
  const term=regSearch.trim().toLowerCase();
  if(!term)return v.registerChecks;
  return v.registerChecks.filter(r=>[show(r.movementType),show(r.locationCode),show(r.reasonCode)].join(" ").toLowerCase().includes(term));
 },[v.registerChecks,regSearch]);

 const stockTile=(label:string,list:Row[],src:string,screen:string,tone:Tone)=>{const ph=combinedPhase(reads,[src]);
  return ph==="ready"||ph==="empty"?<StatTile label={label} value={countText(t,list.length,!!(reads[src] as Read)?.capped)} tone={list.length?tone:undefined}
   badge={list.length?(tone==="urgent"?t.attention:t.check):undefined} href={href(screen)} linkLabel={t.open}/>:ph==="denied"?null:<StatTile label={label} state={stateFor(ph,t)}/>;};
 const kpi=(label:string,n:number,screen:string,tone?:Tone)=>qPhase==="ready"||qPhase==="empty"
  ?<StatTile label={label} value={countText(t,n,!!(reads.queue as Read)?.capped)} tone={n&&tone?tone:undefined} href={href(screen)} linkLabel={t.open}/>
  :<StatTile label={label} state={stateFor(qPhase,t)}/>;
 const exPhase=combinedPhase(reads,["exceptions"]);

 const pharmacyAction=(r:Row)=>{
  const ref=r.orderRef?String(r.orderRef):undefined;
  const pid=r.patientId??r.patientRef;
  if(r.stage==="denied"){
   return <div className={styles.rowActions}>
    <RowChip screen={g.release} params={{order:ref}} patientId={pid} variant="urgent">{fr?"Revoir refus":"Review denial"}<ArrowRight aria-hidden="true"/></RowChip>
   </div>;
  }
  if(r.stage==="handover"){
   return <div className={styles.rowActions}>
    <RowChip screen={g.handover} params={{order:ref}} patientId={pid} variant="primary">{fr?"Remettre":"Hand over"}<ArrowRight aria-hidden="true"/></RowChip>
    <RowChip screen={g.exceptions} params={{order:ref}} patientId={pid}>{fr?"Exception":"Exception"}</RowChip>
   </div>;
  }
  if(r.stage==="release"){
   return <div className={styles.rowActions}>
    <RowChip screen={g.release} params={{order:ref}} patientId={pid} variant="primary">{fr?"Libérer":"Release"}<ArrowRight aria-hidden="true"/></RowChip>
    <RowChip screen={g.exceptions} params={{order:ref}} patientId={pid}>{fr?"Exception":"Exception"}</RowChip>
   </div>;
  }
  return <div className={styles.rowActions}>
   <RowChip screen={g.workbench} params={{order:ref}} patientId={pid} variant={priorityRank(r.priority)<=1?"urgent":"primary"}>{fr?"Valider & préparer":"Verify & dispense"}<ArrowRight aria-hidden="true"/></RowChip>
   <RowChip screen={g.exceptions} params={{order:ref}} patientId={pid}>{fr?"Exception":"Exception"}</RowChip>
  </div>;
 };

 return <>
  <Board t={t} tabs={[
   {id:"queue",label:p.queue,phase:qPhase,count:v.queue.length,capped:!!(reads.queue as Read)?.capped,node:
    <Panel id="diag-queue" span={8} headingLevel={3} icon={Pill} title={p.queue} description={p.queueDesc} action={<Open screen={g.queue} t={t}/>}>
     {qPhase==="ready"&&v.queue.length>0&&<>
      <FilterChips label={p.stageCounts} items={stageItems} active={stageFilter} onSelect={setStageFilter} lang={lang}/>
      <WorklistToolbar query={qSearch} onQuery={setQSearch} lang={lang} placeholder={fr?"Rechercher patient, médicament ou étape…":"Search patient, medicine, or stage…"}>
       <button type="button" className={statOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={statOnly} onClick={()=>setStatOnly(s=>!s)}>
        <Siren aria-hidden="true"/>{fr?`STAT / Urgent (${v.stat.length})`:`STAT / ASAP (${v.stat.length})`}
       </button>
      </WorklistToolbar>
     </>}
     <Rows t={t} lang={lang} screen={g.queue} phase={qPhase} capped={(reads.queue as Read)?.capped} caption={p.queue} rows={filteredQueue}
      filteredEmpty={v.queue.length>0&&filteredQueue.length===0} rowKey={r=>show(r.orderRef)}
      rowTone={r=>priorityRank(r.priority)<=1?"urgent":undefined} columns={[
      {key:"priority",label:c.priority,render:r=><Priority value={r.priority} t={t}/>},
      {key:"patient",label:c.patient,render:r=><strong>{show(r.patientLabel)}</strong>},
      {key:"product",label:c.product,render:r=>medicine(r.productCode)},
      {key:"qty",label:c.qty,numeric:true,render:r=>show(r.quantity)+(r.unit?" "+r.unit:"")},
      {key:"stage",label:c.stage,render:r=><Badge tone={r.stage==="denied"?"urgent":r.stage==="handover"?"good":r.stage==="release"?"warning":"info"}>{stage(r.stage)}</Badge>},
      {key:"act",label:fr?"Action":"Action",render:pharmacyAction}]}/>
    </Panel>},
   {id:"register",label:p.register,phase:combinedPhase(reads,["movements"]),count:v.registerChecks.length,capped:!!(reads.movements as Read)?.capped,node:
    <Panel id="diag-register" span={6} headingLevel={3} icon={ClipboardCheck} title={p.register} description={p.registerDesc} action={<Open screen={g.register} t={t}/>}>
     {v.registerChecks.length>0&&<WorklistToolbar query={regSearch} onQuery={setRegSearch} lang={lang} placeholder={fr?"Rechercher mouvement, emplacement ou motif…":"Search movement, location, or reason…"}/>}
     <Rows t={t} lang={lang} screen={g.register} phase={combinedPhase(reads,["movements"])} capped={(reads.movements as Read)?.capped} caption={p.register} rows={filteredRegister}
      filteredEmpty={v.registerChecks.length>0&&filteredRegister.length===0} rowKey={r=>show(r.movementId)} columns={[
      {key:"type",label:c.type,render:r=>show(r.movementType)},
      {key:"location",label:c.location,render:r=>show(r.locationCode)},
      {key:"qty",label:c.qty,numeric:true,render:r=>show(r.quantity)},
      {key:"reason",label:c.reason,render:r=>show(r.reasonCode)},
      {key:"proposed",label:c.proposed,render:r=>when(lang,r.proposedAt)},
      {key:"act",label:fr?"Contrôle":"Sign-off",render:r=><RowChip screen={g.register} params={{movement:r.movementId?String(r.movementId):undefined}} variant="primary">{fr?"Contre-signer":"Witness"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
     <div className={styles.calloutBox}>
      <div>
       <strong>{fr?"Vérification du registre des stupéfiants (double contrôle)":"Controlled-Drug Dual-Witness Register"}</strong>
       <div className={styles.calloutSub}>
        {fr?`${v.registerChecks.length} mouvement(s) en attente de contre-signature de stock.`
         :`${v.registerChecks.length} movement(s) awaiting dual-witness stock verification.`}
       </div>
      </div>
      <Open screen={g.register} t={t} label={fr?"Ouvrir le registre complet":"Open full register"}/>
     </div>
    </Panel>},
   {id:"stock",label:p.stockAlerts,phase:"ready",node:
    <Panel id="diag-stock" span={6} headingLevel={3} icon={PackageX} title={p.stockAlerts} description={p.stockDesc} action={<Open screen={g.stock} t={t}/>}>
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
    </Panel>},
  ]} side={
   <Panel id="diag-interventions" span={4} headingLevel={3} icon={ShieldAlert} title={p.interventions} description={p.interventionsDesc} action={<Open screen={g.exceptions} t={t}/>}>
    <Rows t={t} lang={lang} screen={g.exceptions} phase={combinedPhase(reads,["exceptions"])} capped={(reads.exceptions as Read)?.capped} caption={p.interventions} rows={v.exceptions}
     rowKey={r=>show(r.exceptionId)} rowTone={r=>r.kind==="STOP_REQUESTED"?"urgent":undefined} columns={[
     {key:"kind",label:c.kind,render:r=><Badge tone={r.kind==="STOP_REQUESTED"?"urgent":"warning"}>{(p.kind as Record<string,string>)[r.kind]??show(r.kind)}</Badge>},
     {key:"opened",label:c.opened,render:r=>when(lang,r.openedAt)},
     {key:"act",label:fr?"Action":"Action",render:r=><RowChip screen={g.exceptions} params={{exception:r.exceptionId?String(r.exceptionId):undefined}} variant={r.kind==="STOP_REQUESTED"?"urgent":"primary"}>{r.kind==="STOP_REQUESTED"?(fr?"Confirmer arrêt":"Confirm stop"):(fr?"Traiter":"Resolve")}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
   </Panel>}/>
  <div data-span={12} data-kpi-row><TileList label={p.kpis}>
   {kpi(p.inQueue,v.queue.length,g.queue)}
   {kpi(stage("verify"),v.toVerify.length,g.queue)}
   {kpi(stage("release"),v.inRelease.length,g.queue)}
   {kpi(stage("handover"),v.toHandOver.length,g.queue)}
   {exPhase==="ready"||exPhase==="empty"?<StatTile label={p.interventions} value={countText(t,v.exceptions.length,!!(reads.exceptions as Read)?.capped)} tone={v.exceptions.length?"warning":undefined} href={href(g.exceptions)} linkLabel={t.open}/>:<StatTile label={p.interventions} state={stateFor(exPhase,t)}/>}
  </TileList></div>
 </>;
}

// ---------------- laboratory ----------------
function LabPanels({reads,t,lang,now}:{reads:Reads;t:T;lang:Lang;now:number}){
 const fr=lang==="fr";
 const l=t.laboratory,c=l.cols,v=labView(reads,now),g=TARGETS.laboratory;

 const [critSearch,setCritSearch]=useState("");
 const [overdueOnly,setOverdueOnly]=useState(false);
 const [benchSearch,setBenchSearch]=useState("");
 const [statOnly,setStatOnly]=useState(false);
 const [needsVerifyOnly,setNeedsVerifyOnly]=useState(false);

 const filteredCritical=useMemo(()=>{
  const term=critSearch.trim().toLowerCase();
  return v.critical.filter(r=>{
   if(overdueOnly&&!r.overdue)return false;
   if(!term)return true;
   return [show(r.interpretation),show(r.status),show(r.accessionNo)].join(" ").toLowerCase().includes(term);
  });
 },[v.critical,critSearch,overdueOnly]);

 const filteredBench=useMemo(()=>{
  const term=benchSearch.trim().toLowerCase();
  return v.bench.filter(r=>{
   if(statOnly&&priorityRank(r.priority)>1)return false;
   if(needsVerifyOnly&&!(Number(r.enteredResults??0)>Number(r.verifiedResults??0)))return false;
   if(!term)return true;
   return [show(r.accessionNo),show(r.specimenTypeCode),show(r.priority)].join(" ").toLowerCase().includes(term);
  });
 },[v.bench,benchSearch,statOnly,needsVerifyOnly]);

 const verifyPendingCount=useMemo(()=>v.bench.filter(r=>Number(r.enteredResults??0)>Number(r.verifiedResults??0)).length,[v.bench]);

 return <>
  <Board t={t} tabs={[
   {id:"critical",label:l.critical,phase:combinedPhase(reads,["critical"]),count:v.critical.length,capped:!!(reads.critical as Read)?.capped,node:
    <Panel id="diag-lab-critical" span={6} headingLevel={3} icon={AlertTriangle} tone={v.critical.length?"urgent":undefined} title={l.critical} description={l.criticalDesc} action={<Open screen={g.critical} t={t}/>}>
     {v.critical.length>0&&<WorklistToolbar query={critSearch} onQuery={setCritSearch} lang={lang} placeholder={fr?"Rechercher résultat critique ou statut…":"Search critical finding or state…"}>
      <button type="button" className={overdueOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={overdueOnly} onClick={()=>setOverdueOnly(o=>!o)}>
       <Clock aria-hidden="true"/>{fr?`En retard (${v.overdue.length})`:`Overdue (${v.overdue.length})`}
      </button>
     </WorklistToolbar>}
     <Rows t={t} lang={lang} screen={g.critical} phase={combinedPhase(reads,["critical"])} capped={(reads.critical as Read)?.capped} caption={l.critical} rows={filteredCritical}
      filteredEmpty={v.critical.length>0&&filteredCritical.length===0} rowKey={r=>show(r.notificationId)} rowTone={r=>r.overdue?"urgent":undefined} columns={[
      {key:"interpretation",label:c.interpretation,render:r=><strong>{show(r.interpretation)}</strong>},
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
      {key:"attempts",label:c.attempts,numeric:true,render:r=>show(r.attempts)},
      {key:"state",label:c.state,render:r=>r.escalatedAt?<Badge tone="warning">{l.escalated}</Badge>:show(r.status)},
      {key:"act",label:fr?"Action":"Action",render:r=><RowChip screen={g.critical} params={{notification:r.notificationId?String(r.notificationId):undefined}} variant="urgent">{fr?"Acquitter":"Acknowledge"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>},
   {id:"bench",label:l.bench,phase:combinedPhase(reads,["bench"]),count:v.bench.length,capped:!!(reads.bench as Read)?.capped,node:
    <Panel id="diag-lab-bench" span={6} headingLevel={3} icon={Microscope} title={l.bench} description={l.benchDesc} action={<Open screen={g.bench} t={t}/>}>
     {v.bench.length>0&&<WorklistToolbar query={benchSearch} onQuery={setBenchSearch} lang={lang} placeholder={fr?"Rechercher n° d'enregistrement ou échantillon…":"Search accession # or specimen type…"}>
      <button type="button" className={statOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={statOnly} onClick={()=>setStatOnly(s=>!s)}>
       <Siren aria-hidden="true"/>{fr?`STAT / Urgent (${v.statBench.length})`:`STAT / ASAP (${v.statBench.length})`}
      </button>
      <button type="button" className={needsVerifyOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={needsVerifyOnly} onClick={()=>setNeedsVerifyOnly(n=>!n)}>
       <FileCheck2 aria-hidden="true"/>{fr?`À valider (${verifyPendingCount})`:`Awaiting verification (${verifyPendingCount})`}
      </button>
     </WorklistToolbar>}
     <Rows t={t} lang={lang} screen={g.bench} phase={combinedPhase(reads,["bench"])} capped={(reads.bench as Read)?.capped} caption={l.bench} rows={filteredBench}
      filteredEmpty={v.bench.length>0&&filteredBench.length===0} rowKey={r=>show(r.specimenId)} rowTone={r=>priorityRank(r.priority)<=1?"urgent":undefined} columns={[
      {key:"priority",label:c.priority,render:r=><Priority value={r.priority} t={t}/>},
      {key:"accession",label:c.accession,render:r=><span className={styles.mono}>{show(r.accessionNo)}</span>},
      {key:"specimen",label:c.specimen,render:r=>show(r.specimenTypeCode)},
      {key:"elapsed",label:fr?"Délai paillasse":"Bench elapsed",numeric:true,render:r=>{
       const mins=elapsedMinutes(r.receivedAt,now);
       const stat=priorityRank(r.priority)<=1;
       const tone=mins!==null&&((stat&&mins>60)||mins>120)?"urgent":mins!==null&&mins>60?"warning":undefined;
       return <span className={styles.waitValue} data-tone={tone}>{mins===null?"—":formatDuration(mins,lang)}</span>;
      }},
      {key:"progress",label:fr?"Saisis / Validés":"Entered / Verified",numeric:true,render:r=><span className={styles.mono}>{show(r.enteredResults)} / {show(r.verifiedResults)}</span>},
      {key:"act",label:fr?"Paillasse":"Bench actions",render:r=>{
       const acc=r.accessionNo?String(r.accessionNo):undefined;
       const spec=r.specimenId?String(r.specimenId):undefined;
       const readyToVerify=Number(r.enteredResults??0)>Number(r.verifiedResults??0);
       return <div className={styles.rowActions}>
        <RowChip screen={readyToVerify?g.verify:g.results} params={{accession:acc,specimen:spec}} variant={readyToVerify?"primary":priorityRank(r.priority)<=1?"urgent":"primary"}>
         {readyToVerify?(fr?"Valider":"Verify"):(fr?"Saisir":"Enter")}<ArrowRight aria-hidden="true"/>
        </RowChip>
        {!readyToVerify&&<RowChip screen={g.verify} params={{accession:acc,specimen:spec}}>{fr?"Valider":"Verify"}</RowChip>}
       </div>;
      }}]}/>
    </Panel>},
  ]} side={
   <Panel id="diag-lab-status" headingLevel={3} icon={TestTubes} title={l.statusTitle} description={l.statusDesc} action={<Open screen={g.orders} t={t}/>}>
    <TileList label={l.statusTitle}>{v.statuses.map(s=>{const label=(l.status as Record<string,string>)[s.status]??s.status;
     return s.phase==="ready"||s.phase==="empty"?<StatTile key={s.status} label={label} value={countText(t,s.count,s.capped)}
      tone={s.stat?"urgent":s.status==="RECOLLECT_REQUIRED"&&s.count?"warning":undefined} badge={s.stat?fill(l.statCount,{n:s.stat}):s.status==="RECOLLECT_REQUIRED"&&s.count?t.check:undefined}
      href={href(s.status==="RECEIVED"||s.status==="PROCESSED"?g.bench:g.orders)} linkLabel={t.open}/>
      :<StatTile key={s.status} label={label} state={stateFor(s.phase,t)}/>;})}</TileList>
   </Panel>}/>
  <LabTatPanel bench={v.bench} critical={v.critical} now={now} lang={lang} title={l.tat}/>
  <LabQcPanel lang={lang} title={l.qc} screen={g.bench} t={t}/>
 </>;
}

function LabTatPanel({bench,critical,now,lang,title}:{bench:Row[];critical:Row[];now:number;lang:Lang;title:string}){
 const elapsedMins=bench.map(r=>elapsedMinutes(r.receivedAt,now)).filter((v):v is number=>v!==null).sort((a,b)=>a-b);
 const median=elapsedMins.length?elapsedMins[Math.floor(elapsedMins.length/2)]:null;
 const oldest=elapsedMins.length?elapsedMins[elapsedMins.length-1]:null;
 const statOver=bench.filter(r=>{const m=elapsedMinutes(r.receivedAt,now);return priorityRank(r.priority)<=1&&m!==null&&m>60;}).length;
 return <Panel id="diag-lab-tat" span={6} headingLevel={3} icon={Clock} title={title} description={lang==="fr"?"Délais en cours calculés depuis la réception des échantillons (cible STAT ≤ 60 min).":"Live elapsed turnaround from specimen receipt (STAT target ≤ 60 min)."}>
  <TileList label={title}>
   <StatTile label={lang==="fr"?"Temps médian sur paillasse":"Median bench wait"} value={median===null?"—":`${median} min`} tone={median!==null&&median>90?"warning":"good"}/>
   <StatTile label={lang==="fr"?"Échantillon le plus ancien":"Oldest active specimen"} value={oldest===null?"—":`${oldest} min`} tone={oldest!==null&&oldest>120?"urgent":undefined}/>
   <StatTile label={lang==="fr"?"STAT > 60 min":"STAT > 60 min"} value={String(statOver)} tone={statOver>0?"urgent":"good"} badge={statOver>0?(lang==="fr"?"Priorité":"Action"):undefined}/>
   <StatTile label={lang==="fr"?"Alertes critiques actives":"Active critical alerts"} value={String(critical.length)} tone={critical.length>0?"urgent":"good"}/>
  </TileList>
 </Panel>;
}

type QcState=Record<string,{ok:boolean;at:string;by:string}>;
function LabQcPanel({lang,title,screen,t}:{lang:Lang;title:string;screen:string;t:T}){
 const analyzers=lang==="fr"
  ?[{id:"hem",name:"Hématologie (CBC)",shift:"Matin"},{id:"chem",name:"Biochimie clinique",shift:"Matin"},{id:"coag",name:"Hémostase / Coagulation",shift:"Matin"},{id:"micro",name:"Microbiologie / Incubateurs",shift:"Continu"}]
  :[{id:"hem",name:"Haematology (CBC)",shift:"Morning"},{id:"chem",name:"Clinical Chemistry",shift:"Morning"},{id:"coag",name:"Coagulation / Haemostasis",shift:"Morning"},{id:"micro",name:"Microbiology / Incubators",shift:"Continuous"}];
 const dayKey=new Date().toISOString().slice(0,10);
 const storageKey=`medicuria.lab.qc.v1.${dayKey}`;
 const [checked,setChecked]=useState<QcState>({});
 const [verifier,setVerifier]=useState("");
 useEffect(()=>{
  try{
   const raw=window.localStorage.getItem(storageKey);
   if(raw)setChecked(JSON.parse(raw) as QcState);
  }catch{/* storage unavailable */}
 },[storageKey]);
 const toggle=(id:string,ok:boolean)=>{
  setChecked(prev=>{
   const next:QcState={...prev};
   if(ok)next[id]={ok:true,at:new Date().toISOString(),by:verifier.trim()||(lang==="fr"?"Poste labo":"Bench tech")};
   else delete next[id];
   try{window.localStorage.setItem(storageKey,JSON.stringify(next));}catch{/* storage unavailable */}
   return next;
  });
 };
 const passed=analyzers.filter(a=>checked[a.id]?.ok).length;
 return <Panel id="diag-lab-qc" span={6} headingLevel={3} icon={FlaskConical} title={title} description={lang==="fr"?"Contrôle qualité quotidien des analyseurs (conservé sur ce poste pour la journée ; synchronisation serveur du laboratoire en attente).":"Daily bench analyzer QC sign-off log (persisted on this lab workstation for today's shift; laboratory server QC sync pending)."} action={<Open screen={screen} t={t}/>}>
  <div className={styles.qcList}>
   <label className={styles.qcOperator}>
    <span>{lang==="fr"?"Initiales / opérateur CQ":"QC operator initials"}</span>
    <input className={styles.qcInput} type="text" maxLength={24} value={verifier} onChange={e=>setVerifier(e.target.value)} placeholder={lang==="fr"?"ex. EK":"e.g. EK"}/>
   </label>
   {analyzers.map(a=>{
    const entry=checked[a.id];
    const ok=!!entry?.ok;
    return <label key={a.id} className={styles.qcRow} data-ok={ok||undefined}>
     <span className={styles.qcRowMain}>
      <input type="checkbox" checked={ok} onChange={e=>toggle(a.id,e.target.checked)}/>
      <strong>{a.name}</strong>
      <span className={styles.qcShift}>({a.shift})</span>
     </span>
     <Badge tone={ok?"good":"info"}>{ok?`${lang==="fr"?"CQ conforme":"QC Passed"}${entry.by?` · ${entry.by}`:""}`:(lang==="fr"?"À vérifier":"Pending")}</Badge>
    </label>;
   })}
   <p className={styles.qcSummary}>{lang==="fr"?`${passed}/${analyzers.length} postes validés le ${dayKey}.`:`${passed}/${analyzers.length} benches verified on ${dayKey}.`}</p>
  </div>
 </Panel>;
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
    <Panel id="diag-img-worklist" span={8} headingLevel={3} icon={ScanLine} title={m.worklist} description={fill(m.worklistDesc,{n:200})} action={<Open screen={g.requests} t={t}/>}>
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
    <Panel id="diag-img-report" span={6} headingLevel={3} icon={ClipboardCheck} title={m.toReport} description={m.toReportDesc} action={<Open screen={g.report} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.report} phase={rPhase} capped={v.requestsCapped} caption={m.toReport} rows={v.toReport} rowKey={r=>show(r.requestId)} rowTone={urgentRow}
      columns={requestCols.filter(x=>x.key!=="state")}/>
    </Panel>},
   {id:"verify",label:m.toVerify,phase:vPhase,count:v.verification.length,capped:!!(reads.verification as Read)?.capped,node:
    <Panel id="diag-img-verify" span={6} headingLevel={3} icon={ShieldAlert} title={m.toVerify} description={m.toVerifyDesc} action={<Open screen={g.verify} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.verify} phase={vPhase} capped={(reads.verification as Read)?.capped} caption={m.toVerify} rows={v.verification} rowKey={r=>show(r.versionId)}
      rowTone={r=>r.criticalFinding?"urgent":undefined} columns={reportCols}/>
    </Panel>},
   {id:"acquisition",label:m.acquisition,phase:combinedPhase(reads,["acquisition"]),count:v.acquisition.length,capped:!!(reads.acquisition as Read)?.capped,node:
    <Panel id="diag-img-acquisition" headingLevel={3} icon={Clock} title={m.acquisition} description={m.acquisitionDesc} action={<Open screen={g.acquisition} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.acquisition} phase={combinedPhase(reads,["acquisition"])} capped={(reads.acquisition as Read)?.capped} caption={m.acquisition} rows={v.acquisition}
      rowKey={r=>show(r.requestId)} rowTone={urgentRow} columns={requestCols.filter(x=>x.key!=="state")}/>
    </Panel>},
  ]} side={
   <Panel id="diag-img-critical" span={4} headingLevel={3} icon={AlertTriangle} tone={v.critical.length?"urgent":undefined} title={m.critical} description={m.criticalDesc} action={<Open screen={g.verify} t={t}/>}>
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
    <Panel id="diag-blood-expiry" headingLevel={3} icon={Clock} title={b.expiry} description={b.expiryDesc} action={<Open screen={g.inventory} t={t}/>}>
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
       :<RowChip screen={g.reservation} params={{unit:r.unitId?String(r.unitId):undefined}} variant="primary">{fr?"Réserver / Crossmatch":"Reserve / Crossmatch"}<ArrowRight aria-hidden="true"/></RowChip>}]}/>
    </Panel>},
   {id:"reserved",label:b.reserved,phase:combinedPhase(reads,["units-RESERVED"]),count:v.reserved.length,capped:!!(reads["units-RESERVED"] as Read)?.capped,node:
    <Panel id="diag-blood-reserved" span={6} headingLevel={3} icon={ClipboardCheck} title={b.reserved} description={b.reservedDesc} action={<Open screen={g.reservation} t={t}/>}>
     <Rows t={t} lang={lang} screen={g.reservation} phase={combinedPhase(reads,["units-RESERVED"])} capped={(reads["units-RESERVED"] as Read)?.capped} caption={b.reserved} rows={v.reserved}
      rowKey={r=>show(r.unitId)} rowTone={r=>r.expired===true?"urgent":undefined} columns={[
      {key:"unit",label:c.unit,render:r=><span className={styles.mono}>{show(r.unitRef)}</span>},
      {key:"group",label:c.group,render:r=><strong>{show(r.groupCode)}</strong>},
      {key:"request",label:c.request,render:r=>show(r.reservation?.requestRef)},
      {key:"reservation",label:c.reservation,render:r=>show(r.reservation?.status)},
      {key:"expires",label:c.expires,render:expires},
      {key:"act",label:fr?"Délivrance":"Issue / Match",render:r=><div className={styles.rowActions}>
       <RowChip screen={g.issue} params={{unit:r.unitId?String(r.unitId):undefined}} variant="primary">{fr?"Délivrer":"Issue unit"}<ArrowRight aria-hidden="true"/></RowChip>
       <RowChip screen={g.reservation} params={{unit:r.unitId?String(r.unitId):undefined}}>{fr?"Crossmatch":"Crossmatch"}</RowChip>
      </div>}]}/>
     <div className={styles.calloutBox}>
      <div>
       <strong>{fr?"File de compatibilité et crossmatch":"Crossmatch Compatibility Queue"}</strong>
       <div className={styles.calloutSub}>
        {fr?`${v.reserved.length} unité(s) réservée(s) en suivi de compatibilité ABO/Rh avant délivrance.`
         :`${v.reserved.length} reserved unit(s) tracked for ABO/Rh crossmatch compatibility prior to issue.`}
       </div>
      </div>
      <Open screen={g.reservation} t={t} label={fr?"Gérer le crossmatch":"Manage crossmatch"}/>
     </div>
    </Panel>},
   {id:"quarantine",label:b.quarantine,phase:combinedPhase(reads,["units-QUARANTINED","units-RECEIVED"]),count:v.quarantine.length,node:
    <Panel id="diag-blood-quarantine" span={6} headingLevel={3} icon={Warehouse} title={b.quarantine} description={b.quarantineDesc} action={<Open screen={g.intake} t={t}/>}>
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
   <Panel id="diag-blood-states" headingLevel={3} icon={Droplet} title={b.states} description={fill(b.statesDesc,{n:200})} action={<Open screen={g.inventory} t={t}/>}>
    <TileList label={b.states}>{v.counts.map(s=>s.phase==="ready"||s.phase==="empty"
     ?<StatTile key={s.state} label={state(s.state)} value={countText(t,s.count,s.capped)} tone={s.state==="QUARANTINED"&&s.count?"warning":undefined} badge={s.state==="QUARANTINED"&&s.count?t.check:undefined}
       href={href(s.state==="RESERVED"?g.reservation:s.state==="ISSUED"?g.issue:s.state==="AVAILABLE"?g.inventory:g.intake)} linkLabel={t.open}/>
     :<StatTile key={s.state} label={state(s.state)} state={stateFor(s.phase,t)}/>)}</TileList>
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
export function DiagnosticsView({role,lang,reads,readAt,refresh,now=Date.now()}:{role:DiagnosticsRole;lang:Lang;reads:Reads;readAt:number|null;refresh:()=>void;now?:number}){
 useFacilityProfile();
 const t=DIAGNOSTICS_TEXT[lang] as T,head=t[role];
 const today=new Date(now).toLocaleDateString(lang==="fr"?"fr-FR":"en-GB",{weekday:"long",day:"numeric",month:"long",year:"numeric"});
 const sidebar=useSidebarRoutes();
 // Quick actions open catalogued screens of this home's own department, which the server already lets the session open; one row of at most ACTION_LIMIT.
 const actions=Object.entries((head.actions??{}) as Record<string,string>).flatMap(([key,label])=>{const target=href(TARGETS[role][key]);return target&&!sidebar.includes(target)?[{key,label,target}]:[];}).slice(0,ACTION_LIMIT);
 return <section className={styles.home} aria-labelledby="diag-title" data-diagnostics-home={role}>
  <header className={styles.header}>
   <div><h2 id="diag-title">{t.myWork}</h2><p className={styles.area}>{head.title} · {head.subtitle}</p></div>
   <div className={styles.headerActions}>
    {readAt!==null&&<p className={styles.readAt} role="status">{fill(t.updated,{t:when(lang,readAt)})}</p>}
    <span className={styles.date} suppressHydrationWarning><CalendarDays aria-hidden="true"/>{today}</span>
    <PanelAction icon={RefreshCw} onClick={refresh}>{t.refresh}</PanelAction>
   </div>
  </header>
  <DashboardGrid>
   <UrgentStrip role={role} reads={reads} t={t} now={now}/>
   {actions.length>0&&<nav className={styles.actions} aria-label={t.quickActions} data-span={12}><ul>{actions.map(a=><li key={a.key}>
    <Link href={a.target} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,a.target)}>{a.label}<ArrowRight aria-hidden="true"/></Link></li>)}</ul></nav>}
   {role==="pharmacy"?<PharmacyPanels reads={reads} t={t} lang={lang} now={now}/>
    :role==="laboratory"?<LabPanels reads={reads} t={t} lang={lang} now={now}/>
    :role==="imaging"?<ImagingPanels reads={reads} t={t} lang={lang}/>
    :<BloodPanels reads={reads} t={t} lang={lang} now={now}/>}
  </DashboardGrid>
 </section>;
}

export function DiagnosticsDashboard({role,lang,sessionKey,closed}:{role:DiagnosticsRole;lang:Lang;sessionKey:string;closed?:readonly string[]}){
 const {reads,readAt,refresh}=useDiagnosticsReads(role,sessionKey,closed);
 return <DiagnosticsView role={role} lang={lang} reads={reads} readAt={readAt} refresh={refresh}/>;
}
