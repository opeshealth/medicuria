"use client";
import {useEffect,useState} from "react";
import {allergyCall} from "./client";
import {uuid} from "../clinical-bff";
import {mayRead} from "../app-shell/viewer-access";
import type {AllergyState} from "../../components/dashboards/kit";

type AllergySummaryItem={
 criticality?:string|null;
 verificationStatus?:string|null;
 clinicalStatus?:string|null;
 substance?:{system?:string|null;code?:string|null;display?:string|null;text?:string|null}|null;
};

type AllergySummaryResponse={
 patientId?:string;
 assessmentState?:string;
 entries?:AllergySummaryItem[];
};

const INACTIVE_VERIFICATION=new Set(["entered-in-error","refuted"]);
const INACTIVE_CLINICAL=new Set(["resolved","inactive"]);

function formatSubstance(item:AllergySummaryItem):string{
 const sub=item.substance;
 if(!sub)return "";
 const label=sub.display?.trim()||sub.text?.trim()||[sub.system,sub.code].filter(Boolean).join(" ").trim();
 if(!label)return "";
 return item.criticality==="high"?`${label} (!)`:label;
}

/**
 * Fetches live M07 allergy status for a patient. Fails closed to `{ status: "unknown" }`
 * when M07 is not assessed, unauthorized, gated, or offline — never assuming "no allergies".
 */
export function usePatientAllergyStatus(patientId?:string|null,lang:"en"|"fr"="en"):AllergyState{
 const normalized=typeof patientId==="string"?patientId.trim().toLowerCase():"";
 const valid=uuid.test(normalized);
 const [state,setState]=useState<AllergyState>({status:"unknown"});

 useEffect(()=>{
  // Without the right to read allergies nothing is asked and the state stays unknown, never "none".
  if(!valid||!mayRead("allergies")){setState({status:"unknown"});return;}
  let live=true;
  setState({status:"unknown"});
  void allergyCall<AllergySummaryResponse>("GET","summary/"+encodeURIComponent(normalized)).then(r=>{
   if(!live)return;
   if(!r.ok||!r.data){setState({status:"unknown"});return;}
   const entries=Array.isArray(r.data.entries)?r.data.entries:[];
   const active=entries.filter(
    e=>e&&!INACTIVE_VERIFICATION.has(String(e.verificationStatus??""))&&!INACTIVE_CLINICAL.has(String(e.clinicalStatus??"")),
   );
   if(active.length>0||r.data.assessmentState==="HAS_ALLERGIES"){
    const names=Array.from(new Set(active.map(formatSubstance).filter(Boolean)));
    const summary=names.length>0?names.join(", "):(lang==="fr"?"Allergies documentées":"Documented allergies");
    setState({status:"present",summary});
    return;
   }
   if(r.data.assessmentState==="NO_KNOWN_ALLERGIES"){
    setState({status:"none"});
    return;
   }
   setState({status:"unknown"});
  });
  return()=>{live=false;};
 },[normalized,valid,lang]);

 return state;
}
