"use client";
import {stateLabel} from "../../../lib/clinical/server-message";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {OutsideShell} from "../../../components/app-shell/ShellControls";
import {PatientPicker,TriageCasePicker} from "../../../components/shared-pickers/pickers";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import Link from "next/link";
import {screenPath} from "../../../lib/app-shell/workforce-routes.mjs";
import {WorkspaceHomeLink} from "../../../components/app-shell/WorkspaceHomeLink";
import "./clinical-read.css";
import {ArrowRight,RefreshCcw,X} from "lucide-react";
import {RefreshNotice,useSafeVisibilityRefresh} from "../../../components/dashboards/kit/SafetyControls";
export type LiveScreenId="G-S03"|"G-S10"|"M01-S01"|"M01-S03"|"M03-S03";
type Status="idle"|"loading"|"ready"|"unauthenticated"|"not-disclosed"|"unavailable"|"invalid";
type Facility={facilityId:string;revision:number};
type Patient={patientId:string;identityStatus:"verified"|"provisional"|"merged";revision:number;facilityId:string};
type TriageCase={caseId:string;stage:string;revision:number;station:string|null;assignee:string|null;arrivedAt:string;paused:boolean;safetyHold:boolean;manualEscalation:boolean};
type Triage={case:TriageCase;facilityId:string};
type Health={process:"alive";readiness:"ready";kind:"service_health_only";clinicalCertification:false};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const definitions:Record<LiveScreenId,{en:string;fr:string;mode:"facility"|"health"|"patient"|"triage";limitsEn:string;limitsFr:string}>={
 "G-S03":{en:"Verified facility context",fr:"Contexte de l’établissement vérifié",mode:"facility",limitsEn:"Verifies your current hospital facility assignment and server context revision.",limitsFr:"Vérifie votre affectation hospitalière actuelle et la révision du contexte serveur."},
 "G-S10":{en:"Connectivity and dependency readiness",fr:"Connectivité et disponibilité des dépendances",mode:"health",limitsEn:"Checks live hospital service reachability and configured operational readiness.",limitsFr:"Vérifie la connectivité hospitalière en direct et la disponibilité des dépendances configurées."},
 "M01-S01":{en:"Exact-identifier patient lookup",fr:"Recherche par identifiant exact",mode:"patient",limitsEn:"Only a known patient ID can be checked. Name, date-of-birth, phone and fuzzy-match search are not connected. No personal details are shown; “not found” does not mean the patient does not exist.",limitsFr:"Seul l’identifiant du patient est accepté. La recherche par nom, naissance ou téléphone n’est pas intégrée. « Introuvable » ne signifie pas que le patient n’existe pas."},
 "M01-S03":{en:"Authorized patient identity record",fr:"Identité du patient autorisée",mode:"patient",limitsEn:"Only the identity status is shown for now. Demographics, contact data and corrections remain unavailable.",limitsFr:"Le service ne fournit actuellement que le statut de l'identité et sa révision; les données démographiques restent indisponibles."},
 "M03-S03":{en:"Authorized triage case status",fr:"Statut de triage autorisé",mode:"triage",limitsEn:"Shows the current case status. Record observations, sign the assessment and set the clinician priority in the assessment panel below. Handover is done on the handover screen.",limitsFr:"Affiche l’état actuel du dossier. Saisir les observations, signer l’évaluation et définir la priorité clinique dans le panneau d’évaluation ci-dessous. Le transfert se fait sur l’écran des transferts."}
};
const messages={
 en:{title:"Real server-backed read",noInput:"Enter authorized identifiers; do not share identifiers in support reports.",opsVerify:"Automatically verified against your signed-in hospital context.",patient:"Patient ID",case:"Triage case ID",refresh:"Read from hospital server",again:"Refresh authoritative record",clear:"Clear sensitive context",idle:"Not loaded",loading:"Checking verified authorization and source record",ready:"Verified source response",unauthenticated:"Verified staff login required",notDisclosed:"No authorized record can be disclosed",unavailable:"Clinical service or source integration unavailable",invalid:"Provide patient or case IDs",facility:"Hospital facility ID",status:"Identity status",revision:"Source revision",stage:"Workflow stage",arrived:"Arrival (UTC)",assigned:"Assigned clinician reference",station:"Station reference",paused:"Queue paused",hold:"Safety hold",escalation:"Manual escalation",yes:"Yes",no:"No",unknown:"Not assigned",gate:"Read-only verification scope",locked:"Clinical edits take place on the patient chart and departmental worklists.",context:"Live hospital response",source:"Live verification",notCertified:"Operational readiness indicator",back:"Back to clinical workspaces",error:"An access or service error occurred",health:"Configured cell readiness",related:"Related operational workspaces"},
 fr:{title:"Lecture réelle du serveur",noInput:"Saisir des identifiants autorisés; ne pas les inclure dans un rapport d’assistance.",opsVerify:"Vérifié automatiquement selon votre contexte hospitalier connecté.",patient:"Identifiant du patient",case:"Identifiant du dossier de triage",refresh:"Lire le serveur de l’hôpital",again:"Actualiser le dossier source",clear:"Effacer le contexte sensible",idle:"Non chargé",loading:"Vérification des autorisations et du dossier source",ready:"Réponse de source vérifiée",unauthenticated:"Connexion du personnel vérifiée nécessaire",notDisclosed:"Aucun dossier autorisé ne peut être communiqué",unavailable:"Service clinique ou intégration indisponible",invalid:"Saisir des identifiants",facility:"Identifiant de l'établissement",status:"Statut d'identité",revision:"Révision source",stage:"Étape du parcours",arrived:"Arrivée (UTC)",assigned:"Référence du médecin affecté",station:"Référence du poste",paused:"File suspendue",hold:"Blocage sécurité",escalation:"Escalade manuelle",yes:"Oui",no:"Non",unknown:"Non affecté",gate:"Périmètre de vérification",locked:"Les saisies cliniques s’effectuent depuis le dossier patient et les listes de service.",context:"Réponse hospitalière en direct",source:"Vérification en direct",notCertified:"Indicateur de disponibilité opérationnelle",back:"Retour à l'espace clinique",error:"Erreur d'accès ou de service",health:"Disponibilité de la cellule",related:"Espaces opérationnels associés"}
} as const;

export default function ClinicalReadWorkspace({screenId}:{screenId:LiveScreenId}){
 useFacilityProfile();
 const info=definitions[screenId];
 const [lang,setLang]=useShellLanguage(),t=messages[lang];
 const [patientId,setPatientId]=useState(""),[caseId,setCaseId]=useState("");
 const [status,setStatus]=useState<Status>("idle");
 const [data,setData]=useState<Facility|Patient|Triage|Health|null>(null);
 const [checkedAt,setCheckedAt]=useState("");
 const current=useRef<AbortController|null>(null);
 const run=useCallback(async()=>{
  current.current?.abort();const abort=new AbortController();current.current=abort;
  setData(null);setCheckedAt("");
  if((info.mode==="patient"||info.mode==="triage")&&!uuid.test(patientId)||info.mode==="triage"&&!uuid.test(caseId)){setStatus("invalid");return;}
  setStatus("loading");
  const endpoint=info.mode==="health"?"/api/clinical/health":info.mode==="facility"?"/api/clinical/facility":info.mode==="patient"?"/api/clinical/patients/"+encodeURIComponent(patientId):"/api/clinical/triage/"+encodeURIComponent(patientId)+"/"+encodeURIComponent(caseId);
  try{
   const response=await fetch(endpoint,{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:abort.signal});
   if(abort.signal.aborted)return;
   if(response.status===401){setStatus("unauthenticated");return;}
   if(response.status===404){setStatus("not-disclosed");return;}
   if(response.status!==200||!response.headers.get("content-type")?.includes("application/json")){setStatus("unavailable");return;}
   const raw:unknown=await response.json();
   if(abort.signal.aborted)return;
   if(!raw||typeof raw!=="object"||Array.isArray(raw)){setStatus("unavailable");return;}
   const d=raw as Record<string,unknown>;
   const valid=info.mode==="facility"?typeof d.facilityId==="string"&&uuid.test(d.facilityId)&&Number.isSafeInteger(d.revision):
    info.mode==="health"?d.process==="alive"&&d.readiness==="ready"&&d.clinicalCertification===false:
    info.mode==="patient"?d.patientId===patientId&&typeof d.facilityId==="string"&&["verified","provisional","merged"].includes(String(d.identityStatus))&&Number.isSafeInteger(d.revision):
    !!d.case&&typeof d.case==="object"&&!!(d.case as Record<string,unknown>).revision&&(d.case as Record<string,unknown>).caseId===caseId&&typeof d.facilityId==="string";
   if(!valid){setStatus("unavailable");return;}
   setData(raw as Facility|Patient|Triage|Health);setCheckedAt(showTime(Date.now(),{seconds:true}));setStatus("ready");
  }catch{if(!abort.signal.aborted)setStatus("unavailable");}
 },[caseId,info.mode,lang,patientId]);
 const clear=useCallback(()=>{current.current?.abort();current.current=null;setPatientId("");setCaseId("");setData(null);setCheckedAt("");setStatus("idle");},[]);
 const {stale,dismiss}=useSafeVisibilityRefresh({isDirty:!!(patientId||caseId||data),onPassiveRefresh:()=>{if(status==="ready")void run();}});
 useEffect(()=>{
  if(info.mode==="facility"||info.mode==="health"){
   void run();
  }
 },[info.mode,run]);
 useEffect(()=>{
  window.addEventListener("medicuria:session-reset",clear);
  return()=>{current.current?.abort();window.removeEventListener("medicuria:session-reset",clear);};
 },[clear]);
 const detailRows:[string,string|number][]=[];
 if(status==="ready"&&data){
  if(info.mode==="facility"){const d=data as Facility;detailRows.push([t.facility,d.facilityId],[t.revision,d.revision]);}
  else if(info.mode==="health"){detailRows.push([t.health,lang==="fr"?"Prêt (vérifié par le serveur)":"Ready (checked)"],[t.notCertified,t.yes]);}
  else if(info.mode==="patient"){const d=data as Patient;detailRows.push([t.patient,d.patientId],[t.facility,d.facilityId],[t.status,stateLabel(d.identityStatus,lang)],[t.revision,d.revision]);}
  else {const d=(data as Triage).case;detailRows.push([t.case,d.caseId],[t.facility,(data as Triage).facilityId],[t.stage,stateLabel(d.stage,lang)],[t.revision,d.revision],[t.arrived,showTime(d.arrivedAt)],[t.station,d.station??t.unknown],[t.assigned,d.assignee??t.unknown],[t.paused,d.paused?t.yes:t.no],[t.hold,d.safetyHold?t.yes:t.no],[t.escalation,d.manualEscalation?t.yes:t.no]);}
 }
 // M01-S01/S03 are rendered entirely by the registry PatientIdentityPanel (reception search and identity profile).
 if(screenId==="M01-S01"||screenId==="M01-S03")return null;
 return <div className="syn-live-workspace" lang={lang} data-real-screen-id={screenId}>
  <a className="syn-live-skip" href="#syn-live-content">{lang==="fr"?"Aller au contenu principal":"Skip to main content"}</a>
  <WorkspaceHomeLink lang={lang}/>
  <RefreshNotice visible={stale} lang={lang} onRefresh={()=>{dismiss();void run();}} onDismiss={dismiss}/>
  <header className="syn-live-header"><h1>{lang==="fr"?info.fr:info.en}</h1><p>{lang==="fr"?info.limitsFr:info.limitsEn}</p><OutsideShell><div className="syn-live-languages"><button type="button" aria-pressed={lang==="en"} onClick={()=>setLang("en")}>English</button><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang("fr")}>Français</button></div></OutsideShell></header>
  <section id="syn-live-content" className="syn-live-panel"><h2>{t.source}</h2><p>{info.mode==="facility"||info.mode==="health"?t.opsVerify:t.noInput}</p>
   {(info.mode==="patient"||info.mode==="triage")&&<form onSubmit={e=>{e.preventDefault();void run();}} className="syn-live-form">
    {info.mode==="patient"&&<PatientPicker id="cr-patient" lang={lang} value={patientId} onChange={setPatientId}/>}
    {info.mode==="triage"&&<TriageCasePicker id="cr-case" lang={lang} value={caseId} onChange={r=>{setPatientId(r?.patientId??"");setCaseId(r?.caseId??"");}}/>}
    <div className="syn-live-actions"><button type="submit" disabled={status==="loading"}><RefreshCcw className="icon-md" aria-hidden="true"/>{status==="ready"?t.again:t.refresh}</button><button type="button" onClick={clear}><X className="icon-md" aria-hidden="true"/>{t.clear}</button></div>
   </form>}
   {(info.mode==="facility"||info.mode==="health")&&<div className="syn-live-actions"><button type="button" onClick={()=>void run()} disabled={status==="loading"}><RefreshCcw className="icon-md" aria-hidden="true"/>{status==="ready"?t.again:t.refresh}</button><button type="button" onClick={clear}><X className="icon-md" aria-hidden="true"/>{t.clear}</button></div>}
   <div className="syn-live-status" aria-live="polite" role="status" data-clinical-read-status={status}>{status==="not-disclosed"?t.notDisclosed:t[status]}</div>
   {status==="ready"&&<section className="syn-live-data" aria-label={t.context}><h3>{t.context}</h3><dl>{detailRows.map(([name,value])=><div key={name}><dt>{name}</dt><dd>{String(value)}</dd></div>)}</dl>{checkedAt&&<p>{lang==="fr"?"Vérifié à : ":"Checked at: "}{checkedAt}</p>}</section>}
   {(info.mode==="facility"||info.mode==="health")?<section className="syn-live-related" aria-label={t.related}>
    <h3>{t.related}</h3>
    <div className="syn-live-related-links">
     {info.mode==="facility"?<>
      <Link href="/workforce">{lang==="fr"?"Mon espace de rôle":"My role workspace"}<ArrowRight size={16} aria-hidden="true"/></Link>
      <Link href={screenPath("G-S04")}>{lang==="fr"?"Accueil et tâches du personnel":"Role home & task hub"}<ArrowRight size={16} aria-hidden="true"/></Link>
      <Link href={screenPath("M24-S03")}>{lang==="fr"?"Planning et gardes du personnel":"Staff roster & shifts"}<ArrowRight size={16} aria-hidden="true"/></Link>
      <Link href={screenPath("M01-S01")}>{lang==="fr"?"Recherche & registre patient":"Patient registry"}<ArrowRight size={16} aria-hidden="true"/></Link>
     </>:<>
      <Link href="/workforce">{lang==="fr"?"Mon espace de rôle":"My role workspace"}<ArrowRight size={16} aria-hidden="true"/></Link>
      <Link href={screenPath("M38-S01")}>{lang==="fr"?"File hors ligne & synchronisation":"Offline queue & sync"}<ArrowRight size={16} aria-hidden="true"/></Link>
      <Link href={screenPath("M35-S01")}>{lang==="fr"?"Connecteurs et intégrations":"Integrations & connectors"}<ArrowRight size={16} aria-hidden="true"/></Link>
      <Link href={screenPath("M40-S01")}>{lang==="fr"?"Fiabilité et état des services":"Service health & reliability"}<ArrowRight size={16} aria-hidden="true"/></Link>
     </>}
    </div>
   </section>:<section className="syn-live-locked"><h3>{t.gate}</h3><p>{t.locked}</p></section>}
  </section>
 </div>;
}
