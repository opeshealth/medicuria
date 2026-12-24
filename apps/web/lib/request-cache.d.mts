// Joins equal reads of the browser and keeps answers for a short time. Cleared when the person changes.
// Types only: the code and the reasons are in request-cache.mjs; a change there is made here too.
export declare const DEFAULT_TTL_MS:number;
export type CachedJson={status:number;body:unknown};
export type GetOptions={signal?:AbortSignal;ttlMs?:number;fresh?:boolean;/** Share only with callers of the same instant, never with a read already on the way. */sameMoment?:boolean};
export type RequestCache={getJson:(url:string,options?:GetOptions)=>Promise<CachedJson>;invalidate:(...prefixes:string[])=>void;clear:()=>void;setScope:(scope:string)=>void;size:()=>number};
export declare function createRequestCache(options?:{fetcher?:(url:string,signal:AbortSignal)=>Promise<Response>;now?:()=>number;maxEntries?:number;online?:()=>boolean}):RequestCache;
export declare const cachedGetJson:RequestCache["getJson"];
export declare const invalidateRequests:RequestCache["invalidate"];
export declare const clearRequestCache:RequestCache["clear"];
export declare const setRequestCacheScope:RequestCache["setScope"];
