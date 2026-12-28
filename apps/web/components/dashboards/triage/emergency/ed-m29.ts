"use client";
/**
 * The M29 emergency status and casualty board, through the operations proxy: the hospital's status (normal, major-incident alert, mass casualty),
 * its permanent history, and the casualty list. Declaring needs m29:emergency_declare and recording needs m29:casualty_record; the service decides
 * both and every command carries its own commandId, kept until the service answers so a lost reply never doubles a declaration.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {sendSave} from "../../../../lib/answer-lost";
import {uuidV4} from "../../../../lib/uuid";

export type Level="NORMAL"|"ALERT"|"MASS_CASUALTY";
export type Status={level:Level;kind?:string;incident?:string;location?:string;expectedCasualties?:number|null;changedAt?:string;version:number;canDeclare:boolean;/** Only who may declare fully lowers the level; absent from an older service. */canStandDown?:boolean};
export type Change=Status&{reason:string;recordedAt:string;/** The declaration this change belongs to; absent on a return to normal. */incidentId?:number|null};
export type Casualty={casualtyId:string;tag:string;tagNumber:number;triageTag:string;sex:string|null;estimatedAge:number|null;description:string|null;disposition:string;version:number;registeredAt:string;
 /** 10-H7: the patient record the casualty was identified as (IDENTIFY command), when known. */
 patientId?:string|null};
export type Board={casualties:Casualty[];byTriageTag:Record<string,number>;canRecord:boolean;/** After the stand-down a casualty can still be identified and described, nothing else. */canIdentify?:boolean};
/** The declaration whose casualties are shown: the active one (null), or after the stand-down the last one, so that unknown patients can still be named. */
export const shownIncident=(level:Level,history:Change[]):number|null=>level!=="NORMAL"?null:history.find(h=>h.level!=="NORMAL"&&typeof h.incidentId==="number")?.incidentId??null;
export const KINDS=["ROAD_TRAFFIC","FIRE","BUILDING_COLLAPSE","VIOLENCE","OUTBREAK","CHEMICAL","FLOOD","OTHER"];
export const TAGS=["IMMEDIATE","DELAYED","MINIMAL","EXPECTANT","DEAD"];
export const DISPOSITIONS=["IN_DEPARTMENT","THEATRE","WARD","INTENSIVE_CARE","TRANSFERRED","DISCHARGED","DIED"];
export const TAG_TONE:Record<string,"crit"|"warn"|"ok"|"rou"|"off">={IMMEDIATE:"crit",DELAYED:"warn",MINIMAL:"ok",EXPECTANT:"rou",DEAD:"off"};
const base="/api/operations/proxy/M29/";

export type Res<T>={ok:true;data:T}|{ok:false;status:number;code:string};
export async function call<T>(method:"GET"|"POST",path:string,body?:unknown):Promise<Res<T>>{
 if(method==="POST"){
  // A lost answer may be saved: it gets its own code, and the next press is the same command with the time of the first one (lib/answer-lost.ts).
  const r=await sendSave<T>("operations",base+path,{body,key:String((body as {commandId?:unknown}|undefined)?.commandId??""),noKeyHeader:true});
  return r.ok?{ok:true,data:r.data}:{ok:false,status:r.status,code:r.code};
 }
 try{
  const res=await fetch(base+path,{method,credentials:"same-origin",cache:"no-store",redirect:"error",headers:{Accept:"application/json"}});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  if(res.ok)return {ok:true,data:value as T};
  const v=value as {error?:unknown;code?:unknown}|null;
  return {ok:false,status:res.status,code:typeof v?.code==="string"?v.code:typeof v?.error==="string"?v.error:"request_failed"};
 }catch{return {ok:false,status:0,code:"unreachable"};}
}

export type MassState={status:Status|null|"denied"|"unavailable";history:Change[]|null|"unread"|"denied";board:Board|null|"denied"|"unavailable";reload:()=>void};
const refused=(status:number)=>status===401||status===403||status===404;
/** The casualty list when it was read, else null: a refused or failed list is never an empty one. */
export const readBoard=(b:MassState["board"]):Board|null=>b&&typeof b==="object"?b:null;
/** Reads the status, then (only if the status is readable) its history and the casualty board. */
export function useMass(withBoard=true):MassState{
 const [status,setStatus]=useState<Status|null|"denied"|"unavailable">(null);
 const [history,setHistory]=useState<Change[]|null|"unread"|"denied">(null);
 const [board,setBoard]=useState<Board|null|"denied"|"unavailable">(null);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  let live=true;
  void (async()=>{
   const st=await call<Status>("GET","emergency-status");
   if(!live)return;
   setStatus(st.ok?st.data:refused(st.status)?"denied":"unavailable");
   if(!st.ok||!withBoard)return;
   const h=await call<{changes:Change[]}>("GET","emergency-status/history"),last=shownIncident(st.data.level,h.ok&&Array.isArray(h.data.changes)?h.data.changes:[]);
   const b=await call<Board>("GET","casualties"+(last===null?"":"?incident="+last));
   if(!live)return;
   setHistory(h.ok&&Array.isArray(h.data.changes)?h.data.changes:!h.ok&&refused(h.status)?"denied":"unread");
   setBoard(b.ok?b.data:refused(b.status)?"denied":"unavailable");
  })();
  return ()=>{live=false;};
 },[tick,withBoard]);
 return {status,history,board,reload};
}

/** One command id per distinct command, kept until the service answers (a retry after a lost reply reuses it). */
export function useCommand(){
 const cmd=useRef<{key:string;id:string}|null>(null);
 const [busy,setBusy]=useState(false);
 const send=useCallback(async<T,>(key:string,path:string,body:Record<string,unknown>)=>{
  if(cmd.current?.key!==key)cmd.current={key,id:uuidV4()};
  setBusy(true);
  const r=await call<T>("POST",path,{...body,commandId:cmd.current.id});
  setBusy(false);
  if(r.ok)cmd.current=null;
  return r;
 },[]);
 return {send,busy};
}

/** One casualty's recorded steps (operations V505 event store, GET M29/casualties/{id}/events), oldest first. */
export type CasualtyStep={version:number;action:string;snapshot:Record<string,unknown>;actorId:string;at:string};
export function useCasualtyHistory(casualtyId:string|null,version:number){
 const [v,setV]=useState<CasualtyStep[]|null|"denied"|"unavailable">(null);
 useEffect(()=>{
  if(!casualtyId){setV(null);return;}
  let live=true;
  void call<{events:CasualtyStep[]}>("GET","casualties/"+casualtyId+"/events").then(r=>{if(!live)return;
   setV(r.ok&&Array.isArray(r.data.events)?r.data.events:!r.ok&&refused(r.status)?"denied":"unavailable");});
  return()=>{live=false;};
 },[casualtyId,version]);
 return v;
}
