"use client";
import {rememberPatientNumbers} from "../../lib/registry/patient-number.mjs";
import {useEffect,useState} from "react";
import {uuid} from "../../lib/clinical-bff";
import {recordNumber} from "../../lib/registry/patient-search";

/**
 * The details a theatre user needs to confirm a patient's identity: name, date of birth (or the recorded estimated
 * age) and record number, read from the patient registry for each case on screen. A patient whose details cannot be
 * read (no registry read for this role, an external reference, or a failed read) is "unavailable", and every
 * identity confirmation for that patient stays blocked: confirming identity against no details is not possible.
 */
export type PatientCard={state:"loading"}|{state:"unavailable"}|{state:"ready";name:string;dob:string|null;age:number|null;record:string;/** A death is recorded in the patient registry. */deceased:boolean};
/** Name and identity of the patients in a list, one read for each patient. */
export function usePatientCards(patientRefs:string[]):Record<string,PatientCard>{
 const [cards,setCards]=useState<Record<string,PatientCard>>({});
 const key=[...new Set(patientRefs.filter(Boolean))].sort().join(",");
 useEffect(()=>{
  const controller=new AbortController();
  const ids=key?key.split(","):[];
  setCards(Object.fromEntries(ids.map(id=>[id,uuid.test(id)?{state:"loading"}:{state:"unavailable"}])));
  void (async()=>{
   for(const id of ids){
    if(controller.signal.aborted)return;
    if(!uuid.test(id))continue;
    let card:PatientCard={state:"unavailable"};
    try{
     const r=await fetch("/api/registry/proxy/read/"+encodeURIComponent(id),{method:"GET",headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal:controller.signal});
     if(r.status===200){
      const v=await r.json() as {patientId?:unknown;legalName?:unknown;dateOfBirth?:unknown;estimatedAgeYears?:unknown;deceased?:unknown};
      rememberPatientNumbers(v);
      const name=typeof v.legalName==="string"?v.legalName.trim().slice(0,120):"";
      const dob=typeof v.dateOfBirth==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v.dateOfBirth)?v.dateOfBirth:null;
      const age=Number.isInteger(v.estimatedAgeYears)?Number(v.estimatedAgeYears):null;
      if(String(v.patientId).toLowerCase()===id.toLowerCase()&&name&&(dob||age!==null))card={state:"ready",name,dob,age,record:recordNumber(id),deceased:v.deceased===true};
     }
    }catch{/* stays unavailable */}
    if(controller.signal.aborted)return;
    setCards(c=>({...c,[id]:card}));
   }
  })();
  return()=>controller.abort();
 },[key]);
 return cards;
}
/** True only when name, date of birth or recorded age, and record number are on screen for this patient. */
export function identityShown(card:PatientCard|undefined):card is Extract<PatientCard,{state:"ready"}>{return card?.state==="ready";}
