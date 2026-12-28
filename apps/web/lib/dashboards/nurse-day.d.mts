// Triage figures of one hospital day for the nurse's report.
// Types only: the code and the reasons are in nurse-day.mjs; a change there is made here too.
export function inDayCount(rows:readonly {caseId:string;arrivedAt?:string|null}[],from:string,to:string):number|null;
export function priorityCounts(rows:readonly {priorityCode?:string|null;emergency?:boolean}[],labels:readonly {code:string;labelEn:string;labelFr:string}[],lang:"en"|"fr"):[string,number][];
export function notGivenCounts(byOutcome:unknown):["REFUSED"|"OMITTED"|"HELD",number][];
