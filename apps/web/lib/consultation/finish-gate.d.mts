// Open tests and critical results to show before a consultation is finished. It warns; the doctor decides.
// Types only: the code and the reasons are in finish-gate.mjs; a change there is made here too.
export type GateRead={status:number;body:unknown};
export type GatePart="lab"|"imaging"|"critical"|"imagingCritical";
export type CriticalRow={resultId:string;words:string};
export type FinishGate={phase:"ready"|"failed";unread:GatePart[];tests:number;critical:CriticalRow[]};
export function finishGate(reads:{lab:GateRead;imaging:GateRead;critical:GateRead;imagingCritical:GateRead},patient:string,encounter:string):FinishGate;
export function criticalOpenFor(read:GateRead,patient:string):CriticalRow[]|null;
export function imagingCriticalFor(read:GateRead,patient:string):CriticalRow[]|null;
export function seenResults(critical:readonly CriticalRow[]|null|undefined):string[];
