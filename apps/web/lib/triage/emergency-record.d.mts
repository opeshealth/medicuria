// The next step and the orders shown for an emergency patient.
// Types only: the code and the reasons are in emergency-record.mjs; a change there is made here too.
export const BEING_TRIAGED:readonly string[];
export const WAITS_DOCTOR:readonly string[];
export type TriageStepName="firstLook"|"enqueue"|"call"|"start"|"continue"|"held"|"none";
export function triageStepOf(row:{stage:string;firstLook?:string|null;emergency?:boolean;safetyHold:boolean;paused:boolean}):{step:TriageStepName;screen:"queue"|"assess"}|null;
export function stepWords(step:TriageStepName,lang:"en"|"fr"):string;
export type OrdersRead<R>={state:"ready"|"denied"|"signIn"|"failed";rows:R[];missing:{kind:string;reason:string}[]};
export function readOrders<R>(status:number,body:unknown,parse:(body:unknown)=>R[]|null):OrdersRead<R>;
export function ordersGap(read:OrdersRead<unknown>|null,lang:"en"|"fr"):{title:string;why:string}|null;
