// Which steps of a consultation are saved, and whether it can be finished.
// Types only: the code and the reasons are in consultation-progress.mjs; a change there is made here too.
export type CountedStep="vitals"|"note"|"dx"|"rx"|"lab"|"img";
export type StepState="saved"|"todo"|null;
export const COUNTED_STEPS:readonly CountedStep[];
export function sameId(a:unknown,b:unknown):boolean;
export function countForVisit(rows:readonly object[]|null|undefined,encounterId:string,key?:string):number|null;
export function stepState(step:string,counts:Partial<Record<CountedStep,number|null>>,savedHere?:ReadonlySet<string>):StepState;
export function progressSummary(states:readonly StepState[]):{saved:number;known:number};
export type FinishTicket={kind:"unreadable"}|{kind:"gone"}|{kind:"not-started";state:string|null}|{kind:"ready";entryId:string;revision:number};
export function ticketToFinish(body:unknown,entryId:string):FinishTicket;
export function finishConfirmed(ticket:{entryId:string;revision:number},receipt:unknown):boolean;
export function finishConfirmation(lang:"en"|"fr",where:"chart"|"queue",critical?:readonly {resultId:string;words:string}[]|null):{title:string;message:string;warns:boolean;confirmLabel:string};
