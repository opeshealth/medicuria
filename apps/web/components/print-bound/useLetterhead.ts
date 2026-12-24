"use client";
import {useFacilityProfile} from "../../lib/facility-profile";
import {usePrintBranding} from "../print/print-branding";
import {letterhead,type Letterhead} from "../../lib/print-bound/bindings";
/** Hospital identity of a printed sheet: the M29 admin settings of the signed-in facility, with the M31 French name and footers. Nothing is invented. */
export function useLetterhead(lang:"en"|"fr"):Letterhead{
 const profile=useFacilityProfile();
 const branding=usePrintBranding();
 return letterhead(profile,branding,lang);
}
