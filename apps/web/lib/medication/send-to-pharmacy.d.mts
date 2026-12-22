import type {MedicationResult} from "./client";
export const INTERACTION_ACK:string;
export function sendToPharmacy(call:<T>(method:"GET"|"POST",route:string,body?:unknown)=>Promise<MedicationResult<T>>,orderId:string,commandId:string,allergiesReadDigest?:string,interactionTicked?:boolean,options?:{acceptedUnknown?:readonly string[];newId?:()=>string}):Promise<{sent:true}|{sent:false;reason:string;unknown?:string[]}>;
export function dispenseUnitNeeded(doseUnit:string,dispenseUnit:string):boolean;
export function notSentText(reason:string,fr:boolean):string;
