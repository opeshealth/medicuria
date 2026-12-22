"use client";
import Link from "next/link";
import {FolderOpen} from "lucide-react";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {handOffActivePatient,isRecordId} from "../../lib/patient-context/active-patient";

/** Opens the inpatient record of the person in a bed. The patient and the stay travel in memory only; the address names the bed, never the person. */
export function WardRecordLink({patient,encounter,bed,lang}:{patient:string;encounter?:string|null;bed:string;lang:"en"|"fr"}){
 const href="/workforce/wards/views/record?"+new URLSearchParams({bed}).toString();
 return <Link className="button-primary b" href={href} onClick={event=>{
  if(!isEncounterNavigation(event)||!isRecordId(patient))return;
  // The shell's own hand-overs listen to the intent and reset, so ours is written after it.
  workspaceNavigationIntent(event,href);
  handOffActivePatient({patient,encounter:isRecordId(encounter)?encounter:""});
 }}><FolderOpen aria-hidden="true"/>{lang==="fr"?"Ouvrir":"Open"}</Link>;
}
