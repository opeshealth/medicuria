// The usual range of a vital sign for the patient's age. It warns and never blocks.
// Types only: the code and the reasons are in vital-range.mjs; a change there is made here too.
export type VitalId="t"|"sys"|"dia"|"hr"|"rr"|"o2";
export type GlucoseUnit="MMOL_L"|"G_L"|"MG_DL";
export function ageInMonths(who:{age?:number|null;dob?:string|null}|null|undefined,now?:Date):number|null;
export function usualRange(id:string,months:number|null,lines?:readonly string[]):readonly [number,number]|null;
export function judgeVitals(form:Record<string,string>,months:number|null,lines?:readonly string[],pregnant?:boolean):{outside:VitalId[];unset:VitalId[];notMade?:VitalId[]};
export const NOT_FOR_PREGNANCY:Readonly<{en:string;fr:string}>;
export const PREGNANT_ROUTINE:Readonly<{en:string;fr:string}>;
export const NO_RANGE:Readonly<{en:string;fr:string}>;
export const GLUCOSE_UNITS:Readonly<Record<GlucoseUnit,{word:string;per:number}>>;
export function glucoseToMmol(value:string,unit:GlucoseUnit):string;
