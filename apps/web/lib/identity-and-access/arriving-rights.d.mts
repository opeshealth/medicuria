/** Types of arriving-rights.mjs. */
export declare const ARRIVING:"workforce_grant_not_current";
export declare function askWithArrivingRights(url:string|URL,init:()=>RequestInit,seams?:{ask?:typeof fetch;sleep?:(ms:number)=>Promise<void>}):Promise<Response>;
