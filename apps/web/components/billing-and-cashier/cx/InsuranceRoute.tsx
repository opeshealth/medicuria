"use client";
/** The drawn insurance pages on the insurance routes (M20-S01..S07) for the drawn jobs, inside the billing frame (language, currencies). */
import {Frame} from "../ui";
import {Claims,CoverPermission,InsurersRules} from "./Insurance";

export function DrawnInsurance({page}:{page:"cover"|"claims"|"insurers"}){
 return <Frame>{page==="claims"?<Claims/>:page==="insurers"?<InsurersRules/>:<CoverPermission/>}</Frame>;
}
