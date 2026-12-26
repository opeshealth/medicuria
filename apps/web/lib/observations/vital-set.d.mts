// Types of vital-set.mjs.
export const VITAL_SET:"observation.capture_vitals";
export type VitalSetEntry={code:string;value:string;unit:string;categorical?:boolean;context?:string|null};
export type VitalSetReading={observationId:string;kind:"numeric"|"categorical";code:string;unit:string;value:string;context?:string};
export type VitalSetCommand={operation:string;inputs:{measuredAt:string;source:string;readings:VitalSetReading[]};commandId:string;expectedRevision:number};
export type VitalSetDraft={commands:VitalSetCommand[];next:number;boundary:string|null;newId:()=>string;held:string[];observations:{observationId:string;code:string}[]};
export type VitalSetResult="complete"|"held"|"uncertain"|"interrupted"|number;
export function vitalSetDraft(input:{entries:readonly VitalSetEntry[];measuredAt:string;source:string;revision:number;boundary?:string|null;newId:()=>string}):VitalSetDraft;
export function sendVitalSet(draft:VitalSetDraft,send:(command:VitalSetCommand)=>Promise<Response>,current?:()=>boolean):Promise<VitalSetResult>;
export function heldWords(codes:readonly string[]|null|undefined,lang:string):string;
