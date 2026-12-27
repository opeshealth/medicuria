"use client";
/** Home page parts for a job without a drawn home: its main worklist and counts. A list the service refuses is shown as not permitted, not as empty. */
import {useEffect,useMemo,useState} from "react";
import {Activity,Ambulance,ArrowRight,BarChart3,BellRing,BookOpenCheck,ChevronsDownUp,ChevronsUpDown,Cpu,Download,FileSignature,FolderOpen,Globe2,Lock,ShieldAlert,Snowflake,UserCheck,UtensilsCrossed,WifiOff} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import {facilityToday,facilityZone} from "../../lib/facility-profile";
import catalog from "../../lib/app-shell/catalog.json";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import {codeLabel} from "../../lib/dashboards/doctor.mjs";
import {Badge,Button,DashboardGrid,Panel,PanelAction,PriorityList,StateMessage,WorklistTable,type Column,type PriorityItem,type StateProps} from "../dashboards/kit/Kit";
import {TabList,TabPanel,type TabItem} from "../dashboards/kit/Controls";
import {HomeFailed,HomeSkeleton} from "./RoleDashboard";
import styles from "./fallback-role-widgets.module.css";

type Lang="en"|"fr";
type Row=Record<string,unknown>;
type StatusFilter="all"|"urgent"|"pending"|"completed";
type Phase="loading"|"ready"|"unavailable"|"denied";

const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const routeOf=(screen:string)=>screen.startsWith("/")?screen:(routes.get(screen)??"/workforce");

/** The main worklist of a role home that has no dedicated dashboard: one list read, with an optional linked second list. */
type RoleWidgetConfig={
 area:string;
 icon:LucideIcon;
 title:{en:string;fr:string};
 primaryScreen:string;
 endpoint:string;
 listKey?:string;
 secondaryEndpoint?:string;
 secondaryListKey?:string;
 secondaryTitle?:{en:string;fr:string};
 secondaryTarget?:string;
 mode:"transport"|"dietetics"|"mortuary"|"analytics"|"audit"|"notifications"|"programmes"|"portal"|"content"|"documents"|"privacy"|"integrations"|"devices"|"offline";
};

const ROLE_CONFIGS:Record<string,RoleWidgetConfig>={
 M25:{
  area:"M25",icon:Ambulance,mode:"transport",
  title:{en:"Transport Dispatch Board",fr:"Tableau de régulation des transports"},
  primaryScreen:"M25-S01",
  endpoint:"/api/operations/proxy/M25/items?limit=40",
  secondaryEndpoint:"/api/operations/proxy/M25/transport/board?limit=50",
  secondaryListKey:"vehicles",
  secondaryTitle:{en:"Fleet Vehicles & GPS Fix Freshness",fr:"Flotte de véhicules et fraîcheur GPS"},
  secondaryTarget:"M25-S01",
 },
 M26:{
  area:"M26",icon:UtensilsCrossed,mode:"dietetics",
  title:{en:"Kitchen & Ward Meal Tray Board",fr:"Tableau des plateaux-repas et régimes"},
  primaryScreen:"M26-S01",
  endpoint:"/api/nutrition/proxy/worklist",
  secondaryEndpoint:"/api/nutrition/proxy/batches?page=0&size=20",
  secondaryListKey:"items",
  secondaryTitle:{en:"Ward Meal Production Batches",fr:"Lots de production des repas par service"},
  secondaryTarget:"M26-S03",
 },
 M27:{
  area:"M27",icon:Snowflake,mode:"mortuary",
  title:{en:"Mortuary Bay Occupancy & Chain of Custody",fr:"Occupation des cases mortuaires et traçabilité"},
  primaryScreen:"M27-S01",
  endpoint:"/api/operations/proxy/M27/cases?limit=40",
  secondaryEndpoint:"/api/operations/proxy/M27/registers?kind=MOVE&limit=40",
  secondaryTitle:{en:"Custody register",fr:"Registre de garde"},
  secondaryTarget:"M27-S01",
 },
 M28:{
  area:"M28",icon:BarChart3,mode:"analytics",
  title:{en:"Hospital Operations Analytics & Reports",fr:"Analyses opérationnelles et rapports hospitaliers"},
  primaryScreen:"M28-S01",
  endpoint:"/api/analytics/proxy/dashboard",
  listKey:"tiles",
 },
 M34:{
  area:"M34",icon:ShieldAlert,mode:"audit",
  title:{en:"Audit Investigation Timeline",fr:"Chronologie d’investigation d’audit"},
  primaryScreen:"M34-S01",
  endpoint:"/api/audit/proxy/events?limit=40",
  secondaryEndpoint:"/api/audit/proxy/exports",
  secondaryTitle:{en:"Signed Audit Export Requests",fr:"Demandes d’exports d’audit signés"},
  secondaryTarget:"M34-S04",
 },
 M37:{
  area:"M37",icon:BellRing,mode:"notifications",
  title:{en:"Notification Delivery & Escalation Queue",fr:"File des notifications et escalades"},
  primaryScreen:"M37-S01",
  endpoint:"/api/operations/proxy/connectors/M37/queue?limit=40",
  secondaryEndpoint:"/api/operations/proxy/connectors/M37/inbox",
  secondaryTitle:{en:"On-Duty Staff Alerts",fr:"Alertes personnelles de garde"},
  secondaryTarget:"M37-S01",
 },
 programmes:{
  area:"programmes",icon:Globe2,mode:"programmes",
  title:{en:"Public Health Surveillance & Programme Operations",fr:"Surveillance de santé publique et programmes"},
  primaryScreen:"/workforce/programmes/surveillance",
  endpoint:"/api/programmes/proxy/sur/signals?status=OPEN&page=0&size=25",
  secondaryEndpoint:"/api/programmes/proxy/uhc/applications?status=SUBMITTED",
  secondaryTitle:{en:"UHC Coverage Applications Awaiting Review",fr:"Demandes de couverture CSU à examiner"},
  secondaryTarget:"/workforce/programmes/universal-health-coverage",
 },
 M18:{
  area:"M18",icon:UserCheck,mode:"portal",
  title:{en:"Patient Portal Onboarding & Verification Console",fr:"Console d’activation et vérification portail patient"},
  primaryScreen:"M18-S07",
  endpoint:"/api/patient-portal/proxy/accounts",
  secondaryEndpoint:"/api/patient-portal/proxy/proxy-grants?limit=50",
  secondaryTitle:{en:"Proxy Access Grants & Verifications",fr:"Procurations et vérifications d’accès"},
  secondaryTarget:"M18-S07",
 },
 M30:{
  area:"M30",icon:BookOpenCheck,mode:"content",
  title:{en:"Clinical Content & Formulary Governance Queue",fr:"File de gouvernance clinique et formulaire"},
  primaryScreen:"M30-S01",
  endpoint:"/api/content/proxy/formulary?size=30",
  secondaryEndpoint:"/api/content/proxy/code-systems?size=20",
  secondaryTitle:{en:"Governed Clinical Code Systems",fr:"Systèmes de codification clinique"},
  secondaryTarget:"M30-S01",
 },
 M31:{
  area:"M31",icon:FileSignature,mode:"documents",
  title:{en:"Hospital Documents & Signing Queue",fr:"File des documents et signatures hospitalières"},
  primaryScreen:"M31-S01",
  endpoint:"/api/operations/proxy/M31/items?limit=30",
  secondaryEndpoint:"/api/operations/proxy/M31/print-branding",
  secondaryTitle:{en:"Hospital Print Branding & Template Governance",fr:"En-tête d’impression et gouvernance documentaire"},
  secondaryTarget:"M31-S01",
 },
 M32:{
  area:"M32",icon:Lock,mode:"privacy",
  title:{en:"Privacy, Consent & Access Rights Desk",fr:"Guichet confidentialité, consentements et droits"},
  primaryScreen:"M32-S01",
  endpoint:"/api/privacy/proxy/cases?limit=30",
  secondaryEndpoint:"/api/privacy/proxy/legal-holds?limit=25",
  secondaryTitle:{en:"Active Legal Holds",fr:"Gels juridiques actifs"},
  secondaryTarget:"M32-S05",
 },
 M35:{
  area:"M35",icon:Activity,mode:"integrations",
  title:{en:"Connected Systems & Integration Health Board",fr:"Santé des systèmes connectés et intégrations"},
  primaryScreen:"M35-S01",
  endpoint:"/api/integrations/proxy/messages?limit=30",
  secondaryEndpoint:"/api/integrations/proxy/partners?limit=30",
  secondaryTitle:{en:"Registered Integration Partners",fr:"Partenaires d’intégration enregistrés"},
  secondaryTarget:"M35-S01",
 },
 M36:{
  area:"M36",icon:Cpu,mode:"devices",
  title:{en:"Medical Device & Calibration Verification Queue",fr:"File des dispositifs médicaux et étalonnages"},
  primaryScreen:"M36-S01",
  endpoint:"/api/devices-and-gateways/proxy/devices?limit=30",
 },
 M38:{
  area:"M38",icon:WifiOff,mode:"offline",
  title:{en:"Work saved offline",fr:"Travail enregistré hors ligne"},
  primaryScreen:"M38-S01",
  endpoint:"/api/offline/proxy/commands?size=30",
  secondaryEndpoint:"/api/offline/proxy/conflicts?page=0&size=20",
  secondaryTitle:{en:"Pending Sync Conflicts",fr:"Conflits de synchronisation en attente"},
  secondaryTarget:"M38-S03",
 },
};

function extractRows(body:unknown,listKey?:string):Row[]{
 if(Array.isArray(body))return body as Row[];
 if(!body||typeof body!=="object")return [];
 const obj=body as Record<string,unknown>;
 if(listKey&&Array.isArray(obj[listKey]))return obj[listKey] as Row[];
 for(const key of ["items","rows","content","cases","events","alerts","endpoints","invitations","requests","records","tiles","vehicles","batches","results","data"]){
  if(Array.isArray(obj[key]))return obj[key] as Row[];
 }
 if(obj.branding&&typeof obj.branding==="object")return [{id:"branding",title:String((obj.branding as Row).facilityName??(obj.branding as Row).headerLine??""),status:((obj.branding as Row).enabled===false?"DISABLED":"ACTIVE"),...(obj.branding as Row)}];
 return [];
}
const csvCell=(v:unknown)=>`"${(v===null||v===undefined?"":String(v)).replaceAll('"','""')}"`;
const str=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
const fieldsOf=(r:Row)=>(r.fields&&typeof r.fields==="object"?r.fields:{}) as Row;
function formatWhen(v:unknown,lang:Lang):string{
 if(!v)return "—";
 const ts=Date.parse(String(v));
 if(!Number.isFinite(ts))return "—";
 return new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{timeZone:facilityZone()??undefined,day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(ts);
}
function isUrgentRow(r:Row):boolean{
 if(r.stale===true)return true;
 const s=String(r.priority??r.severity??r.urgency??r.state??r.status??fieldsOf(r).priority??"").toUpperCase();
 return /URGENT|STAT|EMERGENCY|CRITICAL|HIGH|CONFLICT|FAILED|DEAD_LETTERED|ESCALATED|BREAK_GLASS|NPO|ALLERGY|OVERDUE|SUPPRESSED/.test(s);
}
const isPendingRow=(r:Row)=>/OPEN|PENDING|REQUESTED|SUBMITTED|DRAFT|QUEUED|RETRYING|SENT|DISPATCHED|IN_PROGRESS|ACTIVE|OCCUPIED|INCOMPLETE/.test(String(r.status??r.state??"").toUpperCase());
const statusOf=(r:Row)=>String(r.status??r.state??fieldsOf(r).status??"OPEN");
const whenOf=(r:Row)=>r.computedAt??r.updatedAt??r.createdAt??r.created_at??r.occurredAt??r.requestedAt??fieldsOf(r).scheduledAt;
/** The words a row is known by; never an internal identifier (rule 3.6). */
function labelOf(config:RoleWidgetConfig,row:Row,lang:Lang):string{
 if(config.mode==="analytics")return str((lang==="fr"?row.nameFr:row.nameEn)??row.nameEn);
 const f=fieldsOf(row);
 return str(row.title??row.reference??row.caseNumber??row.eventType??row.productDisplayEn??row.name??row.template_ref??f.title??f.dietOrder??f.tripRef);
}
function rowTargetHref(config:RoleWidgetConfig,row:Row):string{
 const st=String(row.state??row.status??"").toUpperCase();
 if(config.mode==="notifications")return routeOf(/FAILED|RETRYING|ESCALATED|DEAD_LETTERED/.test(st)?"M37-S04":"M37-S02");
 if(config.mode==="analytics"){
  const domain=String(row.domain??"").toUpperCase();
  return routeOf(domain==="FINANCIAL"?"M28-S03":domain==="CLINICAL"?"M28-S02":"M28-S01");
 }
 if(config.mode==="documents"&&/SIGN|PENDING|DRAFT/.test(st))return routeOf("M31-S05");
 if(config.mode==="offline"&&/CONFLICT|FAILED/.test(st))return routeOf("M38-S03");
 if(config.mode==="content"&&/SUBMITTED|DRAFT|PENDING/.test(st))return routeOf("M30-S04");
 if(config.mode==="audit"&&/BREAK_GLASS|ESCALATED/.test(st))return routeOf("M34-S02");
 return routeOf(config.primaryScreen);
}
const DONE=/APPROVED|DONE|COMPLETED|VERIFIED|OK|HEALTHY|ACKNOWLEDGED|DELIVERED/;
const PAGE=10;
const TEXT={
 en:{open:"Open",openList:"Open list",all:"All",urgent:"Needs attention",pending:"Waiting",completed:"Done",filter:"Filter this list",search:"Search this list",empty:"Nothing waiting.",noMatch:"Nothing matches this filter.",denied:"Your role cannot view this list.",
  item:"Item",indicator:"Indicator",value:"Value",channel:"Channel",diet:"Fasting and allergy",route:"From → to",status:"Status",updated:"Updated",fasting:"Fasting",allergy:"Food allergy",cleared:"No restriction",allergyNotKnown:"Food allergy not known",stale:"Out of date",fresh:"Up to date",
  showAll:"Show all ({n})",showTop:"Show first {n}",shown:"{a} of {b}",csv:"Export CSV",bays:"Cold-storage bays",occupied:"Occupied",release:"Ready for release",sources:"Data sources",linked:"Related list"},
 fr:{open:"Ouvrir",openList:"Ouvrir la liste",all:"Tous",urgent:"À traiter",pending:"En attente",completed:"Terminés",filter:"Filtrer cette liste",search:"Rechercher dans cette liste",empty:"Rien en attente.",noMatch:"Aucun élément ne correspond à ce filtre.",denied:"Votre rôle ne permet pas de consulter cette liste.",
  item:"Élément",indicator:"Indicateur",value:"Valeur",channel:"Canal",diet:"Jeûne et allergie",route:"Origine → destination",status:"Statut",updated:"Mis à jour",fasting:"À jeun",allergy:"Allergie alimentaire",cleared:"Aucune restriction",allergyNotKnown:"Allergie alimentaire inconnue",stale:"Données anciennes",fresh:"À jour",
  showAll:"Tout afficher ({n})",showTop:"Afficher les {n} premiers",shown:"{a} sur {b}",csv:"Exporter en CSV",bays:"Cases réfrigérées",occupied:"Occupée",release:"Levée prête",sources:"Sources de données",linked:"Liste associée"},
} as const;

export function hasFallbackRoleWidget(workArea?:string):boolean{
 return !!workArea&&Object.hasOwn(ROLE_CONFIGS,workArea);
}

/** Main worklist (and its related list) of a role home without a dedicated dashboard. refreshKey restarts the reads from the home's Refresh. */
export function FallbackRoleWidgets({workArea,state,lang,refreshKey=0}:{workArea?:string;state:ShellState;lang:Lang;refreshKey?:number}){
 const config=workArea?ROLE_CONFIGS[workArea]:undefined;
 const [rows,setRows]=useState<Row[]>([]);
 const [phase,setPhase]=useState<Phase>("loading");
 const [secondaryRows,setSecondaryRows]=useState<Row[]>([]);
 const [secondaryPhase,setSecondaryPhase]=useState<Phase>("loading");
 const [freshness,setFreshness]=useState<Row[]>([]);
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState<StatusFilter>("all");
 const [expanded,setExpanded]=useState(false);
 const [retry,setRetry]=useState(0);

 useEffect(()=>{
  if(!config)return;
  const ctrl=new AbortController(),init:RequestInit={credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:ctrl.signal};
  const read=async(url:string,listKey:string|undefined,done:(phase:Phase,rows:Row[],body:unknown)=>void)=>{
   try{
    const res=await fetch(url,init);
    if(ctrl.signal.aborted)return;
    if(res.status===401||res.status===403||res.status===404)return done("denied",[],null);
    if(!res.ok)return done("unavailable",[],null);
    const body=await res.json().catch(()=>undefined);
    if(ctrl.signal.aborted)return;
    if(body===undefined)return done("unavailable",[],null);
    done("ready",extractRows(body,listKey),body);
   }catch{if(!ctrl.signal.aborted)done("unavailable",[],null);}
  };
  void read(config.endpoint,config.listKey,(p,r,body)=>{
   setPhase(p);setRows(r);
   const f=body&&typeof body==="object"?(body as Record<string,unknown>).freshness:null;
   setFreshness(Array.isArray(f)?f as Row[]:[]);
  });
  if(config.secondaryEndpoint)void read(config.secondaryEndpoint,config.secondaryListKey,(p,r)=>{setSecondaryPhase(p);setSecondaryRows(r);});
  return ()=>ctrl.abort();
 },[config,state.scopeKey,state.user,state.facility,refreshKey,retry]);

 const urgentCount=useMemo(()=>rows.filter(isUrgentRow).length,[rows]);
 const pendingCount=useMemo(()=>rows.filter(isPendingRow).length,[rows]);
 const filtered=useMemo(()=>{
  const q=search.trim().toLowerCase();
  return rows.filter(r=>{
   if(filter==="urgent"&&!isUrgentRow(r))return false;
   if(filter==="pending"&&!isPendingRow(r))return false;
   if(filter==="completed"&&isPendingRow(r))return false;
   return !q||(config?[labelOf(config,r,lang),codeLabel(statusOf(r),lang)]:[]).some(v=>v.toLowerCase().includes(q));
  });
 },[rows,search,filter,config,lang]);

 if(!config)return null;
 const t=TEXT[lang],again=()=>setRetry(n=>n+1);
 const shownRows=expanded?filtered:filtered.slice(0,PAGE);
 const tabs:TabItem<StatusFilter>[]=[{key:"all",label:t.all,count:rows.length},{key:"urgent",label:t.urgent,count:urgentCount,urgent:urgentCount>0},{key:"pending",label:t.pending,count:pendingCount},{key:"completed",label:t.completed,count:rows.length-pendingCount}];

 function exportCsv(){
  const header=[t.item,t.status,t.urgent,t.updated].map(csvCell).join(",");
  const lines=filtered.map(row=>[labelOf(config!,row,lang),codeLabel(statusOf(row),lang),isUrgentRow(row)?"1":"0",whenOf(row)??""].map(csvCell).join(","));
  const url=URL.createObjectURL(new Blob(["\uFEFF"+[header,...lines].join("\r\n")],{type:"text/csv;charset=utf-8"}));
  const a=document.createElement("a");
  a.href=url;a.download=`${routeOf(config!.primaryScreen).split("/").filter(Boolean).pop()}-${facilityToday()}.csv`;
  document.body.appendChild(a);a.click();a.remove();URL.revokeObjectURL(url);
 }

 const columns:Column<Row>[]=[
  {key:"item",label:config.mode==="analytics"?t.indicator:t.item,render:r=><strong>{labelOf(config,r,lang)}</strong>},
  ...(config.mode==="analytics"?[{key:"value",label:t.value,numeric:true,render:(r:Row)=>r.state==="SUPPRESSED"||r.state==="NO_DATA"?"—":`${str(r.value)}${r.unit?` ${r.unit}`:""}`}]:[]),
  ...(config.mode==="notifications"?[{key:"channel",label:t.channel,render:(r:Row)=>codeLabel(typeof r.channel==="string"?r.channel:null,lang)}]:[]),
  ...(config.mode==="dietetics"?[{key:"diet",label:t.diet,render:(r:Row)=>{
   const f=fieldsOf(r),diet=String(f.dietCode??f.dietOrder??r.dietCode??r.diet??"").toUpperCase();
   const fasting=f.fasting===true||r.fasting===true||f.npo===true||r.npo===true||/\b(NPO|FASTING|A_JEUN)\b/.test(diet);
   const al=f.allergies??r.allergies??f.foodAllergies??r.foodAllergies;
   const allergy=Array.isArray(al)?al.length>0:Boolean(f.hasAllergy??r.hasAllergy??(typeof al==="string"&&al.trim()&&!/^(NONE|NO_KNOWN|NKA|-|—)$/i.test(al.trim())));
   // A row that says nothing about allergies is not "no restriction": only an explicit answer may be green.
   const said=Array.isArray(al)||typeof al==="string"&&!!al.trim()||typeof (f.hasAllergy??r.hasAllergy)==="boolean";
   return fasting?<Badge tone="urgent">{t.fasting}</Badge>:allergy?<Badge tone="warning">{t.allergy}</Badge>:!said?<Badge tone="warning">{t.allergyNotKnown}</Badge>:<Badge tone="good">{t.cleared}</Badge>;
  }}]:[]),
  ...(config.mode==="transport"?[{key:"route",label:t.route,render:(r:Row)=>{const f=fieldsOf(r),from=str(f.origin??r.origin??f.pickupWard),to=str(f.destination??r.destination??f.dropoffWard);return from!=="—"?`${from} → ${to}`:"—";}}]:[]),
  {key:"status",label:t.status,render:r=>{const s=statusOf(r).toUpperCase();return <Badge tone={isUrgentRow(r)?"urgent":DONE.test(s)?"good":"info"}>{codeLabel(statusOf(r),lang)}{r.stale===true?" · "+t.stale:""}</Badge>;}},
  {key:"when",label:t.updated,render:r=>formatWhen(whenOf(r),lang)},
  {key:"open",label:t.open,render:r=><Button variant="open" icon={FolderOpen} href={rowTargetHref(config,r)}>{t.open}</Button>},
 ];

 // Secondary lists: each is one short list beside the main worklist, shown only when it could be read or failed (never when not permitted).
 const bays=config.mode==="mortuary"?rows.filter(r=>String(r.status??"").toUpperCase()!=="RELEASED"&&str(r.bayCode??r.storageBay??fieldsOf(r).bayCode)!=="—"):[];
 const bayItems:PriorityItem[]=bays.slice(0,12).map((r,i)=>{const release=/READY|RELEASE|PENDING/.test(String(r.status??"").toUpperCase());
  return {key:"bay"+i,title:str(r.bayCode??r.storageBay??fieldsOf(r).bayCode),meta:str(r.caseNumber??r.reference),badge:release?t.release:t.occupied,tone:release?"warning":"info"};});
 const sourceItems:PriorityItem[]=config.mode==="analytics"?freshness.slice(0,8).flatMap((s,i)=>{const name=s.source??s.domain??s.name;
  return typeof name==="string"?[{key:"src"+i,title:codeLabel(name,lang),meta:formatWhen(s.watermarkAt??s.refreshedAt??s.updatedAt,lang),badge:s.stale?t.stale:t.fresh,tone:s.stale?"urgent" as const:"good" as const}]:[];}):[];
 const linkedItems:PriorityItem[]=secondaryRows.slice(0,6).flatMap((r,i)=>{
  const f=fieldsOf(r),title=str(r.plate??r.vehicleCode??r.wardCode??r.title??r.caseNumber??r.recordRef??r.partner_code??r.code??r.name??f.title),status=String(r.freshness??r.status??r.state??r.mealStatus??f.status??"ACTIVE");
  if(title==="—")return [];
  const urgent=isUrgentRow(r)||/STALE|NO_FIX|CONFLICT|HOLD|FAILED/.test(status.toUpperCase());
  return [{key:"linked"+i,title,meta:r.mealType?`${codeLabel(String(r.mealType),lang)} · ${str(r.mealDate)}`:formatWhen(r.updatedAt??r.created_at??r.createdAt??r.lastSeenAt,lang),badge:codeLabel(status,lang),tone:urgent?"urgent" as const:"info" as const}];});
 const linked=!!config.secondaryEndpoint&&secondaryPhase!=="denied";
 const side=bayItems.length>0||sourceItems.length>0||linked;
 const quiet:StateProps={kind:"empty",message:t.empty};

 return <DashboardGrid>
  <Panel id="role-worklist" title={config.title[lang]} icon={config.icon} span={side?8:12} action={<PanelAction open href={routeOf(config.primaryScreen)}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>}>
   <div className={styles.list} data-fallback-role-widget={config.area} data-phase={phase}>
    {phase==="loading"?<HomeSkeleton lang={lang} rows={4}/>
     :phase==="unavailable"?<HomeFailed lang={lang} onRetry={again}/>
     :phase==="denied"?<StateMessage kind="denied" message={t.denied}/>
     :rows.length===0?<StateMessage {...quiet}/>
     :<>
      <div className={styles.toolbar}>
       <TabList tabs={tabs} active={filter} onChange={key=>{setFilter(key);setExpanded(false);}} label={t.filter} idPrefix="role-worklist"/>
       <input type="search" className={styles.search} value={search} onChange={e=>{setSearch(e.target.value);setExpanded(false);}} placeholder={t.search} aria-label={t.search}/>
      </div>
      <TabPanel idPrefix="role-worklist" tabKey={filter} active>
       <WorklistTable caption={config.title[lang]} columns={columns} rows={shownRows} rowKey={r=>String(rows.indexOf(r))} rowTone={r=>isUrgentRow(r)?"urgent":undefined}
        state={filtered.length===0?{kind:"empty",message:t.noMatch}:undefined}/>
      </TabPanel>
      {filtered.length>0&&<div className={styles.foot}>
       {filtered.length>PAGE&&<span>{t.shown.replace("{a}",String(shownRows.length)).replace("{b}",String(filtered.length))}</span>}
       {filtered.length>PAGE&&<button type="button" className={styles.button} onClick={()=>setExpanded(v=>!v)} aria-expanded={expanded}>
        {expanded?<ChevronsDownUp aria-hidden="true"/>:<ChevronsUpDown aria-hidden="true"/>}{(expanded?t.showTop.replace("{n}",String(PAGE)):t.showAll.replace("{n}",String(filtered.length)))}</button>}
       <button type="button" className={styles.button} onClick={exportCsv}><Download aria-hidden="true"/>{t.csv}</button>
      </div>}
     </>}
   </div>
  </Panel>
  {side&&<div className={styles.side} data-span={4}>
   {bayItems.length>0&&<Panel title={t.bays} span={12}><PriorityList label={t.bays} items={bayItems}/></Panel>}
   {sourceItems.length>0&&<Panel title={t.sources} span={12} action={<PanelAction open href={routeOf("M28-S04")}>{t.open}<ArrowRight aria-hidden="true"/></PanelAction>}><PriorityList label={t.sources} items={sourceItems}/></Panel>}
   {linked&&<Panel title={config.secondaryTitle?.[lang]??t.linked} span={12} action={<PanelAction open href={routeOf(config.secondaryTarget??config.primaryScreen)}>{t.openList}<ArrowRight aria-hidden="true"/></PanelAction>}>
    {secondaryPhase==="loading"?<HomeSkeleton lang={lang} rows={2}/>:secondaryPhase==="unavailable"?<HomeFailed lang={lang} onRetry={again}/>:<PriorityList label={config.secondaryTitle?.[lang]??t.linked} items={linkedItems} empty={quiet}/>}
   </Panel>}
  </div>}
 </DashboardGrid>;
}
