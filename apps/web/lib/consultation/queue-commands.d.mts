// The doctor's queue: call, start, finish, send on. A repeated send keeps its command number, so nothing happens twice.
// Types only: the code and the reasons are in queue-commands.mjs; a change there is made here too.
export type QueueAction="CALL"|"NO_ANSWER"|"START"|"COMPLETE"|"REMOVE"|"SENT_IN"|"TAKE_OVER"|"SEND_TO"|"RETURN";
export type QueueCommand={entryId:string;body:{action:QueueAction;expectedRevision:number;commandId:string;reason?:string;pointId?:string;seenCriticalResults?:string[]}};
export type QueueReceipt={entryId:string;state:string;revision:number;encounterId:string|null;replay:boolean};
export type QueueOutcome={kind:"done";receipt:QueueReceipt}|{kind:"stale"}|{kind:"refused";status:number;code:string|null}|{kind:"unreachable"};
export type QueueReply={status:number;json():Promise<unknown>};
export function queueCommand(entry:{entryId:string;revision:number},action:QueueAction,commandId:string,reason?:string,pointId?:string,seen?:readonly string[]):QueueCommand;
export function sameCommand(command:QueueCommand|null|undefined,entry:{entryId:string;revision:number},action:QueueAction,reason?:string,pointId?:string):boolean;
export function sendQueueCommand(command:QueueCommand,post:(body:QueueCommand["body"])=>Promise<QueueReply>,options?:{attempts?:number}):Promise<QueueOutcome>;
export type RowAction="call"|"start"|"resume"|"with-other"|null;
export function rowAction(entry:{state:string;startedBy?:string|null},me:string|null|undefined):RowAction;
export type QueueRefusal=""|"noReply"|"session"|"denied"|"gone"|"taken"|"changed"|"refused";
export function refusalReason(outcome:QueueOutcome,after:{state:string;startedBy?:string|null}|null|undefined,me:string|null|undefined):QueueRefusal;
export type QueueChange={added:number;emergencies:number;removed:number;moved:boolean};
export function holdQueueRows<E extends {entryId:string;emergency?:boolean}>(shown:readonly (E&{gone?:boolean})[],fresh:readonly E[],belongs?:(entry:E)=>boolean):{rows:(E&{gone?:boolean})[];change:QueueChange|null};
export type QueueWait={kind:"waiting";minutes:number|null}|{kind:"since";at:string|null};
export function queueWait(entry:{state:string;queuedAt?:string|null;startedAt?:string|null;waitedMinutes?:number|null},nowMs:number):QueueWait;
export function waitWords(minutes:number):string;
export function focusAfterAction(before:readonly {entryId:string}[],entryId:string,after:readonly {entryId:string;gone?:boolean}[]):string|null;
export type OwnConsultation={entryId:string;patientId:string;encounterId:string;hasTriage:boolean;startedAt:string|null;pointNameEn:string;pointNameFr:string};
export function ownConsultations(body:unknown):OwnConsultation[]|null;
export function ticketForVisit(own:readonly OwnConsultation[]|null|undefined,patient:string,encounter:string):OwnConsultation|null;
