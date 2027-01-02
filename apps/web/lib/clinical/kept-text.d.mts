// Types only: the code and the reasons are in kept-text.mjs; a change there is made here too.
export const DISCHARGE_PLAN_MAX:number;
export const DISCHARGE_MEDICINES_MAX:number;
export function plannedDischarge(rows:readonly (readonly [string,string|null|undefined])[]):string;
export type DischargePlanParts={summaryLabel:string;summary?:string;conditionLabel:string;condition:string;followLabel:string;follow?:string};
export function leftWords(lang:"en"|"fr",length:number,max:number):string;
export function tooLong(lang:"en"|"fr",label:string,text:string|null|undefined,max:number):string;
export function linesTooLong(lang:"en"|"fr",label:string,text:string|null|undefined,maxLines:number,maxEach:number):string;
export function dischargePlan(parts:DischargePlanParts):string;
export function dischargeSummaryRoom(parts:DischargePlanParts):number;
