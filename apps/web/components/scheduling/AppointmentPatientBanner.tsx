"use client";
// The shared patient banner (kit PatientBanner) for an appointment: name, age, sex, record number and the allergy flag,
// read from the patient registry and the allergy service. A refused or failed read keeps the record number only.
import {rememberPatientNumbers} from "../../lib/registry/patient-number.mjs";
import {useEffect,useState,type ReactNode} from "react";
import {PatientBanner} from "../dashboards/kit";
import {usePatientAllergyStatus} from "../../lib/allergies/use-patient-allergy";
import {ageYears,recordNumber,sexShort} from "../../lib/registry/patient-search";
import {DeceasedNote} from "../registry/DeathMark";
import {uuid} from "../../lib/scheduling/client";

type Who={patient:string;name:string|null;age:number|null;sex:string|null};
/** Name and identity of the patient from the registry; null while unknown or refused. */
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
    rememberPatientNumbers(v);
    if(controller.signal.aborted||String(v.patientId).toLowerCase()!==patient.toLowerCase())return;
    const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null;
    setWho({patient,name:typeof v.legalName==="string"&&v.legalName.trim()?v.legalName.trim().slice(0,120):null,
     age:ageYears(dob)??(Number.isInteger(v.estimatedAgeYears)?Number(v.estimatedAgeYears):null),
     sex:typeof v.administrativeSex==="string"?v.administrativeSex:null});
   }catch{/* the banner keeps the record number */}
  })();
  return()=>controller.abort();
 },[patient]);
 return who?.patient===patient?who:null;
}

/** Who the appointment is for, on top of the form. */
export function AppointmentPatientBanner({patient,lang,fallbackName,location,action}:{
 patient:string;lang:"en"|"fr";
 /** Name already known from the list, shown while the registry read is pending or when it is refused. */
 fallbackName?:string;location?:string;action?:ReactNode;
}){
 const who=usePatientIdentity(patient),allergy=usePatientAllergyStatus(uuid.test(patient)?patient:undefined,lang);
 if(!uuid.test(patient))return null;
 const sex=sexShort(who?.sex,lang);
 return <><DeceasedNote patient={patient} lang={lang}/><PatientBanner name={who?.name??fallbackName??(lang==="fr"?"Nom non affiché":"Name not shown")}
  identifier={recordNumber(patient)} age={who?.age!=null?who.age+" "+(lang==="fr"?"ans":"yrs"):undefined}
  sex={sex||undefined} location={location} allergy={allergy} lang={lang} action={action}/></>;
}
