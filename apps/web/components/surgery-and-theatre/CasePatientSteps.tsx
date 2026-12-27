"use client";
/**
 * The two steps of an operation that are done for the patient and not for the case: open the patient's record (results, orders, medicines) and ask the
 * blood bank for blood. The patient travels in memory, never in the address. The blood form is the shared one; it keeps its command for a retry.
 */
import Link from "next/link";
import {useState} from "react";
import {createPortal} from "react-dom";
import {Droplets,FolderOpen} from "lucide-react";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {handOffActivePatient} from "../../lib/patient-context/active-patient";
import {TransfusionRequestDrawer} from "../dashboards/doctor/drawn/TransfusionRequestForm";
import {Dw2} from "../drawn/Dw2";
import {pick,type L} from "../drawn-work/DrawnKit";

const RECORD="/workforce/patients/record";

export function CasePatientSteps({patient,name,lang,record,blood}:{patient:string;name:string;lang:L;/** This job orders in the patient's record. */record:boolean;/** This job may ask for blood, and the operation is not over. */blood:boolean}){
 const [asking,setAsking]=useState(false);
 if(!record&&!blood)return null;
 return <><div className="cx-row">
  {record&&<Link className="button-secondary b" href={RECORD} onClick={e=>{
   if(!isEncounterNavigation(e))return;
   // The shell's own hand-overs reset on the intent, so ours is written after it.
   workspaceNavigationIntent(e,RECORD);handOffActivePatient({patient,target:"record"});}}><FolderOpen aria-hidden="true"/><span>{pick(lang,"Patient record","Dossier du patient")}</span></Link>}
  {blood&&<button type="button" className="button-secondary b" aria-haspopup="dialog" onClick={()=>setAsking(true)}><Droplets aria-hidden="true"/><span>{pick(lang,"Request blood","Demander du sang")}</span></button>}
 </div>
 {asking&&createPortal(<Dw2><TransfusionRequestDrawer lang={lang} onClose={()=>setAsking(false)} patients={[{id:patient,label:name}]}/></Dw2>,document.body)}</>;
}
