import {uuidV4} from "../../../lib/uuid";
import type {ActResult,Both,ListResult,Phase} from "./types";

const CSRF="__Host-synq_ops_csrf=";
function csrf():string{
 if(typeof document==="undefined")return "";
 const v=document.cookie.split("; ").find(x=>x.startsWith(CSRF));
 return v?decodeURIComponent(v.slice(CSRF.length)):"";
}
export const newKey=():string=>uuidV4();
export type Http<T>={ok:true;status:number;data:T}|{ok:false;status:number;error:string};

/** Same-origin call to a BFF proxy. A POST carries the caller's idempotency key and the double-submit header. */
export async function http<T>(method:"GET"|"POST",url:string,opts?:{body?:unknown;key?:string;signal?:AbortSignal}):Promise<Http<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,error:"offline"};
 const headers:Record<string,string>={Accept:"application/json"};
 if(method==="POST"){headers["Content-Type"]="application/json";headers["Idempotency-Key"]=opts?.key??newKey();headers["x-synq-ops-csrf"]=csrf();}
 try{
  const res=await fetch(url,{method,headers,credentials:"same-origin",cache:"no-store",signal:opts?.signal,body:method==="POST"?JSON.stringify(opts?.body??{}):undefined});
  let body:unknown=null;
  try{body=await res.json();}catch{body=null;}
  if(res.ok)return {ok:true,status:res.status,data:body as T};
  const b=body as {error?:unknown;code?:unknown}|null;
  return {ok:false,status:res.status,error:typeof b?.code==="string"?b.code:typeof b?.error==="string"?b.error:"request_failed"};
 }catch(e){
  if((e as Error)?.name==="AbortError")return {ok:false,status:0,error:"aborted"};
  return {ok:false,status:0,error:"unavailable"};
 }
}
export function phaseOf(status:number,error:string):Phase{
 if(status===401)return "login";
 if(status===403||status===404)return "denied";
 if(status===503&&/not_authorized|not_enabled|gate/.test(error))return "off";
 return "unavailable";
}
export const failed=(r:{status:number;error:string}):ListResult=>({ok:false,phase:phaseOf(r.status,r.error)});
/** The rows of a list answer: a bare array or an object holding one list; null when the body is not a list. */
export function itemsOf(body:unknown):Record<string,unknown>[]|null{
 if(Array.isArray(body))return body as Record<string,unknown>[];
 if(!body||typeof body!=="object")return null;
 const o=body as Record<string,unknown>;
 for(const k of ["items","rows","content","results","data"])if(Array.isArray(o[k]))return o[k] as Record<string,unknown>[];
 return null;
}
export const str=(v:unknown):string=>typeof v==="string"?v:typeof v==="number"||typeof v==="boolean"?String(v):"";
export const day=(v:unknown):string=>{const s=str(v);return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):"";};
export const hhmm=(v:unknown):string=>{const s=str(v);const m=/T(\d{2}:\d{2})/.exec(s);return m?m[1]:"";};
export const codeWords=(v:unknown):string=>str(v).replace(/_/g," ").toLowerCase().replace(/^./,c=>c.toUpperCase());
export const short=(v:unknown):string=>str(v).slice(0,8).toUpperCase();

/** What a failed step says to the person. The code is the service's own; nothing is invented. */
export function refusal(error:string,lang:"en"|"fr"):string{
 const known:Record<string,Both>={
  offline:["You are offline. Nothing was sent.","Hors connexion. Rien n'a Ã©tÃ© envoyÃ©."],
  unavailable:["The service did not answer. Try again.","Le service n'a pas rÃ©pondu. RÃ©essayez."],
  forbidden:["Your job does not include this step.","Votre fonction ne comprend pas cette Ã©tape."],
  stale_version:["This record changed meanwhile. It was read again; check it and try again.","Cet enregistrement a changÃ©. Il a Ã©tÃ© relu ; vÃ©rifiez puis rÃ©essayez."],
  different_person_required:["A different person must do this step.","Une autre personne doit faire cette Ã©tape."],
  second_person_required:["A different person must do this step.","Une autre personne doit faire cette Ã©tape."],
 };
 const k=known[error];
 return k?k[lang==="fr"?1:0]:(lang==="fr"?"RefusÃ© par le service : ":"Refused by the service: ")+error;
}
export const fail=(r:{status:number;error:string}):ActResult=>({ok:false,status:r.status,error:r.status===403?"forbidden":r.error});

