"use client";
/** Patient picker and banner shared by the clinical screens. Searches and reads through the registry proxy. The chosen patient stays in memory and
 * never appears in a link, so an address can be shared safely. */
import {rememberPatientNumbers,shortCode} from "../../lib/registry/patient-number.mjs";
import {useEffect,useState,type ReactNode} from "react";
import {CalendarSearch,UserRoundPen} from "lucide-react";
import {Panel,PatientBanner} from "../dashboards/kit";
import {EncounterPicker,PatientPicker,type EncounterRow} from "../shared-pickers/pickers";
import {usePatientAllergyStatus as usePatientSafetyFlag} from "../../lib/allergies/use-patient-allergy";
import {ageOf,recordNumber,sexShort} from "../../lib/registry/patient-search";
import {uuid} from "../../lib/clinical-bff";
import {ageLine} from "../../lib/consultation/queue-row-words.mjs";
import {DeceasedNote} from "../registry/DeathMark";
import {takeActivePatient} from "../../lib/patient-context/active-patient";

/**
 * The one patient picker of the clinical screens (UI rules 3.3 to 3.5).
 * A patient handed over by the previous screen is shown at once in the patient banner; the picker only appears when
 * the screen was opened without a patient, or after "Change patient". Identifiers stay in memory: never in a link.
 */
type Lang="en"|"fr";
export type PatientVisit={patient:string;encounter:string};
type Who={patient:string;name:string|null;age:ReturnType<typeof ageOf>;sex:string|null;deceased:boolean};
const text={
 en:{choose:"Choose a patient",chooseHint:"Search by name, then pick the patient and the visit.",change:"Change patient",changeVisit:"Change visit",unnamed:"Name not shown",nameUnread:"Name could not be read",years:"yrs",visit:"Visit ref.",pickVisit:"Choose the visit"},
 fr:{choose:"Choisir un patient",chooseHint:"Recherchez par nom, puis choisissez le patient et la consultation.",change:"Changer de patient",changeVisit:"Changer de consultation",unnamed:"Nom non affiché",nameUnread:"Le nom n’a pas pu être lu",years:"ans",visit:"Consultation réf.",pickVisit:"Choisir la consultation"}
} as const;

/** The patient and visit handed over by the previous screen, read once. Old links with identifiers in the address are honoured and cleaned.
 * Same reading as lib/patient-context/active-patient (takeActivePatient), kept for the screens that already call it. */
export function takeHandedPatient():PatientVisit&{note:string}|null{
 const taken=takeActivePatient();
 return taken?{patient:taken.patient,encounter:taken.encounter,note:taken.encounter?taken.note??"":""}:null;
}

/** Who the patient is; "unread" when the register did not give the name, which the banner says instead of leaving the place empty. */
function usePatientIdentity(patient:string):Who|"unread"|null{
 const [who,setWho]=useState<Who|null>(null),[unread,setUnread]=useState("");
 useEffect(()=>{
  setWho(null);setUnread("");
  if(!uuid.test(patient))return;
  const controller=new AbortController();
  void (async()=>{
   try{
    const r=await fetch("/api/registry/proxy/read/"+encodeURIComponent(patient),{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal});
    if(r.status!==200){if(!controller.signal.aborted)setUnread(patient);return;}
    const v=await r.json() as {patientId?:unknown;legalName?:unknown;dateOfBirth?:unknown;estimatedAgeYears?:unknown;administrativeSex?:unknown;deceased?:unknown};
    rememberPatientNumbers(v);
    if(controller.signal.aborted)return;
    if(String(v.patientId).toLowerCase()!==patient.toLowerCase()){setUnread(patient);return;}
    const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null;
    setWho({patient,name:typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null,
     age:ageOf(dob,v.estimatedAgeYears),sex:typeof v.administrativeSex==="string"?v.administrativeSex:null,deceased:v.deceased===true});
   }catch{if(!controller.signal.aborted)setUnread(patient);/* the banner keeps the record number */}
  })();
  return()=>controller.abort();
 },[patient]);
 return who?.patient===patient?who:unread===patient&&patient?"unread":null;
}

export function PatientContextBar({idPrefix,lang,patient,encounter,onChange,disabled=false,visitRequired=true,autoSelectSingle=true,visitListKey="",onVisitsLoaded,details,lockVisit=true,compact=false,deceased:dead,leading,children}:{
 idPrefix:string;lang:Lang;patient:string;encounter:string;onChange:(next:PatientVisit)=>void;disabled?:boolean;
 /** Extra words for the banner, already worded for the reader (for example weight and priority on the prescription). */
 details?:string;
 /** true (default): a chosen visit stays as it is. false: the banner also offers "Change visit". */
 lockVisit?:boolean;
 /** false on screens that work on the patient alone. */
 visitRequired?:boolean;autoSelectSingle?:boolean;
 /** Change it to read the patient's visits again, for example after one was opened. */
 visitListKey?:string;
 onVisitsLoaded?:(rows:EncounterRow[],listed?:boolean)=>void;
 /** Shown under the visit list while no visit is chosen. */
 children?:ReactNode;
 /** true when the page shows the patient itself (the patient page's summary card): once a visit is open the banner shrinks to its buttons. */
 compact?:boolean;
 /** For the compact row: the death mark, when the page has read it with the name. Left out, it is read here. */
 deceased?:boolean;
 /** Placed before the buttons in the compact row, for example the way back to the queue. */
 leading?:ReactNode;
}){
 const t=text[lang];
 // The compact row names nobody: the page's own card reads the patient and the allergies and says them. Only the note of a death is read here.
 const bare=compact&&uuid.test(encounter);
 const identity=usePatientIdentity(bare?"":patient),who=identity==="unread"?null:identity,flag=usePatientSafetyFlag(!bare&&uuid.test(patient)?patient:undefined,lang);
 if(!uuid.test(patient))return <Panel title={t.choose} description={t.chooseHint}>
  <fieldset disabled={disabled} className="form-section"><legend className="visually-hidden">{t.choose}</legend>
   <PatientPicker id={idPrefix+"-patient"} lang={lang} value={patient} onChange={id=>onChange({patient:id,encounter:""})}/>
  </fieldset>
 </Panel>;
 const sex=sexShort(who?.sex,lang);
 const demographics=[ageLine(who?.age,lang),sex].filter(Boolean).join(" · ");
 const changeVisit=!lockVisit&&visitRequired&&uuid.test(encounter)&&<button type="button" className="button-secondary" disabled={disabled} onClick={()=>onChange({patient,encounter:""})}><CalendarSearch className="icon-md" aria-hidden="true"/>{t.changeVisit}</button>;
 const change=<button type="button" className="button-secondary" disabled={disabled} onClick={()=>onChange({patient:"",encounter:""})}><UserRoundPen className="icon-md" aria-hidden="true"/>{t.change}</button>;
 // The page's own card names the patient, so the compact row adds no second banner (owner design 2026-12-12: no duplicates).
 const deceased=<DeceasedNote patient={patient} lang={lang} known={bare?dead:who?.deceased===true}/>;
 if(bare)return <>{deceased}<div data-patient-context={idPrefix} data-compact style={{display:"flex",flexWrap:"wrap",gap:"var(--space-2)",alignItems:"center",justifyContent:"space-between"}}>
  {leading}<span style={{display:"flex",flexWrap:"wrap",gap:"var(--space-2)"}}>{changeVisit}{change}</span>
 </div></>;
 return <div data-patient-context={idPrefix}>
  {leading}
  {deceased}
  <PatientBanner name={who?.name??(identity==="unread"?t.nameUnread:t.unnamed)} identifier={recordNumber(patient)} demographics={demographics||undefined}
   location={[uuid.test(encounter)?t.visit+" "+shortCode(encounter):"",details??""].filter(Boolean).join(" · ")||undefined} allergy={flag} lang={lang}
   action={<>
    {!lockVisit&&visitRequired&&uuid.test(encounter)&&<button type="button" className="button-secondary" disabled={disabled} onClick={()=>onChange({patient,encounter:""})}><CalendarSearch className="icon-md" aria-hidden="true"/>{t.changeVisit}</button>}
    <button type="button" className="button-secondary" disabled={disabled} onClick={()=>onChange({patient:"",encounter:""})}><UserRoundPen className="icon-md" aria-hidden="true"/>{t.change}</button></>}/>
  {visitRequired&&!uuid.test(encounter)&&<fieldset disabled={disabled} className="form-section"><legend>{t.pickVisit}</legend>
   <EncounterPicker autoSelectSingle={autoSelectSingle} key={patient+":"+visitListKey} id={idPrefix+"-encounter"} lang={lang} patient={patient} value={encounter} onChange={id=>onChange({patient,encounter:id})} onLoaded={onVisitsLoaded}/>
   {children}
  </fieldset>}
 </div>;
}
