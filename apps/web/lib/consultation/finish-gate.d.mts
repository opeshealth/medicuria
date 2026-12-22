export type GateRead={status:number;body:unknown};
export type GatePart="lab"|"imaging"|"critical";
export type FinishGate={phase:"ready"|"failed";unread:GatePart[];tests:number;criticalOpen:number};
export function finishGate(reads:{lab:GateRead;imaging:GateRead;critical:GateRead},patient:string,encounter:string):FinishGate;
