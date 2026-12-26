export function waitsForPayment(r:{stage?:string;emergency?:boolean;firstLook?:string|null;saidEmergency?:boolean;paymentCleared?:boolean|null}):boolean;
export function nextForTriage<R extends {stage?:string;paymentCleared?:boolean|null;arrivedAt:string;emergency?:boolean;firstLook?:string|null;saidEmergency?:boolean;safetyHold?:boolean;paused?:boolean}>(rows:readonly R[],today:string,dayOf:(iso:string)=>string|null|undefined):R|null;
/** Codes of the hospital's levels that count as an emergency, highest first. */
export function emergencyCodes(labels:readonly {code:string;labelEn:string}[]|null|undefined):string[];
/** Codes of the levels too low for abnormal readings. */
export function routineCodes(labels:readonly {code:string;labelEn:string}[]|null|undefined):string[];
/** Most urgent first, in the hospital's own order of priorities (highest first); who is treated already stands by the priority code, who has left comes last. */
export function byUrgency<R extends {arrivedAt:string;priorityCode:string|null;emergency?:boolean;firstLook?:string|null;saidEmergency?:boolean;manualEscalation?:boolean}>(rows:readonly R[],labels:readonly {code:string;en:string}[]|null|undefined,gone?:(row:R)=>boolean,treated?:(row:R)=>boolean):R[];
export function priorityWords(code:string|null|undefined,lang:string):string;
