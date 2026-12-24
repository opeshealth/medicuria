"use client";
/** Names of patients and staff for the privacy screens, and the code form of a typed reason. No reference number is shown in place of a name. */
import {useCallback} from "react";
import {usePatientIdentities} from "../shared-pickers/pickers";
import {useStaffNames} from "../notes/use-staff-names";

type Lang="en"|"fr";
export const NAME_NOT_AVAILABLE={en:"Name not available",fr:"Nom non disponible"} as const;

/** A code typed as plain words ("Audit review") in the form the service stores ("AUDIT_REVIEW"). */
export const toCode=(words:string)=>words.trim().toUpperCase().replace(/[^A-Z0-9]+/g,"_").replace(/^_+|_+$/g,"");

/** Patient names for the rows on screen. A patient whose name cannot be read is "Name not available", never a reference. */
export function usePatientLabel(ids:readonly (string|null|undefined)[],lang:Lang){
 const found=usePatientIdentities(ids.filter((id):id is string=>typeof id==="string"&&id!==""));
 return useCallback((id:unknown):string=>(typeof id==="string"&&found[id]?.name)||NAME_NOT_AVAILABLE[lang],[found,lang]);
}

/** Staff names from the staff register, with the same fallback. */
export function useStaffLabel(lang:Lang){
 const staff=useStaffNames();
 return useCallback((id:unknown):string=>{
  const key=typeof id==="string"?id.toLowerCase():"";
  return (key&&staff.people.find(p=>p.practitionerId.toLowerCase()===key)?.displayName)||NAME_NOT_AVAILABLE[lang];
 },[staff,lang]);
}
