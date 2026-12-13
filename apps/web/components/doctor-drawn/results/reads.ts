/**
 * Small read helpers shared by the drawn results inbox and orders page: same-origin JSON GET (never builds scope; the services re-authorise),
 * the read phase from an HTTP status, plain field readers that accept the camelCase and snake_case shapes the services answer, a bounded
 * parallel map so a long list never floods a service, and the patient's allergy line (the same read as the consultation's patient bar).
 */
import {allergyCall} from "../../../lib/allergies/client";
import type {Phase} from "./kit";

export const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const str=(v:unknown)=>typeof v==="string"?v:"";
export const obj=(v:unknown)=>(v&&typeof v==="object"&&!Array.isArray(v)?v:{}) as Record<string,unknown>;
/** The first string of the given keys (camelCase and snake_case answers). */
export const pick=(o:Record<string,unknown>,...keys:string[])=>{for(const k of keys){const v=o[k];if(typeof v==="string"&&v)return v;}return "";};
export const id=(o:Record<string,unknown>,...keys:string[])=>{const v=pick(o,...keys);return UUID.test(v)?v.toLowerCase():"";};
export const list=(v:unknown,keys:string[])=>{if(Array.isArray(v))return v.map(obj);const o=obj(v);for(const k of keys)if(Array.isArray(o[k]))return (o[k] as unknown[]).map(obj);return null;};
export const time=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))?v:null;
export const same=(a:string|null|undefined,b:string|null|undefined)=>!!a&&!!b&&a.toLowerCase()===b.toLowerCase();

export type Got={status:number;body:unknown};
export async function getJson(url:string,signal?:AbortSignal):Promise<Got>{
 try{const r=await fetch(url,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal});let body:unknown=null;try{body=await r.json();}catch{}return {status:r.status,body};}
 catch{return {status:0,body:null};}
}
/** ready when the read answered 200 with the documented list; denied for 403/404; login for 401; otherwise failed. */
export function phaseOf(g:Got,rows:unknown[]|null):Phase{
 if(g.status===401)return "login";
 if(g.status===403||g.status===404)return "denied";
 if(g.status===503&&str(obj(g.body).code||obj(g.body).error)==="module_not_authorized")return "denied";
 return g.status===200&&rows?"ready":"failed";
}
/** Map with at most `n` reads in flight. */
export async function limited<T,R>(items:T[],n:number,fn:(x:T)=>Promise<R>):Promise<R[]>{
 const out:R[]=new Array(items.length);let i=0;
 await Promise.all(Array.from({length:Math.min(n,items.length)},async()=>{while(i<items.length){const k=i++;out[k]=await fn(items[k]);}}));
 return out;
}
export type AllergyLine={state:"ok";items:string[]}|{state:"none"}|{state:"unassessed"}|{state:"failed"};
/** Active allergies (not refuted or entered in error); "no known allergy" only when the record says so. */
export async function readAllergies(patient:string):Promise<AllergyLine>{
 const r=await allergyCall<{assessmentState?:string;entries?:{substance?:{display?:string;text?:string};clinicalStatus?:string;verificationStatus?:string;reaction?:{manifestation?:{text?:string}[]}[]}[]}>("GET","summary/"+patient);
 if(!r.ok||!r.data||typeof r.data.assessmentState!=="string")return {state:"failed"};
 const items=(r.data.entries??[]).filter(e=>e.clinicalStatus==="active"&&e.verificationStatus!=="refuted"&&e.verificationStatus!=="entered-in-error")
  .map(e=>{const name=e.substance?.display||e.substance?.text||"—";const how=e.reaction?.[0]?.manifestation?.[0]?.text;return how?name+" — "+how:name;});
 if(items.length)return {state:"ok",items};
 return r.data.assessmentState==="NO_KNOWN_ALLERGIES"?{state:"none"}:{state:"unassessed"};
}
