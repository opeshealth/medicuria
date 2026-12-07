"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {Activity,Ambulance,ArrowRight,BarChart3,BellRing,BookOpenCheck,Cpu,Download,FileSignature,Globe2,Lock,RefreshCw,ShieldAlert,Snowflake,UserCheck,UtensilsCrossed,WifiOff} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import catalog from "../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import styles from "./fallback-role-widgets.module.css";

type Lang="en"|"fr";
type Row=Record<string,unknown>;
type StatusFilter="all"|"urgent"|"pending"|"completed";

const routes=new Map(catalog.groups.flatMap(g=>g.modules.flatMap(m=>m.screens)).map(s=>[s.id,s.route]));
const routeOf=(screen:string)=>screen.startsWith("/")?screen:(routes.get(screen)??"/workforce");

type RoleWidgetConfig={
 area:string;
 icon:LucideIcon;
 title:{en:string;fr:string};
 subtitle:{en:string;fr:string};
 primaryScreen:string;
 primaryAction:{en:string;fr:string};
 secondaryScreen?:string;
 secondaryAction:{en:string;fr:string};
 tertiaryScreen?:string;
 tertiaryAction?:{en:string;fr:string};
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
  subtitle:{en:"Live patient transfers, ambulance dispatch requests, and urgent stretcher runs.",fr:"Transferts patients en cours, ambulances et brancardages urgents."},
  primaryScreen:"M25-S01",primaryAction:{en:"Open dispatch board",fr:"Ouvrir la régulation"},
  secondaryScreen:"M25-S02",secondaryAction:{en:"Log new trip",fr:"Créer un transport"},
  endpoint:"/api/operations/proxy/M25/items?limit=40",
  secondaryEndpoint:"/api/operations/proxy/M25/transport/board?limit=50",
  secondaryListKey:"vehicles",
  secondaryTitle:{en:"Fleet Vehicles & GPS Fix Freshness",fr:"Flotte de véhicules et fraîcheur GPS"},
  secondaryTarget:"M25-S01",
 },
 M26:{
  area:"M26",icon:UtensilsCrossed,mode:"dietetics",
  title:{en:"Kitchen & Ward Meal Tray Board",fr:"Tableau des plateaux-repas et régimes"},
  subtitle:{en:"Active therapeutic diet orders with NPO holds and food-allergy safety alerts.",fr:"Prescriptions diététiques actives avec mises à jeun (NPO) et alertes allergies."},
  primaryScreen:"M26-S01",primaryAction:{en:"Open nutrition orders",fr:"Ouvrir les régimes"},
  secondaryScreen:"M26-S02",secondaryAction:{en:"Submit diet order",fr:"Soumettre un régime"},
  tertiaryScreen:"M26-S03",tertiaryAction:{en:"Meal production",fr:"Production repas"},
  endpoint:"/api/nutrition/proxy/worklist",
  secondaryEndpoint:"/api/nutrition/proxy/batches?page=0&size=20",
  secondaryListKey:"items",
  secondaryTitle:{en:"Ward Meal Production Batches",fr:"Lots de production des repas par service"},
  secondaryTarget:"M26-S03",
 },
 M27:{
  area:"M27",icon:Snowflake,mode:"mortuary",
  title:{en:"Mortuary Bay Occupancy & Chain of Custody",fr:"Occupation des cases mortuaires et traçabilité"},
  subtitle:{en:"Cold-storage bay assignments, identity verification, and release readiness.",fr:"Occupation des cases réfrigérées, vérifications d’identité et autorisations de levée."},
  primaryScreen:"M27-S01",primaryAction:{en:"Open mortuary register",fr:"Ouvrir le registre"},
  secondaryScreen:"M27-S03",secondaryAction:{en:"Release & handover",fr:"Levée de corps"},
  endpoint:"/api/operations/proxy/M27/cases?limit=40",
  secondaryEndpoint:"/api/operations/proxy/M27/items?limit=40",
  secondaryListKey:"items",
  secondaryTitle:{en:"Custody Register & Document Evidence",fr:"Registre de garde et pièces justificatives"},
  secondaryTarget:"M27-S01",
 },
 M28:{
  area:"M28",icon:BarChart3,mode:"analytics",
  title:{en:"Hospital Operations Analytics & Reports",fr:"Analyses opérationnelles et rapports hospitaliers"},
  subtitle:{en:"Live KPI tiles, data source freshness watermarks, and scheduled operational reports.",fr:"Indicateurs clés en direct, fraîcheur des sources de données et rapports opérationnels."},
  primaryScreen:"M28-S01",primaryAction:{en:"Open analytics dashboard",fr:"Ouvrir le tableau de bord"},
  secondaryScreen:"M28-S04",secondaryAction:{en:"Report catalogue",fr:"Catalogue des rapports"},
  tertiaryScreen:"M28-S05",tertiaryAction:{en:"Exports & history",fr:"Exports et historique"},
  endpoint:"/api/analytics/proxy/dashboard",
  listKey:"tiles",
 },
 M34:{
  area:"M34",icon:ShieldAlert,mode:"audit",
  title:{en:"Audit Investigation Timeline",fr:"Chronologie d’investigation d’audit"},
  subtitle:{en:"Recent break-glass accesses, high-sensitivity queries, and tamper-evident chain checks.",fr:"Accès bris de glace récents, consultations sensibles et intégrité de la chaîne."},
  primaryScreen:"M34-S01",primaryAction:{en:"Open audit search",fr:"Ouvrir la recherche d’audit"},
  secondaryScreen:"M34-S02",secondaryAction:{en:"Break-glass reviews",fr:"Revues bris de glace"},
  tertiaryScreen:"M34-S04",tertiaryAction:{en:"Audit exports",fr:"Exports d’audit"},
  endpoint:"/api/audit/proxy/events?limit=40",
  secondaryEndpoint:"/api/audit/proxy/exports",
  secondaryTitle:{en:"Signed Audit Export Requests",fr:"Demandes d’exports d’audit signés"},
  secondaryTarget:"M34-S04",
 },
 M37:{
  area:"M37",icon:BellRing,mode:"notifications",
  title:{en:"Notification Delivery & Escalation Queue",fr:"File des notifications et escalades"},
  subtitle:{en:"Queued messages, pending staff acknowledgements, delivery retries, and dead-letter escalations.",fr:"Messages en file, accusés de réception attendus, relances et escalades."},
  primaryScreen:"M37-S01",primaryAction:{en:"Open notification inbox",fr:"Ouvrir la boîte de notifications"},
  secondaryScreen:"M37-S04",secondaryAction:{en:"Failures & escalation",fr:"Échecs et escalades"},
  tertiaryScreen:"M37-S03",tertiaryAction:{en:"Templates & routing",fr:"Modèles et routage"},
  endpoint:"/api/operations/proxy/connectors/M37/queue?limit=40",
  secondaryEndpoint:"/api/operations/proxy/connectors/M37/inbox",
  secondaryTitle:{en:"On-Duty Staff Alerts",fr:"Alertes personnelles de garde"},
  secondaryTarget:"M37-S01",
 },
 programmes:{
  area:"programmes",icon:Globe2,mode:"programmes",
  title:{en:"Public Health Surveillance & Programme Operations",fr:"Surveillance de santé publique et programmes"},
  subtitle:{en:"Notifiable disease alerts, UHC coverage cohorts, and programme financing progress.",fr:"Alertes maladies à déclaration obligatoire, cohortes CSU et suivi financier."},
  primaryScreen:"/workforce/programmes/sur",primaryAction:{en:"Open surveillance workspace",fr:"Ouvrir la surveillance"},
  secondaryScreen:"/workforce/programmes/uhc",secondaryAction:{en:"Coverage & UHC",fr:"Couverture CSU"},
  tertiaryScreen:"/workforce/programmes/fin",tertiaryAction:{en:"Programme finance",fr:"Financement"},
  endpoint:"/api/programmes/proxy/sur/signals?status=OPEN&page=0&size=25",
  secondaryEndpoint:"/api/programmes/proxy/uhc/applications?status=SUBMITTED",
  secondaryTitle:{en:"UHC Coverage Applications Awaiting Review",fr:"Demandes de couverture CSU à examiner"},
  secondaryTarget:"/workforce/programmes/uhc",
 },
 M18:{
  area:"M18",icon:UserCheck,mode:"portal",
  title:{en:"Patient Portal Onboarding & Verification Console",fr:"Console d’activation et vérification portail patient"},
  subtitle:{en:"Pending portal invitations, in-person identity verifications, and proxy access grants.",fr:"Invitations en attente, vérifications d’identité au guichet et mandataires."},
  primaryScreen:"M18-S07",primaryAction:{en:"Manage proxy & portal access",fr:"Gérer les accès et procurations"},
  secondaryScreen:"M01-S01",secondaryAction:{en:"Patient directory",fr:"Répertoire patients"},
  endpoint:"/api/m18/proxy/accounts",
  secondaryEndpoint:"/api/m18/proxy/proxy-grants?limit=50",
  secondaryTitle:{en:"Proxy Access Grants & Verifications",fr:"Procurations et vérifications d’accès"},
  secondaryTarget:"M18-S07",
 },
 M30:{
  area:"M30",icon:BookOpenCheck,mode:"content",
  title:{en:"Clinical Content & Formulary Governance Queue",fr:"File de gouvernance clinique et formulaire"},
  subtitle:{en:"Pending formulary entries, lab panels, and clinical guideline approvals.",fr:"Entrées formulaire en attente, bilans biologiques et protocoles à approuver."},
  primaryScreen:"M30-S01",primaryAction:{en:"Open content catalogue",fr:"Ouvrir le catalogue"},
  secondaryScreen:"M30-S04",secondaryAction:{en:"Pending approvals",fr:"Approbations en attente"},
  endpoint:"/api/content/proxy/formulary?size=30",
  secondaryEndpoint:"/api/content/proxy/code-systems?size=20",
  secondaryTitle:{en:"Governed Clinical Code Systems",fr:"Systèmes de codification clinique"},
  secondaryTarget:"M30-S01",
 },
 M31:{
  area:"M31",icon:FileSignature,mode:"documents",
  title:{en:"Hospital Documents & Signing Queue",fr:"File des documents et signatures hospitalières"},
  subtitle:{en:"Pending clinical certificates, printable forms, and counter-signature requests.",fr:"Certificats en attente, formulaires imprimables et demandes de contre-signature."},
  primaryScreen:"M31-S01",primaryAction:{en:"Open document library",fr:"Ouvrir les documents"},
  secondaryScreen:"M31-S05",secondaryAction:{en:"Signing queue",fr:"File de signature"},
  endpoint:"/api/operations/proxy/M31/items?limit=30",
  secondaryEndpoint:"/api/operations/proxy/M31/print-branding",
  secondaryTitle:{en:"Hospital Print Branding & Template Governance",fr:"En-tête d’impression et gouvernance documentaire"},
  secondaryTarget:"M31-S01",
 },
 M32:{
  area:"M32",icon:Lock,mode:"privacy",
  title:{en:"Privacy, Consent & Access Rights Desk",fr:"Guichet confidentialité, consentements et droits"},
  subtitle:{en:"Patient consent changes, data-subject access requests, and breach review queue.",fr:"Consentements patients, demandes d’accès aux données et incidents de confidentialité."},
  primaryScreen:"M32-S01",primaryAction:{en:"Open privacy workspace",fr:"Ouvrir la confidentialité"},
  secondaryScreen:"M32-S03",secondaryAction:{en:"Rights requests",fr:"Demandes de droits"},
  endpoint:"/api/privacy/proxy/cases?limit=30",
  secondaryEndpoint:"/api/privacy/proxy/legal-holds?limit=25",
  secondaryTitle:{en:"Active Legal Holds",fr:"Gels juridiques actifs"},
  secondaryTarget:"M32-S05",
 },
 M35:{
  area:"M35",icon:Activity,mode:"integrations",
  title:{en:"Connected Systems & Integration Health Board",fr:"Santé des systèmes connectés et intégrations"},
  subtitle:{en:"HL7/FHIR endpoints, dead-letter queue volume, and message delivery status.",fr:"Connecteurs HL7/FHIR, file de messages en erreur et état des échanges."},
  primaryScreen:"M35-S01",primaryAction:{en:"Open integration monitor",fr:"Ouvrir les intégrations"},
  secondaryScreen:"M35-S04",secondaryAction:{en:"Failed deliveries",fr:"Messages en erreur"},
  endpoint:"/api/integrations/proxy/messages?limit=30",
  secondaryEndpoint:"/api/integrations/proxy/partners?limit=30",
  secondaryTitle:{en:"Registered Integration Partners",fr:"Partenaires d’intégration enregistrés"},
  secondaryTarget:"M35-S01",
 },
 M36:{
  area:"M36",icon:Cpu,mode:"devices",
  title:{en:"Medical Device & Calibration Verification Queue",fr:"File des dispositifs médicaux et étalonnages"},
  subtitle:{en:"Connected bedside monitors, telemetry gateways, and pending calibration checks.",fr:"Moniteurs connectés, passerelles de télémétrie et vérifications d’étalonnage."},
  primaryScreen:"M36-S01",primaryAction:{en:"Open device registry",fr:"Ouvrir les dispositifs"},
  secondaryScreen:"M36-S04",secondaryAction:{en:"Calibration & alerts",fr:"Étalonnages et alertes"},
  endpoint:"/api/m36/proxy/devices?limit=30",
 },
 M38:{
  area:"M38",icon:WifiOff,mode:"offline",
  title:{en:"Offline Edge Sync & Conflict Resolution Queue",fr:"Synchronisation hors ligne et résolution de conflits"},
  subtitle:{en:"Queued edge transactions, conflict flags, and device transfer checkpoints.",fr:"Transactions locales en attente, conflits à arbitrer et transferts d’appareils."},
  primaryScreen:"M38-S01",primaryAction:{en:"Open offline status",fr:"Ouvrir l’état hors ligne"},
  secondaryScreen:"M38-S03",secondaryAction:{en:"Resolve conflicts",fr:"Résoudre les conflits"},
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
 if(obj.branding&&typeof obj.branding==="object")return [{id:"branding",title:String((obj.branding as Row).facilityName??(obj.branding as Row).headerLine??"Facility Print Branding"),status:((obj.branding as Row).enabled===false?"DISABLED":"ACTIVE"),...(obj.branding as Row)}];
 return [];
}

function csvCell(v:unknown):string{
 const s=v===null||v===undefined?"":typeof v==="object"?JSON.stringify(v):String(v);
 return `"${s.replaceAll('"','""')}"`;
}

function str(v:unknown):string{
 if(v===null||v===undefined||v==="")return "—";
 return String(v);
}

function formatWhen(v:unknown,lang:Lang):string{
 if(!v)return "—";
 const ts=Date.parse(String(v));
 if(!Number.isFinite(ts))return String(v);
 return new Intl.DateTimeFormat(lang==="fr"?"fr-FR":"en-GB",{day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}).format(ts);
}

function isUrgentRow(r:Row):boolean{
 if(r.stale===true)return true;
 const s=String(r.priority??r.severity??r.urgency??r.state??r.status??(r.fields as Row|undefined)?.priority??"").toUpperCase();
 return /URGENT|STAT|EMERGENCY|CRITICAL|HIGH|CONFLICT|FAILED|DEAD_LETTERED|ESCALATED|BREAK_GLASS|NPO|ALLERGY|OVERDUE|SUPPRESSED/.test(s);
}

function isPendingRow(r:Row):boolean{
 const s=String(r.status??r.state??"").toUpperCase();
 return /OPEN|PENDING|REQUESTED|SUBMITTED|DRAFT|QUEUED|RETRYING|SENT|DISPATCHED|IN_PROGRESS|ACTIVE|OCCUPIED|INCOMPLETE/.test(s);
}

function rowTargetHref(config:RoleWidgetConfig,row:Row):string{
 const st=String(row.state??row.status??"").toUpperCase();
 if(config.mode==="notifications"){
  if(/FAILED|RETRYING|ESCALATED|DEAD_LETTERED/.test(st))return routeOf("M37-S04");
  return routeOf("M37-S02");
 }
 if(config.mode==="analytics"){
  if(String(row.domain??"").toUpperCase()==="FINANCIAL")return routeOf("M28-S03");
  if(String(row.domain??"").toUpperCase()==="CLINICAL")return routeOf("M28-S02");
  return routeOf("M28-S01");
 }
 if(config.mode==="documents"&&/SIGN|PENDING|DRAFT/.test(st))return routeOf("M31-S05");
 if(config.mode==="offline"&&/CONFLICT|FAILED/.test(st))return routeOf("M38-S03");
 if(config.mode==="content"&&/SUBMITTED|DRAFT|PENDING/.test(st))return routeOf("M30-S04");
 if(config.mode==="audit"&&/BREAK_GLASS|ESCALATED/.test(st))return routeOf("M34-S02");
 return routeOf(config.primaryScreen);
}

export function hasFallbackRoleWidget(workArea?:string):boolean{
 return !!workArea&&Object.hasOwn(ROLE_CONFIGS,workArea);
}

export function FallbackRoleWidgets({workArea,state,lang}:{workArea?:string;state:ShellState;lang:Lang}){
 const config=workArea?ROLE_CONFIGS[workArea]:undefined;
 const [rows,setRows]=useState<Row[]>([]);
 const [secondaryRows,setSecondaryRows]=useState<Row[]>([]);
 const [secondaryPhase,setSecondaryPhase]=useState<"idle"|"ready"|"denied"|"unavailable">("idle");
 const [freshness,setFreshness]=useState<Row[]>([]);
 const [phase,setPhase]=useState<"loading"|"ready"|"unavailable"|"denied">("loading");
 const [search,setSearch]=useState("");
 const [filter,setFilter]=useState<StatusFilter>("all");
 const [expanded,setExpanded]=useState(false);
 const [tick,setTick]=useState(0);

 useEffect(()=>{
  if(!config)return;
  const ctrl=new AbortController();
  setPhase("loading");
  setSecondaryPhase("idle");
  void (async()=>{
   try{
    const reqs:[Promise<Response>,Promise<Response>|null]=[
     fetch(config.endpoint,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:ctrl.signal}),
     config.secondaryEndpoint?fetch(config.secondaryEndpoint,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:ctrl.signal}):null,
    ];
    const [primarySettled,secSettled]=await Promise.allSettled(reqs);
    if(ctrl.signal.aborted)return;
    if(primarySettled.status==="rejected"){setRows([]);setFreshness([]);setSecondaryRows([]);setPhase("unavailable");return;}
    const res=primarySettled.value;
    if(res.status===403||res.status===404){setRows([]);setFreshness([]);setSecondaryRows([]);setPhase("denied");return;}
    if(!res.ok){setRows([]);setFreshness([]);setSecondaryRows([]);setPhase("unavailable");return;}
    const body=await res.json().catch(()=>null);
    if(ctrl.signal.aborted)return;
    setRows(extractRows(body,config.listKey));
    const fr=body&&typeof body==="object"&&Array.isArray((body as Record<string,unknown>).freshness)?((body as Record<string,unknown>).freshness as Row[]):[];
    setFreshness(fr);
    setPhase("ready");

    if(secSettled&&secSettled.status==="fulfilled"&&secSettled.value){
     const sres=secSettled.value;
     if(sres.status===401||sres.status===403||sres.status===404){setSecondaryRows([]);setSecondaryPhase("denied");}
     else if(!sres.ok){setSecondaryRows([]);setSecondaryPhase("unavailable");}
     else{
      const sbody=await sres.json().catch(()=>null);
      if(!ctrl.signal.aborted){setSecondaryRows(extractRows(sbody,config.secondaryListKey));setSecondaryPhase("ready");}
     }
    }else if(config.secondaryEndpoint){
     setSecondaryRows([]);setSecondaryPhase("unavailable");
    }
   }catch{
    if(!ctrl.signal.aborted){setRows([]);setFreshness([]);setSecondaryRows([]);setPhase("unavailable");}
   }
  })();
  return ()=>ctrl.abort();
 },[config,state.scopeKey,state.user,state.facility,tick]);

 const urgentCount=useMemo(()=>rows.filter(isUrgentRow).length,[rows]);
 const pendingCount=useMemo(()=>rows.filter(isPendingRow).length,[rows]);
 const completedCount=useMemo(()=>Math.max(0,rows.length-pendingCount),[rows,pendingCount]);

 const statusBreakdown=useMemo(()=>{
  const counts=new Map<string,number>();
  for(const r of rows){
   const fields=(r.fields&&typeof r.fields==="object"?r.fields:{}) as Row;
   const st=String(r.status??r.state??fields.status??"OPEN").toUpperCase();
   counts.set(st,(counts.get(st)??0)+1);
  }
  return [...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,6);
 },[rows]);

 const filtered=useMemo(()=>{
  const q=search.trim().toLowerCase();
  return rows.filter(r=>{
   if(filter==="urgent"&&!isUrgentRow(r))return false;
   if(filter==="pending"&&!isPendingRow(r))return false;
   if(filter==="completed"&&isPendingRow(r))return false;
   if(!q)return true;
   return JSON.stringify(r).toLowerCase().includes(q);
  });
 },[rows,search,filter]);

 if(!config)return null;
 const fr=lang==="fr";
 const Icon=config.icon;
 const primaryHref=routeOf(config.primaryScreen);
 const secondaryHref=config.secondaryScreen?routeOf(config.secondaryScreen):undefined;
 const tertiaryHref=config.tertiaryScreen?routeOf(config.tertiaryScreen):undefined;
 const secondaryFeedHref=config.secondaryTarget?routeOf(config.secondaryTarget):primaryHref;
 const shownRows=expanded?filtered:filtered.slice(0,10);

 function exportCsv(){
  if(typeof window==="undefined"||filtered.length===0)return;
  const header=["Reference","Status","Urgent","Updated"].map(csvCell).join(",");
  const lines=filtered.map((row,idx)=>{
   const fields=(row.fields&&typeof row.fields==="object"?row.fields:{}) as Row;
   const label=config?.mode==="analytics"
    ?str((fr?row.nameFr:row.nameEn)??row.metricKey??`#${idx+1}`)
    :str(row.title??row.reference??row.caseNumber??row.eventType??row.productDisplayEn??row.name??row.template_ref??fields.title??fields.dietOrder??fields.tripRef??row.item_id??row.id??`#${idx+1}`);
   const status=str(row.status??row.state??fields.status??"OPEN");
   const whenVal=row.computedAt??row.updatedAt??row.createdAt??row.created_at??row.occurredAt??row.requestedAt??fields.scheduledAt;
   return [label,status,isUrgentRow(row)?"YES":"NO",whenVal??""].map(csvCell).join(",");
  });
  const blob=new Blob(["\uFEFF"+[header,...lines].join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob);
  const a=document.createElement("a");
  a.href=url;
  a.download=`${config?.area??"worklist"}-${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
 }

 return <section className={styles.wrapper} aria-labelledby="fallback-role-heading" data-fallback-role-widget={config.area}>
  <div className={styles.header}>
   <div>
    <h3 id="fallback-role-heading"><Icon size={18} aria-hidden="true"/>{config.title[lang]}</h3>
    <p>{config.subtitle[lang]}</p>
   </div>
   <div className={styles.controls}>
    <button type="button" className={styles.refreshBtn} onClick={()=>setTick(t=>t+1)}>
     <RefreshCw size={16} aria-hidden="true"/>{fr?"Actualiser":"Refresh"}
    </button>
    {phase==="ready"&&filtered.length>0&&<button type="button" className={styles.refreshBtn} onClick={exportCsv}>
     <Download size={16} aria-hidden="true"/>{fr?"Exporter CSV":"Export CSV"}
    </button>}
    {tertiaryHref&&config.tertiaryAction&&<Link href={tertiaryHref} className={styles.refreshBtn} onClick={e=>workspaceNavigationIntent(e,tertiaryHref)}>
     {config.tertiaryAction[lang]}<ArrowRight size={16} aria-hidden="true"/>
    </Link>}
    {secondaryHref&&config.secondaryAction&&<Link href={secondaryHref} className={styles.refreshBtn} onClick={e=>workspaceNavigationIntent(e,secondaryHref)}>
     {config.secondaryAction[lang]}<ArrowRight size={16} aria-hidden="true"/>
    </Link>}
    <Link href={primaryHref} className={styles.primaryLink} onClick={e=>workspaceNavigationIntent(e,primaryHref)}>
     {config.primaryAction[lang]}<ArrowRight size={16} aria-hidden="true"/>
    </Link>
   </div>
  </div>

  <div className={styles.kpiRow}>
   <div className={styles.kpiCard}>
    <span className={styles.kpiLabel}>{config.mode==="analytics"?(fr?"Indicateurs actifs":"Active indicators"):(fr?"Dossiers chargés":"Active records")}</span>
    <span className={styles.kpiValue}>{phase==="ready"?rows.length:"—"}</span>
    <span className={styles.kpiHint}>{phase==="loading"?(fr?"Lecture en cours…":"Loading…"):phase==="ready"?(fr?"Synchronisé avec le service":"Synced from live service"):(fr?"Service en attente de données":"Service read unavailable")}</span>
   </div>
   <div className={styles.kpiCard} data-tone={urgentCount>0?"urgent":"good"}>
    <span className={styles.kpiLabel}>{config.mode==="dietetics"?(fr?"Alertes NPO / Allergies":"NPO / Allergy flags"):config.mode==="transport"?(fr?"Transports urgents":"Urgent dispatches"):config.mode==="analytics"?(fr?"Données anciennes / masquées":"Stale / Suppressed"):config.mode==="notifications"?(fr?"Échecs et escalades":"Failed / Escalated"):(fr?"Prioritaires / Alertes":"Urgent / Alerts")}</span>
    <span className={styles.kpiValue}>{phase==="ready"?urgentCount:"—"}</span>
    <span className={styles.kpiHint}>{urgentCount>0?(fr?"Action immédiate requise":"Immediate action required"):(fr?"Aucune alerte critique":"No critical alerts")}</span>
   </div>
   <div className={styles.kpiCard} data-tone={pendingCount>0?"warning":undefined}>
    <span className={styles.kpiLabel}>{config.mode==="analytics"?(fr?"Sources connectées":"Connected sources"):(fr?"En cours / À traiter":"Open / Pending")}</span>
    <span className={styles.kpiValue}>{phase==="ready"?(config.mode==="analytics"?freshness.length:pendingCount):"—"}</span>
    <span className={styles.kpiHint}>{config.mode==="analytics"?(fr?"Flux analytiques suivis":"Tracked telemetry feeds"):(fr?"File opérationnelle du jour":"Current shift queue")}</span>
   </div>
   <div className={styles.kpiCard}>
    <span className={styles.kpiLabel}>{config.mode==="analytics"?(fr?"Sources à jour":"Fresh sources"):config.secondaryEndpoint?(fr?"File secondaire":"Secondary feed"):(fr?"Clôturés / Vérifiés":"Completed / Verified")}</span>
    <span className={styles.kpiValue}>{phase==="ready"?(config.mode==="analytics"?freshness.filter(f=>!f.stale).length:config.secondaryEndpoint?(secondaryPhase==="ready"?secondaryRows.length:"—"):completedCount):"—"}</span>
    <span className={styles.kpiHint}>{config.secondaryEndpoint?(secondaryPhase==="ready"?(fr?"Flux associé synchronisé":"Linked queue synced"):(fr?"Accès restreint ou attente":"Scoped / awaiting read")):(fr?"Dans la fenêtre chargée":"Within loaded window")}</span>
   </div>
  </div>

  {phase==="ready"&&statusBreakdown.length>0&&<div className={styles.statusStrip} aria-label={fr?"Répartition par statut":"Status breakdown"}>
   {statusBreakdown.map(([st,count])=>(
    <span key={st} className={styles.statusChip}><span>{st}</span><strong>{count}</strong></span>
   ))}
  </div>}

  {config.mode==="mortuary"&&(()=>{
   const bayRows=rows.filter(r=>String(r.status??"").toUpperCase()!=="RELEASED");
   const bayCodes=[...new Set(bayRows.map(r=>String(r.bayCode??r.storageBay??(r.fields as Row|undefined)?.bayCode??"").trim()).filter(Boolean))];
   return <div className={styles.board}>
    <div className={styles.boardTop}>
     <h4>{fr?"Occupation des cases réfrigérées":"Cold-Storage Bay Occupancy"}</h4>
     <Link href={primaryHref} className={styles.rowAction} onClick={e=>workspaceNavigationIntent(e,primaryHref)}>
      {fr?"Gérer les cases":"Manage bays"}<ArrowRight size={16} aria-hidden="true"/>
     </Link>
    </div>
    {bayRows.length===0?<div className={styles.empty} role="status">{fr?"Aucune case réfrigérée occupée actuellement.":"No cold-storage bays currently occupied."}</div>:<div className={styles.bayGrid}>
     {(bayCodes.length?bayCodes:bayRows.map((r,i)=>String(r.caseNumber??r.reference??r.id??`Case ${i+1}`))).map((bayCode,i)=>{
      const occupant=bayCodes.length?bayRows.find(r=>String(r.bayCode??r.storageBay??(r.fields as Row|undefined)?.bayCode??"").trim()===bayCode):bayRows[i];
      const releasePending=occupant&&/READY|RELEASE|PENDING/.test(String(occupant.status??"").toUpperCase());
      return <div key={bayCode} className={styles.bayCard} data-occupied={!!occupant} data-alert={!!releasePending}>
       <div className={styles.bayTitle}>
        <span>{bayCode}</span>
        <span className={styles.badge} data-tone={occupant?(releasePending?"warning":"info"):"good"}>
         {occupant?(releasePending?(fr?"Levée prête":"Release ready"):(fr?"Occupée":"Occupied")):(fr?"Libre":"Available")}
        </span>
       </div>
       <div>{occupant?str(occupant.caseNumber??occupant.reference??occupant.id):(fr?"Disponible":"Available")}</div>
      </div>;
     })}
    </div>}
   </div>;
  })()}

  {config.mode==="analytics"&&phase==="ready"&&freshness.length>0&&<div className={styles.board}>
   <div className={styles.boardTop}>
    <h4>{fr?"Fraîcheur des flux de données":"Data Source Freshness Watermarks"}</h4>
    <Link href={routeOf("M28-S06")} className={styles.rowAction} onClick={e=>workspaceNavigationIntent(e,routeOf("M28-S06"))}>
     {fr?"Voir les sources":"View sources"}<ArrowRight size={16} aria-hidden="true"/>
    </Link>
   </div>
   <div className={styles.secondaryGrid}>
    {freshness.slice(0,8).map((src,i)=>(
     <div key={String(src.source??src.domain??i)} className={styles.secondaryCard}>
      <div className={styles.secondaryCardHead}>
       <span>{str(src.source??src.domain??src.name??`Source ${i+1}`)}</span>
       <span className={styles.badge} data-tone={src.stale?"urgent":"good"}>{src.stale?(fr?"Ancien":"Stale"):(fr?"À jour":"Fresh")}</span>
      </div>
      <div className={styles.secondaryMeta}>
       <span>{formatWhen(src.watermarkAt??src.refreshedAt??src.updatedAt,lang)}</span>
       <span>{src.rowCount!==undefined?`${src.rowCount} rows`:""}</span>
      </div>
     </div>
    ))}
   </div>
  </div>}

  {config.secondaryEndpoint&&secondaryPhase==="ready"&&<div className={styles.board}>
   <div className={styles.boardTop}>
    <h4>{config.secondaryTitle?.[lang]??(fr?"Flux opérationnel associé":"Linked Operational Queue")} ({secondaryRows.length})</h4>
    <Link href={secondaryFeedHref} className={styles.rowAction} onClick={e=>workspaceNavigationIntent(e,secondaryFeedHref)}>
     {fr?"Ouvrir le module":"Open workspace"}<ArrowRight size={16} aria-hidden="true"/>
    </Link>
   </div>
   {secondaryRows.length===0
    ?<div className={styles.empty} role="status">{fr?"Aucun élément en attente dans ce flux secondaire.":"No items waiting in this secondary feed."}</div>
    :<div className={styles.secondaryGrid}>
     {secondaryRows.slice(0,6).map((srow,idx)=>{
      const sfields=(srow.fields&&typeof srow.fields==="object"?srow.fields:{}) as Row;
      const sTitle=str(srow.plate??srow.vehicleCode??srow.wardCode??srow.title??srow.caseNumber??srow.partner_code??srow.code??srow.subject_ref??srow.relationship_code??srow.name??sfields.title??srow.id??`#${idx+1}`);
      const sStatus=str(srow.freshness??srow.status??srow.state??srow.mealStatus??sfields.status??"ACTIVE");
      const sUrgent=isUrgentRow(srow)||/STALE|NO_FIX|CONFLICT|HOLD|FAILED/.test(sStatus.toUpperCase());
      const sSub=srow.mealType?`${str(srow.mealType)} · ${str(srow.mealDate)}`:srow.gpsProvider?str(srow.gpsProvider):srow.reason?str(srow.reason):srow.partner_type?str(srow.partner_type):formatWhen(srow.updatedAt??srow.created_at??srow.createdAt??srow.lastSeenAt,lang);
      return <div key={String(srow.id??srow.plate??idx)} className={styles.secondaryCard}>
       <div className={styles.secondaryCardHead}>
        <span>{sTitle}</span>
        <span className={styles.badge} data-tone={sUrgent?"urgent":"info"}>{sStatus}</span>
       </div>
       <div className={styles.secondaryMeta}>
        <span>{sSub}</span>
        {srow.version!==undefined&&<span>v{String(srow.version)}</span>}
       </div>
      </div>;
     })}
    </div>}
  </div>}

  <div className={styles.board}>
   <div className={styles.boardTop}>
    <h4>
     {config.mode==="transport"?(fr?"Demandes de transport et ambulances":"Active Transport & Ambulance Queue")
      :config.mode==="dietetics"?(fr?"Ordres alimentaires par service (Alertes NPO / Allergies)":"Ward Diet Orders (NPO & Allergy Safety)")
      :config.mode==="analytics"?(fr?"Indicateurs hospitaliers et fraîcheur des données":"Hospital Indicators & Data Freshness")
      :config.mode==="notifications"?(fr?"File des notifications et accusés":"Notification Delivery & Acknowledgement Queue")
      :config.mode==="audit"?(fr?"Événements d’audit récents":"Recent Audit Events")
      :config.mode==="programmes"?(fr?"Alertes de surveillance et indicateurs":"Surveillance Alerts & Programme Records")
      :config.mode==="portal"?(fr?"Activations et vérifications en attente":"Pending Portal Onboarding & Verifications")
      :(fr?"File de travail opérationnelle":"Operational Worklist")}
    </h4>
    <div className={styles.filterGroup}>
     <div className={styles.filterTabs} role="group" aria-label={fr?"Filtrer par statut":"Filter by status"}>
      {([["all",fr?"Tous":"All",rows.length],["urgent",fr?"Alertes":"Alerts",urgentCount],["pending",fr?"En attente":"Pending",pendingCount],["completed",fr?"Clôturés":"Completed",completedCount]] as const).map(([key,lbl,cnt])=>(
       <button key={key} type="button" className={filter===key?styles.filterTabActive:styles.filterTab} aria-pressed={filter===key} onClick={()=>{setFilter(key);setExpanded(false);}}>
        {lbl} ({phase==="ready"?cnt:0})
       </button>
      ))}
     </div>
     <input
      type="search"
      className={styles.searchInput}
      value={search}
      onChange={e=>{setSearch(e.target.value);setExpanded(false);}}
      placeholder={fr?"Filtrer la file…":"Filter worklist…"}
      aria-label={fr?"Filtrer la file de travail":"Filter worklist"}
     />
    </div>
   </div>

   {phase==="loading"?<div className={styles.empty} role="status">{fr?"Chargement des données du service…":"Loading live workspace queue…"}</div>
    :phase==="denied"?<div className={styles.empty} role="status">{fr?"Accès restreint : ouvrez l’écran principal pour vérifier vos habilitations.":"Scoped access: open the primary screen to verify permissions."}</div>
    :phase==="unavailable"?<div className={styles.empty} role="alert">{fr?"Service temporairement indisponible : impossible de vérifier la file en direct. Ne supposez pas qu’elle est vide.":"Service temporarily unavailable: live queue could not be loaded. Do not assume zero pending items."}</div>
    :filtered.length===0?<div className={styles.empty} role="status">
      {rows.length===0
       ?(fr?"Aucun élément en attente pour cette garde. Utilisez les actions ci-dessus pour ouvrir le registre complet.":"No pending items in this shift queue. Use the actions above to open the full register.")
       :(fr?"Aucun résultat pour ce filtre.":"No items match your search filter.")}
     </div>
    :<>
     <div className={styles.tableWrap}>
      <table className={styles.table}>
       <caption className="visually-hidden">{config.title[lang]}</caption>
       <thead>
        <tr>
         <th scope="col">{config.mode==="analytics"?(fr?"Indicateur":"Indicator"):(fr?"Référence / Libellé":"Reference / Item")}</th>
         {config.mode==="analytics"&&<th scope="col">{fr?"Valeur":"Value"}</th>}
         {config.mode==="notifications"&&<th scope="col">{fr?"Canal":"Channel"}</th>}
         {config.mode==="dietetics"&&<th scope="col">{fr?"Sécurité NPO / Allergie":"NPO / Allergy Safety"}</th>}
         {config.mode==="transport"&&<th scope="col">{fr?"Origine → Destination":"Origin → Destination"}</th>}
         <th scope="col">{fr?"Statut":"Status"}</th>
         <th scope="col">{fr?"Horodatage":"Updated"}</th>
         <th scope="col">{fr?"Action":"Action"}</th>
        </tr>
       </thead>
       <tbody>
        {shownRows.map((row,idx)=>{
         const fields=(row.fields&&typeof row.fields==="object"?row.fields:{}) as Row;
         const label=config.mode==="analytics"
          ?str((fr?row.nameFr:row.nameEn)??row.metricKey??`#${idx+1}`)
          :str(row.title??row.reference??row.caseNumber??row.eventType??row.productDisplayEn??row.name??row.template_ref??fields.title??fields.dietOrder??fields.tripRef??row.item_id??row.id??`#${idx+1}`);
         const status=str(row.status??row.state??fields.status??"OPEN");
         const dietCode=String(fields.dietCode??fields.dietOrder??row.dietCode??row.diet??"").toUpperCase();
         const isNpo=fields.fasting===true||row.fasting===true||fields.npo===true||row.npo===true||/\b(NPO|FASTING|A_JEUN)\b/.test(dietCode);
         const allergyVal=fields.allergies??row.allergies??fields.foodAllergies??row.foodAllergies;
         const hasAllergy=Array.isArray(allergyVal)?allergyVal.length>0:Boolean(fields.hasAllergy??row.hasAllergy??(typeof allergyVal==="string"&&allergyVal.trim()&&!/^(NONE|NO_KNOWN|NKA|-|—)$/i.test(allergyVal.trim())));
         const origin=str(fields.origin??row.origin??fields.pickupWard??"");
         const dest=str(fields.destination??row.destination??fields.dropoffWard??"");
         const urgent=isUrgentRow(row);
         const whenVal=row.computedAt??row.updatedAt??row.createdAt??row.created_at??row.occurredAt??row.requestedAt??fields.scheduledAt;
         const targetHref=rowTargetHref(config,row);
         return <tr key={String(row.id??row.item_id??row.eventId??row.metricKey??idx)}>
          <td><strong>{label}</strong></td>
          {config.mode==="analytics"&&<td>{row.state==="SUPPRESSED"||row.state==="NO_DATA"?"—":`${str(row.value)}${row.unit?` ${row.unit}`:""}`}</td>}
          {config.mode==="notifications"&&<td>{str(row.channel)}</td>}
          {config.mode==="dietetics"&&<td>
           {isNpo?<span className={styles.npoBanner}>NPO / {fr?"À JEUN":"FASTING"}</span>
            :hasAllergy?<span className={styles.badge} data-tone="warning">{fr?"Allergie alimentaire":"Food allergy"}</span>
            :<span className={styles.badge} data-tone="good">{fr?"Standard vérifié":"Cleared"}</span>}
          </td>}
          {config.mode==="transport"&&<td>{origin!=="—"?`${origin} → ${dest}`:str(fields.vehicleType??row.mode??"—")}</td>}
          <td><span className={styles.badge} data-tone={urgent?"urgent":/APPROVED|DONE|COMPLETED|VERIFIED|OK|HEALTHY|ACKNOWLEDGED|DELIVERED/.test(status.toUpperCase())?"good":"info"}>{status}{row.stale===true?` · ${fr?"Ancien":"Stale"}`:""}</span></td>
          <td>{formatWhen(whenVal,lang)}</td>
          <td>
           <Link href={targetHref} className={styles.rowAction} onClick={e=>workspaceNavigationIntent(e,targetHref)}>
            {fr?"Ouvrir":"Open"}<ArrowRight size={16} aria-hidden="true"/>
           </Link>
          </td>
         </tr>;
        })}
       </tbody>
      </table>
     </div>
     {filtered.length>10&&(
      <div className={styles.expandBar}>
       <span>{fr?`${shownRows.length} sur ${filtered.length}`:`Showing ${shownRows.length} of ${filtered.length}`}</span>
       <button type="button" className={styles.refreshBtn} onClick={()=>setExpanded(v=>!v)}>
        {expanded?(fr?"Réduire (10)":"Show top 10"):(fr?`Tout afficher (${filtered.length})`:`Show all (${filtered.length})`)}
       </button>
      </div>
     )}
    </>}
  </div>
 </section>;
}
