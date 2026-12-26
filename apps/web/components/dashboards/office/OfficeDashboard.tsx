"use client";
/** Home of the office jobs at /workforce, such as admissions, and the way to the reception and billing homes. Reads the lists the session may open; an
 * action is offered only with the matching permission, and the service checks it again. */
import {useEffect,useMemo,useRef,useState,type MouseEvent} from "react";
import {BedMark} from "../../ui/BedMark";
import {useAutoRefresh} from "../../../lib/app-shell/auto-refresh";
import Link from "next/link";
import {AlertTriangle,ArrowRight,BellRing,Check,CircleCheck,ClipboardList,FileCheck,FileText,Filter,Printer,QrCode,Search,ShieldCheck,X} from "lucide-react";
import {DischargesWaiting} from "../../billing-and-cashier/DischargesWaiting";
import {InsurerSharesToCheck} from "../../billing-and-cashier/InsurerSharesToCheck";
import {dischargeStatus} from "../../../lib/beds/discharge-payment.mjs";
import type {LucideIcon} from "lucide-react";
import catalog from "../../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../../lib/app-shell/navigation-intent";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {setPatientHandoff} from "../../encounters/patient-handoff";
import {isEncounterNavigation} from "../../encounters/encounter-context";
import {showTime as hospitalTime,useFacilityProfile,facilityZone} from "../../../lib/facility-profile";
import type {ShellState} from "../../../lib/app-shell/load-shell-state";
import {OFFICE_DASHBOARDS,OFFICE_TEXT,configuredDigits,derive,itemState,officeActions,officeRoleFor,plannedSources,readSource,visible,
 type Lang,type Loaded,type OfficeCell,type OfficeCtx,type OfficeDashboard as Board,type OfficeVisual,type OfficePanel,type OfficeTile,type OfficeUrgent,type SourceState} from "../../../lib/dashboards/office.mjs";
import {formatMinor} from "../../../lib/billing-and-cashier/format";
import {onQueueChanged,announceQueueChanged} from "../../../lib/billing-and-cashier/queue-events";
import {call} from "../../../lib/billing-and-cashier/client";
import {printDocumentSrc} from "../../../lib/billing-and-cashier/stored-print.mjs";
import type {PrintedDoc} from "../../../lib/billing-and-cashier/printed-doc";
import dynamic from "next/dynamic";
import {CriticalAlert,CriticalAlerts,Badge,DashboardGrid,DistributionBar,Panel,PanelAction,RadialGauge,StatTile,StateMessage,TileList,WorklistTable,type StateKind} from "../kit/index";
import styles from "./office.module.css";
import type {ReceptionWho} from "./ReceptionDesk";
import {RECEPTION_VIEWS} from "./reception-views";
import {useSearchParams} from "next/navigation";
import {financeJobFor,type Job as FinanceJob} from "../cashier/finance-home";
import {useStaffDirectory} from "../../../lib/hr/staff-directory";
/** Reception and the billing jobs each load their own home and stylesheet. The server still renders it, styled, so there is no loading state to show. */
const ReceptionDesk=dynamic(()=>import("./ReceptionDesk").then(m=>m.ReceptionDesk));
const FinanceHome=dynamic(()=>import("../cashier/FinanceHome").then(m=>m.FinanceHome));
/** The embedded billing workbench is large and only the finance home shows it: load it on demand, in the browser, after the home has painted. */
const BillingWorkbench=dynamic(()=>import("../../billing-and-cashier/BillingWorkbench").then(m=>m.BillingWorkbench),{ssr:false,loading:()=>null});
import {MODULE_ICONS} from "../../app-shell/module-icons.mjs";
import {HOME_TEXT,HomeFailed,HomeSkeleton,RoleHome,type HomeAction} from "../../app-shell/RoleDashboard";
import {printFrameWithRelease} from "../../print/print-release";

const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
/** The registered address of a screen; next.config rewrites it to the canonical /workforce/clinical/<screen> renderer (coded paths are redirected here). */
const route=(screen?:string)=>screen?routes.get(screen):undefined;
const navigable=(s?:string)=>s==="available"||s==="check";
const UUID_RE=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const rowPatientId=(r:Record<string,unknown>):string|null=>{
 for(const k of ["patientId","patient_id","patientRef","patient_ref"]){
  const v=r[k];if(typeof v==="string"&&UUID_RE.test(v))return v.toLowerCase();
 }
 return null;
};
const withParams=(screen:string,params?:Record<string,string|null|undefined>)=>{
 const base=route(screen);if(!base)return undefined;
 if(!params)return base;
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(params))if(v!==null&&v!==undefined&&String(v).trim()!=="")q.set(k,String(v));
 const qs=q.toString();
 return qs?`${base}?${qs}`:base;
};
/** Dates in the hospital format (M29 profile): "day" is a calendar day read at midday UTC so no time zone moves it. */
const hospitalWhen=(v:string,kind:"time"|"day"|"date"|"datetime")=>{
 const s=kind==="day"?hospitalTime(v,{utc:true}):hospitalTime(v);if(s==="—")return "";
 const i=s.indexOf(" ");return kind==="day"||kind==="date"?s.slice(0,i<0?undefined:i).trim():kind==="time"?(i<0?s:s.slice(i+1)):s;};
type PhaseState=Exclude<SourceState["phase"],"ready">;
const STATE_KIND:Record<PhaseState,StateKind>={loading:"loading",denied:"denied",login:"login",unavailable:"unavailable"};

/** Reads every source the server lets this session open; follow-up reads wait for their parent. Restarts on user, facility, grants or refresh. */
export function useOfficeSources(board:Board|null,state:ShellState){
 const sources=board?plannedSources(board,state.statuses):[];
 const key=[state.scopeKey,state.user,state.facility,board?.id,...sources.map(s=>s.id)].join("|");
 const [loaded,setLoaded]=useState<Loaded>({});const [tick,setTick]=useState(0);const [at,setAt]=useState<Date|null>(null);
 const shown=useRef("");
 useAutoRefresh(()=>setTick(n=>n+1),sources.length>0,board?.id==="finance"?4000:undefined);
 useEffect(()=>{
  if(board?.id!=="finance")return;
  return onQueueChanged(()=>setTick(n=>n+1)); // this tab and other tabs (BroadcastChannel)
 },[board?.id]);
 useEffect(()=>{
  // Sources read the hospital day in the facility time zone (setting m02.facilityTimeZone), not the browser day.
  const controller=new AbortController(),now=new Date();
  if(shown.current!==key){shown.current=key;setLoaded(Object.fromEntries(sources.map(s=>[s.id,{phase:"loading"}])));}
  const done=(id:string,r:SourceState)=>{if(!controller.signal.aborted){setLoaded(prev=>({...prev,[id]:r}));setAt(new Date());}};
  const reads=new Map<string,Promise<SourceState>>();
  for(const s of sources.filter(s=>!s.parent))reads.set(s.id,readSource(s,undefined,fetch,controller.signal,now,facilityZone()??undefined));
  for(const s of sources.filter(s=>s.parent)){
   const parent=reads.get(s.parent!);
   reads.set(s.id,(parent??Promise.resolve<SourceState>({phase:"denied"})).then(p=>readSource(s,p,fetch,controller.signal,now,facilityZone()??undefined)));
  }
  reads.forEach((p,id)=>void p.then(r=>done(id,r)));
  return ()=>controller.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[key,tick]);
 return {sources,loaded,at,refresh:()=>setTick(n=>n+1)};
}

function cellNode(v:OfficeCell){
 return typeof v==="object"&&v!==null?<Badge tone={v.tone}>{v.badge}</Badge>:v;
}
function cellPlain(v:OfficeCell|null):string{
 if(v===null)return "";
 return typeof v==="object"?v.badge:v;
}

type RowActionSpec={screen:string;label:string;variant:"primary"|"urgent"|"secondary";params?:Record<string,string|null|undefined>};

/** Resolves 1-click contextual action buttons for each office panel row, strictly gated on session module permissions. */
function actionsForOfficeRow(boardId:string,panelId:string,row:Record<string,unknown>,lang:Lang,statuses:ShellState["statuses"],rowTone?:string):RowActionSpec[]{
 const fr=lang==="fr";
 const can=(screen:string)=>navigable(statuses?.[screen.split("-")[0]])&&!!route(screen);
 const out:RowActionSpec[]=[];
 const push=(screen:string,en:string,frLabel:string,variant:"primary"|"urgent"|"secondary"="secondary",params?:Record<string,string|null|undefined>)=>{
  if(can(screen))out.push({screen,label:fr?frLabel:en,variant,params});
 };
 const pid=rowPatientId(row);

 if(boardId==="reception"){
  if(panelId==="checkin"){
   push("M02-S03","Check in","Confirmer arrivée",rowTone==="urgent"?"urgent":"primary",{appointment:row.id?String(row.id):undefined});
   push("M02-S01","Schedule","Agenda","secondary");
  }else if(panelId==="arrivals"){
   push("M02-S01","Open","Ouvrir","secondary",undefined);
  }else if(panelId==="waitlist"){
   push("M02-S04","Offer slot","Proposer créneau","primary",{view:"detailed"});
  }else if(panelId==="provisional"){
   push("M01-S01","Resolve ID","Régulariser","primary",undefined);
  }
 }else if(boardId==="finance"){
  if(panelId==="paymentQueue"||panelId==="invoices"){
   const inv=row.invoiceNumber?String(row.invoiceNumber):row.invoiceId?String(row.invoiceId):undefined;
   push("M19-S04","Take payment","Encaisser","primary",{invoice:inv});
   push("M19-S03",row.disputeOpen?"Review dispute":"Invoice",row.disputeOpen?"Contestation":"Facture",row.disputeOpen?"urgent":"secondary",{invoice:inv});
  }else if(panelId==="patientDebt"){
   const aid=row.accountId?String(row.accountId):undefined;
   push("M19-S01","Open folio","Ouvrir folio",row.isAdmitted&&!row.cleared&&Number(row.netPayableMinor??0)>0?"urgent":"primary",{tab:"folios",accountId:aid});
  }else if(panelId==="claims"){
   push("M20-S05","View claims","Voir demandes","secondary",{status:row.status?String(row.status):undefined});
  }else if(panelId==="disputes"){
   if(row.kind==="dispute")push("M19-S03","Resolve dispute","Traiter litige","urgent");
   else push("M19-S06","Decide refund","Décider remb.","primary");
  }else if(panelId==="auths"){
   push("M20-S03","Follow up","Suivre accord",row.overdue?"urgent":"primary");
  }
 }else if(boardId==="hr"){
  if(panelId==="leave")push("M24-S04","Decide","Décider","primary");
  else if(panelId==="changes")push("M24-S02","Approve","Approuver","primary");
  else if(panelId==="bank")push("M24-S02","2nd approval","2e approbation","urgent");
  else if(panelId==="gaps")push("M24-S03","Fill shifts","Pourvoir","primary");
  else if(panelId==="payroll")push("M24-S05","Review run","Examiner paie","primary");
 }else if(boardId==="stores"){
  if(panelId==="low"){
   if(can("M21-S02"))push("M21-S02","Requisition","Commander",rowTone==="urgent"?"urgent":"primary");
   else push("M22-S01","Stock","Stock","primary");
  }else if(panelId==="orders")push("M21-S04","Open PO","Voir commande","primary");
  else if(panelId==="inspections")push("M23-S05","Inspect","Inspecter",rowTone==="urgent"?"urgent":"primary");
  else if(panelId==="work")push("M23-S03","Work order","Intervention","secondary");
 }else if(boardId==="management"){
  if(panelId==="wards")push("M04-S04","Bed board","Tableau lits",rowTone==="urgent"?"urgent":"secondary",{ward:row.wardId?String(row.wardId):undefined});
  else if(panelId==="flow")push("M04-S01","Admissions","Admissions","secondary");
  else if(panelId==="indicators")push("M28-S01","Analytics","Analyses","secondary");
  else if(panelId==="incidents")push("M40-S02","Respond","Répondre",row.ackOverdue?"urgent":"primary");
 }else if(boardId==="sysadmin"){
  if(panelId==="config")push("M29-S04","Review","Examiner","primary");
  else if(panelId==="incidents")push("M40-S02","Respond","Répondre",row.ackOverdue?"urgent":"primary");
  else if(panelId==="posture")push("M40-S03","Verify","Vérifier",rowTone==="urgent"?"urgent":"secondary");
  else if(panelId==="access"){
   if(row.kind==="breakglass")push("M33-S07","Review break-glass","Revoir urgence",row.overdue?"urgent":"primary");
   else push("M33-S05","Review grant","Revoir accès","primary");
  }
 }
 return out;
}

function UrgentStrip({board,loaded,ctx,statuses,refresh}:{board:Board;loaded:Loaded;ctx:OfficeCtx;statuses:ShellState["statuses"];refresh:()=>void}){
 const t=OFFICE_TEXT[ctx.lang];
 const shown=board.urgent.filter(u=>visible(u,board,statuses));
 const results=shown.map(u=>({u,s:itemState(u,loaded)}));
 const pending=results.some(r=>r.s.phase==="loading");
 const hits=results.flatMap(({u,s})=>{
  if(s.phase!=="ready")return [];
  const c=derive(u.count,s.data,ctx) as ReturnType<OfficeUrgent["count"]>;
  return c&&c.n>0?[{u,c}]:[];
 });
 const failed=results.filter(r=>["unavailable","login"].includes(r.s.phase)).length;
 if(!shown.length)return null;
 return <section className={styles.urgent} aria-labelledby="office-urgent" data-office-urgent data-count={hits.length}>
  <h2 id="office-urgent"><AlertTriangle aria-hidden="true"/>{t.urgent}</h2>
  {hits.length>0?<CriticalAlerts label={t.urgent}>{hits.map(({u,c})=>{const href=route(u.target);const text=(c.n===1&&!c.more&&u.one?u.one:u.text)[ctx.lang].replace("{n}",(c.more?t.more+" ":"")+c.n);
   return <CriticalAlert key={u.id} id={u.id} title={text} href={href} actionLabel={t.open} onNavigate={href?(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,href):undefined}/>;})}</CriticalAlerts>
   :pending?<HomeSkeleton lang={ctx.lang} rows={1}/>
   :failed>0?null
   :<p role="status" className={styles.calm}><CircleCheck aria-hidden="true"/>{t.nothingUrgent}</p>}
  {failed>0&&!pending&&<div data-urgent-unavailable><HomeFailed lang={ctx.lang} onRetry={refresh}/></div>}
 </section>;
}

function Tile({tile,loaded,ctx}:{tile:OfficeTile&{query?:string};loaded:Loaded;ctx:OfficeCtx}){
 const t=OFFICE_TEXT[ctx.lang],s=itemState(tile,loaded),baseHref=route(tile.target);
 const href=baseHref&&tile.query?`${baseHref}?${tile.query}`:baseHref;
 const label=tile.label[ctx.lang];
 if(s.phase!=="ready")return <StatTile label={label} state={{kind:STATE_KIND[s.phase],message:t[s.phase]}}/>;
 const v=derive(tile.value,s.data,ctx) as ReturnType<OfficeTile["value"]>;
 if(!v)return <StatTile label={label} state={{kind:"unavailable",message:t.unavailable}}/>;
 const value=v.more&&typeof v.value==="number"?<><span className={styles.atLeast}>{t.more} </span>{v.value}</>:v.value;
 return <StatTile label={label} value={value} hint={typeof v.hint==="string"?v.hint:v.hint?.[ctx.lang]} tone={v.tone} badge={v.badge?.[ctx.lang]} href={href} linkLabel={href?t.open:undefined}/>;
}

const MAX_ROWS=8;
function OfficePanelView({boardId,panel,loaded,ctx,index,statuses,resolvePatientName}:{
 boardId:string;panel:OfficePanel;loaded:Loaded;ctx:OfficeCtx;index:number;statuses:ShellState["statuses"];resolvePatientName:(id:string)=>string|null;
}){
 const fr=ctx.lang==="fr";
 const t=OFFICE_TEXT[ctx.lang],s=itemState(panel,loaded,{partial:panel.from.length>1}),baseHref=route(panel.target);
 const pq=(panel as OfficePanel&{query?:string}).query;
 const href=baseHref&&pq?`${baseHref}?${pq}`:baseHref;
 const action=href?<PanelAction open href={href}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>:undefined;
 const id="office-panel-"+panel.id;

 const [query,setQuery]=useState("");
 const [attentionOnly,setAttentionOnly]=useState(false);
 const [expanded,setExpanded]=useState(false);
 // "Mark paid" opens the cashier with this invoice chosen: the tender, the amount, an open cash shift and the receipt are confirmed
 // there, one idempotency key per payment. A one-click cash payment from the dashboard needs a server route (worklists/unpaid/{id}/mark-paid).
 const markPaidHref=(r:Record<string,unknown>)=>withParams("M19-S04",{invoice:r.invoiceNumber?String(r.invoiceNumber):r.invoiceId?String(r.invoiceId):undefined});

 const allRows=useMemo(()=>{
  if(s.phase!=="ready")return null;
  return derive(panel.rows,s.data,ctx) as Record<string,unknown>[]|null;
 },[s,panel,ctx]);

 const attentionCount=useMemo(()=>{
  if(!allRows||!panel.rowTone)return 0;
  return allRows.filter(r=>Boolean(derive((row:Record<string,unknown>,x:OfficeCtx)=>panel.rowTone!(row,x),r,ctx))).length;
 },[allRows,panel,ctx]);

 const filteredRows=useMemo(()=>{
  if(!allRows)return null;
  const term=query.trim().toLowerCase();
  return allRows.filter(r=>{
   if(attentionOnly&&panel.rowTone){
    const tone=derive((row:Record<string,unknown>,x:OfficeCtx)=>panel.rowTone!(row,x),r,ctx);
    if(!tone)return false;
   }
   if(!term)return true;
   const pid=rowPatientId(r);
   const pname=(pid?resolvePatientName(pid):null)||(typeof r.patientName==="string"?r.patientName:"");
   const cellValues=panel.columns.map(c=>cellPlain(derive((row:Record<string,unknown>,x:OfficeCtx)=>c.cell(row,x),r,ctx) as OfficeCell|null));
   return [pname,...cellValues].join(" ").toLowerCase().includes(term);
  });
 },[allRows,query,attentionOnly,panel,ctx,resolvePatientName]);

 let body;
 if(s.phase!=="ready")body=<StateMessage kind={STATE_KIND[s.phase]} message={t[s.phase]}/>;
 else if(!allRows)body=<StateMessage kind="unavailable" message={t.unavailable}/>;
 else if(!allRows.length)body=<StateMessage kind="empty" message={panel.empty[ctx.lang]}/>;
 else{
  const list=filteredRows??[];
  const shown=expanded?list:list.slice(0,MAX_ROWS);
  const showPatientCol=(boardId==="reception"||boardId==="finance")&&allRows.some(r=>rowPatientId(r)!==null||(typeof r.patientName==="string"&&r.patientName.trim()!==""));
  const baseColumns=panel.columns.map(c=>({key:c.key,label:c.label[ctx.lang],numeric:c.numeric,render:(r:Record<string,unknown>)=>{
   const v=derive((row:Record<string,unknown>,x:OfficeCtx)=>c.cell(row,x),r,ctx) as OfficeCell|null;
   const p=c.key==="rate"&&panel.meter?panel.meter(r):null;
   return <>{v===null?"":cellNode(v)}{p!==null&&<span className={styles.meter} aria-hidden="true"><span style={{inlineSize:Math.max(0,Math.min(100,p))+"%"}} data-full={p>=100||undefined}/></span>}</>;
  }}));

  const columns=[
   ...(showPatientCol?[{key:"_patient",label:fr?"Patient":"Patient",render:(r:Record<string,unknown>)=>{
    const pid=rowPatientId(r);
    const resolved=(pid?resolvePatientName(pid):null)||(typeof r.patientName==="string"&&r.patientName.trim()?r.patientName:null);
    return <span className={styles.patientCell}><strong>{resolved??(fr?"Dossier patient":"Patient record")}</strong></span>;
   }}]:[]),
   ...baseColumns,
   {key:"_actions",label:fr?"Action":"Action",render:(r:Record<string,unknown>)=>{
    const tone=panel.rowTone?(derive((row:Record<string,unknown>,x:OfficeCtx)=>panel.rowTone!(row,x),r,ctx) as string|null)??undefined:undefined;
    const rowActs=actionsForOfficeRow(boardId,panel.id,r,ctx.lang,statuses,tone);
    const canQuickPay=boardId==="finance"&&panel.id==="paymentQueue"&&Boolean(r.invoiceId);
    if(!rowActs.length&&!canQuickPay)return "—";
    const pid=rowPatientId(r);
    const invId=String(r.invoiceId??"");
    return <div className={styles.rowActions}>
     {canQuickPay&&markPaidHref(r)&&(
      <Link
       className={styles.chipPrimary}
       href={markPaidHref(r)!}
       onClick={(e:MouseEvent<HTMLAnchorElement>)=>{if(pid&&isEncounterNavigation(e))setPatientHandoff(pid);workspaceNavigationIntent(e,markPaidHref(r)!);}}
       data-mark-paid={invId}
      >
       <Check size={14} aria-hidden="true"/>
       {fr?"Marquer payé":"Mark Paid"}
      </Link>
     )}
     {rowActs.map(act=>{
      const to=withParams(act.screen,act.params);
      if(!to)return null;
      const cls=act.variant==="urgent"?styles.chipUrgent:act.variant==="primary"?styles.chipPrimary:styles.chipAction;
      return <Link key={act.screen+act.label} className={cls} href={to} onClick={(e:MouseEvent<HTMLAnchorElement>)=>{
       if(pid&&isEncounterNavigation(e))setPatientHandoff(pid);
       workspaceNavigationIntent(e,to);
      }}>{act.label}<ArrowRight aria-hidden="true"/></Link>;
     })}
    </div>;
   }},
  ];

  body=<>
   {(allRows.length>1||attentionCount>0)&&(
    <div className={styles.panelToolbar}>
     <label className={styles.searchBox}>
      <Search aria-hidden="true"/>
      <input type="search" value={query} onChange={e=>setQuery(e.target.value)} placeholder={fr?`Filtrer ${panel.title.fr.toLowerCase()}…`:`Filter ${panel.title.en.toLowerCase()}…`} aria-label={fr?`Filtrer ${panel.title.fr}`:`Filter ${panel.title.en}`} autoComplete="off"/>
      {query&&<button type="button" className={styles.searchClear} onClick={()=>setQuery("")} aria-label={fr?"Effacer":"Clear"}><X aria-hidden="true"/></button>}
     </label>
     {attentionCount>0&&(
      <button type="button" className={attentionOnly?styles.toggleChipActive:styles.toggleChip} aria-pressed={attentionOnly} onClick={()=>setAttentionOnly(v=>!v)}>
       <Filter aria-hidden="true"/>{fr?`À traiter (${attentionCount})`:`Attention (${attentionCount})`}
      </button>
     )}
    </div>
   )}
   {list.length===0?(
    <StateMessage kind="empty" message={fr?"Aucun élément ne correspond au filtre actif.":"No rows match the active filter."}/>
   ):(
    <>
     <WorklistTable caption={panel.title[ctx.lang]} columns={columns} rows={shown} rowKey={r=>String((panel.key?panel.key(r):r.id)??JSON.stringify(r))}
      rowTone={panel.rowTone?r=>derive((row:Record<string,unknown>,x:OfficeCtx)=>panel.rowTone!(row,x),r,ctx) as ReturnType<NonNullable<OfficePanel["rowTone"]>>??undefined:undefined}/>
     {list.length>MAX_ROWS&&(
      <div className={styles.expandRow}>
       <p className={styles.quiet}>{fr?`${shown.length} affichés sur ${list.length}.`:`Showing ${shown.length} of ${list.length}.`}</p>
       <button type="button" className={styles.expandBtn} onClick={()=>setExpanded(v=>!v)}>
        {expanded?(fr?`Réduire (${MAX_ROWS})`:`Show top ${MAX_ROWS}`):(fr?`Afficher tout (${list.length})`:`Show all (${list.length})`)}
       </button>
      </div>
     )}
    </>
   )}
  </>;
 }
 return <Panel id={id} title={panel.title[ctx.lang]} description={panel.description?.[ctx.lang]} span={panel.span??6} action={action}>
  <div data-office-panel={panel.id} data-phase={s.phase} data-index={index}>{body}</div>
 </Panel>;
}

/** Lists shown beside the main card instead of as one of its tabs. The other roles show their figures there. */
const SIDE_PANELS:Record<string,string[]>={management:["incidents"],sysadmin:["access"]};
/** Tables that summarise rather than list work waiting: a row count on their tab would mislead. */
const SUMMARY=new Set(["claims","gaps","wards","flow","indicators","posture"]);
/** Whether a read may have stopped at its page limit, so a count from it is a minimum. */
const cut=(body:unknown)=>{
 if(!body||typeof body!=="object")return false;
 const b=body as Record<string,unknown>;
 return !!(b.hasMore||b.nextCursor)||(Array.isArray(body)?[body]:Object.values(b).filter(Array.isArray)).some(l=>(l as unknown[]).length>=100);
};
/** Rows waiting in a list, for its tab. Nothing unless every read behind the list succeeded; "+" when a read may be incomplete. */
function tabCount(panel:OfficePanel,loaded:Loaded,ctx:OfficeCtx):string|null{
 if(SUMMARY.has(panel.id)||!panel.from.every(id=>loaded[id]?.phase==="ready"))return null;
 const s=itemState(panel,loaded);
 if(s.phase!=="ready")return null;
 const rows=derive(panel.rows,s.data,ctx) as Record<string,unknown>[]|null;
 if(!rows)return null;
 return rows.length+(Object.values(s.data).some(cut)?"+":"");
}

/** Office role home: title, urgent strip, quick actions, then one tabbed card of work lists with figures or a second list beside it. Renders nothing for areas it does not own. */
export function OfficeDashboard({state,workArea,lang}:{state:ShellState;workArea?:string;lang:Lang}){
 const role=officeRoleFor(workArea);const board=role?OFFICE_DASHBOARDS[role]:null;
 const {sources,loaded,at,refresh}=useOfficeSources(board,state);
 // The reception welcome card names who is signed in as the top bar does (read by the server with the session), else as the staff directory does.
 const directory=useStaffDirectory(),entry=directory.find(state.staffId),own=state.person;
 const who:ReceptionWho={name:own?.name||entry?.displayName?.trim()||state.user||null,job:own?.title||entry?.role?.trim()||null,department:own?.department||entry?.department?.trim()||null};
 if(!board)return null;
 // Cashier, billing officer and finance manager: the owner’s drawn home of the confirmed job (FINAL-cashier.html); an unknown job keeps the billing board.
 const job=board.id==="finance"?financeJobFor(state.roleProfile):null;
 return <OfficeDashboardView board={board} statuses={state.statuses} workArea={workArea} loaded={loaded} at={at} lang={lang} connected={sources.length>0} refresh={refresh} who={who} job={job} staffId={state.staffId}/>;
}

/** One overview visual: a ring or a stacked bar built from the figures the board already read. Unknown figures show as unavailable, never zero. */
function VisualView({visual,loaded,ctx}:{visual:OfficeVisual;loaded:Loaded;ctx:OfficeCtx}){
 const t=OFFICE_TEXT[ctx.lang],s=itemState(visual,loaded),title=visual.title[ctx.lang];
 const state=s.phase!=="ready"?{kind:STATE_KIND[s.phase],message:t[s.phase]}:undefined;
 const built=s.phase==="ready"?derive(visual.build,s.data,ctx) as ReturnType<OfficeVisual["build"]>:null;
 const down=state??(built?undefined:{kind:"unavailable" as StateKind,message:t.unavailable});
 return <Panel title={title} span={visual.span??6}>
  {built&&"segments" in built?<DistributionBar quiet label={title} segments={built.segments} state={down} empty={visual.empty?.[ctx.lang]??t.empty}/>
   :built&&"value" in built?<RadialGauge quiet label={title} value={built.value} centerText={built.centerText} caption={built.caption}/>
   :<StateMessage {...(down??{kind:"unavailable" as StateKind,message:t.unavailable})}/>}
 </Panel>;
}

function FinanceDischargeClearance({loaded,ctx,resolvePatientName,onRefresh}:{
 loaded:Loaded;
 ctx:OfficeCtx;
 resolvePatientName:(id:string)=>string|null;
 onRefresh:()=>void;
}){
 const fr=ctx.lang==="fr";
 const [busyKey,setBusyKey]=useState<string|null>(null);
 const [doc,setDoc]=useState<PrintedDoc|null>(null);
 const [docTitle,setDocTitle]=useState<string>("");
 const [notice,setNotice]=useState<{tone:"ok"|"warn";text:string}|null>(null);
 const frameRef=useRef<HTMLIFrameElement>(null);

 const rows=useMemo(()=>{
  const src=loaded.patientDebt?.phase==="ready"?loaded.patientDebt.body:null;
  if(!src||typeof src!=="object")return [] as Record<string,unknown>[];
  const list=(src as {items?:unknown}).items;
  if(!Array.isArray(list))return [] as Record<string,unknown>[];
  return (list as Record<string,unknown>[]).filter(r=>Boolean(r.isAdmitted));
 },[loaded.patientDebt]);

 // An amount without a currency, or in a currency the hospital has not approved, is shown as a plain number, never with a guessed currency.
 const fmt=(minor:unknown,curRaw:unknown)=>{
  const value=Number(minor??0);
  const c=typeof curRaw==="string"&&curRaw?curRaw:null;
  if(!c||typeof ctx.digits[c]!=="number")return Number.isFinite(value)?String(value):"—";
  return formatMinor(value,ctx.digits[c],c,ctx.lang)??String(value);
 };

 const runPreview=async(r:Record<string,unknown>)=>{
  const aid=String(r.accountId??"");
  if(!aid)return;
  setBusyKey("prev-"+aid);
  setNotice(null);
  const res=await call<PrintedDoc>("POST",`print/accounts/${aid}/preview-summary`,{body:{locale:ctx.lang}});
  setBusyKey(null);
  if(res.ok){
   setDoc(res.data);
   setDocTitle(fr?"Aperçu récapitulatif des soins & facture finale":"Read-Only Final Bill & Care Summary Preview");
  }else{
   setNotice({tone:"warn",text:fr?`Échec de l’aperçu (${res.code})`:`Preview failed (${res.code})`});
  }
 };

 const runDischargeReceipt=async(r:Record<string,unknown>)=>{
  const aid=String(r.accountId??"");
  if(!aid)return;
  setBusyKey("rcp-"+aid);
  setNotice(null);
  const res=await call<PrintedDoc>("POST",`print/accounts/${aid}/discharge-receipt`,{body:{locale:ctx.lang}});
  setBusyKey(null);
  if(res.ok){
   setDoc(res.data);
   setDocTitle(fr?"Quitus / Reçu final de sortie signé":"Final Signed Discharge Clearance Receipt");
   onRefresh();
  }else{
   // Only a refusal that names an open balance says so; any other failure is reported as not issued, with the service's code.
   const balance=/balance|unsettled|outstanding/i.test(String(res.code));
   setNotice({tone:"warn",text:balance?(fr?`Règlement requis avant quitus (${res.code})`:`The balance must be settled before the discharge receipt (${res.code})`):(fr?`Quitus non émis (${res.code})`:`Discharge receipt not issued (${res.code})`)});
  }
 };

 const runInterimBill=async(r:Record<string,unknown>)=>{
  const aid=String(r.accountId??"");
  if(!aid)return;
  setBusyKey("bill-"+aid);
  setNotice(null);
  const res=await call<{invoice?:{invoiceNumber?:string}}>("POST",`folios/${aid}/interim-bill`,{body:{applyDeposit:true}});
  setBusyKey(null);
  if(res.ok){
   // The invoice number comes only from the service; without it the bill is not presented as issued with a number.
   const number=typeof res.data?.invoice?.invoiceNumber==="string"&&res.data.invoice.invoiceNumber?res.data.invoice.invoiceNumber:null;
   setNotice(number?{tone:"ok",text:fr?`Facture émise (${number}) — prête pour encaissement.`:`Interim bill issued (${number}) — ready for settlement.`}
    :{tone:"warn",text:fr?"Le service a répondu sans numéro de facture. Actualisez la liste avant de recommencer.":"The service answered without an invoice number. Refresh the list before trying again."});
   announceQueueChanged();
   onRefresh();
  }else{
   setNotice({tone:"warn",text:fr?`Facturation impossible (${res.code})`:`Could not issue interim bill (${res.code})`});
  }
 };

 const verifyHref=doc?.docNumber?withParams("M19-S01",{tab:"verify",doc:doc.docNumber,sig:doc.signature}):undefined;
 const foliosHref=withParams("M19-S01",{tab:"folios"});
 const cashierHref=route("M19-S04");

 if(loaded.patientDebt?.phase==="loading"&&!rows.length)return null;

 return <section aria-labelledby="office-discharge-clearance" data-office-discharge-clearance style={{marginBlockEnd:"var(--space-4)"}}>
  <Panel
   id="office-discharge-clearance"
   title={fr?"Quitus de sortie & Dette hospitalière en temps réel (SYSCOHADA 4181 + 4111)":"Inpatient Discharge Clearance & Real-Time Outstanding Debt (SYSCOHADA 4181 + 4111)"}
   description={fr
    ?"Agrégation automatique des soins non facturés (4181 : journées lits, tours de salle, doses eMAR, bilans labo vérifiés) et des factures émises (4111). Vérifiez l’apurement du compte 4111, prévisualisez le récapitulatif avec QR code ou délivrez le reçu final de sortie signé."
    :"Real-time aggregation of unbilled inpatient care (4181 WIP: bed days, ward rounds, eMAR doses, verified lab results) and issued invoices (4111). Verify 4111 settlement, open a read-only Preview Summary with QR code, or issue the final signed discharge receipt."}
   span={12}
   action={foliosHref?<PanelAction open href={foliosHref}>{fr?"Ouvrir tous les folios":"Open all inpatient folios"}<ArrowRight aria-hidden="true"/></PanelAction>:undefined}
  >
   {notice&&<p role="status" style={{padding:"0.5rem 0.75rem",marginBlockEnd:"0.75rem",borderRadius:"6px",background:notice.tone==="ok"?"rgba(16,185,129,0.12)":"rgba(245,158,11,0.15)",fontWeight:500}}>{notice.text}</p>}
   {doc?.documentId&&<div data-office-print-preview style={{border:"1px solid var(--border-subtle, #cbd5e1)",borderRadius:"8px",padding:"0.75rem",marginBlockEnd:"1rem",background:"var(--surface-1, #f8fafc)"}}>
    <div style={{display:"flex",flexWrap:"wrap",justifyContent:"space-between",alignItems:"center",gap:"0.5rem",marginBlockEnd:"0.5rem"}}>
     <div>
      <strong>{docTitle}</strong>
      {doc.docNumber&&<span style={{marginInlineStart:"0.75rem",fontSize:"0.85rem"}}><QrCode size={14} aria-hidden="true" style={{verticalAlign:"text-bottom"}}/> <code>{doc.docNumber}</code></span>}
      {doc.signature&&<span style={{marginInlineStart:"0.75rem",fontSize:"0.8rem",opacity:0.8}}>SIG: <code>{doc.signature}</code></span>}
     </div>
     <div className={styles.rowActions}>
      <button type="button" className={styles.chipPrimary} onClick={()=>void printFrameWithRelease(frameRef.current?.contentWindow,{documentKind:"OFFICE_DOCUMENT",documentRef:doc.docNumber??"",documentTitle:docTitle})}>
       <Printer size={14} aria-hidden="true"/>{fr?"Imprimer A4":"Print A4"}
      </button>
      {verifyHref&&<Link className={styles.chipAction} href={verifyHref} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,verifyHref)}>
       <ShieldCheck size={14} aria-hidden="true"/>{fr?"Vérifier QR":"Verify QR"}
      </Link>}
      <button type="button" className={styles.chipAction} onClick={()=>setDoc(null)}>
       <X size={14} aria-hidden="true"/>{fr?"Fermer l’aperçu":"Close preview"}
      </button>
     </div>
    </div>
    <iframe
     key={doc.documentId}
     ref={frameRef}
     title={docTitle}
     sandbox="allow-same-origin allow-modals"
     src={printDocumentSrc(String(doc.documentId))}
     style={{width:"100%",height:"440px",border:"1px solid #cbd5e1",borderRadius:"6px",background:"#fff"}}
    />
   </div>}
   {rows.length===0?(
    <StateMessage kind="empty" message={fr?"Aucun patient hospitalisé actif.":"No active admitted inpatient."}/>
   ):(
    <div style={{overflowX:"auto"}}>
     <table style={{width:"100%",borderCollapse:"collapse",fontSize:"0.88rem"}}>
      <thead>
       <tr style={{borderBottom:"1px solid var(--border-subtle, #e2e8f0)",textAlign:"left"}}>
        <th style={{padding:"0.5rem"}}>{fr?"Patient":"Patient"}</th>
        <th style={{padding:"0.5rem"}}><BedMark/>{fr?"Service / Lit":"Ward / Bed"}</th>
        <th style={{padding:"0.5rem",textAlign:"right"}}>{fr?"En-cours non facturé (4181)":"Unbilled WIP (4181)"}</th>
        <th style={{padding:"0.5rem",textAlign:"right"}}>{fr?"Facturé dû (4111)":"Billed Due (4111)"}</th>
        <th style={{padding:"0.5rem",textAlign:"right"}}>{fr?"Dette en cours (4181 + 4111)":"Outstanding Debt (4181 + 4111)"}</th>
        <th style={{padding:"0.5rem",textAlign:"right"}}>{fr?"Avances (4191)":"Advances (4191)"}</th>
        <th style={{padding:"0.5rem",textAlign:"right"}}>{fr?"Reste net à payer":"Net Payable"}</th>
        <th style={{padding:"0.5rem"}}>{fr?"Statut Quitus 4111":"4111 Clearance Status"}</th>
        <th style={{padding:"0.5rem"}}>{fr?"Actions Quitus & Aperçu":"Clearance & Preview Actions"}</th>
       </tr>
      </thead>
      <tbody>
       {rows.map(r=>{
        const aid=String(r.accountId??"");
        const pid=rowPatientId(r);
        const pname=(pid?resolvePatientName(pid):null)||(typeof r.patientName==="string"?r.patientName:"Patient");
        const wip=Number(r.unbilledWipMinor??0);
        const billed=Number(r.billedDueMinor??0);
        const debt=Number(r.outstandingDebtMinor??wip+billed);
        const adv=Number(r.depositsHeldMinor??0);
        const net=Number(r.netPayableMinor??0);
        // Only the billing service decides that an account is settled; a missing figure is never read as "cleared".
        // The state is the answer the ward gets before it frees the bed (paid, insured, credit, exemption or released by management).
        const status=dischargeStatus(r,ctx.lang);
        const cleared=status?status.done:r.cleared===true;
        const bd=(r.chargeBreakdown&&typeof r.chargeBreakdown==="object")?(r.chargeBreakdown as Record<string,number>):{};
        return <tr key={aid} style={{borderBottom:"1px solid var(--border-subtle, #f1f5f9)"}}>
         <td style={{padding:"0.55rem 0.5rem"}}><strong>{pname}</strong></td>
         <td style={{padding:"0.55rem 0.5rem"}}>{r.bedCode?<BedMark/>:null}{[r.wardCode,r.bedCode].filter(Boolean).join(" · ")||"—"}</td>
         <td style={{padding:"0.55rem 0.5rem",textAlign:"right"}}>
          <div>{fmt(wip,r.currency)}</div>
          <small style={{opacity:0.75,fontSize:"0.75rem"}}>
           {fr?"Lit":"Bed"}: {fmt(bd.BED_DAY??0,r.currency)} · eMAR: {fmt(bd.EMAR_DOSE??0,r.currency)} · {fr?"Labo":"Lab"}: {fmt(bd.LAB_TEST??0,r.currency)}
          </small>
         </td>
         <td style={{padding:"0.55rem 0.5rem",textAlign:"right"}}>{fmt(billed,r.currency)}</td>
         <td style={{padding:"0.55rem 0.5rem",textAlign:"right"}}><strong>{fmt(debt,r.currency)}</strong></td>
         <td style={{padding:"0.55rem 0.5rem",textAlign:"right"}}>{fmt(adv,r.currency)}</td>
         <td style={{padding:"0.55rem 0.5rem",textAlign:"right"}}><strong>{fmt(net,r.currency)}</strong></td>
         <td style={{padding:"0.55rem 0.5rem"}}>
          <Badge tone={cleared?"good":"warning"}>
           {status?status.text:cleared?(fr?"4111 Soldé — Prêt sortie":"4111 Settled — Cleared"):(fr?"4111 Non soldé":"4111 Settlement Required")}
          </Badge>
         </td>
         <td style={{padding:"0.55rem 0.5rem"}}>
          <div className={styles.rowActions}>
           <button
            type="button"
            className={styles.chipAction}
            disabled={busyKey!==null}
            onClick={()=>void runPreview(r)}
            data-preview-summary={aid}
           >
            <FileText size={14} aria-hidden="true"/>
            {busyKey==="prev-"+aid?(fr?"Génération…":"Generating…"):(fr?"Aperçu récapitulatif":"Preview Summary")}
           </button>
           {cleared?(
            <button
             type="button"
             className={styles.chipPrimary}
             disabled={busyKey!==null}
             onClick={()=>void runDischargeReceipt(r)}
             data-discharge-receipt={aid}
            >
             <FileCheck size={14} aria-hidden="true"/>
             {busyKey==="rcp-"+aid?(fr?"Signature…":"Signing…"):(fr?"Reçu final de sortie (QR)":"Issue Signed Discharge Receipt")}
            </button>
           ):wip>0?(
            <button
             type="button"
             className={styles.chipUrgent}
             disabled={busyKey!==null}
             onClick={()=>void runInterimBill(r)}
            >
             {busyKey==="bill-"+aid?(fr?"Facturation…":"Billing…"):(fr?"Facturer 4181 → 4111":"Bill 4181 → 4111")}
            </button>
           ):cashierHref?(
            <Link
             className={styles.chipPrimary}
             href={cashierHref}
             onClick={(e:MouseEvent<HTMLAnchorElement>)=>{if(pid&&isEncounterNavigation(e))setPatientHandoff(pid);workspaceNavigationIntent(e,cashierHref);}}
            >
             {fr?"Encaisser solde 4111":"Settle 4111 balance"}<ArrowRight aria-hidden="true"/>
            </Link>
           ):null}
          </div>
         </td>
        </tr>;
       })}
      </tbody>
     </table>
    </div>
   )}
  </Panel>
 </section>;
}

/** Presentation only: everything shown comes from the loaded source states. */
export function OfficeDashboardView({board,statuses,workArea,loaded,at,lang,connected,refresh,who,job,staffId}:{board:Board;statuses:ShellState["statuses"];workArea?:string;loaded:Loaded;at:Date|null;lang:Lang;connected:boolean;refresh:()=>void;who?:ReceptionWho;job?:FinanceJob|null;staffId?:string|null}){
 useFacilityProfile();
 // A reception desk page (?desk=queue, points, ...) carries its own visible title (Head h1): the hidden "My work" title is the home's only.
 const deskParams=useSearchParams();
 const deskPage=(RECEPTION_VIEWS as readonly string[]).includes(deskParams?.get("desk")??"");
 const ctx:OfficeCtx={lang,now:at??new Date(),digits:loaded.currencies?.phase==="ready"?configuredDigits(loaded.currencies.body):{},when:hospitalWhen};
 const t=OFFICE_TEXT[lang];
 // Page actions: RoleHome leaves out what the role menu already offers and keeps at most three.
 const actions:HomeAction[]=officeActions(board,statuses,workArea).flatMap((a:{screen:string;key?:string;query?:string;en:string;fr:string})=>{const base=route(a.screen);
  return base?[{key:a.key??a.screen,href:a.query?`${base}?${a.query}`:base,label:a[lang],icon:(MODULE_ICONS as Record<string,LucideIcon>)[a.screen.split("-")[0]]??ClipboardList}]:[];});
 const panels=board.panels.filter(x=>visible(x,board,statuses));
 // A figure that only counts a list shown on this page is left out: the list and its tab count already say it (a count appears once).
 const tiles=board.tiles.filter(x=>visible(x,board,statuses)&&!panels.some(p=>p.id===x.id));
 // One loading placeholder for the figures, not a spinner per tile.
 const tilesLoading=tiles.some(x=>itemState(x,loaded).phase==="loading");
 const visuals=(board.visuals??[]).filter(x=>visible(x,board,statuses));
 const lead=board.id==="management"||board.id==="sysadmin";
 const sideIds=SIDE_PANELS[board.id]??[];
 const main=panels.filter(p=>!sideIds.includes(p.id)),aside=panels.filter(p=>sideIds.includes(p.id));
 const [picked,setPicked]=useState<string|null>(null);
 const tabRefs=useRef<(HTMLButtonElement|null)[]>([]);
 const tab=main.some(p=>p.id===picked)?picked:main[0]?.id;
 const hasSide=aside.length>0||(!lead&&tiles.length>0);

 // Track newly arrived payment requests in real time on the Finance/Cashier dashboard.
 const seenPayIdsRef=useRef<Set<string>|null>(null);
 const [newPayIds,setNewPayIds]=useState<string[]>([]);
 const unpaidRows=useMemo(()=>{
  if(board.id!=="finance")return [] as Record<string,unknown>[];
  const src=loaded.unpaidQueue?.phase==="ready"?loaded.unpaidQueue.body:loaded.invoices?.phase==="ready"?loaded.invoices.body:null;
  if(!src||typeof src!=="object")return [];
  const raw=(src as {items?:unknown}).items;
  return Array.isArray(raw)?(raw as Record<string,unknown>[]):[];
 },[board.id,loaded]);
 useEffect(()=>{
  if(board.id!=="finance")return;
  const ready=loaded.unpaidQueue?.phase==="ready"||loaded.invoices?.phase==="ready";
  if(!ready)return;
  const current=new Set(unpaidRows.map(r=>String(r.rowId??r.invoiceId??"")).filter(Boolean));
  if(seenPayIdsRef.current===null){seenPayIdsRef.current=current;return;}
  const arrivals:string[]=[];
  for(const id of current){
   if(!seenPayIdsRef.current.has(id)){seenPayIdsRef.current.add(id);arrivals.push(id);}
  }
  setNewPayIds(prev=>{
   const active=prev.filter(id=>current.has(id));
   if(arrivals.length===0&&active.length===prev.length)return prev;
   return [...arrivals,...active.filter(id=>!arrivals.includes(id))];
  });
 },[board.id,loaded,unpaidRows]);
 const newPayItems=useMemo(()=>unpaidRows.filter(r=>newPayIds.includes(String(r.rowId??r.invoiceId??""))),[unpaidRows,newPayIds]);
 const queueHref=route("M19-S04");

 // Batch-resolve patient names across reception/finance panels when rows expose patient UUIDs.
 const patientIds=useMemo(()=>{
  if(board.id!=="reception"&&board.id!=="finance")return [] as string[];
  const ids:string[]=[];
  for(const p of panels){
   const st=itemState(p,loaded,{partial:p.from.length>1});
   if(st.phase!=="ready")continue;
   const rows=derive(p.rows,st.data,ctx) as Record<string,unknown>[]|null;
   if(!rows)continue;
   for(const r of rows.slice(0,40)){
    const pid=rowPatientId(r);
    if(pid)ids.push(pid);
   }
  }
  return ids;
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[board.id,loaded,lang]);
 const resolvePatientName=usePatientNames(patientIds);

 // Management and system administration lead with their figures; the other roles keep them beside the work lists.
 const figures=(place:"lead"|"side")=>tiles.length>0&&<section aria-labelledby="office-figures" className={styles.figures} data-place={place}><h2 id="office-figures" className={place==="lead"?styles.sub:styles.sideTitle}>{t.figures}</h2>
  {tilesLoading?<HomeSkeleton lang={lang} rows={2}/>:<TileList>{tiles.map(x=><Tile key={x.id} tile={x} loaded={loaded} ctx={ctx}/>)}</TileList>}</section>;
 const lists=<>
  {(main.length>0||hasSide)&&<div className={styles.board}><DashboardGrid>
    {main.length>0&&<div className={styles.queue} data-span={hasSide?8:12} data-office-queue data-tabbed={main.length>1||undefined}>
     {main.length>1&&<div className={styles.tabs} role="tablist" aria-label={t.lists}>{main.map((p,i)=>{const n=tabCount(p,loaded,ctx);const selected=p.id===tab;
      const move=(idx:number)=>{const next=main[idx];if(!next)return;setPicked(next.id);tabRefs.current[idx]?.focus();};
      return <button key={p.id} ref={el=>{tabRefs.current[i]=el;}} type="button" role="tab" id={`office-tab-${p.id}`} aria-selected={selected} aria-controls={`office-panel-tab-${p.id}`} tabIndex={selected?0:-1} onClick={()=>setPicked(p.id)} onKeyDown={e=>{
       if(e.key==="ArrowRight"){e.preventDefault();move((i+1)%main.length);}
       else if(e.key==="ArrowLeft"){e.preventDefault();move((i-1+main.length)%main.length);}
       else if(e.key==="Home"){e.preventDefault();move(0);}
       else if(e.key==="End"){e.preventDefault();move(main.length-1);}
      }}>{p.title[lang]}{n!==null&&<span> ({n})</span>}{board.id==="finance"&&p.id==="paymentQueue"&&newPayIds.length>0&&<span className={styles.tabAlertBadge}>+{newPayIds.length}</span>}</button>;})}</div>}
     {main.map(p=><div key={p.id} role={main.length>1?"tabpanel":undefined} id={main.length>1?`office-panel-tab-${p.id}`:undefined} aria-labelledby={main.length>1?`office-tab-${p.id}`:undefined} hidden={p.id!==tab}><OfficePanelView boardId={board.id} panel={p} loaded={loaded} ctx={ctx} index={panels.indexOf(p)} statuses={statuses} resolvePatientName={resolvePatientName}/></div>)}
    </div>}
    {hasSide&&<div className={styles.side} data-span={main.length>0?4:12}>
     {aside.map(p=><OfficePanelView key={p.id} boardId={board.id} panel={p} loaded={loaded} ctx={ctx} index={panels.indexOf(p)} statuses={statuses} resolvePatientName={resolvePatientName}/>)}
     {!lead&&figures("side")}
    </div>}
   </DashboardGrid></div>}
 </>;
 // Reception: the owner's approved drawing ("My work", 4-reception.html), and nothing else. The day's lists live on the drawn pages where the
 // work is done: the check-in queue and arrivals on Arrivals and Today's queue, the day's appointments and the waiting list on Appointments
 // (Calendar, Waiting list), provisional identities on Tasks ("Resolve provisional identities", to duplicate review).
 if(board.id==="reception")return <section className={styles.rxPage} aria-labelledby={deskPage?undefined:"my-work"} lang={lang} data-role-home data-office-dashboard={board.id}>
  {!deskPage&&<h1 id="my-work" className="visually-hidden">{HOME_TEXT[lang].title}</h1>}
  <ReceptionDesk lang={lang} arrivals={navigable(statuses?.M03)} statuses={statuses} loaded={loaded} now={ctx.now} who={who}/>
  {!connected&&<StateMessage kind="denied" message={t.notConnected}/>}
 </section>;
 const officeBody=!connected?<StateMessage kind="denied" message={t.notConnected}/>:<>
   {board.id==="finance"&&newPayItems.length>0&&<div role="status" aria-live="polite" className={styles.queueAlertBanner}>
    <div className={styles.queueAlertHead}>
     <BellRing className={styles.queueAlertIcon} size={20} aria-hidden="true"/>
     <div>
      <strong>{lang==="fr"?`${newPayItems.length} nouvelle(s) demande(s) de paiement en file`:`${newPayItems.length} new payment request${newPayItems.length===1?"":"s"} in queue`}</strong>
      <p className={styles.queueAlertMeta}>{newPayItems.slice(0,3).map(r=>{const pid=rowPatientId(r);const pname=(pid?resolvePatientName(pid):null)||(typeof r.patientName==="string"?r.patientName:"");return [pname,String(r.orderSummary??r.invoiceNumber??"")].filter(Boolean).join(" — ");}).join(" · ")}</p>
     </div>
    </div>
    <div className={styles.queueAlertActions}>
     {queueHref&&<Link className={styles.chipPrimary} href={queueHref} onClick={(e:MouseEvent<HTMLAnchorElement>)=>workspaceNavigationIntent(e,queueHref)}>{lang==="fr"?"Ouvrir la file caisse":"Open payment queue"}<ArrowRight aria-hidden="true"/></Link>}
     <button type="button" className={styles.chipAction} onClick={()=>setNewPayIds([])}><X aria-hidden="true"/>{lang==="fr"?"Marquer vu":"Mark seen"}</button>
    </div>
   </div>}
   <UrgentStrip board={board} loaded={loaded} ctx={ctx} statuses={statuses} refresh={refresh}/>
   {lead&&figures("lead")}
   {board.id==="finance"&&<DischargesWaiting lang={ctx.lang} digitsOf={c=>ctx.digits[c]} onReleased={refresh}/>}
   {board.id==="finance"&&<InsurerSharesToCheck lang={ctx.lang} digitsOf={c=>ctx.digits[c]}/>}
   {board.id==="finance"&&<FinanceDischargeClearance loaded={loaded} ctx={ctx} resolvePatientName={resolvePatientName} onRefresh={refresh}/>}
   {board.id==="finance"&&<section aria-label={lang==="fr"?"Atelier complet Caisse & Comptabilité SYSCOHADA":"Complete Cashier & SYSCOHADA Accounting Workbench"} data-office-billing-workbench style={{marginBlockEnd:"var(--space-5)"}}>
    <BillingWorkbench initial="S04" embed/>
   </section>}
   {visuals.length>0&&<section aria-labelledby="office-overview" className={styles.figures}><h2 id="office-overview" className={styles.sub}>{lang==="fr"?"Aperçu":"Overview"}</h2><DashboardGrid>{visuals.map(v=><VisualView key={v.id} visual={v} loaded={loaded} ctx={ctx}/>)}</DashboardGrid></section>}
   {lists}
  </>;
 // Cashier, billing officer, finance manager: the owner's drawn home only (1-cashier-billing-finance.html, "a total replacement"). What the billing
 // board showed below it lives on its own pages, reached from the drawn sidebar: the payment queue and its new-request alert on Cashier desk
 // (M19-S04, tab badge and banner), inpatient discharge clearance, interim bills and folios on Patient accounts (M19-S01 ?tab=folios), open
 // invoices and disputes on Invoices (M19-S03), refunds on Receipts & refunds (M19-S06), claims and prior permissions on Claims and
 // Cover & permission (M20), unknown-outcome payments on Cashier desk and Receipts. A profile with no drawn job keeps the billing board below.
 if(board.id==="finance"&&job)return <section className={styles.rxPage} aria-labelledby="my-work" lang={lang} data-role-home data-office-dashboard={board.id} data-finance-job={job}>
  <h1 id="my-work" className="visually-hidden">{HOME_TEXT[lang].title}</h1>
  <FinanceHome job={job} lang={lang} statuses={statuses} who={who} staffId={staffId} now={ctx.now}/>
 </section>;
 return <RoleHome lang={lang} now={ctx.now} role={board.title[lang]} note={at?t.asOf.replace("{t}",hospitalWhen(at.toISOString(),"time")):undefined} actions={connected?actions:[]} onRefresh={connected?refresh:undefined}
  attributes={{"data-office-dashboard":board.id}}>
  {officeBody}
 </RoleHome>;
}
