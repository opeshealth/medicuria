/**
 * Signs a saved prescription so that the pharmacy sees it.
 * Types only: the code and the reasons are in send-to-pharmacy.mjs; a change there is made here too.
 */
import type {MedicationResult} from "./client";
export const INTERACTION_ACK:string;
export function sendToPharmacy(call:<T>(method:"GET"|"POST",route:string,body?:unknown)=>Promise<MedicationResult<T>>,orderId:string,commandId:string,allergiesReadDigest?:string,interactionTicked?:boolean,options?:{acceptedUnknown?:readonly string[];newId?:()=>string;allergyMatchReason?:string;ruleReason?:string;interactionReason?:string}):Promise<{sent:true}|{sent:false;reason:string;unknown?:string[];reasons?:string[];matches?:import("./allergy-match.mjs").AllergyMatch[]}>;
export function dispenseUnitNeeded(doseUnit:string,dispenseUnit:string):boolean;
export function notSentText(reason:string,fr:boolean):string;
