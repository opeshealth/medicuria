"use client";
/** The link used everywhere to open a patient, visit, note or order on another screen. The identifiers are handed over in memory; an address that would
 * carry one is refused, because addresses end up in histories and logs. */
import Link from "next/link";
import type {MouseEvent as ReactMouseEvent,ReactNode} from "react";
import {screenPath} from "../../lib/app-shell/workforce-routes.mjs";
import {useLinkOn} from "../../lib/app-shell/link-on";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {handOffActivePatient,isRecordId} from "../../lib/patient-context/active-patient";
import {handOff as handOffM05} from "../../lib/clinical-notes-and-diagnoses/task-context";
import {handOff as handOffM08} from "../../lib/medication-prescribing/task-context";
import {handOffResult} from "../../lib/dashboards/open-result";
import {handoffLabTask,type LabTask} from "../lab/lab-workflow";
import {isEncounterNavigation} from "./encounter-context";

/** Address keys that would identify a patient or a record of one; never accepted in `query`. */
const IDENTIFYING=/^(patient|patientid|encounter|encounterid|note|noteid|order|orderid|case|caseid|subject|mrn)$/i;

export type PatientTaskLinkProps={
 /** Canonical screen ID of the destination, for example "M06-S01". */
 screen:string;
 patient:string;
 encounter?:string|null;
 /** M05 note to open in the editor or the signing review. Needs the visit. */
 note?:string|null;
 /** Order to open on an M08 or M11 screen. */
 order?:string|null;
 /** Order or request whose result the doctor's Results inbox (M11-S08) opens: the result travels instead of the patient. */
 result?:string|null;
 /** Triage case to open on the triage assessment. */
 triageCase?:string|null;
 /** Non-identifying presentation keys only (for example a ward tab). Identifying keys are dropped. */
 query?:Record<string,string|undefined>;
 className?:string;
 title?:string;
 "aria-label"?:string;
 onNavigate?:(event:ReactMouseEvent<HTMLAnchorElement>)=>void;
 children:ReactNode;
};

/** The address of a patient task: the screen alone, so no identifier reaches history, logs or the Referer header. */
export function patientTaskHref(screen:string,query?:Record<string,string|undefined>):string|null{
 let base="";
 try{base=screenPath(screen);}catch{return null;}
 const q=new URLSearchParams();
 for(const [k,v] of Object.entries(query??{}))if(v&&!IDENTIFYING.test(k))q.set(k,v);
 return q.size?base+"?"+q.toString():base;
}

/**
 * Opens another screen for this patient: the patient (and the visit, note, order or triage case) travel in memory and the destination
 * shows them at once in its patient banner, without asking for the patient again. Modified clicks (new tab) carry nothing.
 * When the hospital switched the destination's module off, a button is left out and a plain link keeps its words only.
 */
export function PatientTaskLink({screen,patient,encounter,note,order,result,triageCase,query,className,title,onNavigate,children,...rest}:PatientTaskLinkProps){
 const href=patientTaskHref(screen,query),on=useLinkOn(screen);
 if(!on)return className?null:<>{children}</>;
 if(!href)return <>{children}</>;
 return <Link href={href} className={className} title={title} aria-label={rest["aria-label"]} data-patient-task={screen} onClick={event=>{
  onNavigate?.(event);
  if(!isEncounterNavigation(event)||!isRecordId(patient))return;
  // The shell's own hand-overs listen to the intent and reset; ours are written after it so they are the ones the destination reads.
  workspaceNavigationIntent(event,href);
  if(result){handOffResult(result);return;}
  const visit=isRecordId(encounter)?encounter:"";
  handOffActivePatient({patient,encounter:visit,triageCase:isRecordId(triageCase)?triageCase:null,target:screen});
  if(/^M05-S0[1-5]$/.test(screen)&&visit)handOffM05({patient,encounter:visit,...(isRecordId(note)?{note}:{})});
  if(/^M08-S0[1-7]$/.test(screen)&&isRecordId(order))handOffM08({order,patient});
  if(/^M11-S0[1-9]$/.test(screen)&&isRecordId(order))handoffLabTask(screen as LabTask,{order});
 }}>{children}</Link>;
}
