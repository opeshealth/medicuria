"use client";
/**
 * The emergency resuscitation record (clinical-core V531) through the BFF /api/clinical/triage/emergency/...: the record of one case, the list of
 * the department (running, and started or ended today), and the three drawn commands (Start resuscitation, Timed entry, End resuscitation).
 * The server decides who may read and write and in what order; every command keeps its own commandId until the service answers, so a retry after
 * a lost reply never adds an entry twice. Entries are only added: a correction is a new entry.
 */
import {useCallback,useEffect,useRef,useState} from "react";
import {withConsentUnanswered} from "../../../../lib/triage/consent-unanswered.mjs";
import {sendSave} from "../../../../lib/answer-lost";
import {uuidV4} from "../../../../lib/uuid";

export type ResusEntry={entryId:string;seq:number;at:string;by:string;kind:string;note:string};
export type ResusRecord={caseId:string;patientId:string;episodeId:string;running:boolean;startedAt:string;startedBy:string;leaderStaffId:string;
 endedAt:string|null;endedBy:string|null;result:string|null;earlierEpisodes:number;entries:ResusEntry[]};
/** null = never resuscitated; "denied" = the server refused this reader; "unavailable" = not reachable. */
export type ResusRead=ResusRecord|null|"denied"|"unavailable"|undefined;

const base="/api/clinical/triage/emergency/";
type Res<T>={ok:true;data:T}|{ok:false;status:number;code:string};
async function call<T>(method:"GET"|"POST",path:string,body?:unknown):Promise<Res<T>>{
 if(method==="POST"){
  // A lost answer may be saved: it gets its own code, and the next press is the same command with the time of the first one (lib/answer-lost.ts).
  const r=await sendSave<T>("resuscitation",base+path,{body,key:String((body as {commandId?:unknown}|undefined)?.commandId??""),noKeyHeader:true});
  return r.ok?{ok:true,data:r.data}:{ok:false,status:r.status,code:r.code};
 }
 try{
  const res=await fetch(base+path,{method,credentials:"same-origin",cache:"no-store",redirect:"error",
   headers:{Accept:"application/json"}});
  let value:unknown=null;try{value=await res.json();}catch{value=null;}
  if(res.ok)return {ok:true,data:value as T};
  const v=value as {code?:unknown}|null;
  return {ok:false,status:res.status,code:typeof v?.code==="string"?v.code:"request_failed"};
 }catch{return {ok:false,status:0,code:"unreachable"};}
}
const failed=(r:{status:number})=>r.status===401||r.status===403||r.status===404?"denied" as const:"unavailable" as const;

/** The record of one case; reload after a command. */
export function useResus(caseId:string|null){
 const [rec,setRec]=useState<ResusRead>(undefined);
 const [tick,setTick]=useState(0);
 const reload=useCallback(()=>setTick(n=>n+1),[]);
 useEffect(()=>{
  if(!caseId){setRec(undefined);return;}
  let live=true;
  void call<{record:ResusRecord|null}>("GET","files/"+caseId+"/resuscitation").then(r=>{if(live)setRec(r.ok?r.data.record:failed(r));});
  return ()=>{live=false;};
 },[caseId,tick]);
 return {rec,reload,setRec};
}

const LIST_AGAIN="ed-resuscitations-again";
/** "Try again" under the department list. */
export const reloadResusList=()=>{if(typeof window!=="undefined")window.dispatchEvent(new Event(LIST_AGAIN));};
/** The department list (running first in the server's order). undefined while loading. */
export function useResusList(enabled:boolean){
 const [list,setList]=useState<ResusRecord[]|"denied"|"unavailable"|undefined>(undefined);
 useEffect(()=>{
  if(!enabled){setList(undefined);return;}
  let live=true;
  const read=()=>void call<{resuscitations:ResusRecord[]}>("GET","resuscitations").then(r=>{if(live)setList(r.ok&&Array.isArray(r.data.resuscitations)?withConsentUnanswered(r.data.resuscitations,r.data):r.ok?"unavailable":failed(r));});
  read();
  const id=window.setInterval(()=>{if(document.visibilityState!=="hidden")read();},30000);
  window.addEventListener(LIST_AGAIN,read);
  return ()=>{live=false;window.clearInterval(id);window.removeEventListener(LIST_AGAIN,read);};
 },[enabled]);
 return list;
}

const KIND:Record<string,string>={airway:"AIRWAY",breathing:"BREATHING",circulation:"CIRCULATION",medicine:"MEDICINE_GIVEN",reading:"READING",other:"OTHER"};
const RESULT:Record<string,string>={stabilised:"STABILISED",transferred:"TRANSFERRED_THEATRE_OR_ICU",died:"DIED"};

/** The three drawn commands; each returns an error text for the form, or nothing when saved. */
export function useResusCommands(caseId:string,patientId:string,done:(r:ResusRecord)=>void,words:(code:string)=>string){
 const pending=useRef<Record<string,{key:string;id:string}>>({});
 /** Sends one step of the resuscitation record. The same step keeps its command id until a definite answer, so a timed entry is written once even on a
  * bad connection. */
 const send=useCallback(async(action:"start"|"entries"|"end",payload:Record<string,string>)=>{
  const key=JSON.stringify([caseId,action,payload]);
  const held=pending.current[action];
  const id=held&&held.key===key?held.id:uuidV4();
  pending.current[action]={key,id};
  const path="files/"+caseId+"/resuscitation"+(action==="start"?"":"/"+action);
  const r=await call<{record:ResusRecord}>("POST",path,{commandId:id,...payload});
  if(r.ok){delete pending.current[action];if(r.data?.record)done(r.data.record);return;}
  // a definite refusal frees the command id; an unknown outcome keeps it for the retry
  if(r.status!==0&&r.status!==503)delete pending.current[action];
  return words(r.code);
 },[caseId,done,words]);
 return {
  start:(v:Record<string,string>)=>send("start",{patientId,leaderStaffId:v.leader||"self"}),
  entry:(v:Record<string,string>)=>KIND[v.kind]?send("entries",{kind:KIND[v.kind],note:v.note??""}):words("invalid_request"),
  end:(v:Record<string,string>)=>RESULT[v.end]?send("end",{result:RESULT[v.end]}):words("invalid_request"),
 };
}
export const KIND_WORDS:Record<string,[string,string]>={AIRWAY:["Airway","Voies aériennes"],BREATHING:["Breathing","Respiration"],CIRCULATION:["Circulation","Circulation"],
 MEDICINE_GIVEN:["Medicine given","Médicament donné"],READING:["Reading","Mesure"],OTHER:["Other","Autre"]};
export const RESULT_WORDS:Record<string,[string,string]>={STABILISED:["Stabilised","Stabilisé"],TRANSFERRED_THEATRE_OR_ICU:["Transferred to theatre or intensive care","Transféré au bloc ou en réanimation"],DIED:["Died","Décédé"]};
