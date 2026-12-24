"use client";
import Link from "next/link";
import {FolderOpen,type LucideIcon} from "lucide-react";
import {isEncounterNavigation} from "../encounters/encounter-context";
import {workspaceNavigationIntent} from "../../lib/app-shell/navigation-intent";
import {handOffActivePatient,isRecordId} from "../../lib/patient-context/active-patient";

/** act: the form of the record to open at once (for example "dcok"), with its own words and icon.
 * Opens the inpatient record of the person in a bed. The patient and the stay travel in memory only; the address names the bed, never the person. */
export function WardRecordLink({patient,encounter,bed,lang,act,label,icon:Icon=FolderOpen,className="button-primary b"}:{patient:string;encounter?:string|null;bed?:string;lang:"en"|"fr";act?:string;label?:string;icon?:LucideIcon;className?:string}){
 const href="/workforce/wards/views/record?"+new URLSearchParams({...(bed?{bed}:{}),...(act?{do:act}:{})}).toString();
 return <Link className={className} href={href} onClick={event=>{
  if(!isEncounterNavigation(event)||!isRecordId(patient))return;
  // The shell's own hand-overs listen to the intent and reset, so ours is written after it.
  workspaceNavigationIntent(event,href);
  handOffActivePatient({patient,encounter:isRecordId(encounter)?encounter:""});
 }}><Icon aria-hidden="true"/>{label??(lang==="fr"?"Ouvrir":"Open")}</Link>;
}
