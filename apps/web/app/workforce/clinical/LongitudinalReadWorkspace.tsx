"use client";
import {stateLabel} from "../../../lib/clinical/server-message";
import {screenPath,handoffScreenId} from "../../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../../../components/app-shell/ShellControls";
import {EncounterPicker,NotePicker,PatientPicker,type EncounterRow} from "../../../components/shared-pickers/pickers";
import {takePatientHandoff} from "../../../components/encounters/patient-handoff";
import {useShellLanguage} from "../../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useLayoutEffect,useRef,useState} from "react";
import Link from "next/link";
import {ClipboardList,LockKeyhole,RefreshCcw,ShieldAlert,Search,FileCheck2,Activity,X,ArrowRight,FilePlus2,ChevronDown} from "lucide-react";
import {FacilityDateTimeInput,PatientBanner,StateMessage,type StateKind} from "../../../components/dashboards/kit";
import {usePatientAllergyStatus} from "../../../lib/allergies/use-patient-allergy";
import {usePatientNames} from "../../../lib/app-shell/patient-names";
import {WorkspaceHomeLink} from "../../../components/app-shell/WorkspaceHomeLink";
import VitalsTrendChart from "../../../components/observations/VitalsTrendChart";
import ConsultationOverview from "../../../components/consultation/ConsultationOverview";
import {interpretationText} from "../../../lib/observations/source-reasons.mjs";
import {filterByTimeRange} from "../../../lib/observations/vitals-trend";
import "./longitudinal-read.css";
import {showTime,useFacilityProfile} from "../../../lib/facility-profile";
import {useM05NavigationHandoff} from "../../../components/notes/M05TaskLinks";
import {CLINICAL_WORKSPACE_ROUTE,clinicalWorkspaceSessionBoundary,clearClinicalWorkspaceEntry,handoffClinicalWorkspace,takeClinicalWorkspaceEntry} from "../../../lib/m05/clinical-workspace-entry";
import {dropContext as dropClinicalTaskContext} from "../../../lib/m05/task-context";
import {isEncounterNavigation,takeEncounterContext} from "../../../components/encounters/encounter-context";
import {takeContext as takeClinicalTaskContext,type M05Context} from "../../../lib/m05/task-context";

export type LongitudinalScreenId="M04-S02"|"M05-S01"|"M05-S04"|"M05-S05"|"M06-S02"|"M06-S03"|"M06-S04"|"M06-S05";
type Resource="summary"|"audit"|"note-index"|"observations"|"note"|"lineage";
type Phase="idle"|"invalid"|"loading"|"ready"|"login"|"denied"|"unavailable";
type Summary={encounterId:string;revision:number;stage:string;onLeave:boolean;notes:number;observations:number;auditHead:string};
type Note={id:string;status:string;author:string;title:string;body:string;confidential:boolean};
type NoteMeta={id:string;status:string;title:string;confidential:boolean};
type Observation={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;replaces?:string|null;sourceType?:SourceType;interpretation?:string;verifier?:string|null;device?:string|null};
type SourceType="DEVICE_VERIFIED"|"MANUAL_ENTRY"|"PATIENT_REPORTED"|"UNTYPED";
type AuditEvent={revision:number;operation:string;at:string;digest:string};
type ResponseData={resource:Resource;patientId:string;encounterId:string;facilityId:string;data:Summary|Note|{notes:NoteMeta[];nextId:string|null}|{observations:Observation[];nextCursor?:string|null}|{lineage:Observation[]}|{history:AuditEvent[];nextRevision:number|null}};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;
const code=/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/;
const config:Record<LongitudinalScreenId,{en:string;fr:string;resource:Resource;explainEn:string;explainFr:string}>={
 "M04-S02":{en:"Encounter overview",fr:"Vue générale de la consultation",resource:"summary",explainEn:"Review the selected encounter and continue with the available care actions.",explainFr:"Consultez la consultation sélectionnée et poursuivez avec les actions de soins disponibles."},
 "M05-S01":{en:"Clinical workspace",fr:"Espace clinique",resource:"summary",explainEn:"Read authorized encounter stage, note count and observation count, then see the patient banner, allergy status, latest vitals, recent notes and the next steps for this encounter.",explainFr:"Consultez l'état de la consultation et les nombres de notes/observations, puis consultez la bannière patient, les allergies, les dernières constantes, les notes récentes et les étapes suivantes."},
 "M05-S04":{en:"Clinical note review",fr:"Révision de note clinique",resource:"note",explainEn:"Read a verified clinical note by exact ID. No signature, approval or note changes are permitted.",explainFr:"Consultez une note par identifiant exact. Aucune signature, approbation ou modification autorisée."},
 "M05-S05":{en:"Clinical note and amendments",fr:"Note clinique et amendements",resource:"note",explainEn:"Inspect the source note status and content. A returned draft must not be represented as signed, and amendments are not created here.",explainFr:"Consultez le statut réel et le contenu d’une note. Une ébauche n'est jamais considérée comme signée."},
 "M06-S02":{en:"Observation review",fr:"Revue des observations",resource:"observations",explainEn:"Read measurements by known code for one encounter. This is not a hospital-wide verification queue.",explainFr:"Consultez les mesures d’une consultation par code. Ce n'est pas une file de vérification hospitalière."},
 "M06-S03":{en:"Observation verification",fr:"Vérification des observations",resource:"lineage",explainEn:"Read authoritative correction lineage for one known observation. Verification and rejection are in the panel below and need a second person.",explainFr:"Consultez les corrections d'une observation. La vérification et le rejet sont dans le panneau ci-dessous et exigent une seconde personne."},
 "M06-S04":{en:"Longitudinal measurements",fr:"Mesures longitudinales",resource:"observations",explainEn:"Read a bounded, code-filtered observation timeline from one encounter. No fabricated chart values or reference ranges.",explainFr:"Consultez les mesures réelles d’une consultation par code. Aucune valeur ou référence inventée."},
 "M06-S05":{en:"Observation correction lineage",fr:"Historique des corrections",resource:"lineage",explainEn:"Read complete available lineage for a known observation. Corrections and invalidations are submitted in the panel below and need independent verification.",explainFr:"Consultez la lignée d'une observation. Les corrections et invalidations se soumettent dans le panneau ci-dessous et exigent une vérification indépendante."}
};
const copy={
 en:{interpretation:"Interpretation",back:"Workspace home",origin:"Verified clinical source",protected:"Clinical record",patient:"Patient",encounter:"Encounter",member:"Clinical note or observation",code:"Measurement code",load:"Load authorized record",clear:"Clear patient context",filter:"Local filter",status:"Status",facility:"Facility ID",revision:"Revision",stage:"Encounter stage",leave:"On leave",countNotes:"Notes",countObservations:"Observations",auditHead:"Audit head digest",title:"Title",author:"Author",body:"Clinical note text",confidential:"Confidential",yes:"Yes",no:"No",event:"Operation",at:"Recorded time",digest:"Audit digest",observations:"Source measurements",unit:"Unit",value:"Value",measured:"Measured at",replaces:"Replaces observation",sourceType:"Source type",verifier:"Verified or rejected by",device:"Device reference (staff-attested, not registry-verified)",rangeFrom:"From (local time)",rangeTo:"To (local time)",rangeInvalid:"Time range is not valid: nothing is shown until it is fixed.",rangeScope:"The time range applies only to measurements already loaded.",corrections:"Correction rows loaded",sources:{DEVICE_VERIFIED:"Device (staff-attested)",MANUAL_ENTRY:"Manual entry",PATIENT_REPORTED:"Patient reported",UNTYPED:"Not recorded"},idle:"No server record loaded",invalid:"Enter valid patient, encounter and resource identifiers",loading:"Fetching authorized record from hospital server",ready:"Verified record available",login:"Verified staff authentication required",denied:"Record not found or disclosure denied",unavailable:"Clinical source unavailable or returned an invalid record",noData:"No authorized source records matched",loadMore:"Load more measurements",moreAvailable:"More measurements are available.",notApproved:"Read-only record panel",notice:"This panel displays records only. Use the authorized task workspace to enter, correct, sign or approve a record; access and hospital policies are checked there.",sensitive:"Sensitive clinical data. Do not share screenshots or identifiers through unverified channels.",summary:"Current encounter",codeHint:"e.g. 8310-5",noteStatus:"Note status",empty:"No values in this source response",caution:"Source metadata does not prove clinical certification"},
 fr:{interpretation:"Interprétation",back:"Écrans cliniques",origin:"Source clinique vérifiée",protected:"Dossier clinique",patient:"Patient",encounter:"Consultation",member:"Note clinique ou observation",code:"Code de mesure",load:"Charger le dossier autorisé",clear:"Effacer le contexte patient",filter:"Filtre local",status:"Statut",facility:"Identifiant de l’établissement",revision:"Révision",stage:"Étape de consultation",leave:"En congé",countNotes:"Notes",countObservations:"Observations",auditHead:"Empreinte d’audit",title:"Titre",author:"Auteur",body:"Contenu de la note",confidential:"Confidentiel",yes:"Oui",no:"Non",event:"Opération",at:"Heure enregistrée",digest:"Empreinte d’audit",observations:"Mesures sources",unit:"Unité",value:"Valeur",measured:"Mesuré le",replaces:"Remplace l’observation",sourceType:"Type de source",verifier:"Vérifié ou rejeté par",device:"Référence d’appareil (déclarée par le personnel, non vérifiée au registre)",rangeFrom:"Du (heure locale)",rangeTo:"Au (heure locale)",rangeInvalid:"Plage horaire non valide : rien n’est affiché tant qu’elle n’est pas corrigée.",rangeScope:"La plage horaire s’applique uniquement aux mesures déjà chargées.",corrections:"Lignes de correction chargées",sources:{DEVICE_VERIFIED:"Appareil (déclaré par le personnel)",MANUAL_ENTRY:"Saisie manuelle",PATIENT_REPORTED:"Déclaré par le patient",UNTYPED:"Non renseigné"},idle:"Aucun dossier chargé",invalid:"Saisir des identifiants patient, consultation et ressource valides",loading:"Chargement du dossier autorisé",ready:"Réponse vérifiée du serveur",login:"Authentification du personnel nécessaire",denied:"Dossier absent ou accès refusé",unavailable:"Source clinique indisponible ou dossier non valide",noData:"Aucun dossier source autorisé",loadMore:"Charger plus de mesures",moreAvailable:"D’autres mesures sont disponibles.",notApproved:"Panneau de consultation",notice:"Ce panneau affiche les dossiers uniquement. Utilisez l’espace de tâche autorisé pour saisir, corriger, signer ou approuver un dossier ; les accès et les règles de l’établissement y sont vérifiés.",sensitive:"Données cliniques sensibles. Ne partagez pas les captures d'écran sans autorisation.",summary:"Consultation actuelle",codeHint:"p. ex. 8310-5",noteStatus:"Statut de la note",empty:"Aucune valeur retournée",caution:"Le contenu source ne vaut pas certification clinique"}
};
function Field({name,value,yes="Yes",no="No"}:{name:string;value:string|number|boolean;yes?:string;no?:string}){
 return <div className="syn-long-field"><dt>{name}</dt><dd>{typeof value==="boolean"?(value?yes:no):String(value)}</dd></div>;
}
const PHASE_KIND:Record<Exclude<Phase,"ready">,StateKind>={idle:"empty",invalid:"error",loading:"loading",login:"login",denied:"denied",unavailable:"unavailable"};
type EncounterSelection={patient:string;encounter:string};
type ContextProps={initialContext?:EncounterSelection|null;contextLocked?:boolean;refreshContext?:number;onContextCleared?:()=>void;onAuthorizedContext?:(context:EncounterSelection)=>void;onReadBusy?:(busy:boolean)=>void;onSelectedContextChange?:(context:EncounterSelection|null)=>void;beforeContextChange?:()=>boolean;onAccessDenied?:()=>void};
export default function LongitudinalReadWorkspace({screenId,initialContext,contextLocked=false,refreshContext=0,onContextCleared,onAuthorizedContext,onReadBusy,onSelectedContextChange,beforeContextChange,onAccessDenied}:{screenId:LongitudinalScreenId}&ContextProps){
 useFacilityProfile();
 const setting=config[screenId];
 const [locale,setLocale]=useShellLanguage(),t=copy[locale];
 const [patientId,setPatientId]=useState(""),[encounterId,setEncounterId]=useState(""),[memberId,setMemberId]=useState(""),[codeValue,setCodeValue]=useState("");
 const autoLoadOnEncounter=useRef(false);
 const [phase,setPhase]=useState<Phase>("idle"),[result,setResult]=useState<ResponseData|null>(null);
 const [search,setSearch]=useState(""),[rangeFrom,setRangeFrom]=useState(""),[rangeTo,setRangeTo]=useState("");
 const controller=useRef<AbortController|null>(null);
 const [seedLoad,setSeedLoad]=useState(false);
 const clinicalHandoff=useRef<M05Context|null>(null);
 const entryBoundary=useRef<string|null>(null);
 const requireMember=["note","lineage"].includes(setting.resource),requireCode=setting.resource==="observations";
 useEffect(()=>{
  if(initialContext!==undefined)return;
  let urlPatient="",urlEncounter="",urlNote="",hadUrlParam=false;
  if(typeof window!=="undefined"&&window.location.search){
   const params=new URLSearchParams(window.location.search);
   const p=params.get("patientId")?.trim()??"";
   const e=params.get("encounterId")?.trim()??"";
   const n=params.get("noteId")?.trim()??"";
   if(uuid.test(p)){urlPatient=p.toLowerCase();hadUrlParam=true;}
   if(uuid.test(e)){urlEncounter=e.toLowerCase();hadUrlParam=true;}
   if(uuid.test(n)){urlNote=n.toLowerCase();hadUrlParam=true;}
   if(hadUrlParam){
    try{window.history.replaceState(null,"",window.location.pathname);}catch{/* ignore */}
   }
  }
  const encCtx=takeEncounterContext();
  const handedPatient=takePatientHandoff();
  if(screenId==="M05-S01"){
   if(!clinicalHandoff.current){
    const entry=takeClinicalWorkspaceEntry();
    if(entry){clinicalHandoff.current=entry;entryBoundary.current=clinicalWorkspaceSessionBoundary();dropClinicalTaskContext();}
    else {clinicalHandoff.current=takeClinicalTaskContext();if(clinicalHandoff.current)entryBoundary.current=clinicalWorkspaceSessionBoundary();}
   }
   const value=clinicalHandoff.current;
   if(value){setPatientId(value.patient);setEncounterId(value.encounter);setSeedLoad(true);return;}
  }
  const resolvedPatient=urlPatient||encCtx?.patient||handedPatient||"";
  const resolvedEncounter=urlEncounter||encCtx?.encounter||"";
  if(urlNote)setMemberId(urlNote);
  if(resolvedPatient&&resolvedEncounter){
   setPatientId(resolvedPatient);setEncounterId(resolvedEncounter);
   if((!requireMember||Boolean(urlNote))&&!requireCode)setSeedLoad(true);
  }else if(resolvedPatient){
   setPatientId(resolvedPatient);
   if(!requireMember&&!requireCode)autoLoadOnEncounter.current=true;
  }
 },[screenId,initialContext,requireMember,requireCode]);
 useEffect(()=>{if(initialContext){setPatientId(initialContext.patient);setEncounterId(initialContext.encounter);setSeedLoad(true);}},[initialContext]);
 useLayoutEffect(()=>{
  onReadBusy?.(phase==="loading");
  return ()=>onReadBusy?.(false);
 },[phase,onReadBusy]);
 useEffect(()=>{onSelectedContextChange?.(uuid.test(patientId)&&uuid.test(encounterId)?{patient:patientId,encounter:encounterId}:null);},[patientId,encounterId,onSelectedContextChange]);
 const clear=useCallback(()=>{autoLoadOnEncounter.current=false;dropClinicalTaskContext();clinicalHandoff.current=null;entryBoundary.current=null;clearClinicalWorkspaceEntry();controller.current?.abort();controller.current=null;setPatientId("");setEncounterId("");setMemberId("");setCodeValue("");setSearch("");setRangeFrom("");setRangeTo("");setPhase("idle");setResult(null);onContextCleared?.();},[onContextCleared]);
 useEffect(()=>()=>{controller.current?.abort();},[]);
 const load=useCallback(async(after?:string)=>{
  if(entryBoundary.current&&entryBoundary.current!==clinicalWorkspaceSessionBoundary()){clear();return;}
  controller.current?.abort();const abort=new AbortController();controller.current=abort;if(!after)setResult(null);
  if(!uuid.test(patientId)||!uuid.test(encounterId)||requireMember&&!uuid.test(memberId)||requireCode&&!code.test(codeValue)){setPhase("invalid");return;}
  setPhase("loading");
  const base="/api/clinical/longitudinal/"+patientId+"/"+encounterId+"/";
  const endpoint=setting.resource==="note"?base+"notes/"+memberId:setting.resource==="lineage"?base+"observations/"+memberId+"/lineage":base+setting.resource+(requireCode?"?code="+encodeURIComponent(codeValue)+"&limit=50"+(after&&uuid.test(after)?"&afterId="+after:""):"");
  try{
   const response=await fetch(endpoint,{method:"GET",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:abort.signal});
   if(abort.signal.aborted)return;
   if(entryBoundary.current&&entryBoundary.current!==clinicalWorkspaceSessionBoundary()){clear();return;}
   if(response.status===401){if(entryBoundary.current)clear();onAccessDenied?.();onContextCleared?.();setPhase("login");return;}
   if(response.status===403||response.status===404){if(entryBoundary.current)clear();onAccessDenied?.();onContextCleared?.();setPhase("denied");return;}
   if(response.status!==200||!response.headers.get("content-type")?.toLowerCase().includes("application/json")){onContextCleared?.();setPhase("unavailable");return;}
   const value:unknown=await response.json();
   if(abort.signal.aborted)return;
   if(entryBoundary.current&&entryBoundary.current!==clinicalWorkspaceSessionBoundary()){clear();return;}
   if(!value||typeof value!=="object"||Array.isArray(value)){onContextCleared?.();setPhase("unavailable");return;}
   const obj=value as Record<string,unknown>;
   if(obj.patientId!==patientId||obj.encounterId!==encounterId||obj.resource!==setting.resource||
    typeof obj.facilityId!=="string"||!uuid.test(obj.facilityId)||!obj.data||typeof obj.data!=="object"){onContextCleared?.();setPhase("unavailable");return;}
   if(entryBoundary.current&&setting.resource==="summary"){
    const summary=obj.data as Partial<Summary>;
    if(summary.encounterId!==encounterId||!Number.isSafeInteger(summary.revision)||Number(summary.revision)<0||typeof summary.stage!=="string"){clear();setPhase("unavailable");return;}
   }
   if(after&&setting.resource==="observations"){
    // append the next cursor page; the first page stays visible if this page fails validation
    setResult(prev=>{
     const next=value as ResponseData;
     if(!prev||prev.resource!=="observations")return next;
     const a=(prev.data as {observations:Observation[]}).observations,b=(next.data as {observations:Observation[]}).observations;
     const known=new Set(a.map(x=>x.id));
     return {...next,data:{observations:[...a,...b.filter(x=>!known.has(x.id))],nextCursor:(next.data as {nextCursor?:string|null}).nextCursor??null}};
    });
   }else setResult(value as ResponseData);
   if(setting.resource==="summary"&&onAuthorizedContext){const summary=obj.data as Partial<Summary>;if(summary.encounterId!==encounterId||!Number.isSafeInteger(summary.revision)||typeof summary.stage!=="string"){onContextCleared?.();setResult(null);setPhase("unavailable");return;}onAuthorizedContext({patient:patientId,encounter:encounterId});}
   onSelectedContextChange?.({patient:patientId,encounter:encounterId});
   if(screenId==="M05-S01")clinicalHandoff.current=null;
   setPhase("ready");
  }catch{if(!abort.signal.aborted){onContextCleared?.();setPhase("unavailable");}}
 },[patientId,encounterId,memberId,codeValue,requireMember,requireCode,setting.resource,onContextCleared,onAuthorizedContext,onSelectedContextChange,onAccessDenied,screenId,clear]);
 function visibleRows(rows:Observation[]):Observation[]{
  const term=search.trim().toLowerCase();
  return rows.filter(x=>!term||[x.code,x.status,x.value,x.unit,x.measuredAt,x.sourceType??"",x.device??""].join(" ").toLowerCase().includes(term));
 }
 useEffect(()=>{if(seedLoad&&uuid.test(patientId)&&uuid.test(encounterId)){setSeedLoad(false);void load();}},[seedLoad,patientId,encounterId,load]);
 const lastRefresh=useRef(refreshContext);
 useEffect(()=>{if(lastRefresh.current!==refreshContext){lastRefresh.current=refreshContext;if(uuid.test(patientId)&&uuid.test(encounterId))void load();}},[refreshContext,patientId,encounterId,load]);
 const changeSelection=useCallback((update:()=>void)=>{if(contextLocked||beforeContextChange&&!beforeContextChange())return;autoLoadOnEncounter.current=false;dropClinicalTaskContext();controller.current?.abort();controller.current=null;setResult(null);setPhase("idle");onContextCleared?.();update();},[contextLocked,beforeContextChange,onContextCleared]);
 const handleEncountersLoaded=useCallback((rows:EncounterRow[],listed?:boolean)=>{
  if(!listed||!autoLoadOnEncounter.current||encounterId)return;
  const active=rows.filter(r=>r.stage==="ACTIVE"||r.stage==="DISCHARGE_PLANNED");
  if(active.length===1){
   autoLoadOnEncounter.current=false;
   setEncounterId(active[0].encounterId);
   if(!requireMember&&!requireCode)setSeedLoad(true);
  }
 },[encounterId,requireMember,requireCode]);
 const handleEncounterChange=useCallback((id:string)=>{
  if(autoLoadOnEncounter.current&&uuid.test(id)){
   autoLoadOnEncounter.current=false;
   setEncounterId(id);
   if(!requireMember&&!requireCode)setSeedLoad(true);
   return;
  }
  changeSelection(()=>setEncounterId(id));
 },[requireMember,requireCode,changeSelection]);
 const data=result?.data;
 const summary=setting.resource==="summary"&&phase==="ready"?data as Summary:null;
 const sendNoteContext=useM05NavigationHandoff(!contextLocked&&screenId==="M05-S01"&&summary&&result?.patientId===patientId&&result.encounterId===encounterId?{patient:patientId,encounter:encounterId}:null);
 // Only a matched, loaded M04 summary can supply this existing cross-module action.
 const verifiedEntry=screenId==="M04-S02"&&summary&&summary.encounterId===encounterId&&Number.isSafeInteger(summary.revision)&&summary.revision>=0&&typeof summary.stage==="string"&&result?.patientId===patientId&&result.encounterId===encounterId?{patient:patientId,encounter:encounterId}:null;
 const entrySource=useRef<{scope:string;boundary:string|null}|null>(null);
 const entryCurrent=useRef<EncounterSelection|null>(null);
 entryCurrent.current=contextLocked?null:verifiedEntry;
 const entryScope=verifiedEntry?verifiedEntry.patient+"/"+verifiedEntry.encounter:null;
 if(!entryScope)entrySource.current=null;
 else if(entrySource.current?.scope!==entryScope)entrySource.current={scope:entryScope,boundary:clinicalWorkspaceSessionBoundary()};
 const sendClinicalEntry=useCallback(()=>{
  const current=entryCurrent.current,boundary=entrySource.current?.boundary??null;
  // An explicit M04 entry must never fall back to an older task's patient hint.
  dropClinicalTaskContext();
  if(!current||!handoffClinicalWorkspace(current,boundary)){clearClinicalWorkspaceEntry();return;}
 },[]);
 useEffect(()=>{
  if(screenId!=="M04-S02")return;
  if(!entryScope)clearClinicalWorkspaceEntry();
 },[screenId,entryScope]);
 useEffect(()=>{
  if(screenId!=="M04-S02")return;
  const intent=(event:Event)=>{
   const href=(event as CustomEvent<unknown>).detail;
   if(handoffScreenId(href,location.origin)==="M05-S01")sendClinicalEntry();
   else clearClinicalWorkspaceEntry();
  };
  window.addEventListener("medicuria:navigation-intent",intent);
  return()=>window.removeEventListener("medicuria:navigation-intent",intent);
 },[screenId,sendClinicalEntry]);
 const note=setting.resource==="note"&&phase==="ready"?data as Note:null;
 const lines=setting.resource==="lineage"&&phase==="ready"?(data as {lineage:Observation[]}).lineage:null;
 const observations=setting.resource==="observations"&&phase==="ready"?(data as {observations:Observation[]}).observations:null;
 const nextCursor=setting.resource==="observations"&&phase==="ready"?((data as {nextCursor?:string|null}).nextCursor??null):null;
 // Parse datetime-local in browser local time to match showTime() display and convert cleanly to ISO-8601 instant.
 const localBound=(v:string)=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?null:d.toISOString();};
 const isTrend=screenId==="M06-S04"&&observations!==null;
 const ranged=isTrend?filterByTimeRange(observations,localBound(rangeFrom),localBound(rangeTo)):{rows:observations??[],invalid:false};
 const measures=visibleRows(lines??ranged.rows);
 const showReplaces=lines!==null||isTrend,showSource=lines!==null||observations!==null,columns=7+(showReplaces?1:0)+(showSource?1:0)+(lines?2:0);
 const label=(s?:SourceType)=>s?t.sources[s]:"—";
 const patientName=usePatientNames(result?[result.patientId]:[]);
 const allergyState=usePatientAllergyStatus(result?.patientId,locale);
 const showStandaloneBanner=phase==="ready"&&Boolean(result)&&!(summary&&screenId==="M05-S01"&&!contextLocked);
 return <section className="syn-long" data-real-screen-id={screenId} lang={locale}>
  <div className="syn-long-header-actions">
   <WorkspaceHomeLink lang={locale}/>
   <OutsideShell><div className="syn-long-language" role="group" aria-label={locale==="fr"?"Langue":"Language"}>
    <button type="button" onClick={()=>setLocale("en")} aria-pressed={locale==="en"}>EN</button>
    <button type="button" onClick={()=>setLocale("fr")} aria-pressed={locale==="fr"}>FR</button>
   </div></OutsideShell>
  </div>
  <p className="syn-long-intro">{locale==="fr"?setting.explainFr:setting.explainEn}</p>
  <p className="syn-long-warning" role="note"><ShieldAlert size={20} aria-hidden="true"/>{t.sensitive}</p>
  <section className="syn-long-panel"><h2>{t.protected}</h2>
   <form noValidate onSubmit={e=>{e.preventDefault();void load();}} className="syn-long-form">
    <fieldset disabled={contextLocked||phase==="loading"} className="syn-long-fieldset"><PatientPicker id="lr-patient" lang={locale} value={patientId} onChange={id=>changeSelection(()=>{setPatientId(id);setEncounterId("");})}/>
    <EncounterPicker id="lr-encounter" lang={locale} patient={patientId} value={encounterId} onChange={handleEncounterChange} onLoaded={handleEncountersLoaded}/></fieldset>
    {requireMember&&setting.resource==="note"&&<NotePicker id="lr-note" lang={locale} label={t.member} patient={patientId} encounter={encounterId} value={memberId} onChange={setMemberId}/>}
    {requireMember&&setting.resource!=="note"&&<label>{t.member}<input type="text" value={memberId} onChange={e=>setMemberId(e.target.value.trim().toLowerCase())} maxLength={36} autoComplete="off" spellCheck={false} aria-label={t.member}/></label>}
    {requireCode&&<>
     <label>{locale==="fr"?"Paramètre courant":"Common measurement"}<select value={["8310-5","8867-4","9279-1","2708-6","8480-6","8462-4","2339-0"].includes(codeValue)?codeValue:""} onChange={e=>{if(e.target.value)setCodeValue(e.target.value);}}>
      <option value="">{locale==="fr"?"Choisir ou saisir un code…":"Choose or enter code…"}</option>
      <option value="8310-5">{locale==="fr"?"Température corporelle (8310-5)":"Body temperature (8310-5)"}</option>
      <option value="8867-4">{locale==="fr"?"Fréquence cardiaque (8867-4)":"Heart rate (8867-4)"}</option>
      <option value="9279-1">{locale==="fr"?"Fréquence respiratoire (9279-1)":"Respiratory rate (9279-1)"}</option>
      <option value="2708-6">{locale==="fr"?"Saturation O2 / SpO2 (2708-6)":"Oxygen saturation / SpO2 (2708-6)"}</option>
      <option value="8480-6">{locale==="fr"?"Pression systolique (8480-6)":"Systolic blood pressure (8480-6)"}</option>
      <option value="8462-4">{locale==="fr"?"Pression diastolique (8462-4)":"Diastolic blood pressure (8462-4)"}</option>
      <option value="2339-0">{locale==="fr"?"Glycémie (2339-0)":"Blood glucose (2339-0)"}</option>
     </select></label>
     <label>{t.code}<input type="text" value={codeValue} onChange={e=>setCodeValue(e.target.value.trim())} maxLength={128} placeholder={t.codeHint} autoComplete="off" spellCheck={false} aria-label={t.code}/></label>
    </>}
    <div className="syn-long-actions"><button type="submit" disabled={contextLocked||phase==="loading"}><RefreshCcw size={20} aria-hidden="true"/>{t.load}</button><button type="button" disabled={contextLocked} onClick={()=>{if(!beforeContextChange||beforeContextChange())clear();}}><X size={20} aria-hidden="true"/>{t.clear}</button></div>
   </form>
   <div className="syn-long-status" data-clinical-status={phase} aria-live="polite">{phase==="ready"?null:<StateMessage kind={PHASE_KIND[phase]} message={t[phase]}/>}</div>
   {phase==="ready"&&result&&<>
    {showStandaloneBanner&&<PatientBanner
     name={patientName(result.patientId)}
     identifier={result.patientId.slice(0,8)}
     demographics={`${t.encounter}: ${result.encounterId.slice(0,8)}`}
     location={`${t.facility}: ${result.facilityId.slice(0,8)}`}
     allergy={allergyState}
     lang={locale}
    />}
    {summary&&screenId==="M05-S01"&&!contextLocked&&<ConsultationOverview patientId={patientId} encounterId={encounterId} locale={locale} onWriteNote={sendNoteContext}/>}
    {summary&&<dl className="syn-long-grid"><Field name={t.revision} value={summary.revision}/><Field name={t.stage} value={stateLabel(summary.stage,locale)}/><Field name={t.leave} value={summary.onLeave} yes={t.yes} no={t.no}/><Field name={t.countNotes} value={summary.notes}/><Field name={t.countObservations} value={summary.observations}/></dl>}
    {verifiedEntry&&!contextLocked&&<p><Link className="syn-long-entry-action" href={CLINICAL_WORKSPACE_ROUTE} onClick={event=>{if(isEncounterNavigation(event))sendClinicalEntry();}}>{locale==="fr"?"Ouvrir l’espace clinique":"Open clinical workspace"}<ArrowRight size={20} aria-hidden="true"/></Link></p>}
    {summary&&!contextLocked&&screenId==="M05-S01"&&<p><Link href={screenPath("M05-S02")} onClick={event=>{if(isEncounterNavigation(event))sendNoteContext();}}><FilePlus2 size={20} aria-hidden="true"/>{locale==="fr"?"Commencer une note clinique":"Start clinical note"}</Link></p>}
    {note&&<section className="syn-long-note"><h3>{t.title}: {note.title}</h3><dl className="syn-long-grid"><Field name={t.noteStatus} value={stateLabel(note.status,locale)}/><Field name={t.author} value={note.author.slice(0,8)}/><Field name={t.confidential} value={note.confidential} yes={t.yes} no={t.no}/></dl><h4>{t.body}</h4><div className="syn-long-note-body">{note.body}</div></section>}
    {isTrend&&<><div className="syn-long-form"><FacilityDateTimeInput label={t.rangeFrom} lang={locale} value={rangeFrom} onChange={setRangeFrom}/><FacilityDateTimeInput label={t.rangeTo} lang={locale} value={rangeTo} onChange={setRangeTo}/></div><p className="syn-long-facility">{t.rangeScope} {t.corrections}: {ranged.rows.filter(r=>r.replaces).length}</p>{ranged.invalid&&<p className="syn-long-status" role="alert">{t.rangeInvalid}</p>}<VitalsTrendChart rows={ranged.rows} locale={locale}/></>}
    {(lines||observations)&&<><label className="syn-long-search"><Search size={20} aria-hidden="true"/>{t.filter}<input type="search" maxLength={80} autoComplete="off" value={search} onChange={e=>setSearch(e.target.value)}/></label><div className="syn-long-table-wrap"><table><caption>{t.observations}: {measures.length}</caption><thead><tr><th scope="col">{t.member}</th><th scope="col">{t.code}</th><th scope="col">{t.value}</th><th scope="col">{t.unit}</th><th scope="col">{t.measured}</th><th scope="col">{t.status}</th><th scope="col">{t.interpretation}</th>{showSource&&<th scope="col">{t.sourceType}</th>}{showReplaces&&<th scope="col">{t.replaces}</th>}{lines&&<th scope="col">{t.verifier}</th>}{lines&&<th scope="col">{t.device}</th>}</tr></thead><tbody>{measures.map(m=><tr key={m.id}><td>{m.id.slice(0,8)}</td><td>{m.code}</td><td>{m.value}</td><td>{m.unit}</td><td>{showTime(m.measuredAt)}</td><td>{stateLabel(m.status,locale)}</td><td>{interpretationText(m.interpretation,locale)}</td>{showSource&&<td>{label(m.sourceType)}</td>}{showReplaces&&<td>{m.replaces??"—"}</td>}{lines&&<td>{m.verifier??"—"}</td>}{lines&&<td>{m.device??"—"}</td>}</tr>)}</tbody></table></div>{measures.length===0&&<StateMessage kind="empty" message={t.noData}/>}
     {observations&&nextCursor&&<div className="syn-long-actions"><p role="status">{t.moreAvailable}</p><button type="button" onClick={()=>{void load(nextCursor);}}><ChevronDown size={20} aria-hidden="true"/>{t.loadMore}</button></div>}</>}
   </>}
   <p className="syn-long-locked"><LockKeyhole size={20} aria-hidden="true"/>{t.notice}</p>
  </section>
 </section>;
}
