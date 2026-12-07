"use client";
/**
 * Unified single-patient clinical chart for an opened encounter:
 * patient header (demographics, ward/bed, all active allergies, print summary)
 * and 5 clinical tabs (Overview & Vitals, Notes & Diagnoses, Medications & Dispensing,
 * Lab & Imaging, Referrals & Follow-up).
 *
 * Read-only aggregation over existing same-origin BFF routes. No reference range or
 * clinical threshold lives here; a value is flagged only when the clinical service
 * itself marked it critical/abnormal. Any gated or unauthorized read degrades cleanly.
 */
import Link from "next/link";
import {useCallback,useEffect,useMemo,useState} from "react";
import {
 AlertTriangle,BedDouble,CalendarPlus,ClipboardList,FilePlus2,FileText,FlaskConical,
 HeartPulse,Lock,LogOut,Pill,Printer,ScanLine,Send,ShieldAlert,ShieldCheck,Stethoscope,TestTube2,User
} from "lucide-react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {allergyCall} from "../../lib/allergies/client";
import {ageYears,sexLabel} from "../../lib/registry/patient-search";
import {stateLabel} from "../../lib/clinical/server-message";
import {interpretationText} from "../../lib/observations/source-reasons.mjs";
import {showTime} from "../../lib/facility-profile";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {setEncounterContext} from "../encounters/encounter-context";
import {setAllergyContext} from "../allergies/allergy-context";
import {useSidebarRoutes} from "../app-shell/ShellControls";
import {TabList,TabPanel,type TabItem} from "../dashboards/kit/Controls";
import VitalsTrendChart from "../observations/VitalsTrendChart";
import "./consultation-overview.css";

type Lang="en"|"fr";
type TabKey="vitals"|"notes"|"meds"|"diagnostics"|"followup";
type ReadStatus="loading"|"ready"|"denied"|"unavailable";

type Obs={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
type NoteMeta={id:string;status:string;title:string;confidential:boolean};
type FullNote={id:string;status:string;author:string;title:string;body:string;confidential:boolean;sections?:Record<string,string>};
type Identity={name:string|null;dob:string|null;age:number|null;sex:string|null;provisional:boolean};
type Placement={ward:string|null;bed:string|null;assignedAt:string|null};
type AllergyItem={clinicalStatus:string|null;verificationStatus:string;criticality:string|null;substance:{display:string|null;text:string|null}};
type AllergySummary={assessmentState:string;entries:AllergyItem[]};
type Diagnosis={diagnosisId:string;codeSystem?:string;code:string;display:string;certainty?:string;role?:string;status:string};
type MedOrder={orderId:string;medication:string;doseLine:string;status:string;priority:string;openStop:boolean;reviewRequired:boolean;updatedAt:string|null};
type DispenseRow={dispenseId:string;status:string;quantity:string;unit:string;handedOverAt:string|null;handedOverQuantity:string|null;handedOverUnit:string|null};
type LabOrder={orderId:string;status:string;priority:string;tests:string[];specimenStatus:string|null;requestedAt:string|null};
type LabResult={resultId:string;testCode:string;analyteCode:string;value:string;unit:string;interpretation:string;status:string;verifiedAt:string|null};
type ImagingReq={requestId:string;accessionNumber:string;procedureDisplay:string;modalityCode:string;priority:string;lifecycleState:string;screeningState:string};
type ImagingRes={id:string;requestId:string;accessionNumber:string;procedureDisplay:string;criticalFinding:boolean;verifiedAt:string|null;kind:string};
type ReferralRow={id:string;status:string;urgency:string;side:string;specialty:string;updatedAt:string|null};
type AppointmentRow={id:string;status:string;startsAt:string|null;resourceCode:string};

const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/i;

/** Same codes the capture form offers; the server owns every unit and limit. */
const VITALS=[
 {key:"temp",codes:["BODY_TEMPERATURE"],en:"Temperature",fr:"Température"},
 {key:"pulse",codes:["HEART_RATE"],en:"Pulse",fr:"Pouls"},
 {key:"resp",codes:["RESPIRATORY_RATE"],en:"Respiratory rate",fr:"Fréquence respiratoire"},
 {key:"bp",codes:["BP_SYSTOLIC","BP_DIASTOLIC"],en:"Blood pressure",fr:"Pression artérielle"},
 {key:"spo2",codes:["SPO2_ROOM_AIR"],en:"SpO2 (room air)",fr:"SpO2 (air ambiant)"},
 {key:"spo2o2",codes:["SPO2_ON_OXYGEN"],en:"SpO2 (on O2)",fr:"SpO2 (sous O2)"},
 {key:"avpu",codes:["AVPU"],en:"Consciousness (AVPU)",fr:"Conscience (AVPU)"},
 {key:"glu",codes:["BLOOD_GLUCOSE"],en:"Blood glucose",fr:"Glycémie"},
 {key:"wt",codes:["BODY_WEIGHT"],en:"Weight",fr:"Poids"},
 {key:"ht",codes:["HEIGHT"],en:"Height",fr:"Taille"},
 {key:"pain",codes:["PAIN_SCORE"],en:"Pain",fr:"Douleur"}
] as const;

const LAB_STAGES=["REQUESTED","COLLECTED","RECEIVED","PROCESSED","VERIFIED"] as const;

const T={
 en:{
  workspace:"Single-patient clinical chart",banner:"Patient",age:"yrs",dob:"DOB",ref:"Ref.",provisional:"Provisional",
  unknown:"Name not known",ward:"Ward",bed:"Bed",outpatient:"Outpatient / No bed",print:"Print summary",
  allergies:"Active allergies",high:"high risk",
  NOT_ASSESSED:"Allergies not yet assessed",UNKNOWN:"Allergy status unknown",NO_KNOWN_ALLERGIES:"No known allergies",HAS_ALLERGIES:"Has allergies",
  tabsLabel:"Clinical chart sections",
  tab_vitals:"Overview & Vitals",tab_notes:"Notes & Diagnoses",tab_meds:"Medications & Dispensing",tab_diagnostics:"Lab & Imaging",tab_followup:"Referrals & Follow-up",
  vitals:"Latest vitals",noVitals:"No vitals recorded for this encounter yet.",trend:"Trend",chartFor:"Show trend for",
  alerts:"Needs attention",unverified:"Not yet verified",critical:"Critical value",critNote:"Recorded as critical by the clinical service",
  actions:"Quick clinical actions",
  a_note:"Write Note",a_dx:"Record Diagnosis",a_rx:"Prescribe",a_lab:"Order Lab",a_img:"Order Imaging",
  a_allergy:"Allergies",a_refer:"Refer",a_followup:"Follow-up",a_discharge:"Discharge",
  diagnoses:"Active encounter diagnoses",noDiagnoses:"No active diagnoses recorded for this encounter.",
  dxCode:"Code",dxDisplay:"Diagnosis",dxCertainty:"Certainty",dxRole:"Role",dxStatus:"Status",
  notes:"Clinical notes",noNotes:"No notes yet for this encounter.",readNote:"Read note",hideNote:"Hide note",openEditor:"Open in editor",
  noteLoading:"Loading note…",noteFailed:"This note could not be loaded.",confidential:"Confidential",noteBody:"Note body",noteAuthor:"Author",
  meds:"Medications & pharmacy dispensing",noMeds:"No medication orders recorded for this patient.",
  colMed:"Medication",colDose:"Dose / Route / Freq",colOrderStatus:"Order status",colDispense:"Dispense status",colHandover:"Handover",colOpen:"Open",
  openOrder:"View order",noDispense:"Not yet dispensed",handedOver:"Handed over",openStop:"Open stop",reviewReq:"Review required",
  labTitle:"Laboratory orders & verified results",noLab:"No laboratory orders for this patient.",
  colTests:"Tests",colOrderStep:"Order progress",colSpecimen:"Specimen",colResults:"Verified results",colAction:"Act on result",
  noResults:"Awaiting verified results",viewReport:"View report",followUpLab:"Order follow-up lab",
  imgTitle:"Imaging requests & verified reports",noImg:"No imaging orders or reports for this patient.",
  colAccession:"Accession",colProcedure:"Procedure",colModality:"Modality",colLifecycle:"Acquisition / Status",colFinding:"Report / Findings",
  criticalFinding:"Critical finding",verifiedReport:"Verified report",
  refTitle:"Referrals",noRefs:"No referrals for this patient.",colUrgency:"Urgency",colSide:"Side",colUpdated:"Updated",
  apptTitle:"Scheduled appointments",noAppts:"No scheduled appointments for this patient.",colWhen:"Starts at",colResource:"Clinic / Resource",
  quickFollowup:"Care coordination actions",dischargePlan:"Discharge planning",
  loading:"Loading…",denied:"Your role cannot read this section.",unavailable:"This clinical service is not currently available.",
  stage_REQUESTED:"Requested",stage_COLLECTED:"Collected",stage_RECEIVED:"Received",stage_PROCESSED:"Processed",stage_VERIFIED:"Verified",
 },
 fr:{
  workspace:"Dossier clinique du patient",banner:"Patient",age:"ans",dob:"Né(e) le",ref:"Réf.",provisional:"Provisoire",
  unknown:"Nom inconnu",ward:"Service",bed:"Lit",outpatient:"Ambulatoire / Sans lit",print:"Imprimer le résumé",
  allergies:"Allergies actives",high:"risque élevé",
  NOT_ASSESSED:"Allergies non évaluées",UNKNOWN:"Statut des allergies inconnu",NO_KNOWN_ALLERGIES:"Aucune allergie connue",HAS_ALLERGIES:"Allergies présentes",
  tabsLabel:"Sections du dossier clinique",
  tab_vitals:"Aperçu & Constantes",tab_notes:"Notes & Diagnostics",tab_meds:"Médicaments & Dispensation",tab_diagnostics:"Labo & Imagerie",tab_followup:"Orientations & Suivi",
  vitals:"Dernières constantes",noVitals:"Aucune constante enregistrée pour cette consultation.",trend:"Tendance",chartFor:"Afficher la tendance de",
  alerts:"À surveiller",unverified:"Non vérifiée",critical:"Valeur critique",critNote:"Marquée critique par le service clinique",
  actions:"Actions cliniques rapides",
  a_note:"Écrire une note",a_dx:"Enregistrer diagnostic",a_rx:"Prescrire",a_lab:"Demander un examen",a_img:"Demander imagerie",
  a_allergy:"Allergies",a_refer:"Orienter",a_followup:"Suivi",a_discharge:"Sortie",
  diagnoses:"Diagnostics actifs de la consultation",noDiagnoses:"Aucun diagnostic actif enregistré pour cette consultation.",
  dxCode:"Code",dxDisplay:"Diagnostic",dxCertainty:"Certitude",dxRole:"Rôle",dxStatus:"Statut",
  notes:"Notes cliniques",noNotes:"Aucune note pour cette consultation.",readNote:"Lire la note",hideNote:"Masquer",openEditor:"Ouvrir dans l’éditeur",
  noteLoading:"Chargement de la note…",noteFailed:"Impossible de charger cette note.",confidential:"Confidentielle",noteBody:"Contenu de la note",noteAuthor:"Auteur",
  meds:"Médicaments & dispensation pharmaceutique",noMeds:"Aucune prescription enregistrée pour ce patient.",
  colMed:"Médicament",colDose:"Dose / Voie / Fréq.",colOrderStatus:"Statut prescription",colDispense:"Statut dispensation",colHandover:"Remise",colOpen:"Ouvrir",
  openOrder:"Voir la prescription",noDispense:"Non encore dispensé",handedOver:"Remis",openStop:"Arrêt en cours",reviewReq:"Revue requise",
  labTitle:"Demandes de laboratoire & résultats vérifiés",noLab:"Aucune demande de laboratoire pour ce patient.",
  colTests:"Examens",colOrderStep:"Avancement",colSpecimen:"Échantillon",colResults:"Résultats vérifiés",colAction:"Agir sur le résultat",
  noResults:"En attente de résultats vérifiés",viewReport:"Voir le rapport",followUpLab:"Examen de suivi",
  imgTitle:"Demandes d’imagerie & comptes rendus vérifiés",noImg:"Aucune demande ou compte rendu d’imagerie pour ce patient.",
  colAccession:"Accession",colProcedure:"Examen",colModality:"Modalité",colLifecycle:"Acquisition / Statut",colFinding:"Compte rendu",
  criticalFinding:"Résultat critique",verifiedReport:"Compte rendu vérifié",
  refTitle:"Orientations",noRefs:"Aucune orientation pour ce patient.",colUrgency:"Urgence",colSide:"Équipe",colUpdated:"Mis à jour",
  apptTitle:"Rendez-vous programmés",noAppts:"Aucun rendez-vous programmé pour ce patient.",colWhen:"Début",colResource:"Consultation / Ressource",
  quickFollowup:"Actions de coordination des soins",dischargePlan:"Planification de sortie",
  loading:"Chargement…",denied:"Votre rôle ne permet pas de lire cette section.",unavailable:"Ce service clinique n’est pas disponible actuellement.",
  stage_REQUESTED:"Demandé",stage_COLLECTED:"Prélevé",stage_RECEIVED:"Reçu",stage_PROCESSED:"Traité",stage_VERIFIED:"Vérifié",
 }
} as const;

const QUICK_ACTIONS=[
 ["note","M05-S02",FilePlus2,"a_note"],
 ["dx","M05-S03",Stethoscope,"a_dx"],
 ["rx","M08-S03",Pill,"a_rx"],
 ["lab","M11-S02",TestTube2,"a_lab"],
 ["img","M12-S02",ScanLine,"a_img"],
 ["allergy","M07-S02",ShieldAlert,"a_allergy"],
 ["refer","M16-S02",Send,"a_refer"],
 ["followup","M02-S02",CalendarPlus,"a_followup"],
 ["discharge","M04-S06",LogOut,"a_discharge"],
] as const;

const isCritical=(o?:Obs)=>o?.interpretation==="CRITICAL_LOW"||o?.interpretation==="CRITICAL_HIGH";
const str=(v:unknown)=>typeof v==="string"&&v.trim()?v.trim():"";

function latest(rows:Obs[]):Obs|null{
 const time=(o:Obs)=>Date.parse(o.measuredAt)||0;
 const pick=(list:Obs[])=>list.reduce<Obs|null>((a,o)=>!a||time(o)>time(a)?o:a,null);
 return pick(rows.filter(o=>o.status==="VERIFIED"))??pick(rows.filter(o=>!/^(REJECTED|INVALIDATED|CORRECTED|SUPERSEDED)/.test(o.status)));
}

async function fetchStatus(url:string,signal:AbortSignal):Promise<{status:number;body:unknown}>{
 try{
  const r=await fetch(url,{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});
  if(r.status!==200)return {status:r.status,body:null};
  const body:unknown=await r.json();
  return {status:200,body};
 }catch{return {status:0,body:null};}
}

async function getJson(url:string,signal:AbortSignal):Promise<Record<string,unknown>|null>{
 const r=await fetchStatus(url,signal);
 return r.status===200&&r.body&&typeof r.body==="object"&&!Array.isArray(r.body)?r.body as Record<string,unknown>:null;
}

function listFrom(body:unknown,keys:string[]):Record<string,unknown>[]|null{
 if(Array.isArray(body))return body.filter((x):x is Record<string,unknown>=>Boolean(x&&typeof x==="object"));
 if(body&&typeof body==="object"){
  const obj=body as Record<string,unknown>;
  for(const k of keys){
   if(Array.isArray(obj[k]))return (obj[k] as unknown[]).filter((x):x is Record<string,unknown>=>Boolean(x&&typeof x==="object"));
  }
 }
 return null;
}

function safeHref(screen:string,params:Record<string,string|undefined>):string|null{
 let base="";
 try{base=screenPath(screen);}catch{return null;}
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(params))if(v)q.set(k,v);
 return q.size?`${base}?${q.toString()}`:base;
}

function formatDose(o:Record<string,unknown>):string{
 const parts:string[]=[];
 const fhir=o.fhir&&typeof o.fhir==="object"?o.fhir as Record<string,unknown>:null;
 const instr=Array.isArray(fhir?.dosageInstruction)&&fhir.dosageInstruction[0]&&typeof fhir.dosageInstruction[0]==="object"
  ?fhir.dosageInstruction[0] as Record<string,unknown>:null;
 if(instr){
  const dar=Array.isArray(instr.doseAndRate)&&instr.doseAndRate[0]&&typeof instr.doseAndRate[0]==="object"?instr.doseAndRate[0] as Record<string,unknown>:null;
  const dq=dar?.doseQuantity&&typeof dar.doseQuantity==="object"?dar.doseQuantity as Record<string,unknown>:null;
  if(dq?.value!=null)parts.push(`${dq.value} ${str(dq.code)||str(dq.unit)}`.trim());
  const route=(instr.route as {coding?:{code?:string;display?:string}[]}|undefined)?.coding?.[0];
  if(route)parts.push(str(route.display)||str(route.code));
  const freq=(instr.timing as {code?:{coding?:{code?:string;display?:string}[]}}|undefined)?.code?.coding?.[0];
  if(freq)parts.push(str(freq.display)||str(freq.code));
 }
 if(!parts.length){
  if(o.dose!=null||o.doseQuantity!=null)parts.push(`${o.dose??o.doseQuantity} ${str(o.doseUnit)||str(o.unitCode)}`.trim());
  if(str(o.route)||str(o.routeCode))parts.push(str(o.route)||str(o.routeCode));
  if(str(o.frequency)||str(o.frequencyCode))parts.push(str(o.frequency)||str(o.frequencyCode));
 }
 return parts.filter(Boolean).join(" · ")||"—";
}

function labStageIndex(status:string):number{
 const s=status.toUpperCase();
 if(s==="VERIFIED"||s==="AMENDED"||s==="RELEASED")return 4;
 if(s==="PROCESSED"||s==="ENTERED")return 3;
 if(s==="RECEIVED")return 2;
 if(s==="COLLECTED")return 1;
 return 0;
}

function interpTone(code:string):string{
 const u=code.toUpperCase();
 if(u.includes("CRITICAL")||u==="HH"||u==="LL"||u==="AA")return "cvw-tag-danger";
 if(u==="HIGH"||u==="LOW"||u==="H"||u==="L"||u==="ABNORMAL"||u==="A")return "cvw-tag-warn";
 if(u==="NORMAL"||u==="N")return "cvw-tag-ok";
 return "";
}

export default function ConsultationOverview({
 patientId,encounterId,locale,onWriteNote,statuses
}:{
 patientId:string;encounterId:string;locale:Lang;onWriteNote?:()=>void;statuses?:Record<string,string>;
}){
 const t=T[locale];
 const sidebar=useSidebarRoutes();
 const [activeTab,setActiveTab]=useState<TabKey>("vitals");

 // Header & Overview state
 const [who,setWho]=useState<Identity|null>(null);
 const [placement,setPlacement]=useState<Placement|null|"none">(null);
 const [allergy,setAllergy]=useState<AllergySummary|null>(null);
 const [obs,setObs]=useState<Record<string,Obs[]>>({});
 const [done,setDone]=useState(false);
 const [chart,setChart]=useState("");
 const [chartCode,setChartCode]=useState("");

 // Notes & Diagnoses state
 const [notes,setNotes]=useState<NoteMeta[]|null>(null);
 const [dxStatus,setDxStatus]=useState<ReadStatus>("loading");
 const [diagnoses,setDiagnoses]=useState<Diagnosis[]>([]);
 const [openNotes,setOpenNotes]=useState<Record<string,"loading"|"failed"|FullNote>>({});

 // Medications & Dispensing state
 const [medStatus,setMedStatus]=useState<ReadStatus>("loading");
 const [medOrders,setMedOrders]=useState<MedOrder[]>([]);
 const [dispenses,setDispenses]=useState<Record<string,DispenseRow[]>>({});

 // Lab & Imaging state
 const [labStatus,setLabStatus]=useState<ReadStatus>("loading");
 const [labOrders,setLabOrders]=useState<LabOrder[]>([]);
 const [labResults,setLabResults]=useState<Record<string,LabResult[]>>({});
 const [imgStatus,setImgStatus]=useState<ReadStatus>("loading");
 const [imgRequests,setImgRequests]=useState<ImagingReq[]>([]);
 const [imgResults,setImgResults]=useState<ImagingRes[]>([]);

 // Referrals & Follow-up state
 const [refStatus,setRefStatus]=useState<ReadStatus>("loading");
 const [referrals,setReferrals]=useState<ReferralRow[]>([]);
 const [apptStatus,setApptStatus]=useState<ReadStatus>("loading");
 const [appointments,setAppointments]=useState<AppointmentRow[]>([]);

 const moduleAllowed=useCallback((mod:string)=>!statuses||statuses[mod]==="available"||statuses[mod]==="check",[statuses]);

 const handoffContext=useCallback((includeAllergy=false,triggerWriteNote=false)=>{
  setEncounterContext({patient:patientId,encounter:encounterId});
  setPatientHandoff(patientId);
  if(includeAllergy)setAllergyContext({patient:patientId});
  if(triggerWriteNote)onWriteNote?.();
 },[patientId,encounterId,onWriteNote]);

 useEffect(()=>{
  if(!uuid.test(patientId)||!uuid.test(encounterId))return;
  const abort=new AbortController(),{signal}=abort;
  const pidLower=patientId.toLowerCase();

  setWho(null);setPlacement(null);setAllergy(null);setObs({});setNotes(null);setDone(false);setChart("");setOpenNotes({});
  setDxStatus("loading");setDiagnoses([]);
  setMedStatus("loading");setMedOrders([]);setDispenses({});
  setLabStatus("loading");setLabOrders([]);setLabResults({});
  setImgStatus("loading");setImgRequests([]);setImgResults([]);
  setRefStatus("loading");setReferrals([]);
  setApptStatus("loading");setAppointments([]);

  void (async()=>{
   const base=`/api/clinical/longitudinal/${patientId}/${encounterId}/`;

   // 1. Demographics
   const identity=getJson("/api/registry/proxy/read/"+encodeURIComponent(patientId),signal).then(v=>{
    if(!v||v.patientId!==patientId||signal.aborted)return;
    const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null;
    const est=Number.isInteger(v.estimatedAgeYears)?Number(v.estimatedAgeYears):null;
    setWho({
     name:typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null,
     dob,age:ageYears(dob)??est,
     sex:typeof v.administrativeSex==="string"?v.administrativeSex:null,
     provisional:v.identityStatus==="PROVISIONAL"
    });
   });

   // 2. Ward / Bed placement
   const place=fetchStatus("/api/beds/proxy/placement/"+encodeURIComponent(encounterId),signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===200&&r.body&&typeof r.body==="object"&&!Array.isArray(r.body)){
     const b=r.body as Record<string,unknown>;
     const ward=str(b.ward)||null,bed=str(b.bed)||null;
     setPlacement(ward||bed?{ward,bed,assignedAt:str(b.assignedAt)||null}:"none");
    }else if(r.status===404){setPlacement("none");}
   });

   // 3. Allergies
   const allergies=allergyCall<AllergySummary>("GET","summary/"+patientId).then(r=>{
    if(r.ok&&!signal.aborted&&r.data&&typeof r.data.assessmentState==="string"){
     setAllergy({assessmentState:r.data.assessmentState,entries:Array.isArray(r.data.entries)?r.data.entries:[]});
    }
   });

   // 4. Note index
   const noteIndex=getJson(base+"note-index",signal).then(v=>{
    const list=(v?.data as {notes?:NoteMeta[]}|undefined)?.notes;
    if(!signal.aborted)setNotes(Array.isArray(list)?list:null);
   });

   // 5. Vitals observations (all 12 codes)
   const codes=VITALS.flatMap(v=>v.codes);
   const reads=codes.map(code=>getJson(base+"observations?code="+encodeURIComponent(code)+"&limit=50",signal).then(v=>{
    const rows=(v?.data as {observations?:Obs[]}|undefined)?.observations;
    if(Array.isArray(rows)&&rows.length&&!signal.aborted)setObs(prev=>({...prev,[code]:rows}));
   }));

   // 6. Encounter diagnoses
   const dxRead=fetchStatus("/api/diagnoses/proxy/lineage/"+encodeURIComponent(encounterId),signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setDxStatus("denied");return;}
    if(r.status!==200){setDxStatus("unavailable");return;}
    const list=listFrom(r.body,["diagnoses","items"]);
    if(!list){setDxStatus("unavailable");return;}
    setDiagnoses(list.map(d=>({
     diagnosisId:str(d.diagnosisId)||str(d.id),
     codeSystem:str(d.codeSystem),
     code:str(d.code),
     display:str(d.display)||str(d.text)||"—",
     certainty:str(d.certainty),
     role:str(d.role),
     status:str(d.status)||"ACTIVE"
    })).filter(d=>d.diagnosisId||d.code||d.display!=="—"));
    setDxStatus("ready");
   });

   // 7. Medication orders + Pharmacy dispenses (up to 12 orders)
   const medRead=moduleAllowed("M08")?fetchStatus("/api/medication/proxy/patientOrders/"+encodeURIComponent(patientId),signal).then(async r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setMedStatus("denied");return;}
    if(r.status!==200){setMedStatus("unavailable");return;}
    const list=listFrom(r.body,["items","orders"]);
    if(!list){setMedStatus("unavailable");return;}
    const parsed:MedOrder[]=list.map(o=>{
     const fhir=o.fhir&&typeof o.fhir==="object"?o.fhir as Record<string,unknown>:null;
     const ref=fhir?.medicationReference&&typeof fhir.medicationReference==="object"?fhir.medicationReference as Record<string,unknown>:null;
     return {
      orderId:str(o.orderId)||str(o.id),
      medication:str(o.medication)||str(ref?.display)||str(o.productCode)||"—",
      doseLine:formatDose(o),
      status:str(o.status)||"—",
      priority:str(o.priority),
      openStop:o.openStop===true,
      reviewRequired:o.reviewRequired===true,
      updatedAt:str(o.updatedAt)||null
     };
    }).filter(o=>uuid.test(o.orderId));
    setMedOrders(parsed);
    setMedStatus("ready");
    if(moduleAllowed("M13")){
     const subset=parsed.slice(0,12);
     await Promise.allSettled(subset.map(async ord=>{
      const dr=await fetchStatus("/api/pharmacy/proxy/orders/"+encodeURIComponent(ord.orderId)+"/dispenses",signal);
      if(signal.aborted||dr.status!==200)return;
      const dlist=listFrom(dr.body,["dispenses","items"]);
      if(!dlist)return;
      const mapped:DispenseRow[]=dlist.map(d=>({
       dispenseId:str(d.dispenseId)||str(d.id),
       status:str(d.status)||"—",
       quantity:d.quantity!=null?String(d.quantity):"",
       unit:str(d.unit)||str(d.unitCode),
       handedOverAt:str(d.handedOverAt)||null,
       handedOverQuantity:d.handedOverQuantity!=null?String(d.handedOverQuantity):null,
       handedOverUnit:str(d.handedOverUnitCode)||str(d.unit)||null
      }));
      if(!signal.aborted)setDispenses(prev=>({...prev,[ord.orderId]:mapped}));
     }));
    }
   }):(setMedStatus("unavailable"),Promise.resolve());

   // 8. Lab orders + verified results (up to 10 orders)
   const labRead=moduleAllowed("M11")?fetchStatus("/api/lab/proxy/patients/"+encodeURIComponent(patientId)+"/orders",signal).then(async r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setLabStatus("denied");return;}
    if(r.status!==200){setLabStatus("unavailable");return;}
    const list=listFrom(r.body,["orders","items"]);
    if(!list){setLabStatus("unavailable");return;}
    const parsed:LabOrder[]=list.map(o=>{
     const specs=Array.isArray(o.specimens)?o.specimens.filter((x):x is Record<string,unknown>=>Boolean(x&&typeof x==="object")):[];
     const tests=Array.isArray(o.tests)?o.tests.map(x=>typeof x==="string"?x:str((x as Record<string,unknown>)?.testCode)).filter(Boolean):[];
     return {
      orderId:str(o.orderId)||str(o.id),
      status:str(o.status)||"REQUESTED",
      priority:str(o.priority),
      tests,
      specimenStatus:specs.length?specs.map(sp=>str(sp.status)).filter(Boolean).join(", "):str(o.specimenStatus)||null,
      requestedAt:str(o.requestedAt)||str(o.acceptedAt)||null
     };
    }).filter(o=>uuid.test(o.orderId));
    setLabOrders(parsed);
    setLabStatus("ready");
    const subset=parsed.slice(0,10);
    await Promise.allSettled(subset.map(async ord=>{
     const rr=await fetchStatus("/api/lab/proxy/orders/"+encodeURIComponent(ord.orderId)+"/results",signal);
     if(signal.aborted||rr.status!==200)return;
     const rlist=listFrom(rr.body,["results","items"]);
     if(!rlist)return;
     const mapped:LabResult[]=rlist.map(res=>({
      resultId:str(res.resultId)||str(res.id),
      testCode:str(res.testCode),
      analyteCode:str(res.analyteCode),
      value:res.valueNumeric!=null?String(res.valueNumeric):str(res.valueText)||str(res.value)||"—",
      unit:str(res.unit),
      interpretation:str(res.interpretation),
      status:str(res.status),
      verifiedAt:str(res.verifiedAt)||null
     }));
     if(!signal.aborted)setLabResults(prev=>({...prev,[ord.orderId]:mapped}));
    }));
   }):(setLabStatus("unavailable"),Promise.resolve());

   // 9. Imaging requests & results filtered to patientId
   const imgRead=moduleAllowed("M12")?Promise.all([
    fetchStatus("/api/imaging/proxy/worklists/requests",signal),
    fetchStatus("/api/imaging/proxy/worklists/results",signal)
   ]).then(([reqR,resR])=>{
    if(signal.aborted)return;
    const anyOk=reqR.status===200||resR.status===200;
    if(!anyOk){
     if(reqR.status===401||reqR.status===403||resR.status===401||resR.status===403)setImgStatus("denied");
     else setImgStatus("unavailable");
     return;
    }
    const reqList=reqR.status===200?listFrom(reqR.body,["items","requests"])??[]:[];
    const resList=resR.status===200?listFrom(resR.body,["items","results"])??[]:[];
    setImgRequests(reqList.filter(x=>(str(x.patientId)||str(x.patient_id)).toLowerCase()===pidLower).map(x=>({
     requestId:str(x.requestId)||str(x.request_id),
     accessionNumber:str(x.accessionNumber)||str(x.accession_number),
     procedureDisplay:str(x.procedureDisplay)||str(x.procedure_display)||str(x.procedureCode)||"—",
     modalityCode:str(x.modalityCode)||str(x.modality_code)||"—",
     priority:str(x.priority),
     lifecycleState:str(x.lifecycleState)||str(x.lifecycle_state)||str(x.status)||"—",
     screeningState:str(x.screeningState)||str(x.screening_state)
    })));
    setImgResults(resList.filter(x=>(str(x.patientId)||str(x.patient_id)).toLowerCase()===pidLower).map(x=>({
     id:str(x.versionId)||str(x.version_id)||str(x.requestId)||str(x.request_id),
     requestId:str(x.requestId)||str(x.request_id),
     accessionNumber:str(x.accessionNumber)||str(x.accession_number),
     procedureDisplay:str(x.procedureDisplay)||str(x.procedure_display)||"—",
     criticalFinding:x.criticalFinding===true||x.critical_finding===true,
     verifiedAt:str(x.verifiedAt)||str(x.verified_at)||null,
     kind:str(x.kind)||"FINAL"
    })));
    setImgStatus("ready");
   }):(setImgStatus("unavailable"),Promise.resolve());

   // 10. Referrals filtered to patientId
   const refRead=moduleAllowed("M16")?fetchStatus("/api/referrals/proxy/page?limit=50",signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setRefStatus("denied");return;}
    if(r.status!==200){setRefStatus("unavailable");return;}
    const list=listFrom(r.body,["items","referrals"]);
    if(!list){setRefStatus("unavailable");return;}
    setReferrals(list.filter(x=>(str(x.patient_ref)||str(x.patientRef)||str(x.patientId)).toLowerCase()===pidLower).map(x=>({
     id:str(x.id)||str(x.referralId),
     status:str(x.status)||"—",
     urgency:str(x.urgency)||"—",
     side:str(x.owner_side)||str(x.ownerSide)||"—",
     specialty:str(x.specialty)||str(x.target_specialty)||str(x.reason)||"—",
     updatedAt:str(x.updated_at)||str(x.updatedAt)||str(x.created_at)||str(x.createdAt)||null
    })));
    setRefStatus("ready");
   }):(setRefStatus("unavailable"),Promise.resolve());

   // 11. Scheduling appointments filtered to patientId
   const apptRead=moduleAllowed("M02")?fetchStatus("/api/scheduling/proxy/appointments/page?limit=50",signal).then(r=>{
    if(signal.aborted)return;
    if(r.status===401||r.status===403){setApptStatus("denied");return;}
    if(r.status!==200){setApptStatus("unavailable");return;}
    const list=listFrom(r.body,["items","appointments"]);
    if(!list){setApptStatus("unavailable");return;}
    setAppointments(list.filter(x=>(str(x.patientRef)||str(x.patientId)).toLowerCase()===pidLower).map(x=>({
     id:str(x.appointmentId)||str(x.id),
     status:str(x.status)||"—",
     startsAt:str(x.startsAt)||null,
     resourceCode:str(x.resourceCode)||str(x.clinicCode)||"—"
    })));
    setApptStatus("ready");
   }):(setApptStatus("unavailable"),Promise.resolve());

   await Promise.allSettled([identity,place,allergies,noteIndex,...reads,dxRead,medRead,labRead,imgRead,refRead,apptRead]);
   if(!signal.aborted)setDone(true);
  })();
  return()=>abort.abort();
 },[patientId,encounterId,moduleAllowed]);

 useEffect(()=>{setChartCode("");},[chart]);

 const toggleNote=useCallback(async(noteId:string)=>{
  if(openNotes[noteId]){
   setOpenNotes(prev=>{const next={...prev};delete next[noteId];return next;});
   return;
  }
  setOpenNotes(prev=>({...prev,[noteId]:"loading"}));
  try{
   const r=await fetch(`/api/clinical/longitudinal/${encodeURIComponent(patientId)}/${encodeURIComponent(encounterId)}/notes/${encodeURIComponent(noteId)}`,{
    method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error"
   });
   if(r.status!==200){setOpenNotes(prev=>({...prev,[noteId]:"failed"}));return;}
   const json=await r.json() as {data?:FullNote};
   if(json?.data&&typeof json.data.body==="string"){
    setOpenNotes(prev=>({...prev,[noteId]:json.data as FullNote}));
   }else{
    setOpenNotes(prev=>({...prev,[noteId]:"failed"}));
   }
  }catch{setOpenNotes(prev=>({...prev,[noteId]:"failed"}));}
 },[openNotes,patientId,encounterId]);

 const tiles=useMemo(()=>VITALS.map(v=>{
  const found=v.codes.map(c=>({code:c,row:latest(obs[c]??[])}));
  if(found.every(f=>!f.row))return null;
  return {def:v,found};
 }).filter((x):x is NonNullable<typeof x>=>x!==null),[obs]);

 const chartDef=tiles.find(x=>x.def.key===chart)??tiles[0]??null;
 const chartRows=chartDef?chartDef.found.find(f=>f.row)?.code:undefined;
 const activeChartCode=chartCode&&chartDef?.def.codes.some(c=>c===chartCode)?chartCode:chartRows;
 const criticals=tiles.filter(x=>x.found.some(f=>isCritical(f.row??undefined)));

 const liveAllergies=(allergy?.entries??[]).filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted"&&e.verificationStatus!=="entered-in-error");
 const allergyTone=!allergy?"":allergy.assessmentState==="HAS_ALLERGIES"?"danger":allergy.assessmentState==="NO_KNOWN_ALLERGIES"?"ok":"warn";

 const activeDx=useMemo(()=>diagnoses.filter(d=>d.status.toUpperCase()==="ACTIVE"),[diagnoses]);
 const actions=useMemo(()=>QUICK_ACTIONS.map(([key,screen,Icon,label])=>{
  let base="";try{base=screenPath(screen);}catch{return null;}
  if(sidebar.length>0&&!sidebar.includes(base))return null;
  const href=safeHref(screen,{patientId,encounterId});
  return href?{key,screen,Icon,label,href}:null;
 }).filter((a):a is NonNullable<typeof a>=>a!==null),[sidebar,patientId,encounterId]);

 const whoName=who?.name??t.unknown;
 const sex=who?.sex?sexLabel(who.sex,locale):"";
 const shortRef=patientId.slice(0,8).toUpperCase();
 const diagCount=(labStatus==="ready"?labOrders.length:0)+(imgStatus==="ready"?imgRequests.length+imgResults.length:0);
 const hasCritDiag=imgResults.some(r=>r.criticalFinding)||Object.values(labResults).some(list=>list.some(r=>r.interpretation.toUpperCase().includes("CRITICAL")||r.interpretation==="HH"||r.interpretation==="LL"));
 const followupCount=(refStatus==="ready"?referrals.length:0)+(apptStatus==="ready"?appointments.length:0);

 const tabItems:TabItem<TabKey>[]=[
  {key:"vitals",label:t.tab_vitals,count:tiles.length,urgent:criticals.length>0},
  {key:"notes",label:t.tab_notes,count:(notes?.length??0)+activeDx.length},
  {key:"meds",label:t.tab_meds,count:medStatus==="ready"?medOrders.length:undefined,urgent:medOrders.some(o=>o.openStop)},
  {key:"diagnostics",label:t.tab_diagnostics,count:(labStatus==="ready"||imgStatus==="ready")?diagCount:undefined,urgent:hasCritDiag},
  {key:"followup",label:t.tab_followup,count:(refStatus==="ready"||apptStatus==="ready")?followupCount:undefined},
 ];

 const prescribeHref=safeHref("M08-S03",{patientId,encounterId});
 const labOrderHref=safeHref("M11-S02",{patientId,encounterId});
 const writeNoteHref=safeHref("M05-S02",{patientId,encounterId});
 const referHref=safeHref("M16-S02",{patientId,encounterId});
 const followupHref=safeHref("M02-S02",{patientId,encounterId});
 const dischargeHref=safeHref("M04-S06",{patientId,encounterId});

 return <section className="cvw" aria-label={t.workspace}>
  <header className="cvw-banner">
   <span className="cvw-avatar" aria-hidden="true"><User size={20}/></span>
   <div className="cvw-who">
    <h2>{whoName}{who?.provisional&&<span className="cvw-tag cvw-tag-warn">{t.provisional}</span>}</h2>
    <p className="cvw-meta">
     <span>{t.ref} {shortRef}</span>
     {who?.dob&&<span>{t.dob}: {who.dob}</span>}
     {who?.age!=null&&<span>{who.age} {t.age}</span>}
     {sex&&sex!=="—"&&<span>{sex}</span>}
     {placement&&placement!=="none"&&<span className="cvw-loc"><BedDouble size={16} aria-hidden="true"/>{[placement.ward,placement.bed?`${t.bed} ${placement.bed}`:""].filter(Boolean).join(" · ")}</span>}
     {placement==="none"&&<span>{t.outpatient}</span>}
    </p>
   </div>
   <div className="cvw-banner-right">
    {allergy&&<span className={"cvw-chip cvw-"+allergyTone}>{allergyTone==="ok"?<ShieldCheck size={20} aria-hidden="true"/>:<AlertTriangle size={20} aria-hidden="true"/>}{(t as Record<string,string>)[allergy.assessmentState]??t.UNKNOWN}</span>}
    <button type="button" className="cvw-printbtn" onClick={()=>window.print()}><Printer size={18} aria-hidden="true"/>{t.print}</button>
   </div>
  </header>

  {allergy&&liveAllergies.length>0&&<div className="cvw-allergies" role="region" aria-label={t.allergies}>
   <strong>{t.allergies} ({liveAllergies.length}):</strong>{" "}
   <ul className="cvw-allergy-list">
    {liveAllergies.map((e,i)=>{
     const name=e.substance.display||e.substance.text||"—";
     const high=String(e.criticality).toLowerCase()==="high";
     return <li key={i} className={high?"cvw-tag cvw-tag-danger":"cvw-tag cvw-tag-warn"}>
      {name}{e.criticality?` (${high?t.high:e.criticality})`:""}
     </li>;
    })}
   </ul>
  </div>}

  {criticals.length>0&&<div className="cvw-alert" role="alert"><AlertTriangle size={20} aria-hidden="true"/><div><strong>{t.alerts}</strong><p>{criticals.map(c=>c.def[locale]).join(", ")} — {t.critNote}</p></div></div>}

  <TabList tabs={tabItems} active={activeTab} onChange={setActiveTab} label={t.tabsLabel} idPrefix="chart" className="cvw-tabs"/>

  <TabPanel idPrefix="chart" tabKey="vitals" active={activeTab==="vitals"} className="cvw-panel">
   <h3 className="cvw-h"><HeartPulse size={20} aria-hidden="true"/>{t.vitals}</h3>
   {tiles.length===0?<p className="cvw-empty" role="status">{done?t.noVitals:t.loading}</p>:
    <ul className="cvw-tiles">{tiles.map(({def,found})=>{
     const rows=found.map(f=>f.row);
     const crit=rows.some(r=>isCritical(r??undefined));
     const first=rows.find(Boolean) as Obs;
     const unit=first.unit;
     const value=def.key==="bp"?(found.map(f=>f.row?.value??"—").join("/")):first.value;
     const unverified=rows.some(r=>r&&r.status!=="VERIFIED");
     const selected=chartDef?.def.key===def.key;
     return <li key={def.key}><button type="button" className={"cvw-tile"+(crit?" cvw-crit":"")+(selected?" cvw-sel":"")} aria-pressed={selected} aria-label={t.chartFor+" "+def[locale]} onClick={()=>setChart(def.key)}>
      <span className="cvw-tile-name">{def[locale]}</span>
      <span className="cvw-tile-val">{value}<small>{unit}</small></span>
      <span className="cvw-tile-meta">{showTime(first.measuredAt)}</span>
      {crit&&<span className="cvw-tag cvw-tag-danger"><AlertTriangle size={16} aria-hidden="true"/>{first.interpretation&&isCritical(first)?interpretationText(first.interpretation,locale):t.critical}</span>}
      {unverified&&<span className="cvw-tag">{t.unverified}: {stateLabel(first.status,locale)}</span>}
     </button></li>;})}</ul>}
   {chartDef&&chartDef.def.codes.length>1&&<div className="cvw-pick" role="group" aria-label={t.trend}>{chartDef.def.codes.map(c=><button key={c} type="button" className="cvw-pickbtn" aria-pressed={activeChartCode===c} onClick={()=>setChartCode(c)}>{c==="BP_SYSTOLIC"?(locale==="fr"?"Systolique":"Systolic"):(locale==="fr"?"Diastolique":"Diastolic")}</button>)}</div>}
   {chartDef&&activeChartCode&&obs[activeChartCode]&&<VitalsTrendChart rows={obs[activeChartCode]} locale={locale}/>}

   {actions.length>0&&<div className="cvw-section">
    <h3 className="cvw-h">{t.actions}</h3>
    <ul className="cvw-actions">{actions.map(({key,Icon,label,href})=><li key={key}>
     <Link href={href} className={key==="note"?"cvw-primary":"cvw-secondary"} onClick={()=>handoffContext(key==="allergy",key==="note")}>
      <Icon size={18} aria-hidden="true"/>{t[label]}
     </Link>
    </li>)}</ul>
   </div>}
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="notes" active={activeTab==="notes"} className="cvw-panel">
   <div className="cvw-section">
    <h3 className="cvw-h"><Stethoscope size={20} aria-hidden="true"/>{t.diagnoses}</h3>
    {dxStatus==="loading"?<p className="cvw-empty" role="status">{t.loading}</p>:
     dxStatus==="denied"?<p className="cvw-empty" role="status">{t.denied}</p>:
     dxStatus==="unavailable"?<p className="cvw-empty" role="status">{t.unavailable}</p>:
     activeDx.length===0?<p className="cvw-empty">{t.noDiagnoses}</p>:
     <div className="cvw-table-wrap"><table className="cvw-table">
      <thead><tr><th>{t.dxCode}</th><th>{t.dxDisplay}</th><th>{t.dxCertainty}</th><th>{t.dxRole}</th><th>{t.dxStatus}</th></tr></thead>
      <tbody>{activeDx.map(d=><tr key={d.diagnosisId||d.code}>
       <td><code>{d.code||"—"}</code></td><td>{d.display}</td><td>{d.certainty?stateLabel(d.certainty,locale):"—"}</td><td>{d.role?stateLabel(d.role,locale):"—"}</td><td><span className="cvw-tag">{stateLabel(d.status,locale)}</span></td>
      </tr>)}</tbody>
     </table></div>}
   </div>

   <div className="cvw-section">
    <h3 className="cvw-h"><ClipboardList size={20} aria-hidden="true"/>{t.notes}</h3>
    {notes===null?(done?<p className="cvw-empty">{t.unavailable}</p>:<p className="cvw-empty" role="status">{t.loading}</p>):
     notes.length===0?<p className="cvw-empty">{t.noNotes}</p>:
     <ul className="cvw-notes">{notes.map(n=>{
      const reader=openNotes[n.id];
      const editorScreen=n.status==="DRAFT"?"M05-S02":"M05-S04";
      const editorHref=safeHref(editorScreen,{patientId,encounterId,noteId:n.id});
      return <li key={n.id} className="cvw-note-card">
       <div className="cvw-note-row">
        <span className="cvw-note-title">{n.confidential&&<Lock size={16} aria-label={t.confidential}/>}{n.title||"—"}</span>
        <div className="cvw-note-controls">
         <span className="cvw-tag">{stateLabel(n.status,locale)}</span>
         <button type="button" className="cvw-btn-sm" aria-expanded={Boolean(reader)} onClick={()=>void toggleNote(n.id)}>
          <FileText size={16} aria-hidden="true"/>{reader?t.hideNote:t.readNote}
         </button>
         {editorHref&&<Link href={editorHref} className="cvw-link-sm" onClick={()=>handoffContext(false,n.status==="DRAFT")}>{t.openEditor}</Link>}
        </div>
       </div>
       {reader==="loading"&&<p className="cvw-empty" role="status">{t.noteLoading}</p>}
       {reader==="failed"&&<p className="cvw-empty" role="alert">{t.noteFailed}</p>}
       {reader&&typeof reader==="object"&&<div className="cvw-note-reader">
        <p className="cvw-note-meta">{t.noteAuthor}: {reader.author.slice(0,8)}</p>
        {reader.sections&&Object.keys(reader.sections).length>0&&<dl className="cvw-sections">
         {Object.entries(reader.sections).map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl>}
        {reader.body&&<div className="cvw-note-body"><strong>{t.noteBody}</strong><p>{reader.body}</p></div>}
       </div>}
      </li>;})}</ul>}
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="meds" active={activeTab==="meds"} className="cvw-panel">
   <div className="cvw-section-head">
    <h3 className="cvw-h"><Pill size={20} aria-hidden="true"/>{t.meds}</h3>
    {prescribeHref&&<Link href={prescribeHref} className="cvw-primary cvw-inline-btn" onClick={()=>handoffContext()}><Pill size={18} aria-hidden="true"/>{t.a_rx}</Link>}
   </div>
   {medStatus==="loading"?<p className="cvw-empty" role="status">{t.loading}</p>:
    medStatus==="denied"?<p className="cvw-empty" role="status">{t.denied}</p>:
    medStatus==="unavailable"?<p className="cvw-empty" role="status">{t.unavailable}</p>:
    medOrders.length===0?<p className="cvw-empty">{t.noMeds}</p>:
    <div className="cvw-table-wrap"><table className="cvw-table">
     <thead><tr><th>{t.colMed}</th><th>{t.colDose}</th><th>{t.colOrderStatus}</th><th>{t.colDispense}</th><th>{t.colHandover}</th><th>{t.colOpen}</th></tr></thead>
     <tbody>{medOrders.map(o=>{
      const dRows=dispenses[o.orderId]??[];
      const latestD=dRows[0]??null;
      const orderHref=safeHref("M08-S05",{patientId,order:o.orderId});
      return <tr key={o.orderId}>
       <td><strong>{o.medication}</strong></td>
       <td>{o.doseLine}</td>
       <td><span className="cvw-tags">
        <span className="cvw-tag">{stateLabel(o.status,locale)}</span>
        {o.openStop&&<span className="cvw-tag cvw-tag-danger">{t.openStop}</span>}
        {o.reviewRequired&&<span className="cvw-tag cvw-tag-warn">{t.reviewReq}</span>}
       </span></td>
       <td>{latestD?<span className="cvw-tag">{stateLabel(latestD.status,locale)}</span>:<span className="cvw-muted">{t.noDispense}</span>}</td>
       <td>{latestD?.handedOverAt?<span>{t.handedOver}: {latestD.handedOverQuantity??latestD.quantity} {latestD.handedOverUnit??latestD.unit} · {showTime(latestD.handedOverAt)}</span>:"—"}</td>
       <td>{orderHref&&<Link href={orderHref} className="cvw-link-sm" onClick={()=>handoffContext()}>{t.openOrder}</Link>}</td>
      </tr>;})}</tbody>
    </table></div>}
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="diagnostics" active={activeTab==="diagnostics"} className="cvw-panel">
   <div className="cvw-section">
    <div className="cvw-section-head">
     <h3 className="cvw-h"><FlaskConical size={20} aria-hidden="true"/>{t.labTitle}</h3>
     {labOrderHref&&<Link href={labOrderHref} className="cvw-secondary cvw-inline-btn" onClick={()=>handoffContext()}><TestTube2 size={18} aria-hidden="true"/>{t.a_lab}</Link>}
    </div>
    {labStatus==="loading"?<p className="cvw-empty" role="status">{t.loading}</p>:
     labStatus==="denied"?<p className="cvw-empty" role="status">{t.denied}</p>:
     labStatus==="unavailable"?<p className="cvw-empty" role="status">{t.unavailable}</p>:
     labOrders.length===0?<p className="cvw-empty">{t.noLab}</p>:
     <div className="cvw-cards">{labOrders.map(ord=>{
      const stageIdx=labStageIndex(ord.status);
      const resList=(labResults[ord.orderId]??[]).filter(r=>r.status.toUpperCase()==="VERIFIED"||r.status.toUpperCase()==="AMENDED"||!r.status);
      const reportHref=safeHref("M11-S09",{patientId,order:ord.orderId});
      return <article key={ord.orderId} className="cvw-card">
       <div className="cvw-card-head">
        <div>
         <strong>{ord.tests.length?ord.tests.join(", "):ord.orderId.slice(0,8).toUpperCase()}</strong>
         {ord.specimenStatus&&<span className="cvw-muted"> · {t.colSpecimen}: {stateLabel(ord.specimenStatus,locale)}</span>}
        </div>
        <div className="cvw-tags">
         <span className="cvw-tag">{stateLabel(ord.status,locale)}</span>
         {reportHref&&<Link href={reportHref} className="cvw-link-sm" onClick={()=>handoffContext()}>{t.viewReport}</Link>}
        </div>
       </div>
       <ol className="cvw-stepper" aria-label={t.colOrderStep}>
        {LAB_STAGES.map((st,i)=><li key={st} className={i<=stageIdx?"cvw-step cvw-step-done":"cvw-step"}>{(t as Record<string,string>)["stage_"+st]}</li>)}
       </ol>
       {resList.length===0?<p className="cvw-empty">{t.noResults}</p>:
        <div className="cvw-table-wrap"><table className="cvw-table">
         <thead><tr><th>{t.colTests}</th><th>Analyte</th><th>Value</th><th>Unit</th><th>Interpretation</th></tr></thead>
         <tbody>{resList.map(r=><tr key={r.resultId||`${r.testCode}-${r.analyteCode}`}>
          <td>{r.testCode||"—"}</td>
          <td>{r.analyteCode||"—"}</td>
          <td><strong>{r.value}</strong></td>
          <td>{r.unit||"—"}</td>
          <td>{r.interpretation?<span className={"cvw-tag "+interpTone(r.interpretation)}>{r.interpretation}</span>:"—"}</td>
         </tr>)}</tbody>
        </table></div>}
       <div className="cvw-act-bar" aria-label={t.colAction}>
        <span className="cvw-muted">{t.colAction}:</span>
        {prescribeHref&&<Link href={prescribeHref} className="cvw-link-sm" onClick={()=>handoffContext()}>{t.a_rx}</Link>}
        {labOrderHref&&<Link href={labOrderHref} className="cvw-link-sm" onClick={()=>handoffContext()}>{t.followUpLab}</Link>}
        {writeNoteHref&&<Link href={writeNoteHref} className="cvw-link-sm" onClick={()=>handoffContext(false,true)}>{t.a_note}</Link>}
       </div>
      </article>;})}</div>}
   </div>

   <div className="cvw-section">
    <h3 className="cvw-h"><ScanLine size={20} aria-hidden="true"/>{t.imgTitle}</h3>
    {imgStatus==="loading"?<p className="cvw-empty" role="status">{t.loading}</p>:
     imgStatus==="denied"?<p className="cvw-empty" role="status">{t.denied}</p>:
     imgStatus==="unavailable"?<p className="cvw-empty" role="status">{t.unavailable}</p>:
     imgRequests.length===0&&imgResults.length===0?<p className="cvw-empty">{t.noImg}</p>:
     <div className="cvw-table-wrap"><table className="cvw-table">
      <thead><tr><th>{t.colAccession}</th><th>{t.colProcedure}</th><th>{t.colModality}</th><th>{t.colLifecycle}</th><th>{t.colFinding}</th></tr></thead>
      <tbody>
       {imgRequests.map(req=>{
        const match=imgResults.find(r=>r.requestId===req.requestId);
        return <tr key={req.requestId}>
         <td>{req.accessionNumber||"—"}</td>
         <td><strong>{req.procedureDisplay}</strong></td>
         <td>{req.modalityCode}</td>
         <td><span className="cvw-tag">{stateLabel(req.lifecycleState,locale)}</span></td>
         <td>{match?<span className="cvw-tags">
          <span className={match.criticalFinding?"cvw-tag cvw-tag-danger":"cvw-tag cvw-tag-ok"}>{match.criticalFinding?t.criticalFinding:t.verifiedReport}</span>
          {match.verifiedAt&&<span className="cvw-muted">{showTime(match.verifiedAt)}</span>}
         </span>:"—"}</td>
        </tr>;})}
       {imgResults.filter(res=>!imgRequests.some(req=>req.requestId===res.requestId)).map(res=><tr key={res.id}>
        <td>{res.accessionNumber||"—"}</td>
        <td><strong>{res.procedureDisplay}</strong></td>
        <td>—</td>
        <td><span className="cvw-tag">{stateLabel(res.kind,locale)}</span></td>
        <td><span className="cvw-tags">
         <span className={res.criticalFinding?"cvw-tag cvw-tag-danger":"cvw-tag cvw-tag-ok"}>{res.criticalFinding?t.criticalFinding:t.verifiedReport}</span>
         {res.verifiedAt&&<span className="cvw-muted">{showTime(res.verifiedAt)}</span>}
        </span></td>
       </tr>)}
      </tbody>
     </table></div>}
   </div>
  </TabPanel>

  <TabPanel idPrefix="chart" tabKey="followup" active={activeTab==="followup"} className="cvw-panel">
   <div className="cvw-section">
    <h3 className="cvw-h"><Send size={20} aria-hidden="true"/>{t.refTitle}</h3>
    {refStatus==="loading"?<p className="cvw-empty" role="status">{t.loading}</p>:
     refStatus==="denied"?<p className="cvw-empty" role="status">{t.denied}</p>:
     refStatus==="unavailable"?<p className="cvw-empty" role="status">{t.unavailable}</p>:
     referrals.length===0?<p className="cvw-empty">{t.noRefs}</p>:
     <div className="cvw-table-wrap"><table className="cvw-table">
      <thead><tr><th>{t.colUrgency}</th><th>{t.dxStatus}</th><th>{t.colSide}</th><th>{t.colUpdated}</th></tr></thead>
      <tbody>{referrals.map(r=><tr key={r.id}>
       <td><span className={r.urgency==="EMERGENCY"?"cvw-tag cvw-tag-danger":r.urgency==="URGENT"?"cvw-tag cvw-tag-warn":"cvw-tag"}>{stateLabel(r.urgency,locale)}</span></td>
       <td><span className="cvw-tag">{stateLabel(r.status,locale)}</span></td>
       <td>{r.side}</td>
       <td>{r.updatedAt?showTime(r.updatedAt):"—"}</td>
      </tr>)}</tbody>
     </table></div>}
   </div>

   <div className="cvw-section">
    <h3 className="cvw-h"><CalendarPlus size={20} aria-hidden="true"/>{t.apptTitle}</h3>
    {apptStatus==="loading"?<p className="cvw-empty" role="status">{t.loading}</p>:
     apptStatus==="denied"?<p className="cvw-empty" role="status">{t.denied}</p>:
     apptStatus==="unavailable"?<p className="cvw-empty" role="status">{t.unavailable}</p>:
     appointments.length===0?<p className="cvw-empty">{t.noAppts}</p>:
     <div className="cvw-table-wrap"><table className="cvw-table">
      <thead><tr><th>{t.colWhen}</th><th>{t.colResource}</th><th>{t.dxStatus}</th></tr></thead>
      <tbody>{appointments.map(a=><tr key={a.id}>
       <td>{a.startsAt?showTime(a.startsAt):"—"}</td>
       <td>{a.resourceCode}</td>
       <td><span className="cvw-tag">{stateLabel(a.status,locale)}</span></td>
      </tr>)}</tbody>
     </table></div>}
   </div>

   <div className="cvw-section">
    <h3 className="cvw-h">{t.quickFollowup}</h3>
    <ul className="cvw-actions">
     {referHref&&<li><Link href={referHref} className="cvw-secondary" onClick={()=>handoffContext()}><Send size={18} aria-hidden="true"/>{t.a_refer}</Link></li>}
     {followupHref&&<li><Link href={followupHref} className="cvw-secondary" onClick={()=>handoffContext()}><CalendarPlus size={18} aria-hidden="true"/>{t.a_followup}</Link></li>}
     {dischargeHref&&<li><Link href={dischargeHref} className="cvw-secondary" onClick={()=>handoffContext()}><LogOut size={18} aria-hidden="true"/>{t.dischargePlan}</Link></li>}
    </ul>
   </div>
  </TabPanel>
 </section>;
}
