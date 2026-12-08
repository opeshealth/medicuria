"use client";
import {useEffect,useState,type ReactNode} from "react";
import {UserRoundPen} from "lucide-react";
import {Panel,PatientBanner} from "../dashboards/kit";
import {EncounterPicker,PatientPicker,type EncounterRow} from "../shared-pickers/pickers";
import {usePatientAllergyStatus as usePatientSafetyFlag} from "../../lib/allergies/use-patient-allergy";
import {ageYears,recordNumber,sexLabel} from "../../lib/registry/patient-search";
import {uuid} from "../../lib/clinical-bff";
import {takeEncounterContext} from "./encounter-context";
import {takePatientHandoff} from "./patient-handoff";

/**
 * The one patient picker of the clinical screens (UI rules 3.3 to 3.5).
 * A patient handed over by the previous screen is shown at once in the patient banner; the picker only appears when
 * the screen was opened without a patient, or after "Change patient". Identifiers stay in memory: never in a link.
 */
type Lang="en"|"fr";
export type PatientVisit={patient:string;encounter:string};
type Who={patient:string;name:string|null;age:number|null;sex:string|null};
const text={
 en:{choose:"Choose a patient",chooseHint:"Search by name, then pick the patient and the visit.",change:"Change patient",unnamed:"Name not shown",years:"yrs",visit:"Visit ref.",pickVisit:"Choose the visit"},
 fr:{choose:"Choisir un patient",chooseHint:"Recherchez par nom, puis choisissez le patient et la consultation.",change:"Changer de patient",unnamed:"Nom non affiché",years:"ans",visit:"Consultation réf.",pickVisit:"Choisir la consultation"}
} as const;

/** The patient and visit handed over by the previous screen, read once. Old links with identifiers in the address are honoured and cleaned. */
export function takeHandedPatient():PatientVisit&{note:string}|null{
 let patient="",encounter="",note="";
 if(typeof window!=="undefined"&&window.location.search){
  const query=new URLSearchParams(window.location.search);
  const read=(key:string)=>{const raw=query.get(key)?.trim().toLowerCase()??"";return uuid.test(raw)?raw:"";};
  patient=read("patientId");encounter=read("encounterId");note=read("noteId");
  if(query.has("patientId")||query.has("encounterId")||query.has("noteId")){try{window.history.replaceState(window.history.state,"",window.location.pathname);}catch{/* the address stays as it is */}}
 }
 const visit=takeEncounterContext(),handed=takePatientHandoff();
 if(visit)return {patient:visit.patient,encounter:visit.encounter,note:""};
 if(patient)return {patient,encounter,note:encounter?note:""};
 return handed?{patient:handed,encounter:"",note:""}:null;
}

function usePatientIdentity(patient:string):Who|null{
 const [who,setWho]=useState<Who|null>(null);
 useEffect(()=>{
  setWho(null);
  if(!uuid.test(patient))return;
  const controller=new AbortController();
  void (async()=>{
   try{
    const r=await fetch("/api/registry/proxy/read/"+encodeURIComponent(patient),{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal});
    if(r.status!==200)return;
    const v=await r.json() as {patientId?:unknown;legalName?:unknown;dateOfBirth?:unknown;estimatedAgeYears?:unknown;administrativeSex?:unknown};
    if(controller.signal.aborted||String(v.patientId).toLowerCase()!==patient.toLowerCase())return;
    const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null;
    setWho({patient,name:typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null,
     age:ageYears(dob)??(Number.isInteger(v.estimatedAgeYears)?Number(v.estimatedAgeYears):null),sex:typeof v.administrativeSex==="string"?v.administrativeSex:null});
   }catch{/* the banner keeps the record number */}
  })();
  return()=>controller.abort();
 },[patient]);
 return who?.patient===patient?who:null;
}

export function PatientContextBar({idPrefix,lang,patient,encounter,onChange,disabled=false,visitRequired=true,autoSelectSingle=true,visitListKey="",onVisitsLoaded,children}:{
 idPrefix:string;lang:Lang;patient:string;encounter:string;onChange:(next:PatientVisit)=>void;disabled?:boolean;
 /** false on screens that work on the patient alone. */
 visitRequired?:boolean;autoSelectSingle?:boolean;
 /** Change it to read the patient's visits again, for example after one was opened. */
 visitListKey?:string;
 onVisitsLoaded?:(rows:EncounterRow[],listed?:boolean)=>void;
 /** Shown under the visit list while no visit is chosen. */
 children?:ReactNode;
}){
 const t=text[lang];
 const who=usePatientIdentity(patient),flag=usePatientSafetyFlag(uuid.test(patient)?patient:undefined,lang);
 if(!uuid.test(patient))return <Panel title={t.choose} description={t.chooseHint}>
  <fieldset disabled={disabled} className="form-section"><legend className="visually-hidden">{t.choose}</legend>
   <PatientPicker id={idPrefix+"-patient"} lang={lang} value={patient} onChange={id=>onChange({patient:id,encounter:""})}/>
  </fieldset>
 </Panel>;
 const sex=who?.sex?sexLabel(who.sex,lang):"";
 const demographics=[who?.age!=null?who.age+" "+t.years:"",sex&&sex!=="—"?sex:""].filter(Boolean).join(" · ");
 return <div data-patient-context={idPrefix}>
  <PatientBanner name={who?.name??t.unnamed} identifier={recordNumber(patient)} demographics={demographics||undefined}
   location={uuid.test(encounter)?t.visit+" "+recordNumber(encounter):undefined} allergy={flag} lang={lang}
   action={<button type="button" className="button-secondary" disabled={disabled} onClick={()=>onChange({patient:"",encounter:""})}><UserRoundPen className="icon-md" aria-hidden="true"/>{t.change}</button>}/>
  {visitRequired&&!uuid.test(encounter)&&<fieldset disabled={disabled} className="form-section"><legend>{t.pickVisit}</legend>
   <EncounterPicker autoSelectSingle={autoSelectSingle} key={patient+":"+visitListKey} id={idPrefix+"-encounter"} lang={lang} patient={patient} value={encounter} onChange={id=>onChange({patient,encounter:id})} onLoaded={onVisitsLoaded}/>
   {children}
  </fieldset>}
 </div>;
}
