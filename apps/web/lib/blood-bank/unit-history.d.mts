// The history of a blood bag and of a blood request.
// Types only: the code and the reasons are in unit-history.mjs; a change there is made here too.
type Bi={en:string;fr:string};
export type HistoryLine={at:string|null;by?:string|Bi;what:Bi;note?:string};
export const UNIT_STEP:Record<string,Bi>;
export function unitLog(trace:readonly {action:string;actorId:string;occurredAt:string}[],nameOf:(id:string|null|undefined)=>string|Bi):HistoryLine[];
export function requestLog(request:{status:string;createdAt?:string|null;requestedBy?:string|null;decidedAt?:string|null;decidedBy?:string|null;refusalReason?:string|null},nameOf:(id:string|null|undefined)=>string|Bi,between?:readonly HistoryLine[]):HistoryLine[];
