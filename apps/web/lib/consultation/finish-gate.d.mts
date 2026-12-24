export type GateRead={status:number;body:unknown};
export type GatePart="lab"|"imaging"|"critical";
export type CriticalRow={resultId:string;words:string};
export type FinishGate={phase:"ready"|"failed";unread:GatePart[];tests:number;critical:CriticalRow[]};
export function finishGate(reads:{lab:GateRead;imaging:GateRead;critical:GateRead},patient:string,encounter:string):FinishGate;
export function criticalOpenFor(read:GateRead,patient:string):CriticalRow[]|null;
export function seenResults(critical:readonly CriticalRow[]|null|undefined):string[];
