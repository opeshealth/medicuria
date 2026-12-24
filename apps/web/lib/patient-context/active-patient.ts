/**
 * The one shared patient context of the clinical screens (owner request 2026-12-09: "when I click on a patient I should not be asked to search again").
 * A clinician who opens a patient from a list hands the patient (and the visit) to the next screen in memory only: never in the address,
 * never in browser storage, read once, valid for a short time. The next screen still re-reads and re-authorises through its own BFF;
 * a stale or foreign identifier only produces that screen's own refusal. A reload or new tab asks for the patient again.
 *
 * Built on the existing hand-overs (components/encounters/encounter-context and patient-handoff, lib/clinical-notes-and-diagnoses/observation-handoff),
 * which stay valid for older callers. New code uses only handOffActivePatient / takeActivePatient / useActivePatient / PatientTaskLink.
 */
import {setEncounterContext,takeEncounterContext} from "../../components/encounters/encounter-context.ts";
import {setPatientHandoff,takePatientHandoff} from "../../components/encounters/patient-handoff.ts";
import {fullAddress} from "./plain-address.ts";
import {handoffToObservationCapture} from "../clinical-notes-and-diagnoses/observation-handoff.ts";

const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const isRecordId=(value:unknown):value is string=>typeof value==="string"&&UUID.test(value);
const id=(value:unknown):string=>isRecordId(value)?value.toLowerCase():"";

/** What a screen receives. `handed` is true when the patient came with the user from the screen before. */
export type ActivePatient={patient:string;encounter:string;note?:string;triageEntryId?:string;triageCase?:string;handed:boolean};
/** What a screen hands over. `target` is the canonical screen ID of the destination, when known. */
export type ActivePatientHandoff={patient:string;encounter?:string|null;triageCase?:string|null;target?:string};
/** Module hand-overs a screen already took itself (M08 order patient, clinical-workspace entry, M05 task); they win over the generic one. */
export type ActivePatientSeed={patient?:string|null;encounter?:string|null;note?:string|null;triageEntryId?:string|null;triageCase?:string|null}|null|undefined;

export const ACTIVE_PATIENT_TTL_MS=120000;
/** The triage case travels beside the patient; it has no other carrier. */
let pendingCase:{patient:string;triageCase:string;expires:number}|null=null;

/** Hands the patient (and visit) to the next screen. Returns false, and hands nothing, for malformed identifiers. */
export function handOffActivePatient(context:ActivePatientHandoff,now=Date.now()):boolean{
 const patient=id(context?.patient),encounter=id(context?.encounter),triageCase=id(context?.triageCase);
 pendingCase=null;
 if(!patient||!Number.isFinite(now)){setPatientHandoff("",now);setEncounterContext({patient:"",encounter:""},now);return false;}
 setPatientHandoff(patient,now);
 if(encounter){
  setEncounterContext({patient,encounter},now);
  if(context.target==="M06-S01")handoffToObservationCapture({patient,encounter},now);
 }else setEncounterContext({patient:"",encounter:""},now);
 if(triageCase)pendingCase={patient,triageCase,expires:now+ACTIVE_PATIENT_TTL_MS};
 return true;
}

/** Address keys older links used for the patient; honoured once, then removed from the address bar and the history entry. */
const LEGACY_KEYS=["patientId","patient","encounterId","encounter","noteId","case"] as const;
function takeLegacyAddress():{patient:string;encounter:string;note:string;triageCase:string}{
 const none={patient:"",encounter:"",note:"",triageCase:""};
 if(typeof window==="undefined"||!window.location?.search)return none;
 const query=new URLSearchParams(fullAddress().search);
 const read=(key:string)=>id(query.get(key)?.trim()??"");
 const found={patient:read("patientId")||read("patient"),encounter:read("encounterId")||read("encounter"),note:read("noteId"),triageCase:read("case")};
 if(LEGACY_KEYS.some(k=>query.has(k))){
  for(const k of LEGACY_KEYS)query.delete(k);
  const rest=query.toString();
  try{window.history.replaceState(window.history.state,"",fullAddress().pathname+(rest?"?"+rest:"")+window.location.hash);}catch{/* the address stays as it is */}
 }
 return found;
}

/**
 * Reads the patient handed to this screen, once. Every generic hand-over is consumed here, so an older one can never reach a later screen.
 * Order: the screen's own seed, the patient-and-visit hand-over, an older address, the patient-only hand-over.
 * A visit is only kept when it was handed over with the same patient.
 */
export function takeActivePatient(seed?:ActivePatientSeed,now=Date.now()):ActivePatient|null{
 const address=takeLegacyAddress();
 const visit=takeEncounterContext(now),handed=takePatientHandoff(now);
 const carriedCase=pendingCase&&pendingCase.expires>=now?pendingCase:null;pendingCase=null;
 const seedPatient=id(seed?.patient);
 const patient=seedPatient||visit?.patient||address.patient||handed||"";
 if(!patient)return null;
 let encounter="",note="";
 if(seedPatient&&id(seed?.encounter)){encounter=id(seed?.encounter);note=id(seed?.note);}
 // A seed with the patient only keeps the visit handed over with that same patient.
 else if(visit?.patient===patient)encounter=visit.encounter;
 else if(address.patient===patient&&address.encounter){encounter=address.encounter;note=address.note;}
 const triageEntryId=seedPatient?id(seed?.triageEntryId):"";
 const triageCase=(seedPatient&&id(seed?.triageCase))||(carriedCase?.patient===patient?carriedCase.triageCase:"")||(address.patient===patient?address.triageCase:"");
 return {patient,encounter,handed:true,...(note?{note}:{}),...(triageEntryId?{triageEntryId}:{}),...(triageCase?{triageCase}:{})};
}

/** Drops anything handed over and not yet read (for example when the user leaves without opening the next screen). */
export function clearActivePatient(now=Date.now()):void{
 pendingCase=null;takeEncounterContext(now);takePatientHandoff(now);
}
