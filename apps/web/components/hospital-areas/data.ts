"use client";
// Reads for the hospital areas screens. Every call goes through an existing same-origin proxy; the owning service decides what the
// signed-in person may see. A refusal is shown as "no access", any other failure as "could not load — Retry", never as an empty list.
import {useCallback,useEffect,useState} from "react";
import {call as hrCall} from "../../lib/hr/client";
import {readDisplay,type Area} from "../../lib/hospital-areas/areas.mjs";

export const AREAS_PATH="/api/operations/proxy/M29/hospital-areas";
export const SETTINGS_PATH="/api/operations/proxy/M29/hospital-areas/settings";
export type Read<T>={ok:true;data:T}|{ok:false;status:number;code:string};

export async function getJson<T>(path:string,signal?:AbortSignal):Promise<Read<T>>{
 if(typeof navigator!=="undefined"&&navigator.onLine===false)return {ok:false,status:0,code:"offline"};
 try{
  const res=await fetch(path,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal});
  const value=await res.json().catch(()=>null) as {code?:unknown;error?:unknown}|null;
  if(res.ok&&value&&typeof value==="object")return {ok:true,data:value as T};
  return {ok:false,status:res.ok?503:res.status,code:typeof value?.code==="string"?value.code:typeof value?.error==="string"?value.error:"request_failed"};
 }catch{return {ok:false,status:0,code:"unavailable"};}
}
/** 401 and 403 mean the person may not see this; anything else is a failed read. */
export const refused=(status:number)=>status===401||status===403;

/** The departments, wards and consultation points the hospital works with, each from the service that owns it. Null when a list could not be read. */
export type Option={id:string;label:string};
const lower=(v:unknown)=>String(v??"").toLowerCase();
export const readWards=async()=>{const r=await getJson<{wards?:{wardId?:unknown;name?:unknown;ward?:unknown}[]}>("/api/beds/proxy/occupancy");
 return r.ok&&Array.isArray(r.data.wards)?r.data.wards.map(w=>({id:lower(w.wardId),label:String(w.name||w.ward||"")})):null;};
export const readPoints=async(lang:"en"|"fr")=>{const r=await getJson<{points?:{pointId?:unknown;nameEn?:unknown;nameFr?:unknown;active?:unknown}[]}>("/api/clinical/triage/consultation/points");
 return r.ok&&Array.isArray(r.data.points)?r.data.points.map(p=>({id:lower(p.pointId),label:String((lang==="fr"?p.nameFr:p.nameEn)??"")})):null;};
export const readDepartments=async()=>{const r=await hrCall<{departments?:{id?:unknown;name?:unknown;code?:unknown}[]}>("GET","organisation");
 return r.ok&&Array.isArray(r.data.departments)?r.data.departments.map(d=>({id:lower(d.id),label:String(d.name||d.code||"")})):null;};


export type AreasState={phase:"loading"}|{phase:"failed"}|{phase:"ready";configured:boolean;areas:Area[]};
/** The active hospital areas of the signed-in facility. */
export function useHospitalAreas():{state:AreasState;reload:()=>void}{
 const [state,setState]=useState<AreasState>({phase:"loading"});
 const [tick,setTick]=useState(0);
 useEffect(()=>{
  const control=new AbortController();
  setState({phase:"loading"});
  void getJson<unknown>(AREAS_PATH,control.signal).then(r=>{
   if(control.signal.aborted)return;
   const value=r.ok?readDisplay(r.data):null;
   setState(value?{phase:"ready",...value}:{phase:"failed"});
  });
  return()=>control.abort();
 },[tick]);
 return {state,reload:useCallback(()=>setTick(n=>n+1),[])};
}

/** The consultation points the person is assigned to and the wards of their running nurse shifts. Unreadable parts are simply empty: this only orders the list. */
/** `reads` says which of the two lists this role may read at all (from the shell's work-area access), so a role without them makes no refused request. */
export function useMyPlaces(reads:{points:boolean;shifts:boolean}={points:true,shifts:true}):{pointIds:string[];wardIds:string[]}{
 const [mine,setMine]=useState<{pointIds:string[];wardIds:string[]}>({pointIds:[],wardIds:[]});
 useEffect(()=>{
  const control=new AbortController();
  void Promise.all([
   reads.points?getJson<{points?:{pointId?:unknown;mine?:unknown}[]}>("/api/clinical/triage/consultation/points",control.signal):Promise.resolve({ok:false as const,status:403,code:"not_permitted"}),
   reads.shifts?getJson<{assignments?:{wardId?:unknown}[]}>("/api/beds/proxy/my-shift-assignments",control.signal):Promise.resolve({ok:false as const,status:403,code:"not_permitted"})
  ]).then(([points,shifts])=>{
   if(control.signal.aborted)return;
   const pointIds=points.ok&&Array.isArray(points.data.points)?points.data.points.filter(p=>p&&p.mine===true&&typeof p.pointId==="string").map(p=>String(p.pointId).toLowerCase()):[];
   const wardIds=shifts.ok&&Array.isArray(shifts.data.assignments)?shifts.data.assignments.filter(s=>s&&typeof s.wardId==="string").map(s=>String(s.wardId).toLowerCase()):[];
   setMine({pointIds,wardIds});
  });
  return()=>control.abort();
 // eslint-disable-next-line react-hooks/exhaustive-deps
 },[reads.points,reads.shifts]);
 return mine;
}
