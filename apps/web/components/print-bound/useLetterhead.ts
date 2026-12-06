"use client";
import {useEffect,useState} from "react";
import {useFacilityProfile} from "../../lib/facility-profile";
import {letterhead,type Letterhead} from "../../lib/print-bound/bindings";
/** Hospital identity of a printed sheet: the M29 admin settings of the signed-in facility, with the M31 French name and footers. Nothing is invented. */
export function useLetterhead(lang:"en"|"fr"):Letterhead{
 const profile=useFacilityProfile();
 const [branding,setBranding]=useState<Record<string,unknown>>({});
 useEffect(()=>{void fetch("/api/operations/proxy/M31/print-branding",{credentials:"same-origin",cache:"no-store"})
  .then(async r=>{if(r.ok)setBranding((await r.json()).branding??{});}).catch(()=>{});},[]);
 return letterhead(profile,branding,lang);
}
