"use client";
import {Activity,BedDouble,ClipboardList,Eraser,FileText,Languages,List,MessagesSquare,Pill,RefreshCw,Save} from "lucide-react";
import Link from "next/link";
import {stateLabel} from "../../lib/clinical/server-message";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {OutsideShell} from "../app-shell/ShellControls";
import {EncounterPicker,PatientPicker} from "../shared-pickers/pickers";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {isEncounterNavigation,setEncounterContext,takeEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff,takePatientHandoff} from "../encounters/patient-handoff";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {WorkspaceHomeLink} from "../app-shell/WorkspaceHomeLink";
import {FacilityDateTimeInput,PatientBanner,calculateNews2,calculatePews,facilityInputToIso,facilityNowInput,useConfirmDialog,type AvpuLevel} from "../dashboards/kit";
import "./observation-governance.css";
import {observationSessionBoundary as continuityBoundary,takeObservationCaptureHandoff,type ObservationCaptureHandoff} from "../../lib/m05/observation-handoff";
import {csrfHeader} from "../../lib/clinical-bff";
import {handoffText,interpretationText,observationReason} from "../../lib/observations/source-reasons.mjs";

/** M06-S01 Observation capture. Writes only through the strict BFF; the backend decides admission, quarantine and escalation.
 * No clinical threshold, unit list or default policy exists in this component. */
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"login"|"denied"|"held"|"refused"|"unavailable"|"invalid"|"uncertain"|"partial";
type Kind="numeric"|"text"|"categorical";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
/** Shortcuts that only fill the code and unit, using the same names as the triage form. Both stay editable; the server's reviewed policies decide. */
const PRESETS=[
 ["BODY_TEMPERATURE","°C","Temperature","Température"],["HEART_RATE","/min","Pulse / heart rate","Pouls / fréquence cardiaque"],["RESPIRATORY_RATE","/min","Respiratory rate","Fréquence respiratoire"],
 ["BP_SYSTOLIC","mmHg","Blood pressure, systolic","Pression artérielle systolique"],["BP_DIASTOLIC","mmHg","Blood pressure, diastolic","Pression artérielle diastolique"],
 ["SPO2_ROOM_AIR","%","SpO2 on room air","SpO2 à l’air ambiant"],["SPO2_ON_OXYGEN","%","SpO2 on oxygen","SpO2 sous oxygène"],["OXYGEN_FLOW_RATE","L/min","Oxygen flow rate","Débit d’oxygène"],
 ["BLOOD_GLUCOSE","mmol/L","Blood glucose","Glycémie"],["BODY_WEIGHT","kg","Weight","Poids"],["BODY_HEIGHT","cm","Height","Taille"],
 ["PAIN_SCORE","/10","Pain score","Score de douleur"],["GCS_TOTAL","/15","Glasgow Coma Scale","Score de Glasgow"]
] as const;
const SOURCES=["MANUAL_ENTRY","PATIENT_REPORTED","DEVICE_VERIFIED"] as const;
const t={
 en:{title:"Observation capture",patient:"Patient ID",encounter:"Encounter ID",load:"Load encounter",clear:"Clear patient context",code:"Observation code",
  kind:"Value type",numeric:"Numeric",text:"Text",categorical:"Categorical",value:"Value",unit:"Unit",at:"Measurement time",method:"Method / context",
  source:"Source",MANUAL_ENTRY:"Manual entry",PATIENT_REPORTED:"Patient reported",DEVICE_VERIFIED:"Device verified",detail:"Source detail (optional)",device:"Device identifier",
  submit:"Record observation",idle:"No encounter loaded",loading:"Loading",ready:"Encounter loaded. A second person verifies before the value is relied on.",saving:"Submitting",
  done:"Observation recorded and sent for verification at revision",login:"Staff authentication required",denied:"Not found, or your role is not permitted",
  held:"Not recorded: the value was held for second-person review or the record changed. Reload before retrying.",refused:"The server refused this observation. Nothing was recorded.",
  unavailable:"The clinical record could not be loaded.",invalid:"Enter valid identifiers and complete every required field",
  uncertain:"The service has not confirmed the last step. Retry this submission to check its receipt and continue.",retry:"Retry this submission",
  partial:"The observation was recorded. A later step was declined. Review the recorded observation before continuing.",
  meaning:"Interpretation",meaningNone:"Interpretation unavailable: the stored result could not be read. Do not assume the value is normal.",alertNone:"No alert was raised for this value.",alertUnknown:"The alert status could not be read. Do not assume that anyone was alerted.",alertTeam:"No clinician is named on this encounter: the alert is with the on-duty team on the “Observation review” screen.",
  listTitle:"Recorded observations",listCode:"Code to list",listShow:"Show recorded observations",listNeed:"Enter the code to list.",listIdle:"No list requested.",listEmpty:"No observation recorded for this code.",listMore:"More rows exist; the first page is shown. Open “Longitudinal measurements” for the full series.",status:"Status",
  note:"The server decides admission, plausibility and quarantine from reviewed policies. Nothing here is clinical approval.",lang:"Français",preset:"Common measurement",presetNone:"Other (type the code)",missing:"Still required:"},
 fr:{title:"Saisie d’observation",patient:"Identifiant du patient",encounter:"Identifiant de la consultation",load:"Charger la consultation",clear:"Effacer le contexte patient",code:"Code d’observation",
  kind:"Type de valeur",numeric:"Numérique",text:"Texte",categorical:"Catégoriel",value:"Valeur",unit:"Unité",at:"Heure de mesure",method:"Méthode / contexte",
  source:"Source",MANUAL_ENTRY:"Saisie manuelle",PATIENT_REPORTED:"Déclarée par le patient",DEVICE_VERIFIED:"Appareil vérifié",detail:"Détail de la source (facultatif)",device:"Identifiant de l’appareil",
  submit:"Enregistrer l’observation",idle:"Aucune consultation chargée",loading:"Chargement",ready:"Consultation chargée. Une seconde personne vérifie avant que la valeur soit utilisée.",saving:"Envoi",
  done:"Observation enregistrée et envoyée en vérification à la révision",login:"Authentification du personnel requise",denied:"Introuvable, ou votre rôle n’est pas autorisé",
  held:"Non enregistrée : la valeur est retenue pour revue par une seconde personne ou le dossier a changé. Rechargez avant de réessayer.",refused:"Le serveur a refusé cette observation. Rien n’a été enregistré.",
  unavailable:"Le dossier clinique n’a pas pu être chargé.",invalid:"Saisir des identifiants valides et tous les champs requis",
  uncertain:"Le service n’a pas confirmé la dernière étape. Réessayez cet envoi pour vérifier son accusé de réception et continuer.",retry:"Réessayez cet envoi",
  partial:"L’observation a été enregistrée. Une étape suivante a été refusée. Consultez l’observation enregistrée avant de continuer.",
  meaning:"Interprétation",meaningNone:"Interprétation indisponible : le résultat enregistré n’a pas pu être lu. Ne supposez pas que la valeur est normale.",alertNone:"Aucune alerte n’a été émise pour cette valeur.",alertUnknown:"L’état de l’alerte n’a pas pu être lu. Ne supposez pas que quelqu’un a été alerté.",alertTeam:"Aucun clinicien n’est désigné pour cette consultation : l’alerte est confiée à l’équipe de garde sur l’écran « Revue des observations ».",
  listTitle:"Observations enregistrées",listCode:"Code à afficher",listShow:"Afficher les observations enregistrées",listNeed:"Saisissez le code à afficher.",listIdle:"Aucune liste demandée.",listEmpty:"Aucune observation enregistrée pour ce code.",listMore:"D’autres lignes existent ; la première page est affichée. Ouvrez « Mesures longitudinales » pour la série complète.",status:"Statut",
  note:"Le serveur décide de l’admission, de la plausibilité et de la mise en quarantaine selon des politiques révisées. Aucune approbation clinique ici.",lang:"English",preset:"Mesure courante",presetNone:"Autre (saisir le code)",missing:"Encore obligatoire :"}
};
type Step={operation:string;inputs:Record<string,string>};
type CaptureAttempt={scope:string;boundary:string|null;next:number;commands:(Step&{commandId:string;expectedRevision:number})[]};
type Listed={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
/** What the stored record and the alert register answered after a capture. null: not asked. A failed read is "UNREADABLE", never "normal" or "alerted". */
type Outcome={meaning:string;alert:string;route:string};
type ListPhase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
const BLANK_VITALS={rr:"",spo2:"",onO2:false,spo2Scale2:false,sbp:"",dbp:"",hr:"",temp:"",avpu:"A" as AvpuLevel,scale:"NEWS2" as "NEWS2"|"PEWS",pewsBehavior:0 as 0|1|2|3,pewsCardio:0 as 0|1|2|3,pewsResp:0 as 0|1|2|3,pewsPersistent:false};
export default function ObservationCapture(){
 const [lang,setLang]=useShellLanguage(),x=t[lang];
 const {ask,dialog}=useConfirmDialog(lang);
 const [patient,setPatient]=useState(""),[encounter,setEncounter]=useState("");
 const nameOf=usePatientNames([patient]);
 const allergyStatus=usePatientAllergyStatus(patient,lang);
 const [revision,setRevision]=useState<number|null>(null);
 const [mode,setMode]=useState<"single"|"vitals">("vitals");
 const [vitals,setVitals]=useState(BLANK_VITALS);
 const [code,setCode]=useState(""),[kind,setKind]=useState<Kind>("numeric"),[value,setValue]=useState(""),[unit,setUnit]=useState(""),[at,setAt]=useState("");
 const [method,setMethod]=useState(""),[source,setSource]=useState<(typeof SOURCES)[number]>("MANUAL_ENTRY"),[detail,setDetail]=useState(""),[device,setDevice]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 const [listCode,setListCode]=useState(""),[listed,setListed]=useState<Listed[]>([]),[listPhase,setListPhase]=useState<ListPhase>("idle"),[listMore,setListMore]=useState(false);
 const [outcome,setOutcome]=useState<Outcome|null>(null);
 const handoffBoundary=useRef<string|null>(null);
 const handoff=useRef<ObservationCaptureHandoff|null>(null),[seedLoad,setSeedLoad]=useState(false);
 const epoch=useRef(0),listEpoch=useRef(0),pending=useRef(false),activeScope=useRef("");
 const attempt=useRef<CaptureAttempt|null>(null);
 const scope=patient+"/"+encounter;activeScope.current=scope;
 const [loadedFor,setLoadedFor]=useState("");
 const clearPrivate=useCallback(()=>{epoch.current++;listEpoch.current++;attempt.current=null;setRevision(null);setLoadedFor("");setCode("");setKind("numeric");setValue("");setUnit("");setAt("");setMethod("");setSource("MANUAL_ENTRY");setDetail("");setDevice("");setVitals(BLANK_VITALS);setListCode("");setListed([]);setListPhase("idle");setListMore(false);setMessage("");setOutcome(null);},[]);
 const vitalsDirty=!!(vitals.rr||vitals.spo2||vitals.sbp||vitals.dbp||vitals.hr||vitals.temp);
 const dirty=!!(code||value||unit||at||method||detail||device||kind!=="numeric"||source!=="MANUAL_ENTRY"||vitalsDirty);
 const changeContext=useCallback(async(nextPatient:string,nextEncounter:string)=>{
  if(pending.current)return;
  if(dirty){
   const ok=await ask({title:lang==="fr"?"Modifications non enregistrées":"Unsaved changes",message:lang==="fr"?"Abandonner les modifications non enregistrées ?":"Discard unsaved changes?",tone:"danger"});
   if(!ok)return;
  }
  handoff.current=null;handoffBoundary.current=null;setSeedLoad(false);clearPrivate();activeScope.current=nextPatient+"/"+nextEncounter;setPatient(nextPatient);setEncounter(nextEncounter);setPhase("idle");
 },[ask,clearPrivate,dirty,lang]);
 const deny=useCallback((status:number)=>{handoff.current=null;handoffBoundary.current=null;setSeedLoad(false);clearPrivate();activeScope.current="/";setPatient("");setEncounter("");setPhase(status===401?"login":"denied");},[clearPrivate]);
 useEffect(()=>{
  handoff.current=takeObservationCaptureHandoff()??handoff.current;
  const obsSeed=handoff.current;
  const q=new URLSearchParams(window.location.search);
  const qPat=q.get("patientId")??q.get("patient");
  const qEnc=q.get("encounterId")??q.get("encounter");
  if(q.has("patientId")||q.has("patient")||q.has("encounterId")||q.has("encounter"))window.history.replaceState(window.history.state,"",window.location.pathname);
  const encCtx=takeEncounterContext();
  const patHandoff=takePatientHandoff();
  const pat=obsSeed?.patient??(qPat&&uuid.test(qPat)?qPat.toLowerCase():undefined)??encCtx?.patient??patHandoff??"";
  const enc=obsSeed?.encounter??(qEnc&&uuid.test(qEnc)?qEnc.toLowerCase():undefined)??encCtx?.encounter??"";
  if(obsSeed)handoffBoundary.current??=continuityBoundary();
  if(pat){
   setPatient(pat);
   if(enc){setEncounter(enc);setSeedLoad(true);}
  }
  return()=>{epoch.current++;listEpoch.current++;};
 },[]);
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(dirty||pending.current){event.preventDefault();event.returnValue="";}};window.addEventListener("beforeunload",unload);return()=>{window.removeEventListener("beforeunload",unload);};},[dirty]);
 const liveScore=useMemo(()=>{
  if(vitals.scale==="PEWS"){
   return calculatePews({behaviorScore:vitals.pewsBehavior,cardiovascularScore:vitals.pewsCardio,respiratoryScore:vitals.pewsResp,persistentNebsOrVomiting:vitals.pewsPersistent});
  }
  const input={respiratoryRate:vitals.rr?Number(vitals.rr):undefined,spo2:vitals.spo2?Number(vitals.spo2):undefined,onSupplementalOxygen:vitals.onO2,spo2Scale2:vitals.spo2Scale2,systolicBp:vitals.sbp?Number(vitals.sbp):undefined,heartRate:vitals.hr?Number(vitals.hr):undefined,temperatureC:vitals.temp?Number(vitals.temp):undefined,avpu:vitals.avpu};
  return calculateNews2(input);
 },[vitals]);
 const loaded=loadedFor===scope&&revision!==null;
 const ids=uuid.test(patient)&&uuid.test(encounter);
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const busy=phase==="loading"||phase==="saving";
 const load=useCallback(async()=>{
  if(pending.current)return;
  const session=continuityBoundary();
  if((handoffBoundary.current&&handoffBoundary.current!==session)||(attempt.current&&attempt.current.boundary!==session)){deny(401);return;}
  if(!ids){setPhase("invalid");return;}
  const ticket=++epoch.current,requested=scope;setRevision(null);setLoadedFor("");setListed([]);listEpoch.current++;
  setPhase("loading");setMessage("");
  try{
   const r=await fetch(base+"/summary",{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(ticket!==epoch.current||activeScope.current!==requested)return;
   if(r.status===401){deny(r.status);return;}
   if(r.status===403||r.status===404){deny(r.status);return;}
   if(r.status!==200){setPhase("unavailable");return;}
   const j=await r.json();
   if((handoffBoundary.current||attempt.current)&&session!==continuityBoundary()){deny(401);return;}
   if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision)){setPhase("unavailable");return;}
   if(ticket!==epoch.current||activeScope.current!==requested)return;
   handoff.current=null;handoffBoundary.current=null;setRevision(j.data.revision);setLoadedFor(requested);setPhase(attempt.current?"uncertain":"ready");
  }catch{if(ticket===epoch.current&&activeScope.current===requested)setPhase("unavailable");}
 },[base,ids,patient,encounter,scope,deny]);
 useEffect(()=>{if(seedLoad&&ids){setSeedLoad(false);void load();}},[seedLoad,ids,load]);
 const complete=ids&&loaded&&code.trim()&&value.trim()&&unit.trim()&&at&&(source!=="DEVICE_VERIFIED"||device.trim());
 const missing=([[code,x.code],[value,x.value],[unit,x.unit],[at,x.at],...(source==="DEVICE_VERIFIED"?[[device,x.device]]:[])] as [string,string][]).filter(([v])=>!v.trim()).map(([,label])=>label);
 const explain=useCallback(async(observationId:string,ofCode:string,still:()=>boolean)=>{
  const read=async(url:string)=>{try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error"});return r.status===200?await r.json():null;}catch{return null;}};
  const [lineage,alerts]=await Promise.all([read(base+"/observations/"+observationId+"/lineage"),read("/api/clinical/observation-governance/alerts?observationId="+observationId)]);
  if(!still())return;
  const row=(lineage?.data?.lineage as Listed[]|undefined)?.find(o=>o.id===observationId&&o.code===ofCode),alert=Array.isArray(alerts?.items)?alerts.items[0]??null:undefined;
  setOutcome({meaning:row?.interpretation??"UNREADABLE",alert:alert===undefined?"UNREADABLE":alert===null?"NONE":String(alert.handoff),route:alert?.route??""});
 },[base]);
 const submitVitalsBatch=useCallback(async()=>{
  if(pending.current||revision===null||loadedFor!==scope||activeScope.current!==scope)return;
  const iso=facilityInputToIso(at||facilityNowInput());
  if(!iso){setPhase("invalid");return;}
  const bounds:[string,string,number,number,string,string][]=[
   [vitals.rr,"RESPIRATORY_RATE",0,120,"/min",lang==="fr"?"Fréquence respiratoire (0–120 /min)":"Respiratory rate (0–120 /min)"],
   [vitals.spo2,vitals.onO2?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",0,100,"%",lang==="fr"?"SpO2 (0–100 %)":"SpO2 (0–100 %)"],
   [vitals.sbp,"BP_SYSTOLIC",20,300,"mmHg",lang==="fr"?"PA systolique (20–300 mmHg)":"Systolic BP (20–300 mmHg)"],
   [vitals.dbp,"BP_DIASTOLIC",10,220,"mmHg",lang==="fr"?"PA diastolique (10–220 mmHg)":"Diastolic BP (10–220 mmHg)"],
   [vitals.hr,"HEART_RATE",0,300,"/min",lang==="fr"?"Pouls / FC (0–300 /min)":"Heart rate (0–300 /min)"],
   [vitals.temp,"BODY_TEMPERATURE",25,46,"°C",lang==="fr"?"Température (25–46 °C)":"Temperature (25–46 °C)"],
  ];
  const entries:[string,string,string][]=[];
  for(const [raw,obsCode,min,max,obsUnit,label] of bounds){
   const trimmed=raw.trim();
   if(!trimmed)continue;
   const num=Number(trimmed);
   if(!Number.isFinite(num)||num<min||num>max){setPhase("invalid");setMessage(label);return;}
   entries.push([obsCode,trimmed,obsUnit]);
  }
  if(vitals.sbp.trim()&&vitals.dbp.trim()&&Number(vitals.dbp)>=Number(vitals.sbp)){
   setPhase("invalid");
   setMessage(lang==="fr"?"La PA diastolique doit être inférieure à la PA systolique.":"Diastolic BP must be lower than systolic BP.");
   return;
  }
  if(entries.length===0){setPhase("invalid");setMessage("");return;}
  pending.current=true;setPhase("saving");setMessage("");setOutcome(null);
  let rev=revision,recorded=0;
  try{
   for(const [obsCode,obsVal,obsUnit] of entries){
    const observationId=crypto.randomUUID();
    const steps:Step[]=[
     {operation:"observation.capture_numeric",inputs:{observationId,code:obsCode,unit:obsUnit,value:obsVal,measuredAt:iso}},
     {operation:"observation.attach_source",inputs:{observationId,source:detail.trim()?source+":"+detail.trim():source}},
     {operation:"observation.request_verification",inputs:{observationId}}
    ];
    for(const st of steps){
     const r=await fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify({...st,commandId:crypto.randomUUID(),expectedRevision:rev})});
     if([401,403,404].includes(r.status)){deny(r.status);return;}
     if(r.status!==200){const why=await observationReason(r,lang);setMessage(why);setPhase(recorded>0?"partial":r.status===409?"held":"refused");return;}
     const j=await r.json();
     if(!Number.isSafeInteger(j.revision)){setPhase("uncertain");return;}
     rev=j.revision;setRevision(rev);
    }
    recorded++;
   }
   setVitals(BLANK_VITALS);setPhase("done");setMessage(`${rev} (${recorded} ${lang==="fr"?"paramètres":"vitals"})`);
  }catch{setPhase("uncertain");}
  finally{pending.current=false;}
 },[at,base,deny,detail,lang,loadedFor,revision,scope,source,vitals]);
 const submit=useCallback(async()=>{
  if(pending.current)return;
  if(!complete||revision===null||loadedFor!==scope||activeScope.current!==scope){setPhase("invalid");return;}
  const measuredIso=facilityInputToIso(at);
  if(!measuredIso){setPhase("invalid");return;}
  if(!attempt.current){
   const observationId=crypto.randomUUID();
   const op=kind==="numeric"?"observation.capture_numeric":kind==="text"?"observation.capture_text":"observation.capture_categorical";
   const steps:Step[]=[{operation:op,inputs:{observationId,code:code.trim(),unit:unit.trim(),value:value.trim(),measuredAt:measuredIso}}];
   if(source==="DEVICE_VERIFIED")steps.push({operation:"observation.attach_device",inputs:{observationId,device:device.trim()}});
   steps.push({operation:"observation.attach_source",inputs:{observationId,source:detail.trim()?source+":"+detail.trim():source}});
   if(method.trim())steps.push({operation:"observation.record_context",inputs:{observationId,context:method.trim()}});
   steps.push({operation:"observation.request_verification",inputs:{observationId}});
   // Each accepted action advances the encounter by one revision. Replays must use the original request.
   const commands=steps.map((step,index)=>({...step,commandId:crypto.randomUUID(),expectedRevision:revision+index}));
   attempt.current={scope,boundary:continuityBoundary(),next:0,commands};
  }
  const draft=attempt.current,ticket=epoch.current;
  if(draft.scope!==scope||draft.boundary!==continuityBoundary()){deny(401);return;}
  const current=()=>attempt.current===draft&&epoch.current===ticket&&activeScope.current===scope;
  pending.current=true;setPhase("saving");setMessage("");setOutcome(null);
  try{
   while(draft.next<draft.commands.length){
    if(!current())return;
    if(draft.boundary!==continuityBoundary()){deny(401);return;}
    const command=draft.commands[draft.next];
    const r=await fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",
     headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},
     body:JSON.stringify(command)});
    if(!current())return;
    if([401,403,404].includes(r.status)){deny(r.status);return;}
    if(r.status!==200){const why=await observationReason(r,lang);if(!current())return;setMessage(why);}
    if(r.status===400||r.status===409||r.status===422){
     attempt.current=null;
     if(draft.next>0){setValue("");setListCode(code.trim());setPhase("partial");}
     else setPhase(r.status===409?"held":"refused");
     return;
    }
    if(r.status!==200){setPhase("uncertain");return;}
    const j=await r.json();
    if(!current())return;
    if(draft.boundary!==continuityBoundary()){deny(401);return;}
    if(!Number.isSafeInteger(j.revision)||j.revision!==command.expectedRevision+1){setPhase("uncertain");return;}
    draft.next++;setRevision(j.revision);
   }
   const measured0=draft.commands[0].inputs;void explain(measured0.observationId,measured0.code,()=>epoch.current===ticket&&activeScope.current===scope);
   attempt.current=null;setValue("");setPhase("done");setMessage(String(draft.commands[draft.commands.length-1].expectedRevision+1));
  }catch{if(current())setPhase("uncertain");}
  finally{pending.current=false;}
 },[complete,revision,at,kind,code,unit,value,source,device,detail,method,base,loadedFor,scope,deny,lang,explain]);
 const list=useCallback(async()=>{
  if(pending.current||!loaded)return;const ticket=++listEpoch.current,requested=scope;
  setListPhase("loading");setListed([]);setListMore(false);
  try{
   const r=await fetch(base+"/observations?code="+encodeURIComponent(listCode.trim()),{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(ticket!==listEpoch.current||activeScope.current!==requested)return;
   if(r.status===401){deny(r.status);return;}
   if(r.status===403||r.status===404){deny(r.status);return;}
   if(r.status!==200){setListPhase("unavailable");return;}
   const j=await r.json();
   if(!Array.isArray(j.data?.observations)){setListPhase("unavailable");return;}
   if(ticket!==listEpoch.current||activeScope.current!==requested)return;
   setListed(j.data.observations);setListMore(Boolean(j.data.nextCursor));setListPhase("ready");
  }catch{if(ticket===listEpoch.current&&activeScope.current===requested)setListPhase("unavailable");}
 },[base,listCode,loaded,scope,deny]);
 const status=phase==="done"?x.done+" "+message:phase==="ready"?x.ready:x[phase];
 const bandColor=liveScore.band==="high"?"#B91C1C":liveScore.band==="medium"?"#B45309":liveScore.band==="low-medium"?"#0369A1":"#15803D";
 const bedsideLink=(target:string,label:ReactNode,primary=false)=>{
  const q=new URLSearchParams();
  if(uuid.test(patient))q.set("patientId",patient.toLowerCase());
  if(uuid.test(encounter))q.set("encounterId",encounter.toLowerCase());
  const href=q.size?`${screenPath(target)}?${q.toString()}`:screenPath(target);
  return <Link key={target} href={href} style={{display:"inline-flex",alignItems:"center",gap:"0.35rem",padding:"0.42rem 0.72rem",minHeight:"40px",borderRadius:"6px",border:primary?"1px solid var(--navy,#073656)":"1px solid var(--border-strong,#CBD5E1)",background:primary?"var(--navy,#073656)":"#FFFFFF",color:primary?"#FFFFFF":"var(--navy,#073656)",fontSize:"0.84rem",fontWeight:600,textDecoration:"none"}} onClick={e=>{
   if(!isEncounterNavigation(e)||!uuid.test(patient))return;
   setPatientHandoff(patient);
   if(uuid.test(encounter))setEncounterContext({patient,encounter});
  }}>{label}</Link>;
 };
 return <section className="syn-m06" lang={lang} data-real-screen-id="M06-S01">
  <WorkspaceHomeLink lang={lang}/>
  <header><h1>{x.title}</h1>
   <OutsideShell><button type="button" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></header>
  <p role="note">{x.note}</p>
  {uuid.test(patient)&&<>
   <PatientBanner
    name={nameOf(patient)}
    identifier={patient.slice(0,8)}
    demographics={loaded&&revision!==null?(lang==="fr"?`Séjour chargé · rév. ${revision}`:`Encounter loaded · rev. ${revision}`):undefined}
    allergy={allergyStatus}
    lang={lang}
   />
   <div className="syn-m06-actions" aria-label={lang==="fr"?"Actions cliniques au chevet":"Closed-loop bedside actions"} style={{margin:"0.6rem 0 0.9rem",flexWrap:"wrap"}}>
    {bedsideLink("M05-S01",<><FileText size={15} aria-hidden="true"/>{lang==="fr"?"Dossier patient":"Patient chart"}</>,true)}
    {bedsideLink("M09-S01",<><Pill size={15} aria-hidden="true"/>{lang==="fr"?"Feuille MAR 24 h":"24-Hr MAR"}</>)}
    {bedsideLink("M04-S04",<><BedDouble size={15} aria-hidden="true"/>{lang==="fr"?"Tableau des lits":"Bed board"}</>)}
    {bedsideLink("M10-S02",<><ClipboardList size={15} aria-hidden="true"/>{lang==="fr"?"Plan de soins":"Care plan"}</>)}
    {bedsideLink("M10-S04",<><MessagesSquare size={15} aria-hidden="true"/>{lang==="fr"?"Transmission SBAR":"SBAR handover"}</>)}
   </div>
  </>}
  <fieldset disabled={busy} style={{border:0,padding:0,margin:0,minWidth:0}}>
  <form noValidate onSubmit={e=>{e.preventDefault();void load();}}>
   <PatientPicker id="obs-patient" lang={lang} value={patient} onChange={id=>{void changeContext(id,"");}}/>
   <EncounterPicker id="obs-encounter" lang={lang} patient={patient} value={encounter} onChange={id=>{void changeContext(patient,id);}}/>
   <div className="syn-m06-actions">
    <button type="submit" disabled={busy}><RefreshCw aria-hidden="true"/>{x.load}</button>
    <button type="button" onClick={()=>{void changeContext("","");}}><Eraser aria-hidden="true"/>{x.clear}</button>
   </div>
  </form>
  <div role="status" aria-live="polite" data-clinical-status={phase}>{status}{phase!=="done"&&message&&<span> {message}</span>}</div>
  {outcome&&<div role="alert" data-observation-outcome={outcome.meaning} data-observation-alert={outcome.alert}><p><strong>{x.meaning}:</strong> {outcome.meaning==="UNREADABLE"?x.meaningNone:interpretationText(outcome.meaning,lang)}</p>
   <p>{outcome.alert==="UNREADABLE"?x.alertUnknown:outcome.alert==="NONE"?x.alertNone:handoffText(outcome.alert,lang)}{outcome.route==="ON_DUTY_TEAM"&&<> {x.alertTeam}</>}</p></div>}
  {loaded&&<div role="tablist" aria-label={lang==="fr"?"Mode de saisie":"Capture mode"} style={{display:"flex",gap:"0.5rem",margin:"0.75rem 0"}}>
   <button type="button" role="tab" aria-selected={mode==="vitals"} onClick={()=>setMode("vitals")}><Activity aria-hidden="true"/>{lang==="fr"?"Jeu de constantes (NEWS2/PEWS)":"Multiparameter Vitals Set (NEWS2/PEWS)"}</button>
   <button type="button" role="tab" aria-selected={mode==="single"} onClick={()=>setMode("single")}>{lang==="fr"?"Observation unique":"Single Observation"}</button>
  </div>}
  {loaded&&mode==="vitals"&&<form className="syn-m06-capture" noValidate onSubmit={e=>{e.preventDefault();void submitVitalsBatch();}} aria-label={lang==="fr"?"Jeu de constantes":"Multiparameter Vitals Set"}>
   <div className="syn-m06-wide" style={{display:"flex",flexDirection:"column",gap:"0.55rem",padding:"0.8rem 1rem",border:`1px solid ${bandColor}`,borderRadius:"8px",background:liveScore.band==="high"?"#FDECEC":liveScore.band==="medium"?"#FFF4D8":"#FFFFFF"}}>
    <div style={{display:"flex",justifyContent:"space-between",alignItems:"center",flexWrap:"wrap",gap:"0.75rem"}}>
     <div>
      <strong style={{color:bandColor,fontVariantNumeric:"tabular-nums"}}>{vitals.scale} {lang==="fr"?"Score":"Score"}: {liveScore.total} — {liveScore.band.toUpperCase()}</strong>
      <div style={{fontSize:"0.84rem",color:"#334155"}}>{liveScore.clinicalResponse[lang]}</div>
     </div>
     <label style={{display:"inline-flex",alignItems:"center",gap:"0.4rem",fontSize:"0.84rem"}}>
      <span>{lang==="fr"?"Échelle":"Scale"}</span>
      <select value={vitals.scale} onChange={e=>setVitals(v=>({...v,scale:e.target.value as "NEWS2"|"PEWS"}))}><option value="NEWS2">NEWS2 ({lang==="fr"?"Adulte":"Adult"})</option><option value="PEWS">PEWS ({lang==="fr"?"Pédiatrique":"Paediatric"})</option></select>
     </label>
    </div>
    {liveScore.breakdown.some(b=>b.score>0)&&<div style={{display:"flex",flexWrap:"wrap",gap:"0.35rem",fontSize:"0.78rem",fontVariantNumeric:"tabular-nums"}}>
     {liveScore.breakdown.filter(b=>b.score>0).map(b=><span key={b.parameter} style={{padding:"0.15rem 0.5rem",borderRadius:"4px",border:`1px solid ${b.score>=3?"#B91C1C":"#CBD5E1"}`,background:b.score>=3?"#FEE2E2":"#FFFFFF",color:b.score>=3?"#991B1B":"#073656",fontWeight:600}}>{b.parameter}: {b.value} (+{b.score})</span>)}
    </div>}
   </div>
   <label>{lang==="fr"?"Fréquence respiratoire (/min)":"Respiratory Rate (/min)"}<input type="number" min={0} max={120} step={1} inputMode="numeric" value={vitals.rr} onChange={e=>setVitals(v=>({...v,rr:e.target.value}))} placeholder="12–20"/></label>
   <label>{lang==="fr"?"SpO2 (%)":"SpO2 (%)"}<input type="number" min={0} max={100} step="0.1" inputMode="decimal" value={vitals.spo2} onChange={e=>setVitals(v=>({...v,spo2:e.target.value}))} placeholder={vitals.spo2Scale2?"88–92":"96–100"}/></label>
   <label style={{display:"flex",alignItems:"center",gap:"0.45rem"}}><input type="checkbox" checked={vitals.onO2} onChange={e=>setVitals(v=>({...v,onO2:e.target.checked}))}/>{lang==="fr"?"Sous oxygène supplémentaire":"On supplemental O₂"}</label>
   {vitals.scale==="NEWS2"&&<label style={{display:"flex",alignItems:"center",gap:"0.45rem"}}><input type="checkbox" checked={vitals.spo2Scale2} onChange={e=>setVitals(v=>({...v,spo2Scale2:e.target.checked}))}/>{lang==="fr"?"Échelle 2 SpO₂ (BPCO / cible 88–92 %)":"SpO₂ Scale 2 (hypercapnic 88–92%)"}</label>}
   <label>{lang==="fr"?"PA Systolique (mmHg)":"Systolic BP (mmHg)"}<input type="number" min={20} max={300} step={1} inputMode="numeric" value={vitals.sbp} onChange={e=>setVitals(v=>({...v,sbp:e.target.value}))} placeholder="115"/></label>
   <label>{lang==="fr"?"PA Diastolique (mmHg)":"Diastolic BP (mmHg)"}<input type="number" min={10} max={220} step={1} inputMode="numeric" value={vitals.dbp} onChange={e=>setVitals(v=>({...v,dbp:e.target.value}))} placeholder="75"/></label>
   <label>{lang==="fr"?"Pouls / FC (/min)":"Heart Rate (/min)"}<input type="number" min={0} max={300} step={1} inputMode="numeric" value={vitals.hr} onChange={e=>setVitals(v=>({...v,hr:e.target.value}))} placeholder="72"/></label>
   <label>{lang==="fr"?"Température (°C)":"Temperature (°C)"}<input type="number" min={25} max={46} step="0.1" inputMode="decimal" value={vitals.temp} onChange={e=>setVitals(v=>({...v,temp:e.target.value}))} placeholder="36.8"/></label>
   <label>{lang==="fr"?"Conscience (AVPU)":"Consciousness (AVPU)"}<select value={vitals.avpu} onChange={e=>setVitals(v=>({...v,avpu:e.target.value as AvpuLevel}))}><option value="A">A — Alert</option><option value="C">C — New Confusion</option><option value="V">V — Voice</option><option value="P">P — Pain</option><option value="U">U — Unresponsive</option></select></label>
   {vitals.scale==="PEWS"&&<>
    <label>{lang==="fr"?"PEWS Comportement (0–3)":"PEWS Behaviour (0–3)"}<select value={vitals.pewsBehavior} onChange={e=>setVitals(v=>({...v,pewsBehavior:Number(e.target.value) as 0|1|2|3}))}><option value={0}>0 — {lang==="fr"?"Normal / joueur":"Playing / appropriate"}</option><option value={1}>1 — {lang==="fr"?"Somnolent":"Sleeping"}</option><option value={2}>2 — {lang==="fr"?"Irritable":"Irritable"}</option><option value={3}>3 — {lang==="fr"?"Léthargique / confus":"Lethargic / confused"}</option></select></label>
    <label>{lang==="fr"?"PEWS Cardiovasculaire (0–3)":"PEWS Cardiovascular (0–3)"}<select value={vitals.pewsCardio} onChange={e=>setVitals(v=>({...v,pewsCardio:Number(e.target.value) as 0|1|2|3}))}><option value={0}>0 — {lang==="fr"?"Rose / TRC 1–2 s":"Pink / CRT 1–2s"}</option><option value={1}>1 — {lang==="fr"?"Pâle / TRC 3 s":"Pale / CRT 3s"}</option><option value={2}>2 — {lang==="fr"?"Gris / TRC 4 s":"Grey / CRT 4s"}</option><option value={3}>3 — {lang==="fr"?"Gris marbré / TRC ≥ 5 s":"Grey mottled / CRT ≥5s"}</option></select></label>
    <label>{lang==="fr"?"PEWS Respiratoire (0–3)":"PEWS Respiratory (0–3)"}<select value={vitals.pewsResp} onChange={e=>setVitals(v=>({...v,pewsResp:Number(e.target.value) as 0|1|2|3}))}><option value={0}>0 — {lang==="fr"?"Normal":"Normal"}</option><option value={1}>1 — {lang==="fr"?"FR > 10 au-dessus / O₂":"RR >10 above / O₂"}</option><option value={2}>2 — {lang==="fr"?"FR > 20 / tirage":"RR >20 / retractions"}</option><option value={3}>3 — {lang==="fr"?"Détresse / apnée":"Distress / apnea"}</option></select></label>
    <label style={{display:"flex",alignItems:"center",gap:"0.45rem"}}><input type="checkbox" checked={vitals.pewsPersistent} onChange={e=>setVitals(v=>({...v,pewsPersistent:e.target.checked}))}/>{lang==="fr"?"Aérosols q15min ou vomissements persistants (+2)":"Persistent q15min nebs / vomiting (+2)"}</label>
   </>}
   <FacilityDateTimeInput label={x.at} lang={lang} value={at} onChange={setAt}/>
   <button type="submit" disabled={busy||!vitalsDirty}><Save aria-hidden="true"/>{lang==="fr"?"Enregistrer le jeu de constantes":"Record Vitals Set"}</button>
  </form>}
  {loaded&&mode==="single"&&<form className="syn-m06-capture" noValidate onSubmit={e=>{e.preventDefault();void submit();}} aria-label={x.title}>
   <fieldset disabled={attempt.current!==null} style={{border:0,padding:0,margin:0,minWidth:0,display:"contents"}}>
   <label>{x.preset}<select value={PRESETS.some(p=>p[0]===code)?code:""} onChange={e=>{const p=PRESETS.find(q=>q[0]===e.target.value);setCode(p?p[0]:"");setUnit(p?p[1]:"");if(p)setKind("numeric");}}>
    <option value="">{x.presetNone}</option>{PRESETS.map(p=><option key={p[0]} value={p[0]}>{lang==="fr"?p[3]:p[2]} ({p[1]})</option>)}</select></label>
   <label>{x.code}<input value={code} maxLength={128} onChange={e=>setCode(e.target.value)} autoComplete="off"/></label>
   <label>{x.kind}<select value={kind} onChange={e=>setKind(e.target.value as Kind)}>
    <option value="numeric">{x.numeric}</option><option value="text">{x.text}</option><option value="categorical">{x.categorical}</option></select></label>
   <label>{x.value}<input value={value} maxLength={256} inputMode={kind==="numeric"?"decimal":"text"} onChange={e=>setValue(e.target.value)} autoComplete="off"/></label>
   <label>{x.unit}<input value={unit} maxLength={64} onChange={e=>setUnit(e.target.value)} autoComplete="off"/></label>
   <FacilityDateTimeInput label={x.at} lang={lang} value={at} onChange={setAt}/>
   <label>{x.method}<input value={method} maxLength={256} onChange={e=>setMethod(e.target.value)} autoComplete="off"/></label>
   <label>{x.source}<select value={source} onChange={e=>setSource(e.target.value as (typeof SOURCES)[number])}>
    {SOURCES.map(s=><option key={s} value={s}>{x[s]}</option>)}</select></label>
   {source==="DEVICE_VERIFIED"&&<label>{x.device}<input value={device} maxLength={128} onChange={e=>setDevice(e.target.value)} autoComplete="off"/></label>}
   <label>{x.detail}<input value={detail} maxLength={100} onChange={e=>setDetail(e.target.value)} autoComplete="off"/></label>
   </fieldset>
   {missing.length>0&&attempt.current===null&&<p className="syn-m06-wide">{x.missing} {missing.join(", ")}</p>}
   <button type="submit" disabled={busy||!complete}><Save aria-hidden="true"/>{attempt.current?x.retry:x.submit}</button>
  </form>}
  {loaded&&<section aria-label={x.listTitle}><h2>{x.listTitle}</h2>
   <label>{x.listCode}<input id="ob-list-code" value={listCode} maxLength={128} onChange={e=>setListCode(e.target.value)} autoComplete="off"/></label>
   <div className="syn-m06-actions"><button type="button" disabled={listPhase==="loading"||!listCode.trim()} aria-describedby={listCode.trim()?undefined:"ob-list-need"} onClick={()=>void list()}><List aria-hidden="true"/>{x.listShow}</button>{!listCode.trim()&&<small id="ob-list-need"> {x.listNeed}</small>}</div>
   <div role="status" aria-live="polite" data-list-status={listPhase}>{listPhase==="idle"?x.listIdle:listPhase==="ready"?(listed.length?listMore?x.listMore:"":x.listEmpty):x[listPhase]}</div>
   {listed.length>0&&<div className="syn-m06-scroll"><table><thead><tr><th>{x.code}</th><th>{x.value}</th><th>{x.unit}</th><th>{x.at}</th><th>{x.status}</th><th>{x.meaning}</th></tr></thead>
    <tbody>{listed.map(o=><tr key={o.id} data-observation-id={o.id}><td>{o.code}</td><td>{o.value}</td><td>{o.unit}</td><td>{o.measuredAt}</td><td>{stateLabel(o.status,lang)}</td><td>{interpretationText(o.interpretation,lang)}</td></tr>)}</tbody></table></div>}
  </section>}
  </fieldset>
  {dialog}
 </section>;
}
