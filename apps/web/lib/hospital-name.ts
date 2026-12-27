"use client";
/** The hospital's name in the reader's language: its own French name (setting m31.branding.nameFr) when it has given one, else the name of its profile. Printed letterheads follow the same rule. */
import {usePrintBranding} from "../components/print/print-branding";
import {useFacilityProfile} from "./facility-profile";
export const hospitalNameIn=(lang:"en"|"fr",name:string|null|undefined,nameFr:unknown):string|null=>lang==="fr"&&typeof nameFr==="string"&&nameFr.trim()?nameFr.trim():name??null;
/** `wanted` false: nobody has signed in yet, so the French name is not asked for. */
export function useHospitalName(lang:"en"|"fr",wanted=true):string|null{
 const values=useFacilityProfile()?.values,{nameFr}=usePrintBranding(wanted&&lang==="fr");
 return hospitalNameIn(lang,values?.hospitalName,nameFr);
}
