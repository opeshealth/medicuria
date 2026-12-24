/**
 * The allergy state shown beside a patient's name on every clinical screen (React hook over the allergy service).
 * Safety rule: a read that failed or was refused is "unknown" with its reason. It is never shown as "no allergies".
 */
"use client";
import {useEffect,useState} from "react";
import {allergyCall} from "./client";
import {uuid} from "../clinical-bff";
import {mayRead} from "../app-shell/viewer-access";
import {allergyName,readAllergySummary,type AllergyGap} from "./allergy-reading.mjs";
import type {AllergyState} from "../../components/dashboards/kit";

const unknown=(why:AllergyGap):AllergyState=>({status:"unknown",why});

/** The kit's allergy state from one answer of the allergy service: high-risk substances carry "(!)". */
export function allergyStateFrom(body:unknown,patientId:string,lang:"en"|"fr"):AllergyState{
 const read=readAllergySummary(body,patientId);
 if(read.status==="none")return {status:"none"};
 if(read.status==="unknown")return unknown(read.why);
 const names=[...new Set(read.active.map(e=>{const n=allergyName(e);return n&&e.criticality==="high"?`${n} (!)`:n;}).filter(Boolean))];
 return {status:"present",summary:names.length?names.join(", "):lang==="fr"?"Allergies documentées":"Documented allergies"};
}

/**
 * Fetches live M07 allergy status for a patient. Fails closed to "unknown", with the reason (why), when the patient was not
 * assessed, the assessment is not complete, or the read was refused or failed — never assuming "no allergies".
 * The answer is kept with the patient it is about, so a newly opened patient never shows the previous one's.
 */
export function usePatientAllergyStatus(patientId?:string|null,lang:"en"|"fr"="en"):AllergyState{
 const normalized=typeof patientId==="string"?patientId.trim().toLowerCase():"";
 const valid=uuid.test(normalized);
 const [read,setRead]=useState<{of:string;state:AllergyState}|null>(null);

 useEffect(()=>{
  if(!valid)return;
  // Without the right to read allergies nothing is asked and the state stays unknown, never "none".
  if(!mayRead("allergies")){setRead({of:normalized,state:unknown("denied")});return;}
  let live=true;
  setRead(null);
  void allergyCall<unknown>("GET","summary/"+encodeURIComponent(normalized)).then(r=>{
   if(live)setRead({of:normalized,state:r.ok?allergyStateFrom(r.data,normalized,lang):unknown(r.status===403?"denied":"unread")});
  });
  return()=>{live=false;};
 },[normalized,valid,lang]);

 return !valid?{status:"unknown"}:read?.of===normalized?read.state:unknown("reading");
}
