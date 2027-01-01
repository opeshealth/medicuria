// <total-nurse-3> Types of carry-out.mjs.
export type VitalCode={id:"t"|"sys"|"dia"|"hr"|"rr"|"o2";label:"temp"|"sys"|"dia"|"hr"|"rr"|"o2";code:string;unit:string;min:number;max:number};
export const VITAL_CODES:readonly VitalCode[];
export type VitalsForm={t:string;sys:string;dia:string;hr:string;rr:string;o2:string;pain:string;oxygen:string;avpu:string;wt:string;com:string};
export function newsReadings(f:Partial<VitalsForm>):{code:string;value:string}[];
export function newsOf(f:Partial<VitalsForm>):{total:number;band:string;extreme:boolean;response:"emergency"|"urgent"|"ward"|"routine";points:Record<string,number>;outside:string[]}|null;
export function checkVitals(f:VitalsForm,t:Record<string,string>):string;
export function vitalsEntries(f:VitalsForm,who?:{age?:number|null;pregnant?:boolean}|null):{entries:import("../observations/vital-set.mjs").VitalSetEntry[];source:string};
export function againSteps(text:string,rationale:string,readings?:Record<string,string>[],sendTo?:string,declined?:{text:string;rationale:string}[]):{action:string;extra?:Record<string,unknown>}[];
export const WHY_NOT:readonly {code:string;en:string;fr:string}[];
export type HandoverNote={patientId:string;s:string;b:string;a:string;r:string;td:string;pd:string;lvText:string};
/** Who receives: the next shift of a ward (receiverWard, V1642) or one named person (receiver). */
export function handoverReceiver(common:{receiver?:string;receiverWard?:string}):{receiverId:string}|{receiverWardId:string};
export function handoverBody(note:HandoverNote,common:{receiver:string;receiverWard?:string;shift:string;general:string},w:Record<string,string>):
 {ok:true;body:{patientId:string;receiverId?:string;receiverWardId?:string;situation:string;background:string;assessment:string;recommendation:string}}|{ok:false;field:string;words:string};
