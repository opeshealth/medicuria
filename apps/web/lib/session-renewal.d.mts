// Renews, locks and ends a staff session together with the sign-in service.
// Types only: the code and the reasons are in session-renewal.mjs; a change there is made here too.
export const RENEWAL_GRANT:string;
export const KEEP_SECONDS:number;
export type SessionClaims={iat?:unknown;sub?:unknown;sid?:unknown;jti?:unknown;exp?:unknown;session_end?:unknown}|null|undefined;
export function signinFault(where:string,found?:unknown,options?:{env?:Record<string,string|undefined>;log?:(line:string)=>void;now?:number}):void;
export function signinChannel(env?:Record<string,string|undefined>):{url:string;secret:string}|null;
export function renewToken(token:string,at:{tokenEndpoint:string;clientId:string;clientSecret:string;fetcher?:typeof fetch}):Promise<{state:"renewed";token:string}|{state:"ended"}|{state:"unavailable"}>;
export function sessionId(claims:SessionClaims):string|null;
export function sameSession(before:SessionClaims,after:SessionClaims):boolean;
export function secondsLeft(claims:SessionClaims,now?:number):number;
export function sessionTimes(claims:SessionClaims,now?:number):{expiresIn:number;endsIn:number|null};
export function markLocked(claims:SessionClaims,now?:number):void;
export function markUnlocked(claims:SessionClaims):void;
export function reportLock(claims:SessionClaims,at?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch}):Promise<boolean>;
export function sessionLocked(claims:SessionClaims,now?:number):boolean;
export function sessionRefused(token:string,at?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch;now?:()=>number;wait?:number}):Promise<boolean>;
export function reportSignOut(claims:SessionClaims,at?:{env?:Record<string,string|undefined>;fetcher?:typeof fetch}):Promise<boolean>;
