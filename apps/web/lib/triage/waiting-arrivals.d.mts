// Patients who arrived and have no triage case yet.
// Types only: the code and the reasons are in waiting-arrivals.mjs; a change there is made here too.
export type WaitingArrival={arrivalId:string;caseId:string;patientId:string;queueNumber:number|null;arrivedAt:string;pointId:string|null;said:{en:string|null;fr:string|null};/** The consultation fee is asked before triage and is not paid yet. */owes?:boolean;/** Reception sent the patient as an emergency. */saidEmergency?:boolean};
export type OpenedArrival={kind:"opened";caseId:string}|{kind:"signIn"|"denied"|"missing"|"refused"|"failed"};
export const ARRIVALS_URL:string;
export const QUEUE_URL:string;
export function caseIdOf(arrivalId:string):string;
export function commandIdOf(arrivalId:string):string;
export function parseWaitingArrivals(body:unknown):{rows:WaitingArrival[];hidden:number}|null;
export function saidAtReception(arrivals:readonly unknown[],caseId:string):{en:string|null;fr:string|null};
export function saidEmergencyIn(arrivals:readonly unknown[]|null|undefined,caseId:string):boolean;
/** "G-001" as reception writes it; null without a ticket of today. */
export function ticketOf(arrivals:readonly unknown[]|null|undefined,caseId:string):string|null;
/** The arrival at reception when it is known, else the time of the case. */
export function cameAt(arrivals:readonly unknown[]|null|undefined,row:{caseId:string;arrivedAt:string}):string;
type Urgency={emergency?:boolean;firstLook?:string|null;saidEmergency?:boolean};
/** For the colour, the order and the counts only, never for calling or starting. */
export function showsEmergency(row:Urgency):boolean;
export function emergencyFirst<R extends Urgency>(rows:readonly R[]):R[];
export function withoutQueued(waiting:WaitingArrival[],queue:readonly {patientId:string;caseId?:string;arrivedAt?:string;updatedAt?:string}[]|null|undefined):WaitingArrival[];
/** Whether a case of the queue belongs to this arrival, not to an earlier visit left open. */
export function sameComing(row:{caseId?:string;arrivedAt?:string;updatedAt?:string}|null|undefined,waiting:WaitingArrival):boolean;
export function mergeByArrival<A extends {arrivedAt:string},B extends {arrivedAt:string}>(queue:readonly A[],waiting:readonly B[]):(A|B)[];
export function openWaitingArrival(waiting:WaitingArrival,options?:{fetcher?:typeof fetch;headers?:Record<string,string>}):Promise<OpenedArrival>;
type Words=Readonly<Record<"state"|"signIn"|"denied"|"missing"|"refused"|"failed"|"unread"|"hidden"|"none",string>>;
export const WAITING_TEXT:Readonly<Record<"en"|"fr",Words>>;
