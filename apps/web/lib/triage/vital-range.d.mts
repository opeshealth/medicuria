export type VitalId="t"|"sys"|"dia"|"hr"|"rr"|"o2";
export type GlucoseUnit="MMOL_L"|"G_L"|"MG_DL";
export function ageInMonths(who:{age?:number|null;dob?:string|null}|null|undefined,now?:Date):number|null;
export function usualRange(id:string,months:number|null,lines?:readonly string[]):readonly [number,number]|null;
export function judgeVitals(form:Record<string,string>,months:number|null,lines?:readonly string[]):{outside:VitalId[];unset:VitalId[]};
export const NO_RANGE:Readonly<{en:string;fr:string}>;
export const GLUCOSE_UNITS:Readonly<Record<GlucoseUnit,{word:string;per:number}>>;
export function glucoseToMmol(value:string,unit:GlucoseUnit):string;
