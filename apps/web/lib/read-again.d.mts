// Asks once more when a read got no answer. Never for a command.
// Types only: the code and the reasons are in read-again.mjs; a change there is made here too.
export function readTwice<T extends {status:number}>(read:()=>Promise<T>,options?:{wait?:number;stopped?:()=>boolean;again?:(first:T)=>boolean}):Promise<T>;
export function noteRepeated():void;
export function isRefresh():boolean;
export function asRefresh<T>(run:()=>T):T;
export function readAgain<T>(ask:()=>Promise<T>,late:(error:unknown)=>boolean,options?:{wait?:number;stopped?:()=>boolean}):Promise<T>;
export function unanswered(r:unknown):boolean;
export function fetchTwice(url:string,init?:RequestInit):Promise<{status:number;body:unknown;error?:unknown}>;
