export function waitsForPayment(r:{stage?:string;emergency?:boolean;firstLook?:string|null;paymentCleared?:boolean|null}):boolean;
export function nextForTriage<R extends {stage?:string;paymentCleared?:boolean|null;arrivedAt:string;emergency?:boolean;firstLook?:string|null;safetyHold?:boolean;paused?:boolean}>(rows:readonly R[],today:string,dayOf:(iso:string)=>string|null|undefined):R|null;
export function priorityWords(code:string|null|undefined,lang:string):string;
