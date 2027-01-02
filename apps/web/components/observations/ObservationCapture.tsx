"use client";
import {useForgetOnNewPerson} from "../../lib/ui/forget-on-new-person";
import {useCurrentStaff} from "../app-shell/CurrentStaff";
import {handsSince} from "../app-shell/person-now";
import {uuidV4} from "../../lib/uuid";
import {ClipboardList,FileText,HeartPulse,Languages,Pill,Save} from "lucide-react";
import {ChartCard,ChartGrid,DrawnHead,ListFoot,ListTools,NotYet,drawnStyles,listIn,matches} from "../nursing/NursePage";
import {Ring,type ChartRow} from "../dashboards/nurse/NurseCharts";
import {stateLabel} from "../../lib/clinical/server-message";
import {OutsideShell} from "../app-shell/ShellControls";
import {PatientContextBar} from "../encounters/PatientContext";
import {PatientTaskLink} from "../encounters/PatientTaskLink";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import {useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import {CheckField,FacilityDateTimeInput,Field,FormActions,FormSection,RequiredNote,StateMessage,TabList,TabPanel,calculateNews2,calculatePews,facilityInputToIso,facilityNowInput,useConfirmDialog,useInFrontClose,useInFrontConfirm,type AvpuLevel} from "../dashboards/kit";
import {NoCriticalLimits} from "./NoCriticalLimits";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {IfOpen} from "../app-shell/IfOpen";
import {useMayOpen} from "../../lib/app-shell/link-on";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {NEWS_NOT_FOR,newsApplies,pregnancyAsked} from "../../lib/triage-news.mjs";
import {GLUCOSE_UNITS,glucoseToMmol,type GlucoseUnit} from "../../lib/triage/vital-range.mjs";
import {useTriageOptions} from "../../lib/triage/use-triage-options";
import "./observation-governance.css";
import {observationSessionBoundary as continuityBoundary,takeObservationCaptureHandoff,type ObservationCaptureHandoff} from "../../lib/clinical-notes-and-diagnoses/observation-handoff";
import {csrfHeader} from "../../lib/clinical-bff";
import {showTime,useFacilityProfile} from "../../lib/facility-profile";
import {fullAddress,linkAddress} from "../../lib/patient-context/plain-address.ts";
import {handoffText,interpretationText,observationReason} from "../../lib/observations/source-reasons.mjs";
import {heldWords,sendVitalSet,vitalSetDraft,type VitalSetDraft} from "../../lib/observations/vital-set.mjs";
import {POSSIBLE} from "../../lib/triage-vitals.mjs";

/** M06-S01 Vital signs and observations. The record service decides admission, quarantine and escalation.
 * No clinical threshold, unit list or default policy exists in this component. */
type Phase="idle"|"loading"|"ready"|"saving"|"done"|"login"|"denied"|"held"|"refused"|"unavailable"|"invalid"|"uncertain"|"partial";
type Kind="numeric"|"text"|"categorical";
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[89ab0-9a-f]{12}$/;
/** Shortcuts that only fill the code and unit, using the same names as the triage form. Both stay editable; the hospital's reviewed rules decide. */
export const PRESETS=[
 ["BODY_TEMPERATURE","°C","Temperature","Température"],["HEART_RATE","/min","Pulse / heart rate","Pouls / fréquence cardiaque"],["RESPIRATORY_RATE","/min","Respiratory rate","Fréquence respiratoire"],
 ["BP_SYSTOLIC","mmHg","Blood pressure, systolic","Pression artérielle systolique"],["BP_DIASTOLIC","mmHg","Blood pressure, diastolic","Pression artérielle diastolique"],
 ["SPO2_ROOM_AIR","%","SpO2 on room air","SpO2 à l’air ambiant"],["SPO2_ON_OXYGEN","%","SpO2 on oxygen","SpO2 sous oxygène"],["OXYGEN_FLOW_RATE","L/min","Oxygen flow rate","Débit d’oxygène"],
 ["BLOOD_GLUCOSE","mmol/L","Blood glucose","Glycémie"],["BODY_WEIGHT","kg","Weight","Poids"],["BODY_HEIGHT","cm","Height","Taille"],
 ["PAIN_SCORE","/10","Pain score","Score de douleur"],["GCS_TOTAL","/15","Glasgow Coma Scale","Score de Glasgow"]
] as const;
const SOURCES=["MANUAL_ENTRY","PATIENT_REPORTED","DEVICE_VERIFIED"] as const;
const t={
 en:{title:"Vital signs and observations",clear:"Clear patient",code:"Measurement code",
  kind:"Value type",numeric:"Numeric",text:"Text",categorical:"Categorical",value:"Value",unit:"Unit",at:"Measurement time",method:"Method or context",
  source:"Source",MANUAL_ENTRY:"Manual entry",PATIENT_REPORTED:"Patient reported",DEVICE_VERIFIED:"Device verified",detail:"Source detail",device:"Device identifier",
  submit:"Record observation",idle:"Choose a patient and a visit to record measurements.",loading:"Loading…",ready:"Visit loaded. Each value is verified before it is relied on.",saving:"Saving…",
  done:"Recorded and sent for verification.",login:"Sign in to continue.",denied:"Not found, or your role does not allow this.",
  held:"Not recorded: the value is held for review by a second person, or the record changed. Choose the visit again before retrying.",refused:"This observation was not accepted. Nothing was recorded.",
  unavailable:"The patient record could not be loaded.",invalid:"Complete every required field with a valid value.",
  uncertain:"The last step has not been confirmed. Retry to check whether it was received.",retry:"Retry this submission",
  partial:"The observation was recorded. A later step was declined. Review the recorded observation before continuing.",
  meaning:"Interpretation",meaningNone:"Interpretation unavailable: the stored result could not be read. Do not assume the value is normal.",alertNone:"No alert was raised for this value.",alertUnknown:"The alert status could not be read. Do not assume that anyone was alerted.",alertTeam:"No clinician is named on this encounter: the alert is with the on-duty team on the “Observation review” screen.",
  listTitle:"Recorded observations",drawnSub:"Readings outside the normal range are flagged and sent to the doctor",readingsChart:"Readings",readingsSub:"By meaning, this measurement",scoreChart:"Warning score",scoreSub:"5 or more: tell the doctor now",listCode:"Measurement to show",listEmpty:"No value recorded for this measurement.",listMore:"More rows exist; the first page is shown. Open “Longitudinal measurements” for the full series.",status:"Status",
  note:"Each value is checked against the hospital's reviewed rules. Nothing here is clinical approval.",lang:"Français",preset:"Common measurement",presetNone:"Other (type the code)",missing:"Still required:",listFailed:"The recorded values could not be loaded.",listPick:"Choose a measurement",measure:"Measurement",openFor:"Open for this patient",chart:"Patient chart",mar:"Medication chart",tasks:"Care tasks",confirmTitle:"Record measurements",confirmFor:"Record these measurements for",confirmYes:"Record",modeLabel:"What to record",modeVitals:"Set of vital signs",modeSingle:"One observation",scale:"Score",adult:"adult",child:"child",scoreParts:"What adds to the score",band_low:"Low","band_low-medium":"Low to medium",band_medium:"Medium",band_high:"High",secBreathing:"Breathing",secCirculation:"Circulation",secNeuro:"Temperature and consciousness",secPews:"Paediatric score",secTime:"Time of measurement",timeNote:"Leave empty to use the current time.",secMeasure:"Measurement",secSource:"Source",rr:"Respiratory rate (/min)",spo2:"SpO₂ (%)",onO2:"On supplemental oxygen",scale2:"SpO₂ scale 2 (target 88–92 %, hypercapnic respiratory failure)",sbp:"Systolic blood pressure (mmHg)",dbp:"Diastolic blood pressure (mmHg)",hr:"Heart rate (/min)",temp:"Temperature (°C)",avpu:"Consciousness (AVPU)",avpuA:"Alert",avpuC:"New confusion",avpuV:"Responds to voice",avpuP:"Responds to pain",avpuU:"Unresponsive",pewsBehavior:"Behaviour (0–3)",pewsCardio:"Cardiovascular (0–3)",pewsResp:"Respiratory (0–3)",pewsPersistent:"Nebulisers every 15 minutes, or persistent vomiting (+2)",recordSet:"Record vital signs",o2flow:"Oxygen flow rate (L/min)",o2flowNeedsO2:"Oxygen flow needs “On supplemental oxygen” ticked.",secOther:"Pain, glucose and body measurements",pain:"Pain score (0–10)",glucose:"Blood glucose (mmol/L)",weight:"Weight (kg)",height:"Height (cm)"},
 fr:{title:"Signes vitaux et observations",clear:"Effacer le patient",code:"Code de la mesure",
  kind:"Type de valeur",numeric:"Numérique",text:"Texte",categorical:"Catégoriel",value:"Valeur",unit:"Unité",at:"Heure de mesure",method:"Méthode ou contexte",
  source:"Source",MANUAL_ENTRY:"Saisie manuelle",PATIENT_REPORTED:"Déclarée par le patient",DEVICE_VERIFIED:"Appareil vérifié",detail:"Détail de la source",device:"Identifiant de l’appareil",
  submit:"Enregistrer l’observation",idle:"Choisissez un patient et un séjour pour enregistrer des mesures.",loading:"Chargement…",ready:"Séjour chargé. Chaque valeur est vérifiée avant d’être utilisée.",saving:"Enregistrement…",
  done:"Enregistré et envoyé en vérification.",login:"Connectez-vous pour continuer.",denied:"Introuvable, ou votre rôle ne le permet pas.",
  held:"Non enregistrée : la valeur est retenue pour revue par une seconde personne, ou le dossier a changé. Choisissez de nouveau le séjour avant de réessayer.",refused:"Cette observation n’a pas été acceptée. Rien n’a été enregistré.",
  unavailable:"Le dossier du patient n’a pas pu être chargé.",invalid:"Renseignez chaque champ obligatoire avec une valeur valide.",
  uncertain:"La dernière étape n’a pas été confirmée. Réessayez pour vérifier si elle a été reçue.",retry:"Réessayez cet envoi",
  partial:"L’observation a été enregistrée. Une étape suivante a été refusée. Consultez l’observation enregistrée avant de continuer.",
  meaning:"Interprétation",meaningNone:"Interprétation indisponible : le résultat enregistré n’a pas pu être lu. Ne supposez pas que la valeur est normale.",alertNone:"Aucune alerte n’a été émise pour cette valeur.",alertUnknown:"L’état de l’alerte n’a pas pu être lu. Ne supposez pas que quelqu’un a été alerté.",alertTeam:"Aucun clinicien n’est désigné pour cette consultation : l’alerte est confiée à l’équipe de garde sur l’écran « Revue des observations ».",
  listTitle:"Observations enregistrées",drawnSub:"Les valeurs hors des limites normales sont signalées et envoyées au médecin",readingsChart:"Mesures",readingsSub:"Par signification, pour cette mesure",scoreChart:"Score d’alerte",scoreSub:"5 ou plus : prévenir le médecin tout de suite",listCode:"Mesure à afficher",listEmpty:"Aucune valeur enregistrée pour cette mesure.",listMore:"D’autres lignes existent ; la première page est affichée. Ouvrez « Mesures longitudinales » pour la série complète.",status:"Statut",
  note:"Chaque valeur est comparée aux règles validées de l’hôpital. Aucune approbation clinique ici.",lang:"English",preset:"Mesure courante",presetNone:"Autre (saisir le code)",missing:"Encore obligatoire :",listFailed:"Les valeurs enregistrées n’ont pas pu être chargées.",listPick:"Choisir une mesure",measure:"Mesure",openFor:"Ouvrir pour ce patient",chart:"Dossier patient",mar:"Feuille d’administration",tasks:"Tâches de soins",confirmTitle:"Enregistrer les mesures",confirmFor:"Enregistrer ces mesures pour",confirmYes:"Enregistrer",modeLabel:"Ce qu’il faut enregistrer",modeVitals:"Série de signes vitaux",modeSingle:"Une observation",scale:"Score",adult:"adulte",child:"enfant",scoreParts:"Ce qui augmente le score",band_low:"Faible","band_low-medium":"Faible à moyen",band_medium:"Moyen",band_high:"Élevé",secBreathing:"Respiration",secCirculation:"Circulation",secNeuro:"Température et conscience",secPews:"Score pédiatrique",secTime:"Heure de la mesure",timeNote:"Laissez vide pour utiliser l’heure actuelle.",secMeasure:"Mesure",secSource:"Source",rr:"Fréquence respiratoire (/min)",spo2:"SpO₂ (%)",onO2:"Sous oxygène",scale2:"Échelle 2 de SpO₂ (cible 88–92 %, insuffisance respiratoire hypercapnique)",sbp:"Pression artérielle systolique (mmHg)",dbp:"Pression artérielle diastolique (mmHg)",hr:"Fréquence cardiaque (/min)",temp:"Température (°C)",avpu:"Conscience (AVPU)",avpuA:"Alerte",avpuC:"Confusion nouvelle",avpuV:"Réagit à la voix",avpuP:"Réagit à la douleur",avpuU:"Aucune réaction",pewsBehavior:"Comportement (0–3)",pewsCardio:"Cardiovasculaire (0–3)",pewsResp:"Respiratoire (0–3)",pewsPersistent:"Aérosols toutes les 15 minutes, ou vomissements persistants (+2)",recordSet:"Enregistrer les signes vitaux",o2flow:"Débit d’oxygène (L/min)",o2flowNeedsO2:"Le débit d’oxygène demande de cocher « Sous oxygène ».",secOther:"Douleur, glycémie et mensurations",pain:"Score de douleur (0–10)",glucose:"Glycémie (mmol/L)",weight:"Poids (kg)",height:"Taille (cm)"}
};
type Step={operation:string;inputs:Record<string,string>};
type CaptureAttempt={scope:string;boundary:string|null;next:number;commands:(Step&{commandId:string;expectedRevision:number})[]};
type Listed={id:string;code:string;value:string;unit:string;measuredAt:string;status:string;interpretation?:string};
/** What the stored record and the alert register answered after a capture. null: not asked. A failed read is "UNREADABLE", never "normal" or "alerted". */
type Outcome={meaning:string;alert:string;route:string};
type ListPhase="idle"|"loading"|"ready"|"login"|"denied"|"unavailable";
const BLANK_VITALS={rr:"",spo2:"",onO2:false,o2flow:"",pain:"",glucose:"",weight:"",height:"",spo2Scale2:false,sbp:"",dbp:"",hr:"",temp:"",avpu:"A" as AvpuLevel,scale:"NEWS2" as "NEWS2"|"PEWS",pewsBehavior:0 as 0|1|2|3,pewsCardio:0 as 0|1|2|3,pewsResp:0 as 0|1|2|3,pewsPersistent:false};
/** Inside the consultation's vitals drawer: the visit is the chart's, so the page header, patient picker, bedside links and
 * recorded list are left to the page; the vitals form shows at once and the visit loads behind it. */
export type EmbeddedVitals={patient:string;encounter:string;lang:"en"|"fr";onRecorded?:()=>void};
/**
 * Records a set of vital signs for one visit. Every reading takes three commands (create and the steps after it); the steps already confirmed are
 * skipped on a repeat, so no reading is stored twice.
 */
export default function ObservationCapture({embedded}:{embedded?:EmbeddedVitals}={}){
 const [shellLang,setLang]=useShellLanguage(),lang=embedded?.lang??shellLang,x=t[lang],staff=useCurrentStaff();
 const {ask,dialog}=useConfirmDialog(lang);
 // Inside a dialog the confirmation is asked in the dialog's own bar (never a second modal); on the page it is the usual modal.
 const inFront=useInFrontClose(),inFrontAsk=useInFrontConfirm();
 const firstField=useRef<HTMLInputElement>(null);
 useFacilityProfile();
 const [patient,setPatient]=useState(embedded?.patient??""),[encounter,setEncounter]=useState(embedded?.encounter??"");
 const nameOf=usePatientNames([patient]);
 const known=usePatientIdentities(patient?[patient.toLowerCase()]:[])[patient.toLowerCase()];
 const [seeded,setSeeded]=useState(false);
 const [revision,setRevision]=useState<number|null>(null);
 const [mode,setMode]=useState<"single"|"vitals">("vitals");
 const [vitals,setVitals]=useState(BLANK_VITALS);
 const [code,setCode]=useState(""),[kind,setKind]=useState<Kind>("numeric"),[value,setValue]=useState(""),[unit,setUnit]=useState(""),[at,setAt]=useState("");
 // NEWS2 is not made for pregnancy: the answer belongs to this patient only.
 const [pregnantFor,setPregnantFor]=useState<{patient:string;value:string}>({patient:"",value:""}),pregnant=pregnantFor.patient===patient?pregnantFor.value:"";
 const askPregnant=pregnancyAsked(known),newsCounts=newsApplies({age:known?.age??null,pregnant:askPregnant&&pregnant==="yes"});
 // TRI-22: the meter's own unit (setting glucoseUnit); the record keeps mmol/L, shown beside what was typed.
 const glucoseUnit=useTriageOptions().glucoseUnit,meter=GLUCOSE_UNITS[glucoseUnit],glucoseMax=Math.floor(50*meter.per*100)/100,glucoseMin=Math.ceil(0.5*meter.per*100)/100;
 const mmolBeside=(typed:string,u:GlucoseUnit)=>u!=="MMOL_L"&&typed.trim()?" = "+glucoseToMmol(typed,u).replace(".",lang==="fr"?",":".")+" mmol/L":"";
 const typedUnit=(code.trim()==="BLOOD_GLUCOSE"?(Object.keys(GLUCOSE_UNITS) as GlucoseUnit[]).find(u=>GLUCOSE_UNITS[u].word.toLowerCase()===unit.trim().toLowerCase()):undefined)??"MMOL_L";
 const [method,setMethod]=useState(""),[source,setSource]=useState<(typeof SOURCES)[number]>("MANUAL_ENTRY"),[detail,setDetail]=useState(""),[device,setDevice]=useState("");
 const [phase,setPhase]=useState<Phase>("idle"),[message,setMessage]=useState("");
 const [listCode,setListCode]=useState(""),[listed,setListed]=useState<Listed[]>([]),[listPhase,setListPhase]=useState<ListPhase>("idle"),[listMore,setListMore]=useState(false);
 const [outcome,setOutcome]=useState<Outcome|null>(null);
 const handoffBoundary=useRef<string|null>(null);
 const handoff=useRef<ObservationCaptureHandoff|null>(null);
 const epoch=useRef(0),listEpoch=useRef(0),pending=useRef(false),activeScope=useRef("");
 const attempt=useRef<CaptureAttempt|null>(null);
 const scope=patient+"/"+encounter;activeScope.current=scope;
 const [loadedFor,setLoadedFor]=useState("");
 const clearPrivate=useCallback(()=>{epoch.current++;listEpoch.current++;attempt.current=null;batch.current=null;setRevision(null);setLoadedFor("");setCode("");setKind("numeric");setValue("");setUnit("");setAt("");setMethod("");setSource("MANUAL_ENTRY");setDetail("");setDevice("");setVitals(BLANK_VITALS);setListCode("");setListed([]);setListPhase("idle");setListMore(false);setMessage("");setOutcome(null);},[]);
 const vitalsDirty=!!(vitals.rr||vitals.spo2||vitals.sbp||vitals.dbp||vitals.hr||vitals.temp||vitals.o2flow||vitals.pain||vitals.glucose||vitals.weight||vitals.height);
 const dirty=!!(code||value||unit||at||method||detail||device||kind!=="numeric"||source!=="MANUAL_ENTRY"||vitalsDirty);
 const askDiscard=useCallback(()=>ask({title:lang==="fr"?"Modifications non enregistrées":"Unsaved changes",message:lang==="fr"?"Abandonner les modifications non enregistrées ?":"Discard unsaved changes?",tone:"danger"}),[ask,lang]);
 const changeContext=useCallback(async(nextPatient:string,nextEncounter:string)=>{
  if(pending.current)return;
  if(dirty&&!await askDiscard())return;
  handoff.current=null;handoffBoundary.current=null;clearPrivate();activeScope.current=nextPatient+"/"+nextEncounter;setPatient(nextPatient);setEncounter(nextEncounter);setPhase("idle");
 },[askDiscard,clearPrivate,dirty]);
 const deny=useCallback((status:number)=>{if(status===401){setPhase("login");return;}handoff.current=null;handoffBoundary.current=null;clearPrivate();activeScope.current="/";setPatient("");setEncounter("");setPhase("denied");},[clearPrivate]);
 useForgetOnNewPerson(()=>deny(403));
 /** false: nobody or somebody else is signed in now, and that has been handled. The same person after signing in again goes on with the same command ids. */
 const stillMine=useCallback(async(begun:string|null)=>{
  const now=continuityBoundary(),hands=await handsSince(begun,now,staff);
  if(hands==="same"){if(attempt.current)attempt.current.boundary=now;if(handoffBoundary.current)handoffBoundary.current=now;return true;}
  deny(hands==="other"?403:401);return false;
 },[deny,staff]);
 useEffect(()=>{
  // Embedded: the chart already names the patient and visit; the page's one-use hand-overs are left for the page.
  if(embedded){setSeeded(true);const id=requestAnimationFrame(()=>firstField.current?.focus());return()=>{cancelAnimationFrame(id);epoch.current++;listEpoch.current++;};}
  handoff.current=takeObservationCaptureHandoff()??handoff.current;
  const obsSeed=handoff.current;
  // The shared patient context (lib/patient-context): a patient opened elsewhere is shown at once, never asked for again.
  const taken=takeActivePatient(obsSeed);
  if(obsSeed)handoffBoundary.current??=continuityBoundary();
  if(taken){
   setPatient(taken.patient);
   if(taken.encounter)setEncounter(taken.encounter);
  }
  setSeeded(true);
  return()=>{epoch.current++;listEpoch.current++;};
 },[]); // eslint-disable-line react-hooks/exhaustive-deps -- read once on open
 useEffect(()=>{const unload=(event:BeforeUnloadEvent)=>{if(dirty||pending.current){event.preventDefault();event.returnValue="";}};window.addEventListener("beforeunload",unload);return()=>{window.removeEventListener("beforeunload",unload);};},[dirty]);
 // A link inside the platform changes the page without unloading it, so the browser never asks: this page asks before typed readings are lost.
 // The accepted click is sent again, so the link still carries the patient to the next page. Nothing leaves while a reading is being saved.
 useEffect(()=>{
  let accepted:HTMLAnchorElement|null=null;
  const follow=(event:MouseEvent)=>{
   if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
   const anchor=event.target instanceof Element?event.target.closest<HTMLAnchorElement>("a[href]"):null;
   if(!anchor||anchor.hasAttribute("download")||anchor.target&&anchor.target!=="_self")return;
   if(anchor===accepted){accepted=null;return;}
   const next=linkAddress(anchor);
   if(next.origin===location.origin&&next.pathname===fullAddress().pathname&&next.search===fullAddress().search&&next.hash)return;
   if(!dirty&&!pending.current)return;
   event.preventDefault();event.stopImmediatePropagation();
   if(pending.current)return;
   void askDiscard().then(ok=>{if(!ok||pending.current)return;accepted=anchor;anchor.click();});
  };
  document.addEventListener("click",follow,true);
  return()=>document.removeEventListener("click",follow,true);
 },[dirty,askDiscard]);
 const liveScore=useMemo(()=>{
  if(vitals.scale==="PEWS"){
   return calculatePews({behaviorScore:vitals.pewsBehavior,cardiovascularScore:vitals.pewsCardio,respiratoryScore:vitals.pewsResp,persistentNebsOrVomiting:vitals.pewsPersistent});
  }
  const input={respiratoryRate:vitals.rr?Number(vitals.rr):undefined,spo2:vitals.spo2?Number(vitals.spo2):undefined,onSupplementalOxygen:vitals.onO2,spo2Scale2:vitals.spo2Scale2,systolicBp:vitals.sbp?Number(vitals.sbp):undefined,heartRate:vitals.hr?Number(vitals.hr):undefined,temperatureC:vitals.temp?Number(vitals.temp):undefined,avpu:vitals.avpu};
  return calculateNews2(input);
 },[vitals]);
 // A reading that is missing adds no points to NEWS2. Until all five are entered the score is not shown as if it were finished: nothing entered must never read "0, low".
 const newsMissing=vitals.scale==="NEWS2"?[!vitals.rr&&(lang==="fr"?"respiration":"breaths"),!vitals.spo2&&"SpO₂",!vitals.sbp&&(lang==="fr"?"tension systolique":"systolic pressure"),!vitals.hr&&(lang==="fr"?"pouls":"heart rate"),!vitals.temp&&(lang==="fr"?"température":"temperature")].filter(Boolean).join(", "):"";
 // Points already reached are shown as "at least": a high reading is not hidden while the others are typed.
 const newsWord=!newsMissing?null:liveScore.total>0?(lang==="fr"?"au moins ":"at least ")+liveScore.total:"—";
 const newsHint=newsMissing?(lang==="fr"?"Score incomplet. Il manque : ":"Score not complete. Still missing: ")+newsMissing+".":"";
 const loaded=loadedFor===scope&&revision!==null;
 const ids=uuid.test(patient)&&uuid.test(encounter);
 const base="/api/clinical/longitudinal/"+patient+"/"+encounter;
 const busy=phase==="loading"||phase==="saving";
 const load=useCallback(async()=>{
  if(pending.current)return;
  const session=continuityBoundary();
  const begun=attempt.current?.boundary??handoffBoundary.current;
  if(begun&&begun!==session&&!await stillMine(begun))return;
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
   if((handoffBoundary.current||attempt.current)&&session!==continuityBoundary()&&!await stillMine(session))return;
   if(j.patientId!==patient||j.encounterId!==encounter||!Number.isSafeInteger(j.data?.revision)){setPhase("unavailable");return;}
   if(ticket!==epoch.current||activeScope.current!==requested)return;
   handoff.current=null;handoffBoundary.current=null;setRevision(j.data.revision);setLoadedFor(requested);setPhase(attempt.current?"uncertain":"ready");
  }catch{if(ticket===epoch.current&&activeScope.current===requested)setPhase("unavailable");}
 },[base,ids,patient,encounter,scope,deny,stillMine]);
 // The visit loads as soon as a patient and a visit are chosen; a failed load is retried from its message.
 useEffect(()=>{if(ids&&phase==="idle"&&loadedFor!==scope)void load();},[ids,phase,loadedFor,scope,load]);
 const complete=ids&&loaded&&code.trim()&&value.trim()&&unit.trim()&&at&&(source!=="DEVICE_VERIFIED"||device.trim());
 const missing=([[code,x.code],[value,x.value],[unit,x.unit],[at,x.at],...(source==="DEVICE_VERIFIED"?[[device,x.device]]:[])] as [string,string][]).filter(([v])=>!v.trim()).map(([,label])=>label);
 const explain=useCallback(async(observationId:string,ofCode:string,still:()=>boolean)=>{
  const read=async(url:string)=>{try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error"});return r.status===200?await r.json():null;}catch{return null;}};
  const [lineage,alerts]=await Promise.all([read(base+"/observations/"+observationId+"/lineage"),read("/api/clinical/observation-governance/alerts?observationId="+observationId)]);
  if(!still())return;
  const row=(lineage?.data?.lineage as Listed[]|undefined)?.find(o=>o.id===observationId&&o.code===ofCode),alert=Array.isArray(alerts?.items)?alerts.items[0]??null:undefined;
  setOutcome({meaning:row?.interpretation??"UNREADABLE",alert:alert===undefined?"UNREADABLE":alert===null?"NONE":String(alert.handoff),route:alert?.route??""});
 },[base]);
 const batch=useRef<{key:string;draft:VitalSetDraft}|null>(null);
 const submitVitalsBatch=useCallback(async()=>{
  if(pending.current||revision===null||loadedFor!==scope||activeScope.current!==scope)return;
  const iso=facilityInputToIso(at||facilityNowInput());
  if(!iso){setPhase("invalid");return;}
  const bounds:[string,string,number,number,string,string][]=[
   [vitals.rr,"RESPIRATORY_RATE",POSSIBLE.respRate.min,POSSIBLE.respRate.max,"/min",lang==="fr"?"Fréquence respiratoire (0–150 /min)":"Respiratory rate (0–150 /min)"],
   [vitals.spo2,vitals.onO2?"SPO2_ON_OXYGEN":"SPO2_ROOM_AIR",0,100,"%",lang==="fr"?"SpO2 (0–100 %)":"SpO2 (0–100 %)"],
   [vitals.sbp,"BP_SYSTOLIC",20,300,"mmHg",lang==="fr"?"PA systolique (20–300 mmHg)":"Systolic BP (20–300 mmHg)"],
   [vitals.dbp,"BP_DIASTOLIC",10,POSSIBLE.diastolic.max,"mmHg",lang==="fr"?"PA diastolique (10–200 mmHg)":"Diastolic BP (10–200 mmHg)"],
   [vitals.hr,"HEART_RATE",0,300,"/min",lang==="fr"?"Pouls / FC (0–300 /min)":"Heart rate (0–300 /min)"],
   [vitals.temp,"BODY_TEMPERATURE",POSSIBLE.temperature.min,POSSIBLE.temperature.max,"°C",lang==="fr"?"Température (20–45 °C)":"Temperature (20–45 °C)"],
   // Same codes, units and typing-error ranges as the triage form (lib/triage-vitals.mjs) and the single-observation presets.
   [vitals.o2flow,"OXYGEN_FLOW_RATE",0.1,70,"L/min",lang==="fr"?"Débit d’oxygène (0,1–70 L/min)":"Oxygen flow rate (0.1–70 L/min)"],
   [vitals.pain,"PAIN_SCORE",0,10,"/10",lang==="fr"?"Score de douleur (0–10)":"Pain score (0–10)"],
   [glucoseToMmol(vitals.glucose,glucoseUnit),"BLOOD_GLUCOSE",0.5,50,"mmol/L",(lang==="fr"?"Glycémie":"Blood glucose")+" ("+String(glucoseMin).replace(".",lang==="fr"?",":".")+"–"+String(glucoseMax).replace(".",lang==="fr"?",":".")+" "+meter.word+")"],
   [vitals.weight,"BODY_WEIGHT",0.3,400,"kg",lang==="fr"?"Poids (0,3–400 kg)":"Weight (0.3–400 kg)"],
   [vitals.height,"BODY_HEIGHT",20,250,"cm",lang==="fr"?"Taille (20–250 cm)":"Height (20–250 cm)"],
  ];
  if(vitals.o2flow.trim()&&!vitals.onO2){setPhase("invalid");setMessage(x.o2flowNeedsO2);return;}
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
  // One command per intent (same visit, time, readings and source), saved together or not at all: a retry after a lost answer sends the same
  // command again, so nothing is stored twice. Changed inputs are a new intent; so is the press after a definite refusal.
  // The set is typed by hand: a device claim belongs to the single measurement below, with its device.
  const by=source==="DEVICE_VERIFIED"?"MANUAL_ENTRY":source;
  const key=JSON.stringify([scope,at,entries,by,detail.trim()]);
  if(!batch.current||batch.current.key!==key)batch.current={key,draft:vitalSetDraft({entries:entries.map(([code,value,unit])=>({code,value,unit})),
   measuredAt:iso,source:detail.trim()?by+":"+detail.trim():by,revision,newId:()=>uuidV4()})};
  const {draft}=batch.current;let last:Response|null=null;
  pending.current=true;setPhase("saving");setMessage("");setOutcome(null);
  try{
   const result=await sendVitalSet(draft,async command=>last=await fetch(base+"/observation-commands",{method:"POST",credentials:"same-origin",cache:"no-store",redirect:"error",headers:{"Content-Type":"application/json",Accept:"application/json",...csrfHeader()},body:JSON.stringify(command)}));
   const waiting=heldWords(draft.held,lang);
   if(typeof result==="number"){
    if([401,403,404].includes(result)){deny(result);return;}
    if(result>=500){setPhase("uncertain");return;}
    batch.current=null;setMessage(last?await observationReason(last,lang):"");setPhase(result===409?"held":"refused");return;
   }
   if(result==="uncertain"||result==="interrupted"){setPhase("uncertain");return;}
   batch.current=null;
   if(result==="held"){setMessage(waiting);setPhase("held");return;}
   setRevision(draft.commands[0].expectedRevision+1);
   setVitals(BLANK_VITALS);setPhase("done");setMessage(`(${draft.observations.length} ${lang==="fr"?"mesures":"measurements"})`+(waiting?" "+waiting:""));
   inFront.markSaved();embedded?.onRecorded?.();
  }catch{setPhase("uncertain");}
  finally{pending.current=false;}
 },[at,base,deny,detail,lang,loadedFor,revision,scope,source,vitals,x,inFront,embedded,glucoseUnit,glucoseMin,glucoseMax,meter.word]);
 const submit=useCallback(async()=>{
  if(pending.current)return;
  if(!complete||revision===null||loadedFor!==scope||activeScope.current!==scope){setPhase("invalid");return;}
  const measuredIso=facilityInputToIso(at);
  if(!measuredIso){setPhase("invalid");return;}
  if(!attempt.current){
   const observationId=uuidV4();
   const op=kind==="numeric"?"observation.capture_numeric":kind==="text"?"observation.capture_text":"observation.capture_categorical";
   // A device reading names its device on the capture itself, so the facility rule "Device readings must be verified" can hold it at once (V1061).
   const steps:Step[]=[{operation:op,inputs:{observationId,code:code.trim(),unit:typedUnit==="MMOL_L"?unit.trim():"mmol/L",value:typedUnit==="MMOL_L"?value.trim():glucoseToMmol(value.trim(),typedUnit),measuredAt:measuredIso,...(source==="DEVICE_VERIFIED"?{device:device.trim()}:{})}}];
   steps.push({operation:"observation.attach_source",inputs:{observationId,source:detail.trim()?source+":"+detail.trim():source}});
   if(method.trim())steps.push({operation:"observation.record_context",inputs:{observationId,context:method.trim()}});
   steps.push({operation:"observation.request_verification",inputs:{observationId}});
   // Each accepted action advances the encounter by one revision. Replays must use the original request.
   const commands=steps.map((step,index)=>({...step,commandId:uuidV4(),expectedRevision:revision+index}));
   attempt.current={scope,boundary:continuityBoundary(),next:0,commands};
  }
  const draft=attempt.current,ticket=epoch.current;
  if(draft.scope!==scope){deny(403);return;}
  if(draft.boundary!==continuityBoundary()&&!await stillMine(draft.boundary))return;
  const current=()=>attempt.current===draft&&epoch.current===ticket&&activeScope.current===scope;
  pending.current=true;setPhase("saving");setMessage("");setOutcome(null);
  try{
   while(draft.next<draft.commands.length){
    if(!current())return;
    if(draft.boundary!==continuityBoundary()&&!await stillMine(draft.boundary))return;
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
    if(draft.boundary!==continuityBoundary()&&!await stillMine(draft.boundary))return;
    if(!Number.isSafeInteger(j.revision)||j.revision!==command.expectedRevision+1){setPhase("uncertain");return;}
    draft.next++;setRevision(j.revision);
   }
   const measured0=draft.commands[0].inputs;void explain(measured0.observationId,measured0.code,()=>epoch.current===ticket&&activeScope.current===scope);
   attempt.current=null;setValue("");setPhase("done");setMessage("");
  }catch{if(current())setPhase("uncertain");}
  finally{pending.current=false;}
 },[complete,revision,at,kind,code,unit,value,source,device,detail,method,base,loadedFor,scope,deny,stillMine,lang,explain]);
 const list=useCallback(async()=>{
  if(pending.current||!loaded)return;const ticket=++listEpoch.current,requested=scope;
  setListPhase("loading");setListed([]);setListMore(false);
  try{
   const r=await fetch(base+"/observations?code="+encodeURIComponent(listCode.trim()),{credentials:"same-origin",cache:"no-store",redirect:"error"});
   if(ticket!==listEpoch.current||activeScope.current!==requested)return;
   if(r.status===401){setListPhase("login");deny(r.status);return;}
   if(r.status===403||r.status===404){deny(r.status);return;}
   if(r.status!==200){setListPhase("unavailable");return;}
   const j=await r.json();
   if(!Array.isArray(j.data?.observations)){setListPhase("unavailable");return;}
   if(ticket!==listEpoch.current||activeScope.current!==requested)return;
   setListed(j.data.observations);setListMore(Boolean(j.data.nextCursor));setListPhase("ready");
  }catch{if(ticket===listEpoch.current&&activeScope.current===requested)setListPhase("unavailable");}
 },[base,listCode,loaded,scope,deny]);
 const settled=phase==="done"||phase==="partial";
 // The list follows the chosen measurement and is read again after each recording.
 useEffect(()=>{if(loaded&&listCode.trim())void list();},[loaded,listCode,list,settled]);
 const status=phase==="done"?x.done+(message?" "+message:""):phase==="ready"?x.ready:x[phase];
 const who=nameOf(patient);
 const stated=phase==="loading"||phase==="unavailable"||phase==="login"||phase==="denied";
 /** Recording is a clinical commit: the nurse confirms the patient by name first. Not asked for a set entered over the patient's own chart: that panel
  * names the patient at its top and the visit cannot be changed there. */
 const confirmed=async(run:()=>Promise<void>)=>{if(await (inFrontAsk??ask)({title:x.confirmTitle,message:x.confirmFor+" "+who+(lang==="fr"?" ?":"?"),confirmLabel:x.confirmYes,tone:"primary"}))await run();};
 // This page writes to a visit. The triage nurse has no right to open one: said before a patient is chosen, with the page where they do record vital signs.
 const mayOpenVisit=useMayOpen("M04-S01");
 const measureName=(c:string)=>{const p=PRESETS.find(q=>q[0]===c);return p?(lang==="fr"?p[3]:p[2]):c;};
 const [listQuery,setListQuery]=useState("");
 const shownList=listed.filter(o=>matches(listQuery,measureName(o.code),o.value,o.unit,stateLabel(o.status,lang),interpretationText(o.interpretation,lang)));
 const readingRows=[...listed.reduce((m,o)=>{const k=interpretationText(o.interpretation,lang);m.set(k,(m.get(k)??0)+1);return m;},new Map<string,number>())] as ChartRow[];
 const bedsideLink=(target:string,label:ReactNode)=><IfOpen key={target} screen={target}><PatientTaskLink screen={target} patient={patient} encounter={encounter} className="button button-secondary">{label}</PatientTaskLink></IfOpen>;
 return <section className="syn-m06" lang={lang} data-real-screen-id="M06-S01" data-embedded={embedded?"":undefined}>
  {!embedded&&<DrawnHead icon={HeartPulse} title={x.title} sub={x.drawnSub}>
   <OutsideShell><button type="button" className="button button-secondary" aria-pressed={lang==="fr"} onClick={()=>setLang(lang==="en"?"fr":"en")}><Languages aria-hidden="true"/>{x.lang}</button></OutsideShell></DrawnHead>}
  <p role="note" className="text-helper">{x.note}</p>
  {!embedded&&!mayOpenVisit&&<StateMessage kind="unavailable" lang={lang} message={lang==="fr"?"Cette page enregistre les constantes d’une consultation ou d’un séjour, que votre poste ne peut pas ouvrir. Au triage, notez les constantes dans l’évaluation de triage.":"This page records vital signs for a consultation or a stay, which your job cannot open. At triage, record the vital signs in the triage assessment."}
   action={<a className="button button-secondary" href={screenPath("M03-S03")}><HeartPulse aria-hidden="true"/>{lang==="fr"?"Ouvrir l’évaluation de triage":"Open the triage assessment"}</a>}/>}
  <NoCriticalLimits lang={lang}/>
  {seeded&&!embedded&&<PatientContextBar idPrefix="obs" lang={lang} patient={patient} encounter={encounter} disabled={busy} lockVisit={false} onChange={next=>{void changeContext(next.patient,next.encounter);}}/>}
  {uuid.test(patient)&&!embedded&&<>
   <nav className="syn-m06-actions" aria-label={x.openFor}>
    {bedsideLink("M05-S01",<><FileText aria-hidden="true"/>{x.chart}</>)}
    {bedsideLink("M09-S01",<><Pill aria-hidden="true"/>{x.mar}</>)}
    {bedsideLink("M10-S01",<><ClipboardList aria-hidden="true"/>{x.tasks}</>)}
   </nav>
  </>}
  <fieldset className="syn-m06-plain" disabled={phase==="saving"}>
  {phase==="loading"&&<StateMessage kind="loading" message={x.loading} lang={lang}/>}
  {phase==="unavailable"&&<StateMessage kind="error" message={x.unavailable} onRetry={()=>void load()} lang={lang}/>}
  {(phase==="login"||phase==="denied")&&<StateMessage kind={phase} message={x[phase]} onRetry={phase==="login"?()=>void load():undefined} lang={lang}/>}
  <div role="status" aria-live="polite" data-clinical-status={phase}>{!stated&&<>{status}{phase!=="done"&&message&&<span> {message}</span>}</>}</div>
  {outcome&&<div role="alert" data-observation-outcome={outcome.meaning} data-observation-alert={outcome.alert}><p><strong>{x.meaning}:</strong> {outcome.meaning==="UNREADABLE"?x.meaningNone:interpretationText(outcome.meaning,lang)}</p>
   <p>{outcome.alert==="UNREADABLE"?x.alertUnknown:outcome.alert==="NONE"?x.alertNone:handoffText(outcome.alert,lang)}{outcome.route==="ON_DUTY_TEAM"&&<> {x.alertTeam}</>}</p></div>}
  {ids&&<TabList tabs={[{key:"vitals",label:x.modeVitals},{key:"single",label:x.modeSingle}]} active={mode} onChange={k=>setMode(k as "single"|"vitals")} label={x.modeLabel} idPrefix="obs-mode"/>}
  {ids&&<TabPanel idPrefix="obs-mode" tabKey="vitals" active={mode==="vitals"}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void (embedded?submitVitalsBatch():confirmed(submitVitalsBatch));}} aria-label={x.modeVitals}>
   <div className="syn-m06-score" data-band={(vitals.scale==="NEWS2"&&!newsCounts)||newsWord==="—"?undefined:liveScore.band}>
    <div className="syn-m06-score-head">
     <div><strong>{vitals.scale}{lang==="fr"?" : ":": "}{vitals.scale==="NEWS2"&&!newsCounts?"—":newsWord!==null?newsWord:<>{liveScore.total} — {x["band_"+liveScore.band as "band_low"]}</>}</strong>
      <p className="text-helper">{vitals.scale==="NEWS2"&&!newsCounts?NEWS_NOT_FOR[lang]:<>{newsHint}{liveScore.total>0&&newsHint?" ":""}{newsMissing&&!liveScore.total?"":liveScore.clinicalResponse[lang]}</>}</p></div>
     <Field label={x.scale} lang={lang}><select value={vitals.scale} onChange={e=>setVitals(v=>({...v,scale:e.target.value as "NEWS2"|"PEWS"}))}><option value="NEWS2">NEWS2 ({x.adult})</option><option value="PEWS">PEWS ({x.child})</option></select></Field>
     {askPregnant&&<Field label={lang==="fr"?"Enceinte ?":"Pregnant?"} lang={lang}><select value={pregnant} onChange={e=>setPregnantFor({patient,value:e.target.value})}><option value="">{lang==="fr"?"Choisir":"Choose"}</option><option value="no">{lang==="fr"?"Non":"No"}</option><option value="yes">{lang==="fr"?"Oui":"Yes"}</option><option value="unknown">{lang==="fr"?"Ne sait pas":"Not known"}</option></select></Field>}
    </div>
    {liveScore.breakdown.some(b=>b.score>0)&&<ul className="syn-m06-chips" aria-label={x.scoreParts}>
     {liveScore.breakdown.filter(b=>b.score>0).map(b=><li key={b.parameter} data-high={b.score>=3||undefined}>{b.parameter}{lang==="fr"?" : ":": "}{b.value} (+{b.score})</li>)}
    </ul>}
   </div>
   <FormSection legend={x.secBreathing} columns={3}>
    <Field label={x.rr} lang={lang}><input ref={firstField} type="number" min={0} max={120} step={1} inputMode="numeric" value={vitals.rr} onChange={e=>setVitals(v=>({...v,rr:e.target.value}))}/></Field>
    <Field label={x.spo2} lang={lang}><input type="number" min={0} max={100} step="0.1" inputMode="decimal" value={vitals.spo2} onChange={e=>setVitals(v=>({...v,spo2:e.target.value}))}/></Field>
    <CheckField label={x.onO2} lang={lang} checked={vitals.onO2} onChange={on=>setVitals(v=>({...v,onO2:on}))}/>
    <Field label={x.o2flow} lang={lang}><input type="number" min={0.1} max={70} step="0.1" inputMode="decimal" value={vitals.o2flow} onChange={e=>setVitals(v=>({...v,o2flow:e.target.value}))}/></Field>
    {vitals.scale==="NEWS2"&&<CheckField label={x.scale2} lang={lang} checked={vitals.spo2Scale2} onChange={on=>setVitals(v=>({...v,spo2Scale2:on}))}/>}
   </FormSection>
   <FormSection legend={x.secCirculation} columns={3}>
    <Field label={x.sbp} lang={lang}><input type="number" min={20} max={300} step={1} inputMode="numeric" value={vitals.sbp} onChange={e=>setVitals(v=>({...v,sbp:e.target.value}))}/></Field>
    <Field label={x.dbp} lang={lang}><input type="number" min={10} max={220} step={1} inputMode="numeric" value={vitals.dbp} onChange={e=>setVitals(v=>({...v,dbp:e.target.value}))}/></Field>
    <Field label={x.hr} lang={lang}><input type="number" min={0} max={300} step={1} inputMode="numeric" value={vitals.hr} onChange={e=>setVitals(v=>({...v,hr:e.target.value}))}/></Field>
   </FormSection>
   <FormSection legend={x.secNeuro} columns={3}>
    <Field label={x.temp} lang={lang}><input type="number" min={25} max={46} step="0.1" inputMode="decimal" value={vitals.temp} onChange={e=>setVitals(v=>({...v,temp:e.target.value}))}/></Field>
    <Field label={x.avpu} lang={lang}><select value={vitals.avpu} onChange={e=>setVitals(v=>({...v,avpu:e.target.value as AvpuLevel}))}><option value="A">A — {x.avpuA}</option><option value="C">C — {x.avpuC}</option><option value="V">V — {x.avpuV}</option><option value="P">P — {x.avpuP}</option><option value="U">U — {x.avpuU}</option></select></Field>
   </FormSection>
   <FormSection legend={x.secOther} columns={3}>
    <Field label={x.pain} lang={lang}><input type="number" min={0} max={10} step={1} inputMode="numeric" value={vitals.pain} onChange={e=>setVitals(v=>({...v,pain:e.target.value}))}/></Field>
    <Field label={(lang==="fr"?"Glycémie (":"Blood glucose (")+meter.word+")"+mmolBeside(vitals.glucose,glucoseUnit)} lang={lang}><input type="number" min={glucoseMin} max={glucoseMax} step={glucoseUnit==="G_L"?"0.01":glucoseUnit==="MG_DL"?"1":"0.1"} inputMode="decimal" value={vitals.glucose} onChange={e=>setVitals(v=>({...v,glucose:e.target.value}))}/></Field>
    <Field label={x.weight} lang={lang}><input type="number" min={0.3} max={400} step="0.1" inputMode="decimal" value={vitals.weight} onChange={e=>setVitals(v=>({...v,weight:e.target.value}))}/></Field>
    <Field label={x.height} lang={lang}><input type="number" min={20} max={250} step="0.1" inputMode="decimal" value={vitals.height} onChange={e=>setVitals(v=>({...v,height:e.target.value}))}/></Field>
   </FormSection>
   {vitals.scale==="PEWS"&&<FormSection legend={x.secPews} columns={3}>
    <Field label={x.pewsBehavior} lang={lang}><select value={vitals.pewsBehavior} onChange={e=>setVitals(v=>({...v,pewsBehavior:Number(e.target.value) as 0|1|2|3}))}><option value={0}>0 — {lang==="fr"?"Normal, joue":"Playing, appropriate"}</option><option value={1}>1 — {lang==="fr"?"Somnolent":"Sleeping"}</option><option value={2}>2 — {lang==="fr"?"Irritable":"Irritable"}</option><option value={3}>3 — {lang==="fr"?"Léthargique ou confus":"Lethargic or confused"}</option></select></Field>
    <Field label={x.pewsCardio} lang={lang}><select value={vitals.pewsCardio} onChange={e=>setVitals(v=>({...v,pewsCardio:Number(e.target.value) as 0|1|2|3}))}><option value={0}>0 — {lang==="fr"?"Rose, recoloration 1 à 2 s":"Pink, capillary refill 1 to 2 s"}</option><option value={1}>1 — {lang==="fr"?"Pâle, recoloration 3 s":"Pale, capillary refill 3 s"}</option><option value={2}>2 — {lang==="fr"?"Gris, recoloration 4 s":"Grey, capillary refill 4 s"}</option><option value={3}>3 — {lang==="fr"?"Gris marbré, recoloration 5 s ou plus":"Grey and mottled, capillary refill 5 s or more"}</option></select></Field>
    <Field label={x.pewsResp} lang={lang}><select value={vitals.pewsResp} onChange={e=>setVitals(v=>({...v,pewsResp:Number(e.target.value) as 0|1|2|3}))}><option value={0}>0 — {lang==="fr"?"Normal":"Normal"}</option><option value={1}>1 — {lang==="fr"?"Fréquence plus de 10 au-dessus de la normale, ou oxygène":"Rate more than 10 above normal, or oxygen"}</option><option value={2}>2 — {lang==="fr"?"Fréquence plus de 20 au-dessus de la normale, ou tirage":"Rate more than 20 above normal, or retractions"}</option><option value={3}>3 — {lang==="fr"?"Détresse ou apnée":"Distress or apnoea"}</option></select></Field>
    <CheckField label={x.pewsPersistent} lang={lang} checked={vitals.pewsPersistent} onChange={on=>setVitals(v=>({...v,pewsPersistent:on}))}/>
   </FormSection>}
   <FormSection legend={x.secTime} note={x.timeNote}>
    <FacilityDateTimeInput label={x.at} lang={lang} value={at} onChange={setAt}/>
   </FormSection>
   <FormActions primary={x.recordSet} icon={<Save aria-hidden="true"/>} busy={phase==="saving"} busyLabel={x.saving} disabled={busy||!loaded||!vitalsDirty} sticky={!!embedded}/>
  </form></TabPanel>}
  {ids&&<TabPanel idPrefix="obs-mode" tabKey="single" active={mode==="single"}>
  <form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();void (attempt.current?submit():confirmed(submit));}} aria-label={x.modeSingle}>
   <RequiredNote lang={lang}/>
   <fieldset className="syn-m06-plain" disabled={attempt.current!==null}>
   <FormSection legend={x.secMeasure} columns={2}>
    <Field label={x.preset} lang={lang}><select value={PRESETS.some(p=>p[0]===code)?code:""} onChange={e=>{const p=PRESETS.find(q=>q[0]===e.target.value);setCode(p?p[0]:"");setUnit(p?p[0]==="BLOOD_GLUCOSE"?meter.word:p[1]:"");if(p)setKind("numeric");}}>
     <option value="">{x.presetNone}</option>{PRESETS.map(p=><option key={p[0]} value={p[0]}>{lang==="fr"?p[3]:p[2]} ({p[0]==="BLOOD_GLUCOSE"?meter.word:p[1]})</option>)}</select></Field>
    <Field label={x.code} lang={lang} required><input value={code} maxLength={128} onChange={e=>setCode(e.target.value)} autoComplete="off"/></Field>
    <Field label={x.kind} lang={lang}><select value={kind} onChange={e=>setKind(e.target.value as Kind)}>
     <option value="numeric">{x.numeric}</option><option value="text">{x.text}</option><option value="categorical">{x.categorical}</option></select></Field>
    <Field label={x.value} lang={lang} required><input value={value} maxLength={256} inputMode={kind==="numeric"?"decimal":"text"} onChange={e=>setValue(e.target.value)} autoComplete="off"/></Field>
    <Field label={x.unit+mmolBeside(value,typedUnit)} lang={lang} required><input value={unit} maxLength={64} onChange={e=>setUnit(e.target.value)} autoComplete="off"/></Field>
    <FacilityDateTimeInput label={x.at} lang={lang} value={at} onChange={setAt}/>
   </FormSection>
   <FormSection legend={x.secSource} columns={2}>
    <Field label={x.source} lang={lang}><select value={source} onChange={e=>setSource(e.target.value as (typeof SOURCES)[number])}>
     {SOURCES.map(s=><option key={s} value={s}>{x[s]}</option>)}</select></Field>
    {source==="DEVICE_VERIFIED"&&<Field label={x.device} lang={lang} required><input value={device} maxLength={128} onChange={e=>setDevice(e.target.value)} autoComplete="off"/></Field>}
    <Field label={x.detail} lang={lang} optional><input value={detail} maxLength={100} onChange={e=>setDetail(e.target.value)} autoComplete="off"/></Field>
    <Field label={x.method} lang={lang} optional><input value={method} maxLength={256} onChange={e=>setMethod(e.target.value)} autoComplete="off"/></Field>
   </FormSection>
   </fieldset>
   {missing.length>0&&attempt.current===null&&<p className="text-helper">{x.missing} {missing.join(", ")}</p>}
   <FormActions primary={attempt.current?x.retry:x.submit} icon={<Save aria-hidden="true"/>} busy={phase==="saving"} busyLabel={x.saving} disabled={busy||!complete}/>
  </form></TabPanel>}
  {loaded&&!embedded&&<><section className={drawnStyles.listCard} aria-labelledby="obs-list-title" data-drawn-list=""><h2 id="obs-list-title">{x.listTitle}</h2>
   <Field label={x.listCode} lang={lang}><select id="ob-list-code" value={listCode} onChange={e=>setListCode(e.target.value)}>
    <option value="">{x.listPick}</option>{PRESETS.map(p=><option key={p[0]} value={p[0]}>{lang==="fr"?p[3]:p[2]}</option>)}{listCode&&!PRESETS.some(p=>p[0]===listCode)&&<option value={listCode}>{listCode}</option>}</select></Field>
   {listPhase==="loading"&&<StateMessage kind="loading" message={x.loading} lang={lang}/>}
   {listPhase==="unavailable"&&<StateMessage kind="error" message={x.listFailed} onRetry={()=>void list()} lang={lang}/>}
   {listPhase==="ready"&&listed.length===0&&<StateMessage kind="empty" message={x.listEmpty} lang={lang}/>}
   <div role="status" aria-live="polite" data-list-status={listPhase}>{listPhase==="ready"&&listed.length>0&&listMore?x.listMore:""}</div>
   {listed.length>0&&<ListTools lang={lang} query={listQuery} onQuery={setListQuery} shown={shownList.length} total={listed.length}/>}
   {listed.length>0&&<div className={"syn-m06-scroll "+listIn}><table className="list-rows"><thead><tr><th scope="col">{x.measure}</th><th scope="col">{x.value}</th><th scope="col">{x.unit}</th><th scope="col">{x.at}</th><th scope="col">{x.status}</th><th scope="col">{x.meaning}</th></tr></thead>
    <tbody>{shownList.map(o=><tr key={o.id} data-observation-id={o.id}><td>{measureName(o.code)}</td><td>{o.value}</td><td>{o.unit}</td><td>{showTime(o.measuredAt)}</td><td>{stateLabel(o.status,lang)}</td><td>{interpretationText(o.interpretation,lang)}</td></tr>)}</tbody></table></div>}
   <ListFoot/>
  </section>
  <ChartGrid data-observation-charts="">
   <ChartCard title={x.readingsChart} sub={x.readingsSub}><Ring rows={readingRows} label={x.readingsChart} empty={x.listEmpty}/></ChartCard>
   <ChartCard title={x.scoreChart} sub={x.scoreSub}><NotYet lang={lang}/></ChartCard>
  </ChartGrid></>}
  </fieldset>
  {dialog}
 </section>;
}
