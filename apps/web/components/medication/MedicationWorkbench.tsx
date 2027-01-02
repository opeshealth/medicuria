"use client";
/** Prescribing screens of the clinical area (module M08). Calls the medicine service through /api/medication/proxy, which runs the allergy, interaction
 * and dose checks. The screen never rounds, converts or fills in a dose. */
import {askClearNumber} from "../../lib/clear-number";
import {DateInput} from "../ui/DateInput";
import {uuidV4} from "../../lib/uuid";
import {RecordLink} from "../record-detail/RecordDetail";
import {DETAIL_TEXT} from "../record-detail/record-detail-text";
import {recordPath} from "../record-detail/detail-routes.mjs";
import {Check,ChevronRight,CircleAlert,ClipboardCheck,ClipboardList,Clock,Droplet,FilePen,FileText,FlaskConical,LayoutDashboard,ListChecks,MousePointerClick,OctagonPause,Pill,Plus,Printer,Radiation,RotateCcw,RotateCw,Save,Send,ShieldCheck,Stethoscope,Trash2,User,UserCheck,X,type LucideIcon} from "lucide-react";
import {DrawnCard,DrawnHead,DrawnStrip,DrawnTabs,DrawnTools,ThIcon,drawn} from "../dashboards/doctor/DrawnPage";
import {DrawnHead as NurseHead,ListTools,drawnStyles as nurseStyles,listClass as nurseList,matches} from "../nursing/NursePage";
import {serverMessage,stateLabel} from "../../lib/clinical/server-message";
import {RefusalState} from "../app-shell/RefusalState";
import {UnreadList} from "../app-shell/ListRead";
import {isRefusalCode} from "../../lib/app-shell/module-status.mjs";
import {useShellLanguage} from "../../lib/app-shell/lang-sync";
import {useCallback,useEffect,useRef,useState} from "react";
import {uuid} from "../../lib/clinical-bff";
import {codeFromWords} from "../../lib/signing/codes";
import {medicationCall} from "../../lib/medication/client";
import {paperLine,signedOrders} from "../../lib/consultation/prescription-paper.mjs";
import {paperAllergy,paperMedicines} from "../consultation/prescription-doc";
import {printDocument} from "../print/PrintPreview";
import {allergyWords} from "../../lib/allergies/allergy-reading.mjs";
import {recordNumber} from "../../lib/registry/patient-search";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {staffName,useStaffNames} from "../notes/use-staff-names";
import {dict,errorText,label,refusalText,type Lang,type Key} from "./medication-i18n";
import {InteractionPanel,type InteractionChoice,type InteractionScreen} from "./InteractionPanel";
import styles from "../../app/workforce/referrals/referrals.module.css";
import {showDate,showTime,useFacilityProfile} from "../../lib/facility-profile";
import {MedicationSettings} from "./MedicationSettings";
import {FirstDoseChoice,useInBed} from "./FirstDoseChoice";
import {FormularyPicker} from "./FormularyPicker";
import {TerminologyPicker} from "./TerminologyPicker";
import {RoutePicker} from "./RoutePicker";
import {matchReasonReady,type AllergyMatch} from "../../lib/medication/allergy-match.mjs";
import {GAP_REASON_MAX,gapMinutes,gapReasonReady,gapWords} from "../../lib/medication/dose-gap.mjs";
import {reasonNeeded,unknownInputs,unknownTick} from "../../lib/medication/unknown-inputs.mjs";
import {AllergyMatchNotice,AllergyReading,StoredAllergyReading,type AllergyChoice,type StoredReading} from "./AllergyReading";
import {routeWords} from "../../lib/medication/route-words.mjs";
import {PACK_UNIT,packFieldLabel} from "../../lib/pharmacy/selling-unit.mjs";
import {PackQuantity} from "./PackQuantity";
import {Badge,CheckField,ConfirmDialog,FacilityDateTimeInput,Field as KitField,FormActions,FormSection,PatientBanner,RequiredNote,StateMessage,TabList,TabPanel,facilityInputToIso,getFacilityZoneLabel} from "../dashboards/kit";
import type {Column} from "../dashboards/kit";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import actions from "../shared-pickers/actions.module.css";
import {usePatientNames} from "../../lib/app-shell/patient-names";
import Link from "next/link";
import {useRouter} from "next/navigation";
import type {MouseEvent} from "react";
import {handOff,takeContext,M08_ROUTE} from "../../lib/medication-prescribing/task-context";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {isEncounterNavigation,setEncounterContext} from "../encounters/encounter-context";
import {setPatientHandoff} from "../encounters/patient-handoff";
import {takeActivePatient} from "../../lib/patient-context/active-patient";
import {fullAddress} from "../../lib/patient-context/plain-address.ts";
import {PatientContextBar} from "../encounters/PatientContext";

/**
 * Prescribing screens: medication worklist, reconciliation, prescription editor, safety review, order detail, hold and cancellation, reassessment queue.
 * Talks only to /api/medication/proxy; when prescribing is not switched on or not connected the screen says so and offers nothing else.
 * Drug name, dose, unit and route wrap and are never cut short; a unit sits next to its value; nothing is rounded, converted or calculated here.
 * Authorization is a full review screen with the allergy and interaction findings above the button, and a confirmation that names the patient and the medicine.
 * No drug, dose, unit, route or reason suggestion or default value lives in this file.
 */
export type MedicationScreen="M08-S01"|"M08-S02"|"M08-S03"|"M08-S04"|"M08-S05"|"M08-S06"|"M08-S07";
type Row={orderId:string;patientId:string;status:string;version:number;prescriberId:string;updatedAt:string;medication:string;priority:string;reviewRequired:boolean;currentRevision:number;assessedRevision:number|null;openStop:boolean;givenLateAt?:string|null;changedInputs?:{safetyRevision:number;writerModule:string;inputIds:string}[]};
type Assessment={assessmentId:string;orderVersion:number;kind:string;safetyRevision:number;postRevision:number|null;rulePackageVersion:number;rulePackageHash:string;outcome:string;missingInputIds:string;staleInputIds:string;inputVersions:{inputId:string;entityVersion:number|null;state:string;missing:boolean;stale:boolean}[];findings:{code:string;severity:string;detailRef:string}[];overrideReasonCode:string|null;recordedAt:string;acceptedUnknownInputs?:string[]};
type Fulfil={ticketId:string;dispenseId:string;quantity:string;unitCode:string;expiresAt:string;decision:string|null;denialCode:string|null;handedOverAt:string|null;handedOverQuantity:string|null;handedOverUnitCode:string|null;stopReason:string|null;stopResolution:string|null};
type Coding={system:string;code:string};type FhirQty={value:number;system:string;code:string};
type Detail={orderId:string;patientId:string;encounterId:string;status:string;version:number;prescriberId:string;authorizedBy:string|null;currentRevision:number;assessedRevision:number|null;reviewRequired:boolean;highAlert:boolean;independentCheck:string|null;allergiesRead?:StoredReading|null;allergyMatches?:AllergyMatch[];allergyMatchReasonRequired?:boolean;missedDose?:{doseId:string;scheduledAt:string;nextDoseAt:string|null}|null;repeatedEarly?:{doseId:string;askedAt:string;reason:string;askedBy:string}[];givenLate?:{doseId:string;scheduledAt:string;givenAt:string;reasonCode:string|null;recordedBy:string;nextDoseAt:string|null}[];unknownInputsAllowed?:boolean;
 fhir:{medicationReference:{reference:string;display:string};priority:string;dosageInstruction:{asNeededBoolean:boolean;route:{coding:Coding[]};timing:{code:{coding:Coding[]}};doseAndRate:{doseQuantity:FhirQty}[]}[];dispenseRequest?:{quantity?:FhirQty;expectedSupplyDuration?:FhirQty}};
 versions:{version:number;status:string;reasonCode:string|null;effectiveAt:string|null;recordedBy:string;recordedAt:string}[];assessments:Assessment[];fulfilment:Fulfil[];administrations:null};
type Line={sourceType:string;sourceRef:string;formularyEntryId:string;formularyVersion:string;reportedText:string;doseText:string;lastDoseAt:string;discrepancy:boolean;discrepancyNote:string;disposition:string};
type Recon={reconciliationId:string;encounterId:string;status:string;preparedBy:string;preparedAt:string;lines:{lineNo:number;sourceType:string;reportedText:string|null;formularyEntryId:string|null;doseText:string|null;lastDoseAt:string|null;discrepancy:boolean;discrepancyNote:string|null;disposition:string}[]};
type Editor=Record<"patient"|"encounter"|"entry"|"entryVersion"|"priority"|"dose"|"unitSystem"|"unitCode"|"routeSystem"|"routeCode"|"freqSystem"|"freqCode"|"duration"|"durationSystem"|"durationUnit"|"dispense"|"dispenseSystem"|"dispenseUnit"|"indication"|"diagnosis"|"weight"|"weightSystem"|"weightUnit",string>&{asNeeded:boolean};
const blankLine=():Line=>({sourceType:"REPORTED",sourceRef:"",formularyEntryId:"",formularyVersion:"",reportedText:"",doseText:"",lastDoseAt:"",discrepancy:false,discrepancyNote:"",disposition:"UNRESOLVED"});
const blankEditor=():Editor=>({patient:"",encounter:"",entry:"",entryVersion:"",priority:"routine",dose:"",unitSystem:"",unitCode:"",routeSystem:"",routeCode:"",freqSystem:"",freqCode:"",duration:"",durationSystem:"",durationUnit:"",dispense:"",dispenseSystem:"",dispenseUnit:"",indication:"",diagnosis:"",weight:"",weightSystem:"",weightUnit:"",asNeeded:false});
const SCREENS:{id:MedicationScreen;key:Key}[]=[{id:"M08-S01",key:"s01"},{id:"M08-S02",key:"s02"},{id:"M08-S03",key:"s03"},{id:"M08-S04",key:"s04"},{id:"M08-S05",key:"s05"},{id:"M08-S06",key:"s06"},{id:"M08-S07",key:"s07"}];
/** Canonical M08 route. Identifiers never go in the URL: they travel through the one-use hand-off in lib/medication-prescribing/task-context. */
const here=(s:MedicationScreen)=>M08_ROUTE(s);
/** FINAL-doctor.html, "Orders & prescriptions" (13 Dec): the words the drawn page adds to the medication worklist. */
const DRAWN={
 en:{line:"Every order, and how far it has got.",newOrder:"New order",strip:"Orders still open",rxOpen:"Prescriptions still open",labOpen:"Laboratory still open",imagingOpen:"Imaging still open",bloodOpen:"Blood still open",
  notYet:"Not available yet",showing:"Showing {a}–{b} of {n}",
  s05Line:"Open an order to see it, its dispensing and what changed.",s05List:"Orders",open:"Open",opened:"Open now",all:"All",chipReview:"Needs review",chipStop:"Release stopped",action:"Action"},
 fr:{line:"Chaque demande, et où elle en est.",newOrder:"Nouvelle demande",strip:"Demandes encore ouvertes",rxOpen:"Ordonnances encore ouvertes",labOpen:"Laboratoire encore ouvert",imagingOpen:"Imagerie encore ouverte",bloodOpen:"Sang encore ouvert",
  notYet:"Pas encore disponible",showing:"Affichage {a}–{b} sur {n}",
  s05Line:"Ouvrez une prescription pour la voir, avec sa dispensation et ses modifications.",s05List:"Prescriptions",open:"Ouvrir",opened:"Ouverte",all:"Toutes",chipReview:"À réévaluer",chipStop:"Délivrance bloquée",action:"Action"},
} as const;
/** States that end a prescription: the "still open" tile counts every other row of the list. */
const CLOSED_STATES=new Set(["COMPLETED","DISCONTINUED","CANCELLED","REJECTED","ENTERED_IN_ERROR"]);
/** The drawn column icons, by column key. */
const COL_ICON:Record<string,LucideIcon>={patient:User,medication:Pill,status:ListChecks,priority:CircleAlert,prescriber:Stethoscope,changed:FilePen,reassess:RotateCcw,review:ShieldCheck,dispensing:OctagonPause};
const LEAVE={en:"You have unsaved changes. Leave this screen and discard them?",fr:"Des modifications ne sont pas enregistrées. Quitter cet écran et les abandonner ?"} as const;
const wrap={overflowWrap:"anywhere" as const,whiteSpace:"normal" as const};
/** Screen wording that belongs to this file only. */
const W={
 listLoading:{en:"Loading the medication orders…",fr:"Chargement des prescriptions…"},
 listFailed:{en:"The list could not be loaded",fr:"La liste n'a pas pu être chargée"},
 listFailedBody:{en:"This does not mean there is nothing to do. Try again.",fr:"Cela ne signifie pas qu'il n'y a rien à faire. Réessayez."},
 listStale:{en:"The list could not be refreshed and may be out of date.",fr:"La liste n'a pas pu être actualisée et n'est peut-être plus à jour."},
 retry:{en:"Try again",fr:"Réessayer"},
 conflictTitle:{en:"This prescription changed while you were working",fr:"Cette prescription a changé pendant votre travail"},
 reload:{en:"Reload the prescription",fr:"Recharger la prescription"},
 search:{en:"Search by patient or medicine",fr:"Rechercher par patient ou médicament"},
 tabAll:{en:"All orders",fr:"Toutes les prescriptions"},
 emptyList:{en:"No medication order is waiting.",fr:"Aucune prescription en attente."},
 noMatch:{en:"No order matches your search.",fr:"Aucune prescription ne correspond à votre recherche."},
 changePatient:{en:"Change patient",fr:"Changer de patient"},
 summary:{en:"Prescription summary",fr:"Résumé de la prescription"},
 forDuration:{en:"for",fr:"pendant"},
 print:{en:"Print prescription",fr:"Imprimer l'ordonnance"},
 printUnsigned:{en:"This prescription is not signed, so it is not printed. Sign it first.",fr:"Cette ordonnance n'est pas signée : elle n'est pas imprimée. Signez-la d'abord."},
 printUnread:{en:"The prescription could not be read, so it was not printed. Try again.",fr:"L'ordonnance n'a pas pu être lue : elle n'a pas été imprimée. Réessayez."},
 settingsTab:{en:"Medication settings",fr:"Paramètres des médicaments"},
 authorizeTitle:{en:"Authorize this prescription?",fr:"Autoriser cette prescription ?"},
 authorizeFor:{en:"for",fr:"pour"},
 relatedActions:{en:"For this patient",fr:"Pour ce patient"},
 chart:{en:"Open patient chart",fr:"Ouvrir le dossier du patient"},
 prescribe:{en:"Write a prescription",fr:"Rédiger une prescription"},
 writeNote:{en:"Write a note",fr:"Rédiger une note"},
} as const;
const URGENCY=["stat","asap","urgent"];
const urgency=(priority:string)=>{const i=URGENCY.indexOf(priority.toLowerCase());return i<0?URGENCY.length:i;};

/** Optional quantity: all three parts or none. undefined means the fields are inconsistent. */
function quantityBody(value:string,system:string,code:string):Record<string,string>|null|undefined{
 const parts=[value,system,code].map(x=>x.trim());
 if(parts.every(x=>!x))return null;
 if(parts.some(x=>!x))return undefined;
 return {value:parts[0],unitSystem:parts[1],unitCode:parts[2]};
}
/** Closed order body; null when invalid. Mirrors the server contract, which stays authoritative. */
function orderBody(e:Editor):Record<string,unknown>|null{
 if(![e.patient,e.encounter,e.entry].every(x=>uuid.test(x.trim()))||!/^[1-9][0-9]*$/.test(e.entryVersion.trim()))return null;
 if(e.diagnosis.trim()&&!uuid.test(e.diagnosis.trim()))return null;
 if(!e.diagnosis.trim()&&!e.indication.trim())return null;
 if(![e.routeSystem,e.routeCode,e.freqSystem,e.freqCode].every(x=>x.trim()))return null;
 const dose=quantityBody(e.dose,e.unitSystem,e.unitCode),duration=quantityBody(e.duration,e.durationSystem,e.durationUnit),dispense=quantityBody(e.dispense,e.dispenseSystem,e.dispenseUnit),weight=quantityBody(e.weight,e.weightSystem,e.weightUnit);
 if(!dose||duration===undefined||dispense===undefined||weight===undefined)return null;
 return {patientId:e.patient.trim(),encounterId:e.encounter.trim(),formularyEntryId:e.entry.trim(),formularyVersion:Number(e.entryVersion),priority:e.priority,dose,route:{system:e.routeSystem.trim(),code:e.routeCode.trim()},frequency:{system:e.freqSystem.trim(),code:e.freqCode.trim()},asNeeded:e.asNeeded,
  ...(duration?{duration}:{}),...(dispense?{dispenseQuantity:dispense}:{}),...(e.diagnosis.trim()?{indicationDiagnosisId:e.diagnosis.trim()}:{}),...(e.indication.trim()?{indicationText:e.indication.trim()}:{}),...(weight?{weight}:{})};
}
function lineBody(l:Line):Record<string,unknown>|null{
 const ref=l.formularyEntryId.trim(),rep=l.reportedText.trim();
 if(Boolean(ref)===Boolean(rep)||(ref&&(!uuid.test(ref)||!/^[1-9][0-9]*$/.test(l.formularyVersion.trim())))||(l.discrepancy&&!l.discrepancyNote.trim()))return null;
 return {sourceType:l.sourceType,discrepancy:l.discrepancy,disposition:l.disposition,...(ref?{formularyEntryId:ref,formularyVersion:Number(l.formularyVersion)}:{reportedText:rep}),...(l.sourceRef.trim()?{sourceRef:l.sourceRef.trim()}:{}),...(l.doseText.trim()?{doseText:l.doseText.trim()}:{}),...(l.lastDoseAt?{lastDoseAt:new Date(l.lastDoseAt).toISOString()}:{}),...(l.discrepancyNote.trim()?{discrepancyNote:l.discrepancyNote.trim()}:{})};
}
const priorityTone=(priority:string)=>urgency(priority)<=2?"urgent" as const:undefined;
function Field({id,label:text,value,onChange,type,lang,required,numeric,wide,hint,max}:{id:string;label:string;value:string;onChange:(v:string)=>void;type?:string;lang:Lang;required?:boolean;numeric?:boolean;wide?:boolean;hint?:string;max?:number}){
 return <KitField label={text} lang={lang} required={required} wide={wide} hint={hint}><DateInput id={id} maxLength={max} type={type??"text"} inputMode={numeric?"decimal":undefined} value={value} spellCheck={false} autoComplete="off" onChange={e=>onChange(e.target.value)}/></KitField>;
}
function Select({id,label:text,value,options,onChange,show,lang,required}:{id:string;label:string;value:string;options:string[];onChange:(v:string)=>void;show:(v:string)=>string;lang:Lang;required?:boolean}){
 return <KitField label={text} lang={lang} required={required}><select id={id} value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o} value={o}>{show(o)}</option>)}</select></KitField>;
}

type Review={checked:number;notChecked:number;more:boolean;held:{orderId:string;patientId:string;medication:string;reasonCode:string}[]};
type EncounterDiagnosis={diagnosisId:string;codeSystem:string;code:string;display:string;status:string};
export function MedicationWorkbench({screen}:{screen:MedicationScreen}){
 useFacilityProfile();
 const [lang]=useShellLanguage();
 const t=useCallback((k:Key)=>dict[lang][k],[lang]);
 const [busy,setBusy]=useState(false);const [status,setStatus]=useState("");const [error,setError]=useState("");const [refusal,setRefusal]=useState("");
 const [patient,setPatient]=useState("");const [encounter,setEncounter]=useState("");const [order,setOrder]=useState("");
 const [rows,setRows]=useState<Row[]|null>(null);const [detail,setDetail]=useState<Detail|null>(null);const [recons,setRecons]=useState<Recon[]>([]);
 const [lines,setLines]=useState<Line[]>([blankLine()]);const [editor,setEditor]=useState<Editor>(blankEditor);const [created,setCreated]=useState<{orderId:string;version:number}|null>(null);
 const [doseTimes,setDoseTimes]=useState<string[]>([""]);
 const [override,setOverride]=useState("");const [action,setAction]=useState("HOLD");const [reasonCode,setReasonCode]=useState("");const [effectiveAt,setEffectiveAt]=useState("");const [rejectReason,setRejectReason]=useState("");
 // A command id survives a lost response, so a retry replays instead of acting twice (architecture T02).
 /** The prescription the doctor was told will not reach the pharmacy (no quantity to dispense); pressing again saves it all the same. */
 const withoutPharmacy=useRef("");
 const pending=useRef<Record<string,string>>({});
 const router=useRouter();
 const [autoOrder,setAutoOrder]=useState("");
 const [s05Query,setS05Query]=useState(""),[s05Chip,setS05Chip]=useState("all");
 const [query,setQuery]=useState("");const [listTab,setListTab]=useState<"all"|"review"|"stop">("all");
 const [s04Tab,setS04Tab]=useState<"review"|"settings">("review");
 const [pendingAuthorize,setPendingAuthorize]=useState(false);
 const [allergyRead,setAllergyRead]=useState<AllergyChoice>({ready:false});const [allergyTurn,setAllergyTurn]=useState(0);
 /** Why this order goes on although its medicine matches a recorded allergy; kept for that order only. */
 const [again,setAgain]=useState<{row:Row;matches:AllergyMatch[];why:string}|null>(null);   // a reassessment that waits for the reason, because of a matching allergy
 const [newTime,setNewTime]=useState(""),[notGiven,setNotGiven]=useState(""),[gapWhy,setGapWhy]=useState("");   // the new time for a missed first dose
 const [matchWhy,setMatchWhy]=useState<{order:string;text:string}>({order:"",text:""});const [formulation,setFormulation]=useState("");
 const [ixChoice,setIxChoice]=useState<InteractionChoice>({ready:false});const [ixScreen,setIxScreen]=useState<InteractionScreen|null>(null);
 const [dxRetry,setDxRetry]=useState(0);
 // A patient handed over from the screen before is not asked for again; the picker appears only when no patient came with the task.
 // The prescription and reconciliation forms also stay inert until then: words typed into the server's page before React is ready never reach the state,
 // so they would be neither saved nor guarded by the leave question.
 const [seeded,setSeeded]=useState(false);
 const [savedEditor,setSavedEditor]=useState(()=>JSON.stringify(blankEditor()));
 const [encDx,setEncDx]=useState<{encounter:string;state:"idle"|"loading"|"ok"|"unavailable";rows:EncounterDiagnosis[]}>({encounter:"",state:"idle",rows:[]});
 useEffect(()=>{
  // Older links carried ?order=: honour it once, then scrub it from the address bar and history entry. The patient keys are read and scrubbed by takeActivePatient.
  const q=new URLSearchParams(fullAddress().search);
  const rawOrder=q.get("order")?.trim().toLowerCase()??"";
  const m08=takeContext();
  // The shared patient context: a patient handed over from the chart or a list is prescribed for at once, never searched for again.
  const handed=takeActivePatient(m08?.patient?{patient:m08.patient}:null);
  if(q.has("order")){const rest=new URLSearchParams(fullAddress().search);rest.delete("order");history.replaceState(history.state,"",fullAddress().pathname+(rest.size?"?"+rest:""));}
  const initPatient=handed?.patient||undefined;
  const initEncounter=handed?.encounter||undefined;
  const initOrder=m08?.order??(uuid.test(rawOrder)?rawOrder:undefined);
  if(initPatient){
   setPatient(initPatient);
   if(screen==="M08-S02")void loadRecons(initPatient);
  }
  if(initEncounter)setEncounter(initEncounter);
  if(screen==="M08-S03"&&(initPatient||initEncounter)){
   const nextEditor={...blankEditor(),patient:initPatient??"",encounter:initEncounter??""};
   setEditor(nextEditor);
   setSavedEditor(JSON.stringify(nextEditor));
  }
  if(initOrder){setOrder(initOrder);if(screen==="M08-S04"||screen==="M08-S05"||screen==="M08-S06")setAutoOrder(initOrder);}
  setSeeded(true);
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 useEffect(()=>{
  if(screen!=="M08-S03"||!uuid.test(editor.encounter)){setEncDx({encounter:"",state:"idle",rows:[]});return;}
  const encId=editor.encounter.toLowerCase();
  let live=true;
  setEncDx({encounter:encId,state:"loading",rows:[]});
  void fetch("/api/diagnoses/proxy/lineage/"+encId,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}})
   .then(async r=>{
    if(!live)return;
    if(!r.ok){setEncDx({encounter:encId,state:"unavailable",rows:[]});return;}
    const j=await r.json().catch(()=>null) as {diagnoses?:EncounterDiagnosis[]}|null;
    if(!live)return;
    if(Array.isArray(j?.diagnoses))setEncDx({encounter:encId,state:"ok",rows:j.diagnoses.filter(d=>d&&uuid.test(d.diagnosisId)&&d.status==="ACTIVE")});
    else setEncDx({encounter:encId,state:"unavailable",rows:[]});
   })
   .catch(()=>{if(live)setEncDx({encounter:encId,state:"unavailable",rows:[]});});
  return()=>{live=false;};
 },[screen,editor.encounter,dxRetry]);
 // In a bed the first dose waits for a round unless the prescriber says now, so the time is shown on the form.
 const inBed=useInBed(uuid.test(editor.encounter)?editor.encounter.toLowerCase():"",screen==="M08-S03");
 // A conflict (someone changed the order or the patient's safety data meanwhile) is its own banner with "Reload", not a generic refusal.
 const [conflict,setConflict]=useState(false);
 const fail=(code:string)=>{if(isRefusalCode(code)){setRefusal(code);setStatus("");return;}setConflict(["stale_version","stale_revision","conflict","illegal_state"].includes(code));setError(refusalText(lang,code,serverMessage));setStatus("");};
 const send=useCallback(async <T,>(key:string,route:string,body:Record<string,unknown>,refused?:(code:string)=>boolean):Promise<T|null>=>{
  // One command id per intent: the action, its address and the exact body. An edited draft is a new intent; a retry of the
  // same request after a lost or 5xx answer reuses the id; a confirmed or definitely refused answer settles it.
  const intent=key+" "+route+" "+JSON.stringify(body);
  const commandId=pending.current[intent]??(pending.current[intent]=uuidV4());
  const r=await medicationCall<T>("POST",route,{commandId,...body});
  if(r.ok){delete pending.current[intent];return r.data;}
  if(r.status>0&&r.status<500&&r.status!==401)delete pending.current[intent];
  if(!refused?.(r.error))fail(r.error);   // refused: true when the caller answers this refusal itself
  return null;
 },[lang]);
 const run=async(work:()=>Promise<unknown>)=>{setBusy(true);setError("");setConflict(false);setRefusal("");setStatus(t("loading"));try{await work();}finally{setBusy(false);setStatus(s=>s===t("loading")?"":s);}};
 // The list is read when the screen opens and again by itself; a failed refresh keeps the rows on screen and says they may be out of date.
 const readRows=async()=>{const r=await medicationCall<{items:Row[]}>("GET",screen==="M08-S07"?"queue":"worklist");if(r.ok){setRows(r.data.items);setListFail(null);}else{setListFail({status:r.status,code:r.error});if(isRefusalCode(r.error))setRefusal(r.error);}};
 useAutoRefresh(readRows,!busy&&(screen==="M08-S01"||screen==="M08-S07"));
 const [review,setReview]=useState<Review|null>(null);
 const [listFail,setListFail]=useState<{status:number;code:string}|null>(null);const [reconFail,setReconFail]=useState<{status:number;code:string}|null>(null);const [reconRead,setReconRead]=useState(false);
 const name=usePatientNames([editor.patient,detail?.patientId,...(rows??[]).map(r=>r.patientId),...(review?.held??[]).map(h=>h.patientId)]);
 const staff=useStaffNames(),who=(id:string|null|undefined)=>staffName(staff,id,lang);
 const contentReview=()=>run(async()=>{setReview(null);const r=await send<Review>("content-review","contentReview",{});if(r){setReview(r);const q=await medicationCall<{items:Row[]}>("GET","queue");if(q.ok)setRows(q.data.items);}});
 /** Only the answer about the prescription or patient asked for last is shown. */
 const detailAsked=useRef(""),reconAsked=useRef(""),chosen=useRef("");
 useEffect(()=>{chosen.current=order;},[order]);
 /** A prescription on paper is a signed one: a draft, or an order stopped meanwhile, is never handed to the patient. */
 const printSigned=async()=>{
  if(!created)return;
  const r=await medicationCall<unknown>("GET","detail/"+created.orderId);
  if(!r.ok)return setError(W.printUnread[lang]);
  if(signedOrders([r.data]).length===0)return setError(W.printUnsigned[lang]);
  const fr=lang==="fr",line=paperLine(r.data,lang),patientId=(r.data as Detail).patientId;
  printDocument({kind:"document",title:fr?"Ordonnance médicale":"Medical prescription",date:showDate(Date.now(),lang),
   subject:[["Patient",name(patientId)],[fr?"N° de dossier":"Hospital number",recordNumber(patientId)],["Allergies",paperAllergy(allergyWords(allergyStatus,lang),allergyStatus.status!=="none")]],
   sections:[paperMedicines(fr?"Médicaments prescrits":"Prescribed medicines",line?[line]:[],fr,who)],
   signs:[{label:fr?"Signature du médecin praticien":"Attending Physician Signature"}],record:{kind:"PRESCRIPTION",ref:created.orderId}},lang);
 };
 const loadDetail=async(id=order,after=false)=>{
  // After a save (after=true) the order is read again only while it is still the chosen one: another may have been opened meanwhile.
  if(after&&chosen.current!==id)return;
  if(!uuid.test(id.trim()))return fail("not_found");detailAsked.current=id;const r=await medicationCall<Detail>("GET","detail/"+id.trim());if(detailAsked.current!==id)return;if(r.ok)setDetail(r.data);else fail(r.error);};
 const loadRecons=async(id=patient)=>{if(!uuid.test(id.trim()))return setError(t("invalid"));setReconFail(null);reconAsked.current=id;const r=await medicationCall<{items:Recon[]}>("GET","reconciliations/"+id.trim());if(reconAsked.current!==id)return;if(r.ok){setRecons(r.data.items);setReconRead(true);}else{setRecons([]);setReconRead(false);setReconFail({status:r.status,code:r.error});fail(r.error);}};
 useEffect(()=>{if(screen!=="M08-S02"&&screen!=="M08-S03")void readRows();/* eslint-disable-next-line react-hooks/exhaustive-deps */},[screen]);
 useEffect(()=>{if(autoOrder){const id=autoOrder;setAutoOrder("");void run(()=>loadDetail(id));}/* eslint-disable-next-line react-hooks/exhaustive-deps */},[autoOrder]);
 // Unsaved prescription or reconciliation input: the browser asks before refresh/close, and the M08 links ask before leaving.
 const dirty=(screen==="M08-S03"&&JSON.stringify(editor)!==savedEditor)||(screen==="M08-S02"&&JSON.stringify(lines)!==JSON.stringify([blankLine()]));
 useEffect(()=>{
  if(!dirty)return;
  const guard=(e:BeforeUnloadEvent)=>{e.preventDefault();e.returnValue=LEAVE[lang];return LEAVE[lang];};
  window.addEventListener("beforeunload",guard);
  return()=>window.removeEventListener("beforeunload",guard);
 },[dirty,lang]);
 const [pendingLeave,setPendingLeave]=useState<{href:string;ctx:{order?:string;patient?:string}}|null>(null);
 const [pendingTransition,setPendingTransition]=useState<{orderId:string;version:number;action:string;reasonCode:string;effectiveIso:string;medication:string;patientName:string}|null>(null);
 /** In-app navigation to another M08 task, carrying only an opaque id through the hand-off. */
 const go=(href:string,ctx:{order?:string;patient?:string}={})=>(e:MouseEvent)=>{
  if(dirty){e.preventDefault();setPendingLeave({href,ctx});return;}
  handOff(ctx);
 };
 const latest=detail?.assessments[0]??null;
 // Safety information nobody could give. The allergy answer above already covers the allergy status, so it is not asked twice.
 const matchReason=matchWhy.order===detail?.orderId?matchWhy.text:"",matchMissing=detail?.allergyMatchReasonRequired===true&&!matchReasonReady(matchReason);
 const unknown=unknownInputs(latest).filter(id=>!(id==="m07.allergy_status"&&allergyRead.digest));
 const unknownKey=(latest?.assessmentId??"")+"|"+unknown.join("|");const [unknownFor,setUnknownFor]=useState("");
 const unknownTicked=unknown.length>0&&unknownFor===unknownKey;
 const allergyStatus=usePatientAllergyStatus(screen==="M08-S03"?editor.patient:detail?.patientId,lang);
 const set=(k:keyof Editor)=>(v:string)=>setEditor(e=>({...e,[k]:v}));
 const setLine=(i:number,patch:Partial<Line>)=>setLines(ls=>ls.map((l,n)=>n===i?{...l,...patch}:l));
/** Another patient: nothing read or entered for the previous one stays on screen. */
 const choosePatient=(id:string)=>{reconAsked.current=id;setPatient(id);setEncounter("");setRecons([]);setReconRead(false);setReconFail(null);setLines([blankLine()]);if(screen==="M08-S02"&&id)void run(()=>loadRecons(id));};
 const chooseOrder=(id:string)=>{detailAsked.current=id;chosen.current=id;setOrder(id);setDetail(null);setNewTime("");setNotGiven("");setGapWhy("");setError("");setOverride("");setIxScreen(null);setIxChoice({ready:false});if(id)void run(()=>loadDetail(id));};
 const orderLink=(id:string,patient:string)=><Link className="button-open" href={here("M08-S05")} onClick={go(here("M08-S05"),{order:id})} data-m08-order-link="M08-S05" aria-label={t("open")+": "+patient}><ChevronRight className="icon-sm" aria-hidden="true"/>{t("open")}</Link>;
 const clinicalHref=(target:"M05-S01"|"M05-S02",patientId:string,encounterId:string)=>{const qs=new URLSearchParams({patientId,encounterId}).toString();return `${screenPath(target)}?${qs}`;};
 const carryClinical=(patientId:string,encounterId:string,forM08=false)=>{setEncounterContext({patient:patientId,encounter:encounterId});setPatientHandoff(patientId);if(forM08)handOff({patient:patientId});};
 const doseText=(q?:FhirQty)=>q?q.value+" "+q.code:"";

 const orderPatientBanner=detail&&<PatientBanner
  name={name(detail.patientId)}
  demographics={detail.fhir.medicationReference.display+(detail.highAlert?" ("+t("highAlert")+")":"")}
  location={t("status")+": "+label(lang,"st",detail.status)}
  allergy={allergyStatus}
  lang={lang}
 />;
 const orderSummary=detail&&<>{orderPatientBanner}<dl className={styles.grid}>
  <div><dt>{t("patient")}</dt><dd style={wrap}>{name(detail.patientId)}</dd></div>
  <div><dt>{t("medication")}</dt><dd style={wrap}>{detail.fhir.medicationReference.display}</dd></div>
  <div><dt>{t("dose")}</dt><dd style={wrap}>{doseText(detail.fhir.dosageInstruction[0].doseAndRate[0].doseQuantity)}</dd></div>
  <div><dt>{t("routeCode")}</dt><dd style={wrap}>{routeWords(detail.fhir.dosageInstruction[0].route.coding[0].code,lang)}</dd></div>
  <div><dt>{t("freqCode")}</dt><dd style={wrap}>{detail.fhir.dosageInstruction[0].timing.code.coding[0].code}</dd></div>
  <div><dt>{t("asNeeded")}</dt><dd>{detail.fhir.dosageInstruction[0].asNeededBoolean?t("yes"):t("no")}</dd></div>
  <div><dt>{t("dispenseQty")}</dt><dd style={wrap}>{doseText(detail.fhir.dispenseRequest?.quantity)}</dd></div>
  <div><dt>{t("status")}</dt><dd>{label(lang,"st",detail.status)}</dd></div>
  <div><dt>{t("version")}</dt><dd>{detail.version}</dd></div>
  <div><dt>{t("safetyRevision")}</dt><dd>{detail.currentRevision}</dd></div>
  <div><dt>{t("assessedRevision")}</dt><dd>{detail.assessedRevision??"-"}</dd></div>
  <div><dt>{t("review")}</dt><dd>{detail.reviewRequired?t("yes"):t("no")}</dd></div>
  <div><dt>{t("prescriber")}</dt><dd style={wrap}>{who(detail.prescriberId)}</dd></div>
  <div><dt>{t("highAlert")}</dt><dd>{detail.highAlert?t("yes"):t("no")}</dd></div>
  {detail.independentCheck&&<div><dt>{t("checkDone")}</dt><dd style={wrap}>{who(detail.independentCheck)}</dd></div>}
 </dl>{detail.allergiesRead&&<StoredAllergyReading reading={detail.allergiesRead} lang={lang} who={who}/>}</>;
 const fulfilTable=(items:Fulfil[])=><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("ticket")}</th><th>{t("quantity")}</th><th>{t("decision")}</th><th>{t("dispensingStatus")}</th><th>{t("stopReason")}</th></tr></thead><tbody>{items.map((f,i)=><tr key={f.ticketId}><td>{i+1}</td><td>{f.quantity} {f.unitCode}</td><td>{f.decision?label(lang,"dec",f.decision):"-"}{f.denialCode?" ("+stateLabel(f.denialCode,lang)+")":""}</td><td style={wrap}>{f.handedOverAt?<>{t("handedOver")}: <time dateTime={f.handedOverAt}>{showTime(f.handedOverAt)}</time><br/>{f.handedOverQuantity} {f.handedOverUnitCode}</>:t("handoverNotConfirmed")}</td><td>{f.stopReason?stateLabel(f.stopReason,lang):"-"}{f.stopReason&&!f.stopResolution?" - "+t("openStop"):""}</td></tr>)}</tbody></table></div>;
 const orderPicker=<div className={styles.panel}><div className="form-stack">
  <FormSection legend={t("order")}><KitField label={t("order")} lang={lang} required><select id="md-order" value={order} onChange={e=>chooseOrder(e.target.value)}>
    <option value="">{t("selectOne")}</option>{order&&!(rows??[]).some(r=>r.orderId===order)&&<option value={order}>{detail?.orderId===order?detail.fhir.medicationReference.display:t("order")}</option>}
    {(rows??[]).map(r=><option key={r.orderId} value={r.orderId}>{name(r.patientId)+" · "+r.medication+" · "+label(lang,"st",r.status)}</option>)}</select></KitField>
   {!rows?<UnreadList reading={busy} failure={refusal?{code:refusal}:listFail}/>:rows.length===0&&<StateMessage kind="empty" message={t("noOrders")}/>}</FormSection></div></div>;
 const listScreen=screen==="M08-S01"||screen==="M08-S07";
 // M08-S05 (the nurse's "Doctor's orders"), as drawn in FINAL-nurse.html: the orders of the same list read, searchable, with chips; Open
 // chooses the order exactly as the order picker does, and the detail opens under the list.
 const s05Rows=(rows??[]).filter(r=>matches(s05Query,name(r.patientId),r.medication,r.prescriberId?who(r.prescriberId):"",label(lang,"st",r.status)));
 const s05Shown=s05Chip==="review"?s05Rows.filter(r=>r.reviewRequired):s05Chip==="stop"?s05Rows.filter(r=>r.openStop):s05Rows;
 const s05List=<section className={nurseStyles.listCard} aria-labelledby="md-s05-h" data-m08-s05-list="">
  <h2 id="md-s05-h" className="visually-hidden">{DRAWN[lang].s05List}</h2>
  <ListTools lang={lang} query={s05Query} onQuery={setS05Query} shown={s05Shown.length} total={rows?.length??0} chip={s05Chip} onChip={setS05Chip}
   chips={[{id:"all",label:DRAWN[lang].all,count:s05Rows.length},{id:"review",label:DRAWN[lang].chipReview,count:s05Rows.filter(r=>r.reviewRequired).length},{id:"stop",label:DRAWN[lang].chipStop,count:s05Rows.filter(r=>r.openStop).length}]}/>
  {!rows?<UnreadList reading={busy} failure={refusal?{code:refusal}:listFail}/>:rows.length===0?<StateMessage kind="empty" message={t("noOrders")}/>:!s05Shown.length?<StateMessage kind="empty" message={W.noMatch[lang]}/>:
  <div className="list-rows-wrap"><table className={nurseList}><caption className="visually-hidden">{DRAWN[lang].s05List}</caption>
   <thead><tr><th scope="col">{t("patient")}</th><th scope="col">{t("medication")}</th><th scope="col">{t("prescriber")}</th><th scope="col">{t("status")}</th><th scope="col"><MousePointerClick className={drawn.thIcon} aria-hidden="true"/>{DRAWN[lang].action}</th></tr></thead>
   <tbody>{s05Shown.map(r=><tr key={r.orderId} data-tone={priorityTone(r.priority)} data-open={r.orderId===order||undefined}>
    <td data-label={t("patient")} data-primary=""><b>{name(r.patientId)}</b><small>{stateLabel(r.priority,lang)}</small></td>
    <td data-label={t("medication")}>{r.medication}</td>
    <td data-label={t("prescriber")}>{who(r.prescriberId)}</td>
    <td data-label={t("status")}><span className={drawn.pill} data-tone={r.status==="AUTHORIZED"?"good":r.status==="HELD"?"warning":"neutral"}>{label(lang,"st",r.status)}</span>{r.reviewRequired&&<> <span className={drawn.pill} data-tone="warning">{t("review")}</span></>}{r.givenLateAt&&<> <span className={drawn.pill} data-tone="warning">{t("givenLate")} · {showTime(r.givenLateAt)}</span></>}</td>
    <td data-action=""><button type="button" className={"button-open "+drawn.rowAction} aria-pressed={r.orderId===order} onClick={()=>chooseOrder(r.orderId)}><FileText aria-hidden="true"/>{r.orderId===order?DRAWN[lang].opened:DRAWN[lang].open}</button></td>
   </tr>)}</tbody></table></div>}
 </section>;
 const q=query.trim().toLowerCase();
 const sorted=(rows??[]).map((r,i)=>({r,i})).sort((a,b)=>urgency(a.r.priority)-urgency(b.r.priority)||(Date.parse(a.r.updatedAt)||0)-(Date.parse(b.r.updatedAt)||0)||a.i-b.i).map(x=>x.r);
 const matching=sorted.filter(r=>!q||(name(r.patientId)+" "+r.medication).toLowerCase().includes(q));
 const listed=screen==="M08-S07"||listTab==="all"?matching:matching.filter(r=>listTab==="review"?r.reviewRequired:r.openStop);
 // The service compares the medicine with the allergies recorded since the signing. When one matches, the doctor reads which and writes why, as at the signing.
 const reassess=(r:Row,why?:string)=>void run(async()=>{
  const reason=(why??"").trim();let ask=false;
  const z=await send<{outcome:string}>("reassess-"+r.orderId,"reassess/"+r.orderId,reason?{allergyMatchReason:reason}:{},code=>ask=code==="allergy_match_reason_required"&&!reason);
  if(z){setAgain(null);setStatus(t("outcome")+": "+label(lang,"oc",z.outcome));await readRows();return;}
  if(!ask)return;
  const d=await medicationCall<Detail>("GET","detail/"+r.orderId);
  if(d.ok&&d.data.allergyMatches?.length)setAgain({row:r,matches:d.data.allergyMatches,why:""});else fail(d.ok?"allergy_match_reason_required":d.error);});
 const columns:Column<Row>[]=[
  {key:"patient",label:t("patient"),render:r=><strong style={wrap}>{name(r.patientId)}</strong>},
  {key:"medication",label:t(screen==="M08-S07"?"affectedOrder":"medication"),render:r=><><span style={wrap}>{r.medication}</span><span className="actions">{orderLink(r.orderId,name(r.patientId))}<RecordLink href={recordPath("prescription",r.orderId)} label={DETAIL_TEXT[lang].openRecord}/></span></>},
  {key:"status",label:t("status"),render:r=><><Badge tone={r.status==="AUTHORIZED"?"good":r.status==="HELD"?"warning":undefined}>{label(lang,"st",r.status)}</Badge>{r.givenLateAt&&<> <Badge tone="warning">{t("givenLate")} · {showTime(r.givenLateAt)}</Badge></>}</>},
  {key:"priority",label:t("priority"),render:r=><Badge tone={priorityTone(r.priority)}>{stateLabel(r.priority,lang)}</Badge>},
  {key:"prescriber",label:t(screen==="M08-S07"?"responsible":"prescriber"),render:r=><span style={wrap}>{who(r.prescriberId)}</span>},
  ...(screen==="M08-S07"?[
   {key:"changed",label:t("changedInputs"),render:(r:Row)=><span style={wrap}>{[...new Set((r.changedInputs??[]).flatMap(c=>c.inputIds.split(/[\s,]+/).filter(Boolean)))].map(id=>label(lang,"in",id)).join(", ")||"-"}</span>},
   {key:"reassess",label:t("reassess"),render:(r:Row)=><button className={actions.secondary} type="button" disabled={busy} onClick={()=>reassess(r)}><RotateCcw aria-hidden="true"/>{t("reassess")}</button>},
  ]:[
   {key:"review",label:t("review"),render:(r:Row)=>r.reviewRequired?<Badge tone="warning">{t("review")}</Badge>:<>{t("no")}</>},
   {key:"dispensing",label:t("dispensingStatus"),render:(r:Row)=>r.openStop?<Badge tone="warning">{t("openStop")}</Badge>:<>-</>},
  ]),
 ];
 const retryList=<div className={styles.actions}><button className={actions.secondary} type="button" onClick={()=>void readRows()}><RotateCw aria-hidden="true"/>{W.retry[lang]}</button></div>;
 const listFailure=listFail?refusalText(lang,listFail.code,serverMessage):"";

 return <section className={styles.root} lang={lang} data-screen-id={screen}>
  {screen==="M08-S05"?<NurseHead icon={ClipboardList} title={t("s05")} sub={DRAWN[lang].s05Line}/>
  :screen==="M08-S01"?<DrawnHead icon={LayoutDashboard} title={t("s01")} line={DRAWN[lang].line}
   /* The patient this list was opened for (Inpatients, the queue) goes on into the form, which shows who it is; asking again invites a wrong choice. */
   actions={<Link className={"button-primary "+drawn.headAction} href={here("M08-S03")} onClick={e=>{if(uuid.test(patient)&&isEncounterNavigation(e))carryClinical(patient,encounter,true);}}><Plus aria-hidden="true"/>{DRAWN[lang].newOrder}</Link>}/>
  :<div className={styles.head}><div><h1>{t(SCREENS.find(s=>s.id===screen)!.key)}</h1></div></div>}
  {refusal&&<div role="alert"><RefusalState code={refusal}/></div>}
  {refusal==="module_not_authorized"&&<StateMessage kind="unavailable" message={errorText(lang,refusal)}/>}
  <div aria-live="polite" aria-atomic="true">{status&&<p className={styles.notice} role="status">{status}</p>}</div>
  {error&&(conflict&&uuid.test(order)
   ?<div role="alert"><StateMessage kind="error" title={W.conflictTitle[lang]} message={error} action={<button className={actions.secondary} type="button" disabled={busy} onClick={()=>{setConflict(false);void run(()=>loadDetail(order));}}><RotateCw aria-hidden="true"/>{W.reload[lang]}</button>}/></div>
   :<p role="alert" className={styles.warning}>{error}</p>)}

  {listScreen&&<section aria-label={t(screen==="M08-S01"?"s01":"s07")}>
   {screen==="M08-S07"&&<div className={styles.panel}><p className={styles.muted}>{t("contentReviewHint")}</p><div className={styles.actions}><button className="button" type="button" disabled={busy} onClick={()=>void contentReview()}><ClipboardCheck aria-hidden="true"/>{t("contentReview")}</button></div>
    {review&&<div role="status" data-content-review={review.notChecked===0&&!review.more?"complete":"incomplete"}><p>{t("crChecked")}: {review.checked} · {t("crHeld")}: {review.held.length} · {t("crNotChecked")}: {review.notChecked}{review.more?" · "+t("crMore"):""}</p>
     {review.held.length>0&&<ul>{review.held.map(h=><li key={h.orderId}>{name(h.patientId)} · {h.medication} · {t(("cr_"+h.reasonCode) as Key)}</li>)}</ul>}</div>}</div>}
   {!rows?(refusal?null:listFail?<StateMessage kind="error" title={W.listFailed[lang]} message={listFailure+" "+W.listFailedBody[lang]} action={retryList}/>:<StateMessage kind="loading" message={W.listLoading[lang]}/>)
   :<>
    {listFail&&<StateMessage kind="error" message={W.listStale[lang]} action={retryList}/>}
    {again&&<form className={styles.panel} noValidate aria-label={t("reassess")} onSubmit={e=>{e.preventDefault();if(matchReasonReady(again.why))reassess(again.row,again.why);}}>
     <p><strong style={wrap}>{name(again.row.patientId)} · {again.row.medication}</strong></p>
     <AllergyMatchNotice id="md-match-again" matches={again.matches} lang={lang} required reason={again.why} onReason={why=>setAgain(a=>a&&{...a,why})}/>
     <div className={styles.actions}><button className={actions.secondary} type="button" disabled={busy} onClick={()=>setAgain(null)}><X aria-hidden="true"/>{t("reassessCancel")}</button><button className="button" type="submit" disabled={busy||!matchReasonReady(again.why)}><RotateCcw aria-hidden="true"/>{t("reassessAgain")}</button></div></form>}
    {screen==="M08-S01"&&<DrawnStrip label={DRAWN[lang].strip} tiles={[
     {key:"rx",icon:Pill,label:DRAWN[lang].rxOpen,value:rows.filter(r=>!CLOSED_STATES.has(r.status)).length},
     {key:"lab",icon:FlaskConical,label:DRAWN[lang].labOpen,value:<span className={drawn.notYet} data-phase="not-connected">{DRAWN[lang].notYet}</span>},
     {key:"imaging",icon:Radiation,label:DRAWN[lang].imagingOpen,value:<span className={drawn.notYet} data-phase="not-connected">{DRAWN[lang].notYet}</span>},
     {key:"blood",icon:Droplet,label:DRAWN[lang].bloodOpen,value:<span className={drawn.notYet} data-phase="not-connected">{DRAWN[lang].notYet}</span>},
    ]}/>}
    {screen==="M08-S01"&&<DrawnTabs idPrefix="md-list" label={t("s01")} active={listTab} onChange={setListTab} tabs={[
     {key:"all",label:W.tabAll[lang],icon:LayoutDashboard,count:matching.length},
     {key:"review",label:t("review"),icon:ShieldCheck,count:matching.filter(r=>r.reviewRequired).length},
     {key:"stop",label:t("openStop"),icon:OctagonPause,count:matching.filter(r=>r.openStop).length},
    ]}/>}
    <DrawnCard icon={screen==="M08-S01"?LayoutDashboard:RotateCcw} title={t(screen==="M08-S01"?"s01":"s07")} titleId="md-list-h">
     <DrawnTools query={query} onQuery={setQuery} searchLabel={W.search[lang]}
      showing={DRAWN[lang].showing.replace("{a}",listed.length?"1":"0").replace("{b}",String(listed.length)).replace("{n}",String(matching.length))}/>
     {!listed.length?<StateMessage kind="empty" message={q?W.noMatch[lang]:W.emptyList[lang]}/>:
     <div className="list-rows-wrap" id={"md-list-panel-"+listTab} role={screen==="M08-S01"?"tabpanel":undefined} aria-labelledby={screen==="M08-S01"?"md-list-tab-"+listTab:undefined}>
      <table className={"list-rows "+drawn.list}><caption className="visually-hidden">{t(screen==="M08-S01"?"s01":"s07")}</caption>
       <thead><tr>{columns.map(col=><th key={col.key} scope="col"><ThIcon icon={COL_ICON[col.key]??MousePointerClick}/>{col.label}</th>)}</tr></thead>
       <tbody>{listed.map(r=><tr key={r.orderId} data-tone={priorityTone(r.priority)}>{columns.map((col,i)=><td key={col.key} data-label={col.label} data-primary={i===0?"":undefined}>{col.render(r)}</td>)}</tr>)}</tbody>
      </table></div>}
    </DrawnCard>
   </>}</section>}

  {screen==="M08-S02"&&<>
   <section className={styles.panel}><div className="form-stack">
     {seeded&&<PatientContextBar idPrefix="md" lang={lang} patient={patient} encounter={encounter} lockVisit={false} disabled={busy} onChange={next=>{if(next.patient!==patient)choosePatient(next.patient);if(next.encounter)setEncounter(next.encounter);else if(next.patient===patient)setEncounter("");}}/>}</div>
    {patient&&!reconRead&&<UnreadList reading={busy} failure={reconFail}/>}{reconRead&&recons.length===0&&<StateMessage kind="empty" message={t("noRecons")}/>}</section>
   {recons.map(r=><section key={r.reconciliationId} className={styles.panel}><h2>{label(lang,"st",r.status)} - {t("preparedBy")} <span style={wrap}>{who(r.preparedBy)}</span> · {showTime(r.preparedAt)}</h2>
    <div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("source")}</th><th>{t("medication")}</th><th>{t("doseText")}</th><th>{t("lastDose")}</th><th>{t("discrepancy")}</th><th>{t("disposition")}</th></tr></thead><tbody>{r.lines.map(l=><tr key={l.lineNo}><td>{label(lang,"src",l.sourceType)}</td><td style={wrap}>{l.reportedText??t("formularyEntry")}</td><td style={wrap}>{l.doseText??"-"}</td><td>{l.lastDoseAt?showTime(l.lastDoseAt):"-"}</td><td style={wrap}>{l.discrepancy?l.discrepancyNote:t("no")}</td><td>{label(lang,"dis",l.disposition)}</td></tr>)}</tbody></table></div>
    {r.status==="SUBMITTED"&&<div className="form-stack"><FormSection legend={t("decision")}><Field id={"md-rej-"+r.reconciliationId} max={64} label={t("reasonCode")} value={rejectReason} onChange={setRejectReason} lang={lang}/></FormSection><div className={styles.actions}>
     <button className="button" type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("confirm-"+r.reconciliationId,"decide/"+r.reconciliationId,{decision:"CONFIRM"})){setStatus(t("saved"));await loadRecons();}})}><Check aria-hidden="true"/>{t("confirm")}</button>
     <button className={actions.secondary} type="button" disabled={busy||!codeFromWords(rejectReason)} onClick={()=>void run(async()=>{if(await send("reject-"+r.reconciliationId,"decide/"+r.reconciliationId,{decision:"REJECT",reasonCode:codeFromWords(rejectReason)})){setStatus(t("saved"));await loadRecons();}})}><X aria-hidden="true"/>{t("reject")}</button></div></div>}
   </section>)}
   <section className={styles.panel} aria-labelledby="md-lines"><h2 id="md-lines">{t("lines")}</h2>
    <form className="form-stack" noValidate inert={!seeded} onSubmit={e=>{e.preventDefault();void run(async()=>{const body=lines.map(lineBody);if(!uuid.test(patient.trim())||!uuid.test(encounter.trim())||body.some(b=>!b))return setError(t("invalid"));if(await send("prepare","prepare/"+patient.trim(),{encounterId:encounter.trim(),lines:body})){setStatus(t("saved"));setLines([blankLine()]);await loadRecons();}});}}><RequiredNote lang={lang}/>
    {lines.map((l,i)=><FormSection key={i} legend={t("line")+" "+(i+1)} columns={2} note={t("lineHint")}>
     <Select id={"l-s"+i} lang={lang} required label={t("source")} value={l.sourceType} options={["REPORTED","PRESCRIBED","EXTERNAL"]} show={v=>label(lang,"src",v)} onChange={v=>setLine(i,{sourceType:v})}/>
     <Field id={"l-r"+i} lang={lang} label={t("reported")} value={l.reportedText} onChange={v=>setLine(i,{reportedText:v})}/>
     <FormularyPicker id={"l-f"+i} lang={lang} entry={l.formularyEntryId} version={l.formularyVersion} onChange={(entry,version)=>setLine(i,{formularyEntryId:entry,formularyVersion:version})}/>
     <Field id={"l-d"+i} lang={lang} label={t("doseText")} value={l.doseText} onChange={v=>setLine(i,{doseText:v})}/>
     <FacilityDateTimeInput id={"l-t"+i} lang={lang} label={t("lastDose")} value={l.lastDoseAt} onChange={v=>setLine(i,{lastDoseAt:v})}/>
     <Field id={"l-src"+i} lang={lang} label={t("sourceRef")} value={l.sourceRef} onChange={v=>setLine(i,{sourceRef:v})}/>
     <Select id={"l-p"+i} lang={lang} required label={t("disposition")} value={l.disposition} options={["UNRESOLVED","CONTINUE","CHANGE","STOP"]} show={v=>label(lang,"dis",v)} onChange={v=>setLine(i,{disposition:v})}/>
     <CheckField id={"l-x"+i} lang={lang} label={t("discrepancy")} checked={l.discrepancy} onChange={v=>setLine(i,{discrepancy:v})}/>
     <Field id={"l-n"+i} lang={lang} wide required={l.discrepancy} label={t("discrepancyNote")} value={l.discrepancyNote} onChange={v=>setLine(i,{discrepancyNote:v})}/>
     {lines.length>1&&<div className={styles.actions+" field-wide"}><button className={actions.secondary} type="button" onClick={()=>setLines(ls=>ls.filter((_,n)=>n!==i))}><Trash2 aria-hidden="true"/>{t("removeLine")}</button></div>}</FormSection>)}
    <FormActions primary={t("prepare")} icon={<Send aria-hidden="true"/>} busy={busy} secondary={<button className={actions.secondary} type="button" disabled={lines.length>=50} onClick={()=>setLines(ls=>[...ls,blankLine()])}><Plus aria-hidden="true"/>{t("addLine")}</button>}/></form></section></>}

  {screen==="M08-S03"&&<section className={styles.panel} aria-label={t("s03")}>
   {seeded&&<PatientContextBar idPrefix="e" lang={lang} patient={editor.patient} encounter={editor.encounter} lockVisit={false} disabled={busy}
    details={[editor.weight?t("weight")+": "+editor.weight+" "+editor.weightUnit:"",stateLabel(editor.priority,lang)].filter(Boolean).join(" · ")}
    onChange={next=>{if(next.patient!==editor.patient){setCreated(null);setEditor({...blankEditor(),patient:next.patient,encounter:next.encounter});}else setEditor(x=>({...x,encounter:next.encounter}));}}/>}
   {(editor.dose||editor.routeCode||editor.freqCode||editor.duration)&&<div className={styles.notice} role="status" aria-live="polite"><strong>{W.summary[lang]}</strong>
    <p style={wrap}>{[editor.dose&&(editor.dose+" "+editor.unitCode).trim(),editor.routeCode&&t("routeCode")+": "+routeWords(editor.routeCode,lang),editor.freqCode&&t("freqCode")+": "+editor.freqCode,editor.asNeeded?t("asNeeded"):null,editor.duration&&(W.forDuration[lang]+" "+editor.duration+" "+editor.durationUnit).trim(),editor.indication].filter(Boolean).join(" · ")}</p></div>}
   <form className="form-stack" noValidate inert={!seeded} onSubmit={e=>{e.preventDefault();void run(async()=>{const unclear=askClearNumber(editor.dose,lang==="fr")??askClearNumber(editor.dispense,lang==="fr");if(unclear)return setError(unclear);const b=orderBody(editor);if(!b)return setError(t("invalid"));if(!editor.dispense.trim()&&withoutPharmacy.current!==JSON.stringify(editor)){withoutPharmacy.current=JSON.stringify(editor);return setError(lang==="fr"?"Il n’y a pas de quantité à délivrer : la pharmacie ne recevra pas cette ordonnance. Ajoutez la quantité, ou appuyez de nouveau sur Enregistrer pour la garder sans la pharmacie.":"There is no quantity to dispense: the pharmacy will not receive this prescription. Add the quantity, or press Save again to keep it without the pharmacy.");}const z=created?await send<{orderId:string;version:number}>("revise","revise/"+created.orderId,{...b,ifVersion:created.version}):await send<{orderId:string;version:number}>("draft","draft",b);if(z){setCreated({orderId:z.orderId,version:z.version});setSavedEditor(JSON.stringify(editor));setStatus(t("saved"));
    // The same press asks for the safety check and opens the signing page with this order. A check that could not run leaves the draft here with its reason.
    const checked=await send<{outcome:string}>("assess","assess/"+z.orderId,{ifVersion:z.version});if(checked){handOff({order:z.orderId});router.push(here("M08-S04"));}}});}}><RequiredNote lang={lang}/>
    <FormSection legend={t("drug")} columns={2}><FormularyPicker id="e-f" lang={lang} required entry={editor.entry} version={editor.entryVersion} onChange={(entry,version,pack="")=>{setFormulation(pack);setEditor(x=>({...x,entry,entryVersion:version,routeSystem:"",routeCode:""}));}}/>
     <Select id="e-pr" lang={lang} required label={t("priority")} value={editor.priority} options={["routine","urgent","asap","stat"]} show={v=>stateLabel(v,lang)} onChange={set("priority")}/></FormSection>
    <FormSection legend={t("doseLegend")} columns={2} note={t("codedHint")}>
     <Field id="e-d" lang={lang} required numeric wide label={t("dose")} value={editor.dose} onChange={set("dose")}/>
     <TerminologyPicker kind="unit" id="e-u" lang={lang} required systemLabel={t("unitSystem")} codeLabel={t("unitCode")} system={editor.unitSystem} code={editor.unitCode} onChange={(sys,c)=>setEditor(x=>({...x,unitSystem:sys,unitCode:c}))}/>
     <RoutePicker id="e-r" lang={lang} entry={editor.entry} version={editor.entryVersion} system={editor.routeSystem} code={editor.routeCode} onChange={(sys,c)=>setEditor(x=>({...x,routeSystem:sys,routeCode:c}))}/>
     <TerminologyPicker kind="frequency" id="e-f2" lang={lang} required systemLabel={t("freqSystem")} codeLabel={t("freqCode")} system={editor.freqSystem} code={editor.freqCode} onChange={(sys,c)=>setEditor(x=>({...x,freqSystem:sys,freqCode:c}))}/>
     <CheckField id="e-an" lang={lang} label={t("asNeeded")} checked={editor.asNeeded} onChange={v=>setEditor(x=>({...x,asNeeded:v}))}/></FormSection>
    {inBed!==false&&!editor.asNeeded&&<FirstDoseChoice id="e-first" lang={lang} frequency={editor.freqCode} priority={editor.priority} onPriority={set("priority")}/>}
    <FormSection legend={t("supplyLegend")} columns={2} note={t("tripleHint")}>
     <Field id="e-du" lang={lang} numeric wide label={t("duration")} value={editor.duration} onChange={set("duration")}/><TerminologyPicker kind="duration" id="e-du2" lang={lang} systemLabel={t("durationSystem")} codeLabel={t("durationUnit")} system={editor.durationSystem} code={editor.durationUnit} onChange={(sys,c)=>setEditor(x=>({...x,durationSystem:sys,durationUnit:c}))}/>
     <Field id="e-q" lang={lang} numeric wide label={(editor.dispenseUnit===""||editor.dispenseUnit===PACK_UNIT)&&packFieldLabel(formulation,lang)||t("dispenseQty")} value={editor.dispense} onChange={set("dispense")}/><TerminologyPicker kind="unit" id="e-q2" lang={lang} preset={editor.dispense.trim()?PACK_UNIT:undefined} systemLabel={t("dispenseSystem")} codeLabel={t("dispenseUnit")} system={editor.dispenseSystem} code={editor.dispenseUnit} onChange={(sys,c)=>setEditor(x=>({...x,dispenseSystem:sys,dispenseUnit:c}))}/>
     <PackQuantity id="e-q-packs" quantity={editor.dispense} unit={editor.dispenseUnit} formulation={formulation} lang={lang} onChange={set("dispense")}/></FormSection>
    <FormSection legend={t("indicationLegend")} columns={2} note={t("indicationHint")}>
     <Field id="e-i" lang={lang} wide label={t("indication")} value={editor.indication} onChange={set("indication")}/>
     {encDx.state==="ok"&&encDx.rows.length>0
      ?<KitField label={t("diagnosis")} lang={lang} wide>
        <select id="e-dx" value={editor.diagnosis} onChange={e=>set("diagnosis")(e.target.value)}>
         <option value="">{t("selectOne")}</option>
         {editor.diagnosis&&!encDx.rows.some(d=>d.diagnosisId===editor.diagnosis)&&<option value={editor.diagnosis}>{t("diagnosis")}</option>}
         {encDx.rows.map(d=><option key={d.diagnosisId} value={d.diagnosisId}>{d.code} · {d.display}</option>)}
        </select>
       </KitField>
      :<div className="field field-wide"><p>{t("diagnosis")}</p>{encDx.state==="loading"?<StateMessage kind="loading" message={t("loading")}/>
        :encDx.state==="unavailable"?<StateMessage kind="error" message={t("dxLoadFailed")} action={<button className={actions.secondary} type="button" onClick={()=>setDxRetry(n=>n+1)}><RotateCw aria-hidden="true"/>{W.retry[lang]}</button>}/>
        :encDx.state==="ok"?<StateMessage kind="empty" message={t("dxNone")}/>
        :<StateMessage kind="empty" message={t("dxPickEncounter")}/>}</div>}</FormSection>
    <FormSection legend={t("weight")} columns={2} note={t("tripleHint")}>
     <Field id="e-w" lang={lang} numeric wide label={t("weight")} value={editor.weight} onChange={set("weight")}/><TerminologyPicker kind="unit" id="e-w2" lang={lang} systemLabel={t("weightSystem")} codeLabel={t("weightUnit")} system={editor.weightSystem} code={editor.weightUnit} onChange={(sys,c)=>setEditor(x=>({...x,weightSystem:sys,weightUnit:c}))}/></FormSection>
    <FormActions primary={lang==="fr"?"Enregistrer et vérifier":"Save and check"} primaryClassName={created?actions.secondary:"button"} icon={<Save aria-hidden="true"/>} busy={busy} secondary={
     <><button className={created?"button":actions.secondary} type="button" disabled={busy||!created||dirty} onClick={()=>void run(async()=>{const z=await send<{outcome:string}>("assess","assess/"+created!.orderId,{ifVersion:created!.version});if(z){setStatus(t("outcome")+": "+label(lang,"oc",z.outcome));handOff({order:created!.orderId});router.push(here("M08-S04"));}})}><ShieldCheck aria-hidden="true"/>{t("requestAssessment")}</button>
     {created&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>void run(printSigned)}><Printer aria-hidden="true"/>{W.print[lang]}</button>}</>}/>
   </form></section>}

  {screen==="M08-S04"&&<TabList idPrefix="md-s04" label={t("s04")} active={s04Tab} onChange={setS04Tab} tabs={[{key:"review",label:t("s04")},{key:"settings",label:W.settingsTab[lang]}]}/>}
  {screen==="M08-S04"&&<TabPanel idPrefix="md-s04" tabKey="settings" active={s04Tab==="settings"}><MedicationSettings lang={lang}/></TabPanel>}
  {screen==="M08-S04"&&<TabPanel idPrefix="md-s04" tabKey="review" active={s04Tab==="review"}>{orderPicker}{detail&&<section className={styles.panel} aria-labelledby="md-rv"><h2 id="md-rv" style={wrap}>{detail.fhir.medicationReference.display}</h2>{orderSummary}
   {!latest?<p role="status">{t("noAssessment")}</p>:<>
    <h3>{t("freshness")}</h3><p>{t("outcome")}: {label(lang,"oc",latest.outcome)} ({t("safetyRevision")} {latest.safetyRevision})</p>
    {latest.inputVersions.every(i=>!i.missing&&!i.stale)?<p>{t("inputComplete")}</p>:<ul>{latest.inputVersions.filter(i=>i.missing||i.stale).map(i=><li key={i.inputId} style={wrap}>{label(lang,"in",i.inputId)}: {i.missing?t("missing"):t("stale")}</li>)}</ul>}
    <h3>{t("findings")}</h3>{latest.findings.length===0?<p>{t("none")}</p>:<ul className={styles.warning}>{latest.findings.map((f,i)=><li key={i} style={wrap}><Badge tone="warning">{stateLabel(f.severity,lang)}</Badge> {stateLabel(f.code,lang)}{f.detailRef&&!uuid.test(f.detailRef)?" · "+f.detailRef:""}</li>)}</ul>}
    <p className={styles.muted}>{t("ruleVersion")}: {latest.rulePackageVersion}</p></>}
   <p>{t("reviewedRevision")}: {detail.currentRevision}</p>
   <InteractionPanel orderId={detail.orderId} orderVersion={detail.version} lang={lang} mode="prescribe" onChoice={setIxChoice} onScreen={setIxScreen}/>
   {detail.status!=="AUTHORIZED"&&<AllergyReading id="md-al" patientId={detail.patientId} lang={lang} matches={detail.allergyMatches} reloadKey={allergyTurn} onChoice={setAllergyRead} onRecorded={()=>void loadDetail(detail.orderId,true)}/>}
   {detail.status!=="AUTHORIZED"&&<AllergyMatchNotice id="md-match" matches={detail.allergyMatches??[]} lang={lang} required={detail.allergyMatchReasonRequired===true} reason={matchReason} onReason={text=>setMatchWhy({order:detail.orderId,text})}/>}
   {unknown.length>0&&detail.status!=="AUTHORIZED"&&(detail.unknownInputsAllowed
    ?<CheckField id="md-unknown" lang={lang} label={unknownTick(unknown,lang==="fr")} checked={unknownTicked} onChange={v=>setUnknownFor(v?unknownKey:"")}/>
    :<StateMessage kind="unavailable" message={t("e_safety_inputs_incomplete")}/>)}
   {reasonNeeded(latest)&&<div className="form-stack"><FormSection legend={t("overrideReason")}>{!ixScreen
     ?<StateMessage kind="loading" message={t("loading")}/>
     :(ixScreen.ruleOverrideReasonCodes??[]).length===0?<StateMessage kind="unavailable" message={t("overrideNone")}/>
     :<Select id="md-ov" lang={lang} label={t("overrideReason")} value={override} options={["",...(ixScreen.ruleOverrideReasonCodes??[])]} show={v=>v?stateLabel(v,lang):t("selectOne")} onChange={setOverride}/>}</FormSection></div>}
   <div className={styles.actions}>
    <button className={detail.status==="AUTHORIZED"?actions.secondary:"button"} type="button" disabled={busy||!latest||(detail.status!=="AUTHORIZED"&&(!ixChoice.ready||!allergyRead.ready||matchMissing||(unknown.length>0&&!unknownTicked)))} onClick={()=>setPendingAuthorize(true)}><Check aria-hidden="true"/>{t("authorize")}</button>
    {detail.highAlert&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("check-"+detail.orderId+detail.version,"check/"+detail.orderId,{ifVersion:detail.version})){setStatus(t("saved"));await loadDetail(detail.orderId,true);}})}><UserCheck aria-hidden="true"/>{t("independentCheck")}</button>}
   </div></section>}
   {detail&&<section className={styles.panel} aria-labelledby="md-iss"><h2 id="md-iss">{t("issueDoses")}</h2>
   {/* Recorded by the nurse as given after the time limit. The gap to the next dose is counted from the real time. */}
   {!!detail.givenLate?.length&&<ul data-given-late="">{detail.givenLate.map((late,i)=>{const gap=i===0?gapMinutes(late.givenAt,late.nextDoseAt):null;
     return <li key={late.doseId}><Badge tone="warning">{t("givenLate")}</Badge> {t("givenLateLine").replace("{due}",showTime(late.scheduledAt)).replace("{at}",showTime(late.givenAt)).replace("{why}",late.reasonCode?stateLabel(late.reasonCode,lang):"-")} {who(late.recordedBy)}
      {i===0&&late.nextDoseAt&&<p role="status"><CircleAlert aria-hidden="true"/> <strong>{gap===null?t("givenLatePast").replace("{next}",showTime(late.nextDoseAt))
       :t("givenLateGap").replace("{gap}",gapWords(gap,lang==="fr")).replace("{next}",showTime(late.nextDoseAt)).replace("{plan}",gapWords(gapMinutes(late.scheduledAt,late.nextDoseAt)??0,lang==="fr"))}</strong></p>}</li>;})}</ul>}
   {/* As needed, given out again before the prescribed interval ended: the nurse was warned and wrote why. */}
   {!!detail.repeatedEarly?.length&&<ul data-repeated-early="">{detail.repeatedEarly.map(x=><li key={x.doseId}><Badge tone="warning">{t("repeatedEarly")}</Badge> {t("repeatedEarlyLine").replace("{at}",showTime(x.askedAt)).replace("{why}",x.reason)} {who(x.askedBy)}</li>)}</ul>}
   {detail.status==="AUTHORIZED"&&detail.missedDose&&<form className="form-stack" noValidate aria-labelledby="md-missed-h" onSubmit={e=>{e.preventDefault();
     const missed=detail.missedDose,iso=newTime?facilityInputToIso(newTime):null;
     if(!missed||!iso){setError(t("needTimes"));return;}
     if(notGiven!==missed.doseId){setError(t("e_not_given_unconfirmed"));return;}
     if(missed.nextDoseAt&&!gapReasonReady(gapWhy)){setError(t("e_gap_reason_required"));return;}
     void run(async()=>{if(await send("newtime-"+missed.doseId+iso,"doses/"+detail.orderId,{ifVersion:detail.version,scheduledTimes:[iso],replacesDoseId:missed.doseId,notGivenConfirmed:true,...(missed.nextDoseAt?{gapReason:gapWhy.trim()}:{})})){setNewTime("");setNotGiven("");setGapWhy("");setStatus(t("newTimeSaved"));await loadDetail(detail.orderId,true);}});}}>
    <h3 id="md-missed-h">{t("missedDose")}</h3>
    <p>{t("missedDoseHint")}</p>
    <p className={styles.muted}>{t("missedDue")}: <time dateTime={detail.missedDose.scheduledAt}>{showTime(detail.missedDose.scheduledAt)}</time>{detail.missedDose.nextDoseAt&&<> · {t("missedNext")}: <time dateTime={detail.missedDose.nextDoseAt}>{showTime(detail.missedDose.nextDoseAt)}</time></>} · {getFacilityZoneLabel(lang)}</p>
    <FacilityDateTimeInput id="md-newtime" label={t("newTime")} lang={lang} required value={newTime} onChange={setNewTime}/>
    {(()=>{const missed=detail.missedDose!,gap=gapMinutes(newTime?facilityInputToIso(newTime):null,missed.nextDoseAt);if(gap===null||!missed.nextDoseAt)return null;
     return <p role="status"><CircleAlert aria-hidden="true"/> <strong>{t("gapWarn").replace("{gap}",gapWords(gap,lang==="fr")).replace("{next}",showTime(missed.nextDoseAt)).replace("{plan}",gapWords(gapMinutes(missed.scheduledAt,missed.nextDoseAt)??0,lang==="fr"))}</strong></p>;})()}
    {detail.missedDose.nextDoseAt&&<KitField label={t("gapReason")} lang={lang} required><input id="md-gap-why" type="text" autoComplete="off" required maxLength={GAP_REASON_MAX} value={gapWhy} onChange={e=>setGapWhy(e.target.value)}/></KitField>}
    {/* The tick belongs to this dose: another order starts without it. */}
    <CheckField id="md-not-given" lang={lang} required label={t("notGivenTick")} checked={notGiven===detail.missedDose.doseId} onChange={v=>setNotGiven(v?detail.missedDose!.doseId:"")}/>
    <div className={styles.actions}><button className="button" type="submit" disabled={busy||!newTime||notGiven!==detail.missedDose.doseId||(detail.missedDose.nextDoseAt!==null&&!gapReasonReady(gapWhy))}><Clock aria-hidden="true"/>{t("newTimeSubmit")}</button></div></form>}
   {detail.status!=="AUTHORIZED"?<StateMessage kind="unavailable" message={t("issueOnlyAuthorized")}/>:<form className="form-stack" noValidate onSubmit={e=>{e.preventDefault();
     const times=doseTimes.map(x=>x?facilityInputToIso(x):null);
     if(times.some(x=>!x)||new Set(times).size!==times.length){setError(t("needTimes"));return;}
     void run(async()=>{if(await send("doses-"+detail.orderId+detail.version+doseTimes.join(","),"doses/"+detail.orderId,{ifVersion:detail.version,scheduledTimes:times})){setDoseTimes([""]);setStatus(t("dosesIssued"));await loadDetail(detail.orderId,true);}});}}>
    <p className={styles.muted}>{t("issueHint")} · {getFacilityZoneLabel(lang)}</p>
    <FormSection legend={t("issueDoses")} columns={2}>{doseTimes.map((v,i)=><div key={i} style={{display:"flex",gap:"0.5rem",alignItems:"end"}}><FacilityDateTimeInput id={"md-dose-"+i} label={t("doseTime")+" "+(i+1)} lang={lang} required value={v} onChange={val=>setDoseTimes(ts=>ts.map((x,n)=>n===i?val:x))}/>
      {doseTimes.length>1&&<button className={actions.secondary} type="button" aria-label={t("removeTime")} title={t("removeTime")} onClick={()=>setDoseTimes(ts=>ts.filter((_,n)=>n!==i))}><X aria-hidden="true"/></button>}</div>)}</FormSection>
    <div className={styles.actions}>
     {doseTimes.length<100&&<button className={actions.secondary} type="button" disabled={busy} onClick={()=>setDoseTimes(ts=>[...ts,""])}><Plus aria-hidden="true"/>{t("addTime")}</button>}
     <button className={actions.secondary} type="button" disabled={busy} onClick={()=>void run(async()=>{if(await send("round-"+detail.orderId+detail.version,"doses/"+detail.orderId,{ifVersion:detail.version})){setStatus(t("dosesIssued"));await loadDetail(detail.orderId,true);}})}><Clock aria-hidden="true"/>{t("roundTimes")}</button>
     <button className={detail.status==="AUTHORIZED"?"button":actions.secondary} type="submit" disabled={busy}><Send aria-hidden="true"/>{t("issueSubmit")}</button></div></form>}</section>}</TabPanel>}
  {screen==="M08-S05"&&<>{s05List}{detail&&<><section className={styles.panel} aria-labelledby="md-det"><h2 id="md-det">{t("signed")}</h2>{orderSummary}<div className={styles.actions}><Link href={here("M08-S06")} onClick={go(here("M08-S06"),{order:detail.orderId})} data-m08-target="M08-S06" className="button"><FilePen className="icon-md" aria-hidden="true"/>{t("requestChange")}</Link></div>
   <h3>{W.relatedActions[lang]}</h3>
   <div className={styles.actions}>
    <Link href={clinicalHref("M05-S01",detail.patientId,detail.encounterId)} onClick={()=>carryClinical(detail.patientId,detail.encounterId)} className={actions.secondary}><FileText className="icon-md" aria-hidden="true"/>{W.chart[lang]}</Link>
    <Link href={here("M08-S03")} onClick={e=>{if(!e.defaultPrevented)carryClinical(detail.patientId,detail.encounterId,true);}} className={actions.secondary}><FilePen className="icon-md" aria-hidden="true"/>{W.prescribe[lang]}</Link>
    <Link href={clinicalHref("M05-S02",detail.patientId,detail.encounterId)} onClick={()=>carryClinical(detail.patientId,detail.encounterId)} className={actions.secondary}><ClipboardList className="icon-md" aria-hidden="true"/>{W.writeNote[lang]}</Link>
   </div></section>
   <section className={styles.panel}><h2>{t("fulfilment")}</h2>{detail.fulfilment.length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment)}</section>
   <section className={styles.panel}><h2>{t("administrations")}</h2><p role="status">{t("administrationsNA")}</p></section>
   <section className={styles.panel}><h2>{t("changes")}</h2><div className={styles.tableWrap}><table className={styles.table}><thead><tr><th>{t("version")}</th><th>{t("status")}</th><th>{t("reasonCol")}</th><th>{t("effective")}</th><th>{t("recordedAt")}</th></tr></thead><tbody>{detail.versions.map(v=><tr key={v.version}><td>{v.version}</td><td>{label(lang,"st",v.status)}</td><td>{v.reasonCode?stateLabel(v.reasonCode,lang):"-"}</td><td>{v.effectiveAt?showTime(v.effectiveAt):"-"}</td><td>{showTime(v.recordedAt)}</td></tr>)}</tbody></table></div></section></>}</>}

  {screen==="M08-S06"&&<>{orderPicker}{detail&&<section className={styles.panel} aria-labelledby="md-hold"><h2 id="md-hold" style={wrap}>{detail.fhir.medicationReference.display}</h2>{orderSummary}
   <h3>{t("pendingDispensing")}</h3>{detail.fulfilment.filter(f=>!f.decision).length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment.filter(f=>!f.decision))}
   <h3>{t("releasedDoses")}</h3>{detail.fulfilment.filter(f=>f.decision==="AUTHORIZED_FOR_HANDOVER").length===0?<p>{t("none")}</p>:fulfilTable(detail.fulfilment.filter(f=>f.decision==="AUTHORIZED_FOR_HANDOVER"))}
   <div className="form-stack"><RequiredNote lang={lang}/><FormSection legend={t("action")} columns={2}><Select id="md-act" lang={lang} required label={t("action")} value={action} options={["HOLD","CANCEL","DISCONTINUE","COMPLETE"]} show={v=>label(lang,"act",v)} onChange={setAction}/><Field id="md-rc" max={64} lang={lang} required label={t("reasonCode")} value={reasonCode} onChange={setReasonCode}/><FacilityDateTimeInput id="md-eff" lang={lang} required label={t("effectiveAt")} value={effectiveAt} onChange={setEffectiveAt}/></FormSection></div>
   <div className={styles.actions}><button className="button" type="button" disabled={busy||!codeFromWords(reasonCode)||!effectiveAt} onClick={()=>{const iso=facilityInputToIso(effectiveAt);if(!iso){setError(t("invalid"));return;}setPendingTransition({orderId:detail.orderId,version:detail.version,action,reasonCode:codeFromWords(reasonCode),effectiveIso:iso,medication:detail.fhir.medicationReference.display,patientName:name(detail.patientId)});}}><Send aria-hidden="true"/>{t("submitChange")}</button></div></section>}</>}
  <ConfirmDialog
   open={Boolean(pendingTransition)}
   lang={lang}
   tone="danger"
   busy={busy}
   title={pendingTransition?(lang==="fr"?`Confirmer : ${label(lang,"act",pendingTransition.action)}`:`Confirm: ${label(lang,"act",pendingTransition.action)}`):""}
   message={pendingTransition?(lang==="fr"
    ?`Appliquer « ${label(lang,"act",pendingTransition.action)} » à la prescription ${pendingTransition.medication} pour ${pendingTransition.patientName} (motif : ${pendingTransition.reasonCode}) ?`
    :`Apply "${label(lang,"act",pendingTransition.action)}" to ${pendingTransition.medication} for ${pendingTransition.patientName} (reason: ${pendingTransition.reasonCode})?`):""}
   confirmLabel={t("submitChange")}
   onCancel={()=>setPendingTransition(null)}
   onConfirm={()=>{
    const tx=pendingTransition;
    setPendingTransition(null);
    if(!tx)return;
    void run(async()=>{if(await send("tr-"+tx.orderId+tx.version+tx.action,"transition/"+tx.orderId,{ifVersion:tx.version,action:tx.action,reasonCode:tx.reasonCode,effectiveAt:tx.effectiveIso})){setStatus(t("saved"));await loadDetail(tx.orderId,true);}});
   }}
  />
  <ConfirmDialog open={pendingAuthorize&&Boolean(detail)} lang={lang} tone="primary" busy={busy} title={W.authorizeTitle[lang]} confirmLabel={t("authorize")}
   message={detail?detail.fhir.medicationReference.display+" "+W.authorizeFor[lang]+" "+name(detail.patientId)+". "+t("findings")+": "+(latest?.findings.length?latest.findings.map(f=>stateLabel(f.code,lang)).join(", "):t("none")):""}
   onCancel={()=>setPendingAuthorize(false)}
   onConfirm={()=>{
    setPendingAuthorize(false);
    const d=detail;if(!d)return;
    void run(async()=>{if(await send("auth-"+d.orderId+d.version+"-"+override+"-"+(ixChoice.acknowledgement??"")+"-"+(ixChoice.overrideReasonCode??"")+"-"+(allergyRead.digest??"")+"-"+(unknownTicked?unknownKey:"")+"-"+matchReason,"authorize/"+d.orderId,{ifVersion:d.version,basisRevision:d.currentRevision,...(override.trim()&&reasonNeeded(latest)?{overrideReasonCode:override.trim()}:{}),...(ixChoice.acknowledgement?{interactionAcknowledgement:ixChoice.acknowledgement}:{}),...(ixChoice.overrideReasonCode?{interactionOverrideReasonCode:ixChoice.overrideReasonCode}:{}),...(allergyRead.digest?{allergiesReadDigest:allergyRead.digest}:{}),...(unknownTicked?{acceptedUnknownInputs:unknown}:{}),...(d.allergyMatches?.length&&matchReasonReady(matchReason)?{allergyMatchReason:matchReason.trim()}:{})})){setStatus(t("saved"));await loadDetail(d.orderId,true);}setAllergyTurn(n=>n+1);});
   }}
  />
  <ConfirmDialog open={Boolean(pendingLeave)} lang={lang} tone="danger" title={lang==="fr"?"Modifications non enregistrées":"Unsaved changes"} message={LEAVE[lang]} confirmLabel={lang==="fr"?"Quitter sans enregistrer":"Leave without saving"} cancelLabel={lang==="fr"?"Rester sur cet écran":"Stay on this screen"} onCancel={()=>setPendingLeave(null)} onConfirm={()=>{const next=pendingLeave;setPendingLeave(null);if(next){handOff(next.ctx);router.push(next.href);}}}/>
 </section>;
}
