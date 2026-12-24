/**
 * Same-origin GET de-duplication and a short memory cache for the browser.
 *
 * Why: a role home asks for the same patient details (name, bed, allergy flags) from several panels at once, and again on every quick revisit.
 * Identical GETs that are already on the way share one request; a successful JSON answer is reused for a short time.
 *
 * Rules (patient safety and privacy):
 * - Only GET, only status 200 with a JSON body is kept. Errors, refusals (401/403/404), offline and network failures are never cached.
 * - Everything lives in this page's memory only (no storage, no service worker), under one scope: the signed-in user, facility and session.
 *   A different scope empties the cache before anything is read, so one user never sees another's answers.
 * - ttlMs 0 means "share the in-flight request only": use it for safety data that must never be stale (for example allergy flags).
 * - sameMoment true is stricter still: a read is shared only with the panels that ask in the same instant (one drawing of the page). A read that
 *   was already on the way is not joined, so a refresh after a save never receives an answer that was asked for before the save.
 * - After a write that changes patient data, call invalidate(prefix) (or clear()); a full sign-out reloads the page, which drops the memory.
 *
 * Usage:
 *   import {cachedGetJson,setRequestCacheScope,invalidateRequests} from "../lib/request-cache.mjs";
 *   setRequestCacheScope(user+"|"+facility+"|"+scopeKey);
 *   const {status,body}=await cachedGetJson("/api/registry/proxy/read/"+id,{signal,ttlMs:30_000});
 *   const fresh=await cachedGetJson(url,{signal,fresh:true}); // user pressed Refresh: skip the memory, still share an identical in-flight read
 */
import {rememberPatientNumbers} from "./registry/patient-number.mjs";
export const DEFAULT_TTL_MS=30_000;

const defaultFetch=(url,signal)=>fetch(url,{headers:{Accept:"application/json"},cache:"no-store",credentials:"same-origin",redirect:"error",signal});

/** Makes one cache. getJson never throws, invalidate forgets addresses after a write, and setScope empties it for another user or session. */
export function createRequestCache({fetcher=defaultFetch,now=Date.now,maxEntries=500,online=()=>typeof navigator==="undefined"||navigator.onLine!==false}={}){
 let scope="";
 const stored=new Map(); // url -> {body,expiresAt}
 const inflight=new Map(); // url -> {promise,controller,waiting,generation}
 let generation=0;

 const abortError=()=>{const e=new Error("aborted");e.name="AbortError";return e;};
 const prune=()=>{const t=now();for(const [k,v] of stored)if(v.expiresAt<=t)stored.delete(k);while(stored.size>maxEntries)stored.delete(stored.keys().next().value);};

 function load(url){
  const controller=new AbortController(),gen=generation;
  const entry={controller,waiting:0,generation:gen,stale:false,young:true,promise:null};
  // The panels of one page start their reads in one go, before any microtask runs: after that this read counts as an older one.
  queueMicrotask(()=>{entry.young=false;});
  entry.promise=(async()=>{
   try{
    const res=await fetcher(url,controller.signal);
    if(!res.ok)return {status:res.status,body:null,ok:false};
    try{const body=await res.json();rememberPatientNumbers(body);return {status:res.status,body,ok:res.status===200};}catch{return {status:0,body:null,ok:false};}
   }catch{return {status:0,body:null,ok:false};}
   finally{if(inflight.get(url)===entry)inflight.delete(url);}
  })();
  inflight.set(url,entry);
  return entry;
 }

 /** One bounded GET. Never throws; offline, network and parse failures are status 0. An aborted caller gets status 0 and never stops other waiters. */
 async function getJson(url,{signal,ttlMs=DEFAULT_TTL_MS,fresh=false,sameMoment=false}={}){
  if(!online())return {status:0,body:null};
  if(signal?.aborted)return {status:0,body:null};
  if(!fresh&&ttlMs>0){
   const hit=stored.get(url);
   if(hit&&hit.expiresAt>now())return {status:200,body:hit.body};
  }
  let entry=inflight.get(url);
  if(!entry||entry.stale||entry.generation!==generation||(sameMoment&&!entry.young))entry=load(url);
  entry.waiting++;
  let release;
  const aborted=new Promise(resolve=>{
   if(!signal)return;
   release=()=>resolve(null);
   signal.addEventListener("abort",release,{once:true});
  });
  try{
   const result=await Promise.race([entry.promise,aborted]);
   if(result===null)return {status:0,body:null};
   // Keep only answers that belong to the current scope and were not invalidated while they were on the way.
   if(result.ok&&ttlMs>0&&!entry.stale&&entry.generation===generation){prune();stored.set(url,{body:result.body,expiresAt:now()+ttlMs});}
   return {status:result.status,body:result.body};
  }finally{
   if(release)signal.removeEventListener("abort",release);
   entry.waiting--;
   // Nobody waits for it any more: stop it, also when a newer read of the same address has already taken its place.
   if(entry.waiting<=0&&signal?.aborted){entry.controller.abort(abortError());if(inflight.get(url)===entry)inflight.delete(url);}
  }
 }

 /** Forget stored answers (and detach in-flight ones) whose URL starts with any prefix; no prefix forgets everything. */
 function invalidate(...prefixes){
  const match=prefixes.length?k=>prefixes.some(p=>k.startsWith(p)):()=>true;
  for(const k of [...stored.keys()])if(match(k))stored.delete(k);
  for(const [k,entry] of [...inflight])if(match(k)){entry.stale=true;inflight.delete(k);}
  if(!prefixes.length)generation++;
 }
 function clear(){stored.clear();inflight.clear();generation++;}
 /** Sets the owner of the cache. A new user, facility or session empties it first. */
 function setScope(next){const value=String(next??"");if(value!==scope){scope=value;clear();}}
 return Object.freeze({getJson,invalidate,clear,setScope,size:()=>stored.size});
}

const shared=createRequestCache();
export const cachedGetJson=shared.getJson;
export const invalidateRequests=shared.invalidate;
export const clearRequestCache=shared.clear;
export const setRequestCacheScope=shared.setScope;
