/** The patient's blood group as the blood bank verified it, read once for a page (React hook). Every screen that shows a group uses it. */
"use client";
import {useCallback,useEffect,useState} from "react";
import {LAB_ROWS,bloodGroupOf,type BloodGroup} from "../consultation/patient-card.mjs";
import {failedPhase,type SummaryPhase} from "../consultation/patient-summary.mjs";
import {useMayRead} from "../app-shell/viewer-access";
import {api} from "./client";

export type GroupRead={phase:"loading"}|{phase:"ready";value:BloodGroup}|{phase:SummaryPhase};
/** The group of any patient of the page, from one read of the latest results; patientRef: the results of that patient, however old, where the service answers by patient. on false: nothing is asked. A job without a blood right is not asked for, and reads "denied". */
export function useBloodGroups(on=true,patientRef?:string):(patientId:string)=>GroupRead{
 const may=useMayRead("bloodRequests"),[read,setRead]=useState<{rows:unknown}|{phase:"loading"|SummaryPhase}>({phase:"loading"});
 useEffect(()=>{
  if(!on)return;if(!may){setRead({phase:"denied"});return;}
  let live=true;setRead({phase:"loading"});
  void api<unknown>("GET","lab-results",{query:{limit:LAB_ROWS,...(patientRef?{patientRef}:{})}}).then(r=>{
   if(live)setRead(r.ok?{rows:r.data}:{phase:failedPhase(r.status)==="none"?"unavailable":failedPhase(r.status)});});
  return()=>{live=false;};
 },[on,may,patientRef]);
 return useCallback(id=>{
  if("phase" in read)return {phase:read.phase} as GroupRead;
  const value=bloodGroupOf(read.rows,id);return value?{phase:"ready",value}:{phase:"unavailable"};
 },[read]);
}
/** The same for the one patient of a page. */
export function useBloodGroup(patientId:string):GroupRead{return useBloodGroups(true,patientId)(patientId);}
