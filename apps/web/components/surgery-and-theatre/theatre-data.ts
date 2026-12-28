"use client";
/**
 * Reads of the drawn theatre pages (13-theatre.html), the same M14 endpoints M14Workbench uses, through the operations proxy:
 * GET config, GET cases, GET cases/{id}. Nothing is pre-filled. M14 is a gated module: when it is not switched on the service refuses and the
 * phase says "dark". Roles, the case stage words and the case address are here so every drawn theatre page agrees.
 */
import {useCallback,useEffect,useMemo,useState} from "react";
import {useAutoRefresh} from "../../lib/app-shell/auto-refresh";
import {readTwice} from "../../lib/read-again.mjs";
import {theatreCases,type CaseRow,type ConfigRow,type Details} from "../../lib/surgery-and-theatre/theatre-workflow";

export type TheatreRole="nurse"|"surgeon"|"anaesthetist"|"recovery"|"cssd"|"manager";
export const THEATRE_ROLES:TheatreRole[]=["nurse","surgeon","anaesthetist","recovery","cssd","manager"];
/** Role menu profile (role-nav.json) to the drawn theatre role. R22R recovery nurse and R22S sterilisation technician have their own profiles (18 Dec 2026). */
export function theatreRoleFor(profile:string|null|undefined,fallback:TheatreRole="nurse"):TheatreRole{
 if(profile==="R22R")return "recovery";
 if(profile==="R22S")return "cssd";
 switch((profile??"").slice(0,3)){
  case "R20": return "surgeon";
  case "R21": return "anaesthetist";
  case "R22": return "nurse";
  case "R07": return "manager";
  default: return fallback;
 }
}

const base="/api/operations/proxy/M14/";
export type Phase="loading"|"ready"|"dark"|"denied"|"unauth"|"unavailable";
export const OPEN_STATES=["PROPOSED","BOOKED","PRE_OP_VERIFIED","IN_PROCEDURE","RECOVERY"];
export const URGENCY=["EMERGENCY","URGENT","ELECTIVE"];

const READ_TIMEOUT_MS=20000;
/** One theatre read, asked once more when the service gave no answer: the first call after a quiet night is slow. Never for a save. A module that is
 *  switched off has answered, so it is not asked again. */
export async function fetchTwice(send:()=>Promise<Response>,signal?:AbortSignal):Promise<Response>{
 let off=false,failed:unknown=null;
 const last=await readTwice(async()=>{
  try{
   const res=await send();
   off=res.status===503&&typeof res.clone==="function"&&/module|not_authori|disabled/i.test(await res.clone().text().catch(()=>""));
   return {status:res.status,res};
  }catch(e){failed=e;return {status:0,res:null};}
 },{stopped:()=>off||signal?.aborted===true});
 if(!last.res)throw failed;
 return last.res;
}
export async function get<T>(path:string,signal?:AbortSignal):Promise<{ok:true;data:T}|{ok:false;status:number;error:string}>{
 try{
  // A read that has not answered in 20 s ends as "could not be loaded" with Try again, never "Loading the theatre list…" for ever (W6, 18 Dec).
  const res=await fetchTwice(()=>{const timed=AbortSignal.timeout(READ_TIMEOUT_MS);
   return fetch(base+path,{credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"},signal:signal?AbortSignal.any([signal,timed]):timed});},signal);
  let value:unknown=null; try{value=await res.json();}catch{/* generic below */}
  if(!res.ok)return {ok:false,status:res.status,error:value&&typeof value==="object"&&"error" in value?String((value as {error:unknown}).error):"unavailable"};
  return {ok:true,data:value as T};
 }catch{return {ok:false,status:0,error:"unavailable"};}
}
/** Every open case and the newest finished ones, or the refusal of the page that could not be read. */
export async function readCases(signal?:AbortSignal):Promise<{ok:true;data:CaseRow[]}|{ok:false;status:number;error:string}>{
 let refused:{ok:false;status:number;error:string}={ok:false,status:0,error:"unavailable"};
 try{return {ok:true,data:await theatreCases(async path=>{const r=await get<CaseRow[]>(path,signal);if(!r.ok){refused=r;throw new Error(r.error);}return r.data;})};}
 catch{return refused;}
}
/** Every case in the given states, read 100 at a time (the proxy cap) (offset paging), so a register is never cut at the first page. Stops at 50 pages. */
export async function getAllCases(states:string[],signal?:AbortSignal):Promise<{ok:true;data:CaseRow[]}|{ok:false;status:number;error:string}>{
 const all:CaseRow[]=[];
 for(const state of states){
  for(let page=0;page<50;page++){
   const r=await get<CaseRow[]>(`cases?state=${encodeURIComponent(state)}&limit=100&offset=${page*100}`,signal);
   if(!r.ok)return r;
   const rows=Array.isArray(r.data)?r.data:[];all.push(...rows);
   if(rows.length<100)break;
  }
 }
 return {ok:true,data:all};
}
export function phaseOf(status:number,error:string):Phase{
 return status===401?"unauth":status===403?"denied":status===503&&/module|not_authori|disabled/i.test(error)?"dark":"unavailable";
}
export function csv(name:string,head:string[],rows:string[][]){
 const esc=(v:string)=>`"${v.replaceAll('"','""')}"`;
 const body=[head,...rows].map(r=>r.map(esc).join(",")).join("\r\n");
 const url=URL.createObjectURL(new Blob(["\ufeff"+body],{type:"text/csv;charset=utf-8"}));
 const a=document.createElement("a"); a.href=url; a.download=name; a.click(); URL.revokeObjectURL(url);
}
export const dash=(v:unknown)=>v===null||v===undefined||v===""?"—":String(v);
/** The existing M14 screen that works this case at its current state. */
export function screenForState(state:string):string{
 switch(state){
  case "BOOKED": case "PRE_OP_VERIFIED": return "M14-S03";
  case "IN_PROCEDURE": return "M14-S05";
  case "RECOVERY": case "COMPLETED": return "M14-S06";
  default: return "M14-S01";
 }
}

/** Cases and configuration, read again on the common beat and on retry. */
export function useTheatreCases(){
 const [phase,setPhase]=useState<Phase>("loading");
 const [cases,setCases]=useState<CaseRow[]>([]);
 const [config,setConfig]=useState<ConfigRow[]>([]);
 /** False when the rooms and procedures could not be read: the cases are still shown, and the page says their names are missing. */
 const [configRead,setConfigRead]=useState(true);
 const load=useCallback(async(signal?:AbortSignal,quiet=false)=>{
  const [c,st]=await Promise.all([get<ConfigRow[]>("config",signal),readCases(signal)]);
  if(signal?.aborted)return;
  if(!st.ok||(!c.ok&&(c.status===401||c.status===403))){const bad=(!st.ok?st:c) as {ok:false;status:number;error:string};
   // A background read that fails for a passing reason keeps the list on screen; a refusal is shown.
   if(!quiet||bad.status===401||bad.status===403)setPhase(phaseOf(bad.status,bad.error));return;}
  setConfigRead(c.ok);if(c.ok)setConfig(Array.isArray(c.data)?c.data:[]);setCases(Array.isArray(st.data)?st.data:[]);setPhase("ready");
 },[]);
 useEffect(()=>{const ctl=new AbortController();void load(ctl.signal);return()=>ctl.abort();},[load]);
 useAutoRefresh(()=>load(undefined,true),phase==="ready");
 const open=useMemo(()=>cases.filter(c=>OPEN_STATES.includes(c.state)),[cases]);
 return {phase,setPhase,cases,open,config,configRead,load};
}
/** Counts the database makes for the theatre home (GET M14/cases/summary, exact-theatre 19): never cut at a page of 100. */
export type TheatreSummary={from:string;to:string;zone:string;byState:Record<string,number>;byRoom:{roomCode:string|null;state:string;count:number}[];
 byDay:{day:string;state:string;count:number}[];openByState:Record<string,number>;unscheduled:number;notReady:number};
/** Today's counts in the hospital zone: cases today (not cancelled), ready today, in recovery and not ready. null while loading or refused,
 * so a page can keep its own count from the list it already has. Reads one day either side of now so the hospital day is always inside. */
export function useTheatreSummary(today:string){
 const [summary,setSummary]=useState<TheatreSummary|null>(null);
 const load=useCallback((signal?:AbortSignal)=>{
  const now=Date.now();
  const from=new Date(now-86400000).toISOString(),to=new Date(now+86400000).toISOString();
  return get<TheatreSummary>(`cases/summary?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`,signal).then(r=>{if(signal?.aborted)return;if(r.ok)setSummary(r.data);else if(signal)setSummary(null);});
 },[]);
 useEffect(()=>{const ctl=new AbortController();void load(ctl.signal);return()=>ctl.abort();},[load,today]);
 // Only while the counts are shown: a job that was refused them does not ask again. A background failure keeps them.
 useAutoRefresh(()=>load(),summary!==null);
 return useMemo(()=>{
  if(!summary)return null;
  const day=summary.byDay.filter(d=>d.day===today);
  return {today:day.filter(d=>d.state!=="CANCELLED").reduce((n,d)=>n+d.count,0),readyToday:day.filter(d=>d.state==="PRE_OP_VERIFIED").reduce((n,d)=>n+d.count,0),
   recovery:summary.openByState.RECOVERY??0,notReady:summary.notReady,unscheduled:summary.unscheduled,summary};
 },[summary,today]);
}
export type {CaseRow,ConfigRow,Details};
