// Takes expired batches out of stock, one recorded movement for each.
// Types only: the code and the reasons are in expired-stock.mjs; a change there is made here too.
type Row=Record<string,unknown>;
export type Command=[route:string,body:Record<string,unknown>];
export type SentAll={done:number;failed:{item:Row;error:string}[];/** The rest was not sent. */stopped:boolean};
export const MOVES_READ:number;
export const AT_ONCE:number;
export function isExpired(b:Row,today:string):boolean;
export function expiresSoon(day:unknown,today:string,/** The hospital's days of warning; null or absent: not read. */days?:number|null):boolean;
export function expiredLines(stock:Row[],moves:Row[],today:string):Row[];
export function roomFor(moves:Row[]):number;
export function expiredToApprove(moves:Row[],stock:Row[],today:string,me:string|null):Row[];
export function sendEach(post:(route:string,body:Row)=>Promise<{ok:boolean;error:string}>,items:Row[],commandOf:(item:Row)=>Command,onStep?:(sent:number)=>void):Promise<SentAll>;
export function removalOf(b:Row,reasonCode:string,source:string):Command;
export function waitingForWitness(moves:Row[]):Row[];
export function approvalOf(m:Row):Command;
