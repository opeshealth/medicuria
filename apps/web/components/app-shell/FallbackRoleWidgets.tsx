"use client";
import {useEffect,useMemo,useState} from "react";
import Link from "next/link";
import {Activity,Ambulance,ArrowRight,BookOpenCheck,Cpu,FileCheck2,FileSignature,Globe2,Lock,RefreshCw,ShieldAlert,Snowflake,UserCheck,UtensilsCrossed,WifiOff} from "lucide-react";
import type {LucideIcon} from "lucide-react";
import catalog from "../../lib/app-shell/catalog.json";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import type {ShellState} from "../../lib/app-shell/load-shell-state";
import styles from "./fallback-role-widgets.module.css";

type Lang="en"|"fr";
type Row=Record<string,unknown>;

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
 secondaryAction?:{en:string;fr:string};
 endpoint:string;
 listKey?:string;
 mode:"transport"|"dietetics"|"mortuary"|"audit"|"programmes"|"portal"|"content"|"documents"|"privacy"|"integrations"|"devices"|"offline";
};

const ROLE_CONFIGS:Record<string,RoleWidgetConfig>={
 M25:{
  area:"M25",icon:Ambulance,mode:"transport",
  title:{en:"Transport Dispatch Board",fr:"Tableau de régulation des transports"},
  subtitle:{en:"Live patient transfers, ambulance dispatch requests, and urgent stretcher runs.",fr:"Transferts patients en cours, ambulances et brancardages urgents."},
  primaryScreen:"M25-S01",primaryAction:{en:"Open dispatch board",fr:"Ouvrir la régulation"},
  secondaryScreen:"M25-S02",secondaryAction:{en:"Log new trip",fr:"Créer un transport"},
  endpoint:"/api/operations/proxy/M25/items?limit=40",
 },
 M26:{
  area:"M26",icon:UtensilsCrossed,mode:"dietetics",
  title:{en:"Kitchen & Ward Meal Tray Board",fr:"Tableau des plateaux-repas et régimes"},
  subtitle:{en:"Active therapeutic diet orders with NPO holds and food-allergy safety alerts.",fr:"Prescriptions diététiques actives avec mises à jeun (NPO) et alertes allergies."},
  primaryScreen:"M26-S01",primaryAction:{en:"Open nutrition orders",fr:"Ouvrir les régimes"},
  secondaryScreen:"M26-S02",secondaryAction:{en:"Meal tray distribution",fr:"Distribution plateaux"},
  endpoint:"/api/nutrition/proxy/worklist",
 },
 M27:{
  area:"M27",icon:Snowflake,mode:"mortuary",
  title:{en:"Mortuary Bay Occupancy & Chain of Custody",fr:"Occupation des cases mortuaires et traçabilité"},
  subtitle:{en:"Cold-storage bay assignments, identity verification, and release readiness.",fr:"Occupation des cases réfrigérées, vérifications d’identité et autorisations de levée."},
  primaryScreen:"M27-S01",primaryAction:{en:"Open mortuary register",fr:"Ouvrir le registre"},
  secondaryScreen:"M27-S03",secondaryAction:{en:"Release & handover",fr:"Levée de corps"},
  endpoint:"/api/operations/proxy/M27/cases?limit=40",
 },
 M34:{
  area:"M34",icon:ShieldAlert,mode:"audit",
  title:{en:"Audit Investigation Timeline",fr:"Chronologie d’investigation d’audit"},
  subtitle:{en:"Recent break-glass accesses, high-sensitivity queries, and tamper-evident chain checks.",fr:"Accès bris de glace récents, consultations sensibles et intégrité de la chaîne."},
  primaryScreen:"M34-S01",primaryAction:{en:"Open audit search",fr:"Ouvrir la recherche d’audit"},
  secondaryScreen:"M34-S02",secondaryAction:{en:"Break-glass reviews",fr:"Revues bris de glace"},
  endpoint:"/api/audit/proxy/events?limit=40",
 },
 programmes:{
  area:"programmes",icon:Globe2,mode:"programmes",
  title:{en:"Public Health Surveillance & Programme Operations",fr:"Surveillance de santé publique et programmes"},
  subtitle:{en:"Notifiable disease alerts, UHC coverage cohorts, and programme financing progress.",fr:"Alertes maladies à déclaration obligatoire, cohortes CSU et suivi financier."},
  primaryScreen:"/workforce/programmes/sur",primaryAction:{en:"Open surveillance workspace",fr:"Ouvrir la surveillance"},
  secondaryScreen:"/workforce/programmes/uhc",secondaryAction:{en:"Coverage & UHC",fr:"Couverture CSU"},
  endpoint:"/api/programmes/proxy/sur/signals?status=OPEN&page=0&size=25",
 },
 M18:{
  area:"M18",icon:UserCheck,mode:"portal",
  title:{en:"Patient Portal Onboarding & Verification Console",fr:"Console d’activation et vérification portail patient"},
  subtitle:{en:"Pending portal invitations, in-person identity verifications, and proxy access grants.",fr:"Invitations en attente, vérifications d’identité au guichet et mandataires."},
  primaryScreen:"M18-S07",primaryAction:{en:"Manage proxy & portal access",fr:"Gérer les accès et procurations"},
  secondaryScreen:"M01-S01",secondaryAction:{en:"Patient directory",fr:"Répertoire patients"},
  endpoint:"/api/m18/proxy/accounts",
 },
 M30:{
  area:"M30",icon:BookOpenCheck,mode:"content",
  title:{en:"Clinical Content & Formulary Governance Queue",fr:"File de gouvernance clinique et formulaire"},
  subtitle:{en:"Pending formulary entries, lab panels, and clinical guideline approvals.",fr:"Entrées formulaire en attente, bilans biologiques et protocoles à approuver."},
  primaryScreen:"M30-S01",primaryAction:{en:"Open content catalogue",fr:"Ouvrir le catalogue"},
  endpoint:"/api/content/proxy/formulary?size=30",
 },
 M31:{
  area:"M31",icon:FileSignature,mode:"documents",
  title:{en:"Hospital Documents & Signing Queue",fr:"File des documents et signatures hospitalières"},
  subtitle:{en:"Pending clinical certificates, printable forms, and counter-signature requests.",fr:"Certificats en attente, formulaires imprimables et demandes de contre-signature."},
  primaryScreen:"M31-S01",primaryAction:{en:"Open document library",fr:"Ouvrir les documents"},
  secondaryScreen:"M31-S05",secondaryAction:{en:"Signing queue",fr:"File de signature"},
  endpoint:"/api/operations/proxy/M31/items?limit=30",
 },
 M32:{
  area:"M32",icon:Lock,mode:"privacy",
  title:{en:"Privacy, Consent & Access Rights Desk",fr:"Guichet confidentialité, consentements et droits"},
  subtitle:{en:"Patient consent changes, data-subject access requests, and breach review queue.",fr:"Consentements patients, demandes d’accès aux données et incidents de confidentialité."},
  primaryScreen:"M32-S01",primaryAction:{en:"Open privacy workspace",fr:"Ouvrir la confidentialité"},
  endpoint:"/api/privacy/proxy/requests?limit=30",
 },
 M35:{
  area:"M35",icon:Activity,mode:"integrations",
  title:{en:"Connected Systems & Integration Health Board",fr:"Santé des systèmes connectés et intégrations"},
  subtitle:{en:"HL7/FHIR endpoints, dead-letter queue volume, and message delivery status.",fr:"Connecteurs HL7/FHIR, file de messages en erreur et état des échanges."},
  primaryScreen:"M35-S01",primaryAction:{en:"Open integration monitor",fr:"Ouvrir les intégrations"},
  endpoint:"/api/integrations/proxy/messages?limit=30",
 },
 M36:{
  area:"M36",icon:Cpu,mode:"devices",
  title:{en:"Medical Device & Calibration Verification Queue",fr:"File des dispositifs médicaux et étalonnages"},
  subtitle:{en:"Connected bedside monitors, telemetry gateways, and pending calibration checks.",fr:"Moniteurs connectés, passerelles de télémétrie et vérifications d’étalonnage."},
  primaryScreen:"M36-S01",primaryAction:{en:"Open device registry",fr:"Ouvrir les dispositifs"},
  endpoint:"/api/m36/proxy/devices?limit=30",
 },
 M38:{
  area:"M38",icon:WifiOff,mode:"offline",
  title:{en:"Offline Edge Sync & Conflict Resolution Queue",fr:"Synchronisation hors ligne et résolution de conflits"},
  subtitle:{en:"Queued edge transactions, conflict flags, and device transfer checkpoints.",fr:"Transactions locales en attente, conflits à arbitrer et transferts d’appareils."},
  primaryScreen:"M38-S01",primaryAction:{en:"Open offline status",fr:"Ouvrir l’état hors ligne"},
  secondaryScreen:"M38-S03",secondaryAction:{en:"Resolve conflicts",fr:"Résoudre les conflits"},
  endpoint:"/api/offline/proxy/commands?limit=30",
 },
};

function extractRows(body:unknown,listKey?:string):Row[]{
 if(Array.isArray(body))return body as Row[];
 if(!body||typeof body!=="object")return [];
 const obj=body as Record<string,unknown>;
 if(listKey&&Array.isArray(obj[listKey]))return obj[listKey] as Row[];
 for(const key of ["items","rows","content","cases","events","alerts","endpoints","invitations","requests","records"]){
  if(Array.isArray(obj[key]))return obj[key] as Row[];
 }
 return [];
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

export function hasFallbackRoleWidget(workArea?:string):boolean{
 return !!workArea&&Object.hasOwn(ROLE_CONFIGS,workArea);
}

export function FallbackRoleWidgets({workArea,state,lang}:{workArea?:string;state:ShellState;lang:Lang}){
 const config=workArea?ROLE_CONFIGS[workArea]:undefined;
 const [rows,setRows]=useState<Row[]>([]);
 const [phase,setPhase]=useState<"loading"|"ready"|"unavailable"|"denied">("loading");
 const [search,setSearch]=useState("");
 const [tick,setTick]=useState(0);

 useEffect(()=>{
  if(!config)return;
  const ctrl=new AbortController();
  setPhase("loading");
  void (async()=>{
   try{
    const res=await fetch(config.endpoint,{credentials:"same-origin",cache:"no-store",headers:{Accept:"application/json"},signal:ctrl.signal});
    if(ctrl.signal.aborted)return;
    if(res.status===403||res.status===404){setRows([]);setPhase("denied");return;}
    if(!res.ok){setRows([]);setPhase("unavailable");return;}
    const body=await res.json().catch(()=>null);
    if(ctrl.signal.aborted)return;
    setRows(extractRows(body,config.listKey));
    setPhase("ready");
   }catch{
    if(!ctrl.signal.aborted){setRows([]);setPhase("unavailable");}
   }
  })();
  return ()=>ctrl.abort();
 },[config,state.scopeKey,state.user,state.facility,tick]);

 const filtered=useMemo(()=>{
  const q=search.trim().toLowerCase();
  if(!q)return rows;
  return rows.filter(r=>JSON.stringify(r).toLowerCase().includes(q));
 },[rows,search]);

 if(!config)return null;
 const Icon=config.icon;
 const primaryHref=routeOf(config.primaryScreen);
 const secondaryHref=config.secondaryScreen?routeOf(config.secondaryScreen):undefined;

 const urgentCount=rows.filter(r=>{
  const s=String(r.priority??r.severity??r.urgency??r.status??(r.fields as Row|undefined)?.priority??"").toUpperCase();
  return /URGENT|STAT|EMERGENCY|CRITICAL|HIGH|CONFLICT|FAILED|BREAK_GLASS|NPO|ALLERGY|OVERDUE/.test(s);
 }).length;
 const pendingCount=rows.filter(r=>{
  const s=String(r.status??r.state??"").toUpperCase();
  return /OPEN|PENDING|REQUESTED|SUBMITTED|DRAFT|QUEUED|DISPATCHED|IN_PROGRESS|ACTIVE|OCCUPIED/.test(s);
 }).length;
 const completedCount=Math.max(0,rows.length-pendingCount);

 return <section className={styles.wrapper} aria-labelledby="fallback-role-heading" data-fallback-role-widget={config.area}>
  <div className={styles.header}>
   <div>
    <h3 id="fallback-role-heading"><Icon size={18} aria-hidden="true"/>{config.title[lang]}</h3>
    <p>{config.subtitle[lang]}</p>
   </div>
   <div className={styles.controls}>
    <button type="button" className={styles.refreshBtn} onClick={()=>setTick(t=>t+1)}>
     <RefreshCw size={14} aria-hidden="true"/>{lang==="fr"?"Actualiser":"Refresh"}
    </button>
    {secondaryHref&&config.secondaryAction&&<Link href={secondaryHref} className={styles.refreshBtn} onClick={e=>workspaceNavigationIntent(e,secondaryHref)}>
     {config.secondaryAction[lang]}<ArrowRight size={14} aria-hidden="true"/>
    </Link>}
    <Link href={primaryHref} className={styles.primaryLink} onClick={e=>workspaceNavigationIntent(e,primaryHref)}>
     {config.primaryAction[lang]}<ArrowRight size={14} aria-hidden="true"/>
    </Link>
   </div>
  </div>

  <div className={styles.kpiRow}>
   <div className={styles.kpiCard}>
    <span className={styles.kpiLabel}>{lang==="fr"?"Dossiers chargés":"Active records"}</span>
    <span className={styles.kpiValue}>{phase==="ready"?rows.length:"—"}</span>
    <span className={styles.kpiHint}>{phase==="loading"?(lang==="fr"?"Lecture en cours…":"Loading…"):phase==="ready"?(lang==="fr"?"Synchronisé avec le service":"Synced from live service"):(lang==="fr"?"Service en attente de données":"Service read unavailable")}</span>
   </div>
   <div className={styles.kpiCard} data-tone={urgentCount>0?"urgent":"good"}>
    <span className={styles.kpiLabel}>{config.mode==="dietetics"?(lang==="fr"?"Alertes NPO / Allergies":"NPO / Allergy flags"):config.mode==="transport"?(lang==="fr"?"Transports urgents":"Urgent dispatches"):(lang==="fr"?"Prioritaires / Alertes":"Urgent / Alerts")}</span>
    <span className={styles.kpiValue}>{phase==="ready"?urgentCount:"—"}</span>
    <span className={styles.kpiHint}>{urgentCount>0?(lang==="fr"?"Action immédiate requise":"Immediate action required"):(lang==="fr"?"Aucune alerte critique":"No critical alerts")}</span>
   </div>
   <div className={styles.kpiCard} data-tone={pendingCount>0?"warning":undefined}>
    <span className={styles.kpiLabel}>{lang==="fr"?"En cours / À traiter":"Open / Pending"}</span>
    <span className={styles.kpiValue}>{phase==="ready"?pendingCount:"—"}</span>
    <span className={styles.kpiHint}>{lang==="fr"?"File opérationnelle du jour":"Current shift queue"}</span>
   </div>
   <div className={styles.kpiCard}>
    <span className={styles.kpiLabel}>{lang==="fr"?"Clôturés / Vérifiés":"Completed / Verified"}</span>
    <span className={styles.kpiValue}>{phase==="ready"?completedCount:"—"}</span>
    <span className={styles.kpiHint}>{lang==="fr"?"Dans la fenêtre chargée":"Within loaded window"}</span>
   </div>
  </div>

  {config.mode==="mortuary"&&(()=>{
   const bayRows=rows.filter(r=>String(r.status??"").toUpperCase()!=="RELEASED");
   const bayCodes=[...new Set(bayRows.map(r=>String(r.bayCode??r.storageBay??(r.fields as Row|undefined)?.bayCode??"").trim()).filter(Boolean))];
   return <div className={styles.board}>
    <div className={styles.boardTop}>
     <h4>{lang==="fr"?"Occupation des cases réfrigérées":"Cold-Storage Bay Occupancy"}</h4>
     <Link href={primaryHref} className={styles.rowAction} onClick={e=>workspaceNavigationIntent(e,primaryHref)}>
      {lang==="fr"?"Gérer les cases":"Manage bays"}<ArrowRight size={14} aria-hidden="true"/>
     </Link>
    </div>
    {bayRows.length===0?<div className={styles.empty} role="status">{lang==="fr"?"Aucune case réfrigérée occupée actuellement.":"No cold-storage bays currently occupied."}</div>:<div className={styles.bayGrid}>
     {(bayCodes.length?bayCodes:bayRows.map((r,i)=>String(r.caseNumber??r.reference??r.id??`Case ${i+1}`))).map((bayCode,i)=>{
      const occupant=bayCodes.length?bayRows.find(r=>String(r.bayCode??r.storageBay??(r.fields as Row|undefined)?.bayCode??"").trim()===bayCode):bayRows[i];
      const releasePending=occupant&&/READY|RELEASE|PENDING/.test(String(occupant.status??"").toUpperCase());
      return <div key={bayCode} className={styles.bayCard} data-occupied={!!occupant} data-alert={!!releasePending}>
       <div className={styles.bayTitle}>
        <span>{bayCode}</span>
        <span className={styles.badge} data-tone={occupant?(releasePending?"warning":"info"):"good"}>
         {occupant?(releasePending?(lang==="fr"?"Levée prête":"Release ready"):(lang==="fr"?"Occupée":"Occupied")):(lang==="fr"?"Libre":"Available")}
        </span>
       </div>
       <div>{occupant?str(occupant.caseNumber??occupant.reference??occupant.id):(lang==="fr"?"Disponible":"Available")}</div>
      </div>;
     })}
    </div>}
   </div>;
  })()}

  <div className={styles.board}>
   <div className={styles.boardTop}>
    <h4>
     {config.mode==="transport"?(lang==="fr"?"Demandes de transport et ambulances":"Active Transport & Ambulance Queue")
      :config.mode==="dietetics"?(lang==="fr"?"Ordres alimentaires par service (Alertes NPO / Allergies)":"Ward Diet Orders (NPO & Allergy Safety)")
      :config.mode==="audit"?(lang==="fr"?"Événements d’audit récents":"Recent Audit Events")
      :config.mode==="programmes"?(lang==="fr"?"Alertes de surveillance et indicateurs":"Surveillance Alerts & Programme Records")
      :config.mode==="portal"?(lang==="fr"?"Activations et vérifications en attente":"Pending Portal Onboarding & Verifications")
      :(lang==="fr"?"File de travail opérationnelle":"Operational Worklist")}
    </h4>
    <input
     type="search"
     className={styles.searchInput}
     value={search}
     onChange={e=>setSearch(e.target.value)}
     placeholder={lang==="fr"?"Filtrer la file…":"Filter worklist…"}
     aria-label={lang==="fr"?"Filtrer la file de travail":"Filter worklist"}
    />
   </div>

   {phase==="loading"?<div className={styles.empty} role="status">{lang==="fr"?"Chargement des données du service…":"Loading live workspace queue…"}</div>
    :phase==="denied"?<div className={styles.empty} role="status">{lang==="fr"?"Accès restreint : ouvrez l’écran principal pour vérifier vos habilitations.":"Scoped access: open the primary screen to verify permissions."}</div>
    :phase==="unavailable"?<div className={styles.empty} role="alert">{lang==="fr"?"Service temporairement indisponible : impossible de vérifier la file en direct. Ne supposez pas qu’elle est vide.":"Service temporarily unavailable: live queue could not be loaded. Do not assume zero pending items."}</div>
    :filtered.length===0?<div className={styles.empty} role="status">
      {rows.length===0
       ?(lang==="fr"?"Aucun élément en attente pour cette garde. Utilisez les actions ci-dessus pour ouvrir le registre complet.":"No pending items in this shift queue. Use the actions above to open the full register.")
       :(lang==="fr"?"Aucun résultat pour ce filtre.":"No items match your search filter.")}
     </div>
    :<div className={styles.tableWrap}>
     <table className={styles.table}>
      <caption className="visually-hidden">{config.title[lang]}</caption>
      <thead>
       <tr>
        <th scope="col">{lang==="fr"?"Référence / Libellé":"Reference / Item"}</th>
        {config.mode==="dietetics"&&<th scope="col">{lang==="fr"?"Sécurité NPO / Allergie":"NPO / Allergy Safety"}</th>}
        {config.mode==="transport"&&<th scope="col">{lang==="fr"?"Origine → Destination":"Origin → Destination"}</th>}
        <th scope="col">{lang==="fr"?"Statut":"Status"}</th>
        <th scope="col">{lang==="fr"?"Horodatage":"Updated"}</th>
        <th scope="col">{lang==="fr"?"Action":"Action"}</th>
       </tr>
      </thead>
      <tbody>
       {filtered.slice(0,10).map((row,idx)=>{
        const fields=(row.fields&&typeof row.fields==="object"?row.fields:{}) as Row;
        const label=str(row.title??row.reference??row.caseNumber??row.eventType??row.productDisplayEn??row.name??fields.title??fields.dietOrder??fields.tripRef??row.id??`#${idx+1}`);
        const status=str(row.status??row.state??fields.status??"OPEN");
        const dietCode=String(fields.dietCode??fields.dietOrder??row.dietCode??row.diet??"").toUpperCase();
        const isNpo=fields.fasting===true||row.fasting===true||fields.npo===true||row.npo===true||/\b(NPO|FASTING|A_JEUN)\b/.test(dietCode);
        const allergyVal=fields.allergies??row.allergies??fields.foodAllergies??row.foodAllergies;
        const hasAllergy=Array.isArray(allergyVal)?allergyVal.length>0:Boolean(fields.hasAllergy??row.hasAllergy??(typeof allergyVal==="string"&&allergyVal.trim()&&!/^(NONE|NO_KNOWN|NKA|-|—)$/i.test(allergyVal.trim())));
        const origin=str(fields.origin??row.origin??fields.pickupWard??"");
        const dest=str(fields.destination??row.destination??fields.dropoffWard??"");
        const urgent=/URGENT|STAT|EMERGENCY|CRITICAL|CONFLICT|FAILED|BREAK_GLASS/.test(status.toUpperCase()+" "+str(row.priority??row.severity??fields.priority).toUpperCase());
        const whenVal=row.updatedAt??row.createdAt??row.occurredAt??row.requestedAt??fields.scheduledAt;
        return <tr key={String(row.id??row.eventId??idx)}>
         <td><strong>{label}</strong></td>
         {config.mode==="dietetics"&&<td>
          {isNpo?<span className={styles.npoBanner}>NPO / {lang==="fr"?"À JEUN":"FASTING"}</span>
           :hasAllergy?<span className={styles.badge} data-tone="warning">{lang==="fr"?"Allergie alimentaire":"Food allergy"}</span>
           :<span className={styles.badge} data-tone="good">{lang==="fr"?"Standard vérifié":"Cleared"}</span>}
         </td>}
         {config.mode==="transport"&&<td>{origin!=="—"?`${origin} → ${dest}`:str(fields.vehicleType??row.mode??"—")}</td>}
         <td><span className={styles.badge} data-tone={urgent?"urgent":/APPROVED|DONE|COMPLETED|VERIFIED|OK|HEALTHY/.test(status.toUpperCase())?"good":"info"}>{status}</span></td>
         <td>{formatWhen(whenVal,lang)}</td>
         <td>
          <Link href={primaryHref} className={styles.rowAction} onClick={e=>workspaceNavigationIntent(e,primaryHref)}>
           {lang==="fr"?"Ouvrir":"Open"}<ArrowRight size={16} aria-hidden="true"/>
          </Link>
         </td>
        </tr>;
       })}
      </tbody>
     </table>
    </div>}
  </div>
 </section>;
}
